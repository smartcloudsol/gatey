// Run with the Hub's split frontend bundles. All requests stay in Playwright.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
const require = createRequire(new URL("../../../flow/admin/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const root = fileURLToPath(new URL("..", import.meta.url));
const vendor = process.env.GATEY_TEST_VENDOR || root + "/../../common/wpsuite-amplify-vendor/dist";
const app = "https://app.example.org",
  api = "https://abcdefgh12.execute-api.eu-west-1.amazonaws.com";
const pool = "eu-west-1_Test",
  client = "test",
  issuer = "https://cognito-idp.eu-west-1.amazonaws.com/" + pool;
const bundle = await build({
  absWorkingDir: root,
  entryPoints: ["src/social.ts"],
  format: "iife",
  write: false,
  bundle: true,
  globalName: "social",
  plugins: [
    {
      name: "profile",
      setup(b) {
        b.onResolve({ filter: /^(@smart-cloud\/gatey-core|aws-amplify\/utils)$/ }, (a) => ({
          path: a.path,
          namespace: "profile",
        }));
        b.onLoad({ filter: /.*/, namespace: "profile" }, () => ({
          contents: `
 export const resolveGateyTarget=x=>x;
 export const Hub=WpSuiteAmplify.Hub;
 export const getAmplifyConfig=()=>WpSuiteAmplify.Amplify.getConfig();
 export const getGateyAuthenticatorBindingKey=()=>window.activeProfile;
 export const loadAuthSession=WpSuiteAmplify.fetchAuthSession;
 export const loadUserAttributes=WpSuiteAmplify.fetchUserAttributes;`,
        }));
      },
    },
  ],
});
const browser = await chromium.launch();
try {
  for (const scenario of [
    ...(process.env.GATEY_TEST_VENDOR ? ["registration"] : []),
    "theme",
    "locale",
    "mfa",
    "passkey",
    "success",
    "unlink",
    "fallback",
    "back",
    "age299",
    "age300",
    "cancel",
    "other",
    "profile",
    "disabled",
    "hidden",
    "busy",
  ]) {
    const p = await browser.newPage({ serviceWorkers: "block" });
    p.setDefaultTimeout(4500);
    const localized = ["theme", "locale"].includes(scenario);
    const now = Math.floor(Date.now() / 1000);
    const jwt = (claims) =>
      [
        "eyJhbGciOiJSUzI1NiJ9",
        Buffer.from(
          JSON.stringify({
            iss: issuer,
            sub: "local",
            username: "local",
            iat: now,
            auth_time: now,
            exp: now + 3600,
            ...claims,
          }),
        ).toString("base64url"),
        "dGVzdA",
      ].join(".");
    const access = { client_id: client, token_use: "access", scope: "aws.cognito.signin.user.admin" };
    const id = { aud: client, token_use: "id", "cognito:username": "local" };
    const prior = jwt({
      ...access,
      auth_time:
        now - (scenario === "age299" ? 299 : scenario === "age300" ? 300 : scenario === "busy" ? 10 : 301),
    });
    const fresh = jwt({ ...access, sub: scenario === "other" ? "changed" : "local" });
    const completes = ["unlink", "back", "success", "mfa", "passkey"].includes(scenario);
    const methods =
      localized ? ["PASSWORD", "EMAIL_OTP"] : scenario === "mfa"
        ? ["PASSWORD"]
        : scenario === "passkey"
          ? ["WEB_AUTHN"]
          : scenario === "disabled"
            ? ["PASSWORD", "WEB_AUTHN"]
            : ["EMAIL_OTP"];
    const calls = [],
      errors = [];
    p.on("pageerror", (err) => errors.push(err.message));
    await p.route("**/*", async (r) => {
      const u = new URL(r.request().url());
      if (u.origin === app) {
        if (u.pathname === "/theme.css") return r.fulfill(process.env.GATEY_TEST_THEME
          ? { path: process.env.GATEY_TEST_THEME, contentType: "text/css" }
          : { contentType: "text/css", body: ".smartcloud-gatey-authenticator-shadow-root [data-amplify-router]{background:var(--wp--preset--color--surface)}" });
        if (u.pathname === "/auth.css") return r.fulfill(process.env.GATEY_TEST_CSS
          ? { path: process.env.GATEY_TEST_CSS, contentType: "text/css" }
          : { contentType: "text/css", body: "[data-amplify-router]{background:white}" });
        if (u.pathname.endsWith(".js")) return r.fulfill({ path: vendor + u.pathname });
        return r.fulfill({
          contentType: "text/html",
          body: '<html lang="en"><body><div data-gatey-connections></div></body></html>',
        });
      }
      if (u.origin === api) {
        calls.push(u.pathname);
        if (scenario === "busy" && calls.length === 1)
          return r.fulfill({ status: 400, json: { error: "LINK_BUSY", retryAfterSeconds: 35 } });
        assert.equal(r.request().headers().authorization, "Bearer " + (scenario === "busy" ? prior : fresh));
        const state = "a".repeat(43);
        if (scenario === "back")
          return r.fulfill({
            json: {
              state,
              url:
                "https://accounts.google.com/authorize?redirect_uri=" +
                encodeURIComponent(api + "/callback/Google") +
                "&state=" +
                state,
            },
          });
        if (scenario === "unlink") {
          if (u.pathname === "/unlink/start") return r.fulfill({ json: { state, challenge: "EMAIL_OTP" } });
          assert.equal(r.request().postDataJSON().code, "654321");
          return r.fulfill({ json: { provider: "Google", linked: false, signInRequired: true } });
        }
        return r.fulfill({ status: 400, json: { error: "LINK_NOT_COMPLETED" } });
      }
      if (u.origin === "https://accounts.google.com") return r.fulfill({ status: 204 });
      if (u.origin !== new URL(issuer).origin) return r.abort();
      const action = r.request().headers()["x-amz-target"]?.split(".").pop();
      if (action === "UpdateUserAttributes") errors.push("unexpected profile write");
      if (action === "GetUserAuthFactors") return r.fulfill({ json: { ConfiguredUserAuthFactors: methods } });
      if (action === "GetUser")
        return r.fulfill({
          json: {
            Username: "local",
            UserAttributes: [
              ...(scenario === "unlink"
                ? [
                    {
                      Name: "identities",
                      Value: JSON.stringify([{ providerName: "Google", userId: "external" }]),
                    },
                  ]
                : []),
              { Name: "sub", Value: "local" },
              { Name: "email", Value: "user@example.org" },
              { Name: "email_verified", Value: "true" },
            ],
          },
        });
      if (action === "InitiateAuth" && scenario === "mfa")
        return r.fulfill({
          json: {
            Session: "synthetic",
            ChallengeName: "PASSWORD_VERIFIER",
            ChallengeParameters: {
              USER_ID_FOR_SRP: "local",
              SRP_B: "ac".repeat(384),
              SALT: "aa".repeat(16),
              SECRET_BLOCK: "dGVzdA==",
            },
          },
        });
      if (action === "InitiateAuth" && scenario === "passkey")
        return r.fulfill({
          json: {
            Session: "synthetic",
            ChallengeName: "WEB_AUTHN",
            ChallengeParameters: {
              USERNAME: "local",
              CREDENTIAL_REQUEST_OPTIONS: JSON.stringify({
                challenge: "BA".repeat(24),
                rpId: "app.example.org",
                userVerification: "required",
              }),
            },
          },
        });
      if (action === "InitiateAuth")
        return r.fulfill({
          json: {
            Session: "synthetic",
            ChallengeName: "EMAIL_OTP",
            ChallengeParameters: {
              USERNAME: "local",
              CODE_DELIVERY_DESTINATION: "u***@example.org",
              CODE_DELIVERY_DELIVERY_MEDIUM: "EMAIL",
            },
          },
        });
      if (action === "RespondToAuthChallenge") {
        const { ChallengeName, ChallengeResponses } = r.request().postDataJSON();
        if (ChallengeName === "PASSWORD_VERIFIER")
          return r.fulfill({
            json: {
              Session: "mfa",
              ChallengeName: "SOFTWARE_TOKEN_MFA",
              ChallengeParameters: { USERNAME: "local" },
            },
          });
        const code =
          ChallengeResponses.EMAIL_OTP_CODE ||
          ChallengeResponses.SOFTWARE_TOKEN_MFA_CODE ||
          (ChallengeResponses.CREDENTIAL ? "123456" : undefined);
        if (code !== "123456")
          return r.fulfill({ status: 400, json: { __type: "CodeMismatchException", message: "Wrong code" } });
        return r.fulfill({
          json: { AuthenticationResult: { AccessToken: fresh, IdToken: jwt(id), RefreshToken: "fixture" } },
        });
      }
      return r.abort();
    });
    await p.goto(app + "/account/");
    if (localized) {
      await p.addStyleTag({ path: process.env.GATEY_TEST_MAIN_CSS || root + "/src/index.css" });
      if (process.env.GATEY_TEST_SITE) await p.addStyleTag({ path: process.env.GATEY_TEST_SITE });
      await p.addStyleTag({ content: ":root {--wp--preset--color--surface: rgb(23, 42, 34)}" });
      if (scenario === "theme") await p.evaluate(() => document.documentElement.lang = "hu-HU");
    }
    if (scenario === "busy") await p.clock.install();
    if (scenario === "passkey") {
      const cdp = await p.context().newCDPSession(p);
      await cdp.send("WebAuthn.enable");
      await cdp.send("WebAuthn.addVirtualAuthenticator", {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      });
      await p.evaluate(async () => {
        await navigator.credentials.create({
          publicKey: {
            rp: { name: "App", id: "app.example.org" },
            user: { id: new Uint8Array(8), name: "local", displayName: "Example" },
            challenge: new Uint8Array(32),
            pubKeyCredParams: [{ type: "public-key", alg: -7 }],
            authenticatorSelection: { residentKey: "required", userVerification: "required" },
          },
        });
      });
    }
    for (const path of ["react/umd/react.production.min.js", "react-dom/umd/react-dom.production.min.js"])
      await p.addScriptTag({ path: root + "/node_modules/" + path });
    await p.evaluate(() => {
      window.ReactJSXRuntime = {
        jsx: React.createElement,
        jsxs: React.createElement,
        Fragment: React.Fragment,
      };
    });
    await p.addScriptTag({ url: app + "/amplify-sdk.min.js" });
    if (scenario === "registration") {
      await p.addScriptTag({ url: app + "/amplify-ui.min.js" });
      await p.evaluate(
        ({ pool, client }) => {
          WpSuiteAmplify.Amplify.configure({
            Auth: { Cognito: { userPoolId: pool, userPoolClientId: client } },
          });
          const mount = document.createElement("div");
          document.body.append(mount);
          ReactDOM.createRoot(mount).render(
            React.createElement(WpSuiteAmplify.Authenticator, {
              loginMechanisms: ["email"],
              socialProviders: ["google", "facebook", "apple", "amazon"],
              hideSocialProvidersOnSignUp: true,
              language: "en",
            }),
          );
        },
        { pool, client },
      );
      const buttons = p.locator("button.federated-sign-in-button:visible");
      await buttons.first().waitFor();
      assert.equal(await buttons.count(), 4);
      await p.getByRole("tab").nth(1).click();
      await p.locator('input[autocomplete="new-password"]').first().waitFor();
      assert.equal(await buttons.count(), 0);
      await p.getByRole("tab").first().click();
      await buttons.first().waitFor();
      assert.equal(await buttons.count(), 4);
      assert.deepEqual(errors, []);
      console.log("Verified registration");
      await p.close();
      continue;
    }
    await p.addScriptTag({ content: bundle.outputFiles[0].text });
    await p.evaluate(
      ({ app, api, pool, client, prior, oldId, scenario }) => {
        window.WpSuite = { constants: { gatey: { amplifyUiHref: app + "/amplify-ui.min.js" } } };
        Object.assign(window.WpSuite.constants.gatey, {
          authenticatorViewCssHref: app + "/auth.css",
          wpsuiteThemeCssHrefs: ["/theme.css", "/theme.css", "https://foreign.invalid/style.css"],
        });
        window.activeProfile = "profile";
        const key = "CognitoIdentityServiceProvider." + client + ".";
        localStorage.setItem(key + "LastAuthUser", "local");
        localStorage.setItem(key + "local.accessToken", prior);
        localStorage.setItem(key + "local.idToken", oldId);
        WpSuiteAmplify.Amplify.configure({
          Auth: { Cognito: { userPoolId: pool, userPoolClientId: client } },
        });
        social.setupSocial(
          {
            accountLinkPool: pool,
            accountLinkClient: client,
            oauthCallbackUrl: app + "/play/",
            accountLinkApiUrl: api,
            socialProviders: ["google"],
            signInPage: app + "/login/",
            loginMechanisms: ["email"],
            passwordlessSettings: {
              hiddenAuthMethods: scenario === "hidden" ? ["EMAIL_OTP"] : [],
              preferredAuthMethod:
                scenario === "passkey"
                  ? "WEB_AUTHN"
                  : ["mfa", "disabled", "theme", "locale"].includes(scenario)
                    ? "PASSWORD"
                    : "EMAIL_OTP",
            },
          },
          () => {},
          async (target) => {
            window.loggedOut = target || true;
          },
          () => scenario === "locale" ? {
            language: "hu_HU",
            customTranslations: { hu: { "Sign in": "Egyéni belépés", "Sign In": "Egyéni belépés" } },
          } : {},
        );
      },
      { app, api, pool, client, prior, oldId: jwt({ ...id, auth_time: now - 301 }), scenario },
    );
    const click = (name) => p.getByRole("button", { name, exact: true }).click();
    if (localized) {
      await click("Kapcsolt fiókok");
      await click("Kapcsolás · Google");
      await click("Azonosítás");
      const f = p.frameLocator("iframe");
      await f.locator('input[type="password"]').waitFor();
      const body = f.locator("body");
      assert.equal(await body.getAttribute("lang"), "hu-HU");
      assert.equal(await f.locator("html").getAttribute("lang"), null);
      assert.match(await body.innerText(), scenario === "theme" ? /Bejelentkezés/ : /Egyéni belépés/);
      assert.match(await body.innerText(), /Jelszó/);
      assert.equal(await f.locator("link[rel=stylesheet]").count(), 2);
      assert.equal(await f.locator("[data-amplify-router]").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(23, 42, 34)");
      assert.equal(await p.getByRole("button", { name: "Bezárás" }).count(), 0);
      for (const width of [1000, 360]) {
        await p.setViewportSize({ width, height: 800 });
        await p.waitForFunction(() => {
          const frame = document.querySelector("iframe");
          const mount = frame.contentDocument.querySelector(".gatey-reauth-root");
          return frame.clientHeight === Math.ceil(mount.getBoundingClientRect().height);
        });
        if (process.env.GATEY_TEST_SHOTS) await p.screenshot({path: process.env.GATEY_TEST_SHOTS + "/" + scenario + width + ".png"});
        assert(await body.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1));
      }
      const originalHeight = await p.locator("iframe").evaluate(el => el.clientHeight);
      const mount = f.locator(".gatey-reauth-root");
      await mount.evaluate(el => el.style.paddingBottom = "80px");
      await p.waitForFunction(h => document.querySelector("iframe").clientHeight === h + 80, originalHeight);
      await mount.evaluate(el => el.style.paddingBottom = "");
      await p.waitForFunction(h => document.querySelector("iframe").clientHeight === h, originalHeight);
      await click("Mégse");
      await click("Bezárás");
      assert.deepEqual(calls, []);
      assert.deepEqual(errors, []);
      console.log("Verified", scenario);
      await p.close();
      continue;
    }
    await click("Connected accounts");
    await click(scenario === "unlink" ? "Disconnect Google" : "Connect Google");
    if (scenario === "fallback") {
      await click("Sign out and return via the sign-in page");
      await p.waitForFunction(() => window.loggedOut);
      const resume = await p.evaluate(() => sessionStorage.getItem("gatey.social.resume"));
      assert(!resume.includes(prior));
      assert.equal(JSON.parse(resume).provider, "google");
      assert.equal(await p.evaluate(() => window.loggedOut), app + "/login/");
      await p.evaluate((fresh) => {
        document.querySelector("dialog").close();
        localStorage.setItem("CognitoIdentityServiceProvider.test.local.accessToken", fresh);
        window.dispatchEvent(new CustomEvent("gatey:local-login", { cancelable: true }));
      }, fresh);
      await p.getByText(/result is uncertain/).waitFor();
      assert.equal(await p.evaluate(() => sessionStorage.getItem("gatey.social.resume")), null);
      assert.deepEqual(calls, ["/start"]);
    } else if (scenario === "busy") {
      const again = p.getByRole("button", { name: /Try again/ });
      await again.waitFor();
      assert(await again.isDisabled());
      await p.clock.fastForward(35000);
      await again.click();
      await p.getByText(/result is uncertain/).waitFor();
      assert.deepEqual(calls, ["/start", "/start"]);
    } else {
      await click("Verify identity");
      if (scenario === "hidden") {
        await p.getByText("Refresh connections").waitFor();
        assert.equal(await p.locator("iframe").count(), 0);
        assert.deepEqual(calls, []);
        console.log("Verified hidden");
        await p.close();
        continue;
      }
      const f = p.frameLocator("iframe");
      try {
        await f.locator("input").first().waitFor();
        if (scenario === "disabled") {
          assert.equal(await f.getByText(/email code/i).count(), 0);
          assert(await f.locator('input[type="password"]').count());
        } else if (["age299", "age300", "cancel"].includes(scenario)) await click("Cancel");
        else {
          await f.locator("input").first().fill("user@example.org");
          if (scenario === "mfa") await f.locator('input[type="password"]').fill("synthetic-demo-123");
          await f.locator('button[type="submit"]').first().click();
          if (scenario !== "passkey") {
            const code = f.locator("input").first();
            await f.locator('input[name="confirmation_code"]').waitFor();
            if (scenario === "profile")
              await p.evaluate(() => {
                window.activeProfile = "other";
              });
            if (scenario === "success") {
              await code.fill("000000");
              await f.locator('button[type="submit"]').first().click();
              await f.getByRole("alert").first().waitFor();
              assert.deepEqual(calls, []);
            }
            await code.fill("123456");
            await f.locator('button[type="submit"]').first().click();
          }
          if (scenario === "unlink") {
            await p.getByLabel("Code sent by email").fill("654321");
            assert.deepEqual(calls, ["/unlink/start"]);
            await click("Disconnect Google");
            await p.waitForFunction(() => window.loggedOut === true);
          } else if (scenario === "back") {
            await p.waitForFunction(() => sessionStorage.getItem("gatey.social.link"));
            await p.evaluate(() =>
              window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
            );
            assert.equal(await p.evaluate(() => sessionStorage.getItem("gatey.social.link")), null);
          } else await p.getByText("Refresh connections").waitFor();
        }
      } catch (e) {
        console.error(
          scenario,
          errors,
          await p.locator("dialog").innerText(),
          await f
            .locator("body")
            .innerText({ timeout: 500 })
            .catch(() => "-"),
        );
        throw e;
      }
      assert.deepEqual(
        calls,
        scenario === "unlink" ? ["/unlink/start", "/unlink/finish"] : completes ? ["/start"] : [],
      );
      assert.equal(
        await p.evaluate(() => localStorage.getItem("CognitoIdentityServiceProvider.test.local.accessToken")),
        completes ? fresh : prior,
      );
    }
    assert.deepEqual(errors, []);
    console.log("Verified", scenario);
    await p.close();
  }
} finally {
  await browser.close();
}
