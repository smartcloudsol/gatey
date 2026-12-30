import type { Settings } from "@smart-cloud/gatey-core";
import { getLocaleDirection, getSiteLocaleRuntime, resolveComponentLocale } from "@smart-cloud/wpsuite-core";
import { getAuthenticatorShadowStylesheets } from "./shared/stylesheets";
import { createScopedAuthenticatorTranslations, type TranslationCatalog } from "./shared/scoped-translations";
import { localUrl, requireValid } from "./social-contract";

type Vendor = {
  Amplify: typeof import("aws-amplify").Amplify;
  Hub: typeof import("aws-amplify/utils").Hub;
  Authenticator: typeof import("@smart-cloud/aws-amplify-ui-react").Authenticator;
  AuthenticatorI18nProvider: typeof import("@smart-cloud/aws-amplify-ui-react").AuthenticatorI18nProvider;
  translations: TranslationCatalog;
  fetchUserAttributes: typeof import("aws-amplify/auth").fetchUserAttributes;
  cognitoUserPoolsTokenProvider: typeof import("aws-amplify/auth/cognito").cognitoUserPoolsTokenProvider;
};
type Runtime = Window & {
  WpSuiteAmplify: Vendor;
  WpSuite: { constants: { gatey: { amplifyUiHref: string; authenticatorViewCssHref?: string } } };
  React: typeof import("react");
  ReactDOM: typeof import("react-dom/client");
  ReactJSXRuntime: unknown;
};

export type PresentationSettings = {
  language?: string | null;
  direction?: "auto" | "ltr" | "rtl" | null;
  customTranslations?: TranslationCatalog | null;
};

export function resolvePresentation(settings?: PresentationSettings) {
  const language = resolveComponentLocale(undefined, settings?.language, getSiteLocaleRuntime().getSnapshot().locale);
  const direction = settings?.direction;
  return {
    language,
    direction: direction && direction !== "auto" ? direction : getLocaleDirection(language),
    customTranslations: settings?.customTranslations,
    defaultLocale: (globalThis.WpSuite?.siteSettings as { customTranslationsDefaultLocale?: string } | undefined)
      ?.customTranslationsDefaultLocale,
  };
}

function loadStyles(doc: Document, signal: AbortSignal) {
  const pending = new Set<HTMLLinkElement>();
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      for (const link of pending) link.onload = link.onerror = null;
      resolve();
    };
    const timer = setTimeout(finish, 2500);
    signal.addEventListener("abort", finish, { once: true });
    for (const href of new Set(getAuthenticatorShadowStylesheets())) {
      const link = doc.createElement("link");
      try {
        link.href = localUrl(new URL(href, location.href).href, location.origin);
      } catch {
        continue;
      }
      pending.add(link);
      link.rel = "stylesheet";
      link.onload = link.onerror = () => {
        pending.delete(link);
        if (!pending.size) finish();
      };
      doc.head.append(link);
    }
    if (!pending.size) finish();
  });
}

function memory() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
}

// A second Authenticator must never sign the current player out, overwrite the
// active SDK's configuration or store credentials before ownership is proven.
export async function reauthenticate(
  frame: HTMLIFrameElement,
  settings: Settings,
  factors: string[],
  owner: { sub: string; username: string; email: string; authTime: number },
  checkCurrent: () => Promise<void>,
  signal: AbortSignal,
  onResult: (success: boolean) => void,
  view = resolvePresentation(),
) {
  const parent = window as unknown as Runtime;
  const child = frame.contentWindow as Runtime;
  const doc = child.document;
  const assets = parent.WpSuite.constants.gatey;
  const ui = new URL(localUrl(assets.amplifyUiHref, location.origin));
  requireValid(ui.pathname.endsWith("/amplify-ui.min.js"));
  const sdk = new URL(ui.href);
  sdk.pathname = sdk.pathname.replace(/amplify-ui\.min\.js$/, "amplify-sdk.min.js");
  const current = parent.WpSuiteAmplify;
  const config = current.Amplify.getConfig().Auth?.Cognito;
  requireValid(
    config?.userPoolId &&
      config.userPoolClientId &&
      config.userPoolId === settings.accountLinkPool &&
      config.userPoolClientId === settings.accountLinkClient,
  );
  const storage = memory();
  const transient = memory();
  Object.defineProperties(child, { localStorage: { value: storage }, sessionStorage: { value: transient } });
  const { React, ReactDOM, ReactJSXRuntime } = parent;
  Object.assign(child, { React, ReactDOM, ReactJSXRuntime });
  // The fork normally syncs documentElement.lang into the profile on sign-in.
  // A reauthentication must never edit either account, even on a mismatch.
  doc.body.lang = view.language;
  doc.body.dir = view.direction;
  doc.body.style.margin = "0";
  const inherited = getComputedStyle(frame.parentElement!);
  doc.body.style.fontFamily = inherited.fontFamily;
  for (const name of inherited) {
    if (name.startsWith("--wp--preset--")) {
      doc.documentElement.style.setProperty(name, inherited.getPropertyValue(name));
    }
  }
  const styles = loadStyles(doc, signal);
  signal.addEventListener(
    "abort",
    () => {
      storage.clear();
      transient.clear();
    },
    { once: true },
  );
  async function load(url: URL) {
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const script = doc.createElement("script");
      script.src = url.href;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Authenticator unavailable"));
      doc.head.append(script);
    });
    signal.throwIfAborted();
  }
  await load(sdk);
  const isolated = child.WpSuiteAmplify;
  requireValid(isolated && isolated !== current);
  const tokens = isolated.cognitoUserPoolsTokenProvider;
  const auth = { Cognito: { userPoolId: config.userPoolId, userPoolClientId: config.userPoolClientId } };
  tokens.setAuthConfig(auth);
  tokens.setKeyValueStorage({
    async getItem(key) {
      return storage.getItem(key);
    },
    async setItem(key, value) {
      storage.setItem(key, value);
    },
    async removeItem(key) {
      storage.removeItem(key);
    },
    async clear() {
      storage.clear();
    },
  });
  isolated.Amplify.configure({ Auth: auth }, { Auth: { tokenProvider: tokens } });
  await Promise.all([load(ui), styles]);
  signal.throwIfAborted();
  const methods = ["PASSWORD", "EMAIL_OTP", "SMS_OTP", "WEB_AUTHN"] as const;
  const hiddenAuthMethods = methods.filter(
    (method) =>
      !factors.includes(method) || settings.passwordlessSettings?.hiddenAuthMethods?.includes(method),
  );
  requireValid(hiddenAuthMethods.length < methods.length);
  const preferred = settings.passwordlessSettings?.preferredAuthMethod;
  const mount = doc.createElement("div");
  mount.className = "smartcloud-gatey-authenticator-shadow-root gatey-reauth-root";
  mount.style.display = "flow-root";
  // Resolve Amplify component tokens inside the Hub theme, not on the iframe root.
  const theme = doc.createElement("div");
  theme.setAttribute("data-amplify-theme", "default");
  mount.append(theme);
  doc.body.append(mount);
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => {
      if (signal.aborted) return;
      const height = Math.ceil(mount.getBoundingClientRect().height);
      if (height > 0) frame.style.height = height + "px";
    });
    observer.observe(mount, { box: "border-box" });
    signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  }
  const root = ReactDOM.createRoot(theme);
  let finishing = false;
  const stop = isolated.Hub.listen("auth", ({ payload }) => {
    if (payload.event !== "signedIn" || finishing || signal.aborted) return;
    finishing = true;
    void (async () => {
      const next = await tokens.authTokenStore.loadTokens();
      const p = next?.accessToken.payload;
      const previous = current.cognitoUserPoolsTokenProvider.authTokenStore;
      const original = await previous.loadTokens();
      requireValid(
        next &&
          original &&
          p &&
          next.idToken?.payload.sub === owner.sub &&
          next.idToken.payload.aud === config.userPoolClientId &&
          next.idToken.payload.iss === p.iss &&
          p.iss === original.accessToken.payload.iss &&
          p.client_id === config.userPoolClientId &&
          p.token_use === "access" &&
          p.sub === owner.sub &&
          p.username === owner.username &&
          typeof p.auth_time === "number" &&
          p.auth_time > owner.authTime &&
          p.auth_time <= Date.now() / 1000 + 5 &&
          Date.now() / 1000 - p.auth_time < 240,
      );
      const attrs = await isolated.fetchUserAttributes();
      requireValid(attrs.sub === owner.sub && attrs.email === owner.email && attrs.email_verified === "true");
      await checkCurrent();
      signal.throwIfAborted();
      // The SDK can use an email alias for its cache key. Keep the existing
      // key after verifying both signed usernames and the local sub.
      await previous.storeTokens({ ...next, username: original.username });
      if (!signal.aborted) onResult(true);
    })().catch(() => {
      if (!signal.aborted) onResult(false);
    });
  });
  signal.addEventListener(
    "abort",
    () => {
      stop();
      root.unmount();
    },
    { once: true },
  );
  root.render(
    React.createElement(isolated.AuthenticatorI18nProvider, {
      language: view.language,
      translations: createScopedAuthenticatorTranslations(
        view.language, isolated.translations, view.customTranslations, view.defaultLocale,
      ),
      children: React.createElement(isolated.Authenticator, {
        initialState: "signIn",
        hideSignUp: true,
        socialProviders: [],
        customProviders: [],
        language: view.language,
        loginMechanisms: settings.loginMechanisms,
        passwordless: {
          hiddenAuthMethods,
          preferredAuthMethod: preferred && !hiddenAuthMethods.includes(preferred) ? preferred : undefined,
        },
      }),
    }),
  );
}
