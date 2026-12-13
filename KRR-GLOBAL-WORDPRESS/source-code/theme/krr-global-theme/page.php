<?php
if (!defined('ABSPATH')) {
    exit;
}
get_header();
$lang = krr_theme_lang();
?>
<main id="krr-main-content" class="krr-main krr-container">
  <nav class="krr-breadcrumbs" aria-label="<?= esc_attr(krr_theme_t('Breadcrumb', 'Fil d’Ariane')); ?>">
    <a href="<?= esc_url(home_url('/')); ?>"><?= esc_html(krr_theme_t('Home', 'Accueil')); ?></a>
    <span aria-hidden="true">/</span>
    <span><?php echo esc_html($lang === 'fr' && get_post_meta(get_the_ID(), '_krr_title_fr', true) ? (string) get_post_meta(get_the_ID(), '_krr_title_fr', true) : get_the_title()); ?></span>
  </nav>
  <?php while (have_posts()) : the_post(); ?>
    <article id="post-<?php the_ID(); ?>" <?php post_class('krr-article'); ?>>
      <h1><?php echo esc_html($lang === 'fr' && get_post_meta(get_the_ID(), '_krr_title_fr', true) ? (string) get_post_meta(get_the_ID(), '_krr_title_fr', true) : get_the_title()); ?></h1>
      <div class="krr-entry-content">
        <?php
        $fr = (string) get_post_meta(get_the_ID(), '_krr_content_fr', true);
        if ($lang === 'fr' && $fr !== '') {
            echo wp_kses_post(do_shortcode($fr));
        } else {
            the_content();
        }
        ?>
      </div>
      <?php krr_theme_render_public_ad_box('page-bottom'); ?>
    </article>
  <?php endwhile; ?>
</main>
<?php get_footer(); ?>
