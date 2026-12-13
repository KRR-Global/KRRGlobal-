<?php
if (!defined('ABSPATH')) {
    exit;
}
get_header();

$lang = krr_theme_lang();
$settings = krr_theme_platform_settings();

$headline = trim((string) ($settings['hero_title_' . $lang] ?? '')) ?: ($lang === 'fr'
    ? (string) get_theme_mod('krr_hero_headline_fr', 'Admissions Claires, Comptabilité Scolaire Fiable et Administration Bilingue')
    : (string) get_theme_mod('krr_hero_headline_en', 'Clear Admissions, Honest Fee Records & Bilingual School Administration'));

$sub = trim((string) ($settings['hero_subtitle_' . $lang] ?? '')) ?: ($lang === 'fr'
    ? (string) get_theme_mod('krr_hero_sub_fr', 'Conçu pour les écoles maternelles, primaires, secondaires et techniques : dossiers en ligne, contrôle manuel MTN MoMo / Orange Money et reçus A4 vérifiables par QR.')
    : (string) get_theme_mod('krr_hero_sub_en', 'Built for nursery, primary, secondary, and technical schools: parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating any ledger balance, and families download QR-verified A4 receipts.'));

$aboutBody = trim((string) ($settings['about_body_' . $lang] ?? '')) ?: krr_theme_t(
    'During peak registration weeks in September and January, parents queue outside bursary offices just to verify whether a Mobile Money transfer arrived. KRR GLOBAL replaces stacked carbon-copy receipt books and fragile spreadsheets with dedicated school portals, separated by institution and verified step by step.',
    'Lors des semaines chargées d’inscription en septembre et janvier, les parents font la queue devant l’économat simplement pour savoir si un transfert Mobile Money a bien été reçu. KRR GLOBAL remplace les carnets à souche et les tableurs isolés par des portails d’établissement clairs et vérifiables.'
);

$portalUrl = (string) get_theme_mod('krr_portal_page_url', home_url('/krr-portal/'));
$admissionsUrl = (string) get_theme_mod('krr_admissions_page_url', home_url('/krr-admissions/'));
$momoNote = (string) get_theme_mod('krr_momo_guide_note', 'Tuition and subscription payments are submitted via official MTN Mobile Money or Orange Money accounts and confirmed manually by an authorized officer before an official receipt is issued.');
$customFrontId = (get_option('show_on_front') === 'page') ? (int) get_option('page_on_front', 0) : 0;
?>

<main id="krr-main-content" class="krr-main">
<?php if ($customFrontId > 0 && have_posts()) : ?>
  <div class="krr-container krr-article">
    <?php while (have_posts()) : the_post(); ?>
      <?php the_content(); ?>
    <?php endwhile; ?>
  </div>
  <?php if (krr_theme_is_ad_allowed_context()) : ?>
    <div class="krr-container"><?php krr_theme_render_public_ad_box('home-bottom'); ?></div>
  <?php endif; ?>
<?php else : ?>
  <section class="krr-hero">
    <div class="krr-container krr-hero-grid">
      <div>
        <span class="krr-kicker"><?= esc_html(krr_theme_t('Multi-School SaaS & Institution Portal', 'Plateforme Multi-Écoles & Portail Éducatif')); ?></span>
        <h1><?= esc_html($headline); ?></h1>
        <p class="krr-hero-sub"><?= esc_html($sub); ?></p>
        <div class="krr-hero-ctas">
          <a class="krr-btn-primary" href="<?= esc_url(home_url('/krr-register-school/')); ?>"><?= esc_html(krr_theme_t('Register a School', 'Inscrire une École')); ?></a>
          <a class="krr-btn-secondary" href="<?= esc_url($admissionsUrl); ?>"><?= esc_html(krr_theme_t('Online Admissions', 'Admissions en Ligne')); ?></a>
          <a class="krr-btn-outline" href="<?= esc_url($portalUrl); ?>"><?= esc_html(krr_theme_t('Sign In to Portal', 'Connexion Portail')); ?></a>
        </div>
      </div>
      <div class="krr-hero-card">
        <h2><?= esc_html(krr_theme_t('Instant Document Verification', 'Vérification Instantanée')); ?></h2>
        <p><?= esc_html(krr_theme_t('Confirm whether an official KRR GLOBAL tuition receipt or report card matches the school ledger.', 'Vérifiez si un reçu officiel ou un bulletin correspond au registre authentifié de l’école.')); ?></p>
        <?php
        if (shortcode_exists('krr_receipt_verify')) {
            echo do_shortcode('[krr_receipt_verify]');
        } else {
            echo '<p><small>' . esc_html(krr_theme_t('Activate the KRR GLOBAL Core Plugin to enable live receipt verification.', 'Activez le plugin principal KRR GLOBAL pour activer la vérification.')) . '</small></p>';
        }
        ?>
      </div>
    </div>
  </section>

  <section class="krr-section">
    <div class="krr-container">
      <h2><?= esc_html(krr_theme_t('Why Schools Choose Structured Accountability Over Paper Ledgers', 'Pourquoi les Écoles Choisissent un Suivi Structuré Plustôt que les Carnets Papier')); ?></h2>
      <p class="krr-lead"><?= esc_html($aboutBody); ?></p>
      <div class="krr-cards-grid">
        <article class="krr-card">
          <h3><?= esc_html(krr_theme_t('Anglophone, Francophone & Technical Tracks', 'Systèmes Anglophone, Francophone & Technique')); ?></h3>
          <p><?= esc_html(krr_theme_t('Run Form 1 to Upper Sixth, 6ème to Terminale, and practical Technical Trades under one school roof without forcing mismatched grade coefficients or exam boards.', 'Gérez le cycle anglophone (GCE), francophone (BEPC / BAC) et les ateliers professionnels dans un seul établissement sans mélanger les barèmes.')); ?></p>
        </article>
        <article class="krr-card">
          <h3><?= esc_html(krr_theme_t('Human-Verified MTN MoMo & Orange Money', 'Contrôle Humain MTN MoMo & Orange Money')); ?></h3>
          <p><?= esc_html($momoNote); ?></p>
        </article>
        <article class="krr-card">
          <h3><?= esc_html(krr_theme_t('Dedicated Role-Isolated Portals', 'Portails Séparés par Responsabilité')); ?></h3>
          <p><?= esc_html(krr_theme_t('Each accredited school operates in strict tenant isolation with distinct portals for Principals, Bursars, Teachers, Parents, and Students.', 'Chaque école accréditée dispose de ses données isolées avec des espaces dédiés aux Proviseurs, Économes, Enseignants, Parents et Élèves.')); ?></p>
        </article>
      </div>
    </div>
  </section>

  <?php if (shortcode_exists('krr_academics_guide')) : ?>
  <section class="krr-section krr-section-alt">
    <div class="krr-container">
      <h2><?= esc_html(krr_theme_t('Supported Curricula & Vocational Streams', 'Programmes Académiques & Filières Techniques')); ?></h2>
      <?= do_shortcode('[krr_academics_guide]'); ?>
    </div>
  </section>
  <?php else :
    $programmes = new WP_Query(['post_type' => ['krr_programme', 'krr_trade'], 'posts_per_page' => 6, 'post_status' => 'publish']);
    if ($programmes->have_posts()) :
  ?>
  <section class="krr-section krr-section-alt">
    <div class="krr-container">
      <h2><?= esc_html(krr_theme_t('Academic Programmes & Technical Trades', 'Programmes Académiques & Filières Techniques')); ?></h2>
      <div class="krr-cards-grid">
        <?php while ($programmes->have_posts()) : $programmes->the_post(); ?>
          <article class="krr-card">
            <h3><a href="<?php the_permalink(); ?>"><?php echo esc_html($lang === 'fr' && get_post_meta(get_the_ID(), '_krr_title_fr', true) ? (string) get_post_meta(get_the_ID(), '_krr_title_fr', true) : get_the_title()); ?></a></h3>
            <div><?php the_excerpt(); ?></div>
          </article>
        <?php endwhile; wp_reset_postdata(); ?>
      </div>
    </div>
  </section>
  <?php endif; endif; ?>

  <?php if (shortcode_exists('krr_pricing_plans')) : ?>
  <section class="krr-section">
    <div class="krr-container">
      <h2><?= esc_html(krr_theme_t('Transparent Institutional Subscription Plans', 'Tarifs Annuels Transparents pour Établissements')); ?></h2>
      <?= do_shortcode('[krr_pricing_plans]'); ?>
    </div>
  </section>
  <?php endif; ?>

  <?php if (shortcode_exists('krr_school_directory')) : ?>
  <section class="krr-section krr-section-alt">
    <div class="krr-container">
      <?= do_shortcode('[krr_school_directory]'); ?>
    </div>
  </section>
  <?php endif; ?>

  <?php
  $newsAndEvents = new WP_Query(['post_type' => ['krr_news', 'krr_event'], 'posts_per_page' => 4, 'post_status' => 'publish']);
  if ($newsAndEvents->have_posts()) :
  ?>
  <section class="krr-section">
    <div class="krr-container">
      <h2><?= esc_html(krr_theme_t('School News & Academic Calendar', 'Actualités & Calendrier Scolaire')); ?></h2>
      <div class="krr-cards-grid">
        <?php while ($newsAndEvents->have_posts()) : $newsAndEvents->the_post(); ?>
          <article class="krr-card">
            <h3><a href="<?php the_permalink(); ?>"><?php echo esc_html($lang === 'fr' && get_post_meta(get_the_ID(), '_krr_title_fr', true) ? (string) get_post_meta(get_the_ID(), '_krr_title_fr', true) : get_the_title()); ?></a></h3>
            <?php $evDate = (string) get_post_meta(get_the_ID(), '_krr_event_date', true); ?>
            <?php if ($evDate !== '') : ?><p><small><strong><?= esc_html($evDate); ?></strong></small></p><?php endif; ?>
            <div><?php the_excerpt(); ?></div>
          </article>
        <?php endwhile; wp_reset_postdata(); ?>
      </div>
    </div>
  </section>
  <?php endif; ?>

  <?php if (shortcode_exists('krr_faq_list')) : ?>
  <section class="krr-section krr-section-alt">
    <div class="krr-container">
      <?= do_shortcode('[krr_faq_list]'); ?>
    </div>
  </section>
  <?php endif; ?>

  <?php if (krr_theme_is_ad_allowed_context()) : ?>
  <section class="krr-section">
    <div class="krr-container">
      <?php krr_theme_render_public_ad_box('home-footer'); ?>
    </div>
  </section>
  <?php endif; ?>
<?php endif; ?>
</main>

<?php get_footer(); ?>
