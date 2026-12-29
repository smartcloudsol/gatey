<?php
/**
 * Admin class to create settings page and  REST API endpoint to handle parameter updates coming from the settings front-end,
 * and load the settings.
 *
 */
namespace SmartCloud\WPSuite\Gatey;

if (!defined('ABSPATH')) {
    exit; // Exit if accessed directly.
}
class OAuthConfiguration
{
    public function __construct(
        public string $domain,
        public array $scopes,
    ) {
    }
}
class LoginWithOAuthConfiguration
{
    public function __construct(
        public OAuthConfiguration $oauth,
    ) {
    }
}
class Configuration
{
    /** The Cognito pool identifier is the authority, including for legacy settings. */
    public static function regionFromUserPoolId(string $userPoolId): string
    {
        return strlen($userPoolId) <= 128
            && preg_match('/^([a-z]{2}(?:-[a-z0-9]+)+-\d+)_[A-Za-z0-9]+$/D', $userPoolId, $matches)
            ? $matches[1] : '';
    }

    public function __construct(
        public string $userPoolId,
        public string $identityPoolId,
        public string $userPoolClientId,
        public LoginWithOAuthConfiguration $loginWith,
    ) {
    }
}
class RestConfiguration
{
    public function __construct(
        public string $region,
    ) {
    }
}
class AuthConfiguration
{
    public function __construct(
        public Configuration $Cognito,
    ) {
    }
}
class ApiConfiguration
{
    public function __construct(
        public RestConfiguration $GraphQL,
    ) {
    }
}
class ResourceConfiguration
{
    public function __construct(
        public AuthConfiguration $Auth,
        public ApiConfiguration $API,
    ) {
    }
}
class UserPoolConfigurations
{
    public function __construct(
        public ResourceConfiguration $default,
        public ResourceConfiguration $secondary,
    ) {
    }
}
class RoleMapping
{
    public function __construct(
        public string $cognitoGroup,
        public string $wordpressRole,
    ) {
    }
}
class Settings
{
    public function __construct(
        public UserPoolConfigurations $userPoolConfigurations,
        public string $secondaryUserPoolDomains,
        public array $mappings,
        public array $loginMechanisms = [],
        public bool $integrateWpLogin = false,
        public int $cookieExpiration = 0,
        public string $signInPage = "",
        public string $redirectSignIn = "",
        public string $redirectSignOut = "",
        /**
         * @deprecated Configure customTranslationsUrl in the shared WP Suite
         * site settings. Retained to preserve legacy values during upgrades.
         */
        public string $customTranslationsUrl = "",
        public array $signUpAttributes = [],
        public array $socialProviders = [],
        public array $passwordlessSettings = [],
        public bool $hideSignUp = false,
        public bool $enablePoweredBy = false,
        public bool $debugLoggingEnabled = false,
        public string $oauthCallbackUrl = "",
        public string $accountLinkApiUrl = "",
        public string $accountLinkPool = "",
        public string $accountLinkClient = "",
    ) {
    }

    /** Only an administrator can bind an API to this profile's default pool. */
    public static function validSocialUrls(string $callback, string $api, string $pool, string $client): bool
    {
        if ($callback !== '' && (strlen($callback) > 2048 || !filter_var($callback, FILTER_VALIDATE_URL) ||
            !preg_match('~^https://[a-z0-9.-]+(?::[0-9]+)?(?:/[^?#]*)?$~iD', $callback) ||
            str_contains($callback, '\\'))) {
            return false;
        }
        if ($api === '') {
            return true;
        }
        if ($callback === '' || !preg_match('/^([a-z0-9-]+)_[a-zA-Z0-9]+$/D', $pool, $matches) ||
            !preg_match('/^[a-z0-9]{1,128}$/D', $client)) {
            return false;
        }
        return (bool) preg_match('~^https://[a-z0-9]{10}\\.execute-api\\.' . preg_quote($matches[1], '~') . '\\.amazonaws\\.com$~D', $api);
    }

    /**
     * Normalizes WP option payloads (array/object/Settings) to a typed instance.
     */
    public static function fromMixed(mixed $raw): self
    {
        if ($raw instanceof self) {
            return $raw;
        }

        // WP may return associative array, stdClass, or anything else.
        $arr = [];
        if (is_array($raw)) {
            $arr = $raw;
        } elseif (is_object($raw)) {
            $arr = get_object_vars($raw);
        }

        // Handle userPoolConfigurations - could be object or array
        $defaultUserPoolConfig = new UserPoolConfigurations(
            default: new ResourceConfiguration(
                Auth: new AuthConfiguration(
                    Cognito: new Configuration(
                        userPoolId: "",
                        identityPoolId: "",
                        userPoolClientId: "",
                        loginWith: new LoginWithOAuthConfiguration(
                            oauth: new OAuthConfiguration(
                                domain: "",
                                scopes: []
                            )
                        )
                    )
                ),
                API: new ApiConfiguration(
                    GraphQL: new RestConfiguration(region: "")
                )
            ),
            secondary: new ResourceConfiguration(
                Auth: new AuthConfiguration(
                    Cognito: new Configuration(
                        userPoolId: "",
                        identityPoolId: "",
                        userPoolClientId: "",
                        loginWith: new LoginWithOAuthConfiguration(
                            oauth: new OAuthConfiguration(
                                domain: "",
                                scopes: []
                            )
                        )
                    )
                ),
                API: new ApiConfiguration(
                    GraphQL: new RestConfiguration(region: "")
                )
            )
        );

        $userPoolConfigurations = $defaultUserPoolConfig;
        if (isset($arr['userPoolConfigurations'])) {
            if ($arr['userPoolConfigurations'] instanceof UserPoolConfigurations) {
                $userPoolConfigurations = $arr['userPoolConfigurations'];
            }
        }

        return new self(
            userPoolConfigurations: $userPoolConfigurations,
            secondaryUserPoolDomains: (string) ($arr['secondaryUserPoolDomains'] ?? ''),
            mappings: (array) ($arr['mappings'] ?? []),
            loginMechanisms: (array) ($arr['loginMechanisms'] ?? []),
            integrateWpLogin: (bool) ($arr['integrateWpLogin'] ?? false),
            cookieExpiration: (int) ($arr['cookieExpiration'] ?? 43200),
            signInPage: (string) ($arr['signInPage'] ?? ''),
            redirectSignIn: (string) ($arr['redirectSignIn'] ?? ''),
            redirectSignOut: (string) ($arr['redirectSignOut'] ?? ''),
            customTranslationsUrl: (string) ($arr['customTranslationsUrl'] ?? ''),
            signUpAttributes: (array) ($arr['signUpAttributes'] ?? []),
            socialProviders: (array) ($arr['socialProviders'] ?? []),
            passwordlessSettings: (array) ($arr['passwordlessSettings'] ?? []),
            hideSignUp: (bool) ($arr['hideSignUp'] ?? false),
            enablePoweredBy: (bool) ($arr['enablePoweredBy'] ?? false),
            debugLoggingEnabled: (bool) ($arr['debugLoggingEnabled'] ?? false),
            oauthCallbackUrl: (string) ($arr['oauthCallbackUrl'] ?? ''),
            accountLinkApiUrl: (string) ($arr['accountLinkApiUrl'] ?? ''),
            accountLinkPool: (string) ($arr['accountLinkPool'] ?? ''),
            accountLinkClient: (string) ($arr['accountLinkClient'] ?? ''),
        );
    }
}
