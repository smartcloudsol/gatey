<?php

namespace SmartCloud\WPSuite\Gatey;

use WP_Error;
use WP_User;

if (!defined('ABSPATH')) {
    exit;
}

final class CognitoWordPressIdentity
{
    /**
     * Resolve a verified Cognito identity. Only a native WordPress session
     * can authorize linking an existing account for the first time.
     */
    public static function resolve(array $claims, int $wordpressUserId): WP_User|WP_Error
    {
        $issuer = $claims['iss'] ?? null;
        $subject = $claims['sub'] ?? null;
        if (!is_string($issuer) || $issuer === '' || !is_string($subject) ||
            $subject === '' || strlen($subject) > 255 || preg_match('/[\x00-\x20\x7f]/', $subject)) {
            return new WP_Error('gatey_invalid_identity', __('Invalid token.', 'gatey'), array('status' => 401));
        }

        $key = '_gatey_cognito_identity_' . get_current_blog_id() . '_' . hash('sha256', $issuer);
        $identity = hash('sha256', $subject);
        $user = self::find($key, $identity);
        if ($user !== null) {
            return $user;
        }

        // User meta has no uniqueness constraint. Serialize initial links and
        // provisioning across workers, and recheck after acquiring the lock.
        global $wpdb;
        $lock = 'gatey:' . substr(hash('sha256', DB_NAME . ':' . $wpdb->users), 0, 56);
        // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Session advisory locks must execute directly.
        if ((string) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 5)', $lock)) !== '1') {
            return self::failure(503);
        }

        try {
            return self::find($key, $identity) ?? self::bind($key, $identity, $claims, $wordpressUserId);
        } finally {
            // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Release the lock on this database connection.
            $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock));
        }
    }

    private static function find(string $key, string $identity): WP_User|WP_Error|null
    {
        $users = get_users(array(
            'blog_id' => 0,
            'number' => 2,
            'meta_key' => $key, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- Private identity key for this site and issuer.
            'meta_value' => $identity, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value -- Exact lookup of the verified subject hash.
            'cache_results' => false,
        ));
        if ($users === array()) {
            return null;
        }
        if (count($users) !== 1 || get_user_meta($users[0]->ID, $key) !== array($identity) ||
            (is_multisite() && !is_user_member_of_blog($users[0]->ID))) {
            return self::failure(403);
        }
        return $users[0];
    }

    private static function bind(string $key, string $identity, array $claims, int $wordpressUserId): WP_User|WP_Error
    {
        $email = ($claims['email_verified'] ?? false) === true &&
            is_string($claims['email'] ?? null) && is_email($claims['email'])
            ? $claims['email']
            : '';
        $user = $email === '' ? false : get_user_by('email', $email);
        if ($user) {
            if ($wordpressUserId !== $user->ID ||
                (is_multisite() && !is_user_member_of_blog($user->ID)) ||
                metadata_exists('user', $user->ID, $key)) {
                return self::linkRequired();
            }
        } else {
            if ($wordpressUserId > 0) {
                return self::linkRequired();
            }
            $login = is_string($claims['cognito:username'] ?? null) ? sanitize_user($claims['cognito:username'], true) : '';
            if ($login === '' || strlen($login) > 60 || username_exists($login)) {
                $login = 'gatey_' . substr(hash('sha256', $key . ':' . $identity), 0, 40);
            }
            if (username_exists($login) || get_role('subscriber') === null) {
                return self::failure(403);
            }
            $userId = wp_insert_user(array(
                'user_login' => $login,
                'user_pass' => wp_generate_password(32),
                'user_email' => $email,
                'first_name' => self::profileValue($claims, 'given_name'),
                'last_name' => self::profileValue($claims, 'family_name'),
                'nickname' => self::profileValue($claims, 'preferred_username'),
                'role' => 'subscriber',
                'meta_input' => array($key => $identity),
            ));
            if (is_wp_error($userId)) {
                return self::failure(500);
            }
            return self::find($key, $identity) ?? self::failure(500);
        }

        if (!add_user_meta($user->ID, $key, $identity, true)) {
            return self::failure(500);
        }
        return self::find($key, $identity) ?? self::failure(500);
    }

    private static function profileValue(array $claims, string $name): string
    {
        return is_string($claims[$name] ?? null) ? wp_slash(sanitize_text_field($claims[$name])) : '';
    }

    private static function failure(int $status): WP_Error
    {
        return new WP_Error('gatey_wordpress_sign_in_failed', __('Unable to complete WordPress sign-in.', 'gatey'), array('status' => $status));
    }

    private static function linkRequired(): WP_Error
    {
        return new WP_Error(
            'gatey_account_link_required',
            __('To link an existing account, sign in to WordPress first, then sign in with Cognito using the same verified email address.', 'gatey'),
            array('status' => 409)
        );
    }
}
