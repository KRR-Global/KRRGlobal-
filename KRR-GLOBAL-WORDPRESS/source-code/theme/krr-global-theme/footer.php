<?php
if (!defined('ABSPATH')) {
    exit;
}
$settings = krr_theme_platform_settings();
$email = trim((string) get_theme_mod('krr_contact_email', (string) ($settings['support_email'] ?? '')));
$phone = trim((string) get_theme_mod('krr_contact_phone', (string) ($settings['support_phone'] ?? '')));
$address = trim((string) get_theme_mod('krr_contact_address', (string) ($settings['support_address'] ?? '')));
$vbStyles = get_option('krr_vb_global_styles', []);
$footerTagline = (is_array($vbStyles) && !empty($vbStyles['footer_tagline']))
    ? (string) $vbStyles['footer_tagline']
    : ((string) get_bloginfo('description') ?: krr_theme_t('Bilingual multi-school administration, transparent Mobile Money fee records, and QR-verified academic reporting.', 'Administration scolaire bilingue multi-écoles, suivi Mobile Money transparent et bulletins vérifiables par QR.'));
?>
<footer class="krr-site-footer" role="contentinfo">
  <div class="krr-container krr-footer-grid">
    <div>
      <h3><?php bloginfo('name'); ?></h3>
      <?php if ($footerTagline !== '') : ?><p><?= esc_html($footerTagline); ?></p><?php endif; ?>
      <?php if ($address !== '' || $phone !== '' || $email !== '') : ?>
        <ul class="krr-contact-list">
          <?php if ($address !== '') : ?><li><?= esc_html($address); ?></li><?php endif; ?>
          <?php if ($phone !== '') : ?><li><?= esc_html($phone); ?></li><?php endif; ?>
          <?php if ($email !== '') : ?><li><a href="mailto:<?= esc_attr($email); ?>"><?= esc_html($email); ?></a></li><?php endif; ?>
        </ul>
      <?php else : ?>
        <p><small><?= esc_html(krr_theme_t('Official contact details can be set in Platform Settings or Appearance -> Customize.', 'Les coordonnées officielles sont configurables dans Paramètres ou Apparence -> Personnaliser.')); ?></small></p>
      <?php endif; ?>
    </div>

    <div>
      <h4><?= esc_html(krr_theme_t('Platform & Portals', 'Plateforme & Portails')); ?></h4>
      <?php
      if (has_nav_menu('footer')) {
          wp_nav_menu(['theme_location' => 'footer', 'container' => false]);
      } else {
          echo '<ul>';
          echo '<li><a href="' . esc_url(home_url('/krr-virtual-schools/')) . '">' . esc_html(krr_theme_t('Partner Schools Directory', 'Annuaire des Écoles')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/academics/')) . '">' . esc_html(krr_theme_t('Academic Pathways & Trades', 'Parcours & Filières')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/pricing/')) . '">' . esc_html(krr_theme_t('Institutional Pricing', 'Tarifs Établissements')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/krr-register-school/')) . '">' . esc_html(krr_theme_t('Register a School', 'Inscrire une École')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/krr-admissions/')) . '">' . esc_html(krr_theme_t('Online Admissions', 'Admissions en Ligne')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/krr-developer-api/')) . '">' . esc_html(krr_theme_t('Developer API & Docs', 'API Développeurs & Docs')) . '</a></li>';
          echo '</ul>';
      }
      ?>
    </div>

    <div>
      <h4><?= esc_html(krr_theme_t('Trust, Support & Legal', 'Confiance, Support & Légal')); ?></h4>
      <?php
      if (has_nav_menu('legal')) {
          wp_nav_menu(['theme_location' => 'legal', 'container' => false]);
      } else {
          echo '<ul>';
          echo '<li><a href="' . esc_url(home_url('/about/')) . '">' . esc_html(krr_theme_t('About KRR GLOBAL', 'À Propos de KRR GLOBAL')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/faq/')) . '">' . esc_html(krr_theme_t('Frequently Asked Questions', 'Foire Aux Questions')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/contact/')) . '">' . esc_html(krr_theme_t('Contact Support', 'Contacter le Support')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/krr-verify-document/')) . '">' . esc_html(krr_theme_t('Receipt & Report Card Verification', 'Vérification de Reçus & Bulletins')) . '</a></li>';
          echo '<li><a href="' . esc_url(get_privacy_policy_url() ?: home_url('/privacy-policy/')) . '">' . esc_html(krr_theme_t('Privacy Policy', 'Politique de Confidentialité')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/terms-and-conditions/')) . '">' . esc_html(krr_theme_t('Terms & Conditions', 'Conditions Générales')) . '</a></li>';
          echo '<li><a href="' . esc_url(home_url('/payment-policy/')) . '">' . esc_html(krr_theme_t('Payment & Refund Policy', 'Politique de Paiement')) . '</a></li>';
          echo '</ul>';
      }
      if (is_active_sidebar('krr-footer-info')) {
          dynamic_sidebar('krr-footer-info');
      }
      ?>
    </div>
  </div>

  <div class="krr-container krr-footer-bottom">
    <small>&copy; <?= esc_html(gmdate('Y')); ?> <?php bloginfo('name'); ?> — <?= esc_html(krr_theme_t('All rights reserved.', 'Tous droits réservés.')); ?></small>
  </div>
</footer>
<?php wp_footer(); ?>
</body>
</html>
