<?php
/**
 * KRR GLOBAL WordPress Theme functions.
 * Strictly presentation, navigation, Customizer, SEO metadata, /ads.txt, and safe ad-placement rules.
 * Zero core school-management business logic lives here.
 */

declare(strict_types=1);

if (!defined('ABSPATH')) {
    exit;
}

define('KRR_THEME_VERSION', '2.0.1');

add_action('after_setup_theme', static function (): void {
    load_theme_textdomain('krr-global-theme', get_template_directory() . '/languages');
    add_theme_support('title-tag');
    add_theme_support('post-thumbnails');
    add_theme_support('automatic-feed-links');
    add_theme_support('html5', ['search-form', 'comment-form', 'comment-list', 'gallery', 'caption', 'style', 'script']);
    add_theme_support('custom-logo', [
        'height' => 80,
        'width' => 260,
        'flex-height' => true,
        'flex-width' => true,
    ]);

    register_nav_menus([
        'primary' => __('Primary Navigation', 'krr-global-theme'),
        'footer' => __('Footer Navigation', 'krr-global-theme'),
        'legal' => __('Legal & Policy Links', 'krr-global-theme'),
    ]);
});

add_action('widgets_init', static function (): void {
    register_sidebar([
        'name' => __('Public Footer Info', 'krr-global-theme'),
        'id' => 'krr-footer-info',
        'before_widget' => '<div class="krr-widget">',
        'after_widget' => '</div>',
        'before_title' => '<h3>',
        'after_title' => '</h3>',
    ]);

    register_sidebar([
        'name' => __('Public Content Ad Slot (Non-Portal Only)', 'krr-global-theme'),
        'id' => 'krr-public-ad-slot',
        'description' => __('Displays strictly on substantial public informational pages. Automatically suppressed on all portals, payment pages, receipts, verification, developer API, and admissions.', 'krr-global-theme'),
        'before_widget' => '<aside class="krr-ad-box" aria-label="Sponsored Notice">',
        'after_widget' => '</aside>',
        'before_title' => '<span class="krr-ad-label">',
        'after_title' => '</span>',
    ]);
});

add_action('wp_enqueue_scripts', static function (): void {
    wp_enqueue_style(
        'krr-google-fonts',
        'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=JetBrains+Mono:wght@400;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
        [],
        null
    );
    wp_enqueue_style('krr-theme-style', get_stylesheet_uri(), ['krr-google-fonts'], KRR_THEME_VERSION);
    wp_enqueue_style('krr-theme-layout', get_template_directory_uri() . '/assets/css/theme.css', ['krr-theme-style'], KRR_THEME_VERSION);
    wp_enqueue_script('krr-theme-js', get_template_directory_uri() . '/assets/js/theme.js', [], KRR_THEME_VERSION, true);
});

/**
 * Determine active presentation language ('en' or 'fr').
 */
function krr_theme_lang(): string
{
    if (isset($_GET['krr_lang'])) {
        return $_GET['krr_lang'] === 'fr' ? 'fr' : 'en';
    }
    if (isset($_COOKIE['krr_theme_lang'])) {
        return $_COOKIE['krr_theme_lang'] === 'fr' ? 'fr' : 'en';
    }
    $opt = (string) get_option('krr_global_default_lang', 'en');
    return $opt === 'fr' ? 'fr' : 'en';
}

function krr_theme_t(string $en, string $fr): string
{
    return krr_theme_lang() === 'fr' ? $fr : $en;
}

/**
 * Pull shared platform editorial/SEO/AdSense settings when core plugin is active.
 */
function krr_theme_platform_settings(): array
{
    if (class_exists('\KrrGlobalWp\Installer') && method_exists('\KrrGlobalWp\Installer', 'get_platform_settings')) {
        $settings = \KrrGlobalWp\Installer::get_platform_settings();
        if (is_array($settings)) {
            return $settings;
        }
    }
    return [];
}

function krr_theme_adsense_publisher_id(): string
{
    $modId = trim((string) get_theme_mod('krr_adsense_publisher_id', ''));
    if ($modId !== '') {
        return $modId;
    }
    $settings = krr_theme_platform_settings();
    return trim((string) ($settings['adsense_publisher_id'] ?? ''));
}

function krr_theme_is_adsense_enabled(): bool
{
    if ((bool) get_theme_mod('krr_adsense_enabled', false)) {
        return true;
    }
    $settings = krr_theme_platform_settings();
    return !empty($settings['adsense_enabled']);
}

/**
 * Serve dynamic /ads.txt synced with configured Google AdSense Publisher ID.
 */
add_action('template_redirect', static function (): void {
    $reqPath = isset($_SERVER['REQUEST_URI']) ? (string) parse_url((string) wp_unslash($_SERVER['REQUEST_URI']), PHP_URL_PATH) : '';
    if ($reqPath !== '/ads.txt' && !isset($_GET['krr_ads_txt'])) {
        return;
    }
    $pubId = krr_theme_adsense_publisher_id();
    header('Content-Type: text/plain; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    if ($pubId === '' || !krr_theme_is_adsense_enabled()) {
        echo "# AdSense publisher ID not active.\n";
        exit;
    }
    $normalized = preg_replace('/^ca-/', '', $pubId);
    echo 'google.com, ' . $normalized . ", DIRECT, f08c47fec0942fa0\n";
    exit;
}, 1);

/**
 * Enforce strict Google AdSense policy & UX safety:
 * - NEVER render ad scripts or containers on portals, auth/registration, payments, receipt/report card verification,
 *   admissions, Developer API marketplace, print receipt routes, search, 404, or thin pages (< 120 words).
 */
function krr_theme_is_ad_allowed_context(): bool
{
    if (is_admin() || is_user_logged_in() || is_404() || is_search() || isset($_GET['krr_print_receipt'])) {
        return false;
    }
    if (is_page_template('page-templates/template-portal.php') || is_page_template('page-templates/template-admissions.php')) {
        return false;
    }
    if (!empty(get_query_var('krr_school_slug'))) {
        return false;
    }

    if (is_singular()) {
        global $post;
        if (!$post) {
            return false;
        }
        $slug = (string) $post->post_name;
        $blockedSlugs = [
            'krr-portal',
            'krr-admissions',
            'krr-register-school',
            'krr-verify-document',
            'krr-developer-api',
            'krr-virtual-schools',
            'krr-campus-services',
            'contact',
        ];
        if (in_array($slug, $blockedSlugs, true)) {
            return false;
        }
        $content = (string) $post->post_content;
        if (preg_match('/\[krr_(portal_login|super_admin_portal|school_admin_portal|bursar_portal|teacher_portal|student_portal|parent_portal|admissions_apply|school_register|virtual_school|receipt_verify|report_card_verify|developer_portal|contact_form)\b/i', $content)) {
            return false;
        }
        if (!is_front_page()) {
            $plainWords = str_word_count(trim(wp_strip_all_tags(strip_shortcodes($content))));
            if ($plainWords < 120) {
                return false;
            }
        }
    }

    return krr_theme_is_adsense_enabled() && krr_theme_adsense_publisher_id() !== '';
}

function krr_theme_render_public_ad_box(string $slotSuffix = 'article-bottom'): void
{
    if (!krr_theme_is_ad_allowed_context()) {
        return;
    }
    $pubId = krr_theme_adsense_publisher_id();
    if ($pubId === '') {
        return;
    }
    $settings = krr_theme_platform_settings();
    $slotId = trim((string) ($settings['adsense_slot_id'] ?? ''));
    echo '<aside class="krr-ad-box" aria-label="' . esc_attr(krr_theme_t('Advertisement', 'Annonce')) . '">';
    echo '<span class="krr-ad-label">' . esc_html(krr_theme_t('Sponsored Information', 'Information Sponsorisée')) . '</span>';
    if ($slotId !== '') {
        echo '<ins class="adsbygoogle" style="display:block" data-ad-client="' . esc_attr($pubId) . '" data-ad-slot="' . esc_attr($slotId) . '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
        echo '<script>(adsbygoogle = window.adsbygoogle || []).push({});</script>';
    } elseif (is_active_sidebar('krr-public-ad-slot')) {
        dynamic_sidebar('krr-public-ad-slot');
    } else {
        echo '<ins class="adsbygoogle" style="display:block" data-ad-client="' . esc_attr($pubId) . '" data-ad-slot="' . esc_attr($slotSuffix) . '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
    }
    echo '</aside>';
}

add_action('customize_register', static function (\WP_Customize_Manager $wp_customize): void {
    $wp_customize->add_section('krr_identity_section', [
        'title' => __('KRR GLOBAL Identity & Hero', 'krr-global-theme'),
        'priority' => 30,
    ]);

    $fields = [
        'krr_hero_headline_en' => ['Hero Headline (English)', 'Clear Admissions, Honest Fee Records & Bilingual School Administration', 'text'],
        'krr_hero_headline_fr' => ['Hero Headline (French)', 'Admissions Claires, Comptabilité Scolaire Fiable et Administration Bilingue', 'text'],
        'krr_hero_sub_en' => ['Hero Subheadline (English)', 'Built for nursery, primary, secondary, and technical schools: parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating any ledger balance, and families download QR-verified A4 receipts.', 'textarea'],
        'krr_hero_sub_fr' => ['Hero Subheadline (French)', 'Conçu pour les écoles maternelles, primaires, secondaires et techniques : dossiers en ligne, contrôle manuel MTN MoMo / Orange Money et reçus A4 vérifiables par QR.', 'textarea'],
        'krr_portal_page_url' => ['School Portal Page URL', home_url('/krr-portal/'), 'url'],
        'krr_admissions_page_url' => ['Admissions Page URL', home_url('/krr-admissions/'), 'url'],
        'krr_contact_email' => ['Official Contact Email (Leave blank if unconfigured)', '', 'email'],
        'krr_contact_phone' => ['Official Contact Phone (Leave blank if unconfigured)', '', 'text'],
        'krr_contact_address' => ['Official Address', '', 'text'],
        'krr_momo_guide_note' => ['Payment Verification Guide Note', 'Tuition and subscription payments are submitted via official MTN Mobile Money or Orange Money accounts and confirmed manually by an authorized officer before an official receipt is issued.', 'textarea'],
        'krr_adsense_publisher_id' => ['Google AdSense Publisher ID (Public Pages Only)', '', 'text'],
    ];

    foreach ($fields as $key => [$label, $default, $type]) {
        $sanitize = $type === 'url' ? 'esc_url_raw' : ($type === 'email' ? 'sanitize_email' : ($type === 'textarea' ? 'sanitize_textarea_field' : 'sanitize_text_field'));
        $wp_customize->add_setting($key, ['default' => $default, 'sanitize_callback' => $sanitize]);
        $wp_customize->add_control($key, ['label' => $label, 'section' => 'krr_identity_section', 'type' => $type === 'email' || $type === 'url' ? 'text' : $type]);
    }

    $wp_customize->add_setting('krr_adsense_enabled', ['default' => false, 'sanitize_callback' => static fn ($v): bool => (bool) $v]);
    $wp_customize->add_control('krr_adsense_enabled', [
        'label' => __('Enable AdSense on Public Informational Pages Only (Never on Portals/Payments)', 'krr-global-theme'),
        'section' => 'krr_identity_section',
        'type' => 'checkbox',
    ]);
});

add_action('wp_head', static function (): void {
    $settings = krr_theme_platform_settings();
    $lang = krr_theme_lang();
    $pid = is_singular() ? (int) get_the_ID() : 0;

    $vbTitle = $pid ? trim((string) get_post_meta($pid, '_krr_vb_seo_title', true)) : '';
    $vbDesc = $pid ? trim((string) get_post_meta($pid, '_krr_vb_seo_description', true)) : '';
    $vbCanonical = $pid ? trim((string) get_post_meta($pid, '_krr_vb_canonical_url', true)) : '';

    $title = $vbTitle !== '' ? $vbTitle : wp_get_document_title();
    $desc = $vbDesc;
    if ($desc === '') {
        $desc = (string) ($settings['seo_description_' . $lang] ?? get_bloginfo('description'));
    }
    if ($desc === '') {
        $desc = (string) get_theme_mod('krr_hero_sub_' . $lang, '');
    }
    $cleanDesc = wp_strip_all_tags($desc);
    $canonical = $vbCanonical !== '' ? $vbCanonical : (is_singular() ? (string) get_permalink() : home_url('/'));

    if ($vbDesc === '') {
        echo '<meta name="description" content="' . esc_attr($cleanDesc) . '" />' . "\n";
        echo '<meta property="og:description" content="' . esc_attr($cleanDesc) . '" />' . "\n";
        echo '<meta name="twitter:description" content="' . esc_attr($cleanDesc) . '" />' . "\n";
    }
    if ($vbCanonical === '') {
        echo '<link rel="canonical" href="' . esc_url($canonical) . '" />' . "\n";
    }
    if ($vbTitle === '') {
        echo '<meta property="og:title" content="' . esc_attr($title) . '" />' . "\n";
        echo '<meta name="twitter:title" content="' . esc_attr($title) . '" />' . "\n";
    }

    echo '<meta property="og:type" content="website" />' . "\n";
    echo '<meta property="og:url" content="' . esc_url($canonical) . '" />' . "\n";
    echo '<meta property="og:locale" content="' . ($lang === 'fr' ? 'fr_FR' : 'en_US') . '" />' . "\n";
    echo '<meta name="twitter:card" content="summary_large_image" />' . "\n";
    echo '<link rel="alternate" hreflang="en" href="' . esc_url(add_query_arg('krr_lang', 'en', $canonical)) . '" />' . "\n";
    echo '<link rel="alternate" hreflang="fr" href="' . esc_url(add_query_arg('krr_lang', 'fr', $canonical)) . '" />' . "\n";

    $email = trim((string) get_theme_mod('krr_contact_email', (string) ($settings['support_email'] ?? '')));
    $phone = trim((string) get_theme_mod('krr_contact_phone', (string) ($settings['support_phone'] ?? '')));
    $org = [
        '@type' => 'EducationalOrganization',
        'name' => get_bloginfo('name'),
        'url' => home_url('/'),
        'description' => $cleanDesc,
    ];
    if ($email !== '') {
        $org['email'] = $email;
    }
    if ($phone !== '') {
        $org['telephone'] = $phone;
    }
    $appSchema = [
        '@type' => 'SoftwareApplication',
        'name' => get_bloginfo('name') . ' School Management System',
        'applicationCategory' => 'EducationalApplication',
        'operatingSystem' => 'Web',
        'url' => home_url('/'),
        'description' => $cleanDesc,
    ];

    echo '<script type="application/ld+json">' . wp_json_encode([
        '@context' => 'https://schema.org',
        '@graph' => [$org, $appSchema],
    ], JSON_UNESCAPED_SLASHES) . '</script>' . "\n";

    $pubId = krr_theme_adsense_publisher_id();
    if ($pubId !== '' && krr_theme_is_ad_allowed_context()) {
        echo '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' . esc_attr($pubId) . '" crossorigin="anonymous"></script>' . "\n";
    }
}, 5);
