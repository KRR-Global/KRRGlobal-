<?php
declare(strict_types=1);

namespace KrrGlobalVb;

if (!defined('ABSPATH')) {
    exit;
}

final class RestController
{
    private const NS = 'krr-global-vb/v1';

    public static function init(): void
    {
        add_action('rest_api_init', [self::class, 'register_routes']);
    }

    public static function can_edit(): bool
    {
        return is_user_logged_in() && (current_user_can('edit_pages') || current_user_can('krr_manage_school') || current_user_can('manage_options'));
    }

    public static function register_routes(): void
    {
        register_rest_route(self::NS, '/workspace', [
            'methods' => 'GET',
            'permission_callback' => [self::class, 'can_edit'],
            'callback' => [self::class, 'get_workspace'],
        ]);

        register_rest_route(self::NS, '/pages', [
            'methods' => 'POST',
            'permission_callback' => [self::class, 'can_edit'],
            'callback' => [self::class, 'create_page'],
        ]);

        register_rest_route(self::NS, '/pages/(?P<id>\d+)', [
            'methods' => 'GET',
            'permission_callback' => [self::class, 'can_edit'],
            'callback' => [self::class, 'get_page'],
        ]);

        register_rest_route(self::NS, '/pages/(?P<id>\d+)/draft', [
            'methods' => 'POST',
            'permission_callback' => [self::class, 'can_edit'],
            'callback' => [self::class, 'save_draft'],
        ]);

        register_rest_route(self::NS, '/pages/(?P<id>\d+)/publish', [
            'methods' => 'POST',
            'permission_callback' => [self::class, 'can_edit'],
            'callback' => [self::class, 'publish_page'],
        ]);

        register_rest_route(self::NS, '/pages/(?P<id>\d+)/revert/(?P<revId>\d+)', [
            'methods' => 'POST',
            'permission_callback' => [self::class, 'can_edit'],
            'callback' => [self::class, 'revert_revision'],
        ]);

        register_rest_route(self::NS, '/global-styles', [
            'methods' => 'POST',
            'permission_callback' => [self::class, 'can_edit'],
            'callback' => [self::class, 'save_global_styles'],
        ]);

        register_rest_route(self::NS, '/templates', [
            'methods' => 'POST',
            'permission_callback' => [self::class, 'can_edit'],
            'callback' => [self::class, 'save_reusable_asset'],
        ]);
    }

    public static function get_workspace(): \WP_REST_Response
    {
        $pages = get_posts([
            'post_type' => 'page',
            'post_status' => ['publish', 'draft', 'private'],
            'numberposts' => 100,
            'orderby' => 'menu_order title',
            'order' => 'ASC',
        ]);
        $pageList = array_map(static fn (\WP_Post $p): array => [
            'id' => $p->ID,
            'title' => $p->post_title,
            'slug' => $p->post_name,
            'status' => $p->post_status,
            'permalink' => get_permalink($p->ID),
            'is_front_page' => ((int) get_option('page_on_front', 0) === $p->ID),
        ], $pages);

        $templates = get_posts(['post_type' => 'krr_vb_template', 'post_status' => 'publish', 'numberposts' => 50]);
        $components = get_posts(['post_type' => 'krr_vb_component', 'post_status' => 'publish', 'numberposts' => 50]);

        return new \WP_REST_Response([
            'pages' => $pageList,
            'global_styles' => get_option('krr_vb_global_styles', []),
            'menus' => wp_get_nav_menus(['fields' => 'id=>name']),
            'templates' => array_map(static fn (\WP_Post $t): array => [
                'id' => $t->ID,
                'title' => $t->post_title,
                'blocks' => json_decode((string) get_post_meta($t->ID, '_krr_vb_blocks_json', true), true) ?: [],
            ], $templates),
            'components' => array_map(static fn (\WP_Post $c): array => [
                'id' => $c->ID,
                'title' => $c->post_title,
                'blocks' => json_decode((string) get_post_meta($c->ID, '_krr_vb_blocks_json', true), true) ?: [],
            ], $components),
            'starter_templates' => self::get_starter_templates(),
        ], 200);
    }

    private static function get_starter_templates(): array
    {
        return [
            [
                'id' => 'starter_home',
                'title' => 'Starter: Home & School Overview',
                'blocks' => [
                    [
                        'type' => 'hero',
                        'heading' => 'Clear Admissions, Honest Fee Records & Bilingual School Administration',
                        'body' => 'Built for nursery, primary, secondary, and technical schools: parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating any ledger balance, and families download QR-verified A4 PDF receipts from home.',
                        'buttonText' => 'Open School Portal',
                        'buttonUrl' => '/krr-portal/',
                        'padding' => 48,
                        'bgColor' => '#f8fafc',
                    ],
                    [
                        'type' => 'stats_strip',
                        'heading' => 'Built for Daily School Accountability',
                        'columns' => 3,
                        'padding' => 28,
                        'items' => [
                            ['title' => 'Dual Education Systems', 'text' => 'Anglophone General (GCE), Francophone General (BEPC / BAC) & Technical Trades'],
                            ['title' => 'Manual MoMo Controls', 'text' => 'Bursars check every MTN MoMo and Orange Money transaction ID before confirming'],
                            ['title' => 'QR-Verified Records', 'text' => 'Tamper-evident official receipts (KRRV-...) and report cards (KRR-RC-...)'],
                        ],
                    ],
                    ['type' => 'curriculum_pathways', 'heading' => 'Supported Academic & Technical Pathways', 'columns' => 3, 'padding' => 32],
                    ['type' => 'pricing_plans', 'heading' => 'Transparent Institutional Plans', 'columns' => 3, 'padding' => 28],
                    ['type' => 'faq_accordion', 'heading' => 'Frequently Asked Questions', 'padding' => 28],
                ],
            ],
            [
                'id' => 'starter_about',
                'title' => 'Starter: About KRR GLOBAL',
                'blocks' => [
                    [
                        'type' => 'text',
                        'heading' => 'Why Schools Switch from Carbon-Copy Books & Scattered Spreadsheets',
                        'body' => "During peak registration weeks in September and January, parents queue outside bursary offices just to verify whether a Mobile Money transfer arrived. KRR GLOBAL replaces stacked paper files with separate, audit-logged portals for each accredited school.\n\nNo student balance or subscription moves until a human Bursar or Super Administrator inspects the Mobile Money reference ID and proof screenshot.",
                        'padding' => 36,
                    ],
                    ['type' => 'cta_buttons', 'heading' => 'Explore Partner Schools', 'body' => 'Browse active institutions or register your own school workspace.', 'buttonText' => 'Register a School', 'buttonUrl' => '/krr-register-school/', 'padding' => 28, 'bgColor' => '#f8fafc'],
                ],
            ],
            [
                'id' => 'starter_academics',
                'title' => 'Starter: Academic Pathways & Trades',
                'blocks' => [
                    ['type' => 'curriculum_pathways', 'heading' => 'Anglophone, Francophone & Technical Curriculum Architecture', 'columns' => 3, 'padding' => 32],
                    ['type' => 'shortcode_embed', 'shortcode' => 'krr_academics_guide', 'padding' => 24],
                ],
            ],
            [
                'id' => 'starter_pricing',
                'title' => 'Starter: Pricing & Enrollment',
                'blocks' => [
                    ['type' => 'pricing_plans', 'heading' => 'Annual Institutional Subscriptions', 'columns' => 3, 'padding' => 32],
                    ['type' => 'shortcode_embed', 'shortcode' => 'krr_school_register', 'padding' => 24],
                ],
            ],
            [
                'id' => 'starter_contact',
                'title' => 'Starter: Contact & Support FAQ',
                'blocks' => [
                    ['type' => 'contact_form', 'heading' => 'Reach KRR GLOBAL Onboarding & Support', 'padding' => 28],
                    ['type' => 'faq_accordion', 'heading' => 'Common Questions', 'padding' => 28],
                ],
            ],
        ];
    }

    public static function create_page(\WP_REST_Request $req): \WP_REST_Response
    {
        $p = $req->get_json_params() ?: [];
        $title = sanitize_text_field((string) ($p['title'] ?? ''));
        if ($title === '') {
            return new \WP_REST_Response(['error' => 'Page title is required.'], 400);
        }

        $status = in_array((string) ($p['status'] ?? 'draft'), ['publish', 'draft', 'private'], true)
            ? (string) $p['status']
            : 'draft';

        $blocks = is_array($p['blocks'] ?? null) ? $p['blocks'] : [];
        $rendered = Renderer::render_blocks_to_html($blocks);

        $postId = wp_insert_post([
            'post_type' => 'page',
            'post_title' => $title,
            'post_name' => sanitize_title((string) ($p['slug'] ?? $title)),
            'post_status' => $status,
            'post_content' => $rendered,
        ], true);

        if (is_wp_error($postId)) {
            return new \WP_REST_Response(['error' => $postId->get_error_message()], 500);
        }

        update_post_meta($postId, '_krr_vb_draft_json', wp_json_encode($blocks));
        if ($status === 'publish') {
            update_post_meta($postId, '_krr_vb_published_json', wp_json_encode($blocks));
        }

        return new \WP_REST_Response([
            'ok' => true,
            'id' => $postId,
            'title' => $title,
            'permalink' => get_permalink($postId),
        ], 201);
    }

    public static function get_page(\WP_REST_Request $req): \WP_REST_Response
    {
        $id = absint($req['id']);
        $post = get_post($id);
        if (!$post || $post->post_type !== 'page') {
            return new \WP_REST_Response(['error' => 'Page not found.'], 404);
        }

        $draft = json_decode((string) get_post_meta($id, '_krr_vb_draft_json', true), true);
        $published = json_decode((string) get_post_meta($id, '_krr_vb_published_json', true), true);
        if (!is_array($draft)) {
            $draft = is_array($published) ? $published : [[
                'type' => 'text',
                'heading' => $post->post_title,
                'body' => wp_strip_all_tags($post->post_content),
                'padding' => 32,
                'columns' => 1,
            ]];
        }

        global $wpdb;
        $revisions = $wpdb->get_results(
            $wpdb->prepare(
                "SELECT id, revision_note, status, created_at FROM {$wpdb->prefix}krr_builder_revisions WHERE post_id = %d ORDER BY id DESC LIMIT 20",
                $id
            ),
            ARRAY_A
        ) ?: [];

        $previewUrl = add_query_arg([
            'krr_vb_preview' => '1',
            'krr_vb_nonce' => wp_create_nonce('krr_vb_preview_post_' . $id),
        ], get_permalink($id));

        return new \WP_REST_Response([
            'id' => $post->ID,
            'title' => $post->post_title,
            'status' => $post->post_status,
            'permalink' => get_permalink($id),
            'preview_url' => $previewUrl,
            'is_front_page' => ((int) get_option('page_on_front', 0) === $id),
            'blocks' => $draft,
            'seo' => [
                'title' => (string) get_post_meta($id, '_krr_vb_seo_title', true),
                'description' => (string) get_post_meta($id, '_krr_vb_seo_description', true),
                'og_image' => (string) get_post_meta($id, '_krr_vb_og_image', true),
                'canonical_url' => (string) get_post_meta($id, '_krr_vb_canonical_url', true),
                'schema_type' => (string) (get_post_meta($id, '_krr_vb_schema_type', true) ?: 'WebPage'),
            ],
            'revisions' => $revisions,
        ], 200);
    }

    public static function save_draft(\WP_REST_Request $req): \WP_REST_Response
    {
        $id = absint($req['id']);
        $post = get_post($id);
        if (!$post || $post->post_type !== 'page') {
            return new \WP_REST_Response(['error' => 'Page not found.'], 404);
        }

        $p = $req->get_json_params() ?: [];
        $blocks = is_array($p['blocks'] ?? null) ? $p['blocks'] : [];
        $seo = is_array($p['seo'] ?? null) ? $p['seo'] : [];

        update_post_meta($id, '_krr_vb_draft_json', wp_json_encode($blocks));
        update_post_meta($id, '_krr_vb_seo_title', sanitize_text_field((string) ($seo['title'] ?? '')));
        update_post_meta($id, '_krr_vb_seo_description', sanitize_textarea_field((string) ($seo['description'] ?? '')));
        update_post_meta($id, '_krr_vb_og_image', esc_url_raw((string) ($seo['og_image'] ?? '')));
        update_post_meta($id, '_krr_vb_canonical_url', esc_url_raw((string) ($seo['canonical_url'] ?? '')));
        update_post_meta($id, '_krr_vb_schema_type', sanitize_text_field((string) ($seo['schema_type'] ?? 'WebPage')));

        return new \WP_REST_Response([
            'ok' => true,
            'saved_at' => current_time('mysql'),
            'message' => 'Draft saved persistently in WordPress database.',
        ], 200);
    }

    public static function publish_page(\WP_REST_Request $req): \WP_REST_Response
    {
        $id = absint($req['id']);
        $post = get_post($id);
        if (!$post || $post->post_type !== 'page') {
            return new \WP_REST_Response(['error' => 'Page not found.'], 404);
        }

        $p = $req->get_json_params() ?: [];
        $blocks = is_array($p['blocks'] ?? null) ? $p['blocks'] : [];
        $title = sanitize_text_field((string) ($p['title'] ?? $post->post_title));
        $status = in_array((string) ($p['status'] ?? 'publish'), ['publish', 'draft', 'private'], true)
            ? (string) $p['status']
            : 'publish';
        $seo = is_array($p['seo'] ?? null) ? $p['seo'] : [];
        $note = sanitize_text_field((string) ($p['note'] ?? 'Published via Virtual Builder'));

        $renderedHtml = Renderer::render_blocks_to_html($blocks);
        $updated = wp_update_post([
            'ID' => $id,
            'post_title' => $title,
            'post_status' => $status,
            'post_content' => $renderedHtml,
        ], true);

        if (is_wp_error($updated) || (int) $updated <= 0) {
            $errMsg = is_wp_error($updated) ? $updated->get_error_message() : 'Database update returned 0.';
            return new \WP_REST_Response(['ok' => false, 'error' => 'Publish failed: ' . $errMsg], 500);
        }

        $jsonBlocks = wp_json_encode($blocks);
        update_post_meta($id, '_krr_vb_draft_json', $jsonBlocks);
        update_post_meta($id, '_krr_vb_published_json', $jsonBlocks);
        update_post_meta($id, '_krr_vb_seo_title', sanitize_text_field((string) ($seo['title'] ?? '')));
        update_post_meta($id, '_krr_vb_seo_description', sanitize_textarea_field((string) ($seo['description'] ?? '')));
        update_post_meta($id, '_krr_vb_og_image', esc_url_raw((string) ($seo['og_image'] ?? '')));
        update_post_meta($id, '_krr_vb_canonical_url', esc_url_raw((string) ($seo['canonical_url'] ?? '')));
        update_post_meta($id, '_krr_vb_schema_type', sanitize_text_field((string) ($seo['schema_type'] ?? 'WebPage')));

        if (!empty($p['set_as_homepage'])) {
            update_option('show_on_front', 'page');
            update_option('page_on_front', $id);
        }

        global $wpdb;
        $revOk = $wpdb->insert($wpdb->prefix . 'krr_builder_revisions', [
            'post_id' => $id,
            'author_wp_user_id' => get_current_user_id(),
            'revision_note' => $note,
            'blocks_json' => (string) $jsonBlocks,
            'seo_json' => wp_json_encode($seo),
            'status' => strtoupper($status),
        ]);

        if ($revOk === false) {
            return new \WP_REST_Response(['ok' => false, 'error' => 'Post saved, but revision audit insert failed.'], 500);
        }

        return new \WP_REST_Response([
            'ok' => true,
            'id' => $id,
            'status' => $status,
            'permalink' => get_permalink($id),
            'revision_id' => (int) $wpdb->insert_id,
        ], 200);
    }

    public static function revert_revision(\WP_REST_Request $req): \WP_REST_Response
    {
        global $wpdb;
        $id = absint($req['id']);
        $revId = absint($req['revId']);
        $rev = $wpdb->get_row(
            $wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_builder_revisions WHERE id = %d AND post_id = %d LIMIT 1", $revId, $id),
            ARRAY_A
        );
        if (!$rev) {
            return new \WP_REST_Response(['error' => 'Revision not found.'], 404);
        }

        $blocks = json_decode((string) $rev['blocks_json'], true);
        if (!is_array($blocks)) {
            return new \WP_REST_Response(['error' => 'Corrupt revision payload.'], 500);
        }

        $rendered = Renderer::render_blocks_to_html($blocks);
        $updated = wp_update_post(['ID' => $id, 'post_content' => $rendered], true);
        if (is_wp_error($updated)) {
            return new \WP_REST_Response(['error' => $updated->get_error_message()], 500);
        }

        update_post_meta($id, '_krr_vb_draft_json', (string) $rev['blocks_json']);
        update_post_meta($id, '_krr_vb_published_json', (string) $rev['blocks_json']);

        return new \WP_REST_Response(['ok' => true, 'blocks' => $blocks, 'message' => 'Reverted to revision #' . $revId], 200);
    }

    public static function save_global_styles(\WP_REST_Request $req): \WP_REST_Response
    {
        $p = $req->get_json_params() ?: [];
        $clean = [
            'primary_color' => sanitize_hex_color((string) ($p['primary_color'] ?? '#0f2942')) ?: '#0f2942',
            'accent_color' => sanitize_hex_color((string) ($p['accent_color'] ?? '#047857')) ?: '#047857',
            'highlight_color' => sanitize_hex_color((string) ($p['highlight_color'] ?? '#d97706')) ?: '#d97706',
            'heading_font' => sanitize_text_field((string) ($p['heading_font'] ?? 'Plus Jakarta Sans, sans-serif')),
            'body_font' => sanitize_text_field((string) ($p['body_font'] ?? 'Plus Jakarta Sans, sans-serif')),
            'header_cta_label' => sanitize_text_field((string) ($p['header_cta_label'] ?? 'Portal Sign In')),
            'header_cta_url' => esc_url_raw((string) ($p['header_cta_url'] ?? home_url('/krr-portal/'))),
            'footer_tagline' => sanitize_textarea_field((string) ($p['footer_tagline'] ?? '')),
        ];
        update_option('krr_vb_global_styles', $clean);
        return new \WP_REST_Response(['ok' => true, 'global_styles' => $clean], 200);
    }

    public static function save_reusable_asset(\WP_REST_Request $req): \WP_REST_Response
    {
        $p = $req->get_json_params() ?: [];
        $kind = ($p['kind'] ?? 'template') === 'component' ? 'krr_vb_component' : 'krr_vb_template';
        $title = sanitize_text_field((string) ($p['title'] ?? ''));
        $blocks = is_array($p['blocks'] ?? null) ? $p['blocks'] : [];
        if ($title === '' || empty($blocks)) {
            return new \WP_REST_Response(['error' => 'Title and blocks are required.'], 400);
        }

        $postId = wp_insert_post([
            'post_type' => $kind,
            'post_title' => $title,
            'post_status' => 'publish',
        ], true);
        if (is_wp_error($postId)) {
            return new \WP_REST_Response(['error' => $postId->get_error_message()], 500);
        }
        update_post_meta($postId, '_krr_vb_blocks_json', wp_json_encode($blocks));
        return new \WP_REST_Response(['ok' => true, 'id' => $postId, 'title' => $title], 201);
    }
}
