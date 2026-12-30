import {
  resolveGateyTarget,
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

import { reauthenticate, resolvePresentation, type PresentationSettings } from "./social-reauth";

const prefix = "gatey.social.";
const pending = prefix + "link";
const resume = prefix + "resume";
type Resume = Intent & { owner: string; remove: boolean; authTime: number };
const signup = prefix + "signup";
const oauth = prefix + "oauth";
const response = new URLSearchParams(location.hash.slice(1));
let fragment = response.get("wpsuite_link");
if (fragment !== null) {
  history.replaceState(history.state, "", location.pathname + location.search);
  if (response.size !== 1) fragment = "";
}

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

class LinkError extends Error {
  constructor(
    readonly code: "REAUTH_REQUIRED" | "LINK_BUSY" | "LINK_EXPIRED",
    readonly wait = 0,
  ) {
    super(code);
  }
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
  if (!result.ok && headers.Authorization && result.status === 400) {
    const { error, retryAfterSeconds } = await result.json();
    if (error === "REAUTH_REQUIRED" || error === "LINK_EXPIRED") throw new LinkError(error);
    if (
      error === "LINK_BUSY" &&
      Number.isInteger(retryAfterSeconds) &&
      retryAfterSeconds > 0 &&
      retryAfterSeconds <= 60
    )
      throw new LinkError(error, retryAfterSeconds);
  }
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

export function setupSocial(
  settings: Settings,
  refresh: () => void,
  logout: (returnToLogin?: string) => Promise<void>,
  presentation?: () => PresentationSettings,
) {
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
  const hu = () => /^hu\b/i.test(resolvePresentation(presentation?.()).language);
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
      dialog?.close();
      dialog?.remove();
      [pending, signup, oauth, resume].forEach((key) => sessionStorage.removeItem(key));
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
        typeof p.sub === "string" &&
        p.sub &&
        typeof p.username === "string" &&
        p.username &&
        typeof p.auth_time === "number" &&
        Number.isSafeInteger(p.auth_time) &&
        p.auth_time <= now + 5 &&
        p.exp &&
        p.exp > now &&
        typeof p.scope === "string" &&
        p.scope.split(" ").includes("aws.cognito.signin.user.admin"),
    );
    const recent = now - p.auth_time <= 300;

    const session = await digest(token.toString());
    if (expected) requireValid(expected === session);
    if (fresh && !recent) throw new LinkError("REAUTH_REQUIRED");
    assertProfile();
    return {
      token: token.toString(),
      session,
      recent,
      authTime: p.auth_time,
      validUntil: Math.min(p.exp, p.auth_time + 301) * 1000,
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
    // GetUser reflects a completed write even when a cached ID token does not.
    const identities = raw ? JSON.parse(raw) : user.identities || [];
    requireValid(Array.isArray(identities));
    const linked = (key: Provider) => identities.some((item) => item.providerName === providers[key][0]);
    const owner = await digest(JSON.stringify([pool, client, user.sub, user.username, attributes.email]));
    await identity(false, user.session);
    return {
      ...user,
      owner,
      email: attributes.email,
      verified: attributes.email_verified === "true",
      linked,
    };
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
    const { token, region } = await identity(action !== "GetUserAuthFactors", session);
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

  type Account = Awaited<ReturnType<typeof account>>;
  async function factorsFor(user: Account): Promise<string[]> {
    // The managed web client supports USER_AUTH. Cognito reports only first
    // factors configured for this user and available in this pool.
    const { ConfiguredUserAuthFactors: factors } = await cognito("GetUserAuthFactors", user.session);
    requireValid(Array.isArray(factors));
    return factors;
  }
  // Hiding a login option does not imply the user lacks that credential.
  const canEmail = (factors: string[]) =>
    factors.includes("EMAIL_OTP") && !settings.passwordlessSettings?.hiddenAuthMethods?.includes("EMAIL_OTP");

  function show(
    back?: string,
    preferred?: Provider,
    receipt?: string,
    tx?: Transaction,
    notice?: string,
    returning?: Resume,
  ) {
    if (dialog?.open) return;
    const view = resolvePresentation(presentation?.());
    if (!tx && !returning) hungarian = /^hu\b/i.test(view.language);
    const modal = element("dialog");
    modal.lang = view.language;
    modal.dir = view.direction;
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
    let challenge: AbortController | undefined;
    let operation: { key: Provider; remove: boolean; user: Account } | undefined;
    let timer: number | undefined;
    const stopChallenge = () => {
      challenge?.abort();
      challenge = undefined;
    };
    const clear = () => {
      clearTimeout(timer);
      stopChallenge();
      close.hidden = false;
      content.replaceChildren();
    };
    const leave = () => {
      stopChallenge();
      back = undefined;
      if (modal.open) modal.close();
    };
    window.addEventListener("pagehide", leave, { once: true });
    modal.oncancel = (event) => {
      if (busy) event.preventDefault();
    };
    modal.onclose = () => {
      window.removeEventListener("pagehide", leave);
      clear();
      modal.remove();
      if (active && back && back !== location.href) location.replace(localUrl(back, location.origin));
    };

    const retry = t(
      "The result is uncertain. Check your connections before starting again.",
      "A művelet eredménye bizonytalan. Újrakezdés előtt ellenőrizd a kapcsolataidat.",
    );
    const note = (text: string) => content.append(element("p", text));
    async function run(task: () => Promise<void>, error = retry) {
      if (busy || !active || !modal.open) return;
      busy = true;
      close.disabled = content.inert = true;
      status.textContent = t("Please wait…", "Kérlek, várj…");
      try {
        await task();
        if (status.textContent === t("Please wait…", "Kérlek, várj…")) status.textContent = "";
      } catch (failure) {
        clear();
        if (!active || !modal.open) return;
        if (failure instanceof LinkError && operation) {
          const { user, key, remove } = operation;
          if (failure.code === "REAUTH_REQUIRED") prompt(user, key, remove);
          else if (failure.code === "LINK_BUSY") waitForLock(user, key, remove, failure.wait);
          else expired(user, key, remove);
          return;
        }
        status.textContent = error;
        // An interrupted finish may already have changed Cognito. Never retry a write.
        if (error === retry && active) {
          const latest = await account().catch(() => undefined);
          if (latest && (!operation || operation.user.owner === latest.owner)) {
            for (const key of enabled)
              note(
                label(key) +
                  " · " +
                  (latest.linked(key) ? t("Connected", "Kapcsolva") : t("Not connected", "Nincs kapcsolva")),
              );
          }
          button(t("Refresh connections", "Kapcsolatok frissítése"), render);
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
      return button;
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
    function expire(until: number, onExpiry?: () => void) {
      timer = window.setTimeout(
        () => {
          if (busy) return;
          if (onExpiry) return onExpiry();
          clear();
          status.textContent = retry;
        },
        Math.max(0, until - Date.now()),
      );
    }
    async function same(user: Account) {
      const current = await account();
      requireValid(
        modal.open &&
          user.verified &&
          current.verified &&
          current.owner === user.owner &&
          current.session === user.session,
      );
      return current;
    }

    async function begin(user: Account, key: Provider, remove: boolean) {
      clearTimeout(timer);
      operation = { user, key, remove };
      const current = await same(user);
      requireValid(enabled.includes(key) && current.linked(key) === remove);
      if (!current.recent || current.validUntil - Date.now() < 60000) return prompt(current, key, remove);
      if (remove) requireValid(canEmail(await factorsFor(current)));
      return start(key, current, remove);
    }

    function waitForLock(user: Account, key: Provider, remove: boolean, seconds: number) {
      clear();
      const until = performance.now() + seconds * 1000;
      const again = button(t("Try again", "Újrapróbálás") + " · " + label(key), () =>
        begin(user, key, remove),
      );
      const tick = () => {
        const n = Math.max(0, Math.ceil((until - performance.now()) / 1000));
        again.disabled = n > 0;
        status.textContent = n
          ? t(
              "Another connection is possible in " + n + " seconds.",
              "Újabb műveletet " + n + " másodperc múlva indíthatsz.",
            )
          : t("You can try again.", "Újra próbálkozhatsz.");
        if (n) timer = window.setTimeout(tick, 1000);
      };
      tick();
      button(t("Refresh connections", "Kapcsolatok frissítése"), render);
    }

    function expired(user: Account, key: Provider, remove: boolean) {
      clear();
      status.textContent = t("Connection expired.", "A kapcsolás ideje lejárt.");
      button(t("Start again", "Újrakezdés") + " · " + label(key), () => begin(user, key, remove));
    }

    function prompt(user: Account, key: Provider, remove: boolean) {
      clear();
      close.hidden = true;
      status.textContent = t(
        "Confirm your identity to continue.",
        "A folytatáshoz erősítsd meg, hogy te vagy az.",
      );
      note(label(key) + " · " + user.email);
      const until = Date.now() + 300000;
      const cancel = () => {
        clear();
        status.textContent = t("Cancelled.", "A műveletet megszakítottad.");
        button(t("Refresh connections", "Kapcsolatok frissítése"), render);
      };
      expire(until, cancel);
      const regular = () => {
        if (!settings.signInPage) return;
        button(
          t("Sign out and return via the sign-in page", "Kijelentkezés és új belépés"),
          async () => {
            await same(user);
            const target = localUrl(resolveGateyTarget(settings.signInPage) || "", location.origin);
            const intent: Resume = {
              binding: context,
              provider: key,
              remove,
              hu: hungarian,
              owner: user.owner,
              authTime: user.authTime,
              until,
              back: localUrl(back || location.href, location.origin),
            };
            requireValid(Date.now() < until);
            sessionStorage.setItem(resume, JSON.stringify(intent));
            back = undefined;
            stopChallenge();
            await logout(target);
          },
        ).className = "gatey-reauth-fallback";
      };
      button(t("Verify identity", "Azonosítás"), async () => {
        await same(user);
        requireValid(user.email && Date.now() < until);
        const methods = await factorsFor(user).catch(() => []);
        clear();
        close.hidden = true;
        const auth = new AbortController();
        challenge = auth;
        const frame = element("iframe");
        frame.title = t("Sign in again", "Újbóli azonosítás");
        frame.className = "gatey-reauth";
        content.append(frame);
        frame.contentDocument?.addEventListener(
          "keydown",
          (event) => {
            if (event.key === "Escape" && !busy) cancel();
          },
          { signal: auth.signal },
        );
        button(t("Cancel", "Mégse"), async () => cancel());
        expire(until, cancel);
        const failed = () => {
          if (auth.signal.aborted || !modal.open) return;
          clear();
          status.textContent = t(
            "Could not verify the same account. No connection started.",
            "Nem sikerült ugyanazt a fiókot igazolni. A kapcsolás nem indult el.",
          );
          button(t("Refresh connections", "Kapcsolatok frissítése"), render);
        };
        const finished = (success: boolean) => {
          if (!success) return failed();
          void run(async () => {
            clear();
            const next = await account();
            requireValid(
              next.owner === user.owner &&
                next.verified &&
                next.authTime > user.authTime &&
                next.session !== user.session &&
                next.recent &&
                Date.now() < until,
            );
            refresh();
            await begin(next, key, remove);
          });
        };
        // Loading is cancellable even when an asset is blocked. Do not retain
        // a verifier, a receipt or a token in the return intent.
        void reauthenticate(
          frame,
          settings,
          methods,
          { sub: user.sub, username: user.username, email: user.email, authTime: user.authTime },
          async () => {
            await same(user);
            requireValid(Date.now() < until);
          },
          auth.signal,
          finished,
          view,
        ).catch(() => {
          if (auth.signal.aborted) return;
          failed();
          regular();
        });
        regular();
      });
      regular();
      button(t("Cancel", "Mégse"), async () => cancel());
    }

    async function start(key: Provider, user: Account, remove: boolean) {
      const session = user.session;
      const proof = verifier();
      const challenge = await digest(proof);
      const until = Math.min(Date.now() + 300000, user.validUntil);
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
        expire(until, () => expired(user, key, true));
        button(t("Disconnect ", "Leválasztás · ") + label(key), async () => {
          if (Date.now() >= until) return expired(user, key, true);
          requireValid(/^\d{6,8}$/.test(field.value));
          await same(user);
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
          back: localUrl(back || location.href, location.origin),
          owner: user.owner,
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

    async function render() {
      const user = await account();
      clear();
      operation = undefined;
      note(user.email || t("No email address", "Nincs e-mail-cím"));
      if (!user.recent && !user.verified)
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
      const canChange = user.verified && user.email;
      const factors = canChange ? await factorsFor(user).catch(() => []) : [];
      const canUseEmailCode = canEmail(factors);
      for (const key of enabled) {
        const linked = user.linked(key);
        note(
          label(key) + " · " + (linked ? t("Connected", "Kapcsolva") : t("Not connected", "Nincs kapcsolva")),
        );
        if (!canChange) continue;
        if (linked && !canUseEmailCode) {
          note(
            t(
              "Disconnecting requires a separate local email sign-in code.",
              "A leválasztáshoz külön helyi e-mailes belépési kód szükséges.",
            ),
          );
          continue;
        }
        button(
          (linked ? t("Disconnect ", "Leválasztás · ") : t("Connect ", "Kapcsolás · ")) + label(key),
          () => begin(user, key, linked),
        );
      }
      if (
        !user.recent ||
        !canUseEmailCode ||
        factors.includes("PASSWORD") ||
        settings.passwordlessSettings?.hiddenAuthMethods?.includes("PASSWORD")
      )
        return;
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

    if (notice) {
      status.textContent = notice;
      if (api) button(t("Refresh connections", "Kapcsolatok frissítése"), render);
    } else if (returning)
      void run(async () => {
        const user = await account();
        requireValid(
          user.owner === returning.owner &&
            user.verified &&
            user.recent &&
            user.authTime > returning.authTime &&
            typeof returning.remove === "boolean" &&
            Date.now() < returning.until,
        );
        await begin(user, returning.provider, returning.remove);
      });
    else if (tx)
      void run(async () => {
        const user = await account();
        requireValid(
          user.verified &&
            user.email &&
            enabled.includes(tx.provider) &&
            (!tx.owner || tx.owner === user.owner),
        );
        // A refresh can rotate the access token during a provider round trip.
        // Never attach an existing receipt to the replacement token.
        if (tx.owner === user.owner && tx.session !== user.session) {
          checkReceipt(tx, receipt || "", tx.session);
          return expired(user, tx.provider, false);
        }
        const proof = checkReceipt(tx, receipt || "", user.session);
        operation = { user, key: tx.provider, remove: false };
        if (proof === "cancelled") {
          status.textContent = t("You cancelled the connection.", "A kapcsolást megszakítottad.");
          button(t("Refresh connections", "Kapcsolatok frissítése"), render);
          return;
        }
        const until = Math.min(user.validUntil, tx.until);
        if (Date.now() >= until) return expired(user, tx.provider, false);
        expire(until, () => expired(user, tx.provider, false));
        note(
          t(
            "Connect the selected provider to this account?",
            "Összekapcsolod a kiválasztott szolgáltatót ezzel a fiókkal?",
          ),
        );
        note(label(tx.provider) + " · " + user.email);
        button(t("Confirm connection", "Kapcsolás jóváhagyása"), async () => {
          await same(user);
          if (Date.now() >= until) return expired(user, tx.provider, false);
          const result = await call("/finish", user.session, {
            state: tx.state,
            verifier: tx.verifier,
            receipt: proof,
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
      sessionStorage.removeItem(resume);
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
      const returning = take<Resume>(resume);
      if (returning) {
        assertProfile();
        requireValid(
          enabled.includes(returning.provider) &&
            opaque(returning.owner) &&
            Number.isSafeInteger(returning.authTime),
        );
        const back = checkIntent(returning, context, location.origin, Date.now());
        event.preventDefault();
        hungarian = returning.hu;
        show(back, returning.provider, undefined, undefined, undefined, returning);
        return;
      }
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
      // Expired proofs can only open a new flow, never supply navigation.
      const expired = tx && Number.isSafeInteger(tx.until) && tx.until <= Date.now();
      if (expired) requireValid(tx.binding === context && supported(tx.provider));
      const back = expired ? undefined : checkIntent(tx, context, location.origin, Date.now());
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
