<?php
/**
 * Gatey native WordPress Abilities API provider.
 *
 * @package gatey
 */

namespace SmartCloud\WPSuite\Gatey\Abilities;

use SmartCloud\AgentComposer\Security\ActorIdentity;
use SmartCloud\AgentComposer\Security\ConfigurationReview;
use SmartCloud\WPSuite\Gatey\BackendProfileSettings;
use SmartCloud\WPSuite\Hub\BackendProfiles;
use SmartCloud\WPSuite\Hub\SiteSettings;
use SmartCloud\WPSuite\Hub\Abilities\Product_Provider_Base;
use WP_Error;

if (!defined('ABSPATH')) {
    exit;
}

final class Provider extends Product_Provider_Base
{
    private const REACT_FALLBACK_BLOCK = 'wpsuite/react-fallback';
    private const ADMIN_SETTINGS = 'get-admin-settings';
    private const PRO_SETTINGS = 'get-pro-settings';
    private const PRESENTATION = 'update-presentation';
    private const API_APPROVAL = 'request-api-authorization-approval';

    /** @var string[] */
    private array $components = array(
        'authenticator',
        'authenticator-custom-area',
        'form-fields',
        'account-attribute',
    );

    /** @var string[] */
    private array $blocks = array(
        'gatey/authenticator',
        'gatey/account-attribute',
        'gatey/custom-block',
        'gatey/form-field',
    );

    private string $plugin_path;

    public function __construct()
    {
        $this->plugin_path = defined('GATEY_PATH') ? GATEY_PATH : dirname(__DIR__) . '/';

        parent::__construct(
            'gatey',
            'Gatey',
            'gatey',
            'gatey',
            '1.0.0',
            defined('GATEY_VERSION') ? GATEY_VERSION : '',
            'gatey',
            array('gatey/')
        );
    }

    protected function extra_abilities(): array
    {
        $abilities = array(
            array(
                'suffix' => 'get-site-settings',
                'description' => 'Return explicitly allowlisted non-secret Gatey settings.',
                'method' => 'get_site_settings',
                'input_schema' => $this->empty_input_schema(),
            ),
            array(
                'suffix' => self::ADMIN_SETTINGS,
                'description' => 'Read the active WordPress profile’s Gatey settings, with credentials and group mappings excluded.',
                'method' => 'get_admin_settings',
                'input_schema' => $this->empty_input_schema(),
            ),
            array(
                'suffix' => self::PRO_SETTINGS,
                'description' => 'Read the connected site’s Gatey Pro API registrations and provider counts from Foundation.',
                'method' => 'get_pro_settings',
                'input_schema' => $this->empty_input_schema(),
            ),
            array(
                'suffix' => self::PRESENTATION,
                'description' => 'Save the Powered by display preference using the current Gatey admin settings revision.',
                'method' => 'update_presentation',
                'input_schema' => array('type' => 'object', 'additionalProperties' => false, 'required' => array('revision', 'powered_by'),
                    'properties' => array('revision' => array('type' => 'string', 'pattern' => '^[a-f0-9]{64}$'), 'powered_by' => array('type' => 'boolean'))),
                'meta' => array('readonly' => false, 'idempotent' => false, 'operation' => 'update', 'agent_draft_safe' => false),
            ),
        );
        if (class_exists(ConfigurationReview::class)) {
            $abilities[] = array(
                'suffix' => self::API_APPROVAL,
                'description' => 'Prepare a change to the authorization method of one existing Gatey API registration. A WordPress administrator reviews the exact change before saving.',
                'method' => 'request_api_authorization_approval',
                'input_schema' => array('type' => 'object', 'additionalProperties' => false, 'required' => array('revision', 'profile', 'name', 'authorization'), 'properties' => array(
                    'revision' => array('type' => 'integer', 'minimum' => 1),
                    'profile' => array('type' => 'string', 'enum' => array('primary', 'secondary')),
                    'name' => array('type' => 'string', 'pattern' => '^[A-Za-z0-9_-]{1,96}$'),
                    'authorization' => array('type' => 'string', 'enum' => array('IAM', 'ID_TOKEN', 'ACCESS_TOKEN')),
                )),
                'meta' => array('readonly' => false, 'idempotent' => false),
            );
        }
        return $abilities;
    }

    public function bootstrap(): void
    {
        parent::bootstrap();
        add_filter('wp_register_ability_args', array($this, 'admin_permissions'), 10, 2);
        add_filter('smartcloud_agent_composer_mcp_external_ability_capability', array($this, 'admin_capability'), 10, 2);
        add_filter('smartcloud_agent_composer_mcp_operation_permission', array($this, 'admin_operation_permission'), 10, 2);
        if (class_exists(ConfigurationReview::class)) {
            ConfigurationReview::register('wpsuite_review_gatey_api_authorization', __('Review Gatey API authorization', 'gatey'),
                __('Save API authorization', 'gatey'), array($this, 'apply_api_authorization'));
        }
    }

    public function admin_permissions(array $args, string $name): array
    {
        if ($name === 'gatey/' . self::API_APPROVAL) {
            $args['permission_callback'] = static fn(): bool => ConfigurationReview::can_request('gatey.api.propose');
        } elseif ($this->admin_capability(null, $name) === 'site_build') {
            $permission = $this->admin_operation_permission('', str_replace('/', '-', $name));
            $args['permission_callback'] = fn(mixed $input = null): bool => $this->can_read_admin_settings($input, $permission);
        }
        return $args;
    }

    public function admin_capability(mixed $capability, string $name): mixed
    {
        return in_array(str_replace('/', '-', $name), array('gatey-' . self::ADMIN_SETTINGS, 'gatey-' . self::PRO_SETTINGS, 'gatey-' . self::PRESENTATION, 'gatey-' . self::API_APPROVAL), true)
            ? 'site_build' : $capability;
    }

    public function admin_operation_permission(mixed $permission, string $name): mixed
    {
        return match ($name) {
            'gatey-' . self::ADMIN_SETTINGS, 'gatey-' . self::PRO_SETTINGS => 'gatey.read',
            'gatey-' . self::PRESENTATION => 'gatey.write',
            'gatey-' . self::API_APPROVAL => 'gatey.api.propose',
            default => $permission,
        };
    }

    public function can_read_admin_settings(mixed $input = null, string $permission = 'gatey.read'): bool
    {
        $actor = class_exists(ActorIdentity::class) ? ActorIdentity::context() : null;
        $grant = $actor && method_exists($actor, 'allows_operation') ? $actor->allows_operation($permission) : null;
        if ($grant !== null) {
            return $grant;
        }
        if (current_user_can('manage_options')) {
            return true;
        }
        return $actor !== null && $actor->source() === 'cognito' && $actor->role() === 'site-builder'
            && in_array($actor->mode(), array('PROTECTED', 'PROTECTED_REQUIRED'), true)
            && in_array('composer.site.build', $actor->scopes(), true);
    }

    public function get_admin_settings(array $input = array()): array|WP_Error
    {
        if (!$this->can_read_admin_settings()) {
            return new WP_Error('gatey_admin_settings_forbidden', __('Gatey administration is forbidden.', 'gatey'), array('status' => 403));
        }
        $settings = BackendProfileSettings::settings();
        $pool = $settings->userPoolConfigurations->default->Auth->Cognito;
        return $this->with_admin_identity(array('revision' => BackendProfileSettings::revision(BackendProfileSettings::raw()), 'settings' => $this->safe_settings()['configuration'] + array(
            'signin_page' => $settings->signInPage,
            'wordpress_login_integration' => $settings->integrateWpLogin,
            'powered_by' => $settings->enablePoweredBy,
            'debug_logging' => $settings->debugLoggingEnabled,
            'cognito_configured' => $pool->userPoolId !== '' && $pool->userPoolClientId !== '',
            'identity_pool_configured' => $pool->identityPoolId !== '',
        )));
    }

    public function update_presentation(array $input): array|WP_Error
    {
        if (!$this->can_read_admin_settings(null, 'gatey.write')) {
            return new WP_Error('gatey_admin_settings_forbidden', __('Gatey administration is forbidden.', 'gatey'), array('status' => 403));
        }
        if (array_diff(array_keys($input), array('revision', 'powered_by')) || !is_string($input['revision'] ?? null) ||
            !preg_match('/^[a-f0-9]{64}$/D', $input['revision']) || !is_bool($input['powered_by'] ?? null)) {
            return new WP_Error('gatey_invalid_presentation', __('Provide a revision and a Powered by preference.', 'gatey'), array('status' => 400));
        }
        $result = BackendProfileSettings::updatePoweredBy($input['powered_by'], $input['revision']);
        return is_wp_error($result) ? $result : $this->with_admin_identity($result);
    }

    public function get_pro_settings(array $input = array()): array|WP_Error
    {
        if (!$this->can_read_admin_settings()) {
            return new WP_Error('gatey_admin_settings_forbidden', __('Gatey administration is forbidden.', 'gatey'), array('status' => 403));
        }
        $remote = $this->load_pro_settings();
        if (is_wp_error($remote)) return $remote;
        $configuration = $remote['configuration'];
        if ($configuration === null) return $this->with_admin_identity(array('configured' => false));
        $settings = $configuration['settings'];
        return $this->with_admin_identity(array('configured' => true, 'revision' => (int) ($configuration['revision'] ?? 0),
            'primary_apis' => self::pro_api_summary($settings['apiConfigurations']['default']['apis'] ?? null),
            'secondary_apis' => self::pro_api_summary($settings['apiConfigurations']['secondary']['apis'] ?? null),
            'custom_provider_count' => is_array($settings['customProviders'] ?? null) ? count($settings['customProviders']) : 0,
        ));
    }

    private function load_pro_settings(): array|WP_Error
    {
        $unavailable = new WP_Error('gatey_pro_settings_unavailable', __('The connected site’s Gatey Pro settings are unavailable.', 'gatey'), array('status' => 503));
        try {
            $connection = class_exists(BackendProfiles::class) ? BackendProfiles::settings() : null;
            if ($connection === null && BackendProfileSettings::context() === null && class_exists(SiteSettings::class)) {
                $raw = get_option('smartcloud-wpsuite/site-settings', null) ?? get_option('hub-for-wpsuiteio/site-settings', array());
                $connection = SiteSettings::fromArray(is_object($raw) ? get_object_vars($raw) : (array) $raw);
            }
        } catch (\RuntimeException) {
            return $unavailable;
        }
        if (!$connection || $connection->workspaceApiMode !== 'workspace' || !$connection->workspaceId || !$connection->siteId ||
            !$connection->siteKey || !str_starts_with($connection->platformApiBaseUrl, 'https://')) {
            return $unavailable;
        }
        $relay = defined('WPSUITE_MCP_RELAY') ? WPSUITE_MCP_RELAY : array();
        $site = $connection->workspaceId . '/' . $connection->siteId;
        if ((isset($relay['site']) || !current_user_can('manage_options')) && ($relay['site'] ?? null) !== $site) {
            return $unavailable;
        }
        $endpoint = sprintf('%s/workspace/%s/site/%s/settings?pluginKey=gatey', rtrim($connection->platformApiBaseUrl, '/'),
            rawurlencode($connection->workspaceId), rawurlencode($connection->siteId));
        $response = wp_safe_remote_get($endpoint, array(
            'headers' => array('Accept' => 'application/json', 'X-Site-Key' => $connection->siteKey),
            'timeout' => 4, 'redirection' => 0, 'limit_response_size' => 262144,
        ));
        if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200) {
            return $unavailable;
        }
        $data = json_decode(wp_remote_retrieve_body($response), true);
        if (($data['site']['workspaceId'] ?? null) !== $connection->workspaceId || ($data['site']['siteId'] ?? null) !== $connection->siteId) {
            return $unavailable;
        }
        $configuration = $data['configuration'] ?? null;
        if ($configuration !== null && (($configuration['pluginKey'] ?? null) !== 'gatey' || !is_array($configuration['settings'] ?? null))) {
            return $unavailable;
        }
        return array('configuration' => $configuration, 'connection' => $connection, 'endpoint' => $endpoint);
    }

    public function request_api_authorization_approval(array $input): array|WP_Error
    {
        if (!ConfigurationReview::can_request('gatey.api.propose')) return self::api_change_error(403);
        $prepared = $this->prepare_api_change($input);
        if (is_wp_error($prepared)) return $prepared;
        if ($prepared['previous'] === $input['authorization']) return $this->with_admin_identity(array('status' => 'no_changes', 'revision' => $input['revision']));
        $input['endpoint'] = $prepared['endpoint'];
        $result = ConfigurationReview::request('wpsuite_review_gatey_api_authorization', 'gatey.api.propose', $input, array(
            /* translators: %1$s: API name, %2$s: backend profile name. */
            sprintf(__('API %1$s in the %2$s profile', 'gatey'), $input['name'], $input['profile']),
            /* translators: %1$s: current authorization method, %2$s: proposed authorization method. */
            sprintf(__('Change the authorization method from %1$s to %2$s', 'gatey'), $prepared['previous'], $input['authorization']),
            __('The API must accept the selected credential type.', 'gatey'),
        ));
        return is_wp_error($result) ? $result : $this->with_admin_identity($result);
    }

    public function apply_api_authorization(array $input): bool|WP_Error
    {
        if (!current_user_can('manage_options')) return self::api_change_error(403);
        $prepared = $this->prepare_api_change($input);
        if (is_wp_error($prepared)) return $prepared;
        $response = wp_safe_remote_request($prepared['endpoint'], array('method' => 'PUT', 'timeout' => 8, 'redirection' => 0, 'limit_response_size' => 262144,
            'headers' => array('X-Site-Key' => $prepared['connection']->siteKey, 'X-Plugin' => 'gatey', 'Content-Type' => 'application/json'),
            'body' => wp_json_encode(array('expectedRevision' => $input['revision'], 'settings' => $prepared['settings'])),
        ));
        $status = is_wp_error($response) ? 0 : wp_remote_retrieve_response_code($response);
        if ($status === 409 || $status === 412) return self::api_change_error();
        $result = $status === 200 ? json_decode(wp_remote_retrieve_body($response), true)['configuration'] ?? null : null;
        if (($result['pluginKey'] ?? null) !== 'gatey' || ($result['revision'] ?? null) !== $input['revision'] + 1 ||
            ($result['settings']['apiConfigurations'][$prepared['profile']]['apis'][$prepared['index']]['authorization'] ?? null) !== $input['authorization']) {
            return self::api_change_error(502);
        }
        do_action('smartcloud_gatey_api_authorization_approved_v1', $input['name'], $result['revision'], get_current_user_id());
        return true;
    }

    private function prepare_api_change(array $input): array|WP_Error
    {
        if (!is_int($input['revision'] ?? null) || !in_array($input['profile'] ?? null, array('primary', 'secondary'), true) ||
            !is_string($input['name'] ?? null) || !in_array($input['authorization'] ?? null, array('IAM', 'ID_TOKEN', 'ACCESS_TOKEN'), true)) return self::api_change_error(400);
        $remote = $this->load_pro_settings();
        if (is_wp_error($remote)) return $remote;
        if (($remote['configuration']['revision'] ?? null) !== $input['revision'] ||
            (isset($input['endpoint']) && $remote['endpoint'] !== $input['endpoint'])) return self::api_change_error();
        $settings = $remote['configuration']['settings'];
        $profile = $input['profile'] === 'primary' ? 'default' : 'secondary';
        $apis = $settings['apiConfigurations'][$profile]['apis'] ?? null;
        if (!is_array($apis)) return self::api_change_error();
        $indices = array_keys(array_filter($apis, static fn($api): bool => ($api['name'] ?? null) === $input['name']));
        if (count($indices) !== 1 || !in_array($apis[$indices[0]]['authorization'] ?? null, array('IAM', 'ID_TOKEN', 'ACCESS_TOKEN'), true)) return self::api_change_error();
        $index = $indices[0];
        $previous = $apis[$index]['authorization'];
        $settings['apiConfigurations'][$profile]['apis'][$index]['authorization'] = $input['authorization'];
        return array('settings' => $settings, 'profile' => $profile, 'index' => $index, 'previous' => $previous,
            'connection' => $remote['connection'], 'endpoint' => $remote['endpoint']);
    }

    private static function api_change_error(int $status = 409): WP_Error
    {
        return new WP_Error('gatey_api_change_unavailable', __('The API authorization change could not be verified. Reload the current Gatey registration before retrying.', 'gatey'), array('status' => $status));
    }

    private function with_admin_identity(array $data): array
    {
        return array('provider' => $this->provider_id, 'contract_version' => $this->contract_version) + $data;
    }

    private static function pro_api_summary(mixed $apis): array
    {
        $summary = array();
        foreach (is_array($apis) ? array_slice($apis, 0, 50) : array() as $api) {
            if (!is_array($api) || !is_string($api['name'] ?? null) || !preg_match('/^[A-Za-z0-9_-]{1,96}$/D', $api['name'])) {
                continue;
            }
            $endpoint = is_string($api['endpoint'] ?? null) ? wp_parse_url($api['endpoint']) : false;
            $origin = is_array($endpoint) && ($endpoint['scheme'] ?? null) === 'https' && !empty($endpoint['host']) &&
                !isset($endpoint['user']) && !isset($endpoint['pass'])
                ? 'https://' . $endpoint['host'] . (isset($endpoint['port']) ? ':' . (int) $endpoint['port'] : '') : null;
            $summary[] = array('name' => $api['name'], 'endpoint_origin' => $origin,
                'authorization' => in_array($api['authorization'] ?? null, array('IAM', 'ID_TOKEN', 'ACCESS_TOKEN'), true) ? $api['authorization'] : null);
        }
        return $summary;
    }

    public function get_runtime_capabilities(array $input = array()): array
    {
        $settings = $this->safe_settings();
        $block_status = $this->block_registration_status($this->blocks);
        $missing = $settings['missing_requirements'];

        foreach ($block_status as $block_name => $registered) {
            if (!$registered) {
                $missing[] = 'block-not-registered:' . $block_name;
            }
        }

        return array(
            'provider' => $this->provider_id,
            'provider_version' => $this->plugin_version,
            'contract_version' => $this->contract_version,
            'components' => $this->components,
            'block_registration' => $block_status,
            'materialization_supported' => true,
            'runtime_ready' => empty($missing),
            'missing_requirements' => array_values(array_unique($missing)),
            'warnings' => array(),
        );
    }

    public function list_components(array $input = array()): array
    {
        $items = array();
        foreach ($this->components as $component) {
            $contract = $this->component_contract($component);
            $items[] = array(
                'id' => $component,
                'label' => $contract['label'],
                'block_names' => $contract['block_names'],
                'required_registered_block_types' => $contract['block_names'],
                'materializable' => true,
            );
        }

        return array(
            'provider' => $this->provider_id,
            'contract_version' => $this->contract_version,
            'components' => $items,
        );
    }

    public function get_component_schema(array $input): array|WP_Error
    {
        $component = sanitize_key((string) ($input['component'] ?? ''));
        if (!in_array($component, $this->components, true)) {
            return new WP_Error('gatey_component_not_available', __('Unknown Gatey component.', 'gatey'));
        }

        return array(
            'provider' => $this->provider_id,
            'contract_version' => $this->contract_version,
            'component' => $component,
            'semantic_schema' => array(
                'type' => 'object',
                'description' => 'Gatey semantic attributes. Fixed block attributes are derived from the current Gatey block.json files.',
                'additionalProperties' => true,
            ),
            'block_contract' => $this->component_contract($component),
        );
    }

    public function materialize_component(array $input): array|WP_Error
    {
        $component = sanitize_key((string) ($input['component'] ?? ''));
        if (!in_array($component, $this->components, true)) {
            return new WP_Error('gatey_component_not_available', __('Unknown Gatey component.', 'gatey'));
        }

        $spec = is_array($input['spec'] ?? null) ? $input['spec'] : array();
        $blocks = $this->materialize_blocks($component, $spec);
        if (is_wp_error($blocks)) {
            return $blocks;
        }

        $runtime = $this->get_runtime_capabilities();

        return $this->materialization_result(
            $component,
            $blocks,
            (bool) $runtime['runtime_ready'],
            $runtime['missing_requirements'],
            $runtime['warnings']
        );
    }

    public function validate_block_tree(array $input): array
    {
        $blocks = is_array($input['blocks'] ?? null) ? $input['blocks'] : array();
        $errors = array();
        $this->validate_nodes($blocks, '', null, array(), $errors);

        return $this->validation_result($blocks, $errors);
    }

    public function get_site_settings(array $input = array()): array
    {
        return array(
            'provider' => $this->provider_id,
            'contract_version' => $this->contract_version,
            'settings' => $this->safe_settings(),
        );
    }

    private function materialize_blocks(string $component, array $spec): array|WP_Error
    {
        if ($component === 'account-attribute') {
            return array($this->block('gatey/account-attribute', $this->filter_attrs($this->plugin_path, 'gatey/account-attribute', $spec)));
        }

        if ($component === 'form-fields') {
            $fields = $this->resolve_fields($spec);
            if (is_wp_error($fields)) {
                return $fields;
            }
            return array_map(fn(array $field): array => $this->block('gatey/form-field', $this->filter_attrs($this->plugin_path, 'gatey/form-field', $field)), $fields);
        }

        if ($component === 'authenticator-custom-area') {
            return array($this->custom_area_block($spec));
        }

        $attrs = $this->filter_attrs($this->plugin_path, 'gatey/authenticator', $spec);
        $attrs['screen'] = (string) ($attrs['screen'] ?? 'signIn');
        $inner_blocks = array();

        foreach (($spec['custom_areas'] ?? array()) as $area) {
            if (is_array($area)) {
                $inner_blocks[] = $this->custom_area_block($area);
            }
        }

        return array($this->block('gatey/authenticator', $attrs, $inner_blocks));
    }

    private function custom_area_block(array $spec): array
    {
        $attrs = $this->filter_attrs($this->plugin_path, 'gatey/custom-block', $spec);
        $attrs['component'] = (string) ($attrs['component'] ?? 'Global');
        $attrs['part'] = (string) ($attrs['part'] ?? 'Header');
        $attrs['anchor'] = ($attrs['component'] !== 'Global' ? $attrs['component'] . '-' : '') . $attrs['part'];

        $inner_blocks = array();
        if ($attrs['part'] === 'FormFields' && in_array($attrs['component'], array('SignUp', 'EditAccount'), true)) {
            $fields = $this->resolve_fields(array_merge($spec, array('component' => $attrs['component'])));
            if (is_array($fields)) {
                foreach ($fields as $field) {
                    $inner_blocks[] = $this->block('gatey/form-field', $this->filter_attrs($this->plugin_path, 'gatey/form-field', $field));
                }
            }
        }

        return $this->block('gatey/custom-block', $attrs, $inner_blocks);
    }

    private function resolve_fields(array $spec): array|WP_Error
    {
        $fields = $spec['fields'] ?? $this->default_fields_for_component((string) ($spec['component'] ?? 'SignUp'));
        if (!is_array($fields)) {
            return new WP_Error('gatey_invalid_component_spec', __('Gatey fields must be an array.', 'gatey'));
        }

        $resolved = array();
        $seen = array();
        foreach ($fields as $field) {
            if (!is_array($field)) {
                return new WP_Error('gatey_invalid_component_spec', __('Each Gatey field must be an object.', 'gatey'));
            }
            if (($field['attribute'] ?? '') === 'custom' && trim((string) ($field['custom'] ?? '')) === '') {
                return new WP_Error('gatey_invalid_component_spec', __('Custom Gatey fields require a custom attribute name.', 'gatey'));
            }
            $key = (string) ($field['attribute'] ?? '');
            if ($key === 'custom') {
                $key .= ':' . trim((string) ($field['custom'] ?? ''));
            }
            if ($key !== '' && isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $resolved[] = $field;
        }

        return $resolved;
    }

    private function default_fields_for_component(string $component): array
    {
        $settings = $this->settings_object();
        $login = is_object($settings) && isset($settings->loginMechanisms) ? (array) $settings->loginMechanisms : array();
        $signup = is_object($settings) && isset($settings->signUpAttributes) ? (array) $settings->signUpAttributes : array();

        $attributes = $component === 'EditAccount'
            ? $signup
            : array_merge($login, array('password', 'confirm_password'), $signup);

        $fields = array();
        foreach (array_unique(array_filter(array_map('strval', $attributes))) as $attribute) {
            $fields[] = array(
                'attribute' => $attribute,
                'required' => $component !== 'EditAccount',
                'autocomplete' => $this->autocomplete_for($attribute),
            );
        }

        return $fields;
    }

    private function autocomplete_for(string $attribute): string
    {
        return match ($attribute) {
            'email' => 'email',
            'phone_number' => 'tel',
            'username' => 'username',
            'password', 'confirm_password' => 'new-password',
            default => 'off',
        };
    }

    private function validate_nodes(array $blocks, string $path, ?string $parent, array $ancestors, array &$errors): void
    {
        if ($this->count_blocks($blocks) > 500) {
            $errors[] = $this->validation_issue('gatey_block_tree_too_large', 'The Gatey block tree exceeds the provider block limit.', $path);
            return;
        }

        foreach ($blocks as $index => $block) {
            $current_path = $path . '/' . $index;
            if (!is_array($block)) {
                $errors[] = $this->validation_issue('gatey_invalid_block', 'Block node must be an object.', $current_path);
                continue;
            }

            $name = (string) ($block['blockName'] ?? '');
            if ($name === self::REACT_FALLBACK_BLOCK) {
                if ($parent !== 'gatey/authenticator') {
                    $errors[] = $this->validation_issue('gatey_fallback_parent_invalid', 'The React fallback block is accepted only as a direct Authenticator child.', $current_path);
                }
                continue;
            }
            if (!in_array($name, $this->blocks, true)) {
                $errors[] = $this->validation_issue('gatey_unknown_block', 'Only current Gatey blocks are accepted.', $current_path);
                continue;
            }

            if ($parent === 'gatey/authenticator' && $name !== 'gatey/custom-block') {
                $errors[] = $this->validation_issue('gatey_authenticator_child_invalid', 'gatey/authenticator may contain only gatey/custom-block children.', $current_path);
            }

            if ($name === 'gatey/custom-block') {
                $component = (string) ($block['attrs']['component'] ?? 'Global');
                $part = (string) ($block['attrs']['part'] ?? '');
                $allowed_parts = in_array($component, array('SignUp', 'EditAccount'), true) ? array('Header', 'FormFields', 'Footer') : array('Header', 'Footer');
                if (!in_array($part, $allowed_parts, true)) {
                    $errors[] = $this->validation_issue('gatey_invalid_part', 'The Gatey custom part is not valid for the selected component.', $current_path . '/attrs/part');
                }
            }

            if ($name === 'gatey/form-field') {
                $custom_parent = $this->nearest_ancestor($ancestors, 'gatey/custom-block');
                if (
                    $custom_parent === null
                    || !in_array((string) ($custom_parent['attrs']['component'] ?? ''), array('SignUp', 'EditAccount'), true)
                    || (string) ($custom_parent['attrs']['part'] ?? '') !== 'FormFields'
                ) {
                    $errors[] = $this->validation_issue('gatey_form_field_context_invalid', 'gatey/form-field is valid only inside a SignUp or EditAccount FormFields override.', $current_path);
                }
                if (($block['attrs']['attribute'] ?? '') === 'custom' && trim((string) ($block['attrs']['custom'] ?? '')) === '') {
                    $errors[] = $this->validation_issue('gatey_custom_field_name_missing', 'A Gatey custom form field requires the custom attribute name.', $current_path . '/attrs/custom');
                }
            }

            $this->validate_unknown_attrs($name, is_array($block['attrs'] ?? null) ? $block['attrs'] : array(), $current_path, $errors);
            $next_ancestors = array_merge($ancestors, array($block));
            $this->validate_nodes(is_array($block['innerBlocks'] ?? null) ? $block['innerBlocks'] : array(), $current_path . '/innerBlocks', $name, $next_ancestors, $errors);
        }
    }

    private function validate_unknown_attrs(string $block_name, array $attrs, string $path, array &$errors): void
    {
        $allowed = array_keys($this->block_attributes($this->plugin_path, $block_name));
        foreach (array_keys($attrs) as $attr) {
            if (!in_array($attr, $allowed, true) && !in_array($attr, array('anchor', 'className', 'style', 'lock'), true)) {
                $errors[] = $this->validation_issue('gatey_unknown_attribute', 'Unknown Gatey block attribute.', $path . '/attrs/' . $attr);
            }
        }
    }

    private function nearest_ancestor(array $ancestors, string $name): ?array
    {
        foreach (array_reverse($ancestors) as $ancestor) {
            if (($ancestor['blockName'] ?? '') === $name) {
                return $ancestor;
            }
        }

        return null;
    }

    private function component_contract(string $component): array
    {
        $map = array(
            'authenticator' => array('label' => 'Authenticator', 'block_names' => array('gatey/authenticator', 'gatey/custom-block', 'gatey/form-field')),
            'authenticator-custom-area' => array('label' => 'Authenticator custom area', 'block_names' => array('gatey/custom-block', 'gatey/form-field')),
            'form-fields' => array('label' => 'Authenticator form fields', 'block_names' => array('gatey/form-field')),
            'account-attribute' => array('label' => 'Account attribute', 'block_names' => array('gatey/account-attribute')),
        );

        $contract = $map[$component];
        $contract['attributes'] = array();
        foreach ($contract['block_names'] as $block_name) {
            $contract['attributes'][$block_name] = $this->block_attributes($this->plugin_path, $block_name);
        }

        return $contract;
    }

    private function safe_settings(): array
    {
        $settings = $this->settings_object();
        $passwordless_settings = is_object($settings) && isset($settings->passwordlessSettings)
            ? $this->safe_passwordless_settings($settings->passwordlessSettings)
            : array();
        $passwordless_modes = array_values(array_unique(array_merge(
            $passwordless_settings['hiddenAuthMethods'] ?? array(),
            isset($passwordless_settings['preferredAuthMethod']) ? array($passwordless_settings['preferredAuthMethod']) : array()
        )));
        $configuration = array(
            'login_mechanisms' => is_object($settings) && isset($settings->loginMechanisms) ? $this->safe_string_list($settings->loginMechanisms) : array(),
            'sign_up_attributes' => is_object($settings) && isset($settings->signUpAttributes) ? $this->safe_string_list($settings->signUpAttributes) : array(),
            'hide_sign_up' => is_object($settings) && !empty($settings->hideSignUp),
            'enabled_social_provider_names' => is_object($settings) && isset($settings->socialProviders) ? $this->safe_string_list($settings->socialProviders) : array(),
            'passwordless_modes' => $passwordless_modes,
            'passwordless_settings' => $passwordless_settings,
            'supported_authenticator_screens' => array('signIn', 'signUp', 'forgotPassword', 'setupTotp', 'editAccount', 'changePassword', 'passkeySettings', 'rememberedDevices'),
            'supported_custom_components' => array('Global', 'ChangePassword', 'ConfirmSignIn', 'ConfirmSignUp', 'ConfirmResetPassword', 'ConfirmVerifyUser', 'EditAccount', 'ForceNewPassword', 'ForgotPassword', 'PasskeySettings', 'RememberedDevices', 'SetupTotp', 'SignIn', 'SignUp', 'VerifyUser'),
            'supported_custom_parts' => array('Header', 'Footer', 'FormFields'),
            'client_only_configuration_unavailable_to_php' => true,
        );

        return array(
            'configuration' => $configuration,
            'block_registration' => $this->block_registration_status($this->blocks),
            'missing_requirements' => array(),
        );
    }

    private function safe_string_list(mixed $value): array
    {
        $values = is_array($value) ? $value : (is_object($value) ? get_object_vars($value) : array($value));
        $strings = array();

        foreach ($values as $item) {
            if (is_string($item) || is_int($item) || is_float($item)) {
                $strings[] = (string) $item;
            }
        }

        return array_values(array_unique($strings));
    }

    private function safe_passwordless_settings(mixed $value): array
    {
        $raw = is_array($value) ? $value : (is_object($value) ? get_object_vars($value) : array());
        $allowed_methods = array('PASSWORD', 'EMAIL_OTP', 'SMS_OTP', 'WEB_AUTHN');
        $allowed_prompt_modes = array('ALWAYS', 'NEVER');
        $normalized = array();

        $hidden_methods = array_values(array_filter(
            $this->safe_string_list($raw['hiddenAuthMethods'] ?? array()),
            static fn(string $method): bool => in_array($method, $allowed_methods, true)
        ));
        if (!empty($hidden_methods)) {
            $normalized['hiddenAuthMethods'] = $hidden_methods;
        }

        $preferred_method = $raw['preferredAuthMethod'] ?? null;
        if (is_string($preferred_method) && in_array($preferred_method, $allowed_methods, true)) {
            $normalized['preferredAuthMethod'] = $preferred_method;
        }

        $prompts = $raw['passkeyRegistrationPrompts'] ?? null;
        if (is_bool($prompts)) {
            $normalized['passkeyRegistrationPrompts'] = $prompts;
        } elseif (is_array($prompts) || is_object($prompts)) {
            $prompt_values = is_array($prompts) ? $prompts : get_object_vars($prompts);
            $normalized_prompts = array();
            foreach (array('afterSignin', 'afterSignup') as $prompt_key) {
                $prompt_mode = $prompt_values[$prompt_key] ?? null;
                if (is_string($prompt_mode) && in_array($prompt_mode, $allowed_prompt_modes, true)) {
                    $normalized_prompts[$prompt_key] = $prompt_mode;
                }
            }
            if (!empty($normalized_prompts)) {
                $normalized['passkeyRegistrationPrompts'] = $normalized_prompts;
            }
        }

        return $normalized;
    }

    private function settings_object(): mixed
    {
        if (!function_exists('\SmartCloud\WPSuite\Gatey\gatey')) {
            return null;
        }

        $plugin = \SmartCloud\WPSuite\Gatey\gatey();
        if (!is_object($plugin)) {
            return null;
        }

        $ref = new \ReflectionObject($plugin);
        if (!$ref->hasProperty('admin')) {
            return null;
        }

        $prop = $ref->getProperty('admin');
        $prop->setAccessible(true);
        $admin = $prop->getValue($plugin);

        return is_object($admin) && method_exists($admin, 'getSettings') ? $admin->getSettings() : null;
    }
}

(new Provider())->bootstrap();
