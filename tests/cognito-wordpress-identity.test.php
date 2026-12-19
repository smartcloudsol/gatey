<?php
declare(strict_types=1);

define('ABSPATH', __DIR__ . '/');
define('DB_NAME', 'gatey_identity_fixture');

class WP_User
{
    public function __construct(public int $ID, public string $user_login, public string $user_email, public string $role)
    {
    }
}

class WP_Error
{
    public function __construct(public string $code, public string $message, public array $data)
    {
    }
}

$wpdb = new class {
    public string $users = 'wp_users';
    public bool $locked = false;
    public bool $available = true;

    public function prepare(string $sql, string $key): string
    {
        return $sql;
    }

    public function get_var(string $sql): ?int
    {
        if (str_starts_with($sql, 'SELECT RELEASE_LOCK')) {
            $this->locked = false;
            return 1;
        }
        if (!$this->available || $this->locked) {
            return null;
        }
        $this->locked = true;
        return 1;
    }
};

$users = array();
$metadata = array();

function assert_identity(bool $pass, string $description): void
{
    if (!$pass) {
        throw new RuntimeException($description);
    }
}

function __(string $message, string $domain): string { return $message; }
function get_current_blog_id(): int { return 1; }
function is_multisite(): bool { return false; }
function is_email(string $email): bool { return filter_var($email, FILTER_VALIDATE_EMAIL) !== false; }
function sanitize_user(string $login, bool $strict): string { return $login; }
function sanitize_text_field(string $value): string { return trim($value); }
function wp_slash(string $value): string { return addslashes($value); }
function wp_generate_password(int $length): string { return str_repeat('a', $length); }
function get_role(string $role): ?object { return (object) array('name' => $role); }
function is_wp_error(mixed $value): bool { return $value instanceof WP_Error; }

function get_users(array $query): array
{
    return array_values(array_filter($GLOBALS['users'], static function (WP_User $user) use ($query): bool {
        return in_array($query['meta_value'], get_user_meta($user->ID, $query['meta_key']), true);
    }));
}

function get_user_meta(int $id, string $key): array { return $GLOBALS['metadata'][$id][$key] ?? array(); }
function metadata_exists(string $type, int $id, string $key): bool { return isset($GLOBALS['metadata'][$id][$key]); }

function add_user_meta(int $id, string $key, string $value, bool $unique): bool
{
    assert_identity($GLOBALS['wpdb']->locked, 'Identity writes use the provisioning lock.');
    if ($unique && metadata_exists('user', $id, $key)) {
        return false;
    }
    $GLOBALS['metadata'][$id][$key][] = $value;
    return true;
}

function get_user_by(string $field, string $value): WP_User|false
{
    $property = $field === 'login' ? 'user_login' : 'user_email';
    foreach ($GLOBALS['users'] as $user) {
        if ($user->{$property} === $value) {
            return $user;
        }
    }
    return false;
}

function username_exists(string $login): int|false { return get_user_by('login', $login)->ID ?? false; }

function wp_insert_user(array $data): int
{
    $id = count($GLOBALS['users']) + 1;
    $GLOBALS['users'][$id] = new WP_User($id, $data['user_login'], $data['user_email'], $data['role']);
    foreach ($data['meta_input'] as $key => $value) {
        add_user_meta($id, $key, $value, true);
    }
    return $id;
}

require dirname(__DIR__) . '/admin/php/cognito-wordpress-identity.php';

use SmartCloud\WPSuite\Gatey\CognitoWordPressIdentity;

$issuer = 'https://issuer.example/pool';
$existing = new WP_User(1, 'editor', 'editor@example.test', 'editor');
$users[$existing->ID] = $existing;
$claims = array(
    'iss' => $issuer,
    'sub' => 'editor-account',
    'cognito:username' => 'editor-cognito',
    'email' => 'editor@example.test',
    'email_verified' => true,
);

$unlinked = CognitoWordPressIdentity::resolve($claims, 0);
assert_identity($unlinked instanceof WP_Error && $unlinked->code === 'gatey_account_link_required', 'An existing account requires native WordPress sign-in first.');
assert_identity(empty($metadata) && !$wpdb->locked, 'An unconfirmed link leaves persistent state unchanged.');
assert_identity(CognitoWordPressIdentity::resolve($claims, $existing->ID) === $existing, 'Native WordPress login confirms first link.');
assert_identity(CognitoWordPressIdentity::resolve($claims, 0) === $existing, 'Subsequent sign-in resolves the saved identity.');

$updatedClaims = array_replace($claims, array('email' => 'new@example.test', 'cognito:username' => 'new-name'));
assert_identity(CognitoWordPressIdentity::resolve($updatedClaims, 0) === $existing, 'Binding survives ordinary profile changes.');
assert_identity($existing->user_email === 'editor@example.test', 'WordPress retains its recovery email.');

$newClaims = array('iss' => $issuer, 'sub' => 'new-account', 'cognito:username' => 'new-member');
$new = CognitoWordPressIdentity::resolve($newClaims, 0);
assert_identity($new instanceof WP_User && $new->role === 'subscriber' && $new->ID !== $existing->ID, 'New accounts are provisioned as subscribers.');
assert_identity(CognitoWordPressIdentity::resolve($newClaims, 0) === $new, 'Provisioning is idempotent.');

$wpdb->available = false;
$pending = CognitoWordPressIdentity::resolve(array_replace($newClaims, array('sub' => 'pending-account')), 0);
assert_identity($pending instanceof WP_Error && $pending->data['status'] === 503 && count($users) === 2, 'An unavailable lock defers first-time provisioning.');
echo "Cognito WordPress identity contract: PASS.\n";
