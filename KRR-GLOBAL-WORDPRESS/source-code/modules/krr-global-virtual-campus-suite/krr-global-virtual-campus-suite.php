<?php
/**
 * Plugin Name: KRR GLOBAL Virtual Campus Suite (Optional Module)
 * Plugin URI: https://krrglobal.com
 * Description: Optional add-on for KRR GLOBAL School Management adding Library Books & Loans, School Transport Routes & Allocations, and Boarding/Dormitory management tables, admin workflows, and tenant-scoped directories.
 * Version: 2.0.1
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Author: KRR GLOBAL
 * License: GPL-2.0-or-later
 * Text Domain: krr-global-virtual-campus
 */

declare(strict_types=1);

if (!defined('ABSPATH')) {
    exit;
}

define('KRR_CAMPUS_SUITE_VERSION', '2.0.1');

function krr_campus_suite_install_tables(): void
{
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $charset = $wpdb->get_charset_collate();
    $p = $wpdb->prefix;

    dbDelta("CREATE TABLE {$p}krr_library_books (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        school_id BIGINT UNSIGNED NOT NULL,
        isbn VARCHAR(40) NOT NULL DEFAULT '',
        title VARCHAR(200) NOT NULL,
        author VARCHAR(160) NOT NULL DEFAULT '',
        copies_total INT NOT NULL DEFAULT 1,
        copies_available INT NOT NULL DEFAULT 1,
        PRIMARY KEY (id),
        KEY idx_school_book (school_id)
    ) {$charset};");

    dbDelta("CREATE TABLE {$p}krr_library_loans (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        school_id BIGINT UNSIGNED NOT NULL,
        book_id BIGINT UNSIGNED NOT NULL,
        student_id BIGINT UNSIGNED NOT NULL,
        borrowed_at DATE NOT NULL,
        due_at DATE NOT NULL,
        returned_at DATE NULL,
        status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
        recorded_by BIGINT UNSIGNED NOT NULL DEFAULT 0,
        PRIMARY KEY (id),
        KEY idx_school_loan (school_id, status),
        KEY idx_book_loan (book_id)
    ) {$charset};");

    dbDelta("CREATE TABLE {$p}krr_transport_routes (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        school_id BIGINT UNSIGNED NOT NULL,
        route_name VARCHAR(160) NOT NULL,
        driver_name VARCHAR(160) NOT NULL DEFAULT '',
        fee_per_term DECIMAL(12,2) NOT NULL DEFAULT 0.00,
        currency VARCHAR(12) NOT NULL DEFAULT 'XAF',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        PRIMARY KEY (id),
        KEY idx_school_route (school_id)
    ) {$charset};");

    dbDelta("CREATE TABLE {$p}krr_transport_allocations (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        school_id BIGINT UNSIGNED NOT NULL,
        route_id BIGINT UNSIGNED NOT NULL,
        student_id BIGINT UNSIGNED NOT NULL,
        pickup_stop VARCHAR(160) NOT NULL DEFAULT '',
        term VARCHAR(48) NOT NULL DEFAULT 'Term 1',
        status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
        PRIMARY KEY (id),
        UNIQUE KEY uniq_route_student_term (school_id, student_id, term),
        KEY idx_route_alloc (route_id)
    ) {$charset};");

    dbDelta("CREATE TABLE {$p}krr_boarding_dormitories (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        school_id BIGINT UNSIGNED NOT NULL,
        dorm_name VARCHAR(160) NOT NULL,
        gender VARCHAR(24) NOT NULL DEFAULT 'MIXED',
        capacity INT NOT NULL DEFAULT 40,
        matron_or_patron VARCHAR(160) NOT NULL DEFAULT '',
        PRIMARY KEY (id),
        KEY idx_school_dorm (school_id)
    ) {$charset};");

    dbDelta("CREATE TABLE {$p}krr_boarding_allocations (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        school_id BIGINT UNSIGNED NOT NULL,
        dorm_id BIGINT UNSIGNED NOT NULL,
        student_id BIGINT UNSIGNED NOT NULL,
        bed_label VARCHAR(64) NOT NULL DEFAULT '',
        term VARCHAR(48) NOT NULL DEFAULT 'Term 1',
        status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
        PRIMARY KEY (id),
        UNIQUE KEY uniq_dorm_student_term (school_id, student_id, term),
        KEY idx_dorm_alloc (dorm_id)
    ) {$charset};");

    update_option('krr_campus_suite_version', KRR_CAMPUS_SUITE_VERSION);
}

register_activation_hook(__FILE__, 'krr_campus_suite_install_tables');

add_action('plugins_loaded', static function (): void {
    if (!defined('KRR_GLOBAL_VERSION')) {
        add_action('admin_notices', static function (): void {
            if (!current_user_can('activate_plugins')) {
                return;
            }
            echo '<div class="notice notice-warning"><p><strong>KRR GLOBAL Virtual Campus Suite:</strong> Please install and activate <em>KRR GLOBAL School Management</em> core plugin first.</p></div>';
        });
        return;
    }

    if (get_option('krr_campus_suite_version') !== KRR_CAMPUS_SUITE_VERSION) {
        krr_campus_suite_install_tables();
    }

    add_action('admin_menu', static function (): void {
        add_submenu_page(
            'krr-global-dashboard',
            'Virtual Campus Suite',
            'Virtual Campus',
            'krr_manage_school',
            'krr-virtual-campus-suite',
            'krr_campus_suite_render_admin_page'
        );
    }, 30);

    add_shortcode('krr_campus_facilities', static function ($atts): string {
        global $wpdb;
        $a = shortcode_atts(['school_id' => '0'], $atts);
        $sid = absint($a['school_id']);
        if ($sid <= 0) {
            return '<p>Specify <code>school_id</code> to display active transport routes, library catalog, and boarding facilities.</p>';
        }
        $p = $wpdb->prefix;
        $routes = $wpdb->get_results($wpdb->prepare("SELECT route_name, driver_name, fee_per_term, currency FROM {$p}krr_transport_routes WHERE school_id = %d AND is_active = 1 ORDER BY route_name ASC", $sid), ARRAY_A) ?: [];
        $bookTotals = $wpdb->get_row($wpdb->prepare("SELECT COUNT(*) AS titles, COALESCE(SUM(copies_total),0) AS copies, COALESCE(SUM(copies_available),0) AS avail FROM {$p}krr_library_books WHERE school_id = %d", $sid), ARRAY_A) ?: ['titles' => 0, 'copies' => 0, 'avail' => 0];
        $dorms = $wpdb->get_results($wpdb->prepare("SELECT dorm_name, gender, capacity, matron_or_patron FROM {$p}krr_boarding_dormitories WHERE school_id = %d ORDER BY dorm_name ASC", $sid), ARRAY_A) ?: [];

        $out = '<div class="krr-portal-card"><h3>Campus Facilities &amp; Student Services</h3>';
        $out .= '<p><strong>Library Catalog:</strong> ' . esc_html((string) $bookTotals['titles']) . ' titles (' . esc_html((string) $bookTotals['avail']) . ' of ' . esc_html((string) $bookTotals['copies']) . ' copies available)</p>';

        if (!empty($routes)) {
            $out .= '<h4>Active School Transport Routes</h4><ul>';
            foreach ($routes as $r) {
                $out .= '<li>' . esc_html((string) $r['route_name']) . ' — ' . esc_html(number_format((float) $r['fee_per_term'], 0) . ' ' . $r['currency']) . '/term' . ($r['driver_name'] !== '' ? ' (' . esc_html((string) $r['driver_name']) . ')' : '') . '</li>';
            }
            $out .= '</ul>';
        }

        if (!empty($dorms)) {
            $out .= '<h4>Boarding Houses &amp; Dormitories</h4><ul>';
            foreach ($dorms as $d) {
                $out .= '<li>' . esc_html((string) $d['dorm_name']) . ' [' . esc_html((string) $d['gender']) . '] — Capacity ' . esc_html((string) $d['capacity']) . ($d['matron_or_patron'] !== '' ? ' · ' . esc_html((string) $d['matron_or_patron']) : '') . '</li>';
            }
            $out .= '</ul>';
        }
        return $out . '</div>';
    });
});

function krr_campus_suite_render_admin_page(): void
{
    if (!current_user_can('krr_manage_school') && !current_user_can('manage_options')) {
        wp_die('Access denied.', 403);
    }

    global $wpdb;
    $p = $wpdb->prefix;
    $uid = get_current_user_id();
    $requestedSchool = isset($_REQUEST['school_id']) ? absint($_REQUEST['school_id']) : 0;
    $scope = \KrrGlobalWp\Security::resolve_school_scope($uid, $requestedSchool);
    $schoolId = $scope ? (int) $scope['school_id'] : 0;
    if ($schoolId <= 0) {
        echo '<div class="wrap"><h1>Virtual Campus Suite</h1><div class="notice notice-warning"><p>No active school scope resolved for your account.</p></div></div>';
        return;
    }

    $notice = '';
    $error = '';

    if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['krr_campus_action'])) {
        check_admin_referer('krr_campus_suite_action');
        $action = sanitize_key((string) wp_unslash($_POST['krr_campus_action']));

        if ($action === 'add_book') {
            $title = sanitize_text_field((string) wp_unslash($_POST['title'] ?? ''));
            $copies = max(1, absint($_POST['copies_total'] ?? 1));
            if ($title === '') {
                $error = 'Book title is required.';
            } else {
                $wpdb->insert($p . 'krr_library_books', [
                    'school_id' => $schoolId,
                    'isbn' => sanitize_text_field((string) wp_unslash($_POST['isbn'] ?? '')),
                    'title' => $title,
                    'author' => sanitize_text_field((string) wp_unslash($_POST['author'] ?? '')),
                    'copies_total' => $copies,
                    'copies_available' => $copies,
                ]);
                \KrrGlobalWp\Security::log_audit($schoolId, $uid, 'library_book', (string) $wpdb->insert_id, 'LIBRARY_BOOK_ADDED', ['title' => $title]);
                $notice = 'Library book added.';
            }
        } elseif ($action === 'issue_loan') {
            $bookId = absint($_POST['book_id'] ?? 0);
            $studentId = absint($_POST['student_id'] ?? 0);
            $dueAt = sanitize_text_field((string) wp_unslash($_POST['due_at'] ?? gmdate('Y-m-d', strtotime('+14 days'))));
            $book = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$p}krr_library_books WHERE id = %d AND school_id = %d", $bookId, $schoolId), ARRAY_A);
            $studentOk = (int) $wpdb->get_var($wpdb->prepare("SELECT id FROM {$p}krr_students WHERE id = %d AND school_id = %d", $studentId, $schoolId));
            if (!$book || $studentOk <= 0) {
                $error = 'Select a valid book and enrolled student in this school.';
            } elseif ((int) $book['copies_available'] < 1) {
                $error = 'No copies of this book are currently available.';
            } else {
                $wpdb->insert($p . 'krr_library_loans', [
                    'school_id' => $schoolId,
                    'book_id' => $bookId,
                    'student_id' => $studentId,
                    'borrowed_at' => gmdate('Y-m-d'),
                    'due_at' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $dueAt) ? $dueAt : gmdate('Y-m-d', strtotime('+14 days')),
                    'status' => 'ACTIVE',
                    'recorded_by' => $uid,
                ]);
                $wpdb->query($wpdb->prepare("UPDATE {$p}krr_library_books SET copies_available = GREATEST(0, copies_available - 1) WHERE id = %d AND school_id = %d", $bookId, $schoolId));
                $notice = 'Book loan issued.';
            }
        } elseif ($action === 'return_loan') {
            $loanId = absint($_POST['loan_id'] ?? 0);
            $loan = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$p}krr_library_loans WHERE id = %d AND school_id = %d AND status = 'ACTIVE'", $loanId, $schoolId), ARRAY_A);
            if ($loan) {
                $wpdb->update($p . 'krr_library_loans', ['status' => 'RETURNED', 'returned_at' => gmdate('Y-m-d')], ['id' => $loanId]);
                $wpdb->query($wpdb->prepare("UPDATE {$p}krr_library_books SET copies_available = LEAST(copies_total, copies_available + 1) WHERE id = %d AND school_id = %d", (int) $loan['book_id'], $schoolId));
                $notice = 'Book loan marked returned.';
            }
        } elseif ($action === 'add_route') {
            $routeName = sanitize_text_field((string) wp_unslash($_POST['route_name'] ?? ''));
            if ($routeName === '') {
                $error = 'Transport route name is required.';
            } else {
                $wpdb->insert($p . 'krr_transport_routes', [
                    'school_id' => $schoolId,
                    'route_name' => $routeName,
                    'driver_name' => sanitize_text_field((string) wp_unslash($_POST['driver_name'] ?? '')),
                    'fee_per_term' => (float) ($_POST['fee_per_term'] ?? 0),
                    'currency' => sanitize_text_field((string) wp_unslash($_POST['currency'] ?? 'XAF')),
                    'is_active' => 1,
                ]);
                $notice = 'Transport route saved.';
            }
        } elseif ($action === 'allocate_transport') {
            $routeId = absint($_POST['route_id'] ?? 0);
            $studentId = absint($_POST['student_id'] ?? 0);
            $term = sanitize_text_field((string) wp_unslash($_POST['term'] ?? 'Term 1'));
            if ($routeId > 0 && $studentId > 0) {
                $wpdb->replace($p . 'krr_transport_allocations', [
                    'school_id' => $schoolId,
                    'route_id' => $routeId,
                    'student_id' => $studentId,
                    'pickup_stop' => sanitize_text_field((string) wp_unslash($_POST['pickup_stop'] ?? '')),
                    'term' => $term,
                    'status' => 'ACTIVE',
                ]);
                $notice = 'Student transport allocation saved.';
            }
        } elseif ($action === 'add_dorm') {
            $dormName = sanitize_text_field((string) wp_unslash($_POST['dorm_name'] ?? ''));
            if ($dormName === '') {
                $error = 'Dormitory name is required.';
            } else {
                $wpdb->insert($p . 'krr_boarding_dormitories', [
                    'school_id' => $schoolId,
                    'dorm_name' => $dormName,
                    'gender' => strtoupper(sanitize_text_field((string) wp_unslash($_POST['gender'] ?? 'MIXED'))),
                    'capacity' => max(1, absint($_POST['capacity'] ?? 40)),
                    'matron_or_patron' => sanitize_text_field((string) wp_unslash($_POST['matron_or_patron'] ?? '')),
                ]);
                $notice = 'Boarding dormitory created.';
            }
        } elseif ($action === 'allocate_boarding') {
            $dormId = absint($_POST['dorm_id'] ?? 0);
            $studentId = absint($_POST['student_id'] ?? 0);
            $term = sanitize_text_field((string) wp_unslash($_POST['term'] ?? 'Term 1'));
            if ($dormId > 0 && $studentId > 0) {
                $wpdb->replace($p . 'krr_boarding_allocations', [
                    'school_id' => $schoolId,
                    'dorm_id' => $dormId,
                    'student_id' => $studentId,
                    'bed_label' => sanitize_text_field((string) wp_unslash($_POST['bed_label'] ?? '')),
                    'term' => $term,
                    'status' => 'ACTIVE',
                ]);
                $notice = 'Student boarding allocation saved.';
            }
        }
    }

    $schools = \KrrGlobalWp\Security::is_authorized_super_admin($uid)
        ? ($wpdb->get_results("SELECT id, name FROM {$p}krr_schools ORDER BY id ASC", ARRAY_A) ?: [])
        : ($wpdb->get_results($wpdb->prepare("SELECT s.id, s.name FROM {$p}krr_schools s JOIN {$p}krr_school_memberships m ON m.school_id = s.id WHERE m.wp_user_id = %d AND m.is_active = 1", $uid), ARRAY_A) ?: []);
    $students = $wpdb->get_results($wpdb->prepare("SELECT id, student_reg_no, full_name FROM {$p}krr_students WHERE school_id = %d ORDER BY full_name ASC LIMIT 200", $schoolId), ARRAY_A) ?: [];
    $books = $wpdb->get_results($wpdb->prepare("SELECT * FROM {$p}krr_library_books WHERE school_id = %d ORDER BY id DESC", $schoolId), ARRAY_A) ?: [];
    $loans = $wpdb->get_results($wpdb->prepare("SELECT l.*, b.title AS book_title, s.full_name AS student_name, s.student_reg_no FROM {$p}krr_library_loans l JOIN {$p}krr_library_books b ON b.id = l.book_id JOIN {$p}krr_students s ON s.id = l.student_id WHERE l.school_id = %d ORDER BY l.id DESC LIMIT 50", $schoolId), ARRAY_A) ?: [];
    $routes = $wpdb->get_results($wpdb->prepare("SELECT * FROM {$p}krr_transport_routes WHERE school_id = %d ORDER BY id DESC", $schoolId), ARRAY_A) ?: [];
    $transportAllocs = $wpdb->get_results($wpdb->prepare("SELECT a.*, r.route_name, s.full_name AS student_name FROM {$p}krr_transport_allocations a JOIN {$p}krr_transport_routes r ON r.id = a.route_id JOIN {$p}krr_students s ON s.id = a.student_id WHERE a.school_id = %d ORDER BY a.id DESC LIMIT 50", $schoolId), ARRAY_A) ?: [];
    $dorms = $wpdb->get_results($wpdb->prepare("SELECT * FROM {$p}krr_boarding_dormitories WHERE school_id = %d ORDER BY id DESC", $schoolId), ARRAY_A) ?: [];
    $boardingAllocs = $wpdb->get_results($wpdb->prepare("SELECT a.*, d.dorm_name, s.full_name AS student_name FROM {$p}krr_boarding_allocations a JOIN {$p}krr_boarding_dormitories d ON d.id = a.dorm_id JOIN {$p}krr_students s ON s.id = a.student_id WHERE a.school_id = %d ORDER BY a.id DESC LIMIT 50", $schoolId), ARRAY_A) ?: [];
    ?>
    <div class="wrap">
      <h1>KRR GLOBAL Virtual Campus Suite</h1>
      <?php if ($notice !== ''): ?><div class="notice notice-success"><p><?= esc_html($notice); ?></p></div><?php endif; ?>
      <?php if ($error !== ''): ?><div class="notice notice-error"><p><?= esc_html($error); ?></p></div><?php endif; ?>

      <form method="get" style="margin-bottom:14px;">
        <input type="hidden" name="page" value="krr-virtual-campus-suite" />
        <label>Active School:
          <select name="school_id" onchange="this.form.submit()">
            <?php foreach ($schools as $sc): ?>
              <option value="<?= (int) $sc['id']; ?>" <?php selected($schoolId, (int) $sc['id']); ?>><?= esc_html((string) $sc['name']); ?></option>
            <?php endforeach; ?>
          </select>
        </label>
        <span style="margin-left:12px;">Public Shortcode: <code>[krr_campus_facilities school_id="<?= (int) $schoolId; ?>"]</code></span>
      </form>

      <h2>1. Library Catalog &amp; Book Loans</h2>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;">
        <form method="post" style="background:#fff;border:1px solid #cbd5e1;padding:12px;border-radius:6px;">
          <?php wp_nonce_field('krr_campus_suite_action'); ?>
          <input type="hidden" name="krr_campus_action" value="add_book" />
          <input type="hidden" name="school_id" value="<?= (int) $schoolId; ?>" />
          <h3>Add Library Title</h3>
          <p><input type="text" name="title" placeholder="Book Title" required style="width:100%;" /></p>
          <p><input type="text" name="author" placeholder="Author" style="width:48%;" /> <input type="text" name="isbn" placeholder="ISBN" style="width:28%;" /> <input type="number" name="copies_total" value="5" min="1" style="width:18%;" /></p>
          <p><button type="submit" class="button button-primary">Add Book</button></p>
        </form>

        <form method="post" style="background:#fff;border:1px solid #cbd5e1;padding:12px;border-radius:6px;">
          <?php wp_nonce_field('krr_campus_suite_action'); ?>
          <input type="hidden" name="krr_campus_action" value="issue_loan" />
          <input type="hidden" name="school_id" value="<?= (int) $schoolId; ?>" />
          <h3>Issue Book Loan</h3>
          <p><select name="book_id" required style="width:100%;">
            <?php foreach ($books as $bk): ?>
              <option value="<?= (int) $bk['id']; ?>"><?= esc_html((string) $bk['title'] . ' (' . $bk['copies_available'] . '/' . $bk['copies_total'] . ' avail)'); ?></option>
            <?php endforeach; ?>
          </select></p>
          <p><select name="student_id" required style="width:65%;">
            <?php foreach ($students as $st): ?>
              <option value="<?= (int) $st['id']; ?>"><?= esc_html((string) $st['full_name'] . ' (' . $st['student_reg_no'] . ')'); ?></option>
            <?php endforeach; ?>
          </select> <input type="date" name="due_at" value="<?= esc_attr(gmdate('Y-m-d', strtotime('+14 days'))); ?>" style="width:32%;" /></p>
          <p><button type="submit" class="button button-primary">Issue Loan</button></p>
        </form>
      </div>

      <table class="widefat striped" style="margin-bottom:24px;">
        <thead><tr><th>Book</th><th>Student</th><th>Borrowed</th><th>Due</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          <?php if (empty($loans)): ?>
            <tr><td colspan="6">No library loans recorded yet.</td></tr>
          <?php else: foreach ($loans as $ln): ?>
            <tr>
              <td><?= esc_html((string) $ln['book_title']); ?></td>
              <td><?= esc_html((string) $ln['student_name'] . ' (' . $ln['student_reg_no'] . ')'); ?></td>
              <td><?= esc_html((string) $ln['borrowed_at']); ?></td>
              <td><?= esc_html((string) $ln['due_at']); ?></td>
              <td><?= esc_html((string) $ln['status']); ?></td>
              <td>
                <?php if ($ln['status'] === 'ACTIVE'): ?>
                  <form method="post" style="display:inline;">
                    <?php wp_nonce_field('krr_campus_suite_action'); ?>
                    <input type="hidden" name="krr_campus_action" value="return_loan" />
                    <input type="hidden" name="school_id" value="<?= (int) $schoolId; ?>" />
                    <input type="hidden" name="loan_id" value="<?= (int) $ln['id']; ?>" />
                    <button type="submit" class="button button-small">Mark Returned</button>
                  </form>
                <?php else: echo esc_html((string) ($ln['returned_at'] ?? 'Returned')); endif; ?>
              </td>
            </tr>
          <?php endforeach; endif; ?>
        </tbody>
      </table>

      <h2>2. School Transport Routes &amp; Student Bus Allocations</h2>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;">
        <form method="post" style="background:#fff;border:1px solid #cbd5e1;padding:12px;border-radius:6px;">
          <?php wp_nonce_field('krr_campus_suite_action'); ?>
          <input type="hidden" name="krr_campus_action" value="add_route" />
          <input type="hidden" name="school_id" value="<?= (int) $schoolId; ?>" />
          <h3>Add Bus Route</h3>
          <p><input type="text" name="route_name" placeholder="Route Name (e.g. Bonamoussadi — Campus)" required style="width:100%;" /></p>
          <p><input type="text" name="driver_name" placeholder="Driver Name" style="width:45%;" /> <input type="number" step="0.01" name="fee_per_term" placeholder="Fee/Term" style="width:30%;" /> <input type="text" name="currency" value="XAF" style="width:20%;" /></p>
          <p><button type="submit" class="button button-primary">Save Route</button></p>
        </form>

        <form method="post" style="background:#fff;border:1px solid #cbd5e1;padding:12px;border-radius:6px;">
          <?php wp_nonce_field('krr_campus_suite_action'); ?>
          <input type="hidden" name="krr_campus_action" value="allocate_transport" />
          <input type="hidden" name="school_id" value="<?= (int) $schoolId; ?>" />
          <h3>Assign Student to Route</h3>
          <p><select name="route_id" required style="width:48%;">
            <?php foreach ($routes as $rt): ?>
              <option value="<?= (int) $rt['id']; ?>"><?= esc_html((string) $rt['route_name']); ?></option>
            <?php endforeach; ?>
          </select> <select name="student_id" required style="width:48%;">
            <?php foreach ($students as $st): ?>
              <option value="<?= (int) $st['id']; ?>"><?= esc_html((string) $st['full_name']); ?></option>
            <?php endforeach; ?>
          </select></p>
          <p><input type="text" name="pickup_stop" placeholder="Pickup Stop" style="width:60%;" /> <input type="text" name="term" value="Term 1" style="width:36%;" /></p>
          <p><button type="submit" class="button button-primary">Assign Transport</button></p>
        </form>
      </div>

      <table class="widefat striped" style="margin-bottom:24px;">
        <thead><tr><th>Student</th><th>Route</th><th>Pickup Stop</th><th>Term</th><th>Status</th></tr></thead>
        <tbody>
          <?php if (empty($transportAllocs)): ?>
            <tr><td colspan="5">No student transport allocations yet.</td></tr>
          <?php else: foreach ($transportAllocs as $ta): ?>
            <tr>
              <td><?= esc_html((string) $ta['student_name']); ?></td>
              <td><?= esc_html((string) $ta['route_name']); ?></td>
              <td><?= esc_html((string) $ta['pickup_stop']); ?></td>
              <td><?= esc_html((string) $ta['term']); ?></td>
              <td><?= esc_html((string) $ta['status']); ?></td>
            </tr>
          <?php endforeach; endif; ?>
        </tbody>
      </table>

      <h2>3. Boarding Houses &amp; Dormitory Bed Assignments</h2>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px;">
        <form method="post" style="background:#fff;border:1px solid #cbd5e1;padding:12px;border-radius:6px;">
          <?php wp_nonce_field('krr_campus_suite_action'); ?>
          <input type="hidden" name="krr_campus_action" value="add_dorm" />
          <input type="hidden" name="school_id" value="<?= (int) $schoolId; ?>" />
          <h3>Add Dormitory</h3>
          <p><input type="text" name="dorm_name" placeholder="Dormitory Name" required style="width:100%;" /></p>
          <p><select name="gender" style="width:30%;"><option value="GIRLS">Girls</option><option value="BOYS">Boys</option><option value="MIXED">Mixed</option></select> <input type="number" name="capacity" value="40" min="1" style="width:22%;" /> <input type="text" name="matron_or_patron" placeholder="Matron / Patron" style="width:44%;" /></p>
          <p><button type="submit" class="button button-primary">Add Dormitory</button></p>
        </form>

        <form method="post" style="background:#fff;border:1px solid #cbd5e1;padding:12px;border-radius:6px;">
          <?php wp_nonce_field('krr_campus_suite_action'); ?>
          <input type="hidden" name="krr_campus_action" value="allocate_boarding" />
          <input type="hidden" name="school_id" value="<?= (int) $schoolId; ?>" />
          <h3>Assign Student to Boarding</h3>
          <p><select name="dorm_id" required style="width:48%;">
            <?php foreach ($dorms as $dm): ?>
              <option value="<?= (int) $dm['id']; ?>"><?= esc_html((string) $dm['dorm_name'] . ' (' . $dm['gender'] . ')'); ?></option>
            <?php endforeach; ?>
          </select> <select name="student_id" required style="width:48%;">
            <?php foreach ($students as $st): ?>
              <option value="<?= (int) $st['id']; ?>"><?= esc_html((string) $st['full_name']); ?></option>
            <?php endforeach; ?>
          </select></p>
          <p><input type="text" name="bed_label" placeholder="Bed / Bunk Label (e.g. B-12)" style="width:60%;" /> <input type="text" name="term" value="Term 1" style="width:36%;" /></p>
          <p><button type="submit" class="button button-primary">Assign Boarding</button></p>
        </form>
      </div>

      <table class="widefat striped">
        <thead><tr><th>Student</th><th>Dormitory</th><th>Bed Label</th><th>Term</th><th>Status</th></tr></thead>
        <tbody>
          <?php if (empty($boardingAllocs)): ?>
            <tr><td colspan="5">No student boarding assignments yet.</td></tr>
          <?php else: foreach ($boardingAllocs as $ba): ?>
            <tr>
              <td><?= esc_html((string) $ba['student_name']); ?></td>
              <td><?= esc_html((string) $ba['dorm_name']); ?></td>
              <td><?= esc_html((string) $ba['bed_label']); ?></td>
              <td><?= esc_html((string) $ba['term']); ?></td>
              <td><?= esc_html((string) $ba['status']); ?></td>
            </tr>
          <?php endforeach; endif; ?>
        </tbody>
      </table>
    </div>
    <?php
}
