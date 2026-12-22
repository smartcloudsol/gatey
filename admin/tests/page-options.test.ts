import assert from "node:assert/strict";
import test from "node:test";
import { pageOptionsFor } from "../src/page-options.ts";

const page = (link?: string, slug = "offline", id = 1) => ({
  link,
  slug,
  id,
  title: { rendered: slug },
});
test("preserves nested translated paths and provides unique values to Mantine", () => {
  const options = pageOptionsFor(
    [
      page("https://site.test/"),
      page("https://site.test/jatek/offline/"),
      page("/en/play/offline/"),
      page("/en/play/offline"),
      page("/jatek/online/", "online"),
      page("/en/play/online/", "online"),
    ],
    { show_on_front: "posts" },
  );
  assert.deepEqual(
    options.map((x) => x.value),
    [
      "/",
      "/jatek/offline",
      "/en/play/offline",
      "/jatek/online",
      "/en/play/online",
    ],
  );
  assert.equal(options[0].label, "Homepage / Posts page");
});
test("filtered REST results do not crash or introduce unsafe redirect values", () => {
  const values = pageOptionsFor(
    [
      page(),
      page(),
      page("/?page_id=7", "news", 7),
      page("javascript:alert(1)", "invalid/slug"),
      page("https://site.test//external.test", "/invalid"),
    ],
    { page_for_posts: 7 },
  );
  assert.deepEqual(
    values.map((x) => x.value),
    ["/", "/offline", "/news"],
  );
  assert.equal(values[2].label, "news (Posts page)");
});
