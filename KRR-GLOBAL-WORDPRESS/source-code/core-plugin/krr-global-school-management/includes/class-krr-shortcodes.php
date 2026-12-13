<?php
declare(strict_types=1);

namespace KrrGlobalWp;

if (!defined('ABSPATH')) {
    exit;
}

final class Shortcodes
{
    public static function init(): void
    {
        add_action('wp_enqueue_scripts', [self::class, 'enqueue_assets']);

        add_shortcode('krr_virtual_school', [self::class, 'render_virtual_school']);
        add_shortcode('krr_school_directory', [self::class, 'render_school_directory']);
        add_shortcode('krr_school_register', [self::class, 'render_school_register']);
        add_shortcode('krr_admissions_apply', [self::class, 'render_admissions_apply']);
        add_shortcode('krr_portal_login', [self::class, 'render_portal_router']);
        add_shortcode('krr_super_admin_portal', [self::class, 'render_portal_router']);
        add_shortcode('krr_school_admin_portal', [self::class, 'render_portal_router']);
        add_shortcode('krr_bursar_portal', [self::class, 'render_portal_router']);
        add_shortcode('krr_teacher_portal', [self::class, 'render_portal_router']);
        add_shortcode('krr_student_portal', [self::class, 'render_portal_router']);
        add_shortcode('krr_parent_portal', [self::class, 'render_portal_router']);
        add_shortcode('krr_receipt_verify', [self::class, 'render_verify_receipt']);
        add_shortcode('krr_report_card_verify', [self::class, 'render_verify_report_card']);

        add_shortcode('krr_contact_form', [self::class, 'render_contact_form']);
        add_shortcode('krr_pricing_plans', [self::class, 'render_pricing_plans']);
        add_shortcode('krr_academics_guide', [self::class, 'render_academics_guide']);
        add_shortcode('krr_faq_list', [self::class, 'render_faq_list']);
        add_shortcode('krr_developer_portal', [self::class, 'render_developer_portal']);
    }

    public static function enqueue_assets(): void
    {
        wp_register_style('krr-portals-css', KRR_GLOBAL_PLUGIN_URL . 'assets/css/krr-portals.css', [], KRR_GLOBAL_VERSION);
        wp_register_script('krr-portals-js', KRR_GLOBAL_PLUGIN_URL . 'assets/js/krr-portals.js', [], KRR_GLOBAL_VERSION, true);
        wp_localize_script('krr-portals-js', 'KrrPortalConfig', [
            'restBase' => esc_url_raw(rest_url('krr-global/v1/')),
            'nonce' => wp_create_nonce('wp_rest'),
        ]);
    }

    public static function render_school_directory(): string
    {
        wp_enqueue_style('krr-portals-css');
        global $wpdb;

        $schools = BridgeClient::is_bridge_mode()
            ? ((BridgeClient::fetch_public_schools()['data']['schools'] ?? []))
            : ($wpdb->get_results("SELECT id, slug, name, school_type, country, city, slogan FROM {$wpdb->prefix}krr_schools WHERE is_active = 1 ORDER BY name ASC", ARRAY_A) ?: []);

        ob_start();
        echo '<div class="krr-portal-card"><h3>Partner Schools Directory</h3>';
        echo '<p class="krr-muted">Each accredited school below operates an isolated KRR GLOBAL portal with verified class schedules, tuition fee accounts, online admissions, and QR-protected document checks.</p>';
        if (empty($schools)) {
            echo '<p>No active partner schools registered yet.</p>';
        } else {
            echo '<div class="krr-grid">';
            foreach ($schools as $s) {
                $url = home_url('/school/' . rawurlencode((string) $s['slug']) . '/');
                echo '<article class="krr-school-tile"><h4>' . esc_html((string) $s['name']) . '</h4>';
                echo '<p class="krr-muted">' . esc_html(trim(($s['school_type'] ?? '') . ' — ' . ($s['city'] ?? '') . ' ' . ($s['country'] ?? ''))) . '</p>';
                if (!empty($s['slogan'])) {
                    echo '<p><em>' . esc_html((string) $s['slogan']) . '</em></p>';
                }
                echo '<a class="krr-btn" href="' . esc_url($url) . '">Open School Portal</a></article>';
            }
            echo '</div>';
        }
        echo '</div>';
        return (string) ob_get_clean();
    }

    public static function render_virtual_school($atts = []): string
    {
        wp_enqueue_style('krr-portals-css');
        wp_enqueue_script('krr-portals-js');
        $slug = (string) get_query_var('krr_school_slug', '');
        if ($slug === '' && isset($_GET['school'])) {
            $slug = sanitize_title((string) wp_unslash($_GET['school']));
        }
        if ($slug === '') {
            return self::render_school_directory();
        }

        $req = new \WP_REST_Request('GET', '/krr-global/v1/public/schools/' . $slug);
        $req->set_param('slug', $slug);
        $res = RestApi::get_public_school_detail($req);
        if ($res->status !== 200 || empty($res->data['school'])) {
            return '<div class="krr-portal-card"><p>School microsite not found or inactive.</p></div>';
        }

        $s = $res->data['school'];
        $classes = $res->data['classes'] ?? [];
        $announcements = $res->data['announcements'] ?? [];
        $events = $res->data['events'] ?? [];
        $trades = $res->data['trades'] ?? [];
        $streams = $res->data['streams'] ?? [];
        $fees = $res->data['fees'] ?? [];
        $accounts = $res->data['payment_accounts'] ?? [];

        ob_start();
        ?>
        <section class="krr-portal-shell krr-tabs-root">
          <div class="krr-portal-header">
            <span class="krr-eyebrow"><?= esc_html((string) ($s['school_type'] ?: 'Accredited Institution')) ?></span>
            <h2><?= esc_html((string) $s['name']) ?></h2>
            <?php if (!empty($s['slogan'])) : ?>
              <p><em><?= esc_html((string) $s['slogan']) ?></em></p>
            <?php endif; ?>
            <p class="krr-muted">
              <?= esc_html(trim(($s['city'] ?? '') . ', ' . ($s['country'] ?? ''))) ?>
              <?php if (!empty($s['phone'])) : ?> | <?= esc_html((string) $s['phone']) ?><?php endif; ?>
              <?php if (!empty($s['email'])) : ?> | <?= esc_html((string) $s['email']) ?><?php endif; ?>
            </p>
          </div>

          <div class="krr-tab-bar" role="tablist">
            <button type="button" class="krr-tab-btn is-active" data-tab="overview">Overview &amp; News</button>
            <button type="button" class="krr-tab-btn" data-tab="academics">Programmes &amp; Trades</button>
            <button type="button" class="krr-tab-btn" data-tab="fees">Tuition &amp; Mobile Money</button>
            <button type="button" class="krr-tab-btn" data-tab="admissions">Online Admissions</button>
            <button type="button" class="krr-tab-btn" data-tab="verify">Verify Receipt / Report Card</button>
          </div>

          <div class="krr-tab-panel is-active" data-panel="overview">
            <div class="krr-grid">
              <div class="krr-sub-card">
                <h4>Public Announcements</h4>
                <?php if (empty($announcements)) : ?>
                  <p class="krr-muted">No public announcements published yet.</p>
                <?php else : ?>
                  <?php foreach ($announcements as $ann) : ?>
                    <div class="krr-list-item">
                      <strong><?= esc_html((string) $ann['title']) ?></strong>
                      <p><?= esc_html((string) $ann['body']) ?></p>
                    </div>
                  <?php endforeach; ?>
                <?php endif; ?>
              </div>
              <div class="krr-sub-card">
                <h4>Academic Calendar &amp; School Events</h4>
                <?php if (empty($events)) : ?>
                  <p class="krr-muted">Upcoming term dates, exams, and PTA meetings will appear here once published.</p>
                <?php else : ?>
                  <?php foreach ($events as $ev) : ?>
                    <div class="krr-list-item">
                      <strong><?= esc_html((string) $ev['title_en']) ?></strong>
                      <div class="krr-muted"><?= esc_html((string) $ev['start_date'] . (!empty($ev['location']) ? ' — ' . $ev['location'] : '')) ?></div>
                      <?php if (!empty($ev['description'])) : ?><p><?= esc_html((string) $ev['description']) ?></p><?php endif; ?>
                    </div>
                  <?php endforeach; ?>
                <?php endif; ?>
              </div>
            </div>
          </div>

          <div class="krr-tab-panel" data-panel="academics">
            <div class="krr-grid">
              <div class="krr-sub-card">
                <h4>Configured Classes (<?= esc_html((string) count($classes)) ?>)</h4>
                <?php if (empty($classes)) : ?>
                  <p class="krr-muted">Classes are configured by the school registrar.</p>
                <?php else : ?>
                  <ul class="krr-clean-list">
                    <?php foreach ($classes as $cl) : ?>
                      <li><strong><?= esc_html((string) $cl['name']) ?></strong> — <span class="krr-muted"><?= esc_html((string) $cl['education_system'] . ' / ' . $cl['pathway_type']) ?></span></li>
                    <?php endforeach; ?>
                  </ul>
                <?php endif; ?>
              </div>
              <div class="krr-sub-card">
                <h4>General Streams &amp; Examination Boards</h4>
                <?php if (empty($streams)) : ?>
                  <p class="krr-muted">Anglophone GCE and Francophone BEPC / Baccalauréat pathways supported.</p>
                <?php else : ?>
                  <ul class="krr-clean-list">
                    <?php foreach ($streams as $st) : ?>
                      <li><strong><?= esc_html((string) $st['name_en']) ?></strong><?php if (!empty($st['exam_board'])) : ?> <span class="krr-muted">(<?= esc_html((string) $st['exam_board']) ?>)</span><?php endif; ?></li>
                    <?php endforeach; ?>
                  </ul>
                <?php endif; ?>
              </div>
              <div class="krr-sub-card">
                <h4>Technical &amp; Vocational Trades</h4>
                <?php if (empty($trades)) : ?>
                  <p class="krr-muted">No technical trades published for this school.</p>
                <?php else : ?>
                  <ul class="krr-clean-list">
                    <?php foreach ($trades as $tr) : ?>
                      <li><strong><?= esc_html((string) $tr['name_en']) ?></strong><br><span class="krr-muted"><?= esc_html((string) $tr['practical_focus']) ?></span></li>
                    <?php endforeach; ?>
                  </ul>
                <?php endif; ?>
              </div>
            </div>
          </div>

          <div class="krr-tab-panel" data-panel="fees">
            <div class="krr-grid">
              <div class="krr-sub-card">
                <h4>Published Fee Structures</h4>
                <?php if (empty($fees)) : ?>
                  <p class="krr-muted">Contact the school bursar for the current fee schedule.</p>
                <?php else : ?>
                  <?php foreach ($fees as $f) : ?>
                    <div class="krr-list-item">
                      <strong><?= esc_html((string) $f['title']) ?></strong> — <?= esc_html(number_format((float) $f['amount'], 0) . ' ' . $f['currency']) ?>
                      <?php if (!empty($f['due_date'])) : ?><div class="krr-muted">Due: <?= esc_html((string) $f['due_date']) ?></div><?php endif; ?>
                    </div>
                  <?php endforeach; ?>
                <?php endif; ?>
              </div>
              <div class="krr-sub-card">
                <h4>Official School Payment Channels</h4>
                <?php if (empty($accounts)) : ?>
                  <p class="krr-muted">Mobile Money payment numbers are shown once configured by the school bursar.</p>
                <?php else : ?>
                  <?php foreach ($accounts as $acc) : ?>
                    <div class="krr-list-item">
                      <strong><?= esc_html((string) $acc['method']) ?></strong>: <code><?= esc_html((string) $acc['phone_number']) ?></code> (<?= esc_html((string) $acc['account_name']) ?>)
                      <?php if (!empty($acc['instructions'])) : ?><p class="krr-muted"><?= esc_html((string) $acc['instructions']) ?></p><?php endif; ?>
                    </div>
                  <?php endforeach; ?>
                <?php endif; ?>
              </div>
            </div>
          </div>

          <div class="krr-tab-panel" data-panel="admissions">
            <?= self::render_admissions_apply(['school_id' => (int) $s['id']]) ?>
          </div>

          <div class="krr-tab-panel" data-panel="verify">
            <div class="krr-grid">
              <?= self::render_verify_receipt() ?>
              <?= self::render_verify_report_card() ?>
            </div>
          </div>
        </section>
        <?php
        return (string) ob_get_clean();
    }

    public static function render_school_register(): string
    {
        wp_enqueue_style('krr-portals-css');
        wp_enqueue_script('krr-portals-js');
        global $wpdb;
        $plans = $wpdb->get_results("SELECT code, name_en, price, currency, billing_period FROM {$wpdb->prefix}krr_saas_plans WHERE is_active = 1 ORDER BY price ASC", ARRAY_A) ?: [];
        $settings = Installer::get_platform_settings();

        ob_start();
        ?>
        <div class="krr-portal-card krr-tabs-root">
          <h3>School Onboarding &amp; Application Tracking</h3>
          <p class="krr-muted">Send your institutional subscription via MTN Mobile Money or Orange Money, submit your details below, and track approval progress in real time.</p>

          <div class="krr-sub-card">
            <strong>Official KRR GLOBAL Receiving Accounts:</strong>
            <div>MTN Mobile Money: <code><?= esc_html((string) $settings['mtn_momo_number']) ?></code> (<?= esc_html((string) $settings['mtn_momo_account_name']) ?>)</div>
            <div>Orange Money: <code><?= esc_html((string) $settings['orange_money_number']) ?></code> (<?= esc_html((string) $settings['orange_money_account_name']) ?>)</div>
          </div>

          <div class="krr-tab-bar" role="tablist">
            <button type="button" class="krr-tab-btn is-active" data-tab="register">Register a New School</button>
            <button type="button" class="krr-tab-btn" data-tab="track">Track Existing Application</button>
          </div>

          <div class="krr-tab-panel is-active" data-panel="register">
            <form class="krr-ajax-form" data-endpoint="public/school-applications">
              <label>School Official Name <input type="text" name="school_name" required /></label>
              <label>School Type
                <select name="school_type">
                  <option value="Bilingual Secondary">Bilingual Secondary</option>
                  <option value="Technical &amp; Vocational">Technical &amp; Vocational</option>
                  <option value="Anglophone Secondary">Anglophone Secondary</option>
                  <option value="Francophone Lycée">Francophone Lycée</option>
                  <option value="Nursery &amp; Primary">Nursery &amp; Primary</option>
                </select>
              </label>
              <label>Country <input type="text" name="country" value="Cameroon" required /></label>
              <label>City <input type="text" name="city" required /></label>
              <label>Principal / Administrator Full Name <input type="text" name="admin_name" required /></label>
              <label>Administrator Email <input type="email" name="admin_email" required /></label>
              <label>Administrator Phone <input type="text" name="admin_phone" required /></label>
              <label>Administrator Portal Password (min 6 chars) <input type="password" name="admin_password" minlength="6" required /></label>
              <label>Subscription Plan
                <select name="plan_code">
                  <?php foreach ($plans as $p) : ?>
                    <option value="<?= esc_attr((string) $p['code']) ?>"><?= esc_html((string) $p['name_en'] . ' — ' . number_format((float) $p['price'], 0) . ' ' . $p['currency'] . ' (' . $p['billing_period'] . ')') ?></option>
                  <?php endforeach; ?>
                </select>
              </label>
              <label>Payment Method
                <select name="payment_method">
                  <option value="MTN_MOMO">MTN Mobile Money</option>
                  <option value="ORANGE_MONEY">Orange Money</option>
                </select>
              </label>
              <label>Transaction Reference ID <input type="text" name="transaction_ref" placeholder="e.g. MP260401..." required /></label>
              <label>Amount Paid <input type="number" min="0" name="amount_submitted" required /></label>
              <button type="submit" class="krr-btn">Submit School Application</button>
              <div class="krr-form-status" aria-live="polite"></div>
            </form>
          </div>

          <div class="krr-tab-panel" data-panel="track">
            <form class="krr-ajax-form" data-endpoint="public/school-applications/track" data-no-reset="1">
              <label>Application Reference Number <input type="text" name="application_number" placeholder="e.g. APP-2026-XXXXXX" required /></label>
              <label>Administrator Email <input type="email" name="admin_email" required /></label>
              <button type="submit" class="krr-btn">Check Application Status</button>
              <div class="krr-form-status" aria-live="polite"></div>
            </form>
          </div>
        </div>
        <?php
        return (string) ob_get_clean();
    }

    public static function render_admissions_apply($atts = []): string
    {
        wp_enqueue_style('krr-portals-css');
        wp_enqueue_script('krr-portals-js');
        $a = shortcode_atts(['school_id' => '0'], $atts);
        global $wpdb;
        $schools = $wpdb->get_results("SELECT id, name FROM {$wpdb->prefix}krr_schools WHERE is_active = 1 ORDER BY name ASC", ARRAY_A) ?: [];
        $fixedSchoolId = absint($a['school_id']);

        ob_start();
        ?>
        <div class="krr-portal-card">
          <h3>Online Student Admission Application</h3>
          <form class="krr-ajax-form" data-endpoint="public/admissions">
            <?php if ($fixedSchoolId > 0) : ?>
              <input type="hidden" name="school_id" value="<?= esc_attr((string) $fixedSchoolId) ?>" />
            <?php else : ?>
              <label>Select School
                <select name="school_id" required>
                  <option value="">Choose school...</option>
                  <?php foreach ($schools as $sc) : ?>
                    <option value="<?= esc_attr((string) $sc['id']) ?>"><?= esc_html((string) $sc['name']) ?></option>
                  <?php endforeach; ?>
                </select>
              </label>
            <?php endif; ?>
            <label>Student Full Name <input type="text" name="student_name" required /></label>
            <label>Date of Birth <input type="date" name="dob" /></label>
            <label>Previous School <input type="text" name="previous_school" /></label>
            <label>Education System
              <select name="education_system">
                <option value="ANGLOPHONE">Anglophone</option>
                <option value="FRANCOPHONE">Francophone</option>
              </select>
            </label>
            <label>Pathway
              <select name="pathway_type">
                <option value="GENERAL">General Education</option>
                <option value="TECHNICAL">Technical &amp; Vocational</option>
              </select>
            </label>
            <label>Preferred Trade / Stream <input type="text" name="trade_or_stream" placeholder="e.g. Science, Building Construction, Bespoke Tailoring" /></label>
            <label>Parent / Guardian Full Name <input type="text" name="parent_name" required /></label>
            <label>Parent Email <input type="email" name="parent_email" required /></label>
            <label>Parent Phone <input type="text" name="parent_phone" required /></label>
            <button type="submit" class="krr-btn">Submit Admission Application</button>
            <div class="krr-form-status" aria-live="polite"></div>
          </form>
        </div>
        <?php
        return (string) ob_get_clean();
    }

    public static function render_portal_router($atts = [], $content = '', $tag = ''): string
    {
        wp_enqueue_style('krr-portals-css');
        wp_enqueue_script('krr-portals-js');

        if (BridgeClient::is_bridge_mode()) {
            $base = BridgeClient::get_base_url();
            if ($base === '') {
                return '<div class="krr-portal-card"><p>KRR GLOBAL Bridge URL is not configured yet in Settings.</p></div>';
            }
            return '<div class="krr-embed-frame"><iframe src="' . esc_url($base . '/?lang=' . rawurlencode((string) get_option('krr_global_default_lang', 'en'))) . '" title="KRR GLOBAL Portal" loading="lazy"></iframe></div>';
        }

        global $wpdb;
        if (!is_user_logged_in()) {
            $schools = $wpdb->get_results("SELECT id, name, city FROM {$wpdb->prefix}krr_schools WHERE is_active = 1 ORDER BY name ASC", ARRAY_A) ?: [];
            ob_start();
            ?>
            <div class="krr-portal-card krr-tabs-root">
              <h3>KRR GLOBAL School Workspace Access</h3>
              <div class="krr-tab-bar" role="tablist">
                <button type="button" class="krr-tab-btn is-active" data-tab="login">Sign In to Portal</button>
                <button type="button" class="krr-tab-btn" data-tab="parent-register">Create Parent Account</button>
              </div>
              <div class="krr-tab-panel is-active" data-panel="login">
                <?= wp_login_form(['echo' => false]) ?>
              </div>
              <div class="krr-tab-panel" data-panel="parent-register">
                <p class="krr-muted">Parents and guardians can create an account linked to their child's school to submit Mobile Money proofs, track installments, and download verified receipts or report cards.</p>
                <form class="krr-ajax-form" data-endpoint="public/register-parent">
                  <label>Select School
                    <select name="school_id" required>
                      <option value="">Choose school...</option>
                      <?php foreach ($schools as $sc) : ?>
                        <option value="<?= esc_attr((string) $sc['id']) ?>"><?= esc_html((string) $sc['name'] . (!empty($sc['city']) ? ' — ' . $sc['city'] : '')) ?></option>
                      <?php endforeach; ?>
                    </select>
                  </label>
                  <label>Parent / Guardian Full Name <input type="text" name="full_name" required /></label>
                  <label>Email Address <input type="email" name="email" required /></label>
                  <label>Phone Number <input type="text" name="phone" required /></label>
                  <label>WhatsApp Number <input type="text" name="whatsapp_number" /></label>
                  <label>Password (min 6 characters) <input type="password" name="password" minlength="6" required /></label>
                  <button type="submit" class="krr-btn">Register Parent Account</button>
                  <div class="krr-form-status" aria-live="polite"></div>
                </form>
              </div>
            </div>
            <?php
            return (string) ob_get_clean();
        }

        $uid = get_current_user_id();
        $scope = Security::resolve_school_scope($uid);
        if (!$scope) {
            return '<div class="krr-portal-card"><p>Your account is authenticated, but no school tenant assignment is active yet.</p></div>';
        }

        $sid = $scope['school_id'];
        $role = $scope['school_role'];

        if (isset($_GET['krr_print_receipt'])) {
            $rid = absint($_GET['krr_print_receipt']);
            return FinanceService::render_printable_receipt_html($rid, $sid);
        }

        ob_start();
        echo '<div class="krr-portal-shell">';
        echo '<div class="krr-portal-header"><strong>Authenticated Portal</strong> — Role: <code>' . esc_html($role) . '</code> | School ID: <strong>' . esc_html((string) $sid) . '</strong></div>';

        if (in_array($role, ['platform_super_admin', 'school_owner', 'principal', 'bursar', 'accountant'], true)) {
            $pendingCount = (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}krr_payment_submissions WHERE school_id = %d AND status = 'PENDING_ADMINISTRATOR_VERIFICATION'", $sid));
            $studentsCount = (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}krr_students WHERE school_id = %d AND status = 'ACTIVE'", $sid));
            echo '<p>Active Students: <strong>' . esc_html((string) $studentsCount) . '</strong> | Pending Mobile Money Verifications: <strong>' . esc_html((string) $pendingCount) . '</strong></p>';
            echo '<p><a class="krr-btn" href="' . esc_url(admin_url('admin.php?page=krr-global-school-ops&school_id=' . $sid)) . '">Open School &amp; Bursar Control Panel</a></p>';
        }

        if (in_array($role, ['platform_super_admin', 'school_owner', 'principal', 'teacher'], true)) {
            $subjects = $wpdb->get_results($wpdb->prepare("SELECT id, name_en FROM {$wpdb->prefix}krr_subjects WHERE school_id = %d ORDER BY name_en ASC", $sid), ARRAY_A) ?: [];
            $students = $wpdb->get_results($wpdb->prepare("SELECT id, student_reg_no, full_name, class_id FROM {$wpdb->prefix}krr_students WHERE school_id = %d AND status = 'ACTIVE' ORDER BY full_name ASC LIMIT 100", $sid), ARRAY_A) ?: [];
            ?>
            <div class="krr-sub-card">
              <h4>Teacher Multi-Component Marks Entry</h4>
              <form class="krr-ajax-form" data-endpoint="teacher/marks">
                <input type="hidden" name="school_id" value="<?= esc_attr((string) $sid) ?>" />
                <label>Term <input type="text" name="term" value="Term 1" required /></label>
                <label>Student
                  <select name="student_id" required>
                    <?php foreach ($students as $st) : ?>
                      <option value="<?= esc_attr((string) $st['id']) ?>"><?= esc_html($st['full_name'] . ' (' . $st['student_reg_no'] . ')') ?></option>
                    <?php endforeach; ?>
                  </select>
                </label>
                <label>Subject
                  <select name="subject_id" required>
                    <?php foreach ($subjects as $sb) : ?>
                      <option value="<?= esc_attr((string) $sb['id']) ?>"><?= esc_html((string) $sb['name_en']) ?></option>
                    <?php endforeach; ?>
                  </select>
                </label>
                <label>Continuous Assessment (CA) <input type="number" step="0.5" min="0" max="20" name="ca_score" value="0" /></label>
                <label>Class Test Score <input type="number" step="0.5" min="0" max="20" name="class_test_score" value="0" /></label>
                <label>Assignment Score <input type="number" step="0.5" min="0" max="20" name="assignment_score" value="0" /></label>
                <label>Practical / Workshop Score <input type="number" step="0.5" min="0" max="20" name="practical_score" value="0" /></label>
                <label>Final Exam Score <input type="number" step="0.5" min="0" max="20" name="exam_score" value="0" /></label>
                <label>Teacher Remark <input type="text" name="remark" placeholder="e.g. Good progress in practical work" /></label>
                <label style="flex-direction:row;align-items:center;gap:8px;"><input type="checkbox" name="submit_final" value="1" /> Submit Final Marks for Principal Approval</label>
                <button type="submit" class="krr-btn">Save Assessment Marks</button>
                <div class="krr-form-status" aria-live="polite"></div>
              </form>
            </div>
            <div class="krr-sub-card">
              <h4>Record Student Attendance</h4>
              <form class="krr-ajax-form" data-endpoint="teacher/attendance">
                <input type="hidden" name="school_id" value="<?= esc_attr((string) $sid) ?>" />
                <label>Student
                  <select name="student_id" required>
                    <?php foreach ($students as $st) : ?>
                      <option value="<?= esc_attr((string) $st['id']) ?>"><?= esc_html($st['full_name'] . ' (' . $st['student_reg_no'] . ')') ?></option>
                    <?php endforeach; ?>
                  </select>
                </label>
                <label>Date <input type="date" name="attendance_date" value="<?= esc_attr(gmdate('Y-m-d')) ?>" required /></label>
                <label>Status
                  <select name="status">
                    <option value="PRESENT">Present</option>
                    <option value="ABSENT">Absent</option>
                    <option value="LATE">Late</option>
                    <option value="EXCUSED">Excused</option>
                  </select>
                </label>
                <label>Note <input type="text" name="note" placeholder="Optional note" /></label>
                <button type="submit" class="krr-btn">Save Attendance</button>
                <div class="krr-form-status" aria-live="polite"></div>
              </form>
            </div>
            <?php
        }

        if (in_array($role, ['platform_super_admin', 'school_owner', 'principal'], true)) {
            $studentsAdmin = $wpdb->get_results($wpdb->prepare("SELECT id, student_reg_no, full_name FROM {$wpdb->prefix}krr_students WHERE school_id = %d AND status = 'ACTIVE' ORDER BY full_name ASC LIMIT 100", $sid), ARRAY_A) ?: [];
            $submittedMarks = $wpdb->get_results(
                $wpdb->prepare(
                    "SELECT a.id, a.term, a.total_score, a.status, st.full_name AS student_name, sub.name_en AS subject_name
                     FROM {$wpdb->prefix}krr_assessments a
                     JOIN {$wpdb->prefix}krr_students st ON st.id = a.student_id
                     JOIN {$wpdb->prefix}krr_subjects sub ON sub.id = a.subject_id
                     WHERE a.school_id = %d AND a.status = 'SUBMITTED' ORDER BY a.id DESC LIMIT 30",
                    $sid
                ),
                ARRAY_A
            ) ?: [];
            ?>
            <?php if (!empty($submittedMarks)) : ?>
              <div class="krr-sub-card">
                <h4>Marks Pending Principal Review (<?= esc_html((string) count($submittedMarks)) ?>)</h4>
                <form class="krr-ajax-form" data-endpoint="school/marks-review">
                  <input type="hidden" name="school_id" value="<?= esc_attr((string) $sid) ?>" />
                  <label>Assessment Entry
                    <select name="assessment_id" required>
                      <?php foreach ($submittedMarks as $mk) : ?>
                        <option value="<?= esc_attr((string) $mk['id']) ?>"><?= esc_html($mk['student_name'] . ' — ' . $mk['subject_name'] . ' (' . $mk['term'] . '): ' . $mk['total_score']) ?></option>
                      <?php endforeach; ?>
                    </select>
                  </label>
                  <label>Decision
                    <select name="action">
                      <option value="APPROVE">Approve Marks</option>
                      <option value="RETURN">Return to Teacher for Revision</option>
                      <option value="PUBLISH">Approve &amp; Mark Published</option>
                    </select>
                  </label>
                  <label>Review Note <input type="text" name="note" placeholder="Optional feedback" /></label>
                  <button type="submit" class="krr-btn">Submit Marks Decision</button>
                  <div class="krr-form-status" aria-live="polite"></div>
                </form>
              </div>
            <?php endif; ?>
            <div class="krr-sub-card">
              <h4>Publish Verified Term Report Card</h4>
              <form class="krr-ajax-form" data-endpoint="school/publish-report-card">
                <input type="hidden" name="school_id" value="<?= esc_attr((string) $sid) ?>" />
                <label>Student
                  <select name="student_id" required>
                    <?php foreach ($studentsAdmin as $st) : ?>
                      <option value="<?= esc_attr((string) $st['id']) ?>"><?= esc_html($st['full_name'] . ' (' . $st['student_reg_no'] . ')') ?></option>
                    <?php endforeach; ?>
                  </select>
                </label>
                <label>Term <input type="text" name="term" value="Term 1" required /></label>
                <button type="submit" class="krr-btn">Publish Report Card</button>
                <div class="krr-form-status" aria-live="polite"></div>
              </form>
            </div>
            <?php
        }

        if (in_array($role, ['parent', 'student'], true)) {
            $parentRow = $wpdb->get_row($wpdb->prepare("SELECT id FROM {$wpdb->prefix}krr_parents WHERE school_id = %d AND wp_user_id = %d LIMIT 1", $sid, $uid), ARRAY_A);
            $children = $parentRow
                ? ($wpdb->get_results($wpdb->prepare("SELECT id, student_reg_no, full_name FROM {$wpdb->prefix}krr_students WHERE school_id = %d AND parent_id = %d", $sid, (int) $parentRow['id']), ARRAY_A) ?: [])
                : ($wpdb->get_results($wpdb->prepare("SELECT id, student_reg_no, full_name FROM {$wpdb->prefix}krr_students WHERE school_id = %d AND wp_user_id = %d", $sid, $uid), ARRAY_A) ?: []);
            $accounts = $wpdb->get_results($wpdb->prepare("SELECT method, account_name, phone_number FROM {$wpdb->prefix}krr_school_payment_accounts WHERE school_id = %d AND is_active = 1", $sid), ARRAY_A) ?: [];

            echo '<h4>Linked Student Records, Balances, Installments &amp; Receipts</h4>';
            foreach ($children as $ch) {
                $invoices = $wpdb->get_results($wpdb->prepare("SELECT id, invoice_number, title, total_amount, confirmed_paid, currency, status FROM {$wpdb->prefix}krr_student_invoices WHERE school_id = %d AND student_id = %d", $sid, (int) $ch['id']), ARRAY_A) ?: [];
                $installments = $wpdb->get_results($wpdb->prepare("SELECT installment_number, due_date, amount_due, amount_paid, status FROM {$wpdb->prefix}krr_installment_schedules WHERE school_id = %d AND student_id = %d ORDER BY installment_number ASC", $sid, (int) $ch['id']), ARRAY_A) ?: [];
                $receipts = $wpdb->get_results($wpdb->prepare("SELECT id, receipt_number, verification_code, amount, currency FROM {$wpdb->prefix}krr_official_receipts WHERE school_id = %d AND student_id = %d AND status = 'ISSUED'", $sid, (int) $ch['id']), ARRAY_A) ?: [];
                $reports = $wpdb->get_results($wpdb->prepare("SELECT term, weighted_average, verification_code FROM {$wpdb->prefix}krr_report_cards WHERE school_id = %d AND student_id = %d AND status = 'VALID' ORDER BY id DESC", $sid, (int) $ch['id']), ARRAY_A) ?: [];
                echo '<div class="krr-sub-card"><strong>' . esc_html($ch['full_name'] . ' (' . $ch['student_reg_no'] . ')') . '</strong>';
                foreach ($invoices as $inv) {
                    $bal = max(0.0, (float) $inv['total_amount'] - (float) $inv['confirmed_paid']);
                    echo '<div>' . esc_html($inv['title'] . ': Balance ' . number_format($bal, 0) . ' ' . $inv['currency'] . ' (' . $inv['status'] . ')') . '</div>';
                }
                if (!empty($installments)) {
                    echo '<div class="krr-muted" style="margin-top:6px;"><strong>Installment Tranches:</strong></div>';
                    foreach ($installments as $tr) {
                        echo '<div class="krr-muted">Tranche #' . esc_html((string) $tr['installment_number']) . ' — Due ' . esc_html((string) $tr['due_date']) . ': ' . esc_html(number_format((float) $tr['amount_due'], 0) . ' (' . $tr['status'] . ')') . '</div>';
                    }
                }
                foreach ($receipts as $rcp) {
                    $pUrl = add_query_arg('krr_print_receipt', (int) $rcp['id']);
                    echo '<div>Receipt <code>' . esc_html($rcp['receipt_number']) . '</code> (' . esc_html($rcp['verification_code']) . ') — <a href="' . esc_url($pUrl) . '">Open Printable Receipt</a></div>';
                }
                foreach ($reports as $rep) {
                    echo '<div>Report Card (' . esc_html($rep['term']) . '): Avg <strong>' . esc_html((string) $rep['weighted_average']) . '</strong> | Verify Code <code>' . esc_html($rep['verification_code']) . '</code></div>';
                }
                if (!empty($invoices) && !empty($accounts)) {
                    ?>
                    <form class="krr-ajax-form" data-endpoint="bursar/submit-proof" enctype="multipart/form-data" style="margin-top:10px;">
                      <input type="hidden" name="school_id" value="<?= esc_attr((string) $sid) ?>" />
                      <input type="hidden" name="student_id" value="<?= esc_attr((string) $ch['id']) ?>" />
                      <label>Invoice
                        <select name="invoice_id" required>
                          <?php foreach ($invoices as $inv) : ?>
                            <option value="<?= esc_attr((string) $inv['id']) ?>"><?= esc_html($inv['invoice_number'] . ' — ' . $inv['title']) ?></option>
                          <?php endforeach; ?>
                        </select>
                      </label>
                      <label>Payment Channel
                        <select name="payment_method" required>
                          <?php foreach ($accounts as $acc) : ?>
                            <option value="<?= esc_attr((string) $acc['method']) ?>"><?= esc_html($acc['method'] . ' (' . $acc['phone_number'] . ')') ?></option>
                          <?php endforeach; ?>
                        </select>
                      </label>
                      <label>Amount Paid <input type="number" min="1" step="100" name="amount_submitted" required /></label>
                      <label>Sender Mobile Number <input type="text" name="sender_number" required /></label>
                      <label>Transaction Ref <input type="text" name="transaction_ref" required /></label>
                      <label>Upload Proof Screenshot (PNG/JPG/PDF) <input type="file" name="proof" accept="image/*,.pdf" /></label>
                      <button type="submit" class="krr-btn">Submit Mobile Money Proof</button>
                      <div class="krr-form-status" aria-live="polite"></div>
                    </form>
                    <?php
                }
                echo '</div>';
            }
        }

        // Leave request submission & tracking for all logged-in school users
        $leaves = $wpdb->get_results($wpdb->prepare("SELECT leave_type, start_date, end_date, status, review_note FROM {$wpdb->prefix}krr_leave_requests WHERE school_id = %d AND requester_wp_user_id = %d ORDER BY id DESC LIMIT 10", $sid, $uid), ARRAY_A) ?: [];
        ?>
        <div class="krr-sub-card">
          <h4>Leave / Absence Request</h4>
          <form class="krr-ajax-form" data-endpoint="portal/leave-requests">
            <input type="hidden" name="school_id" value="<?= esc_attr((string) $sid) ?>" />
            <label>Leave Type
              <select name="leave_type">
                <option value="MEDICAL">Medical Leave</option>
                <option value="FAMILY">Family Emergency</option>
                <option value="OFFICIAL">Official Duty</option>
                <option value="ANNUAL">Scheduled Leave</option>
              </select>
            </label>
            <label>Start Date <input type="date" name="start_date" value="<?= esc_attr(gmdate('Y-m-d')) ?>" required /></label>
            <label>End Date <input type="date" name="end_date" value="<?= esc_attr(gmdate('Y-m-d')) ?>" required /></label>
            <label>Reason <input type="text" name="reason" required /></label>
            <button type="submit" class="krr-btn">Submit Leave Request</button>
            <div class="krr-form-status" aria-live="polite"></div>
          </form>
          <?php if (!empty($leaves)) : ?>
            <div style="margin-top:10px;">
              <strong>Your Recent Requests:</strong>
              <?php foreach ($leaves as $lv) : ?>
                <div class="krr-muted"><?= esc_html($lv['leave_type'] . ' (' . $lv['start_date'] . ' to ' . $lv['end_date'] . ') — ' . $lv['status'] . (!empty($lv['review_note']) ? ': ' . $lv['review_note'] : '')) ?></div>
              <?php endforeach; ?>
            </div>
          <?php endif; ?>
        </div>
        <?php

        echo '</div>';
        return (string) ob_get_clean();
    }

    public static function render_contact_form(): string
    {
        wp_enqueue_style('krr-portals-css');
        wp_enqueue_script('krr-portals-js');
        $settings = Installer::get_platform_settings();

        ob_start();
        ?>
        <div class="krr-portal-card">
          <h3>Contact KRR GLOBAL Support &amp; School Onboarding</h3>
          <p class="krr-muted">Questions about moving existing school ledgers, verifying a school payment, or integrating the Developer API? Message our operations desk directly.</p>
          <p class="krr-muted"><strong>Email:</strong> <?= esc_html((string) $settings['support_email']) ?> | <strong>Phone:</strong> <?= esc_html((string) $settings['support_phone']) ?> | <strong>Office:</strong> <?= esc_html((string) $settings['company_address']) ?></p>
          <form class="krr-ajax-form" data-endpoint="public/contact">
            <label>Inquiry Type
              <select name="inquiry_type">
                <option value="GENERAL_SUPPORT">General Support</option>
                <option value="SCHOOL_ONBOARDING">New School Onboarding</option>
                <option value="BILLING_PAYMENT">Mobile Money Billing Inquiry</option>
                <option value="DEVELOPER_API">Developer API Partnership</option>
              </select>
            </label>
            <label>Your Full Name <input type="text" name="full_name" required /></label>
            <label>Email Address <input type="email" name="email" required /></label>
            <label>Phone / WhatsApp <input type="text" name="phone" /></label>
            <label>School or Organization <input type="text" name="school_name" /></label>
            <label>Subject <input type="text" name="subject" required /></label>
            <label>Message <textarea name="message" rows="4" required></textarea></label>
            <button type="submit" class="krr-btn">Send Support Inquiry</button>
            <div class="krr-form-status" aria-live="polite"></div>
          </form>
        </div>
        <?php
        return (string) ob_get_clean();
    }

    public static function render_pricing_plans(): string
    {
        wp_enqueue_style('krr-portals-css');
        global $wpdb;
        $plans = $wpdb->get_results("SELECT * FROM {$wpdb->prefix}krr_saas_plans WHERE is_active = 1 ORDER BY price ASC", ARRAY_A) ?: [];
        $settings = Installer::get_platform_settings();

        ob_start();
        ?>
        <section class="krr-portal-card">
          <h3>Transparent Annual School Subscription Plans</h3>
          <p class="krr-muted">All plans include isolated school databases, private document storage, bilingual English &amp; French portals, and manual MTN Mobile Money / Orange Money reconciliation.</p>
          <div class="krr-grid">
            <?php foreach ($plans as $pl) :
                $features = json_decode((string) ($pl['features_json'] ?? '[]'), true);
                if (!is_array($features)) {
                    $features = [];
                }
                ?>
              <article class="krr-school-tile <?= !empty($pl['is_featured']) ? 'krr-tile-featured' : '' ?>">
                <?php if (!empty($pl['is_featured'])) : ?><span class="krr-badge">Recommended</span><?php endif; ?>
                <h4><?= esc_html((string) $pl['name_en']) ?></h4>
                <div class="krr-price-tag"><?= esc_html(number_format((float) $pl['price'], 0) . ' ' . $pl['currency']) ?> <span>/ <?= esc_html((string) $pl['billing_period']) ?></span></div>
                <p class="krr-muted"><?= esc_html((string) ($pl['description_en'] ?? '')) ?></p>
                <?php if (!empty($features)) : ?>
                  <ul class="krr-clean-list">
                    <?php foreach ($features as $ft) : ?>
                      <li><?= esc_html((string) $ft) ?></li>
                    <?php endforeach; ?>
                  </ul>
                <?php endif; ?>
              </article>
            <?php endforeach; ?>
          </div>
          <div class="krr-sub-card" style="margin-top:16px;">
            <strong>How Activation Works:</strong> Pay via MTN MoMo (<code><?= esc_html((string) $settings['mtn_momo_number']) ?></code>) or Orange Money (<code><?= esc_html((string) $settings['orange_money_number']) ?></code>), submit your transaction reference on the School Registration page, and a Platform Super Administrator activates your workspace after statement review.
          </div>
        </section>
        <?php
        return (string) ob_get_clean();
    }

    public static function render_academics_guide(): string
    {
        wp_enqueue_style('krr-portals-css');
        ob_start();
        ?>
        <section class="krr-portal-card">
          <h3>Supported Bilingual &amp; Technical Education Systems</h3>
          <p class="krr-muted">Every school chooses its exact sections, classes, subject coefficients, and examination boards without modifying code.</p>
          <div class="krr-grid">
            <article class="krr-sub-card">
              <h4>Anglophone General Education</h4>
              <p>Nursery &amp; Primary (Class 1–6) plus Secondary Form 1 through Form 5 (GCE Ordinary Level) and Lower/Upper Sixth (GCE Advanced Level Science &amp; Arts).</p>
            </article>
            <article class="krr-sub-card">
              <h4>Francophone General Education</h4>
              <p>Maternelle, SIL through CM2 (CEP), and Secondaire Premier &amp; Second Cycles from 6ème through Terminale A, C, D, and Commercial options for BEPC, Probatoire, and Baccalauréat.</p>
            </article>
            <article class="krr-sub-card">
              <h4>Technical &amp; Vocational Pathways</h4>
              <p>Workshop-weighted grading for Building Construction, Electrical Installation, Motor Mechanics, Carpentry, Computer Maintenance, and Bespoke Tailoring &amp; Garment Making (CAP &amp; GCE Technical).</p>
            </article>
          </div>
        </section>
        <?php
        return (string) ob_get_clean();
    }

    public static function render_faq_list(): string
    {
        wp_enqueue_style('krr-portals-css');
        $settings = Installer::get_platform_settings();
        $faqs = is_array($settings['faqs'] ?? null) ? $settings['faqs'] : [];
        if (empty($faqs)) {
            return '';
        }

        $schemaEntities = [];
        ob_start();
        echo '<section class="krr-portal-card"><h3>Frequently Asked Questions</h3><div class="krr-faq-list">';
        foreach ($faqs as $f) {
            $q = (string) ($f['q_en'] ?? '');
            $a = (string) ($f['a_en'] ?? '');
            if ($q === '' || $a === '') {
                continue;
            }
            $schemaEntities[] = [
                '@type' => 'Question',
                'name' => $q,
                'acceptedAnswer' => ['@type' => 'Answer', 'text' => $a],
            ];
            echo '<details class="krr-sub-card"><summary><strong>' . esc_html($q) . '</strong></summary><p style="margin-top:8px;">' . esc_html($a) . '</p></details>';
        }
        echo '</div>';
        if (!empty($schemaEntities)) {
            echo '<script type="application/ld+json">' . wp_json_encode([
                '@context' => 'https://schema.org',
                '@type' => 'FAQPage',
                'mainEntity' => $schemaEntities,
            ]) . '</script>';
        }
        echo '</section>';
        return (string) ob_get_clean();
    }

    public static function render_developer_portal(): string
    {
        wp_enqueue_style('krr-portals-css');
        wp_enqueue_script('krr-portals-js');
        global $wpdb;
        $plans = $wpdb->get_results("SELECT * FROM {$wpdb->prefix}krr_dev_plans WHERE is_active = 1 ORDER BY price ASC", ARRAY_A) ?: [];
        $settings = Installer::get_platform_settings();

        ob_start();
        ?>
        <section class="krr-portal-shell krr-tabs-root">
          <div class="krr-portal-header">
            <span class="krr-eyebrow">KRR GLOBAL Developer API</span>
            <h3>Integrate Accredited School Directories &amp; Anti-Fraud Receipt Verification</h3>
            <p class="krr-muted">Third-party school websites, mobile apps, and accounting connectors can query verified public school profiles and validate official receipts (<code>KRRV-...</code>) or report cards (<code>KRR-RC-...</code>) using scoped <code>X-API-Key</code> credentials.</p>
          </div>

          <div class="krr-grid" style="margin-bottom:18px;">
            <?php foreach ($plans as $dp) : ?>
              <article class="krr-school-tile">
                <h4><?= esc_html((string) $dp['name']) ?></h4>
                <div class="krr-price-tag"><?= esc_html(number_format((float) $dp['price'], 0) . ' ' . $dp['currency']) ?> <span>/ <?= esc_html((string) $dp['billing_cycle']) ?></span></div>
                <p class="krr-muted"><?= esc_html((string) $dp['description']) ?></p>
                <div class="krr-muted">Quota: <?= esc_html(number_format((float) $dp['monthly_request_limit'], 0)) ?> req/month | Max <?= esc_html((string) $dp['max_keys']) ?> keys</div>
              </article>
            <?php endforeach; ?>
          </div>

          <div class="krr-tab-bar" role="tablist">
            <button type="button" class="krr-tab-btn is-active" data-tab="dev-register">1. Create Developer Account</button>
            <button type="button" class="krr-tab-btn" data-tab="dev-order">2. Purchase API Plan (MoMo/OM)</button>
            <button type="button" class="krr-tab-btn" data-tab="dev-keys">3. Check Status &amp; Issue API Key</button>
            <button type="button" class="krr-tab-btn" data-tab="dev-docs">4. REST Endpoints &amp; OpenAPI</button>
          </div>

          <div class="krr-tab-panel is-active" data-panel="dev-register">
            <form class="krr-ajax-form" data-endpoint="developer/register">
              <label>Developer Full Name <input type="text" name="full_name" required /></label>
              <label>Company / Studio <input type="text" name="company_name" /></label>
              <label>Email Address <input type="email" name="email" required /></label>
              <label>Password (min 6 characters) <input type="password" name="password" minlength="6" required /></label>
              <button type="submit" class="krr-btn">Register Developer Account</button>
              <div class="krr-form-status" aria-live="polite"></div>
            </form>
          </div>

          <div class="krr-tab-panel" data-panel="dev-order">
            <div class="krr-sub-card">
              MTN MoMo: <code><?= esc_html((string) $settings['mtn_momo_number']) ?></code> | Orange Money: <code><?= esc_html((string) $settings['orange_money_number']) ?></code>
            </div>
            <form class="krr-ajax-form" data-endpoint="developer/orders">
              <label>Developer Email <input type="email" name="email" required /></label>
              <label>Developer Password <input type="password" name="password" required /></label>
              <label>API Plan
                <select name="plan_code">
                  <?php foreach ($plans as $dp) : ?>
                    <option value="<?= esc_attr((string) $dp['code']) ?>"><?= esc_html((string) $dp['name'] . ' — ' . number_format((float) $dp['price'], 0) . ' ' . $dp['currency']) ?></option>
                  <?php endforeach; ?>
                </select>
              </label>
              <label>Payment Channel
                <select name="payment_method">
                  <option value="MTN_MOMO">MTN Mobile Money</option>
                  <option value="ORANGE_MONEY">Orange Money</option>
                </select>
              </label>
              <label>Sender Mobile Number <input type="text" name="sender_number" required /></label>
              <label>Transaction Reference ID <input type="text" name="transaction_ref" required /></label>
              <label>Amount Paid <input type="number" min="1" name="amount_submitted" required /></label>
              <button type="submit" class="krr-btn">Submit Developer API Order</button>
              <div class="krr-form-status" aria-live="polite"></div>
            </form>
          </div>

          <div class="krr-tab-panel" data-panel="dev-keys">
            <form class="krr-ajax-form" data-endpoint="developer/keys" data-no-reset="1">
              <label>Developer Email <input type="email" name="email" required /></label>
              <label>Developer Password <input type="password" name="password" required /></label>
              <label>API Key Label <input type="text" name="key_name" value="Production Integration Key" required /></label>
              <button type="submit" class="krr-btn">Generate Live X-API-Key</button>
              <div class="krr-form-status" aria-live="polite"></div>
            </form>
          </div>

          <div class="krr-tab-panel" data-panel="dev-docs">
            <div class="krr-sub-card">
              <h4>REST API Endpoints (Header: <code>X-API-Key: krr_live_...</code>)</h4>
              <ul class="krr-clean-list">
                <li><code>GET <?= esc_html(rest_url('krr-global/v1/v1/openapi.json')) ?></code> — OpenAPI 3.0.3 schema</li>
                <li><code>GET <?= esc_html(rest_url('krr-global/v1/v1/schools')) ?></code> — List accredited active schools</li>
                <li><code>GET <?= esc_html(rest_url('krr-global/v1/v1/verify/receipt/{code}')) ?></code> — Verify official receipt or report card</li>
              </ul>
            </div>
          </div>
        </section>
        <?php
        return (string) ob_get_clean();
    }

    public static function render_verify_receipt(): string
    {
        return self::render_verify_box('Enter Receipt Verification Code (e.g. KRRV-...)', 'Verify Official Receipt');
    }

    public static function render_verify_report_card(): string
    {
        return self::render_verify_box('Enter Report Card Verification Code (e.g. KRR-RC-...)', 'Verify Report Card');
    }

    private static function render_verify_box(string $placeholder, string $buttonLabel): string
    {
        wp_enqueue_style('krr-portals-css');
        wp_enqueue_script('krr-portals-js');
        return '<div class="krr-portal-card krr-verify-box"><form class="krr-verify-form"><input type="text" name="code" required placeholder="' . esc_attr($placeholder) . '" /><button type="submit" class="krr-btn">' . esc_html($buttonLabel) . '</button></form><div class="krr-verify-result" aria-live="polite"></div></div>';
    }
}
