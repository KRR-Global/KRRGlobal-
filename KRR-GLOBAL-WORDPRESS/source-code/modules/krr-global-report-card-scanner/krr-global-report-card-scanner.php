<?php
/**
 * Plugin Name: KRR GLOBAL Report Card Integrity Scanner (Optional Module)
 * Plugin URI: https://krrglobal.com
 * Description: Optional add-on providing SHA-256 report card snapshot verification, weighted arithmetic audit checks (0.35 tolerance), audit logs, and public document authenticity checks for KRR GLOBAL School Management.
 * Version: 2.0.1
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Author: KRR GLOBAL
 * License: GPL-2.0-or-later
 * Text Domain: krr-global-report-card-scanner
 */

declare(strict_types=1);

if (!defined('ABSPATH')) {
    exit;
}

define('KRR_RC_SCANNER_VERSION', '2.0.1');

function krr_rc_scanner_install_tables(): void
{
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $charset = $wpdb->get_charset_collate();
    $p = $wpdb->prefix;

    dbDelta("CREATE TABLE {$p}krr_report_card_scans (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        school_id BIGINT UNSIGNED NOT NULL,
        verification_code VARCHAR(64) NOT NULL,
        scanner_wp_user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
        hash_match TINYINT(1) NOT NULL DEFAULT 0,
        arithmetic_match TINYINT(1) NOT NULL DEFAULT 0,
        stored_average DECIMAL(6,2) NOT NULL DEFAULT 0.00,
        recomputed_average DECIMAL(6,2) NOT NULL DEFAULT 0.00,
        verdict VARCHAR(32) NOT NULL DEFAULT 'INVALID',
        scanned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_scan_school (school_id, scanned_at),
        KEY idx_scan_code (verification_code)
    ) {$charset};");

    update_option('krr_rc_scanner_version', KRR_RC_SCANNER_VERSION);
}

register_activation_hook(__FILE__, 'krr_rc_scanner_install_tables');

function krr_rc_scanner_verify_code(string $code, bool $logScan = true): array
{
    global $wpdb;
    $p = $wpdb->prefix;
    $cleanCode = strtoupper(sanitize_text_field($code));
    if ($cleanCode === '') {
        return ['found' => false, 'verdict' => 'EMPTY'];
    }

    $row = $wpdb->get_row(
        $wpdb->prepare(
            "SELECT rc.*, s.full_name AS student_name, s.student_reg_no, sc.name AS school_name
             FROM {$p}krr_report_cards rc
             LEFT JOIN {$p}krr_students s ON s.id = rc.student_id
             LEFT JOIN {$p}krr_schools sc ON sc.id = rc.school_id
             WHERE rc.verification_code = %s LIMIT 1",
            $cleanCode
        ),
        ARRAY_A
    );

    if (!$row) {
        return ['found' => false, 'verification_code' => $cleanCode, 'verdict' => 'NOT_FOUND'];
    }

    $snapshotJson = (string) ($row['snapshot_json'] ?? '');
    $storedHash = strtolower(trim((string) ($row['snapshot_hash'] ?? '')));
    $computedHash = strtolower(hash('sha256', $snapshotJson));
    $hashMatch = $snapshotJson !== '' && $storedHash !== '' && hash_equals($storedHash, $computedHash);

    $subjects = json_decode($snapshotJson, true);
    $weightedSum = 0.0;
    $totalCoeff = 0.0;
    if (is_array($subjects)) {
        foreach ($subjects as $sub) {
            if (!is_array($sub)) {
                continue;
            }
            $score = (float) ($sub['total_score'] ?? 0);
            $coeff = max(0.0, (float) ($sub['coefficient'] ?? 1.0));
            $weightedSum += $score * $coeff;
            $totalCoeff += $coeff;
        }
    }

    $storedAvg = (float) ($row['weighted_average'] ?? 0);
    $recomputedAvg = $totalCoeff > 0 ? round($weightedSum / $totalCoeff, 2) : 0.0;
    $arithmeticMatch = is_array($subjects) && count($subjects) > 0 && abs($recomputedAvg - $storedAvg) <= 0.35;
    $verdict = ($row['status'] === 'VALID' && $hashMatch && $arithmeticMatch) ? 'VERIFIED_AUTHENTIC' : ($hashMatch ? 'ARITHMETIC_MISMATCH' : 'HASH_MISMATCH');

    if ($logScan) {
        $wpdb->insert($p . 'krr_report_card_scans', [
            'school_id' => (int) $row['school_id'],
            'verification_code' => $cleanCode,
            'scanner_wp_user_id' => get_current_user_id(),
            'hash_match' => $hashMatch ? 1 : 0,
            'arithmetic_match' => $arithmeticMatch ? 1 : 0,
            'stored_average' => $storedAvg,
            'recomputed_average' => $recomputedAvg,
            'verdict' => $verdict,
        ]);
    }

    return [
        'found' => true,
        'row' => $row,
        'subjects' => is_array($subjects) ? $subjects : [],
        'hash_match' => $hashMatch,
        'computed_hash' => $computedHash,
        'arithmetic_match' => $arithmeticMatch,
        'stored_average' => $storedAvg,
        'recomputed_average' => $recomputedAvg,
        'verdict' => $verdict,
    ];
}

function krr_rc_scanner_render_result_html(array $res): string
{
    if (empty($res['found'])) {
        return '<p style="color:#b91c1c;font-weight:700;">No matching report card record found for that code.</p>';
    }
    $row = $res['row'];
    $badgeColor = $res['verdict'] === 'VERIFIED_AUTHENTIC' ? '#047857' : '#b91c1c';
    $out = '<div style="border:1px solid #cbd5e1;border-radius:10px;padding:16px;background:#fff;margin-top:12px;">';
    $out .= '<p><strong style="color:' . esc_attr($badgeColor) . ';">Integrity Verdict: ' . esc_html((string) $res['verdict']) . '</strong></p>';
    $out .= '<p><strong>School:</strong> ' . esc_html((string) ($row['school_name'] ?? '')) . ' · <strong>Student:</strong> ' . esc_html((string) ($row['student_name'] ?? '')) . ' (' . esc_html((string) ($row['student_reg_no'] ?? '')) . ') · <strong>Term:</strong> ' . esc_html((string) $row['term']) . '</p>';
    $out .= '<p><strong>SHA-256 Match:</strong> ' . ($res['hash_match'] ? 'PASS' : 'FAIL') . ' · <strong>Weighted Arithmetic Audit (&le; 0.35 tolerance):</strong> ' . ($res['arithmetic_match'] ? 'PASS' : 'FAIL') . ' (Stored: ' . esc_html(number_format((float) $res['stored_average'], 2)) . ' vs Recomputed: ' . esc_html(number_format((float) $res['recomputed_average'], 2)) . ')</p>';
    $out .= '<p><strong>Snapshot Hash:</strong> <code>' . esc_html((string) $row['snapshot_hash']) . '</code></p>';

    if (!empty($res['subjects'])) {
        $out .= '<table style="width:100%;border-collapse:collapse;margin-top:10px;"><thead><tr style="background:#f8fafc;"><th style="text-align:left;padding:6px;border:1px solid #e2e8f0;">Subject</th><th style="padding:6px;border:1px solid #e2e8f0;">CA</th><th style="padding:6px;border:1px solid #e2e8f0;">Exam</th><th style="padding:6px;border:1px solid #e2e8f0;">Total</th><th style="padding:6px;border:1px solid #e2e8f0;">Coeff</th></tr></thead><tbody>';
        foreach ($res['subjects'] as $sub) {
            $out .= '<tr>';
            $out .= '<td style="padding:6px;border:1px solid #e2e8f0;">' . esc_html((string) ($sub['subject_name'] ?? $sub['subject_code'] ?? 'Subject')) . '</td>';
            $out .= '<td style="padding:6px;border:1px solid #e2e8f0;text-align:center;">' . esc_html((string) ($sub['ca_score'] ?? '0')) . '</td>';
            $out .= '<td style="padding:6px;border:1px solid #e2e8f0;text-align:center;">' . esc_html((string) ($sub['exam_score'] ?? '0')) . '</td>';
            $out .= '<td style="padding:6px;border:1px solid #e2e8f0;text-align:center;"><strong>' . esc_html((string) ($sub['total_score'] ?? '0')) . '</strong></td>';
            $out .= '<td style="padding:6px;border:1px solid #e2e8f0;text-align:center;">' . esc_html((string) ($sub['coefficient'] ?? '1')) . '</td>';
            $out .= '</tr>';
        }
        $out .= '</tbody></table>';
    }
    return $out . '</div>';
}

function krr_rc_scanner_render_admin_page(): void
{
    if (!current_user_can('krr_manage_school') && !current_user_can('manage_options')) {
        wp_die('Access denied.', 403);
    }

    global $wpdb;
    $p = $wpdb->prefix;
    $uid = get_current_user_id();
    $scope = \KrrGlobalWp\Security::resolve_school_scope($uid, 0);
    $schoolId = $scope ? (int) $scope['school_id'] : 0;

    $code = '';
    $scanResult = null;
    if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['rc_code'])) {
        check_admin_referer('krr_rc_scanner_verify');
        $code = strtoupper(sanitize_text_field((string) wp_unslash($_POST['rc_code'])));
        if ($code !== '') {
            $scanResult = krr_rc_scanner_verify_code($code, true);
        }
    }

    $logs = \KrrGlobalWp\Security::is_authorized_super_admin($uid)
        ? ($wpdb->get_results("SELECT * FROM {$p}krr_report_card_scans ORDER BY id DESC LIMIT 40", ARRAY_A) ?: [])
        : ($wpdb->get_results($wpdb->prepare("SELECT * FROM {$p}krr_report_card_scans WHERE school_id = %d ORDER BY id DESC LIMIT 40", $schoolId), ARRAY_A) ?: []);
    ?>
    <div class="wrap">
      <h1>KRR GLOBAL Report Card Integrity Scanner</h1>
      <p>Run cryptographic SHA-256 snapshot and weighted arithmetic checks (0.35 tolerance) on any published student report card.</p>

      <form method="post" style="background:#fff;border:1px solid #cbd5e1;padding:16px;border-radius:8px;max-width:640px;">
        <?php wp_nonce_field('krr_rc_scanner_verify'); ?>
        <label><strong>Report Card Verification Code</strong><br />
          <input type="text" name="rc_code" value="<?= esc_attr($code); ?>" placeholder="KRR-RC-1-..." class="regular-text" required />
        </label>
        <button type="submit" class="button button-primary">Verify Hash &amp; Arithmetic</button>
      </form>

      <?php if ($scanResult !== null): echo krr_rc_scanner_render_result_html($scanResult); endif; ?>

      <h2 style="margin-top:24px;">Recent Verification Audit Logs</h2>
      <table class="widefat striped">
        <thead><tr><th>Code</th><th>Hash</th><th>Arithmetic</th><th>Stored Avg</th><th>Recomputed Avg</th><th>Verdict</th><th>Scanned At</th></tr></thead>
        <tbody>
          <?php if (empty($logs)): ?>
            <tr><td colspan="7">No report card scans logged yet.</td></tr>
          <?php else: foreach ($logs as $lg): ?>
            <tr>
              <td><code><?= esc_html((string) $lg['verification_code']); ?></code></td>
              <td><?= (int) $lg['hash_match'] === 1 ? 'PASS' : 'FAIL'; ?></td>
              <td><?= (int) $lg['arithmetic_match'] === 1 ? 'PASS' : 'FAIL'; ?></td>
              <td><?= esc_html((string) $lg['stored_average']); ?></td>
              <td><?= esc_html((string) $lg['recomputed_average']); ?></td>
              <td><strong><?= esc_html((string) $lg['verdict']); ?></strong></td>
              <td><?= esc_html((string) $lg['scanned_at']); ?></td>
            </tr>
          <?php endforeach; endif; ?>
        </tbody>
      </table>
    </div>
    <?php
}

add_action('plugins_loaded', static function (): void {
    if (!defined('KRR_GLOBAL_VERSION')) {
        add_action('admin_notices', static function (): void {
            if (!current_user_can('activate_plugins')) {
                return;
            }
            echo '<div class="notice notice-warning"><p><strong>KRR GLOBAL Report Card Scanner:</strong> Requires <em>KRR GLOBAL School Management</em> core plugin.</p></div>';
        });
        return;
    }

    if (get_option('krr_rc_scanner_version') !== KRR_RC_SCANNER_VERSION) {
        krr_rc_scanner_install_tables();
    }

    add_action('admin_menu', static function (): void {
        add_submenu_page(
            'krr-global-dashboard',
            'Report Card Audit',
            'Report Card Audit',
            'krr_manage_school',
            'krr-report-card-audit',
            'krr_rc_scanner_render_admin_page'
        );
    }, 31);

    add_shortcode('krr_report_card_hash_check', static function (): string {
        if (!is_user_logged_in()) {
            return '<p>Sign in as authorized school staff to inspect cryptographic snapshot hashes and arithmetic audits.</p>';
        }
        $code = isset($_GET['rc_code']) ? strtoupper(sanitize_text_field((string) wp_unslash($_GET['rc_code']))) : '';
        $html = '<div class="krr-portal-card"><form method="get"><label>Report Card Verification Code <input type="text" name="rc_code" value="' . esc_attr($code) . '" placeholder="KRR-RC-..." required /></label> <button type="submit" class="krr-btn">Verify Hash &amp; Arithmetic</button></form>';
        if ($code !== '') {
            $res = krr_rc_scanner_verify_code($code, true);
            $html .= krr_rc_scanner_render_result_html($res);
        }
        return $html . '</div>';
    });
});
