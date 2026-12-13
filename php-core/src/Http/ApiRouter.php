<?php
declare(strict_types=1);

namespace KrrGlobal\Http;

use KrrGlobal\Core\Auth;
use KrrGlobal\Core\Database;
use KrrGlobal\Core\Env;
use KrrGlobal\Payments\MobileMoneyVerificationService;
use PDO;
use Throwable;

/**
 * KRR GLOBAL — Portable PHP 8.2+ REST API Router
 * Provides full registration, authentication, onboarding, admissions, Mobile Money
 * verification, contact inquiries, and tenant-scoped endpoints for cPanel,
 * InfinityFree, DirectAdmin, Plesk, and Linux VPS hosts.
 */
final class ApiRouter
{
    private const DEFAULT_SUPER_ADMIN_ALLOWLIST = [
        'kreboy603@gmail.com',
        'archinova360@gmail.com',
        'madeccco@gmail.com',
    ];

    public function __construct(
        private readonly array $dbConfig,
        private readonly string $phpCoreRoot
    ) {}

    public function dispatch(string $method, string $uriPath, string $bearerToken): void
    {
        try {
            if ($method === 'GET' && ($uriPath === '/api/health' || $uriPath === '/api/system/health')) {
                $this->handleHealth();
                return;
            }

            if ($method === 'POST' && $uriPath === '/api/cron/reminders') {
                $this->handleCronReminders($bearerToken);
                return;
            }

            $pdo = Database::connect($this->dbConfig);

            // Authentication & Bootstrap Routes
            if ($method === 'GET' && $uriPath === '/api/auth/bootstrap-status') {
                $this->handleBootstrapStatus($pdo);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/auth/setup') {
                $this->handleSetup($pdo);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/auth/login') {
                $this->handleLogin($pdo);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/auth/logout') {
                $this->handleLogout($pdo, $bearerToken);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/auth/me') {
                $user = $this->authenticate($pdo, $bearerToken);
                $school = $this->resolveSchoolContext($pdo, $user);
                $this->json(200, ['user' => $this->publicUser($user), 'school' => $school, 'preferences' => null]);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/auth/register-parent') {
                $this->handleRegisterParent($pdo);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/auth/change-password') {
                $this->handleChangePassword($pdo, $bearerToken);
                return;
            }

            // Public Storefront, Directory, Contact & Verification Routes
            if ($method === 'GET' && $uriPath === '/api/public/saas-portal') {
                $this->handlePublicSaasPortal($pdo);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/public/schools') {
                $this->handlePublicSchools($pdo);
                return;
            }
            if ($method === 'GET' && preg_match('#^/api/public/schools/([A-Za-z0-9\-_]+)$#', $uriPath, $m)) {
                $this->handlePublicSchoolProfile($pdo, $m[1]);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/public/contact') {
                $this->handlePublicContact($pdo);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/public/school-applications') {
                $this->handleCreateSchoolApplication($pdo);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/public/school-applications/track') {
                $this->handleTrackSchoolApplication($pdo);
                return;
            }
            if ($method === 'POST' && preg_match('#^/api/public/school-applications/([A-Za-z0-9\-_]+)/documents$#', $uriPath, $m)) {
                $this->handleUploadApplicationDocument($pdo, $m[1]);
                return;
            }
            if ($method === 'POST' && preg_match('#^/api/public/school-applications/([A-Za-z0-9\-_]+)/payment-proof$#', $uriPath, $m)) {
                $this->handleUploadApplicationProof($pdo, $m[1]);
                return;
            }
            if ($method === 'GET' && preg_match('#^/api/public/verify-receipt/([A-Za-z0-9\-]+)$#', $uriPath, $m)) {
                $this->handleVerifyReceipt($pdo, $m[1]);
                return;
            }
            if ($method === 'GET' && preg_match('#^/api/public/verify-report-card/([A-Za-z0-9\-]+)$#', $uriPath, $m)) {
                $this->handleVerifyReportCard($pdo, $m[1]);
                return;
            }

            // Super Admin SaaS Control Routes
            if ($method === 'GET' && $uriPath === '/api/schools') {
                $user = $this->authenticate($pdo, $bearerToken);
                Auth::requireRole($user, ['platform_super_admin']);
                $rows = $pdo->query('SELECT * FROM schools ORDER BY created_at DESC')->fetchAll();
                $this->json(200, ['schools' => $rows]);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/saas/overview') {
                $user = $this->authenticate($pdo, $bearerToken);
                Auth::requireRole($user, ['platform_super_admin']);
                $this->handleSaasOverview($pdo);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/saas/plans') {
                $user = $this->authenticate($pdo, $bearerToken);
                Auth::requireRole($user, ['platform_super_admin']);
                $plans = $pdo->query('SELECT * FROM saas_subscription_plans ORDER BY sort_order ASC, id ASC')->fetchAll();
                $this->json(200, ['plans' => $plans]);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/saas/applications') {
                $user = $this->authenticate($pdo, $bearerToken);
                Auth::requireRole($user, ['platform_super_admin']);
                $this->handleListSaasApplications($pdo);
                return;
            }
            if ($method === 'POST' && preg_match('#^/api/saas/applications/(\d+)/verify$#', $uriPath, $m)) {
                $user = $this->authenticate($pdo, $bearerToken);
                Auth::requireRole($user, ['platform_super_admin']);
                $this->handleVerifySaasApplication($pdo, $user, (int) $m[1]);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/saas/inquiries') {
                $user = $this->authenticate($pdo, $bearerToken);
                Auth::requireRole($user, ['platform_super_admin']);
                $rows = $pdo->query('SELECT * FROM contact_inquiries ORDER BY created_at DESC LIMIT 200')->fetchAll();
                $this->json(200, ['inquiries' => $rows]);
                return;
            }
            if ($method === 'PATCH' && preg_match('#^/api/saas/inquiries/(\d+)$#', $uriPath, $m)) {
                $user = $this->authenticate($pdo, $bearerToken);
                Auth::requireRole($user, ['platform_super_admin']);
                $this->handleUpdateInquiry($pdo, $user, (int) $m[1]);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/saas/super-admins') {
                $user = $this->authenticate($pdo, $bearerToken);
                Auth::requireRole($user, ['platform_super_admin']);
                $admins = $pdo->query(
                    "SELECT id, full_name, email, phone, is_active, created_at FROM users WHERE role = 'platform_super_admin' ORDER BY id ASC"
                )->fetchAll();
                $this->json(200, ['allowedEmails' => $this->allowedSuperAdminEmails(), 'superAdmins' => $admins]);
                return;
            }

            // Authenticated School Portal Routes (Tenant Scoped)
            if ($method === 'GET' && $uriPath === '/api/school/academics-config') {
                $user = $this->authenticate($pdo, $bearerToken);
                $schoolId = $this->requireSchoolId($user);
                $this->handleSchoolAcademicsConfig($pdo, $schoolId);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/admissions') {
                $user = $this->authenticate($pdo, $bearerToken);
                $schoolId = $this->requireSchoolId($user);
                $this->handleListAdmissions($pdo, $user, $schoolId);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/admissions') {
                $user = $this->authenticate($pdo, $bearerToken);
                $schoolId = $this->requireSchoolId($user);
                $this->handleCreateAdmission($pdo, $user, $schoolId);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/students') {
                $user = $this->authenticate($pdo, $bearerToken);
                $schoolId = $this->requireSchoolId($user);
                $this->handleListStudents($pdo, $user, $schoolId);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/payments/submissions') {
                $user = $this->authenticate($pdo, $bearerToken);
                $schoolId = $this->requireSchoolId($user);
                $this->handleListPaymentSubmissions($pdo, $user, $schoolId);
                return;
            }
            if ($method === 'POST' && $uriPath === '/api/payments/submissions') {
                $user = $this->authenticate($pdo, $bearerToken);
                $schoolId = $this->requireSchoolId($user);
                $this->handleSubmitPaymentProof($pdo, $user, $schoolId);
                return;
            }
            if ($method === 'POST' && preg_match('#^/api/payments/submissions/(\d+)/verify$#', $uriPath, $m)) {
                $user = $this->authenticate($pdo, $bearerToken);
                $schoolId = $this->requireSchoolId($user);
                Auth::requireRole($user, ['platform_super_admin', 'school_owner', 'principal', 'bursar', 'accountant']);
                $this->handleVerifyPaymentSubmission($pdo, $user, $schoolId, (int) $m[1]);
                return;
            }
            if ($method === 'GET' && $uriPath === '/api/teacher/workspace') {
                $user = $this->authenticate($pdo, $bearerToken);
                $schoolId = $this->requireSchoolId($user);
                Auth::requireRole($user, ['teacher', 'principal', 'school_owner', 'platform_super_admin']);
                $this->handleTeacherWorkspace($pdo, $user, $schoolId);
                return;
            }

            $this->json(404, ['error' => 'API endpoint not found on PHP runtime.', 'path' => $uriPath]);
        } catch (Throwable $e) {
            error_log('[KRR PHP API Error] ' . $e->getMessage());
            $this->json(500, ['error' => 'An unexpected server error occurred. Please check server logs.']);
        }
    }

    private function handleHealth(): void
    {
        $dbOk = false;
        $dbMessage = 'Not checked';
        $appliedMigrations = 0;
        try {
            $pdo = Database::connect($this->dbConfig);
            $pdo->query('SELECT 1');
            $dbOk = true;
            $dbMessage = 'PDO connection active (' . ($this->dbConfig['driver'] ?? 'mysql') . ')';
            try {
                $mRow = $pdo->query('SELECT COUNT(*) AS cnt FROM schema_migrations')->fetch();
                $appliedMigrations = (int) ($mRow['cnt'] ?? 0);
            } catch (Throwable) {
                $appliedMigrations = 0;
            }
        } catch (Throwable $e) {
            $dbMessage = 'Database connection failed: ' . $e->getMessage();
        }

        $storageDir = $this->resolveStorageDir();
        $storageWritable = is_dir($storageDir) && is_writable($storageDir);

        $this->json($dbOk ? 200 : 503, [
            'ok' => $dbOk,
            'runtime' => 'php-' . PHP_VERSION,
            'database' => [
                'status' => $dbOk ? 'OPERATIONAL' : 'CONNECTION_FAILED',
                'detail' => $dbMessage,
                'appliedMigrations' => $appliedMigrations,
            ],
            'privateStorage' => ['status' => $storageWritable ? 'OPERATIONAL' : 'NOT_WRITABLE'],
        ]);
    }

    private function handleCronReminders(string $bearerToken): void
    {
        $expectedSecret = Env::get('CRON_SECRET', '');
        if ($expectedSecret === '' || $bearerToken === '' || !hash_equals($expectedSecret, $bearerToken)) {
            $this->json(403, ['error' => 'Unauthorized cron trigger.']);
            return;
        }
        $dueCount = 0;
        try {
            $pdo = Database::connect($this->dbConfig);
            $stmt = $pdo->prepare(
                "SELECT COUNT(*) AS cnt FROM scheduled_reminders WHERE status = 'SCHEDULED' AND scheduled_for <= ?"
            );
            $stmt->execute([gmdate('Y-m-d H:i:s')]);
            $row = $stmt->fetch();
            $dueCount = (int) ($row['cnt'] ?? 0);
        } catch (Throwable) {
            $dueCount = 0;
        }
        $this->json(200, [
            'ok' => true,
            'checkedAt' => date('c'),
            'dueRemindersQueued' => $dueCount,
            'message' => 'Reminder dispatch check executed.',
        ]);
    }

    private function handleBootstrapStatus(PDO $pdo): void
    {
        $allowed = $this->allowedSuperAdminEmails();
        $placeholders = implode(', ', array_fill(0, count($allowed), '?'));
        $stmt = $pdo->prepare(
            "SELECT COUNT(*) AS cnt FROM users WHERE role = 'platform_super_admin' AND is_active = TRUE AND LOWER(email) IN ({$placeholders})"
        );
        $stmt->execute($allowed);
        $claimedCount = (int) (($stmt->fetch()['cnt'] ?? 0));
        $schoolCount = (int) (($pdo->query('SELECT COUNT(*) AS cnt FROM schools WHERE is_active = TRUE')->fetch()['cnt'] ?? 0));

        $this->json(200, [
            'needsSetup' => $claimedCount === 0,
            'hasBootstrapPasscodeEnv' => Env::get('ADMIN_BOOTSTRAP_PASSCODE', '') !== '',
            'publicSchoolCount' => $schoolCount,
        ]);
    }

    private function handleSetup(PDO $pdo): void
    {
        $body = $this->readJsonBody();
        $fullName = trim((string) ($body['fullName'] ?? ''));
        $cleanEmail = strtolower(trim((string) ($body['email'] ?? '')));
        $phone = trim((string) ($body['phone'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $bootstrapPasscode = (string) ($body['bootstrapPasscode'] ?? '');
        $lang = ($body['language'] ?? 'en') === 'fr' ? 'fr' : 'en';

        if ($fullName === '' || !filter_var($cleanEmail, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
            $this->json(400, ['error' => 'Full name, valid email, and password (min 8 chars) are required.']);
            return;
        }

        if (!$this->isAllowedSuperAdminEmail($cleanEmail)) {
            $this->json(403, ['error' => 'This email address is not authorized to claim Platform Super Admin access.']);
            return;
        }

        $configuredPasscode = trim(Env::get('ADMIN_BOOTSTRAP_PASSCODE', ''));
        if ($configuredPasscode !== '' && !hash_equals($configuredPasscode, $bootstrapPasscode)) {
            $this->json(403, ['error' => 'Invalid bootstrap passcode.']);
            return;
        }

        $existsStmt = $pdo->prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1');
        $existsStmt->execute([$cleanEmail]);
        if ($existsStmt->fetch()) {
            $this->json(409, ['error' => 'An account with this email already exists. Please sign in.']);
            return;
        }

        $allowed = $this->allowedSuperAdminEmails();
        $placeholders = implode(', ', array_fill(0, count($allowed), '?'));
        $cntStmt = $pdo->prepare(
            "SELECT COUNT(*) AS cnt FROM users WHERE role = 'platform_super_admin' AND is_active = TRUE AND LOWER(email) IN ({$placeholders})"
        );
        $cntStmt->execute($allowed);
        $alreadyClaimed = ((int) ($cntStmt->fetch()['cnt'] ?? 0)) > 0;
        $passcodeVerified = $configuredPasscode !== '' && hash_equals($configuredPasscode, $bootstrapPasscode);
        if ($alreadyClaimed && !$passcodeVerified) {
            $this->json(403, ['error' => 'Platform administrator is already configured. Please sign in.']);
            return;
        }

        $ins = $pdo->prepare(
            "INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, is_active, created_at)
             VALUES (NULL, ?, ?, ?, ?, 'platform_super_admin', ?, TRUE, ?)"
        );
        $ins->execute([$fullName, $cleanEmail, $phone, Auth::hashPassword($password), $lang, gmdate('Y-m-d H:i:s')]);
        $userId = (int) $pdo->lastInsertId();

        $session = $this->createSession($pdo, $userId);
        $userStmt = $pdo->prepare('SELECT id, school_id, full_name, email, phone, role, language FROM users WHERE id = ?');
        $userStmt->execute([$userId]);
        $user = $userStmt->fetch();

        $this->json(201, ['token' => $session['token'], 'expiresAt' => $session['expiresAt'], 'user' => $user]);
    }

    private function handleLogin(PDO $pdo): void
    {
        $body = $this->readJsonBody();
        $cleanEmail = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');

        if ($cleanEmail === '' || $password === '') {
            $this->json(400, ['error' => 'Email and password are required.']);
            return;
        }

        $stmt = $pdo->prepare('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1');
        $stmt->execute([$cleanEmail]);
        $user = $stmt->fetch();

        if (!$user || !Auth::verifyPassword($password, (string) $user['password_hash'])) {
            $this->json(401, ['error' => 'Invalid email or password.']);
            return;
        }
        if (empty($user['is_active'])) {
            $this->json(403, ['error' => 'This user account has been deactivated.']);
            return;
        }
        if ($user['role'] === 'platform_super_admin' && !$this->isAllowedSuperAdminEmail((string) $user['email'])) {
            $this->json(403, ['error' => 'This email address is not authorized for Platform Super Admin access.']);
            return;
        }

        $session = $this->createSession($pdo, (int) $user['id']);
        $school = null;
        if (!empty($user['school_id'])) {
            $scStmt = $pdo->prepare('SELECT * FROM schools WHERE id = ? LIMIT 1');
            $scStmt->execute([(int) $user['school_id']]);
            $school = $scStmt->fetch() ?: null;
        }

        $this->json(200, [
            'token' => $session['token'],
            'expiresAt' => $session['expiresAt'],
            'user' => $this->publicUser($user),
            'school' => $school,
        ]);
    }

    private function handleLogout(PDO $pdo, string $bearerToken): void
    {
        if ($bearerToken !== '') {
            $hash = hash('sha256', $bearerToken);
            $pdo->prepare('DELETE FROM sessions WHERE token_hash = ?')->execute([$hash]);
        }
        $this->json(200, ['ok' => true]);
    }

    private function handleRegisterParent(PDO $pdo): void
    {
        $body = $this->readJsonBody();
        $schoolId = (int) ($body['schoolId'] ?? 0);
        $fullName = trim((string) ($body['fullName'] ?? ''));
        $cleanEmail = strtolower(trim((string) ($body['email'] ?? '')));
        $phone = trim((string) ($body['phone'] ?? ''));
        $whatsapp = trim((string) ($body['whatsappNumber'] ?? $phone));
        $address = trim((string) ($body['address'] ?? ''));
        $emergency = trim((string) ($body['emergencyContact'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $lang = ($body['language'] ?? 'en') === 'fr' ? 'fr' : 'en';

        if ($schoolId <= 0 || $fullName === '' || !filter_var($cleanEmail, FILTER_VALIDATE_EMAIL) || $phone === '' || strlen($password) < 8) {
            $this->json(400, ['error' => 'School, full name, email, telephone, and password (min 8 chars) are required.']);
            return;
        }

        $scStmt = $pdo->prepare('SELECT * FROM schools WHERE id = ? AND is_active = TRUE LIMIT 1');
        $scStmt->execute([$schoolId]);
        $school = $scStmt->fetch();
        if (!$school) {
            $this->json(404, ['error' => 'Selected school was not found or is inactive.']);
            return;
        }

        $dupStmt = $pdo->prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1');
        $dupStmt->execute([$cleanEmail]);
        if ($dupStmt->fetch()) {
            $this->json(409, ['error' => 'An account with this email already exists.']);
            return;
        }

        $now = gmdate('Y-m-d H:i:s');
        $pdo->beginTransaction();
        try {
            $uStmt = $pdo->prepare(
                "INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, is_active, created_at)
                 VALUES (?, ?, ?, ?, ?, 'parent', ?, TRUE, ?)"
            );
            $uStmt->execute([$schoolId, $fullName, $cleanEmail, $phone, Auth::hashPassword($password), $lang, $now]);
            $uid = (int) $pdo->lastInsertId();

            $pStmt = $pdo->prepare(
                'INSERT INTO parents (school_id, user_id, full_name, email, phone, whatsapp_number, address, emergency_contact, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $pStmt->execute([$schoolId, $uid, $fullName, $cleanEmail, $phone, $whatsapp, $address, $emergency, $now]);

            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }

        $session = $this->createSession($pdo, $uid);
        $uFetch = $pdo->prepare('SELECT id, school_id, full_name, email, phone, role, language FROM users WHERE id = ?');
        $uFetch->execute([$uid]);
        $this->json(201, [
            'token' => $session['token'],
            'expiresAt' => $session['expiresAt'],
            'user' => $uFetch->fetch(),
            'school' => $school,
        ]);
    }

    private function handleChangePassword(PDO $pdo, string $bearerToken): void
    {
        $user = $this->authenticate($pdo, $bearerToken);
        $body = $this->readJsonBody();
        $currentPassword = (string) ($body['currentPassword'] ?? '');
        $newPassword = (string) ($body['newPassword'] ?? '');

        if ($currentPassword === '' || strlen($newPassword) < 8) {
            $this->json(400, ['error' => 'Current password and new password (min 8 chars) are required.']);
            return;
        }
        if (!Auth::verifyPassword($currentPassword, (string) $user['password_hash'])) {
            $this->json(401, ['error' => 'Current password is incorrect.']);
            return;
        }

        $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([
            Auth::hashPassword($newPassword),
            (int) $user['id'],
        ]);
        $pdo->prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?')->execute([
            (int) $user['id'],
            hash('sha256', $bearerToken),
        ]);
        $this->json(200, ['ok' => true]);
    }

    private function handlePublicSaasPortal(PDO $pdo): void
    {
        $row = null;
        try {
            $row = $pdo->query('SELECT * FROM saas_platform_settings WHERE id = 1 LIMIT 1')->fetch() ?: null;
        } catch (Throwable) {
            $row = null;
        }

        $plansRaw = [];
        try {
            $plansRaw = $pdo->query('SELECT * FROM saas_subscription_plans WHERE is_active = TRUE ORDER BY sort_order ASC, id ASC')->fetchAll();
        } catch (Throwable) {
            $plansRaw = [];
        }

        $plans = array_map(static function (array $p): array {
            $p['allowed_modules'] = json_decode((string) ($p['allowed_modules_json'] ?? '{}'), true) ?: [];
            $p['features'] = json_decode((string) ($p['features_json'] ?? '[]'), true) ?: [];
            return $p;
        }, $plansRaw);

        $settings = [
            'platform_name' => $row['platform_name'] ?? 'KRR GLOBAL',
            'platform_tagline_en' => $row['platform_tagline_en'] ?? 'Simplifying Education Administration. Connecting Schools, Parents and Students.',
            'platform_tagline_fr' => $row['platform_tagline_fr'] ?? 'Simplifier l’administration scolaire. Connecter écoles, parents et élèves.',
            'company_legal_name' => $row['company_legal_name'] ?? 'KRR GLOBAL Education Systems',
            'support_email' => $row['support_email'] ?? 'support@krrglobal.com',
            'support_phone' => $row['support_phone'] ?? '+237 600 000 000',
            'company_address' => $row['company_address'] ?? 'Douala, Cameroon',
            'registration_enabled' => isset($row['registration_enabled']) ? (bool) $row['registration_enabled'] : true,
            'default_currency' => $row['default_currency'] ?? 'XAF',
            'default_duration_days' => (int) ($row['default_duration_days'] ?? 365),
            'default_grace_days' => (int) ($row['default_grace_days'] ?? 7),
            'mtn_momo_enabled' => isset($row['mtn_momo_enabled']) ? (bool) $row['mtn_momo_enabled'] : true,
            'mtn_momo_number' => !empty($row['mtn_momo_enabled']) ? ($row['mtn_momo_number'] ?? '+237 670 000 100') : '',
            'mtn_momo_account_name' => !empty($row['mtn_momo_enabled']) ? ($row['mtn_momo_account_name'] ?? 'KRR GLOBAL SaaS Subscriptions') : '',
            'orange_money_enabled' => isset($row['orange_money_enabled']) ? (bool) $row['orange_money_enabled'] : true,
            'orange_money_number' => !empty($row['orange_money_enabled']) ? ($row['orange_money_number'] ?? '+237 690 000 200') : '',
            'orange_money_account_name' => !empty($row['orange_money_enabled']) ? ($row['orange_money_account_name'] ?? 'KRR GLOBAL SaaS Subscriptions') : '',
            'accepted_currencies' => json_decode((string) ($row['accepted_currencies_json'] ?? '["XAF"]'), true) ?: ['XAF'],
            'require_proof_upload' => isset($row['require_proof_upload']) ? (bool) $row['require_proof_upload'] : true,
            'require_transaction_ref' => isset($row['require_transaction_ref']) ? (bool) $row['require_transaction_ref'] : true,
            'features' => json_decode((string) ($row['features_json'] ?? '[]'), true) ?: [],
            'benefits' => json_decode((string) ($row['benefits_json'] ?? '[]'), true) ?: [],
            'onboarding_steps' => json_decode((string) ($row['onboarding_steps_json'] ?? '[]'), true) ?: [],
            'faqs' => json_decode((string) ($row['faqs_json'] ?? '[]'), true) ?: [],
            'visible_sections' => json_decode((string) ($row['visible_sections_json'] ?? '{}'), true) ?: [
                'overview' => true,
                'features' => true,
                'benefits' => true,
                'pricing' => true,
                'onboarding' => true,
                'payment_guide' => true,
                'faq' => true,
                'contact' => true,
                'verify' => true,
                'schools_directory' => false,
            ],
            'seo_title' => $row['seo_title'] ?? 'KRR GLOBAL – School Management SaaS Platform & Mobile Money Billing',
            'seo_meta_description' => $row['seo_meta_description'] ?? 'Multi-tenant school management SaaS platform for admissions, report cards, tuition tracking, MTN MoMo & Orange Money verification.',
            'robots_directive' => $row['robots_directive'] ?? 'index, follow',
            'sitemap_enabled' => isset($row['sitemap_enabled']) ? (bool) $row['sitemap_enabled'] : true,
            'adsense_enabled' => !empty($row['adsense_enabled']),
            'adsense_publisher_id' => !empty($row['adsense_enabled']) ? ($row['adsense_publisher_id'] ?? '') : '',
            'footer_copyright' => $row['footer_copyright'] ?? 'KRR GLOBAL. All rights reserved.',
        ];

        $this->json(200, ['settings' => $settings, 'plans' => $plans]);
    }

    private function handlePublicSchools(PDO $pdo): void
    {
        $schools = $pdo->query(
            'SELECT id, slug, name, slogan, country, currency, city, region, phone, email, website,
                    seo_title, seo_description, is_active, created_at
             FROM schools WHERE is_active = TRUE ORDER BY name ASC'
        )->fetchAll();
        $this->json(200, ['schools' => $schools]);
    }

    private function handlePublicSchoolProfile(PDO $pdo, string $slug): void
    {
        $stmt = $pdo->prepare('SELECT * FROM schools WHERE slug = ? AND is_active = TRUE LIMIT 1');
        $stmt->execute([$slug]);
        $school = $stmt->fetch();
        if (!$school) {
            $this->json(404, ['error' => 'School profile not found.']);
            return;
        }
        $schoolId = (int) $school['id'];

        $announcements = [];
        try {
            $annStmt = $pdo->prepare('SELECT id, title, body, created_at FROM announcements WHERE school_id = ? AND is_public = TRUE ORDER BY created_at DESC LIMIT 8');
            $annStmt->execute([$schoolId]);
            $announcements = $annStmt->fetchAll();
        } catch (Throwable) {
            $announcements = [];
        }

        $classes = [];
        try {
            $clsStmt = $pdo->prepare(
                'SELECT c.* FROM classes c JOIN academic_years ay ON ay.id = c.academic_year_id WHERE c.school_id = ? AND ay.is_current = TRUE ORDER BY c.level_order ASC'
            );
            $clsStmt->execute([$schoolId]);
            $classes = $clsStmt->fetchAll();
        } catch (Throwable) {
            $classes = [];
        }

        $this->json(200, [
            'school' => $school,
            'announcements' => $announcements,
            'events' => [],
            'classes' => $classes,
            'pathways' => [],
            'trades' => [],
            'streams' => [],
            'branding' => [],
            'pages' => [
                [
                    'slug' => 'home',
                    'title_en' => 'Home',
                    'title_fr' => 'Accueil',
                    'body_en' => $school['seo_description'] ?: ('Welcome to ' . $school['name']),
                    'body_fr' => $school['seo_description'] ?: ('Bienvenue à ' . $school['name']),
                    'show_in_nav' => 1,
                    'show_in_footer' => 1,
                    'status' => 'PUBLISHED',
                ],
                [
                    'slug' => 'admissions',
                    'title_en' => 'Admissions',
                    'title_fr' => 'Inscriptions',
                    'body_en' => 'Submit online student admission dossiers and track approval status remotely.',
                    'body_fr' => 'Soumettez les dossiers d’inscription en ligne et suivez leur traitement à distance.',
                    'show_in_nav' => 1,
                    'show_in_footer' => 1,
                    'status' => 'PUBLISHED',
                ],
            ],
            'publishedFeeSchedule' => null,
            'advertising' => ['ads_enabled' => 0, 'adsense_publisher_id' => '', 'placements_json' => '{}'],
        ]);
    }

    private function handlePublicContact(PDO $pdo): void
    {
        $body = $this->readJsonBody();
        $fullName = trim((string) ($body['fullName'] ?? ''));
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $phone = trim((string) ($body['phone'] ?? ''));
        $schoolName = trim((string) ($body['schoolName'] ?? ''));
        $rawType = strtoupper(trim((string) ($body['inquiryType'] ?? 'GENERAL_SUPPORT')));
        $subject = trim((string) ($body['subject'] ?? ''));
        $message = trim((string) ($body['message'] ?? ''));

        if (strlen($fullName) < 2 || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($subject) < 3 || strlen($message) < 10) {
            $this->json(400, ['error' => 'Please provide your full name, valid email address, subject, and a message of at least 10 characters.']);
            return;
        }

        $allowedTypes = ['GENERAL_SUPPORT', 'SCHOOL_ONBOARDING', 'BILLING_MOMO', 'PARENT_HELP', 'DEVELOPER_PARTNERSHIP'];
        $inquiryType = in_array($rawType, $allowedTypes, true) ? $rawType : 'GENERAL_SUPPORT';
        $refCode = 'INQ-' . date('Y') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $now = gmdate('Y-m-d H:i:s');

        $stmt = $pdo->prepare(
            'INSERT INTO contact_inquiries (reference_code, inquiry_type, full_name, email, phone, school_name, subject, message, status, admin_notes, ip_address, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $refCode,
            $inquiryType,
            substr($fullName, 0, 160),
            substr($email, 0, 180),
            substr($phone, 0, 60),
            substr($schoolName, 0, 180),
            substr($subject, 0, 200),
            substr($message, 0, 4000),
            'NEW',
            '',
            substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 64),
            $now,
            $now,
        ]);

        $this->json(201, [
            'ok' => true,
            'id' => (int) $pdo->lastInsertId(),
            'referenceCode' => $refCode,
            'message' => 'Your inquiry has been logged and routed to our support desk.',
        ]);
    }

    private function handleCreateSchoolApplication(PDO $pdo): void
    {
        $body = $this->readJsonBody();
        $planId = (int) ($body['planId'] ?? 0);
        $schoolName = trim((string) ($body['schoolName'] ?? ''));
        $adminFullName = trim((string) ($body['adminFullName'] ?? ''));
        $adminEmail = strtolower(trim((string) ($body['adminEmail'] ?? '')));
        $password = (string) ($body['password'] ?? '');

        if ($planId <= 0 || $schoolName === '' || $adminFullName === '' || !filter_var($adminEmail, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
            $this->json(400, ['error' => 'Plan, school name, administrator name, email, and password (min 8 chars) are required.']);
            return;
        }

        $pStmt = $pdo->prepare('SELECT * FROM saas_subscription_plans WHERE id = ? AND is_active = TRUE LIMIT 1');
        $pStmt->execute([$planId]);
        $plan = $pStmt->fetch();
        if (!$plan) {
            $this->json(400, ['error' => 'Please select an active subscription plan.']);
            return;
        }

        $uDup = $pdo->prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1');
        $uDup->execute([$adminEmail]);
        if ($uDup->fetch()) {
            $this->json(409, ['error' => 'An account with this administrator email already exists. Please sign in instead.']);
            return;
        }

        $appNumber = 'APP-' . date('Y') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $status = !empty($body['saveDraft']) ? 'DRAFT' : 'PENDING_PAYMENT';
        $now = gmdate('Y-m-d H:i:s');

        $ins = $pdo->prepare(
            'INSERT INTO saas_school_applications (
                application_number, plan_id, billing_period, school_name, school_type, registration_number,
                country, city, address, school_phone, school_email, currency,
                admin_full_name, admin_email, admin_phone, admin_password_hash, language, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            $appNumber,
            $planId,
            (string) ($plan['billing_period'] ?? 'ANNUAL'),
            $schoolName,
            trim((string) ($body['schoolType'] ?? 'BILINGUAL_SECONDARY')),
            trim((string) ($body['registrationNumber'] ?? '')),
            trim((string) ($body['country'] ?? 'CM')),
            trim((string) ($body['city'] ?? '')),
            trim((string) ($body['address'] ?? '')),
            trim((string) ($body['schoolPhone'] ?? '')),
            strtolower(trim((string) ($body['schoolEmail'] ?? $adminEmail))),
            strtoupper(substr(trim((string) ($body['currency'] ?? $plan['currency'] ?? 'XAF')), 0, 6)),
            $adminFullName,
            $adminEmail,
            trim((string) ($body['adminPhone'] ?? '')),
            Auth::hashPassword($password),
            ($body['language'] ?? 'en') === 'fr' ? 'fr' : 'en',
            $status,
            $now,
            $now,
        ]);

        $this->json(201, [
            'id' => (int) $pdo->lastInsertId(),
            'applicationNumber' => $appNumber,
            'status' => $status,
            'plan' => $plan,
        ]);
    }

    private function handleTrackSchoolApplication(PDO $pdo): void
    {
        $body = $this->readJsonBody();
        $appNo = strtoupper(trim((string) ($body['applicationNumber'] ?? '')));
        $email = strtolower(trim((string) ($body['adminEmail'] ?? '')));

        $stmt = $pdo->prepare(
            'SELECT a.id, a.application_number, a.school_name, a.status, a.created_at, a.info_request_message, a.rejection_reason,
                    p.name_en AS plan_name, p.price AS plan_price, p.currency AS plan_currency
             FROM saas_school_applications a
             JOIN saas_subscription_plans p ON p.id = a.plan_id
             WHERE a.application_number = ? AND LOWER(a.admin_email) = ? LIMIT 1'
        );
        $stmt->execute([$appNo, $email]);
        $app = $stmt->fetch();
        if (!$app) {
            $this->json(404, ['error' => 'Application not found for the supplied number and administrator email.']);
            return;
        }

        $subStmt = $pdo->prepare(
            'SELECT submission_ref, payment_method, amount_submitted, currency, transaction_ref, status, reviewer_notes, created_at
             FROM saas_payment_submissions WHERE application_id = ? ORDER BY created_at DESC'
        );
        $subStmt->execute([(int) $app['id']]);
        $this->json(200, ['application' => $app, 'submissions' => $subStmt->fetchAll()]);
    }

    private function handleUploadApplicationDocument(PDO $pdo, string $appNo): void
    {
        $email = strtolower(trim((string) ($_POST['adminEmail'] ?? '')));
        $stmt = $pdo->prepare('SELECT id FROM saas_school_applications WHERE application_number = ? AND LOWER(admin_email) = ? LIMIT 1');
        $stmt->execute([strtoupper($appNo), $email]);
        $app = $stmt->fetch();
        if (!$app) {
            $this->json(404, ['error' => 'Application not found.']);
            return;
        }
        if (empty($_FILES['file']['tmp_name'])) {
            $this->json(400, ['error' => 'Supporting document file is required.']);
            return;
        }
        $stored = $this->storeSafeUpload($_FILES['file'], 'saas_proofs');
        $ins = $pdo->prepare(
            'INSERT INTO saas_application_documents (application_id, doc_type, original_filename, stored_filename, mime_type, size_bytes, sha256, uploaded_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            (int) $app['id'],
            trim((string) ($_POST['docType'] ?? 'SUPPORTING_DOC')),
            $stored['originalName'],
            $stored['storedName'],
            $stored['mime'],
            $stored['size'],
            $stored['sha256'],
            gmdate('Y-m-d H:i:s'),
        ]);
        $this->json(201, ['ok' => true, 'id' => (int) $pdo->lastInsertId()]);
    }

    private function handleUploadApplicationProof(PDO $pdo, string $appNo): void
    {
        $email = strtolower(trim((string) ($_POST['adminEmail'] ?? '')));
        $method = strtoupper(trim((string) ($_POST['paymentMethod'] ?? '')));
        $amount = (float) ($_POST['amountSubmitted'] ?? 0);
        $txRef = strtoupper(trim((string) ($_POST['transactionRef'] ?? '')));

        if (!in_array($method, ['MTN_MOMO', 'ORANGE_MONEY'], true) || $amount <= 0 || $txRef === '') {
            $this->json(400, ['error' => 'Payment method, positive amount, and transaction reference are required.']);
            return;
        }

        $stmt = $pdo->prepare('SELECT * FROM saas_school_applications WHERE application_number = ? AND LOWER(admin_email) = ? LIMIT 1');
        $stmt->execute([strtoupper($appNo), $email]);
        $app = $stmt->fetch();
        if (!$app) {
            $this->json(404, ['error' => 'Application not found.']);
            return;
        }

        $dup = $pdo->prepare("SELECT id FROM saas_payment_submissions WHERE payment_method = ? AND UPPER(transaction_ref) = ? AND status != 'REJECTED' LIMIT 1");
        $dup->execute([$method, $txRef]);
        if ($dup->fetch()) {
            $this->json(409, ['error' => 'This Mobile Money transaction reference has already been submitted.']);
            return;
        }

        $stored = ['storedName' => '', 'originalName' => '', 'mime' => '', 'size' => 0, 'sha256' => ''];
        if (!empty($_FILES['proof']['tmp_name'])) {
            $stored = $this->storeSafeUpload($_FILES['proof'], 'saas_proofs');
        }

        $subRef = 'SAAS-PAY-' . strtoupper(bin2hex(random_bytes(4)));
        $now = gmdate('Y-m-d H:i:s');

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                "INSERT INTO saas_payment_submissions (
                    submission_ref, application_id, plan_id, purpose, payment_method, amount_submitted, currency,
                    transaction_ref, payment_date, sender_number, notes,
                    proof_stored_filename, proof_original_filename, proof_mime_type, proof_size_bytes, proof_sha256, status, created_at
                ) VALUES (?, ?, ?, 'NEW_SCHOOL', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW', ?)"
            )->execute([
                $subRef,
                (int) $app['id'],
                (int) $app['plan_id'],
                $method,
                $amount,
                (string) ($app['currency'] ?? 'XAF'),
                $txRef,
                trim((string) ($_POST['paymentDate'] ?? date('Y-m-d'))),
                trim((string) ($_POST['senderNumber'] ?? '')),
                trim((string) ($_POST['notes'] ?? '')),
                $stored['storedName'],
                $stored['originalName'],
                $stored['mime'],
                $stored['size'],
                $stored['sha256'],
                $now,
            ]);

            $pdo->prepare("UPDATE saas_school_applications SET status = 'PAYMENT_UNDER_REVIEW', updated_at = ? WHERE id = ?")
                ->execute([$now, (int) $app['id']]);
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }

        $this->json(201, ['submissionRef' => $subRef, 'status' => 'PAYMENT_UNDER_REVIEW']);
    }

    private function handleVerifyReceipt(PDO $pdo, string $rawCode): void
    {
        $code = strtoupper(trim($rawCode));
        $stmt = $pdo->prepare(
            'SELECT r.receipt_number, r.verification_code, r.amount, r.currency, r.status, r.issued_at,
                    sc.name AS school_name, st.full_name AS student_name, st.student_reg_no
             FROM official_receipts r
             JOIN schools sc ON sc.id = r.school_id
             JOIN students st ON st.id = r.student_id
             WHERE r.verification_code = ? OR r.receipt_number = ?
             LIMIT 1'
        );
        $stmt->execute([$code, $code]);
        $row = $stmt->fetch();
        if (!$row) {
            $this->json(404, ['verified' => false, 'error' => 'Receipt verification code not found.']);
            return;
        }
        $this->json(200, ['verified' => $row['status'] === 'ISSUED', 'receipt' => $row]);
    }

    private function handleVerifyReportCard(PDO $pdo, string $rawCode): void
    {
        $code = strtoupper(trim($rawCode));
        $stmt = $pdo->prepare(
            'SELECT rcr.verification_code, rcr.term, rcr.weighted_average, rcr.total_coefficient,
                    rcr.subject_count, rcr.snapshot_hash, rcr.document_sha256, rcr.status,
                    rcr.revoked_reason, rcr.issued_at, rcr.school_id,
                    sc.name AS school_name, sc.slug AS school_slug,
                    st.full_name AS student_name, st.student_reg_no
             FROM report_card_records rcr
             JOIN schools sc ON sc.id = rcr.school_id
             JOIN students st ON st.id = rcr.student_id
             WHERE rcr.verification_code = ?
             LIMIT 1'
        );
        $stmt->execute([$code]);
        $row = $stmt->fetch();
        if (!$row) {
            $this->json(404, ['verified' => false, 'error' => 'Report card verification code not found in official ledger.']);
            return;
        }
        $cfgStmt = $pdo->prepare('SELECT allow_public_qr_verification FROM report_card_scanner_configs WHERE school_id = ?');
        $cfgStmt->execute([(int) $row['school_id']]);
        $cfg = $cfgStmt->fetch();
        if ($cfg && empty($cfg['allow_public_qr_verification'])) {
            $this->json(403, ['verified' => false, 'error' => 'Public report card verification is restricted by this school.']);
            return;
        }
        $this->json(200, ['verified' => $row['status'] === 'VALID', 'reportCard' => $row]);
    }

    private function handleSaasOverview(PDO $pdo): void
    {
        $schoolsTotal = (int) ($pdo->query('SELECT COUNT(*) AS cnt FROM schools')->fetch()['cnt'] ?? 0);
        $activeSchools = (int) ($pdo->query('SELECT COUNT(*) AS cnt FROM schools WHERE is_active = TRUE')->fetch()['cnt'] ?? 0);
        $pendingApps = (int) ($pdo->query("SELECT COUNT(*) AS cnt FROM saas_school_applications WHERE status IN ('PENDING_PAYMENT','PAYMENT_UNDER_REVIEW','ADDITIONAL_INFO_REQUIRED')")->fetch()['cnt'] ?? 0);
        $pendingProofs = (int) ($pdo->query("SELECT COUNT(*) AS cnt FROM saas_payment_submissions WHERE status = 'PENDING_REVIEW'")->fetch()['cnt'] ?? 0);
        $totalSaasRevenue = (float) ($pdo->query("SELECT COALESCE(SUM(COALESCE(confirmed_amount, amount_submitted)), 0) AS total FROM saas_payment_submissions WHERE status = 'APPROVED'")->fetch()['total'] ?? 0);

        $this->json(200, [
            'schoolsTotal' => $schoolsTotal,
            'activeSchools' => $activeSchools,
            'expiredSchools' => 0,
            'suspendedSchools' => max(0, $schoolsTotal - $activeSchools),
            'pendingApps' => $pendingApps,
            'pendingProofs' => $pendingProofs,
            'totalSaasRevenue' => $totalSaasRevenue,
        ]);
    }

    private function handleListSaasApplications(PDO $pdo): void
    {
        $status = strtoupper(trim((string) ($_GET['status'] ?? '')));
        if ($status !== '') {
            $stmt = $pdo->prepare('SELECT * FROM saas_school_applications WHERE status = ? ORDER BY created_at DESC LIMIT 200');
            $stmt->execute([$status]);
            $apps = $stmt->fetchAll();
        } else {
            $apps = $pdo->query('SELECT * FROM saas_school_applications ORDER BY created_at DESC LIMIT 200')->fetchAll();
        }
        $renewals = $pdo->query("SELECT * FROM saas_payment_submissions WHERE purpose != 'NEW_SCHOOL' ORDER BY created_at DESC LIMIT 100")->fetchAll();
        $this->json(200, ['applications' => $apps, 'renewalPayments' => $renewals]);
    }

    private function handleVerifySaasApplication(PDO $pdo, array $actor, int $appId): void
    {
        $body = $this->readJsonBody();
        $action = strtoupper(trim((string) ($body['action'] ?? '')));
        $note = trim((string) ($body['reasonOrNote'] ?? ''));

        $stmt = $pdo->prepare('SELECT * FROM saas_school_applications WHERE id = ? LIMIT 1');
        $stmt->execute([$appId]);
        $app = $stmt->fetch();
        if (!$app) {
            $this->json(404, ['error' => 'Application not found.']);
            return;
        }

        $now = gmdate('Y-m-d H:i:s');
        if ($action === 'REJECT') {
            $pdo->prepare("UPDATE saas_school_applications SET status = 'PAYMENT_REJECTED', rejection_reason = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?")
                ->execute([$note, (int) $actor['id'], $now, $now, $appId]);
            $this->json(200, ['ok' => true, 'status' => 'PAYMENT_REJECTED']);
            return;
        }
        if ($action === 'REQUEST_INFO') {
            $pdo->prepare("UPDATE saas_school_applications SET status = 'ADDITIONAL_INFO_REQUIRED', info_request_message = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?")
                ->execute([$note, (int) $actor['id'], $now, $now, $appId]);
            $this->json(200, ['ok' => true, 'status' => 'ADDITIONAL_INFO_REQUIRED']);
            return;
        }
        if ($action !== 'CONFIRM') {
            $this->json(400, ['error' => 'Action must be CONFIRM, REJECT, or REQUEST_INFO.']);
            return;
        }

        $slugBase = preg_replace('/[^a-z0-9]+/', '-', strtolower((string) $app['school_name']));
        $slug = trim((string) $slugBase, '-') ?: 'school-' . $appId;

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                "INSERT INTO schools (slug, name, country, currency, city, phone, email, subscription_status, is_active, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', TRUE, ?)"
            )->execute([
                $slug . '-' . $appId,
                $app['school_name'],
                $app['country'],
                $app['currency'],
                $app['city'],
                $app['school_phone'],
                $app['school_email'] ?: $app['admin_email'],
                $now,
            ]);
            $schoolId = (int) $pdo->lastInsertId();

            $pdo->prepare(
                "INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, is_active, created_at)
                 VALUES (?, ?, ?, ?, ?, 'school_owner', ?, TRUE, ?)"
            )->execute([
                $schoolId,
                $app['admin_full_name'],
                $app['admin_email'],
                $app['admin_phone'],
                $app['admin_password_hash'],
                $app['language'] === 'fr' ? 'fr' : 'en',
                $now,
            ]);

            $pdo->prepare(
                "UPDATE saas_school_applications SET status = 'ACTIVE', assigned_school_id = ?, reviewed_by = ?, reviewed_at = ?, activated_at = ?, updated_at = ? WHERE id = ?"
            )->execute([$schoolId, (int) $actor['id'], $now, $now, $now, $appId]);

            $pdo->prepare("UPDATE saas_payment_submissions SET status = 'APPROVED', verified_by = ?, verified_at = ? WHERE application_id = ? AND status = 'PENDING_REVIEW'")
                ->execute([(int) $actor['id'], $now, $appId]);

            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }

        $this->json(200, ['ok' => true, 'status' => 'ACTIVE', 'schoolId' => $schoolId]);
    }

    private function handleUpdateInquiry(PDO $pdo, array $actor, int $inquiryId): void
    {
        $body = $this->readJsonBody();
        $status = strtoupper(trim((string) ($body['status'] ?? '')));
        $notes = $body['adminNotes'] ?? null;
        if ($status !== '' && !in_array($status, ['NEW', 'IN_PROGRESS', 'RESOLVED', 'ARCHIVED'], true)) {
            $this->json(400, ['error' => 'Invalid inquiry status.']);
            return;
        }
        $now = gmdate('Y-m-d H:i:s');
        $pdo->prepare(
            'UPDATE contact_inquiries SET status = COALESCE(NULLIF(?, \'\'), status), admin_notes = COALESCE(?, admin_notes), handled_by = ?, handled_at = ?, updated_at = ? WHERE id = ?'
        )->execute([$status, $notes !== null ? (string) $notes : null, (int) $actor['id'], $now, $now, $inquiryId]);

        $stmt = $pdo->prepare('SELECT * FROM contact_inquiries WHERE id = ?');
        $stmt->execute([$inquiryId]);
        $this->json(200, ['inquiry' => $stmt->fetch()]);
    }

    private function handleSchoolAcademicsConfig(PDO $pdo, int $schoolId): void
    {
        $years = $pdo->prepare('SELECT * FROM academic_years WHERE school_id = ? ORDER BY start_date DESC');
        $years->execute([$schoolId]);
        $classes = $pdo->prepare('SELECT * FROM classes WHERE school_id = ? ORDER BY level_order ASC');
        $classes->execute([$schoolId]);
        $this->json(200, [
            'academicYears' => $years->fetchAll(),
            'classes' => $classes->fetchAll(),
            'subjects' => [],
            'trades' => [],
            'streams' => [],
            'feeStructures' => [],
            'announcements' => [],
        ]);
    }

    private function handleListAdmissions(PDO $pdo, array $user, int $schoolId): void
    {
        if ($user['role'] === 'parent') {
            $pStmt = $pdo->prepare('SELECT id FROM parents WHERE school_id = ? AND user_id = ? LIMIT 1');
            $pStmt->execute([$schoolId, (int) $user['id']]);
            $parent = $pStmt->fetch();
            if (!$parent) {
                $this->json(200, ['admissions' => []]);
                return;
            }
            $stmt = $pdo->prepare('SELECT * FROM admissions WHERE school_id = ? AND parent_id = ? ORDER BY created_at DESC');
            $stmt->execute([$schoolId, (int) $parent['id']]);
            $this->json(200, ['admissions' => $stmt->fetchAll()]);
            return;
        }

        Auth::requireRole($user, ['platform_super_admin', 'school_owner', 'principal', 'admissions_officer']);
        $stmt = $pdo->prepare('SELECT * FROM admissions WHERE school_id = ? ORDER BY created_at DESC');
        $stmt->execute([$schoolId]);
        $this->json(200, ['admissions' => $stmt->fetchAll()]);
    }

    private function handleCreateAdmission(PDO $pdo, array $user, int $schoolId): void
    {
        $body = $this->readJsonBody();
        $studentName = trim((string) ($body['studentFullName'] ?? ''));
        if ($studentName === '') {
            $this->json(400, ['error' => 'Student full name is required.']);
            return;
        }

        $pStmt = $pdo->prepare('SELECT id FROM parents WHERE school_id = ? AND user_id = ? LIMIT 1');
        $pStmt->execute([$schoolId, (int) $user['id']]);
        $parent = $pStmt->fetch();
        $parentId = $parent ? (int) $parent['id'] : (int) ($body['parentId'] ?? 0);
        if ($parentId <= 0) {
            $this->json(400, ['error' => 'Parent profile not found for this school.']);
            return;
        }

        $appNum = 'ADM-' . $schoolId . '-' . date('Y') . '-' . strtoupper(bin2hex(random_bytes(3)));
        $status = !empty($body['submitNow']) ? 'SUBMITTED' : 'DRAFT';
        $now = gmdate('Y-m-d H:i:s');

        $ins = $pdo->prepare(
            'INSERT INTO admissions (school_id, parent_id, application_number, status, student_full_name, date_of_birth, gender, nationality, requested_class_id, history_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            $schoolId,
            $parentId,
            $appNum,
            $status,
            $studentName,
            !empty($body['dateOfBirth']) ? trim((string) $body['dateOfBirth']) : null,
            trim((string) ($body['gender'] ?? '')),
            trim((string) ($body['nationality'] ?? '')),
            !empty($body['requestedClassId']) ? (int) $body['requestedClassId'] : null,
            json_encode([['status' => $status, 'at' => $now]]),
            $now,
            $now,
        ]);

        $this->json(201, ['id' => (int) $pdo->lastInsertId(), 'applicationNumber' => $appNum, 'status' => $status]);
    }

    private function handleListStudents(PDO $pdo, array $user, int $schoolId): void
    {
        if ($user['role'] === 'student') {
            $stmt = $pdo->prepare('SELECT * FROM students WHERE school_id = ? AND user_id = ?');
            $stmt->execute([$schoolId, (int) $user['id']]);
            $this->json(200, ['students' => $stmt->fetchAll()]);
            return;
        }
        if ($user['role'] === 'parent') {
            $stmt = $pdo->prepare(
                'SELECT st.* FROM students st JOIN parents p ON p.id = st.parent_id WHERE st.school_id = ? AND p.user_id = ?'
            );
            $stmt->execute([$schoolId, (int) $user['id']]);
            $this->json(200, ['students' => $stmt->fetchAll()]);
            return;
        }

        $stmt = $pdo->prepare('SELECT * FROM students WHERE school_id = ? ORDER BY created_at DESC');
        $stmt->execute([$schoolId]);
        $this->json(200, ['students' => $stmt->fetchAll()]);
    }

    private function handleListPaymentSubmissions(PDO $pdo, array $user, int $schoolId): void
    {
        if ($user['role'] === 'parent') {
            $stmt = $pdo->prepare(
                'SELECT ps.* FROM payment_submissions ps JOIN parents p ON p.id = ps.parent_id WHERE ps.school_id = ? AND p.user_id = ? ORDER BY ps.created_at DESC'
            );
            $stmt->execute([$schoolId, (int) $user['id']]);
            $this->json(200, ['submissions' => $stmt->fetchAll()]);
            return;
        }

        Auth::requireRole($user, ['platform_super_admin', 'school_owner', 'principal', 'bursar', 'accountant']);
        $stmt = $pdo->prepare('SELECT * FROM payment_submissions WHERE school_id = ? ORDER BY created_at DESC');
        $stmt->execute([$schoolId]);
        $this->json(200, ['submissions' => $stmt->fetchAll()]);
    }

    private function handleSubmitPaymentProof(PDO $pdo, array $user, int $schoolId): void
    {
        if (empty($_FILES['proof']['tmp_name'])) {
            $this->json(400, ['error' => 'Payment proof screenshot or PDF is required.']);
            return;
        }
        $pStmt = $pdo->prepare('SELECT id FROM parents WHERE school_id = ? AND user_id = ? LIMIT 1');
        $pStmt->execute([$schoolId, (int) $user['id']]);
        $parent = $pStmt->fetch();
        $payload = [
            'payment_method' => strtoupper(trim((string) ($_POST['paymentMethod'] ?? ''))),
            'student_id' => (int) ($_POST['studentId'] ?? 0),
            'invoice_id' => (int) ($_POST['invoiceId'] ?? 0),
            'installment_schedule_id' => !empty($_POST['installmentScheduleId']) ? (int) $_POST['installmentScheduleId'] : null,
            'parent_id' => $parent ? (int) $parent['id'] : (int) ($_POST['parentId'] ?? 0),
            'amount_submitted' => (float) ($_POST['amountSubmitted'] ?? 0),
            'sender_number' => trim((string) ($_POST['senderNumber'] ?? '')),
            'transaction_ref' => strtoupper(trim((string) ($_POST['transactionRef'] ?? ''))),
            'transaction_date' => trim((string) ($_POST['transactionDate'] ?? date('Y-m-d'))),
        ];

        $svc = new MobileMoneyVerificationService($pdo);
        $res = $svc->submitProof($schoolId, (int) $user['id'], $payload, $_FILES['proof']);
        $this->json(201, $res);
    }

    private function handleVerifyPaymentSubmission(PDO $pdo, array $user, int $schoolId, int $submissionId): void
    {
        $body = $this->readJsonBody();
        $action = strtoupper(trim((string) ($body['action'] ?? '')));
        if ($action !== 'CONFIRM') {
            $this->json(400, ['error' => 'Only CONFIRM is supported in this PHP endpoint.']);
            return;
        }
        $confirmedAmount = (float) ($body['confirmedAmount'] ?? 0);
        if ($confirmedAmount <= 0) {
            $this->json(400, ['error' => 'Confirmed amount must be greater than zero.']);
            return;
        }

        $svc = new MobileMoneyVerificationService($pdo);
        $res = $svc->confirmPayment($schoolId, $submissionId, (int) $user['id'], $confirmedAmount);
        $this->json(200, $res);
    }

    private function handleTeacherWorkspace(PDO $pdo, array $user, int $schoolId): void
    {
        $stmt = $pdo->prepare(
            'SELECT ta.*, c.name AS class_name, s.name AS subject_name
             FROM teacher_assignments ta
             JOIN classes c ON c.id = ta.class_id
             JOIN subjects s ON s.id = ta.subject_id
             WHERE ta.school_id = ? AND ta.teacher_user_id = ?'
        );
        $stmt->execute([$schoolId, (int) $user['id']]);
        $this->json(200, ['assignments' => $stmt->fetchAll()]);
    }

    private function authenticate(PDO $pdo, string $bearerToken): array
    {
        if ($bearerToken === '') {
            $this->json(401, ['error' => 'Authentication required.']);
            exit;
        }
        $stmt = $pdo->prepare(
            'SELECT u.*, s.expires_at
             FROM sessions s
             JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ? LIMIT 1'
        );
        $stmt->execute([hash('sha256', $bearerToken)]);
        $row = $stmt->fetch();

        if (!$row || empty($row['is_active'])) {
            $this->json(401, ['error' => 'Session expired or inactive.']);
            exit;
        }
        if (strtotime((string) $row['expires_at']) < time()) {
            $pdo->prepare('DELETE FROM sessions WHERE token_hash = ?')->execute([hash('sha256', $bearerToken)]);
            $this->json(401, ['error' => 'Session expired. Please sign in again.']);
            exit;
        }
        if ($row['role'] === 'platform_super_admin' && !$this->isAllowedSuperAdminEmail((string) $row['email'])) {
            $this->json(403, ['error' => 'This account is not authorized for Platform Super Admin access.']);
            exit;
        }
        return $row;
    }

    private function requireSchoolId(array $user): int
    {
        if (($user['role'] ?? '') === 'platform_super_admin') {
            $hdr = (int) ($_SERVER['HTTP_X_SCHOOL_ID'] ?? ($_GET['schoolId'] ?? ($user['school_id'] ?? 0)));
            if ($hdr > 0) {
                return Auth::enforceTenantScope($user, $hdr);
            }
        }
        $sid = (int) ($user['school_id'] ?? 0);
        if ($sid <= 0) {
            $this->json(400, ['error' => 'Active school tenant context is required.']);
            exit;
        }
        return Auth::enforceTenantScope($user, $sid);
    }

    private function resolveSchoolContext(PDO $pdo, array $user): ?array
    {
        $sid = (int) ($user['school_id'] ?? 0);
        if ($user['role'] === 'platform_super_admin' && !empty($_SERVER['HTTP_X_SCHOOL_ID'])) {
            $sid = (int) $_SERVER['HTTP_X_SCHOOL_ID'];
        }
        if ($sid <= 0) {
            return null;
        }
        $stmt = $pdo->prepare('SELECT * FROM schools WHERE id = ? LIMIT 1');
        $stmt->execute([$sid]);
        return $stmt->fetch() ?: null;
    }

    private function createSession(PDO $pdo, int $userId): array
    {
        $token = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $token);
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 7 * 86400);
        $ip = substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 64);
        $ua = substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250);

        $stmt = $pdo->prepare(
            'INSERT INTO sessions (token_hash, user_id, expires_at, ip_address, user_agent, created_at)
             VALUES (?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([$tokenHash, $userId, $expiresAt, $ip, $ua, gmdate('Y-m-d H:i:s')]);
        return ['token' => $token, 'expiresAt' => $expiresAt];
    }

    private function allowedSuperAdminEmails(): array
    {
        $raw = trim(Env::get('SUPER_ADMIN_ALLOWLIST_EMAILS', ''));
        if ($raw === '') {
            return self::DEFAULT_SUPER_ADMIN_ALLOWLIST;
        }
        $parsed = array_values(array_filter(array_map(static fn (string $e): string => strtolower(trim($e)), explode(',', $raw))));
        return count($parsed) > 0 ? $parsed : self::DEFAULT_SUPER_ADMIN_ALLOWLIST;
    }

    private function isAllowedSuperAdminEmail(string $email): bool
    {
        return in_array(strtolower(trim($email)), $this->allowedSuperAdminEmails(), true);
    }

    private function publicUser(array $user): array
    {
        return [
            'id' => (int) $user['id'],
            'school_id' => $user['school_id'] !== null ? (int) $user['school_id'] : null,
            'full_name' => $user['full_name'],
            'email' => $user['email'],
            'phone' => $user['phone'] ?? '',
            'role' => $user['role'],
            'language' => $user['language'] ?? 'en',
        ];
    }

    private function resolveStorageDir(): string
    {
        $dir = $this->phpCoreRoot . '/private_storage';
        if (!is_dir($dir) && is_dir(dirname($this->phpCoreRoot) . '/private_storage')) {
            $dir = dirname($this->phpCoreRoot) . '/private_storage';
        }
        return $dir;
    }

    private function storeSafeUpload(array $file, string $subDir): array
    {
        $tmp = (string) ($file['tmp_name'] ?? '');
        $size = (int) ($file['size'] ?? 0);
        if ($tmp === '' || !is_uploaded_file($tmp) || $size <= 0 || $size > 10 * 1024 * 1024) {
            throw new \RuntimeException('Uploaded file must be between 1 byte and 10 MB.');
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = (string) $finfo->file($tmp);
        $allowed = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'application/pdf' => 'pdf'];
        if (!isset($allowed[$mime])) {
            throw new \RuntimeException('Only JPG, PNG, and PDF files are permitted.');
        }

        $targetDir = $this->resolveStorageDir() . '/' . $subDir;
        if (!is_dir($targetDir)) {
            mkdir($targetDir, 0750, true);
        }
        $storedName = 'upload_' . bin2hex(random_bytes(16)) . '.' . $allowed[$mime];
        $dest = $targetDir . '/' . $storedName;
        if (!move_uploaded_file($tmp, $dest)) {
            throw new \RuntimeException('Failed to store uploaded file securely.');
        }

        return [
            'storedName' => $storedName,
            'originalName' => basename((string) ($file['name'] ?? $storedName)),
            'mime' => $mime,
            'size' => $size,
            'sha256' => hash_file('sha256', $dest) ?: '',
        ];
    }

    private function readJsonBody(): array
    {
        $raw = file_get_contents('php://input');
        if (!is_string($raw) || trim($raw) === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    private function json(int $status, array $payload): void
    {
        http_response_code($status);
        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }
}
