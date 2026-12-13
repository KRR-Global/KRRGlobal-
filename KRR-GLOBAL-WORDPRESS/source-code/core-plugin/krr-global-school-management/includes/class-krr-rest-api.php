<?php
declare(strict_types=1);

namespace KrrGlobalWp;

if (!defined('ABSPATH')) {
    exit;
}

final class RestApi
{
    private const NS = 'krr-global/v1';

    public static function init(): void
    {
        add_action('rest_api_init', [self::class, 'register_routes']);
    }

    public static function register_routes(): void
    {
        register_rest_route(self::NS, '/health', [
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'get_health'],
        ]);

        register_rest_route(self::NS, '/public/schools', [
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'get_public_schools'],
        ]);

        register_rest_route(self::NS, '/public/schools/(?P<slug>[a-zA-Z0-9\-]+)', [
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'get_public_school_detail'],
        ]);

        register_rest_route(self::NS, '/public/verify/(?P<code>[A-Za-z0-9\-]+)', [
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'verify_document'],
        ]);

        register_rest_route(self::NS, '/public/school-applications', [
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'submit_saas_application'],
        ]);

        register_rest_route(self::NS, '/public/admissions', [
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'submit_admission'],
        ]);

        register_rest_route(self::NS, '/portal/summary', [
            'methods' => 'GET',
            'permission_callback' => static fn (): bool => is_user_logged_in(),
            'callback' => [self::class, 'get_authenticated_portal_summary'],
        ]);

        register_rest_route(self::NS, '/bursar/submit-proof', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in(),
            'callback' => [self::class, 'submit_payment_proof'],
        ]);

        register_rest_route(self::NS, '/bursar/verify', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in() && (current_user_can('krr_verify_payments') || Security::is_authorized_super_admin()),
            'callback' => [self::class, 'verify_payment'],
        ]);

        register_rest_route(self::NS, '/teacher/marks', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in() && (current_user_can('krr_enter_marks') || Security::is_authorized_super_admin()),
            'callback' => [self::class, 'save_teacher_marks'],
        ]);

        register_rest_route(self::NS, '/teacher/attendance', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in() && (current_user_can('krr_enter_marks') || current_user_can('krr_manage_school') || Security::is_authorized_super_admin()),
            'callback' => [self::class, 'record_attendance'],
        ]);

        register_rest_route(self::NS, '/school/publish-report-card', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in() && (current_user_can('krr_manage_school') || Security::is_authorized_super_admin()),
            'callback' => [self::class, 'publish_report_card'],
        ]);

        register_rest_route(self::NS, '/school/installments', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in() && (current_user_can('krr_manage_school') || current_user_can('krr_verify_payments') || Security::is_authorized_super_admin()),
            'callback' => [self::class, 'create_installment_plan'],
        ]);

        register_rest_route(self::NS, '/school/signatures', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in() && (current_user_can('krr_manage_school') || Security::is_authorized_super_admin()),
            'callback' => [self::class, 'save_admin_signature'],
        ]);

        register_rest_route(self::NS, '/notifications/send-reminders', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in() && (current_user_can('krr_manage_school') || current_user_can('krr_verify_payments') || Security::is_authorized_super_admin()),
            'callback' => [self::class, 'dispatch_fee_reminders'],
        ]);

        register_rest_route(self::NS, '/super-admin/applications/(?P<id>\d+)/approve', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => Security::is_authorized_super_admin(),
            'callback' => [self::class, 'approve_saas_application'],
        ]);

        register_rest_route(self::NS, '/public/platform-content', [
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'get_platform_content'],
        ]);

        register_rest_route(self::NS, '/public/school-applications/track', [
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'track_saas_application'],
        ]);

        register_rest_route(self::NS, '/public/contact', [
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'submit_contact_inquiry'],
        ]);

        register_rest_route(self::NS, '/public/register-parent', [
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'register_parent'],
        ]);

        register_rest_route(self::NS, '/school/marks-review', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in() && (current_user_can('krr_manage_school') || Security::is_authorized_super_admin()),
            'callback' => [self::class, 'review_school_marks'],
        ]);

        register_rest_route(self::NS, '/school/structure', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => is_user_logged_in() && (current_user_can('krr_manage_school') || Security::is_authorized_super_admin()),
            'callback' => [self::class, 'create_school_structure'],
        ]);

        register_rest_route(self::NS, '/portal/leave-requests', [
            'methods' => ['GET', 'POST'],
            'permission_callback' => static fn (): bool => is_user_logged_in(),
            'callback' => [self::class, 'handle_leave_requests'],
        ]);

        register_rest_route(self::NS, '/super-admin/inquiries/update', [
            'methods' => 'POST',
            'permission_callback' => static fn (): bool => Security::is_authorized_super_admin(),
            'callback' => [self::class, 'update_contact_inquiry'],
        ]);

        register_rest_route(self::NS, '/developer/plans', [
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'get_developer_plans'],
        ]);

        register_rest_route(self::NS, '/developer/register', [
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'register_developer_account'],
        ]);

        register_rest_route(self::NS, '/developer/login', [
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'login_developer_account'],
        ]);

        register_rest_route(self::NS, '/developer/orders', [
            'methods' => 'POST',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'create_developer_order'],
        ]);

        register_rest_route(self::NS, '/developer/keys', [
            'methods' => ['GET', 'POST'],
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'manage_developer_keys'],
        ]);

        register_rest_route(self::NS, '/v1/openapi.json', [
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'get_v1_openapi'],
        ]);

        register_rest_route(self::NS, '/v1/schools', [
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'v1_list_schools'],
        ]);

        register_rest_route(self::NS, '/v1/verify/receipt/(?P<code>[A-Za-z0-9\-]+)', [
            'methods' => 'GET',
            'permission_callback' => '__return_true',
            'callback' => [self::class, 'v1_verify_receipt'],
        ]);
    }

    public static function get_health(): \WP_REST_Response
    {
        if (BridgeClient::is_bridge_mode()) {
            $upstream = BridgeClient::health_check();
            return new \WP_REST_Response([
                'ok' => $upstream['ok'],
                'mode' => 'bridge',
                'wordpress_plugin_version' => KRR_GLOBAL_VERSION,
                'upstream' => $upstream['data'] ?? $upstream['error'],
            ], $upstream['ok'] ? 200 : 502);
        }

        global $wpdb;
        $migs = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->prefix}krr_schema_migrations");
        $schools = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->prefix}krr_schools WHERE is_active = 1");
        $privateDir = Installer::ensure_private_storage();

        return new \WP_REST_Response([
            'ok' => true,
            'mode' => 'wordpress_native',
            'wordpress_plugin_version' => KRR_GLOBAL_VERSION,
            'applied_migrations' => $migs,
            'active_schools' => $schools,
            'private_storage_writable' => is_writable($privateDir),
        ], 200);
    }

    public static function get_public_schools(): \WP_REST_Response
    {
        if (BridgeClient::is_bridge_mode()) {
            $res = BridgeClient::fetch_public_schools();
            return new \WP_REST_Response($res['data'] ?? ['schools' => []], $res['status'] ?: 200);
        }

        global $wpdb;
        $schools = $wpdb->get_results(
            "SELECT id, slug, name, short_name, school_type, country, city, currency, slogan, website, subscription_status
             FROM {$wpdb->prefix}krr_schools WHERE is_active = 1 ORDER BY name ASC",
            ARRAY_A
        ) ?: [];

        return new \WP_REST_Response(['schools' => $schools], 200);
    }

    public static function get_public_school_detail(\WP_REST_Request $req): \WP_REST_Response
    {
        $slug = sanitize_title((string) $req['slug']);
        if (BridgeClient::is_bridge_mode()) {
            $res = BridgeClient::fetch_school_profile($slug);
            return new \WP_REST_Response($res['data'] ?? ['error' => 'Not found'], $res['status'] ?: 404);
        }

        global $wpdb;
        $school = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT id, slug, name, short_name, school_type, country, city, currency, address, phone, email, website, slogan, logo_attachment_id
                 FROM {$wpdb->prefix}krr_schools WHERE slug = %s AND is_active = 1 LIMIT 1",
                $slug
            ),
            ARRAY_A
        );
        if (!$school) {
            return new \WP_REST_Response(['error' => 'School not found.'], 404);
        }

        $sid = (int) $school['id'];
        $classes = $wpdb->get_results(
            $wpdb->prepare("SELECT id, name, education_system, pathway_type, stream_or_trade FROM {$wpdb->prefix}krr_classes WHERE school_id = %d AND is_active = 1 ORDER BY level_order ASC, name ASC", $sid),
            ARRAY_A
        ) ?: [];
        $announcements = $wpdb->get_results(
            $wpdb->prepare("SELECT id, title, body, created_at FROM {$wpdb->prefix}krr_announcements WHERE school_id = %d AND is_public = 1 ORDER BY created_at DESC LIMIT 8", $sid),
            ARRAY_A
        ) ?: [];
        $accounts = $wpdb->get_results(
            $wpdb->prepare("SELECT method, account_name, phone_number, instructions FROM {$wpdb->prefix}krr_school_payment_accounts WHERE school_id = %d AND is_active = 1", $sid),
            ARRAY_A
        ) ?: [];
        $events = $wpdb->get_results(
            $wpdb->prepare("SELECT id, title_en, title_fr, event_type, start_date, end_date, location, description FROM {$wpdb->prefix}krr_school_events WHERE school_id = %d AND is_public = 1 ORDER BY start_date ASC LIMIT 12", $sid),
            ARRAY_A
        ) ?: [];
        $trades = $wpdb->get_results(
            $wpdb->prepare("SELECT id, system_code, code, name_en, name_fr, practical_focus FROM {$wpdb->prefix}krr_technical_trades WHERE school_id = %d AND is_active = 1 ORDER BY id ASC", $sid),
            ARRAY_A
        ) ?: [];
        $streams = $wpdb->get_results(
            $wpdb->prepare("SELECT id, system_code, pathway_type, code, name_en, name_fr, exam_board FROM {$wpdb->prefix}krr_education_streams WHERE school_id = %d AND is_active = 1 ORDER BY id ASC", $sid),
            ARRAY_A
        ) ?: [];
        $fees = $wpdb->get_results(
            $wpdb->prepare("SELECT id, category, title, amount, currency, due_date, allow_installments FROM {$wpdb->prefix}krr_fee_structures WHERE school_id = %d ORDER BY id ASC", $sid),
            ARRAY_A
        ) ?: [];
        $subjects = $wpdb->get_results(
            $wpdb->prepare("SELECT id, code, name_en, name_fr, coefficient, has_practical FROM {$wpdb->prefix}krr_subjects WHERE school_id = %d ORDER BY name_en ASC LIMIT 40", $sid),
            ARRAY_A
        ) ?: [];

        return new \WP_REST_Response([
            'school' => $school,
            'classes' => $classes,
            'announcements' => $announcements,
            'payment_accounts' => $accounts,
            'events' => $events,
            'trades' => $trades,
            'streams' => $streams,
            'fees' => $fees,
            'subjects' => $subjects,
        ], 200);
    }

    public static function verify_document(\WP_REST_Request $req): \WP_REST_Response
    {
        $code = strtoupper(trim(sanitize_text_field((string) $req['code'])));
        if (!preg_match('/^[A-Z0-9\-]{4,64}$/', $code)) {
            return new \WP_REST_Response(['verified' => false, 'error' => 'Invalid verification code format.'], 400);
        }

        if (BridgeClient::is_bridge_mode()) {
            $res = BridgeClient::verify_document($code);
            return new \WP_REST_Response($res['data'] ?? ['verified' => false], $res['status'] ?: 200);
        }

        global $wpdb;
        if (str_starts_with($code, 'KRR-RC-')) {
            $rc = $wpdb->get_row(
                $wpdb->prepare(
                    "SELECT r.verification_code, r.term, r.weighted_average, r.subject_count, r.status, r.issued_at,
                            sc.name AS school_name, st.full_name AS student_name, st.student_reg_no
                     FROM {$wpdb->prefix}krr_report_cards r
                     JOIN {$wpdb->prefix}krr_schools sc ON sc.id = r.school_id
                     JOIN {$wpdb->prefix}krr_students st ON st.id = r.student_id
                     WHERE r.verification_code = %s LIMIT 1",
                    $code
                ),
                ARRAY_A
            );
            if (!$rc) {
                return new \WP_REST_Response(['verified' => false, 'error' => 'Report card verification code not found.'], 404);
            }
            return new \WP_REST_Response(['verified' => $rc['status'] === 'VALID', 'reportCard' => $rc], 200);
        }

        $rec = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT r.receipt_number, r.verification_code, r.amount, r.currency, r.payment_method, r.status, r.issued_at,
                        sc.name AS school_name, st.full_name AS student_name, st.student_reg_no
                 FROM {$wpdb->prefix}krr_official_receipts r
                 JOIN {$wpdb->prefix}krr_schools sc ON sc.id = r.school_id
                 JOIN {$wpdb->prefix}krr_students st ON st.id = r.student_id
                 WHERE r.verification_code = %s OR r.receipt_number = %s LIMIT 1",
                $code,
                $code
            ),
            ARRAY_A
        );
        if (!$rec) {
            return new \WP_REST_Response(['verified' => false, 'error' => 'Receipt verification code not found.'], 404);
        }
        return new \WP_REST_Response(['verified' => $rec['status'] === 'ISSUED', 'receipt' => $rec], 200);
    }

    public static function submit_saas_application(\WP_REST_Request $req): \WP_REST_Response
    {
        if (BridgeClient::is_bridge_mode()) {
            $res = BridgeClient::request('POST', '/api/public/school-applications', $req->get_json_params() ?: $req->get_body_params());
            return new \WP_REST_Response($res['data'] ?? ['error' => $res['error']], $res['status'] ?: 200);
        }

        $p = $req->get_json_params() ?: $req->get_body_params();
        $schoolName = sanitize_text_field((string) ($p['school_name'] ?? ''));
        $adminName = sanitize_text_field((string) ($p['admin_name'] ?? ''));
        $adminEmail = sanitize_email((string) ($p['admin_email'] ?? ''));
        $adminPhone = sanitize_text_field((string) ($p['admin_phone'] ?? ''));

        if ($schoolName === '' || $adminName === '' || $adminEmail === '' || $adminPhone === '') {
            return new \WP_REST_Response(['error' => 'School name and administrator name, email, and phone are required.'], 400);
        }

        global $wpdb;
        $rawPassword = (string) ($p['admin_password'] ?? '');
        $passwordHash = strlen($rawPassword) >= 6 ? wp_hash_password($rawPassword) : '';
        $appNo = 'APP-' . gmdate('Y') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $wpdb->insert($wpdb->prefix . 'krr_saas_applications', [
            'application_number' => $appNo,
            'school_name' => $schoolName,
            'school_type' => sanitize_text_field((string) ($p['school_type'] ?? 'Bilingual Secondary')),
            'country' => sanitize_text_field((string) ($p['country'] ?? 'Cameroon')),
            'city' => sanitize_text_field((string) ($p['city'] ?? '')),
            'admin_name' => $adminName,
            'admin_email' => $adminEmail,
            'admin_phone' => $adminPhone,
            'admin_password_hash' => $passwordHash,
            'plan_code' => sanitize_text_field((string) ($p['plan_code'] ?? 'STARTER')),
            'payment_method' => sanitize_text_field((string) ($p['payment_method'] ?? 'MTN_MOMO')),
            'transaction_ref' => strtoupper(sanitize_text_field((string) ($p['transaction_ref'] ?? ''))),
            'amount_submitted' => (float) ($p['amount_submitted'] ?? 0),
            'status' => 'PENDING_REVIEW',
        ]);

        Security::log_audit(null, null, 'saas_application', $appNo, 'SAAS_APPLICATION_SUBMITTED', ['school' => $schoolName]);
        return new \WP_REST_Response(['ok' => true, 'application_number' => $appNo, 'status' => 'PENDING_REVIEW'], 201);
    }

    public static function submit_admission(\WP_REST_Request $req): \WP_REST_Response
    {
        $p = $req->get_json_params() ?: $req->get_body_params();
        $schoolId = absint($p['school_id'] ?? 0);
        if ($schoolId <= 0) {
            return new \WP_REST_Response(['error' => 'Valid school_id is required.'], 400);
        }

        try {
            $res = AcademicsService::submit_admission($schoolId, $p, $_FILES['document'] ?? null);
            return new \WP_REST_Response($res, 201);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function get_authenticated_portal_summary(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $reqSchool = absint($req->get_param('school_id') ?? 0);
        $scope = Security::resolve_school_scope($uid, $reqSchool);
        if (!$scope) {
            return new \WP_REST_Response(['error' => 'No active school assignment found for this account.'], 403);
        }

        return new \WP_REST_Response([
            'user_id' => $uid,
            'school_id' => $scope['school_id'],
            'school_role' => $scope['school_role'],
            'is_super_admin' => Security::is_authorized_super_admin($uid),
        ], 200);
    }

    public static function submit_payment_proof(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || $scope['school_id'] <= 0) {
            return new \WP_REST_Response(['error' => 'School authorization required.'], 403);
        }

        $files = $req->get_file_params();
        $proofFile = $files['proof'] ?? ($_FILES['proof'] ?? null);

        try {
            $res = FinanceService::submit_payment_proof($scope['school_id'], $uid, $p, is_array($proofFile) ? $proofFile : null);
            return new \WP_REST_Response($res, 201);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function verify_payment(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || !in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal', 'bursar', 'accountant'], true)) {
            return new \WP_REST_Response(['error' => 'Authorized bursar or school administrator access required.'], 403);
        }

        try {
            $res = FinanceService::verify_submission(
                $scope['school_id'],
                absint($p['submission_id'] ?? 0),
                $uid,
                (string) ($p['action'] ?? 'CONFIRM'),
                (float) ($p['confirmed_amount'] ?? 0),
                (string) ($p['note'] ?? '')
            );
            return new \WP_REST_Response($res, 200);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function save_teacher_marks(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || !in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal', 'teacher'], true)) {
            return new \WP_REST_Response(['error' => 'Teacher or academic administrator access required.'], 403);
        }

        try {
            $res = AcademicsService::save_teacher_marks(
                $scope['school_id'],
                $uid,
                sanitize_text_field((string) ($p['term'] ?? 'Term 1')),
                absint($p['student_id'] ?? 0),
                absint($p['class_id'] ?? 0),
                absint($p['subject_id'] ?? 0),
                (float) ($p['ca_score'] ?? 0),
                (float) ($p['practical_score'] ?? 0),
                (float) ($p['exam_score'] ?? 0),
                sanitize_text_field((string) ($p['remark'] ?? '')),
                !empty($p['submit_final']),
                (float) ($p['class_test_score'] ?? 0),
                (float) ($p['assignment_score'] ?? 0)
            );
            return new \WP_REST_Response($res, 200);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function approve_saas_application(\WP_REST_Request $req): \WP_REST_Response
    {
        global $wpdb;
        $appId = absint($req['id']);
        $app = $wpdb->get_row(
            $wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_saas_applications WHERE id = %d", $appId),
            ARRAY_A
        );
        if (!$app) {
            return new \WP_REST_Response(['error' => 'Application not found.'], 404);
        }
        if ((string) $app['status'] === 'APPROVED') {
            return new \WP_REST_Response(['error' => 'Application already approved.'], 409);
        }

        $slug = sanitize_title((string) $app['school_name']);
        if ((int) $wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}krr_schools WHERE slug = %s", $slug)) > 0) {
            $slug .= '-' . wp_generate_password(4, false, false);
        }

        $currency = 'XAF';
        $wpdb->insert($wpdb->prefix . 'krr_schools', [
            'slug' => $slug,
            'name' => (string) $app['school_name'],
            'school_type' => (string) $app['school_type'],
            'country' => (string) $app['country'],
            'city' => (string) $app['city'],
            'currency' => $currency,
            'email' => (string) $app['admin_email'],
            'phone' => (string) $app['admin_phone'],
            'subscription_status' => 'ACTIVE',
            'subscription_plan_code' => (string) $app['plan_code'],
            'is_active' => 1,
        ]);
        $schoolId = (int) $wpdb->insert_id;

        // Provision or link WordPress School Admin user
        $adminEmail = sanitize_email((string) $app['admin_email']);
        $adminUser = $adminEmail !== '' ? get_user_by('email', $adminEmail) : false;
        $adminUserId = 0;
        if ($adminUser instanceof \WP_User) {
            $adminUserId = (int) $adminUser->ID;
        } elseif ($adminEmail !== '') {
            $baseLogin = sanitize_user(current(explode('@', $adminEmail)) ?: 'schooladmin', true);
            $login = $baseLogin;
            $suffix = 1;
            while (username_exists($login)) {
                $login = $baseLogin . $suffix;
                $suffix++;
            }
            $tempPass = wp_generate_password(14, true, false);
            $createdUid = wp_create_user($login, $tempPass, $adminEmail);
            if (!is_wp_error($createdUid)) {
                $adminUserId = (int) $createdUid;
                wp_update_user([
                    'ID' => $adminUserId,
                    'display_name' => (string) $app['admin_name'],
                    'role' => 'krr_school_admin',
                ]);
                if (!empty($app['admin_password_hash'])) {
                    $wpdb->update($wpdb->users, ['user_pass' => (string) $app['admin_password_hash']], ['ID' => $adminUserId]);
                } elseif (function_exists('wp_mail')) {
                    @wp_mail(
                        $adminEmail,
                        'KRR GLOBAL School Portal Activated — ' . $app['school_name'],
                        sprintf("Your school %s has been approved.\nPortal Slug: %s\nLogin Email: %s\nTemporary Password: %s", $app['school_name'], $slug, $adminEmail, $tempPass)
                    );
                }
            }
        }

        if ($adminUserId > 0) {
            $wpdb->replace($wpdb->prefix . 'krr_school_memberships', [
                'school_id' => $schoolId,
                'wp_user_id' => $adminUserId,
                'school_role' => 'school_owner',
                'is_active' => 1,
            ]);
        }

        AcademicsService::seed_default_school_structure($schoolId, $currency);

        $wpdb->update($wpdb->prefix . 'krr_saas_applications', [
            'status' => 'APPROVED',
            'created_school_id' => $schoolId,
        ], ['id' => $appId]);

        Security::log_audit($schoolId, get_current_user_id(), 'school', (string) $schoolId, 'SAAS_SCHOOL_APPROVED', ['app' => $app['application_number'], 'admin_user_id' => $adminUserId]);
        return new \WP_REST_Response(['ok' => true, 'school_id' => $schoolId, 'slug' => $slug, 'admin_user_id' => $adminUserId], 201);
    }

    public static function record_attendance(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || !in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal', 'teacher'], true)) {
            return new \WP_REST_Response(['error' => 'Teacher or school administrator access required.'], 403);
        }

        try {
            $res = AcademicsService::record_attendance(
                $scope['school_id'],
                absint($p['student_id'] ?? 0),
                absint($p['class_id'] ?? 0),
                sanitize_text_field((string) ($p['attendance_date'] ?? gmdate('Y-m-d'))),
                sanitize_text_field((string) ($p['status'] ?? 'PRESENT')),
                sanitize_text_field((string) ($p['note'] ?? '')),
                $uid
            );
            return new \WP_REST_Response($res, 200);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function publish_report_card(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || !in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal'], true)) {
            return new \WP_REST_Response(['error' => 'School administrator access required to publish official report cards.'], 403);
        }

        try {
            $res = AcademicsService::publish_student_report_card(
                $scope['school_id'],
                absint($p['student_id'] ?? 0),
                sanitize_text_field((string) ($p['term'] ?? 'Term 1')),
                $uid
            );
            return new \WP_REST_Response($res, 201);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function create_installment_plan(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || !in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal', 'bursar', 'accountant'], true)) {
            return new \WP_REST_Response(['error' => 'School administrator or bursar access required.'], 403);
        }

        try {
            $res = FinanceService::create_installment_plan(
                $scope['school_id'],
                absint($p['fee_structure_id'] ?? 0),
                sanitize_text_field((string) ($p['title'] ?? '')),
                absint($p['installment_count'] ?? 3),
                sanitize_text_field((string) ($p['first_due_date'] ?? gmdate('Y-m-d'))),
                $uid
            );
            return new \WP_REST_Response($res, 201);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function save_admin_signature(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || !in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal'], true)) {
            return new \WP_REST_Response(['error' => 'School administrator access required.'], 403);
        }

        try {
            $sigId = FinanceService::save_admin_signature(
                $scope['school_id'],
                absint($p['wp_user_id'] ?? $uid),
                sanitize_text_field((string) ($p['signer_name'] ?? '')),
                sanitize_text_field((string) ($p['signer_title'] ?? 'Principal / Bursar')),
                absint($p['signature_attachment_id'] ?? 0),
                !isset($p['is_default']) || !empty($p['is_default']),
                $uid
            );
            return new \WP_REST_Response(['ok' => true, 'signature_id' => $sigId], 201);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function dispatch_fee_reminders(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || !in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal', 'bursar', 'accountant'], true)) {
            return new \WP_REST_Response(['error' => 'School administrator or bursar access required.'], 403);
        }

        global $wpdb;
        $sid = $scope['school_id'];
        $channel = strtoupper(sanitize_text_field((string) ($p['channel'] ?? 'EMAIL'))) === 'WHATSAPP' ? 'WHATSAPP' : 'EMAIL';
        $unpaid = $wpdb->get_results(
            $wpdb->prepare(
                "SELECT inv.student_id, inv.title, inv.total_amount, inv.confirmed_paid, inv.currency,
                        st.full_name AS student_name, pa.email AS parent_email, pa.whatsapp_number AS parent_wa, pa.phone AS parent_phone
                 FROM {$wpdb->prefix}krr_student_invoices inv
                 JOIN {$wpdb->prefix}krr_students st ON st.id = inv.student_id
                 LEFT JOIN {$wpdb->prefix}krr_parents pa ON pa.id = st.parent_id
                 WHERE inv.school_id = %d AND inv.status != 'PAID' LIMIT 50",
                $sid
            ),
            ARRAY_A
        ) ?: [];

        $queued = 0;
        foreach ($unpaid as $row) {
            $bal = max(0.0, (float) $row['total_amount'] - (float) $row['confirmed_paid']);
            if ($bal <= 0) {
                continue;
            }
            $recipient = $channel === 'WHATSAPP'
                ? ((string) ($row['parent_wa'] ?: $row['parent_phone']))
                : (string) ($row['parent_email'] ?? '');
            if ($recipient === '') {
                continue;
            }
            $msg = sprintf(
                'Fee reminder for %s (%s): Outstanding balance is %s %s. Submit MTN MoMo / Orange Money proof via your school portal.',
                $row['student_name'],
                $row['title'],
                number_format($bal, 0),
                $row['currency']
            );
            NotificationsService::schedule_reminder($sid, (int) $row['student_id'], $channel, $recipient, 'Tuition Fee Reminder', $msg, current_time('mysql', true));
            $queued++;
        }

        $processed = !empty($p['send_now']) ? NotificationsService::process_due_reminders() : 0;
        return new \WP_REST_Response(['ok' => true, 'queued' => $queued, 'processed' => $processed], 200);
    }

    public static function get_platform_content(): \WP_REST_Response
    {
        global $wpdb;
        $settings = Installer::get_platform_settings();
        $plans = $wpdb->get_results("SELECT * FROM {$wpdb->prefix}krr_saas_plans WHERE is_active = 1 ORDER BY price ASC", ARRAY_A) ?: [];
        $devPlans = $wpdb->get_results("SELECT * FROM {$wpdb->prefix}krr_dev_plans WHERE is_active = 1 ORDER BY price ASC", ARRAY_A) ?: [];

        return new \WP_REST_Response([
            'settings' => $settings,
            'plans' => $plans,
            'developer_plans' => $devPlans,
        ], 200);
    }

    public static function track_saas_application(\WP_REST_Request $req): \WP_REST_Response
    {
        global $wpdb;
        $p = $req->get_json_params() ?: $req->get_body_params();
        $appNo = strtoupper(trim(sanitize_text_field((string) ($p['application_number'] ?? ''))));
        $email = strtolower(trim(sanitize_email((string) ($p['admin_email'] ?? ''))));

        if ($appNo === '' || $email === '') {
            return new \WP_REST_Response(['error' => 'Application reference number and administrator email are required.'], 400);
        }

        $row = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT a.application_number, a.school_name, a.plan_code, a.status, a.info_request_message, a.rejection_reason, a.created_school_id, a.created_at, sc.slug AS school_slug
                 FROM {$wpdb->prefix}krr_saas_applications a
                 LEFT JOIN {$wpdb->prefix}krr_schools sc ON sc.id = a.created_school_id
                 WHERE a.application_number = %s AND LOWER(a.admin_email) = %s LIMIT 1",
                $appNo,
                $email
            ),
            ARRAY_A
        );

        if (!$row) {
            return new \WP_REST_Response(['error' => 'No matching school application found for that reference number and email.'], 404);
        }

        return new \WP_REST_Response(['ok' => true, 'application' => $row], 200);
    }

    public static function submit_contact_inquiry(\WP_REST_Request $req): \WP_REST_Response
    {
        global $wpdb;
        $p = $req->get_json_params() ?: $req->get_body_params();
        $fullName = sanitize_text_field((string) ($p['full_name'] ?? ''));
        $email = sanitize_email((string) ($p['email'] ?? ''));
        $phone = sanitize_text_field((string) ($p['phone'] ?? ''));
        $schoolName = sanitize_text_field((string) ($p['school_name'] ?? ''));
        $inquiryType = strtoupper(sanitize_text_field((string) ($p['inquiry_type'] ?? 'GENERAL_SUPPORT')));
        $subject = sanitize_text_field((string) ($p['subject'] ?? ''));
        $message = sanitize_textarea_field((string) ($p['message'] ?? ''));

        if ($fullName === '' || $email === '' || $subject === '' || $message === '') {
            return new \WP_REST_Response(['error' => 'Full name, email, subject, and message are required.'], 400);
        }

        $ref = 'INQ-' . gmdate('Y') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $wpdb->insert($wpdb->prefix . 'krr_contact_inquiries', [
            'reference_code' => $ref,
            'inquiry_type' => $inquiryType,
            'full_name' => $fullName,
            'email' => $email,
            'phone' => $phone,
            'school_name' => $schoolName,
            'subject' => $subject,
            'message' => $message,
            'status' => 'NEW',
        ]);

        $settings = Installer::get_platform_settings();
        if (!empty($settings['support_email']) && function_exists('wp_mail')) {
            @wp_mail(
                sanitize_email((string) $settings['support_email']),
                '[KRR GLOBAL Inquiry ' . $ref . '] ' . $subject,
                sprintf("From: %s (%s | %s)\nSchool: %s\nType: %s\n\n%s", $fullName, $email, $phone, $schoolName, $inquiryType, $message)
            );
        }

        Security::log_audit(null, null, 'contact_inquiry', $ref, 'INQUIRY_SUBMITTED', ['type' => $inquiryType]);
        return new \WP_REST_Response(['ok' => true, 'reference_code' => $ref, 'status' => 'NEW'], 201);
    }

    public static function register_parent(\WP_REST_Request $req): \WP_REST_Response
    {
        $p = $req->get_json_params() ?: $req->get_body_params();
        $schoolId = absint($p['school_id'] ?? 0);
        try {
            $res = AcademicsService::register_parent_account($schoolId, $p);
            return new \WP_REST_Response($res, 201);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function review_school_marks(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || !in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal'], true)) {
            return new \WP_REST_Response(['error' => 'School administrator authorization required.'], 403);
        }

        try {
            $ids = isset($p['assessment_ids']) && is_array($p['assessment_ids']) ? $p['assessment_ids'] : [absint($p['assessment_id'] ?? 0)];
            $res = AcademicsService::review_marks(
                $scope['school_id'],
                $ids,
                (string) ($p['action'] ?? 'APPROVE'),
                (string) ($p['note'] ?? ''),
                $uid
            );
            return new \WP_REST_Response($res, 200);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function create_school_structure(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($p['school_id'] ?? 0));
        if (!$scope || !in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal'], true)) {
            return new \WP_REST_Response(['error' => 'School administrator authorization required.'], 403);
        }

        try {
            $res = AcademicsService::create_school_structure_item(
                $scope['school_id'],
                (string) ($p['kind'] ?? ''),
                $p,
                $uid
            );
            return new \WP_REST_Response($res, 201);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function handle_leave_requests(\WP_REST_Request $req): \WP_REST_Response
    {
        $uid = get_current_user_id();
        $p = $req->get_json_params() ?: $req->get_body_params();
        $scope = Security::resolve_school_scope($uid, absint($req->get_param('school_id') ?? ($p['school_id'] ?? 0)));
        if (!$scope || $scope['school_id'] <= 0) {
            return new \WP_REST_Response(['error' => 'School authorization required.'], 403);
        }
        $sid = $scope['school_id'];

        global $wpdb;
        if ($req->get_method() === 'GET') {
            $isAdmin = in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal'], true);
            $rows = $isAdmin
                ? ($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_leave_requests WHERE school_id = %d ORDER BY id DESC LIMIT 50", $sid), ARRAY_A) ?: [])
                : ($wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_leave_requests WHERE school_id = %d AND requester_wp_user_id = %d ORDER BY id DESC LIMIT 50", $sid, $uid), ARRAY_A) ?: []);
            return new \WP_REST_Response(['leave_requests' => $rows], 200);
        }

        try {
            if (!empty($p['decision']) && !empty($p['leave_id'])) {
                if (!in_array($scope['school_role'], ['platform_super_admin', 'school_owner', 'principal'], true)) {
                    return new \WP_REST_Response(['error' => 'Administrator access required to review leave requests.'], 403);
                }
                $res = AcademicsService::review_leave_request($sid, absint($p['leave_id']), (string) $p['decision'], (string) ($p['note'] ?? ''), $uid);
                return new \WP_REST_Response($res, 200);
            }
            $res = AcademicsService::submit_leave_request($sid, $uid, $p);
            return new \WP_REST_Response($res, 201);
        } catch (\Throwable $e) {
            return new \WP_REST_Response(['error' => $e->getMessage()], 400);
        }
    }

    public static function update_contact_inquiry(\WP_REST_Request $req): \WP_REST_Response
    {
        global $wpdb;
        $p = $req->get_json_params() ?: $req->get_body_params();
        $id = absint($p['id'] ?? 0);
        $status = strtoupper(sanitize_text_field((string) ($p['status'] ?? 'IN_PROGRESS')));
        if (!in_array($status, ['NEW', 'IN_PROGRESS', 'RESOLVED', 'ARCHIVED'], true) || $id <= 0) {
            return new \WP_REST_Response(['error' => 'Valid inquiry ID and status required.'], 400);
        }

        $wpdb->update($wpdb->prefix . 'krr_contact_inquiries', [
            'status' => $status,
            'admin_notes' => sanitize_textarea_field((string) ($p['admin_notes'] ?? '')),
            'handled_by' => get_current_user_id(),
            'handled_at' => current_time('mysql', true),
        ], ['id' => $id]);

        return new \WP_REST_Response(['ok' => true, 'id' => $id, 'status' => $status], 200);
    }

    public static function get_developer_plans(): \WP_REST_Response
    {
        global $wpdb;
        $plans = $wpdb->get_results("SELECT * FROM {$wpdb->prefix}krr_dev_plans WHERE is_active = 1 ORDER BY price ASC", ARRAY_A) ?: [];
        return new \WP_REST_Response(['plans' => $plans], 200);
    }

    public static function register_developer_account(\WP_REST_Request $req): \WP_REST_Response
    {
        global $wpdb;
        $p = $req->get_json_params() ?: $req->get_body_params();
        $name = sanitize_text_field((string) ($p['full_name'] ?? ''));
        $company = sanitize_text_field((string) ($p['company_name'] ?? ''));
        $email = strtolower(trim(sanitize_email((string) ($p['email'] ?? ''))));
        $password = (string) ($p['password'] ?? '');

        if ($name === '' || $email === '' || strlen($password) < 6) {
            return new \WP_REST_Response(['error' => 'Full name, email, and a password of at least 6 characters are required.'], 400);
        }

        $exists = (int) $wpdb->get_var($wpdb->prepare("SELECT id FROM {$wpdb->prefix}krr_dev_accounts WHERE email = %s LIMIT 1", $email));
        if ($exists > 0) {
            return new \WP_REST_Response(['error' => 'A developer account already exists for this email.'], 409);
        }

        $wpdb->insert($wpdb->prefix . 'krr_dev_accounts', [
            'wp_user_id' => is_user_logged_in() ? get_current_user_id() : 0,
            'full_name' => $name,
            'company_name' => $company,
            'email' => $email,
            'password_hash' => wp_hash_password($password),
            'status' => 'ACTIVE',
        ]);
        $devId = (int) $wpdb->insert_id;

        return new \WP_REST_Response([
            'ok' => true,
            'developer_id' => $devId,
            'email' => $email,
            'full_name' => $name,
        ], 201);
    }

    public static function login_developer_account(\WP_REST_Request $req): \WP_REST_Response
    {
        global $wpdb;
        $p = $req->get_json_params() ?: $req->get_body_params();
        $email = strtolower(trim(sanitize_email((string) ($p['email'] ?? ''))));
        $password = (string) ($p['password'] ?? '');

        $dev = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_dev_accounts WHERE email = %s LIMIT 1", $email), ARRAY_A);
        if (!$dev || !wp_check_password($password, (string) $dev['password_hash'])) {
            return new \WP_REST_Response(['error' => 'Invalid developer email or password.'], 401);
        }

        $orders = $wpdb->get_results($wpdb->prepare("SELECT o.*, pl.code AS plan_code, pl.name AS plan_name FROM {$wpdb->prefix}krr_dev_orders o JOIN {$wpdb->prefix}krr_dev_plans pl ON pl.id = o.plan_id WHERE o.dev_account_id = %d ORDER BY o.id DESC", (int) $dev['id']), ARRAY_A) ?: [];
        $keys = $wpdb->get_results($wpdb->prepare("SELECT id, plan_id, key_name, key_prefix, monthly_limit, requests_this_month, status, last_used_at, created_at FROM {$wpdb->prefix}krr_dev_keys WHERE dev_account_id = %d ORDER BY id DESC", (int) $dev['id']), ARRAY_A) ?: [];

        return new \WP_REST_Response([
            'ok' => true,
            'developer' => [
                'id' => (int) $dev['id'],
                'full_name' => $dev['full_name'],
                'company_name' => $dev['company_name'],
                'email' => $dev['email'],
                'status' => $dev['status'],
            ],
            'orders' => $orders,
            'keys' => $keys,
        ], 200);
    }

    public static function create_developer_order(\WP_REST_Request $req): \WP_REST_Response
    {
        global $wpdb;
        $p = $req->get_json_params() ?: $req->get_body_params();
        $email = strtolower(trim(sanitize_email((string) ($p['email'] ?? ''))));
        $password = (string) ($p['password'] ?? '');
        $planCode = sanitize_text_field((string) ($p['plan_code'] ?? 'DEV_STARTER'));
        $txRef = strtoupper(trim(sanitize_text_field((string) ($p['transaction_ref'] ?? ''))));

        $dev = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_dev_accounts WHERE email = %s LIMIT 1", $email), ARRAY_A);
        if (!$dev || !wp_check_password($password, (string) $dev['password_hash'])) {
            return new \WP_REST_Response(['error' => 'Authenticate with your developer email and password first.'], 401);
        }
        $plan = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_dev_plans WHERE code = %s AND is_active = 1 LIMIT 1", $planCode), ARRAY_A);
        if (!$plan || $txRef === '') {
            return new \WP_REST_Response(['error' => 'Valid developer API plan and Mobile Money transaction reference are required.'], 400);
        }

        $orderRef = 'DEVORD-' . gmdate('Y') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $wpdb->insert($wpdb->prefix . 'krr_dev_orders', [
            'order_ref' => $orderRef,
            'dev_account_id' => (int) $dev['id'],
            'plan_id' => (int) $plan['id'],
            'payment_method' => sanitize_text_field((string) ($p['payment_method'] ?? 'MTN_MOMO')),
            'amount_submitted' => (float) ($p['amount_submitted'] ?? $plan['price']),
            'currency' => (string) $plan['currency'],
            'transaction_ref' => $txRef,
            'sender_number' => sanitize_text_field((string) ($p['sender_number'] ?? '')),
            'status' => 'PENDING_REVIEW',
        ]);

        Security::log_audit(null, null, 'developer_order', $orderRef, 'DEV_ORDER_SUBMITTED', ['plan' => $planCode, 'tx' => $txRef]);
        return new \WP_REST_Response(['ok' => true, 'order_ref' => $orderRef, 'status' => 'PENDING_REVIEW'], 201);
    }

    public static function manage_developer_keys(\WP_REST_Request $req): \WP_REST_Response
    {
        global $wpdb;
        $p = $req->get_json_params() ?: $req->get_body_params();
        $email = strtolower(trim(sanitize_email((string) ($req->get_param('email') ?? ($p['email'] ?? '')))));
        $password = (string) ($req->get_param('password') ?? ($p['password'] ?? ''));

        $dev = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_dev_accounts WHERE email = %s LIMIT 1", $email), ARRAY_A);
        if (!$dev || !wp_check_password($password, (string) $dev['password_hash'])) {
            return new \WP_REST_Response(['error' => 'Invalid developer credentials.'], 401);
        }
        $devId = (int) $dev['id'];

        if ($req->get_method() === 'GET') {
            $keys = $wpdb->get_results($wpdb->prepare("SELECT id, plan_id, key_name, key_prefix, monthly_limit, requests_this_month, status, last_used_at, created_at FROM {$wpdb->prefix}krr_dev_keys WHERE dev_account_id = %d ORDER BY id DESC", $devId), ARRAY_A) ?: [];
            return new \WP_REST_Response(['keys' => $keys], 200);
        }

        // Check confirmed order
        $confirmedOrder = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT o.*, pl.monthly_request_limit, pl.max_keys FROM {$wpdb->prefix}krr_dev_orders o
                 JOIN {$wpdb->prefix}krr_dev_plans pl ON pl.id = o.plan_id
                 WHERE o.dev_account_id = %d AND o.status = 'CONFIRMED' ORDER BY o.id DESC LIMIT 1",
                $devId
            ),
            ARRAY_A
        );
        if (!$confirmedOrder) {
            return new \WP_REST_Response(['error' => 'An approved developer API subscription order is required before generating live API keys.'], 403);
        }

        $activeKeys = (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}krr_dev_keys WHERE dev_account_id = %d AND status = 'ACTIVE'", $devId));
        if ($activeKeys >= (int) $confirmedOrder['max_keys']) {
            return new \WP_REST_Response(['error' => 'Maximum active API keys reached for your current developer plan.'], 400);
        }

        $keyName = sanitize_text_field((string) ($p['key_name'] ?? 'Production Key'));
        $rawKey = 'krr_live_' . bin2hex(random_bytes(20));
        $prefix = substr($rawKey, 0, 16) . '...';
        $hash = hash('sha256', $rawKey);

        $wpdb->insert($wpdb->prefix . 'krr_dev_keys', [
            'dev_account_id' => $devId,
            'plan_id' => (int) $confirmedOrder['plan_id'],
            'key_name' => $keyName,
            'key_prefix' => $prefix,
            'key_hash' => $hash,
            'scopes_json' => wp_json_encode(['schools:read', 'verify:read']),
            'monthly_limit' => (int) $confirmedOrder['monthly_request_limit'],
            'status' => 'ACTIVE',
        ]);

        Security::log_audit(null, null, 'developer_key', (string) $wpdb->insert_id, 'DEV_API_KEY_ISSUED', ['prefix' => $prefix]);
        return new \WP_REST_Response([
            'ok' => true,
            'api_key' => $rawKey,
            'key_prefix' => $prefix,
            'notice' => 'Copy this API key now. For security, it will never be displayed again.',
        ], 201);
    }

    private static function authenticate_developer_api_key(\WP_REST_Request $req, string $endpoint): ?array
    {
        global $wpdb;
        $rawKey = trim((string) $req->get_header('x_api_key'));
        if ($rawKey === '' && isset($_SERVER['HTTP_X_API_KEY'])) {
            $rawKey = trim(sanitize_text_field((string) wp_unslash($_SERVER['HTTP_X_API_KEY'])));
        }
        if ($rawKey === '') {
            return null;
        }

        $hash = hash('sha256', $rawKey);
        $keyRow = $wpdb->get_row(
            $wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_dev_keys WHERE key_hash = %s AND status = 'ACTIVE' LIMIT 1", $hash),
            ARRAY_A
        );
        if (!$keyRow) {
            return null;
        }
        if ((int) $keyRow['requests_this_month'] >= (int) $keyRow['monthly_limit']) {
            return ['quota_exceeded' => true];
        }

        $wpdb->query($wpdb->prepare("UPDATE {$wpdb->prefix}krr_dev_keys SET requests_this_month = requests_this_month + 1, last_used_at = %s WHERE id = %d", current_time('mysql', true), (int) $keyRow['id']));
        $wpdb->insert($wpdb->prefix . 'krr_dev_usage_logs', [
            'dev_key_id' => (int) $keyRow['id'],
            'endpoint' => $endpoint,
            'method' => $req->get_method(),
            'status_code' => 200,
        ]);

        return $keyRow;
    }

    public static function get_v1_openapi(): \WP_REST_Response
    {
        return new \WP_REST_Response([
            'openapi' => '3.0.3',
            'info' => [
                'title' => 'KRR GLOBAL School Management Public & Verification API',
                'version' => '1.0.0',
                'description' => 'Authenticated REST endpoints for reading accredited partner schools and verifying official receipts or report cards.',
            ],
            'servers' => [
                ['url' => untrailingslashit(rest_url(self::NS))],
            ],
            'paths' => [
                '/v1/schools' => ['get' => ['summary' => 'List active partner schools (requires X-API-Key)']],
                '/v1/verify/receipt/{code}' => ['get' => ['summary' => 'Verify official receipt or report card code (requires X-API-Key)']],
            ],
        ], 200);
    }

    public static function v1_list_schools(\WP_REST_Request $req): \WP_REST_Response
    {
        $auth = self::authenticate_developer_api_key($req, '/v1/schools');
        if (!$auth) {
            return new \WP_REST_Response(['error' => 'Valid X-API-Key header required.'], 401);
        }
        if (!empty($auth['quota_exceeded'])) {
            return new \WP_REST_Response(['error' => 'Monthly API request quota exceeded.'], 429);
        }
        return self::get_public_schools();
    }

    public static function v1_verify_receipt(\WP_REST_Request $req): \WP_REST_Response
    {
        $auth = self::authenticate_developer_api_key($req, '/v1/verify/receipt');
        if (!$auth) {
            return new \WP_REST_Response(['error' => 'Valid X-API-Key header required.'], 401);
        }
        if (!empty($auth['quota_exceeded'])) {
            return new \WP_REST_Response(['error' => 'Monthly API request quota exceeded.'], 429);
        }
        return self::verify_document($req);
    }
}
