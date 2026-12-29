import {
  getAmplifyConfig,
  getGateyAuthenticatorBindingKey,
  loadAuthSession,
  loadUserAttributes,
  type Settings,
} from "@smart-cloud/gatey-core";

import { Hub } from "aws-amplify/utils";
import {
  checkIntent,
  checkReceipt,
  digest,
  linkRegion,
  localUrl,
  opaque,
  providers,
  providerUrl,
  requireValid,
  supported,
  verifier,
  type Intent,
  type Provider,
  type Transaction,
} from "./social-contract";

const prefix = "gatey.social.";
const pending = prefix + "link";
const signup = prefix + "signup";
const oauth = prefix + "oauth";
const response = new URLSearchParams(location.hash.slice(1));
let fragment = response.get("wpsuite_link");
if (fragment !== null) {
  history.replaceState(history.state, "", location.pathname + location.search);
  if (response.size !== 1) fragment = "";
}

const hu = () => /^hu\b/i.test(document.documentElement.lang);
const label = (name: Provider) => name[0].toUpperCase() + name.slice(1);
function take<T>(key: string): T {
  const raw = sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  return JSON.parse(raw || "null");
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

async function post(url: string, headers: Record<string, string>, data: object) {
  const result = await fetch(url, {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    headers,
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(15000),
  });
  requireValid(result.ok);
  return result.json();
}

// Subscribe before Amplify.configure. The callback page may have no login block.
export function listenForOAuth() {
  const query = new URLSearchParams(location.search);
  if (!query.has("code") && !query.has("error")) return;
  const stop = Hub.listen("auth", ({ payload }) => {
    if (payload.event !== "signInWithRedirect" && payload.event !== "signInWithRedirect_failure") return;
    stop();
    try {
      const intent = take<Intent>(oauth);
      if (!intent) return;
      const config = getAmplifyConfig().Auth?.Cognito?.loginWith?.oauth;
      requireValid(config?.redirectSignIn.includes(location.origin + location.pathname));
      const back = checkIntent(intent, getGateyAuthenticatorBindingKey(), location.origin, Date.now());
      history.replaceState(history.state, "", location.pathname);
      if (payload.event === "signInWithRedirect_failure") {
        sessionStorage.setItem(prefix + "failure", JSON.stringify(intent));
      }
      if (back !== location.href || payload.event === "signInWithRedirect_failure") location.replace(back);
    } catch {
      // Never use an expired or foreign return target.
    }
  });
}

export function setupSocial(settings: Settings, refresh: () => void, logout: () => Promise<void>) {
  const api = settings.accountLinkApiUrl || "";
  const callback = settings.oauthCallbackUrl;
  if (!callback && !api && fragment === null) return;
  const binding = getGateyAuthenticatorBindingKey();
  const context = JSON.stringify([binding, api, callback]);
  const pool = settings.accountLinkPool || "";
  const client = settings.accountLinkClient || "";
  const enabled = (settings.socialProviders || []).filter(supported) as Provider[];
  let active = true;
  let dialog: HTMLDialogElement | undefined;
  let hungarian = hu();
  const t = (en: string, local: string) => (hungarian ? local : en);

  function assertProfile() {
    requireValid(
      active &&
        binding !== "gatey-authenticator-unavailable" &&
        getGateyAuthenticatorBindingKey() === binding &&
        callback &&
        localUrl(callback, location.origin) === location.origin + new URL(callback).pathname,
    );
    return linkRegion(api, pool, client, getAmplifyConfig().Auth?.Cognito);
  }

  window.addEventListener(
    "wpsuite:backend-profile-changed",
    () => {
      active = false;
      dialog?.remove();
      [pending, signup, oauth].forEach((key) => sessionStorage.removeItem(key));
    },
    { once: true },
  );

  async function identity(fresh = true, expected?: string) {
    const region = assertProfile();
    const tokens = (await loadAuthSession()).tokens;
    const token = tokens?.accessToken;
    const p = token?.payload;
    const now = Math.floor(Date.now() / 1000);
    requireValid(
      token &&
        p &&
        p.iss === "https://cognito-idp." + region + ".amazonaws.com/" + pool &&
        p.client_id === client &&
        p.token_use === "access" &&
        p.sub &&
        p.exp &&
        p.exp > now &&
        typeof p.scope === "string" &&
        p.scope.split(" ").includes("aws.cognito.signin.user.admin"),
    );
    const recent = typeof p.auth_time === "number" && p.auth_time <= now + 5 && now - p.auth_time <= 300;
    if (fresh) requireValid(recent);
    const session = await digest(token.toString());
    if (expected) requireValid(expected === session);
    assertProfile();
    return {
      token: token.toString(),
      session,
      recent,
      region,
      sub: p.sub,
      username: p.username,
      identities: tokens.idToken?.payload.identities,
    };
  }

  async function account() {
    const user = await identity(false);
    const attributes = await loadUserAttributes();
    requireValid(attributes.sub === user.sub);
    const raw = (attributes as Record<string, string>).identities;
    const identities = raw ? JSON.parse(raw) : user.identities || [];
    requireValid(Array.isArray(identities));
    const linked = (key: Provider) => identities.some((item) => item.providerName === providers[key][0]);
    return { ...user, email: attributes.email, verified: attributes.email_verified === "true", linked };
  }

  async function call(path: string, session: string, data: object) {
    const { token } = await identity(true, session);
    return post(api + path, { "Content-Type": "application/json", Authorization: "Bearer " + token }, data);
  }

  // The shared vendor exposes session and attribute reads, but not these Cognito actions.
  async function cognito(
    action:
      | "ChangePassword"
      | "GetUserAttributeVerificationCode"
      | "VerifyUserAttribute"
      | "GetUserAuthFactors"
      | "InitiateAuth"
      | "RespondToAuthChallenge"
      | "GetUser",
    session: string,
    data: object = {},
    proof?: string,
  ) {
    const { token, region } = await identity(true, session);
    return post(
      "https://cognito-idp." + region + ".amazonaws.com/",
      {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": "AWSCognitoIdentityProviderService." + action,
      },
      action === "InitiateAuth" || action === "RespondToAuthChallenge"
        ? data
        : { AccessToken: proof || token, ...data },
    );
  }

  function show(back?: string, preferred?: Provider, receipt?: string, tx?: Transaction, notice?: string) {
    if (dialog?.open) return;
    const modal = element("dialog");
    dialog = modal;
    modal.className = "gatey-connections";
    const title = element("h2", t("Connected accounts", "Kapcsolt fiókok"));
    modal.setAttribute("aria-label", title.textContent!);
    const status = element("p");
    status.setAttribute("role", "status");
    const content = element("div");
    const close = element("button", t("Close", "Bezárás"));
    close.type = "button";
    close.onclick = () => modal.close();
    modal.append(title, status, content, close);
    document.body.append(modal);
    modal.showModal();
    let busy = false;
    let timer: number | undefined;
    modal.oncancel = (event) => {
      if (busy) event.preventDefault();
    };
    modal.onclose = () => {
      clearTimeout(timer);
      modal.remove();
      if (active && back && back !== location.href) location.replace(localUrl(back, location.origin));
    };

    const retry = t(
      "Could not complete the request. Sign in again and check your connections.",
      "A művelet nem sikerült. Jelentkezz be újra, és ellenőrizd a kapcsolataidat.",
    );
    const note = (text: string) => content.append(element("p", text));
    async function run(task: () => Promise<void>, error = retry) {
      if (busy || !active) return;
      busy = true;
      close.disabled = content.inert = true;
      status.textContent = t("Please wait…", "Kérlek, várj…");
      try {
        await task();
        if (status.textContent === t("Please wait…", "Kérlek, várj…")) status.textContent = "";
      } catch {
        clearTimeout(timer);
        status.textContent = error;
        content.replaceChildren();
        // An interrupted finish may already have changed Cognito. Never retry a write.
        if (error === retry && active) {
          const latest = await account().catch(() => undefined);
          if (latest) {
            for (const key of enabled)
              note(
                label(key) +
                  " · " +
                  (latest.linked(key) ? t("Connected", "Kapcsolva") : t("Not connected", "Nincs kapcsolva")),
              );
          }
        }
      } finally {
        busy = false;
        close.disabled = content.inert = false;
      }
    }
    function button(text: string, task: () => Promise<void>, error?: string) {
      const button = element("button", text);
      button.type = "button";
      button.onclick = () => void run(task, error);
      content.append(button);
    }
    function input(text: string, password = false) {
      const label = element("label", text);
      const field = element("input");
      field.type = password ? "password" : "text";
      field.autocomplete = password ? "new-password" : "one-time-code";
      field.maxLength = password ? 256 : 8;
      if (!password) field.inputMode = "numeric";
      label.append(field);
      content.append(label);
      return field;
    }
    function expire(until: number) {
      timer = window.setTimeout(
        () => {
          if (busy) return;
          content.replaceChildren();
          status.textContent = retry;
        },
        Math.max(0, until - Date.now()),
      );
    }
    async function start(key: Provider, session: string, remove: boolean) {
      const proof = verifier();
      const challenge = await digest(proof);
      const until = Date.now() + 300000;
      const provider = providers[key][0];
      const result = await call(remove ? "/unlink/start" : "/start", session, { provider, challenge });
      requireValid(opaque(result.state));
      await identity(true, session);
      if (remove) {
        requireValid(result.challenge === "EMAIL_OTP");
        content.replaceChildren();
        note(
          t(
            "Removing this connection signs you out on all devices.",
            "Leválasztás után minden eszközön újra be kell jelentkezned.",
          ),
        );
        const field = input(t("Code sent by email", "E-mailben kapott kód"));
        expire(until);
        button(t("Disconnect ", "Leválasztás · ") + label(key), async () => {
          requireValid(Date.now() < until && /^\d{6,8}$/.test(field.value));
          const result2 = await call("/unlink/finish", session, {
            state: result.state,
            verifier: proof,
            code: field.value,
          });
          requireValid(result2.provider === provider && result2.linked === false && result2.signInRequired);
          assertProfile();
          back = undefined;
          content.replaceChildren();
          await logout();
          status.textContent = t("Disconnected. Sign in again.", "Sikeres leválasztás. Jelentkezz be újra.");
        });
      } else {
        const url = providerUrl(key, api, result.state, result.url);
        const transaction: Transaction = {
          binding: context,
          provider: key,
          hu: hungarian,
          back: back || location.href,
          until,
          session,
          state: result.state,
          verifier: proof,
        };
        sessionStorage.setItem(pending, JSON.stringify(transaction));
        window.addEventListener(
          "pageshow",
          (event) => {
            if (event.persisted) {
              sessionStorage.removeItem(pending);
              modal.close();
            }
          },
          { once: true },
        );
        location.assign(url);
      }
    }

    const emailOtp = !settings.passwordlessSettings?.hiddenAuthMethods?.includes("EMAIL_OTP");
    async function render() {
      const user = await account();
      content.replaceChildren();
      note(user.email || t("No email address", "Nincs e-mail-cím"));
      if (!user.recent)
        note(
          t(
            "Sign in again before making changes (5 minute limit).",
            "Módosításhoz jelentkezz be újra (5 perces időkorlát).",
          ),
        );
      if (preferred) note(t("Your choice · ", "Választott szolgáltató · ") + label(preferred));
      if (!user.email)
        note(
          t(
            "Add a local email address to connect a provider.",
            "Kapcsoláshoz adj meg egy helyi e-mail-címet.",
          ),
        );
      if (!user.verified && user.email && user.recent) {
        button(t("Verify email", "E-mail-cím igazolása"), async () => {
          const attr = { AttributeName: "email" };
          await cognito("GetUserAttributeVerificationCode", user.session, attr);
          content.replaceChildren();
          const field = input(t("Email verification code", "E-mailben kapott megerősítő kód"));
          button(t("Verify", "Megerősítés"), async () => {
            await cognito("VerifyUserAttribute", user.session, { ...attr, Code: field.value.trim() });
            const current = await account();
            requireValid(
              current.verified && current.session === user.session && current.email === user.email,
            );
            refresh();
            await render();
          });
        });
      }
      const canChange = user.verified && user.email && user.recent;
      const factors =
        canChange && emailOtp
          ? await cognito("GetUserAuthFactors", user.session)
              .then((value) => value.ConfiguredUserAuthFactors)
              .catch(() => undefined)
          : undefined;
      const canUseEmailCode = Array.isArray(factors) && factors.includes("EMAIL_OTP");
      for (const key of enabled) {
        const linked = user.linked(key);
        note(
          label(key) + " · " + (linked ? t("Connected", "Kapcsolva") : t("Not connected", "Nincs kapcsolva")),
        );
        if (!canChange || (linked && !canUseEmailCode)) continue;
        button(
          (linked ? t("Disconnect ", "Leválasztás · ") : t("Connect ", "Kapcsolás · ")) + label(key),
          () => start(key, user.session, linked),
        );
      }
      if (!canUseEmailCode || factors.includes("PASSWORD")) return;
      button(t("Set first password", "Első jelszó beállítása"), async () => {
        requireValid(typeof user.username === "string" && user.username);
        const until = Date.now() + 300000;
        const challenge = await cognito("InitiateAuth", user.session, {
          ClientId: client,
          AuthFlow: "USER_AUTH",
          AuthParameters: { USERNAME: user.username, PREFERRED_CHALLENGE: "EMAIL_OTP" },
        });
        requireValid(challenge.ChallengeName === "EMAIL_OTP" && challenge.Session);
        expire(until);
        content.replaceChildren();
        note(
          t(
            "Only for local accounts without a password. For an existing password use Change password or Forgot password.",
            "Csak jelszó nélküli helyi fiókhoz. Meglévő jelszóhoz válaszd a jelszó módosítását vagy az elfelejtett jelszó lehetőséget.",
          ),
        );
        const code = input(t("New code sent by email", "E-mailben kapott új kód"));
        const password = input(t("New password", "Új jelszó"), true);
        const confirm = input(t("Confirm new password", "Új jelszó ismét"), true);
        button(
          t("Save password", "Jelszó mentése"),
          async () => {
            if (!password.value || password.value !== confirm.value) {
              status.textContent = t("Enter matching passwords.", "Adj meg két egyező jelszót.");
              return;
            }
            const current = await account();
            requireValid(
              current.verified && current.email === user.email && current.session === user.session,
            );
            requireValid(Date.now() < until && /^\d{6,8}$/.test(code.value));
            const result = await cognito("RespondToAuthChallenge", user.session, {
              ClientId: client,
              ChallengeName: "EMAIL_OTP",
              Session: challenge.Session,
              ChallengeResponses: { USERNAME: user.username, EMAIL_OTP_CODE: code.value },
            });
            code.value = "";
            const proof = result.AuthenticationResult?.AccessToken;
            requireValid(typeof proof === "string" && proof);
            // Keep the new OTP session out of Amplify storage. Verify its owner with Cognito.
            const local = await cognito("GetUser", user.session, {}, proof);
            const attributes = Object.fromEntries(
              local.UserAttributes.map((item: { Name: string; Value: string }) => [item.Name, item.Value]),
            );
            requireValid(
              local.Username === user.username &&
                attributes.sub === user.sub &&
                attributes.email === user.email &&
                attributes.email_verified === "true",
            );
            const request = cognito(
              "ChangePassword",
              user.session,
              { ProposedPassword: password.value },
              proof,
            );
            password.value = confirm.value = "";
            await request;
            clearTimeout(timer);
            content.replaceChildren();
            status.textContent = t("Password saved.", "Jelszó elmentve.");
          },
          t(
            "Cannot set a first password. Check the password policy or use password reset if you already have one.",
            "Nem állítható be első jelszó. Ellenőrizd a jelszókövetelményeket. Meglévő jelszónál kérj jelszó-visszaállítást.",
          ),
        );
      });
    }

    if (notice) status.textContent = notice;
    else if (tx)
      void run(async () => {
        const user = await account();
        requireValid(user.recent && user.verified && user.email && enabled.includes(tx.provider));
        const check = () => {
          checkIntent(tx, context, location.origin, Date.now());
          return checkReceipt(tx, receipt || "", user.session);
        };
        check();
        expire(tx.until);
        note(
          t(
            "Connect the selected provider to this account?",
            "Összekapcsolod a kiválasztott szolgáltatót ezzel a fiókkal?",
          ),
        );
        note(label(tx.provider) + " · " + user.email);
        button(t("Confirm connection", "Kapcsolás jóváhagyása"), async () => {
          const result = await call("/finish", user.session, {
            state: tx.state,
            verifier: tx.verifier,
            receipt: check(),
          });
          requireValid(result.provider === providers[tx.provider][0] && result.linked === true);
          clearTimeout(timer);
          await identity(false, user.session);
          const renewed = await loadAuthSession({ forceRefresh: true });
          requireValid(renewed.tokens?.accessToken.payload.sub === user.sub);
          refresh();
          await render();
        });
      });
    else void run(render);
  }

  try {
    const failed = take<Intent>(prefix + "failure");
    if (failed && checkIntent(failed, binding, location.origin, Date.now()) === location.href) {
      show(
        undefined,
        undefined,
        undefined,
        undefined,
        t(
          "Sign in locally or register first, then connect the provider from your account.",
          "Lépj be helyi fiókkal vagy regisztrálj, majd kapcsold hozzá a szolgáltatót a fiókodban.",
        ),
      );
    }
  } catch {
    /* No matching login attempt in this tab. */
  }

  window.addEventListener("gatey:social-choice", (event) => {
    const { provider, register } = (event as CustomEvent).detail;
    if (!active || !enabled.includes(provider)) return;
    try {
      if (register) assertProfile();
      else sessionStorage.removeItem(signup);
      const intent: Intent = {
        binding: register ? context : binding,
        provider,
        hu: hu(),
        back: localUrl(location.href, location.origin),
        until: Date.now() + 900000,
      };
      sessionStorage.setItem(register ? signup : oauth, JSON.stringify(intent));
      event.preventDefault();
    } catch {
      /* The form remains available when storage is disabled. */
    }
  });
  if (!api) return;
  if (fragment === null) {
    // Returning without a receipt (including browser Back) cancels the outstanding proof.
    try {
      sessionStorage.removeItem(pending);
    } catch {
      /* Storage unavailable. */
    }
  }
  window.addEventListener("gatey:local-login", (event) => {
    try {
      const intent = take<Intent>(signup);
      if (!intent || !enabled.includes(intent.provider)) return;
      checkIntent(intent, context, location.origin, Date.now());
      assertProfile();
      const destination = (event as CustomEvent).detail;
      const back = destination ? localUrl(destination, location.origin) : undefined;
      event.preventDefault();
      show(back, intent.provider);
    } catch {
      /* Stale registration intent. */
    }
  });

  if (fragment !== null) {
    const receipt = fragment;
    fragment = null;
    try {
      assertProfile();
      requireValid(location.origin + location.pathname === new URL(callback!).href && !location.search);
      const tx = take<Transaction>(pending);
      const back = checkIntent(tx, context, location.origin, Date.now());
      hungarian = tx.hu;
      show(back, tx.provider, receipt, tx);
    } catch {
      show(
        undefined,
        undefined,
        undefined,
        undefined,
        t("Connection expired. Start again.", "A kapcsolás lejárt. Indítsd újra."),
      );
    }
  }
  for (const container of document.querySelectorAll("[data-gatey-connections]")) {
    const button = element("button", t("Connected accounts", "Kapcsolt fiókok"));
    button.type = "button";
    button.className = "gatey-connections-open";
    button.onclick = () => show();
    container.replaceChildren(button);
  }
}
