// Run from the Gatey workspace with the shared browser test dependencies installed.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const require = createRequire(new URL("../../../flow/admin/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const root = fileURLToPath(new URL("..", import.meta.url));
const pool = "eu-west-1_Test";
const origin = "https://app.example.org";
const api = "https://abcdefgh12.execute-api.eu-west-1.amazonaws.com";
const settings = {
  accountLinkPool: pool,
  accountLinkClient: "test",
  oauthCallbackUrl: origin + "/play/",
  accountLinkApiUrl: api,
  socialProviders: ["google"],
};
const bundle = await build({
  absWorkingDir: root,
  bundle: true,
  write: false,
  format: "iife",
  globalName: "social",
  entryPoints: ["src/social.ts"],
  plugins: [
    {
      name: "mock-auth",
      setup(builder) {
        builder.onResolve({ filter: /^(@smart-cloud\/gatey-core|aws-amplify\/utils)$/ }, (args) => ({
          path: args.path,
          namespace: "fixture",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents:
            "export const resolveGateyTarget = x=>x; export const Hub = {}; export const getGateyAuthenticatorBindingKey = () => window.profile;" +
            "export const getAmplifyConfig = () => window.config;" +
            "export const loadAuthSession = async () => ({tokens:{accessToken:{payload:window.claims,toString:()=>window.session}}});" +
            'export const loadUserAttributes = async () => ({sub:"user",email:"user@example.org",email_verified:"true",identities:JSON.stringify(window.linked?[{providerName:"Google"}]:[])});',
        }));
      },
    },
  ],
});
const browser = await chromium.launch();
try {
  for (const scenario of [
    "cancel",
    "different-tab",
    "stale",
    "switched",
    "profile",
    "wrong-state",
    "provider-cancel",
    "auth-expired",
    "expired-on-confirm",
    "reauth-required",
    "unknown",
    "uncertain",
    "success",
  ]) {
    const page = await browser.newPage({ serviceWorkers: "block" });
    page.setDefaultTimeout(3000);
    const state = "a".repeat(43),
      receipt = "b".repeat(43);
    const calls = [];
    await page.route("**/*", async (r) => {
      const url = new URL(r.request().url());
      if (url.origin === origin)
        return r.fulfill({ contentType: "text/html", body: "<div data-gatey-connections></div>" });
      if (url.origin !== api) return r.abort();
      calls.push(url.pathname);
      if (scenario === "uncertain") return r.abort();
      if (scenario === "reauth-required" || scenario === "unknown")
        return r.fulfill({
          status: 400,
          json: {
            error: scenario === "reauth-required" ? "REAUTH_REQUIRED" : "LINK_NOT_COMPLETED",
            message: "raw provider error",
          },
        });
      return r.fulfill({ json: { provider: "Google", linked: true } });
    });
    await page.goto(
      origin +
        "/play/#wpsuite_link=" +
        state +
        "." +
        (scenario === "provider-cancel" ? "cancelled" : receipt),
    );
    await page.evaluate(
      ({ origin, settings, pool, scenario, state }) => {
        window.config = { Auth: { Cognito: { userPoolId: pool, userPoolClientId: "test" } } };
        window.profile = "current";
        window.session = "test";
        const now = Math.floor(Date.now() / 1000);
        window.claims = {
          sub: "user",
          username: "local",
          token_use: "access",
          client_id: "test",
          iss: "https://cognito-idp.eu-west-1.amazonaws.com/" + pool,
          auth_time: scenario === "auth-expired" ? now - 301 : now,
          exp: now + 3600,
          scope: "aws.cognito.signin.user.admin",
        };
        const tx = {
          provider: "google",
          state: scenario === "wrong-state" ? "z".repeat(43) : state,
          verifier: "c".repeat(43),
          until: Date.now() + (scenario === "stale" ? -1 : 60000),
          session: "n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDwCgg",
          binding: JSON.stringify(["current", settings.accountLinkApiUrl, settings.oauthCallbackUrl]),
          back: origin + "/account/",
        };
        if (scenario !== "different-tab") sessionStorage.setItem("gatey.social.link", JSON.stringify(tx));
      },
      { origin, settings, pool, scenario, state },
    );
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    assert.equal(new URL(page.url()).hash, "");
    await page.evaluate(
      (settings) =>
        window.social.setupSocial(
          settings,
          () => {},
          () => {},
        ),
      settings,
    );
    const confirm = page.getByRole("button", { name: "Confirm connection" });
    await page.locator("dialog").waitFor();
    assert.equal(await page.evaluate(() => sessionStorage.getItem("gatey.social.link")), null);
    if (scenario === "provider-cancel") {
      await page.getByText("You cancelled the connection.").waitFor();
      assert.equal(await confirm.count(), 0);
    } else if (scenario === "auth-expired" || scenario === "stale") {
      await page.getByRole("button", { name: /Start again/ }).waitFor();
      assert.equal(await confirm.count(), 0);
    } else if (["different-tab", "wrong-state"].includes(scenario)) {
      await page.getByRole("button", { name: "Close" }).waitFor();
      await page.locator("dialog:not(:has([inert]))").waitFor();
      assert.equal(await confirm.count(), 0);
    } else {
      await confirm.waitFor();
      assert.deepEqual(calls, []);
      if (scenario === "cancel") await page.keyboard.press("Escape");
      else {
        if (scenario === "switched")
          await page.evaluate(() => {
            window.session = "changed";
          });
        if (scenario === "profile")
          await page.evaluate(() => {
            window.profile = "another";
          });
        if (scenario === "expired-on-confirm")
          await page.evaluate(() => {
            window.claims.auth_time -= 301;
          });
        await confirm.click();
        if (scenario === "reauth-required" || scenario === "expired-on-confirm")
          await page.getByText("Verify identity").waitFor();
        if (scenario === "unknown" || scenario === "uncertain") {
          await page.getByText("Refresh connections").click();
          assert.equal(await page.getByText("raw provider error").count(), 0);
        }
        await page.locator("dialog:not(:has([inert]))").waitFor();
      }
    }
    assert.deepEqual(
      calls,
      ["success", "unknown", "uncertain", "reauth-required"].includes(scenario) ? ["/finish"] : [],
      scenario,
    );
    await page.close();
    console.log("Account callback passed", scenario);
  }
} finally {
  await browser.close();
}
