<?php
declare(strict_types=1);

namespace KrrGlobalWp;

if (!defined('ABSPATH')) {
    exit;
}

/**
 * Academic configuration, Anglophone/Francophone/Technical structures,
 * online admissions, teacher marks workflow, report cards, and attendance.
 */
final class AcademicsService
{
    public static function submit_admission(int $schoolId, array $payload, ?array $docFile = null): array
    {
        global $wpdb;
        $studentName = sanitize_text_field((string) ($payload['student_name'] ?? ''));
        $parentName = sanitize_text_field((string) ($payload['parent_name'] ?? ''));
        $parentEmail = sanitize_email((string) ($payload['parent_email'] ?? ''));
        $parentPhone = sanitize_text_field((string) ($payload['parent_phone'] ?? ''));
        $dob = sanitize_text_field((string) ($payload['dob'] ?? ''));

        if ($studentName === '' || $parentName === '' || $parentEmail === '' || $parentPhone === '') {
            throw new \RuntimeException('Student name and parent/guardian name, email, and phone are required.');
        }

        // Duplicate prevention per school
        $dup = (int) $wpdb->get_var(
            $wpdb->prepare(
                "SELECT id FROM {$wpdb->prefix}krr_admissions WHERE school_id = %d AND LOWER(student_name) = %s AND LOWER(parent_email) = %s AND status IN ('PENDING_REVIEW','APPROVED')",
                $schoolId,
                strtolower($studentName),
                strtolower($parentEmail)
            )
        );
        if ($dup > 0) {
            throw new \RuntimeException('An admission application for this student and parent email already exists.');
        }

        $docPath = '';
        if ($docFile && !empty($docFile['tmp_name'])) {
            $saved = Security::store_private_upload($docFile, 'documents');
            $docPath = $saved['stored_filename'];
        }

        $appRef = 'ADM-' . $schoolId . '-' . strtoupper(bin2hex(random_bytes(4)));
        $wpdb->insert($wpdb->prefix . 'krr_admissions', [
            'school_id' => $schoolId,
            'application_ref' => $appRef,
            'student_name' => $studentName,
            'dob' => $dob !== '' ? $dob : null,
            'gender' => sanitize_text_field((string) ($payload['gender'] ?? '')),
            'previous_school' => sanitize_text_field((string) ($payload['previous_school'] ?? '')),
            'education_system' => sanitize_text_field((string) ($payload['education_system'] ?? 'ANGLOPHONE')),
            'pathway_type' => sanitize_text_field((string) ($payload['pathway_type'] ?? 'GENERAL')),
            'class_id' => absint($payload['class_id'] ?? 0),
            'trade_or_stream' => sanitize_text_field((string) ($payload['trade_or_stream'] ?? '')),
            'parent_name' => $parentName,
            'parent_email' => $parentEmail,
            'parent_phone' => $parentPhone,
            'document_path' => $docPath,
            'status' => 'PENDING_REVIEW',
        ]);
        $admId = (int) $wpdb->insert_id;

        Security::log_audit($schoolId, null, 'admission', (string) $admId, 'ADMISSION_SUBMITTED', ['app_ref' => $appRef]);
        return ['admission_id' => $admId, 'application_ref' => $appRef, 'status' => 'PENDING_REVIEW'];
    }

    public static function approve_admission(int $schoolId, int $admissionId, int $reviewerId): array
    {
        global $wpdb;
        $wpdb->query('START TRANSACTION');
        try {
            $adm = $wpdb->get_row(
                $wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_admissions WHERE id = %d AND school_id = %d FOR UPDATE", $admissionId, $schoolId),
                ARRAY_A
            );
            if (!$adm) {
                throw new \RuntimeException('Admission record not found.');
            }
            if ($adm['status'] === 'APPROVED') {
                throw new \RuntimeException('Admission already approved.');
            }

            // Find or create parent record
            $parentId = (int) $wpdb->get_var(
                $wpdb->prepare("SELECT id FROM {$wpdb->prefix}krr_parents WHERE school_id = %d AND LOWER(email) = %s LIMIT 1", $schoolId, strtolower((string) $adm['parent_email']))
            );
            if ($parentId === 0) {
                $wpdb->insert($wpdb->prefix . 'krr_parents', [
                    'school_id' => $schoolId,
                    'full_name' => (string) $adm['parent_name'],
                    'email' => (string) $adm['parent_email'],
                    'phone' => (string) $adm['parent_phone'],
                    'whatsapp_number' => (string) $adm['parent_phone'],
                ]);
                $parentId = (int) $wpdb->insert_id;
            }

            $seq = ((int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}krr_students WHERE school_id = %d", $schoolId))) + 1;
            $regNo = 'STD-' . $schoolId . '-' . gmdate('Y') . '-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);

            $wpdb->insert($wpdb->prefix . 'krr_students', [
                'school_id' => $schoolId,
                'parent_id' => $parentId,
                'admission_id' => $admissionId,
                'student_reg_no' => $regNo,
                'full_name' => (string) $adm['student_name'],
                'dob' => $adm['dob'],
                'gender' => (string) $adm['gender'],
                'class_id' => (int) $adm['class_id'],
                'education_system' => (string) $adm['education_system'],
                'pathway_type' => (string) $adm['pathway_type'],
                'trade_or_stream' => (string) $adm['trade_or_stream'],
                'status' => 'ACTIVE',
            ]);
            $studentId = (int) $wpdb->insert_id;

            // Create invoices from class fee structures if defined
            $fees = $wpdb->get_results(
                $wpdb->prepare("SELECT * FROM {$wpdb->prefix}krr_fee_structures WHERE school_id = %d AND (class_id = %d OR class_id = 0)", $schoolId, (int) $adm['class_id']),
                ARRAY_A
            ) ?: [];
            foreach ($fees as $fee) {
                $invNo = 'INV-' . $schoolId . '-' . $studentId . '-' . (int) $fee['id'];
                $wpdb->insert($wpdb->prefix . 'krr_student_invoices', [
                    'school_id' => $schoolId,
                    'student_id' => $studentId,
                    'fee_structure_id' => (int) $fee['id'],
                    'invoice_number' => $invNo,
                    'title' => (string) $fee['title'],
                    'total_amount' => (float) $fee['amount'],
                    'confirmed_paid' => 0,
                    'currency' => (string) $fee['currency'],
                    'due_date' => $fee['due_date'],
                    'status' => 'UNPAID',
                ]);
            }

            $wpdb->update($wpdb->prefix . 'krr_admissions', [
                'status' => 'APPROVED',
                'reviewed_by' => $reviewerId,
                'reviewed_at' => current_time('mysql', true),
            ], ['id' => $admissionId]);

            $wpdb->query('COMMIT');
            Security::log_audit($schoolId, $reviewerId, 'student', (string) $studentId, 'ADMISSION_APPROVED_STUDENT_ENROLLED', ['reg_no' => $regNo]);
            return ['student_id' => $studentId, 'student_reg_no' => $regNo];
        } catch (\Throwable $e) {
            $wpdb->query('ROLLBACK');
            throw $e;
        }
    }

    public static function save_teacher_marks(
        int $schoolId,
        int $teacherWpUserId,
        string $term,
        int $studentId,
        int $classId,
        int $subjectId,
        float $ca,
        float $practical,
        float $exam,
        string $remark,
        bool $submitFinal = false,
        float $classTest = 0.0,
        float $assignment = 0.0
    ): array {
        global $wpdb;
        $table = $wpdb->prefix . 'krr_assessments';
        $existing = $wpdb->get_row(
            $wpdb->prepare("SELECT * FROM {$table} WHERE school_id = %d AND term = %s AND student_id = %d AND subject_id = %d", $schoolId, $term, $studentId, $subjectId),
            ARRAY_A
        );

        if ($existing && in_array($existing['status'], ['APPROVED', 'PUBLISHED'], true) && !current_user_can('krr_manage_school')) {
            throw new \RuntimeException('Published or approved marks cannot be altered by teacher without School Admin authorization.');
        }

        $subj = $wpdb->get_row(
            $wpdb->prepare("SELECT coefficient FROM {$wpdb->prefix}krr_subjects WHERE id = %d AND school_id = %d", $subjectId, $schoolId),
            ARRAY_A
        );
        $coeff = $subj ? (float) $subj['coefficient'] : 1.0;
        $total = round($ca + $classTest + $assignment + $practical + $exam, 2);
        $status = $submitFinal ? 'SUBMITTED' : 'DRAFT';

        $data = [
            'school_id' => $schoolId,
            'term' => sanitize_text_field($term),
            'student_id' => $studentId,
            'class_id' => $classId,
            'subject_id' => $subjectId,
            'ca_score' => $ca,
            'class_test_score' => $classTest,
            'assignment_score' => $assignment,
            'practical_score' => $practical,
            'exam_score' => $exam,
            'total_score' => $total,
            'coefficient' => $coeff,
            'teacher_remark' => sanitize_text_field($remark),
            'status' => $status,
            'teacher_wp_user_id' => $teacherWpUserId,
            'updated_at' => current_time('mysql', true),
        ];

        if ($existing) {
            $wpdb->update($table, $data, ['id' => (int) $existing['id']]);
            $id = (int) $existing['id'];
        } else {
            $wpdb->insert($table, $data);
            $id = (int) $wpdb->insert_id;
        }

        Security::log_audit($schoolId, $teacherWpUserId, 'assessment', (string) $id, 'MARKS_' . $status, ['student_id' => $studentId, 'total' => $total]);
        return ['id' => $id, 'total_score' => $total, 'status' => $status];
    }

    public static function review_marks(int $schoolId, array $assessmentIds, string $action, string $note, int $actorId): array
    {
        global $wpdb;
        $cleanAction = strtoupper(trim($action));
        $statusMap = [
            'APPROVE' => 'APPROVED',
            'RETURN' => 'RETURNED',
            'PUBLISH' => 'PUBLISHED',
        ];
        if (!isset($statusMap[$cleanAction])) {
            throw new \InvalidArgumentException('Marks review action must be APPROVE, RETURN, or PUBLISH.');
        }

        $ids = array_values(array_filter(array_map('absint', $assessmentIds), static fn (int $v): bool => $v > 0));
        if (empty($ids)) {
            throw new \RuntimeException('Select at least one assessment mark record to review.');
        }

        $table = $wpdb->prefix . 'krr_assessments';
        $targetStatus = $statusMap[$cleanAction];
        $cleanNote = sanitize_text_field($note);
        $updated = 0;

        foreach ($ids as $aid) {
            $res = $wpdb->update($table, [
                'status' => $targetStatus,
                'review_note' => $cleanNote,
                'approved_by' => $actorId,
                'updated_at' => current_time('mysql', true),
            ], ['id' => $aid, 'school_id' => $schoolId]);
            if ($res !== false && $res > 0) {
                $updated++;
            }
        }

        Security::log_audit($schoolId, $actorId, 'assessment_batch', implode(',', $ids), 'MARKS_REVIEW_' . $targetStatus, ['updated' => $updated, 'note' => $cleanNote]);
        return ['ok' => true, 'status' => $targetStatus, 'updated' => $updated];
    }

    public static function seed_default_school_structure(int $schoolId, string $currency = 'XAF'): array
    {
        global $wpdb;
        $p = $wpdb->prefix;

        $yearId = (int) $wpdb->get_var($wpdb->prepare("SELECT id FROM {$p}krr_academic_years WHERE school_id = %d AND is_current = 1 LIMIT 1", $schoolId));
        if ($yearId === 0) {
            $wpdb->insert($p . 'krr_academic_years', [
                'school_id' => $schoolId,
                'name' => '2026-2027',
                'is_current' => 1,
            ]);
            $yearId = (int) $wpdb->insert_id;
        }

        $classCount = (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$p}krr_classes WHERE school_id = %d", $schoolId));
        $firstClassId = 0;
        if ($classCount === 0) {
            $classes = [
                ['Form 1', 'ANGLOPHONE', 'GENERAL', 'General Secondary', 1],
                ['Form 2', 'ANGLOPHONE', 'GENERAL', 'General Secondary', 2],
                ['Form 3', 'ANGLOPHONE', 'GENERAL', 'General Secondary', 3],
                ['Form 4', 'ANGLOPHONE', 'GENERAL', 'GCE O-Level Cycle', 4],
                ['Form 5', 'ANGLOPHONE', 'GENERAL', 'GCE O-Level Cycle', 5],
                ['Lower Sixth Science', 'ANGLOPHONE', 'GENERAL', 'GCE A-Level Science', 6],
                ['Upper Sixth Science', 'ANGLOPHONE', 'GENERAL', 'GCE A-Level Science', 7],
                ['6ème', 'FRANCOPHONE', 'GENERAL', 'Premier Cycle', 8],
                ['3ème', 'FRANCOPHONE', 'GENERAL', 'BEPC Examination Class', 9],
                ['Terminale D', 'FRANCOPHONE', 'GENERAL', 'Baccalauréat Série D', 10],
                ['Technical Year 1 — Building Construction', 'ANGLOPHONE', 'TECHNICAL', 'Building Construction', 11],
                ['Technical Year 1 — Electrical Installation', 'ANGLOPHONE', 'TECHNICAL', 'Electrical Installation', 12],
            ];
            foreach ($classes as [$name, $sys, $path, $stream, $ord]) {
                $wpdb->insert($p . 'krr_classes', [
                    'school_id' => $schoolId,
                    'academic_year_id' => $yearId,
                    'name' => $name,
                    'education_system' => $sys,
                    'pathway_type' => $path,
                    'stream_or_trade' => $stream,
                    'level_order' => $ord,
                    'is_active' => 1,
                ]);
                if ($firstClassId === 0) {
                    $firstClassId = (int) $wpdb->insert_id;
                }
            }
        } else {
            $firstClassId = (int) $wpdb->get_var($wpdb->prepare("SELECT id FROM {$p}krr_classes WHERE school_id = %d ORDER BY id ASC LIMIT 1", $schoolId));
        }

        if ((int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$p}krr_subjects WHERE school_id = %d", $schoolId)) === 0) {
            $subjects = [
                ['ENG', 'English Language', 'Langue Anglaise', 4.0, 1, 0],
                ['FRE', 'French Language', 'Langue Française', 3.0, 1, 0],
                ['MAT', 'Mathematics', 'Mathématiques', 4.0, 1, 0],
                ['PHY', 'Physics', 'Physique', 3.0, 0, 1],
                ['CSC', 'Computer Science', 'Informatique', 3.0, 0, 1],
                ['WKS', 'Workshop Practice', 'Travaux Pratiques Atelier', 5.0, 0, 1],
            ];
            foreach ($subjects as [$code, $en, $fr, $coeff, $comp, $prac]) {
                $wpdb->insert($p . 'krr_subjects', [
                    'school_id' => $schoolId,
                    'class_id' => $firstClassId,
                    'code' => $code,
                    'name_en' => $en,
                    'name_fr' => $fr,
                    'coefficient' => $coeff,
                    'is_compulsory' => $comp,
                    'has_practical' => $prac,
                ]);
            }
        }

        if ((int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$p}krr_fee_structures WHERE school_id = %d", $schoolId)) === 0) {
            $wpdb->insert($p . 'krr_fee_structures', [
                'school_id' => $schoolId,
                'class_id' => 0,
                'academic_year_id' => $yearId,
                'category' => 'TUITION',
                'title' => 'Annual Tuition & Registration Fee',
                'amount' => 150000,
                'currency' => $currency !== '' ? $currency : 'XAF',
                'due_date' => gmdate('Y') . '-11-30',
                'allow_installments' => 1,
            ]);
        }

        $tradesTable = $p . 'krr_technical_trades';
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $tradesTable)) === $tradesTable) {
            if ((int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$tradesTable} WHERE school_id = %d", $schoolId)) === 0) {
                $trades = [
                    ['ANGLOPHONE', 'BLD-CONST', 'Building Construction', 'Maçonnerie & Bâtiment', 'Masonry, concrete technology, site measurement, and structural blueprint reading'],
                    ['ANGLOPHONE', 'ELEC-INST', 'Electrical Installation', 'Électricité d’Équipement', 'Domestic & industrial wiring, circuit protection, and workshop switchgear'],
                    ['ANGLOPHONE', 'AUTO-MECH', 'Motor Mechanics', 'Mécanique Automobile', 'Engine diagnostics, braking hydraulics, transmission assembly, and workshop safety'],
                    ['FRANCOPHONE', 'COUT-MES', 'Bespoke Tailoring & Garment Making', 'Couture & Modélisme', 'Pattern drafting, textile cutting, industrial sewing, and finishing quality'],
                ];
                foreach ($trades as [$sys, $code, $en, $fr, $focus]) {
                    $wpdb->insert($tradesTable, [
                        'school_id' => $schoolId,
                        'system_code' => $sys,
                        'code' => $code,
                        'name_en' => $en,
                        'name_fr' => $fr,
                        'practical_focus' => $focus,
                        'is_active' => 1,
                    ]);
                }
            }
        }

        $streamsTable = $p . 'krr_education_streams';
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $streamsTable)) === $streamsTable) {
            if ((int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$streamsTable} WHERE school_id = %d", $schoolId)) === 0) {
                $streams = [
                    ['ANGLOPHONE', 'GENERAL', 'ANG-SCI', 'Anglophone General Science', 'Section Anglophone Sciences', 'Cameroon GCE Board (O/L & A/L)'],
                    ['ANGLOPHONE', 'GENERAL', 'ANG-ART', 'Anglophone Arts & Commercial', 'Section Anglophone Lettres & Commerce', 'Cameroon GCE Board (O/L & A/L)'],
                    ['FRANCOPHONE', 'GENERAL', 'FR-CD', 'Francophone Séries C & D (Maths / Sciences)', 'Séries C et D', 'OBC (BEPC / Probatoire / Baccalauréat)'],
                    ['FRANCOPHONE', 'GENERAL', 'FR-A', 'Francophone Série A (Lettres & Philosophie)', 'Série A', 'OBC (BEPC / Probatoire / Baccalauréat)'],
                ];
                foreach ($streams as [$sys, $path, $code, $en, $fr, $board]) {
                    $wpdb->insert($streamsTable, [
                        'school_id' => $schoolId,
                        'system_code' => $sys,
                        'pathway_type' => $path,
                        'code' => $code,
                        'name_en' => $en,
                        'name_fr' => $fr,
                        'exam_board' => $board,
                        'is_active' => 1,
                    ]);
                }
            }
        }

        return ['academic_year_id' => $yearId, 'seeded' => true];
    }

    public static function register_parent_account(int $schoolId, array $payload): array
    {
        global $wpdb;
        $fullName = sanitize_text_field((string) ($payload['full_name'] ?? ''));
        $email = sanitize_email((string) ($payload['email'] ?? ''));
        $phone = sanitize_text_field((string) ($payload['phone'] ?? ''));
        $whatsapp = sanitize_text_field((string) ($payload['whatsapp_number'] ?? $phone));
        $password = (string) ($payload['password'] ?? '');

        if ($schoolId <= 0 || $fullName === '' || $email === '' || strlen($password) < 6) {
            throw new \RuntimeException('School selection, full name, valid email, and a password of at least 6 characters are required.');
        }

        $school = $wpdb->get_row($wpdb->prepare("SELECT id, name FROM {$wpdb->prefix}krr_schools WHERE id = %d AND is_active = 1", $schoolId), ARRAY_A);
        if (!$school) {
            throw new \RuntimeException('Selected school was not found or is currently inactive.');
        }

        if (Security::is_allowed_super_admin_email($email)) {
            throw new \RuntimeException('This email address cannot be registered through self-service parent signup.');
        }

        $existingUser = get_user_by('email', $email);
        if ($existingUser) {
            throw new \RuntimeException('An account with this email already exists. Please sign in or reset your password.');
        }

        $baseLogin = sanitize_user(current(explode('@', $email)) ?: 'parent', true);
        $login = $baseLogin;
        $suffix = 1;
        while (username_exists($login)) {
            $login = $baseLogin . $suffix;
            $suffix++;
        }

        $wpUserId = wp_create_user($login, $password, $email);
        if (is_wp_error($wpUserId)) {
            throw new \RuntimeException($wpUserId->get_error_message());
        }

        wp_update_user([
            'ID' => $wpUserId,
            'display_name' => $fullName,
            'role' => 'krr_parent',
        ]);

        $wpdb->replace($wpdb->prefix . 'krr_school_memberships', [
            'school_id' => $schoolId,
            'wp_user_id' => $wpUserId,
            'school_role' => 'parent',
            'is_active' => 1,
        ]);

        $existingParentId = (int) $wpdb->get_var(
            $wpdb->prepare("SELECT id FROM {$wpdb->prefix}krr_parents WHERE school_id = %d AND LOWER(email) = %s LIMIT 1", $schoolId, strtolower($email))
        );

        if ($existingParentId > 0) {
            $wpdb->update($wpdb->prefix . 'krr_parents', [
                'wp_user_id' => $wpUserId,
                'full_name' => $fullName,
                'phone' => $phone,
                'whatsapp_number' => $whatsapp,
            ], ['id' => $existingParentId]);
            $parentId = $existingParentId;
        } else {
            $wpdb->insert($wpdb->prefix . 'krr_parents', [
                'school_id' => $schoolId,
                'wp_user_id' => $wpUserId,
                'full_name' => $fullName,
                'email' => $email,
                'phone' => $phone,
                'whatsapp_number' => $whatsapp,
            ]);
            $parentId = (int) $wpdb->insert_id;
        }

        Security::log_audit($schoolId, $wpUserId, 'parent', (string) $parentId, 'PARENT_SELF_REGISTERED', ['email' => $email]);
        return [
            'ok' => true,
            'user_id' => $wpUserId,
            'parent_id' => $parentId,
            'school_name' => $school['name'],
            'message' => 'Parent account created. You can now sign in with your email and password.',
        ];
    }

    public static function submit_leave_request(int $schoolId, int $requesterWpUserId, array $payload): array
    {
        global $wpdb;
        $leaveType = strtoupper(sanitize_text_field((string) ($payload['leave_type'] ?? 'MEDICAL')));
        $startDate = sanitize_text_field((string) ($payload['start_date'] ?? ''));
        $endDate = sanitize_text_field((string) ($payload['end_date'] ?? ''));
        $reason = sanitize_textarea_field((string) ($payload['reason'] ?? ''));
        $studentId = absint($payload['student_id'] ?? 0);

        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $startDate) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $endDate) || trim($reason) === '') {
            throw new \RuntimeException('Valid start date, end date, and reason are required for a leave request.');
        }

        $wpdb->insert($wpdb->prefix . 'krr_leave_requests', [
            'school_id' => $schoolId,
            'requester_wp_user_id' => $requesterWpUserId,
            'student_id' => $studentId,
            'leave_type' => $leaveType,
            'start_date' => $startDate,
            'end_date' => $endDate,
            'reason' => $reason,
            'status' => 'PENDING',
        ]);
        $id = (int) $wpdb->insert_id;
        Security::log_audit($schoolId, $requesterWpUserId, 'leave_request', (string) $id, 'LEAVE_SUBMITTED', ['type' => $leaveType, 'start' => $startDate, 'end' => $endDate]);
        return ['ok' => true, 'id' => $id, 'status' => 'PENDING'];
    }

    public static function review_leave_request(int $schoolId, int $leaveId, string $decision, string $note, int $actorId): array
    {
        global $wpdb;
        $cleanDecision = strtoupper(trim($decision)) === 'APPROVE' ? 'APPROVED' : 'REJECTED';
        $wpdb->update($wpdb->prefix . 'krr_leave_requests', [
            'status' => $cleanDecision,
            'review_note' => sanitize_textarea_field($note),
            'reviewed_by' => $actorId,
        ], ['id' => $leaveId, 'school_id' => $schoolId]);
        Security::log_audit($schoolId, $actorId, 'leave_request', (string) $leaveId, 'LEAVE_' . $cleanDecision, ['note' => $note]);
        return ['ok' => true, 'id' => $leaveId, 'status' => $cleanDecision];
    }

    public static function create_school_structure_item(int $schoolId, string $kind, array $payload, int $actorId): array
    {
        global $wpdb;
        $p = $wpdb->prefix;
        $cleanKind = sanitize_key($kind);

        if ($cleanKind === 'academic_year') {
            $name = sanitize_text_field((string) ($payload['name'] ?? ''));
            if ($name === '') {
                throw new \RuntimeException('Academic year name (e.g. 2026-2027) is required.');
            }
            $isCurrent = !empty($payload['is_current']) ? 1 : 0;
            if ($isCurrent) {
                $wpdb->update($p . 'krr_academic_years', ['is_current' => 0], ['school_id' => $schoolId]);
            }
            $wpdb->insert($p . 'krr_academic_years', [
                'school_id' => $schoolId,
                'name' => $name,
                'is_current' => $isCurrent,
            ]);
            return ['ok' => true, 'id' => (int) $wpdb->insert_id, 'kind' => 'academic_year'];
        }

        if ($cleanKind === 'class') {
            $name = sanitize_text_field((string) ($payload['name'] ?? ''));
            if ($name === '') {
                throw new \RuntimeException('Class name is required.');
            }
            $wpdb->insert($p . 'krr_classes', [
                'school_id' => $schoolId,
                'academic_year_id' => absint($payload['academic_year_id'] ?? 0),
                'name' => $name,
                'education_system' => sanitize_text_field((string) ($payload['education_system'] ?? 'ANGLOPHONE')),
                'pathway_type' => sanitize_text_field((string) ($payload['pathway_type'] ?? 'GENERAL')),
                'stream_or_trade' => sanitize_text_field((string) ($payload['stream_or_trade'] ?? '')),
                'level_order' => absint($payload['level_order'] ?? 1),
                'is_active' => 1,
            ]);
            return ['ok' => true, 'id' => (int) $wpdb->insert_id, 'kind' => 'class'];
        }

        if ($cleanKind === 'subject') {
            $nameEn = sanitize_text_field((string) ($payload['name_en'] ?? ''));
            if ($nameEn === '') {
                throw new \RuntimeException('Subject English name is required.');
            }
            $wpdb->insert($p . 'krr_subjects', [
                'school_id' => $schoolId,
                'class_id' => absint($payload['class_id'] ?? 0),
                'code' => strtoupper(sanitize_text_field((string) ($payload['code'] ?? 'SUB'))),
                'name_en' => $nameEn,
                'name_fr' => sanitize_text_field((string) ($payload['name_fr'] ?? '')),
                'coefficient' => max(0.5, (float) ($payload['coefficient'] ?? 1.0)),
                'is_compulsory' => !empty($payload['is_compulsory']) ? 1 : 0,
                'has_practical' => !empty($payload['has_practical']) ? 1 : 0,
            ]);
            return ['ok' => true, 'id' => (int) $wpdb->insert_id, 'kind' => 'subject'];
        }

        if ($cleanKind === 'trade') {
            $nameEn = sanitize_text_field((string) ($payload['name_en'] ?? ''));
            if ($nameEn === '') {
                throw new \RuntimeException('Technical trade name is required.');
            }
            $wpdb->insert($p . 'krr_technical_trades', [
                'school_id' => $schoolId,
                'system_code' => sanitize_text_field((string) ($payload['system_code'] ?? 'ANGLOPHONE')),
                'code' => strtoupper(sanitize_text_field((string) ($payload['code'] ?? 'TRD'))),
                'name_en' => $nameEn,
                'name_fr' => sanitize_text_field((string) ($payload['name_fr'] ?? '')),
                'practical_focus' => sanitize_text_field((string) ($payload['practical_focus'] ?? '')),
                'is_active' => 1,
            ]);
            return ['ok' => true, 'id' => (int) $wpdb->insert_id, 'kind' => 'trade'];
        }

        if ($cleanKind === 'stream') {
            $nameEn = sanitize_text_field((string) ($payload['name_en'] ?? ''));
            if ($nameEn === '') {
                throw new \RuntimeException('Education stream name is required.');
            }
            $wpdb->insert($p . 'krr_education_streams', [
                'school_id' => $schoolId,
                'system_code' => sanitize_text_field((string) ($payload['system_code'] ?? 'ANGLOPHONE')),
                'pathway_type' => sanitize_text_field((string) ($payload['pathway_type'] ?? 'GENERAL')),
                'code' => strtoupper(sanitize_text_field((string) ($payload['code'] ?? 'STR'))),
                'name_en' => $nameEn,
                'name_fr' => sanitize_text_field((string) ($payload['name_fr'] ?? '')),
                'exam_board' => sanitize_text_field((string) ($payload['exam_board'] ?? '')),
                'is_active' => 1,
            ]);
            return ['ok' => true, 'id' => (int) $wpdb->insert_id, 'kind' => 'stream'];
        }

        if ($cleanKind === 'event') {
            $titleEn = sanitize_text_field((string) ($payload['title_en'] ?? ''));
            $startDate = sanitize_text_field((string) ($payload['start_date'] ?? ''));
            if ($titleEn === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $startDate)) {
                throw new \RuntimeException('Event title and valid start date (YYYY-MM-DD) are required.');
            }
            $wpdb->insert($p . 'krr_school_events', [
                'school_id' => $schoolId,
                'title_en' => $titleEn,
                'title_fr' => sanitize_text_field((string) ($payload['title_fr'] ?? '')),
                'event_type' => strtoupper(sanitize_text_field((string) ($payload['event_type'] ?? 'ACADEMIC'))),
                'start_date' => $startDate,
                'end_date' => preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($payload['end_date'] ?? '')) ? (string) $payload['end_date'] : null,
                'location' => sanitize_text_field((string) ($payload['location'] ?? '')),
                'description' => sanitize_textarea_field((string) ($payload['description'] ?? '')),
                'is_public' => !isset($payload['is_public']) || !empty($payload['is_public']) ? 1 : 0,
                'created_by' => $actorId,
            ]);
            return ['ok' => true, 'id' => (int) $wpdb->insert_id, 'kind' => 'event'];
        }

        if ($cleanKind === 'announcement') {
            $title = sanitize_text_field((string) ($payload['title'] ?? ''));
            $body = sanitize_textarea_field((string) ($payload['body'] ?? ''));
            if ($title === '' || $body === '') {
                throw new \RuntimeException('Announcement title and message body are required.');
            }
            $wpdb->insert($p . 'krr_announcements', [
                'school_id' => $schoolId,
                'title' => $title,
                'body' => $body,
                'is_public' => !isset($payload['is_public']) || !empty($payload['is_public']) ? 1 : 0,
                'created_by' => $actorId,
            ]);
            return ['ok' => true, 'id' => (int) $wpdb->insert_id, 'kind' => 'announcement'];
        }

        throw new \InvalidArgumentException('Unsupported school structure item type.');
    }

    public static function publish_student_report_card(int $schoolId, int $studentId, string $term, int $publisherId): array
    {
        global $wpdb;
        $rows = $wpdb->get_results(
            $wpdb->prepare(
                "SELECT a.*, sub.name_en AS subject_name, sub.code AS subject_code
                 FROM {$wpdb->prefix}krr_assessments a
                 JOIN {$wpdb->prefix}krr_subjects sub ON sub.id = a.subject_id
                 WHERE a.school_id = %d AND a.student_id = %d AND a.term = %s",
                $schoolId,
                $studentId,
                $term
            ),
            ARRAY_A
        ) ?: [];

        if (empty($rows)) {
            throw new \RuntimeException('No assessment marks found for this student and term.');
        }

        $weightedSum = 0.0;
        $totalCoeff = 0.0;
        foreach ($rows as $r) {
            $weightedSum += ((float) $r['total_score']) * ((float) $r['coefficient']);
            $totalCoeff += (float) $r['coefficient'];
        }
        $avg = $totalCoeff > 0 ? round($weightedSum / $totalCoeff, 2) : 0.0;
        $code = 'KRR-RC-' . $schoolId . '-' . strtoupper(bin2hex(random_bytes(5)));
        $snapshot = wp_json_encode($rows);
        $hash = hash('sha256', (string) $snapshot);

        $wpdb->query(
            $wpdb->prepare(
                "UPDATE {$wpdb->prefix}krr_assessments SET status = 'PUBLISHED', approved_by = %d WHERE school_id = %d AND student_id = %d AND term = %s",
                $publisherId,
                $schoolId,
                $studentId,
                $term
            )
        );

        $wpdb->insert($wpdb->prefix . 'krr_report_cards', [
            'school_id' => $schoolId,
            'student_id' => $studentId,
            'class_id' => (int) $rows[0]['class_id'],
            'term' => $term,
            'verification_code' => $code,
            'weighted_average' => $avg,
            'total_coefficient' => $totalCoeff,
            'subject_count' => count($rows),
            'snapshot_json' => $snapshot,
            'snapshot_hash' => $hash,
            'status' => 'VALID',
            'published_by' => $publisherId,
        ]);

        $rcId = (int) $wpdb->insert_id;
        Security::log_audit($schoolId, $publisherId, 'report_card', (string) $rcId, 'REPORT_CARD_PUBLISHED', ['code' => $code, 'average' => $avg]);
        return ['report_card_id' => $rcId, 'verification_code' => $code, 'weighted_average' => $avg];
    }

    public static function record_attendance(int $schoolId, int $studentId, int $classId, string $date, string $status, string $note, int $actorId): array
    {
        $cleanStatus = strtoupper(sanitize_text_field($status));
        if (!in_array($cleanStatus, ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'], true)) {
            throw new \InvalidArgumentException('Attendance status must be PRESENT, ABSENT, LATE, or EXCUSED.');
        }
        $cleanDate = sanitize_text_field($date ?: gmdate('Y-m-d'));
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $cleanDate)) {
            throw new \InvalidArgumentException('Attendance date must be formatted YYYY-MM-DD.');
        }

        global $wpdb;
        $student = $wpdb->get_row(
            $wpdb->prepare("SELECT id, class_id FROM {$wpdb->prefix}krr_students WHERE id = %d AND school_id = %d", $studentId, $schoolId),
            ARRAY_A
        );
        if (!$student) {
            throw new \RuntimeException('Student does not belong to this school.');
        }

        $effectiveClassId = $classId > 0 ? $classId : (int) $student['class_id'];
        $table = $wpdb->prefix . 'krr_attendance';
        $existingId = (int) $wpdb->get_var(
            $wpdb->prepare("SELECT id FROM {$table} WHERE school_id = %d AND student_id = %d AND attendance_date = %s", $schoolId, $studentId, $cleanDate)
        );

        $data = [
            'school_id' => $schoolId,
            'student_id' => $studentId,
            'class_id' => $effectiveClassId,
            'attendance_date' => $cleanDate,
            'status' => $cleanStatus,
            'note' => sanitize_text_field($note),
            'recorded_by' => $actorId,
        ];

        if ($existingId > 0) {
            $wpdb->update($table, $data, ['id' => $existingId]);
            $id = $existingId;
        } else {
            $wpdb->insert($table, $data);
            $id = (int) $wpdb->insert_id;
        }

        Security::log_audit($schoolId, $actorId, 'attendance', (string) $id, 'ATTENDANCE_RECORDED', ['student_id' => $studentId, 'status' => $cleanStatus, 'date' => $cleanDate]);
        return ['id' => $id, 'status' => $cleanStatus, 'attendance_date' => $cleanDate];
    }
}
