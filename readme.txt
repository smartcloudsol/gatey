=== Gatey - Login & SSO with Amazon Cognito ===
Contributors: smartcloud
Tags: aws, cognito, login, sso, mfa
Requires at least: 6.9
Tested up to: 7.2
Requires PHP: 8.1
Stable tag: 2.6.28
License: MIT
License URI: https://mit-license.org/
Text Domain: gatey

Drag-and-drop Amazon Cognito integration: 22-language screens, Single Sign-on, Multi-Factor Authentication, secure JWT tokens, and more.

== Description ==

Gatey provides a seamless integration with Amazon Cognito for secure, scalable authentication in WordPress. This plugin supports both dynamic WordPress sites and statically generated WordPress frontends.

Gatey is part of the WP Suite product family by Smart Cloud Solutions, Inc. WP Suite keeps WordPress as the CMS and editing layer, while optional connected features can extend selected workflows into modular AWS-backed services for identity, AI, APIs, workflows, protected routes, and static delivery. The free Gatey features described here do not require a WP Suite account or subscription; AWS services are used only where you configure them directly, such as your own Amazon Cognito user pool, or where you enable optional connected features.

https://www.youtube.com/watch?v=xFjEg-LbgHA

Key features include:
  - Amazon Cognito user pool **login** and **registration**
  - Fully localized front-end Authenticator screens in **22 built-in languages**, plus the shared WP Suite localization catalog, with JSON import/export for overriding matching text or adding languages site-wide
  - Single Sign-On (**SSO**) integration with Social login, SAML, and OIDC providers
  - **Gutenberg block**, Elementor **widget**, and **shortcode** support
  - Multi-factor authentication (**MFA**)
  - **Profile editing** and **password reset** features
  - Secure API access with **JWT** or **AWS IAM** Signature authorization
  - Role-based access control

You can find the plugin’s continuously expanding, detailed documentation at:

[WP Suite – Docs](https://wpsuite.io/docs/)

What’s on the site?
  - Get Started guide — quick start, installation, first‑time setup.
  - CSS/JS references — components, API, usage examples.
  - Creating User Pools — step‑by‑step instructions with AWS CloudFormation / CDK scripts.
  - Protecting static sites — full tutorial with point‑by‑point walkthroughs and AWS scripts.

This plugin is not affiliated with or endorsed by Amazon Web Services or the WordPress Foundation. All trademarks are property of their respective owners.

== Free and Premium Usage Notice ==

Gatey works entirely offline and provides full login and registration functionality via your WordPress installation without requiring any registration or subscription.

Optional premium features (like advanced customization or frontend integrations) are only available after connecting your WordPress instance via a secure frontend-only JavaScript authenticator to our Gatey service. Registration and subscription are not required to use the core plugin functionality. All premium interactions happen client-side using standard AWS Amplify and Stripe components – no external PHP code is loaded or executed.

== Installation ==

Upload the plugin files to the /wp-content/plugins/gatey directory, or install via the WordPress plugin repository.

Activate the plugin through the “Plugins” screen in WordPress.

Navigate to WP Admin > SmartCloud > Settings to configure your AWS Cognito user pool and integration settings.

== Machine-readable resources ==

* AI plugin manifest: https://wpsuite.io/.well-known/ai-plugin.json
* OpenAPI spec: https://wpsuite.io/.well-known/openapi.yaml

== Frequently Asked Questions ==

= What is Gatey? =
Gatey is a server-free WordPress plugin that adds Amazon Cognito login and SSO in minutes. Drop in its Authenticator block, shortcode or CSS class—no coding required.

= Does Gatey store any user data or client secret? =
**No.** Gatey never stores your Cognito client secrets or your users’ personal data on the WordPress server. All authentication happens directly in the browser against your own Cognito User Pool. The plug-in only keeps non-sensitive settings (e.g., User Pool ID) in WordPress and does not proxy, log, or persist any JWT tokens or profile details.

= Is my data shared with any third party? =
Gatey never shares your personal data or WordPress site data with any third party. Authentication flows run directly between your site and your AWS Cognito user pool. If you enable premium features, subscription management is handled securely via Stripe using hosted forms and client‑side JavaScript. No payment data is stored or processed by Gatey.

= Will it still work after a static export? =
**Yes.** Because all authentication runs in the browser, Gatey talks straight to Amazon Cognito and keeps working even when WordPress is served as static files (Netlify, S3, CloudFront, etc.).

= Do I need AWS or Cognito knowledge to use it? =
Only the basics. You’ll create a Cognito User Pool and App Client in the AWS console—that’s it. Gatey then takes over all front-end work — sign-in, sign-up, MFA, profile fields—through a visual block or shortcode, no coding required.

= How long does setup take? =
Usually less than **five minutes**: install, drop the block, paste your User Pool ID, App Client ID, and region.

= How do I embed a saved Authenticator pattern with a shortcode? =
Use `[gatey id="123"]`, where `123` is the reusable block / pattern ID that contains a Gatey Authenticator block.

= Can I show or hide content based on the logged‑in user? =
**Yes.** You can use shortcodes or CSS variables like --gatey-account-group-admin or --gatey-account-attribute-email to control visibility.

= Is Gatey compatible with my theme? =
**Yes.** Gatey uses standard Gutenberg blocks and shortcodes, so it works with any WordPress theme or builder (Elementor, Divi, etc.).

= Do I need to register or subscribe to use Gatey? =
**No.** Gatey works fully offline out of the box and requires no registration or subscription to function. You can configure your AWS Cognito user pool directly inside WordPress and use login, registration, MFA, and profile features without ever connecting to wpsuite.io. Premium features are entirely optional and only become available after connecting your site using secure client‑side JavaScript.

= How can people connect a social account? =
In the active backend profile, set **OAuth callback URL** to the exact HTTPS post-login URL registered on the web client. Keep the final slash if registered. Leave this field empty to use Sign In Page. The destination after login is a separate setting. Load Gatey on the callback page before running redirects or analytics.

For optional verified linking, select the providers and paste the **CognitoAccountLinkApi** output from your trusted deployment into **Account linking API URL**. Check the default pool, client and site origin first. The API receives access tokens. Register each linking return URL with its provider. Add the [gatey_connections] shortcode to the account page and export again for a static site. An empty API field keeps standard sign-in.

New users register locally and verify their email before connecting a provider. Sign in again if more than five minutes have passed. Confirm the connection in the same tab. Disconnecting requires a local email code and signs you out on all devices. Eligible passwordless accounts can set a first password with a new email code. Use the existing change or reset flow for an existing password.

= What’s the difference between plans? =
Free includes all core blocks, social login (Facebook, Google, Amazon, Apple), but frontend customizations are hidden. Basic shows custom blocks on live pages. Professional unlocks custom SAML/OIDC providers, JWT/IAM‑secured APIs, and advanced Gatey control.

= Where are the subscription-based configuration files stored, and how often are they refreshed? =
All Pro settings you create in the Gatey Settings—API Settings, custom Form Fields—are saved server-side and, whenever you hit Save, an encrypted copy is written to your site’s wp-content/uploads/ folder.
The small licence file needed to decrypt that config are also stored in uploads. A licence is valid for one month, so the plugin automatically downloads a fresh file every seven days while your subscription is active. 
If you run a static export, you’ll still need that weekly refresh (a short tutorial covers this topic), but a normal WordPress install handles it for you automatically.

= Can I cancel or upgrade later? =
**Yes**, at any time. The plugin will still work in Free mode, and your site’s blocks won’t break — only premium features will deactivate.

== Screenshots ==

1. A frontend Authenticator for signing in to the configured user pool.
2. General settings for sign-in methods and authentication preferences.
3. User pool configuration with deployment identifiers hidden.
4. Optional WordPress login integration and protected-backend sign-in guidance.

== External Services ==

This plugin integrates with the following third-party services:

1. **Amazon Cognito**  
   - **What it is & what it’s used for:**  
     A managed user-identity and authentication service from Amazon Web Services (AWS). We use Cognito User Pools to handle user registration, login, multi-factor authentication (MFA), password resets, and JWT issuance.  
   - **What data is sent & when:**  
     - **Registration / Sign-up:** username, email, and any required attributes are sent to Cognito for account creation.  
     - **Sign-in / Authentication:** username and password (and MFA code if enabled) are sent to Cognito for verification.  
     - **Optional account connections:** when enabled, the browser sends a Cognito access token and transaction proofs to the administrator’s AWS account linking API. A selected provider receives an authorization request and returns proof of identity to the API. Disconnecting also sends an email code to the API. Email verification and first-password requests go directly to Cognito. Temporary navigation and linking data is kept in the current tab.
     - **Token exchange:** on successful login, Cognito returns ID, access, and refresh tokens which are stored client-side for session management.  
     - **Password reset & profile updates:** relevant identifiers and new credentials or attributes are sent when users trigger those flows.  
   - **Endpoints called:**  
     - `https://cognito-idp.{region}.amazonaws.com/{userPoolId}`  
     - Other AWS API endpoints under the `amazonaws.com` domain.  
   - **Links:**  
     - Terms of Service: https://aws.amazon.com/service-terms/  
     - Privacy Policy: https://aws.amazon.com/privacy/

2. **Google reCAPTCHA v3**  
   - **What it is & what it’s used for:**  
     A client-side bot-detection widget from Google that provides a score for interactions. We integrate reCAPTCHA v3 into the Authenticator block’s sign-up form by fetching a token in the browser.  
   - **What data is sent & when:**  
     - **Client-side only:** the plugin’s JS calls `grecaptcha.execute()` to retrieve a reCAPTCHA token and then includes that token in the sign-up request sent to Amazon Cognito.  
     - **Server-side verification:** only happens if *you* configure a Pre-SignUp Lambda in your Cognito user pool that calls Google’s `siteverify` API with your secret key. That Lambda is wholly under your control—Gatey does *not* handle or store your secret.  
   - **Configuration in WordPress:**  
     - Enter your **reCAPTCHA v3 Site Key** in **Settings → General → reCAPTCHA v3 Public Key**.  
     - No Secret Key is required by the plugin.  
   - **Links:**  
     - About reCAPTCHA v3: https://www.google.com/recaptcha/about/  
     - Google Terms of Service: https://policies.google.com/terms  
     - Google Privacy Policy: https://policies.google.com/privacy

3. **WP Suite platform connection (optional; site/workspace linking & shared features)**
   - **When it applies:**
     When you use **WP Admin → SmartCloud → Connect your Site to WP Suite** to link this WordPress site to a WP Suite workspace, or to switch/disconnect later.
   - **What it’s used for:**
     Storing and retrieving Pro feature configuration (e.g., API/chatbot/feature settings) and enabling an admin-side preview experience so you can try Pro features in WP Admin before enabling them on the live site.
   - **What data may be sent:**
     Minimal account/session data required for authentication, and minimal site/workspace linking data required to associate a WordPress site with a workspace (e.g., site/workspace identifiers and the site’s URL/domain).
   - **Where it goes / how it’s called:**
     Secure HTTPS requests from the browser to WPSuite.io services (e.g. **wpsuite.io** and **api.wpsuite.io**).
   - **Links:**
     - WPSuite.io Privacy Policy: https://wpsuite.io/privacy-policy
     - WPSuite.io Terms of Use: https://wpsuite.io/terms-of-use

4. **Stripe (optional; subscription/purchase flow)**
   - **When it applies:** Only when the user opens the optional WP Suite subscription / purchase flow in the shared admin component.
   - **What it’s used for:** Displaying hosted pricing/subscription UI for optional paid features.
   - **What data may be sent:** Browser/session data required by Stripe to render the hosted purchase UI and process the purchase flow.
   - **Links:**
     - Terms: https://stripe.com/legal/consumer
     - Privacy: https://stripe.com/privacy

== Client-Side Libraries ==

1. **AWS Amplify Authenticator**  
   - **What it is & why we use it:**  
     A React UI component library from the Amplify Framework. We embed its `<Authenticator>` component inside our Gutenberg block to render and manage the login/signup flows.  
   - **What it does:**  
     - Renders sign-in, sign-up, MFA, and password-reset forms.  
     - Under the hood it calls the Amazon Cognito APIs (see External Services entry), but **does not** itself authenticate or store secrets.  
   - **Docs & source:**  
     - GitHub repo: https://github.com/aws-amplify/amplify-ui  
     - Docs: https://ui.docs.amplify.aws/react/connected-components/authenticator
     
== Trademark Notice ==

Amazon Web Services, AWS, and Amazon Cognito are trademarks of Amazon.com, Inc. or its affiliates.  

Gatey is an independent open-source project and is **not affiliated with, sponsored by, or endorsed by Amazon Web Services**.

All references to “Amazon Cognito” are made purely to describe this plugin’s interoperability.

== Source & Build ==

**Public (free) source code:**  
All of the code that ships in this public ZIP (the “free” version) is published here: https://github.com/smartcloudsol/gatey

**Shared WP Suite admin and localization:**
The bundled WP Suite Hub admin originates from the `wpsuite-admin/` module in https://github.com/smartcloudsol/smartcloud-wpsuite and is packaged under `smartcloud-wpsuite/`. It owns the site-wide custom translation catalog used by Gatey, AI-Kit, and Flow, alongside shared workspace linking, licence validation, and subscription management.

**Premium-only features:**
We maintain a fork of the AWS Amplify Authenticator (with Edit Account, Setup TOTP, etc.) and any additional paid-only screens and services in a private repository. Those files are not part of this public source.

== Changelog ==

= 2.6.28 =
* Connected accounts now uses the Gatey language, custom translations and Hub theme during identity verification. The form adjusts to the available space and offers a single cancel action.

= 2.6.27 =
* Keep social sign-in on the sign-in screen and guide new users through local registration.
* Show when a connection needs a fresh sign-in, has expired or was cancelled.
* Include WP Suite Hub 2.7.22.

= 2.6.26 =
* Set a separate OAuth callback per backend profile while keeping the sign-in page and final destination independent.
* Connect verified local accounts to social providers with explicit approval. Add [gatey_connections] to the account page to manage connections and verify email.
* Require a fresh email code for disconnecting a provider or setting a first password on eligible passwordless accounts.

= 2.6.25 =
* Use full WordPress permalink paths in page selectors so translated and nested pages with matching slugs remain distinct. Show each destination only once.

= 2.6.24 =
* WP Suite Hub 2.7.21 checks the current workspace before opening subscription plans. If billing details cannot be loaded, you can retry safely without starting a second customer record.

= 2.6.23 =
* Security: Bind WordPress sign-in to the verified Cognito account. Existing WordPress accounts confirm the link by signing in to WordPress once. Thanks to [Bekir Begde](https://github.com/BegdeBekir) for the private report.
* Update the bundled WP Suite Hub and improve the MCP configuration tools.

= 2.6.22 =
* Update the shared WP Suite Hub with category controls for the Public Flow catalog.

= 2.6.21 =
* Update WP Suite Hub to 2.7.18 so Shared knowledge audiences works with an empty Commerce feature mapping.

= 2.6.20 =
* Update the bundled WP Suite Hub.

= 2.6.19 =
* Verify Gutenberg block editing and frontend rendering on WordPress 7.2 RC4.

= 2.6.18 =
* Expose authorized Gatey settings and include the MCP tool guide.

= 2.6.17 =
* Review and adopt Cognito settings recommended by a linked cloud deployment.
* Highlight pending deployment recommendations in the WP Suite overview and Tools menu.

= 2.6.16 =
* Update the shared WP Suite Hub with WordPress asset enqueueing and translatable validation messages.

= 2.6.15 =
* Restore the sign-in form and account actions when the browser has cached an older authentication module.

= 2.6.14 =
* Show an accessible loading indicator during sign-in, sign-out and redirects.
* Fix passkey MFA status and renew Site Guardian cookies after Cognito refreshes the access token.

= 2.6.13 =
* Show passkey sign-in progress immediately and prevent duplicate submissions.

= 2.6.12 =

* Load the smaller authentication SDK on regular pages and the full sign-in interface when needed.
* Renew Site Guardian signed cookies before returning to a protected page. Update the shared WP Suite Hub.

= 2.6.10 =
* Fix passkey MFA activation and status reporting. Keep existing preferences.

= 2.6.9 =
* Add passkey MFA opt-in for compatible pools with a passkey and another MFA method.

= 2.6.8 =
* Fix MFA code confirmation and update the Hub authentication bundle.
* Improve Hub ownership across WP Suite plugins.

= 2.6.7 =
* Support explicitly mapped WordPress editor permissions in Composer when WordPress login integration is enabled.
* Preserve assigned-draft ownership, OAuth restrictions and human publication approval.

= 2.6.6 =
* Load authenticator and account block renderers when used while preserving the global frontend API.
* Improve WordPress compatibility and shared administration dependencies.
* Bundle the coordinated WP Suite Hub 2.7.6 update.

= 2.6.5 =
* Improve update tracking for shared licence, configuration and translation assets.

= 2.6.4 =
* Fix sign-in initialization when a cached account no longer has an active authentication session.
* Clear outdated account display information without running sign-out actions during anonymous startup.
* Refresh compatible authentication UI and PHP token-validation dependencies.
* Update the shared WP Suite Hub and its UI dependencies.

= 2.6.3 =
* Improve account connection reliability and recovery in WP Suite Hub.
* Improve the reliability of Gatey account settings.

= 2.6.2 =
* Improve reliability and compatibility with WP Suite Hub 2.7.2.

= 2.6.1 =
* Improve the shared WordPress admin backend selectors and clarify production and development connection setup.
* Bundle WP Suite Hub 2.7.1 with separate profile drafts, connection-field guidance and existing stale-tab safeguards.


= 2.6.0 =
* Keep authentication storage and local Gatey settings separate when a supported shared-CMS backend profile is active.
* Validate the selected platform identity before authentication and reject stale settings writes after profile changes.
* Prevent development-backend login and logout from changing shared WordPress users, roles or sessions.
* Support explicit workspace API connections alongside legacy connections; update Gatey Core to 2.4.0 and shared Hub to 2.7.0.

[Earlier release notes](https://plugins.svn.wordpress.org/gatey/tags/2.6.22/readme.txt)

== Upgrade Notice ==

= 2.6.23 =
Update promptly for a WordPress sign-in security fix. Existing WordPress accounts confirm the link on their first Cognito sign-in after updating. Thanks to Bekir Begde for the private report.

= 2.6.15 =
Update promptly if your sign-in form is blank. Republish static exports so the sign-in page can load its updated authentication module.

= 2.6.14 =
Republish static exports to load the updated sign-in scripts and styles.

= 2.6.10 =
Important update for sites using passkey MFA: fixes activation failures and status reporting while preserving existing MFA preferences. Update WP Suite plugins together, then rebuild and republish static exports.

= 2.6.9 =
Passkey MFA requires WP Suite Cloud 1.1.13 IAM read access or equivalent permissions. Update WP Suite plugins together, then rebuild and republish static exports.

= 2.6.8 =
Important if MFA is enabled: update to fix a code-confirmation error that can prevent users from completing sign-in. Includes the updated shared WP Suite Hub authentication bundle.

= 2.6.7 =
Use Gatey with the updated Agent Composer to apply configured WordPress editor mappings. WordPress login integration must be enabled; existing sign-in settings are preserved.

= 2.6.6 =
Update WP Suite plugins together and reload open administration pages. Existing site connections and settings are preserved.

= 2.6.4 =
When using multiple WP Suite plugins, update them together and reload open pages before signing in again. Existing sign-in settings are preserved.

= 2.6.3 =
Update your WP Suite plugins together, then reload the administration page. If prompted, reconnect your existing site.

= 2.6.1 =
Update the WP Suite plugins together to use the revised shared admin. Saving a profile preserves the active backend; select Active backend explicitly to switch it.


= 2.6.0 =
Update the WP Suite plugins together. Profile changes require a full page reload and may require signing in again; WordPress content remains shared.

= 2.5.1 =
For static publishing, update exporter and delegated workers to 1.1.84 or later, purge stale source page caches and recrawl affected pages. Shared Hub 2.6.1 retains existing settings and ownership safeguards.

= 2.5.0 =
Admin tasks, setup and Advanced settings share a product page; existing settings and URLs remain. Cognito region is derived from the user pool ID. Setup accepts an optional Identity Pool for IAM access. Existing WordPress login integration and role mappings are unchanged.

= 2.4.16 =
Recommended for multilingual sites and sites using per-block custom Authenticator translations.

= 2.4.15 =
Recommended for sites running AI Kit or other Composer ability providers alongside Gatey. The shared Hub now preserves operation and review-safety metadata independently of runtime ownership order.

= 2.4.14 =
Declares compatibility with WordPress 7.1.

= 2.4.12 =
Recommended when AI Kit or Flow admin APIs use your own Cognito user pool: Gatey Settings -> WordPress Login now offers a separate protected-backend session without replacing the standard WordPress login.

= 2.4.10 =
Recommended for multisite installations using the shared WP Suite Hub.

= 2.4.9 =
Recommended dependency refresh away from deprecated SmartCloud Amplify UI releases.

= 2.4.8 =
Recommended compatibility update for Starter-managed WP Suite Theme CSS.

= 2.4.7 =
Recommended feature and compatibility update. Adds crawler-visible Authenticator fallbacks, fixes nested passwordless discovery, migrates the shared runtime namespace, and adds plugin-owned uninstall cleanup while preserving shortcode, Elementor, and shared licence behavior.

= 2.4.6 =
Recommended update for sites using passkeys or remembered Cognito devices. Existing Authenticator blocks and shortcodes remain compatible.

= 2.4.5 =
Recommended update for clearer authentication redirect configuration and safe shared WP Suite Theme CSS handling. Existing redirect values remain compatible.

= 2.4.4 =
Recommended compatibility update for sites running multiple WP Suite plugins. It prevents a shared Abilities class redeclaration during plugin loading or updates.

= 2.4.3 =
Recommended update for SmartCloud Agent Composer provider integration testing. No configuration changes are required, and the new Abilities provider remains inactive when the WordPress Abilities API is unavailable.

= 2.4.2 =
Recommended compatibility update in preparation for upcoming WP Suite Agency subscriptions. No configuration changes are required.

= 2.4.1 =
No urgent update required; this is a documentation-only readme update.

= 2.4.0 =
Breaking styling update. Authenticator and Account Attribute now render in the Shadow DOM; move any site CSS overrides into shared WP Suite Theme CSS or the block-level `themeOverride` setting.

= 2.3.3 =
Recommended performance update. Frontend scripts now load later and defer where safe, reducing render-blocking work while preserving existing plugin behavior.

= 2.3.2 =
Recommended update. Restores missing Authenticator frontend CSS, fixes a site-specific post-login redirect loop, and adds optional login/logout diagnostics for troubleshooting affected setups.

= 2.3.1 =
Recommended update if you use Gatey Patterns or copy shortcodes from wp-admin; this release filters the list to real Gatey patterns and fixes the copied shortcode to use the required `id` attribute.

= 2.3.0 =
Recommended update. Gatey now uses Smart Cloud scoped Amplify UI packages for its customized Authenticator foundation and has been tested with WordPress 7.0. No configuration changes are required.

= 2.2.2 =
Recommended update. Improves Cognito JWT verification compatibility on restrictive hosting environments and replaces a small upstream dependency with Gatey-owned WordPress-compatible verification logic.

= 2.2.1 =
This release updates dependencies and improves site settings persistence so saving Gatey settings no longer overwrites the shared global reCAPTCHA configuration unintentionally.

= 2.2.0 =
Recommended compatibility update. Aligns Gatey admin and blocks with TypeScript 6 and newer WordPress typings, and improves consistency of help-drawer behavior across nested settings editors.

= 2.1.10 =
Recommended update. Fixes Authenticator mounting so screens that require a full remount now work correctly again. Important update for sites using the Authenticator UI.

= 2.1.9 =
Recommended update. Improves frontend mounting reliability by preventing parallel duplicate mounts on the same element and moving race-condition protection to a shared helper.

= 2.1.8 =
Recommended update. Improves Elementor widget parameter handling for more reliable behavior in Elementor-based layouts.

= 2.1.7 =
Recommended stability update. Fixes an admin-side loading issue where the Logger class could initialize too late in certain cases, causing affected PHP-based admin pages to break.

= 2.1.6 =
Recommended stability and compatibility update. This release updates Elementor widget loading to namespace-based registration and improves shared hub loading to better prevent race-condition issues when multiple WP Suite plugins are active.

= 2.1.5 =
This release fixes a logout race condition in the Authenticator block that could redirect users too early and leave them signed in unexpectedly.

= 2.1.4 =
This release improves how Gatey loads scripts and resolves dependencies, with broader use of deferred loading to reduce render-blocking during page load.

= 2.1.3 =
Adds new admin settings for sign-in experience control. You can now configure whether the sign-up option is hidden, and manage passwordless authentication options directly from the Gatey admin UI.

= 2.1.2 =
Recommended stability update for sites running multiple WP Suite plugins together. This release hardens startup order so Gatey cannot initialize before the shared hub, preventing race-condition issues around the global `WpSuite` namespace and shared plugin bootstrapping.

= 2.1.1 =
Includes updated shortcode column handling. Recommended update.

= 2.1.0 =
This release moves reCAPTCHA integration into the shared WP Suite hub, adds optional admin-side debug logging, fixes a redirection issue, simplifies block rendering internals, and renames the Redux store from wpsuite/gatey to smartcloud/gatey.

= 2.0.15 =
Recommended update. Improves WebCrypto polyfill loading for non-HTTPS / non-secure contexts (local dev, staging, embedded previews) and updates the underlying Authenticator foundation in preparation for upcoming passwordless login support.

= 2.0.14 =
Update to keep Gutenberg block assets loading correctly (block.json `apiVersion` now matches WordPress core expectations) and to prevent reCAPTCHA placeholders from lingering.

= 2.0.13 =
This update aligns Gatey with the new unified **SmartCloud** admin menu and standardizes internal naming and prefixes.
No configuration changes are required, and existing sites will continue to work without modification.

= 2.0.12 =
The Authenticator block no longer includes a built-in Custom CSS field. If you need extra styling, add a CSS class in the block’s “Additional CSS class(es)” field and define the styles in your theme or site CSS. Also includes internal PHP naming cleanup (`wpsuite_gatey_` prefix).

= 2.0.11 =
Fixes an Authenticator layout issue where Gutenberg editor layout settings didn’t always apply on the frontend. Recommended update.

= 2.0.10 =
Improves static export compatibility by giving the dynamically imported custom block parser a stable chunk name (`custom-block-parser.js`). You can now reliably add the fixed chunk URL as an extra exported asset.

= 2.0.9 =
Further reduces plugin size (Mantine CSS externalized), fixes unnecessary Gutenberg editor asset loading, and removes unused Amplify reconfiguration in gatey-admin. Recommended update.

= 2.0.8 =
Fixes Mantine loading in the admin UI by correcting the plugin-internal asset URL. Recommended update.

= 2.0.7 =
Fixes `hub-loader.php` to improve reliability of loading the shared SmartCloud admin menu. Recommended update.

= 2.0.6 =
Performance + stability update: smaller JS payload and more reliable loading across frontend, Gutenberg and Elementor. Recommended update.

= 2.0.5 =
Configuration hardening update: the plugin now keeps only AuthenticatorConfig keys when resolving settings, avoiding issues caused by extra/unexpected config fields.

= 2.0.4 =
Authenticator now fetches backend config via a simple site-key based request instead of `gatey.cognito.get`. No action required.

= 2.0.3 =
Authenticator no longer reconfigures Amplify (frontend/admin). Amplify config is now injected centrally, improving stability and reducing side effects.

= 2.0.2 =
Updated the reCAPTCHA hook to an in-house version so reCAPTCHA is available outside React components as well.

= 2.0.1 =
Fixes shared WPSuite.io menu loading when an “active” plugin folder is missing (e.g., renamed). Also switches reCAPTCHA v3 to react-google-recaptcha-v3. Recommended update.

= 2.0.0 =
New WP Suite plugin registry + ready events. Prefer `globalThis.WpSuite.plugins.gatey` and listen for `wpsuite:gatey:ready`. Legacy `Gatey.*` and `Gatey.cognito.store` still work but are deprecated.

= 1.10.2 =
This update fixes a rendering issue in the Authenticator block and restores custom blocks for subscribed sites and in the Gutenberg "PAID" preview mode.
No action is required after updating.

= 1.10.1 =
This is a small maintenance update with minor improvements to the WPSuite.io site connection screen.
No action is required after updating.

= 1.10.0 =
This update refactors the internal admin code for WPSuite.io site connection and license handling.
No action is required after updating. Recommended for compatibility with upcoming WP Suite plugins.

= 1.9.2 =
This update restores access to Pro features in the admin interface for sites that are registered and connected to wpsuite.io.
Pro features will continue to take effect on the frontend only with an active subscription or trial.

= 1.9.1 =
This is a minor maintenance release with small fixes in the signIn and signOut hooks. No configuration changes are required.

= 1.9.0 =
No configuration changes are required. Updating is recommended for improved performance.

= 1.8.3 =
Important fix — update immediately if your Gatey blocks (Authenticator, Account Attribute, or Form Field) lost styling or alignment. The previous version escaped wrapper attributes incorrectly; this update restores proper class, style, and data-* handling while keeping the output secure.

= 1.8.2 =
Update to restore the built-in SmartCloud WP Suite component (site connection, subscription, and licence management) and to fix a wp-login sync issue where Cognito email changes blocked login.

= 1.8.1 =
Update to remove an obsolete log line — no functional change, but results in cleaner logs during sign-in and sign-up operations.

= 1.8.0 =
Update to migrate licence and site-connection handling into the shared **SmartCloud WP Suite** plugin.
Gatey now appears under the central SmartCloud menu in wp-admin, and will show clear guidance if the Hub plugin is missing or not connected. 
Install the Hub plugin to continue using Pro features.

= 1.7.3 =
Update to stay aligned with the new WP Suite pricing (Free + Pro). 
The BASIC plan no longer exists; your site continues to work in Free mode unless upgraded to Pro.

= 1.7.2 =
Update if you use multiple Account Attribute blocks for the same attribute—each block will keep its own prefix/postfix after profile changes.

= 1.7.1 =
Update to see the reorganised General tab.

= 1.7.0 =
Update to unlock the four built-in social providers on every site and, if you’re on PRO, add multiple custom OIDC or SAML IdPs with a few clicks.

= 1.6.4 =
Update if you use prefix/postfix on Account Attribute blocks; they now remain visible after profile changes.

= 1.6.3 =
Update to style Account Attribute fields with prefix/postfix text or make them clickable, and to get automatic handling of logout_url alongside login_url.

= 1.6.2 =
Update to eliminate the “Powered by Gatey” label on Sign-In / Sign-Up pages—no branding, even on the free tier.

= 1.6.1 =
Update to see a clear description of what “Custom provider name” is and where to find it in the Cognito console.

= 1.6.0 =
Update to enable sign-in with any Cognito-supported SAML or OIDC provider. After upgrading, open your Authenticator block (or shortcode/widget) to select newly added IdPs—no extra code required.

= 1.5.1 =
Update to get automatic theme fonts on Account Attribute blocks and a new name/domain filter in the admin’s site list for quicker site management.

= 1.5.0 =
Update to add two dedicated Gatey widgets to Elementor’s panel. Drop them into any layout and configure all options visually instead of writing shortcodes.

= 1.4.5 =
Update to let Gatey blocks pick up your theme’s font stack without extra CSS. If you previously forced a custom font, re-apply it in the block’s style panel after upgrading.

= 1.4.4 =
Update to adjust Form Field width in rows or height in stacks directly from the block’s Dimensions panel—no custom CSS required.

= 1.4.3 =
Update if the Authenticator block vanished in Gutenberg’s Paid preview; it now renders correctly with your customisation even on the free version.

= 1.4.2 =
Update to get attribute labels in the Outline and a new button that instantly adds all missing Sign-Up/Edit-Account fields, saving you time when building forms.

= 1.4.1 =
Update to apply per-block Custom CSS to the Authenticator—fine-tune colours, spacing, or hide elements right from the editor.

= 1.4.0 =
Update to design Sign-Up and Edit-Account forms visually inside Gutenberg: reorder fields, add layout rows or stacks, and preview the result in real time.

= 1.3.6 =
Update if the Authenticator block was blank in Gutenberg when reCAPTCHA was enabled; the editor preview now loads as expected.

= 1.3.5 =
Update immediately if you’re on 1.3.4; this patch restores the visual rendering of Gatey blocks that were not appearing in Gutenberg.

= 1.3.4 =
Update to remove stray console warnings; no functional changes, just a cleaner log.

= 1.3.3 =
Update if you use a secondary domain; licences will now validate and refresh properly across every configured domain.

= 1.3.2 =
Update to:
1. Select Classic v3 or Enterprise reCAPTCHA and optionally recaptcha.net.
2. Get smoother reduced-motion behaviour.
3. Use Gatey on non-HTTPS hosts with full licence checks intact.

= 1.3.1 =
After updating, generate a new Site Key in Google Cloud → reCAPTCHA Enterprise and paste it into Gatey → Settings → General → Google reCAPTCHA Enterprise (v3) Site Key. Update any Lambda that verifies the token to read validationData.recaptchaToken; legacy reCAPTCHA keys will no longer work.

= 1.3.0 =
After updating you can add Cognito sign-up attributes on every site, customise form fields starting with the BASIC plan, and use the new country and improved phone fields in any language.

= 1.2.7 =
Update if the shortcode-copy button failed on non-HTTPS sites or if you experienced admin-tab freezes on Windows; both issues are resolved.

= 1.2.6 =
Update to see licence-file instructions in the admin area and to use the new helper functions for seamless Sign-In / Sign-Up / Forgot-Password screen switching in your custom Gatey blocks.

= 1.2.5 =
Update to get complete translations and use the new JavaScript methods to change language or text-direction on the fly.

= 1.2.4 =
Update if you rely on shortcode attributes—screens, button labels, direction, etc. will now be applied exactly as entered.

= 1.2.3 =
Update to use direction="auto" in shortcodes and to see accurate previews for every Gatey shortcode instance inside Elementor.

= 1.2.2 =
Update to get automatic text-direction handling, with the option to force LTR or RTL manually whenever you need.

= 1.2.1 =
After updating, head to Settings › General to supply your own translation-JSON URL and tailor the Authenticator text in any language you need.

= 1.2.0 =
After updating, open the Authenticator block or shortcode attributes to pick your preferred language and direction—no more English-only UI.

= 1.1.2 =
Update to hide subscription controls from non-authorised admins and keep the Settings menu clean.

= 1.1.1 =
This update only restores missing JS assets. Install it to ensure every Gatey block and the admin UI work as expected.

= 1.1.0 =
After updating, config and licence files are stored locally, the admin panel shows clearer linkage details, and pricing is simpler: every plan is pay-once with no extra usage fees.

= 1.0.5 =
This update restores the admin interface and unlocks extra styling options for the Account Attribute block; review the block’s settings to fine-tune its appearance after upgrading.

= 1.0.4 =
New trigger‑button option for the Authenticator block and full Gutenberg style support in the Account block. Update to simplify profile‑page layouts and unlock richer styling options.

= 1.0.3 =
This release only bumps the Authenticator block version to refresh cached view.js assets. No functional changes—safe to update immediately.

= 1.0.2 =
You can now edit Pro feature settings for a connected site without logging in to wpsuite.io. 
The release also fixes the [gatey] shortcode so that screen, variation, and colormode attributes work as expected.

= 1.0.1 =
You can now customise the messages shown while users are signing in, signing out, or being redirected. Leave the new fields blank to keep the previous silent behaviour, or remove any custom JavaScript listeners you added for the corresponding events.

= 1.0.0 =
Initial stable release.
