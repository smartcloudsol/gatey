export const providers = {
  google: ["Google", "accounts.google.com"],
  facebook: ["Facebook", "www.facebook.com"],
  apple: ["SignInWithApple", "appleid.apple.com"],
  amazon: ["LoginWithAmazon", "www.amazon.com"],
} as const;
export type Provider = keyof typeof providers;
export const supported = (name: unknown): name is Provider =>
  typeof name === "string" && Object.hasOwn(providers, name);

export function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid account transaction");
}

export const opaque = (s: unknown): s is string => typeof s === "string" && /^[\w-]{43}$/.test(s);

export function localUrl(url: string, origin: string) {
  const u = new URL(url);
  requireValid(u.protocol === "https:" && u.origin === origin && !u.username && !u.password);
  return u.href;
}

export function linkRegion(
  api: string,
  pool: string,
  client: string,
  config: { userPoolId?: string; userPoolClientId?: string } | undefined,
) {
  const region = /^([a-z0-9-]+)_[a-zA-Z0-9]+$/.exec(pool)?.[1];
  requireValid(region && config?.userPoolId === pool && client && config.userPoolClientId === client);
  requireValid(
    /^https:\/\/[a-z0-9]{10}\.execute-api\.[a-z0-9-]+\.amazonaws\.com$/.test(api) &&
      api.endsWith("." + region + ".amazonaws.com"),
  );
  return region;
}

export function providerUrl(provider: Provider, api: string, state: string, url: string) {
  const u = new URL(url);
  const [name, host] = providers[provider];
  requireValid(
    opaque(state) &&
      u.origin === "https://" + host &&
      !u.username &&
      !u.password &&
      u.searchParams.getAll("state").length === 1 &&
      u.searchParams.get("state") === state &&
      u.searchParams.getAll("redirect_uri").length === 1 &&
      u.searchParams.get("redirect_uri") === api + "/callback/" + name,
  );
  return u.href;
}

export type Intent = {
  binding: string;
  until: number;
  back: string;
  provider: Provider;
  hu: boolean;
};

export type Transaction = Intent & { owner?: string; state: string; verifier: string; session: string };

export function checkIntent(intent: Intent, binding: string, origin: string, now: number) {
  requireValid(
    intent &&
      supported(intent.provider) &&
      intent.binding === binding &&
      Number.isSafeInteger(intent.until) &&
      now < intent.until,
  );
  return localUrl(intent.back, origin);
}

export function checkReceipt(tx: Transaction, fragment: string, session: string) {
  const [state, receipt, ...rest] = fragment.split(".");
  requireValid(
    !rest.length &&
      opaque(state) &&
      (opaque(receipt) || receipt === "cancelled") &&
      opaque(tx.verifier) &&
      tx.session === session &&
      tx.state === state,
  );
  return receipt;
}

const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

export const verifier = () => encode(crypto.getRandomValues(new Uint8Array(32)));
export const digest = async (value: string) =>
  encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
