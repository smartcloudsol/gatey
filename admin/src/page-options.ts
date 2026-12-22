export interface WpPage {
  id: number;
  slug: string;
  link?: string;
  title: { rendered: string };
}

export interface WpReadingSettings {
  page_on_front?: number;
  page_for_posts?: number;
  show_on_front?: "page" | "posts";
}

function pagePath(page: WpPage) {
  // Child pages and translations can share a slug. Use the actual permalink.
  if (page.link) {
    try {
      const url = new URL(page.link, "https://wordpress.invalid");
      if (
        /^https?:$/.test(url.protocol) &&
        !url.search &&
        !url.pathname.startsWith("//")
      ) {
        return url.pathname.replace(/\/+$/, "") || "/";
      }
    } catch {
      // A filtered REST response may have no usable permalink.
    }
  }
  return page.slug && !/[/?#\\]/.test(page.slug) ? "/" + page.slug : "";
}

export function pageOptionsFor(pages: WpPage[], reading: WpReadingSettings) {
  const options = new Map<string, string>([
    [
      "/",
      reading.show_on_front === "posts" ? "Homepage / Posts page" : "Homepage",
    ],
  ]);
  for (const page of pages) {
    const path = pagePath(page);
    if (!path || options.has(path)) continue;
    const label = page.title.rendered || path;
    options.set(
      path,
      page.id === Number(reading.page_for_posts)
        ? label + " (Posts page)"
        : label,
    );
  }
  return Array.from(options, ([value, label]) => ({ value, label }));
}
