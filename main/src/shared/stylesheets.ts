type GateyRuntimeConstants = {
  authenticatorViewCssHref?: string | null;
  wpsuiteThemeCssHref?: string | null;
  wpsuiteThemeCssHrefs?: string[];
};

function getGateyRuntimeConstants(): GateyRuntimeConstants {
  return (
    (
      globalThis as typeof globalThis & {
        WpSuite?: {
          constants?: {
            gatey?: GateyRuntimeConstants;
          };
        };
      }
    ).WpSuite?.constants?.gatey ?? {}
  );
}

export function getAuthenticatorShadowStylesheets(): string[] {
  const { authenticatorViewCssHref } = getGateyRuntimeConstants();
  return [authenticatorViewCssHref, ...getGateySharedShadowStylesheets()].filter(
    (href): href is string => typeof href === "string" && href.length > 0,
  );
}

export function getGateySharedShadowStylesheets(): string[] {
  const { wpsuiteThemeCssHref, wpsuiteThemeCssHrefs } = getGateyRuntimeConstants();
  const urls = Array.isArray(wpsuiteThemeCssHrefs) && wpsuiteThemeCssHrefs.length > 0
    ? wpsuiteThemeCssHrefs
    : [wpsuiteThemeCssHref];
  return Array.from(new Set(urls.filter(
    (href): href is string => typeof href === "string" && href.length > 0,
  )));
}
