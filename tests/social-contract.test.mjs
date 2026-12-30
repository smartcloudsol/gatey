import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkIntent,
  checkReceipt,
  digest,
  linkRegion,
  localUrl,
  providerUrl,
  providers,
  supported,
  verifier,
} from "../main/src/social-contract.ts";

const origin = "https://app.example.org";
const api = "https://abcdefgh12.execute-api.eu-central-1.amazonaws.com";
const pool = "eu-central-1_Example";
const config = { userPoolId: pool, userPoolClientId: "client" };
const binding = "profile+pool+client+api+callback";
const tx = {
  binding,
  provider: "google",
  until: 300000,
  back: origin + "/account/?ref=one",
  verifier: verifier(),
  state: verifier(),
  session: await digest("first"),
};

test("API is bound to the active pool, client and region", () => {
  assert.equal(linkRegion(api, pool, "client", config), "eu-central-1");
  for (const invalid of [
    api + "/",
    api + ".example.org",
    api.replace("https:", "http:"),
    api.replace("eu-central-1", "us-east-1"),
    api + "@other.example.org",
    api + "?other",
  ]) {
    assert.throws(() => linkRegion(invalid, pool, "client", config));
  }
  assert.throws(() => linkRegion(api, pool, "other", config));
  assert.throws(() => linkRegion(api, pool + "2", "client", config));
});

test("reject expired and foreign returns and preserve local navigation", () => {
  assert.equal(checkIntent(tx, binding, origin, 299999), tx.back);
  assert.throws(() => checkIntent(tx, binding, origin, 300000));
  assert.throws(() => checkIntent(tx, "another", origin, 0));
  assert.throws(() => checkIntent({ ...tx, provider: "constructor" }, binding, origin, 0));
  for (const invalid of [
    "//external.example.org",
    "https://app.example.org.example.com",
    "https://name@app.example.org",
    "http://app.example.org",
    "javascript:void(0)",
  ]) {
    assert.throws(() => localUrl(invalid, origin));
  }
});

test("require tab proof, state, receipt and original session", async () => {
  const receipt = verifier();
  const fragment = tx.state + "." + receipt;
  assert.equal(checkReceipt(tx, fragment, tx.session), receipt);
  assert.equal(checkReceipt(tx, tx.state + ".cancelled", tx.session), "cancelled");
  assert.throws(() => checkReceipt(tx, verifier() + ".cancelled", tx.session));
  for (const invalid of ["", fragment + ".extra", verifier() + "." + receipt, tx.state + ".abc"]) {
    assert.throws(() => checkReceipt(tx, invalid, tx.session));
  }
  assert.throws(() => checkReceipt({ ...tx, verifier: "" }, fragment, tx.session));
  const other = await digest("other");
  assert.throws(() => checkReceipt(tx, fragment, other));
  assert.match(await digest(tx.verifier), /^[a-zA-Z0-9_-]{43}$/);
});

test("allow only the expected provider, transaction and API callback", () => {
  for (const [provider, [id, host]] of Object.entries(providers)) {
    assert(supported(provider));
    const url = new URL("https://" + host + "/authorize");
    url.searchParams.set("state", tx.state);
    url.searchParams.set("redirect_uri", api + "/callback/" + id);
    const validate = (href) => providerUrl(provider, api, tx.state, href);
    assert.equal(validate(url.href), url.href);
    for (const invalid of [
      url.href.replace(host, host + ".example.org"),
      url.href + "&state=other",
      url.href.replace(tx.state, verifier()),
      url.href.replace("abcdefgh12", "xxxxxxxxxx"),
    ]) {
      assert.throws(() => validate(invalid));
    }
  }
});
