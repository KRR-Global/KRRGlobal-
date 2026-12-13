<?php
if (!defined('ABSPATH')) {
    exit;
}
get_header();
?>
<main id="krr-main-content" class="krr-main krr-container">
  <nav class="krr-breadcrumbs" aria-label="<?= esc_attr(krr_theme_t('Breadcrumb', 'Fil d’Ariane')); ?>">
    <a href="<?= esc_url(home_url('/')); ?>"><?= esc_html(krr_theme_t('Home', 'Accueil')); ?></a>
    <span aria-hidden="true">/</span>
    <span><?php the_archive_title(); ?></span>
  </nav>
  <header class="krr-archive-header">
    <h1><?php the_archive_title(); ?></h1>
    <?php the_archive_description('<div class="krr-archive-desc">', '</div>'); ?>
  </header>
  <?php if (have_posts()) : ?>
    <div class="krr-cards-grid">
      <?php while (have_posts()) : the_post(); ?>
        <article <?php post_class('krr-card'); ?>>
          <h2><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></h2>
          <div><?php the_excerpt(); ?></div>
        </article>
      <?php endwhile; ?>
    </div>
    <?php the_posts_pagination(); ?>
    <?php krr_theme_render_public_ad_box('archive-bottom'); ?>
  <?php else : ?>
    <p><?= esc_html(krr_theme_t('No entries found in this section.', 'Aucun élément dans cette rubrique.')); ?></p>
  <?php endif; ?>
</main>
<?php get_footer(); ?>
