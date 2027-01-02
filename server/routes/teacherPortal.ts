import crypto from 'crypto';
import { Router } from 'express';
import { db, logAudit } from '../db.ts';
import {
  authenticate,
  escapeHtml,
  getAuthPolicySettings,
  hashPassword,
  hashToken,
  requireAnyPermission,
  requirePermission,
  requireSchoolContext,
  wrapRouterAsync,
} from '../security.ts';
import { sendEmailNotification } from '../services/notificationService.ts';
import { assertTenantQuota, SaasLimitError } from '../services/saasService.ts';

export const teacherPortalRouter = wrapRouterAsync(Router());

const SCHOOL_ADMIN_ROLES = ['platform_super_admin', 'school_owner', 'principal'] as const;
const TEACHER_OR_ADMIN_ROLES = ['teacher', 'platform_super_admin', 'school_owner', 'principal'] as const;

const VALID_ASSESSMENT_TYPES = new Set([
  'CONTINUOUS_ASSESSMENT',
  'CLASS_TEST',
  'ASSIGNMENT',
  'PRACTICAL',
  'EXAM',
  'TERM_COMPOSITE',
]);

function gradeFromPct(pct: number): string {
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 50) return 'D';
  return 'F';
}

async function generateUniqueTeacherCode(schoolId: number): Promise<string> {
  const year = new Date().getFullYear();
  const countRow = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE school_id = ? AND role = 'teacher'`)
    .get<{ cnt: number }>(schoolId);
  let seq = (countRow?.cnt || 0) + 1;
  while (true) {
    const candidate = `TCH-${year}-${String(seq).padStart(3, '0')}`;
    const clash = await db
      .prepare(`SELECT id FROM staff_profiles WHERE school_id = ? AND staff_code = ?`)
      .get(schoolId, candidate);
    if (!clash) return candidate;
    seq += 1;
  }
}

function handleQuotaError(res: { status: (code: number) => { json: (body: unknown) => void } }, err: unknown): boolean {
  if (err instanceof SaasLimitError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return true;
  }
  return false;
}

const MARKS_RECIPIENT_ROLE_CODES = [
  'vice_principal',
  'school_secretary',
  'exam_officer',
  'academic_coordinator',
  'principal',
  'school_owner',
  'head_of_department',
] as const;

function classifyMarksRecipientRole(roleCode: string): {
  category: 'VP' | 'SECRETARY' | 'EXAM_OFFICER' | 'COORDINATOR' | 'PRINCIPAL' | 'OTHER';
  label: string;
} {
  const c = String(roleCode || '').toLowerCase();
  if (c === 'vice_principal') return { category: 'VP', label: 'Vice Principal' };
  if (c === 'school_secretary') return { category: 'SECRETARY', label: 'School Secretary' };
  if (c === 'exam_officer') return { category: 'EXAM_OFFICER', label: 'Exam Officer' };
  if (c === 'academic_coordinator') return { category: 'COORDINATOR', label: 'Academic Coordinator' };
  if (c === 'principal') return { category: 'PRINCIPAL', label: 'Principal' };
  if (c === 'school_owner') return { category: 'PRINCIPAL', label: 'School Owner' };
  if (c === 'head_of_department') return { category: 'COORDINATOR', label: 'Head of Department' };
  return { category: 'OTHER', label: c.replace(/_/g, ' ') || 'Administration' };
}

interface MarksRecipientRecord {
  id: number;
  full_name: string;
  email: string;
  role: string;
  role_label: string;
  category: 'VP' | 'SECRETARY' | 'EXAM_OFFICER' | 'COORDINATOR' | 'PRINCIPAL' | 'OTHER';
  job_title: string;
  department_name: string;
}

async function listSchoolMarksRecipients(schoolId: number): Promise<MarksRecipientRecord[]> {
  const rows = (await db
    .prepare(
      `SELECT DISTINCT u.id, u.full_name, u.email, u.role,
              COALESCE(sp.job_title, '') AS job_title,
              COALESCE(d.name_en, '') AS department_name,
              COALESCE(rr.code, '') AS assigned_role_code,
              COALESCE(rr.name_en, '') AS assigned_role_name
       FROM users u
       LEFT JOIN staff_profiles sp ON sp.user_id = u.id
       LEFT JOIN departments d ON d.id = sp.department_id
       LEFT JOIN user_role_assignments ura
         ON ura.user_id = u.id AND ura.school_id = u.school_id
       LEFT JOIN rbac_roles rr ON rr.id = ura.role_id
       WHERE u.school_id = ? AND u.is_active = 1
         AND (
           u.role IN ('vice_principal', 'school_secretary', 'exam_officer', 'academic_coordinator', 'principal', 'school_owner', 'head_of_department')
           OR rr.code IN ('vice_principal', 'school_secretary', 'exam_officer', 'academic_coordinator', 'principal', 'school_owner', 'head_of_department')
         )
       ORDER BY u.full_name ASC`
    )
    .all(schoolId)) as Array<{
    id: number;
    full_name: string;
    email: string;
    role: string;
    job_title: string;
    department_name: string;
    assigned_role_code: string;
    assigned_role_name: string;
  }>;

  const byId = new Map<number, MarksRecipientRecord>();
  const priority: Record<MarksRecipientRecord['category'], number> = {
    VP: 1,
    SECRETARY: 2,
    EXAM_OFFICER: 3,
    COORDINATOR: 4,
    PRINCIPAL: 5,
    OTHER: 6,
  };

  for (const r of rows) {
    const uid = Number(r.id);
    const effectiveCode = MARKS_RECIPIENT_ROLE_CODES.includes(r.assigned_role_code as (typeof MARKS_RECIPIENT_ROLE_CODES)[number])
      ? r.assigned_role_code
      : r.role;
    const info = classifyMarksRecipientRole(effectiveCode);
    const existing = byId.get(uid);
    if (!existing || priority[info.category] < priority[existing.category]) {
      byId.set(uid, {
        id: uid,
        full_name: r.full_name,
        email: r.email,
        role: effectiveCode,
        role_label: r.assigned_role_name || info.label,
        category: info.category,
        job_title: r.job_title,
        department_name: r.department_name,
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const pDiff = priority[a.category] - priority[b.category];
    if (pDiff !== 0) return pDiff;
    return a.full_name.localeCompare(b.full_name);
  });
}

async function dispatchMarksSubmissionNotices(opts: {
  schoolId: number;
  senderUserId: number;
  senderName: string;
  classId: number;
  subjectId: number;
  term: string;
  entriesCount: number;
  averageScore?: number | null;
  maxScore?: number;
  passRate?: number | null;
  requestedRecipientIds?: number[];
  coverNote?: string;
}): Promise<{ recipients: MarksRecipientRecord[]; routingNote: string }> {
  const available = await listSchoolMarksRecipients(opts.schoolId);
  const cleanReqIds = Array.isArray(opts.requestedRecipientIds)
    ? Array.from(new Set(opts.requestedRecipientIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)))
    : [];

  let chosen: MarksRecipientRecord[] = [];
  if (cleanReqIds.length > 0) {
    chosen = available.filter((r) => cleanReqIds.includes(r.id));
  } else {
    // Sensible default: route to active VP, Secretary, Exam Officer, and Principal
    chosen = available.filter((r) => ['VP', 'SECRETARY', 'EXAM_OFFICER', 'PRINCIPAL'].includes(r.category));
    if (chosen.length === 0) chosen = available;
  }

  const clsRow = await db
    .prepare(`SELECT name FROM classes WHERE id = ? AND school_id = ?`)
    .get<{ name: string }>(opts.classId, opts.schoolId);
  const subRow = await db
    .prepare(`SELECT name, code FROM subjects WHERE id = ? AND school_id = ?`)
    .get<{ name: string; code: string }>(opts.subjectId, opts.schoolId);
  const teacherMeta = await db
    .prepare(`SELECT staff_code FROM staff_profiles WHERE user_id = ? AND school_id = ?`)
    .get<{ staff_code: string }>(opts.senderUserId, opts.schoolId);

  const className = clsRow?.name || `Class #${opts.classId}`;
  const subjectLabel = subRow ? `${subRow.code ? `${subRow.code} — ` : ''}${subRow.name}` : `Subject #${opts.subjectId}`;
  const cleanCover = String(opts.coverNote || '').trim();
  const recipientSummary = chosen.map((r) => `${r.full_name} (${r.role_label})`).join(', ');
  const routingNote = [
    chosen.length > 0 ? `Submitted to: ${recipientSummary}` : 'Submitted to: School Administration',
    cleanCover || '',
  ]
    .filter(Boolean)
    .join(' — ');

  if (chosen.length > 0) {
    const msgSubject = `Marks Submission: ${className} · ${subjectLabel} (${opts.term})`;
    const statsLines = [
      `Teacher: ${opts.senderName}${teacherMeta?.staff_code ? ` (${teacherMeta.staff_code})` : ''}`,
      `Class: ${className}`,
      `Subject: ${subjectLabel}`,
      `Term: ${opts.term}`,
      `Student Entries Submitted: ${opts.entriesCount}`,
    ];
    if (opts.averageScore !== null && opts.averageScore !== undefined && Number.isFinite(opts.averageScore)) {
      statsLines.push(`Class Average: ${opts.averageScore.toFixed(2)} / ${opts.maxScore || 20}`);
    }
    if (opts.passRate !== null && opts.passRate !== undefined && Number.isFinite(opts.passRate)) {
      statsLines.push(`Pass Rate (≥50%): ${opts.passRate.toFixed(1)}%`);
    }
    if (cleanCover) {
      statsLines.push(`Note from Teacher: ${cleanCover}`);
    }
    statsLines.push('Open "Teachers & Marks Review" / "Submitted Marks & Roster" to inspect this submission.');

    const insMsg = db.prepare(
      `INSERT INTO portal_messages (school_id, sender_user_id, recipient_user_id, subject, body, is_read)
       VALUES (?, ?, ?, ?, ?, 0)`
    );
    const bodyText = statsLines.join('\n');
    for (const r of chosen) {
      if (r.id === opts.senderUserId && chosen.length > 1) continue;
      await insMsg.run(opts.schoolId, opts.senderUserId, r.id, msgSubject, bodyText);
    }
  }

  return { recipients: chosen, routingNote };
}

// ============================================================================
// A. SCHOOL ADMINISTRATOR — TEACHER MANAGEMENT & PROVISIONING
// ============================================================================

teacherPortalRouter.get(
  '/school/teachers',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;

    const teachers = (await db
      .prepare(
        `SELECT u.id, u.full_name, u.email, u.phone, u.language, u.is_active, u.created_at,
                sp.department_id, d.name_en AS department_name,
                sp.staff_code, sp.job_title, sp.qualifications, sp.specialization,
                sp.employment_type, sp.employment_status, sp.hire_date
         FROM users u
         LEFT JOIN staff_profiles sp ON sp.user_id = u.id
         LEFT JOIN departments d ON d.id = sp.department_id
         WHERE u.school_id = ? AND u.role = 'teacher'
         ORDER BY u.is_active DESC, u.full_name ASC`
      )
      .all(sid)) as Array<Record<string, unknown>>;

    const assignments = (await db
      .prepare(
        `SELECT ta.*, c.name AS class_name, c.section AS class_section,
                s.name AS subject_name, s.code AS subject_code,
                ay.name AS academic_year_name,
                tt.code AS trade_code, tt.name_en AS trade_name,
                es.code AS stream_code, es.name_en AS stream_name,
                (SELECT COUNT(*) FROM students st WHERE st.school_id = ta.school_id AND st.class_id = ta.class_id AND st.status = 'ACTIVE') AS class_student_count
         FROM teacher_assignments ta
         JOIN classes c ON c.id = ta.class_id
         JOIN subjects s ON s.id = ta.subject_id
         JOIN academic_years ay ON ay.id = ta.academic_year_id
         LEFT JOIN technical_trades tt ON tt.id = ta.trade_id
         LEFT JOIN education_streams es ON es.id = ta.stream_id
         WHERE ta.school_id = ? AND COALESCE(ta.is_active, 1) = 1
         ORDER BY ay.is_current DESC, c.level_order ASC, s.name ASC`
      )
      .all(sid)) as Array<Record<string, unknown>>;

    const marksSummaryRows = (await db
      .prepare(
        `SELECT recorded_by AS teacher_user_id,
                SUM(CASE WHEN COALESCE(submission_status, 'DRAFT') = 'DRAFT' THEN 1 ELSE 0 END) AS draft_count,
                SUM(CASE WHEN submission_status = 'SUBMITTED' THEN 1 ELSE 0 END) AS submitted_count,
                SUM(CASE WHEN submission_status = 'APPROVED' THEN 1 ELSE 0 END) AS approved_count,
                SUM(CASE WHEN submission_status = 'RETURNED_FOR_CORRECTION' THEN 1 ELSE 0 END) AS returned_count,
                SUM(CASE WHEN submission_status = 'PUBLISHED' OR is_published = 1 THEN 1 ELSE 0 END) AS published_count,
                COUNT(*) AS total_entries
         FROM academic_results
         WHERE school_id = ?
         GROUP BY recorded_by`
      )
      .all(sid)) as Array<Record<string, unknown>>;

    const classStudentsRows = (await db
      .prepare(
        `SELECT ta.teacher_user_id, st.id AS student_id
         FROM teacher_assignments ta
         JOIN students st ON st.school_id = ta.school_id AND st.class_id = ta.class_id AND st.status = 'ACTIVE'
         WHERE ta.school_id = ? AND COALESCE(ta.is_active, 1) = 1`
      )
      .all(sid)) as Array<{ teacher_user_id: number; student_id: number }>;

    const enrolledStudentsRows = (await db
      .prepare(
        `SELECT ta.teacher_user_id, sse.student_id
         FROM teacher_assignments ta
         JOIN student_subject_enrolments sse
           ON sse.school_id = ta.school_id
           AND sse.subject_id = ta.subject_id
           AND sse.academic_year_id = ta.academic_year_id
           AND sse.status = 'ACTIVE'
         JOIN students st ON st.id = sse.student_id AND st.school_id = ta.school_id AND st.status = 'ACTIVE'
         WHERE ta.school_id = ? AND COALESCE(ta.is_active, 1) = 1
           AND (st.class_id = ta.class_id OR sse.class_id = ta.class_id)`
      )
      .all(sid)) as Array<{ teacher_user_id: number; student_id: number }>;

    const marksByTeacher = new Map<number, Record<string, unknown>>();
    for (const r of marksSummaryRows) {
      marksByTeacher.set(Number(r.teacher_user_id), r);
    }

    const uniqueByTeacher = new Map<number, Set<number>>();
    for (const r of classStudentsRows) {
      const tid = Number(r.teacher_user_id);
      if (!uniqueByTeacher.has(tid)) uniqueByTeacher.set(tid, new Set());
      uniqueByTeacher.get(tid)!.add(Number(r.student_id));
    }
    const enrolledByTeacher = new Map<number, Set<number>>();
    for (const r of enrolledStudentsRows) {
      const tid = Number(r.teacher_user_id);
      if (!enrolledByTeacher.has(tid)) enrolledByTeacher.set(tid, new Set());
      enrolledByTeacher.get(tid)!.add(Number(r.student_id));
      if (!uniqueByTeacher.has(tid)) uniqueByTeacher.set(tid, new Set());
      uniqueByTeacher.get(tid)!.add(Number(r.student_id));
    }

    const enriched = teachers.map((t) => {
      const tid = Number(t.id);
      const tAssignments = assignments.filter((a) => Number(a.teacher_user_id) === tid);
      const distinctClasses = new Set(tAssignments.map((a) => Number(a.class_id)));
      const distinctSubjects = new Set(tAssignments.map((a) => Number(a.subject_id)));
      const m = marksByTeacher.get(tid);

      return {
        ...t,
        teacher_id_number: String(t.staff_code || ''),
        assignments: tAssignments,
        workload: {
          assignedClasses: distinctClasses.size,
          assignedSubjects: distinctSubjects.size,
          assignmentPairs: tAssignments.length,
          expectedStudents: tAssignments.reduce((acc, a) => acc + Number(a.class_student_count || 0), 0),
          uniqueStudents: uniqueByTeacher.get(tid)?.size || 0,
          enrolledStudents: enrolledByTeacher.get(tid)?.size || 0,
          draftCount: Number(m?.draft_count || 0),
          submittedCount: Number(m?.submitted_count || 0),
          approvedCount: Number(m?.approved_count || 0),
          returnedCount: Number(m?.returned_count || 0),
          publishedCount: Number(m?.published_count || 0),
          totalEntries: Number(m?.total_entries || 0),
        },
      };
    });

    res.json({ teachers: enriched, assignments });
  }
);

teacherPortalRouter.post(
  '/school/teachers',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    try {
      await assertTenantQuota(sid, { kind: 'mutation' });
      await assertTenantQuota(sid, { kind: 'staff' });
    } catch (err) {
      if (handleQuotaError(res, err)) return;
      throw err;
    }

    const policy = await getAuthPolicySettings();
    const minLen = policy.auth_min_password_length;
    const {
      fullName,
      email,
      phone,
      password,
      language,
      teacherIdNumber,
      departmentId,
      jobTitle,
      qualifications,
      specialization,
      employmentType,
      hireDate,
      assignments,
    } = req.body ?? {};

    if (!fullName || !email || !password || String(password).length < minLen) {
      res.status(400).json({ error: `Teacher full name, email, and password (minimum ${minLen} characters) are required.` });
      return;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    if (await db.prepare(`SELECT id FROM users WHERE email = ?`).get(cleanEmail)) {
      res.status(409).json({ error: 'A user with this email address already exists.' });
      return;
    }

    const cleanStaffCode = String(teacherIdNumber || '').trim() || (await generateUniqueTeacherCode(sid));
    if (
      await db
        .prepare(`SELECT id FROM staff_profiles WHERE school_id = ? AND staff_code = ?`)
        .get(sid, cleanStaffCode)
    ) {
      res.status(409).json({ error: `Teacher ID number "${cleanStaffCode}" is already assigned in this school.` });
      return;
    }

    const created = await db.transaction(async () => {
      const userInsert = await db
        .prepare(
          `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, is_active)
           VALUES (?, ?, ?, ?, ?, 'teacher', ?, 1)`
        )
        .run(
          sid,
          String(fullName).trim(),
          cleanEmail,
          String(phone || '').trim(),
          hashPassword(String(password)),
          language === 'fr' ? 'fr' : 'en'
        );
      const teacherUserId = Number(userInsert.lastInsertRowid);

      await db
        .prepare(
          `INSERT INTO staff_profiles (
            school_id, user_id, department_id, staff_code, job_title, qualifications, specialization,
            employment_type, employment_status, hire_date
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
        )
        .run(
          sid,
          teacherUserId,
          departmentId ? Number(departmentId) : null,
          cleanStaffCode,
          String(jobTitle || 'Subject Teacher').trim(),
          String(qualifications || '').trim(),
          String(specialization || '').trim(),
          String(employmentType || 'FULL_TIME').toUpperCase(),
          String(hireDate || new Date().toISOString().slice(0, 10)).trim()
        );

      let assignedCount = 0;
      if (Array.isArray(assignments)) {
        const insAssign = db.prepare(
          `INSERT OR IGNORE INTO teacher_assignments (
            school_id, teacher_user_id, class_id, subject_id, academic_year_id, trade_id, stream_id, term, marks_deadline, notes, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        );
        for (const a of assignments) {
          const cid = Number(a?.classId);
          const subId = Number(a?.subjectId);
          const ayId = Number(a?.academicYearId);
          if (!cid || !subId || !ayId) continue;

          const cls = await db
            .prepare(`SELECT id, trade_id, stream_id FROM classes WHERE id = ? AND school_id = ?`)
            .get<{ id: number; trade_id: number | null; stream_id: number | null }>(cid, sid);
          const subj = await db.prepare(`SELECT id FROM subjects WHERE id = ? AND school_id = ?`).get(subId, sid);
          const ay = await db.prepare(`SELECT id FROM academic_years WHERE id = ? AND school_id = ?`).get(ayId, sid);
          if (!cls || !subj || !ay) continue;

          const r = await insAssign.run(
            sid,
            teacherUserId,
            cid,
            subId,
            ayId,
            a?.tradeId ? Number(a.tradeId) : cls.trade_id,
            a?.streamId ? Number(a.streamId) : cls.stream_id,
            String(a?.term || 'ALL').trim(),
            String(a?.marksDeadline || '').trim(),
            String(a?.notes || '').trim()
          );
          if (r.changes > 0) assignedCount += 1;
        }
      }

      return { teacherUserId, teacherIdNumber: cleanStaffCode, assignedCount };
    });

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'teacher_user',
      entityId: created.teacherUserId,
      action: 'TEACHER_PROVISIONED',
      details: {
        email: cleanEmail,
        teacherIdNumber: created.teacherIdNumber,
        assignedCount: created.assignedCount,
      },
      ipAddress: req.ip,
    });

    res.status(201).json({
      id: created.teacherUserId,
      teacherIdNumber: created.teacherIdNumber,
      assignedCount: created.assignedCount,
    });
  }
);

teacherPortalRouter.patch(
  '/school/teachers/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    try {
      await assertTenantQuota(sid, { kind: 'mutation' });
    } catch (err) {
      if (handleQuotaError(res, err)) return;
      throw err;
    }

    const teacherUserId = Number(req.params.id);
    const existing = await db
      .prepare(`SELECT id, email, is_active FROM users WHERE id = ? AND school_id = ? AND role = 'teacher'`)
      .get<{ id: number; email: string; is_active: number }>(teacherUserId, sid);

    if (!existing) {
      res.status(404).json({ error: 'Teacher account not found in this school.' });
      return;
    }

    const {
      fullName,
      email,
      phone,
      language,
      teacherIdNumber,
      departmentId,
      jobTitle,
      qualifications,
      specialization,
      employmentType,
      hireDate,
      status,
    } = req.body ?? {};

    let nextEmail = existing.email;
    if (email !== undefined && String(email).trim()) {
      const candidate = String(email).trim().toLowerCase();
      const clash = await db.prepare(`SELECT id FROM users WHERE email = ? AND id != ?`).get(candidate, teacherUserId);
      if (clash) {
        res.status(409).json({ error: 'Another user already uses that email address.' });
        return;
      }
      nextEmail = candidate;
    }

    let nextStaffCode: string | undefined;
    if (teacherIdNumber !== undefined) {
      const candidateCode = String(teacherIdNumber).trim();
      if (!candidateCode) {
        res.status(400).json({ error: 'Teacher ID number cannot be blank.' });
        return;
      }
      const codeClash = await db
        .prepare(`SELECT user_id FROM staff_profiles WHERE school_id = ? AND staff_code = ? AND user_id != ?`)
        .get(sid, candidateCode, teacherUserId);
      if (codeClash) {
        res.status(409).json({ error: `Teacher ID number "${candidateCode}" is already assigned.` });
        return;
      }
      nextStaffCode = candidateCode;
    }

    const normalizedStatus = status !== undefined ? String(status).toUpperCase() : undefined;
    if (normalizedStatus && !['ACTIVE', 'SUSPENDED', 'INACTIVE', 'ON_LEAVE'].includes(normalizedStatus)) {
      res.status(400).json({ error: 'Status must be ACTIVE, SUSPENDED, INACTIVE, or ON_LEAVE.' });
      return;
    }

    const nextActiveFlag =
      normalizedStatus === 'SUSPENDED' || normalizedStatus === 'INACTIVE'
        ? 0
        : normalizedStatus === 'ACTIVE'
          ? 1
          : null;

    if (nextActiveFlag === 1 && existing.is_active === 0) {
      try {
        await assertTenantQuota(sid, { kind: 'staff' });
      } catch (err) {
        if (handleQuotaError(res, err)) return;
        throw err;
      }
    }

    const fallbackCode = nextStaffCode || (await generateUniqueTeacherCode(sid));

    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE users SET
            full_name = COALESCE(?, full_name),
            email = ?,
            phone = COALESCE(?, phone),
            language = COALESCE(?, language),
            is_active = COALESCE(?, is_active)
           WHERE id = ? AND school_id = ?`
        )
        .run(
          fullName !== undefined ? String(fullName).trim() : null,
          nextEmail,
          phone !== undefined ? String(phone).trim() : null,
          language === 'fr' ? 'fr' : language === 'en' ? 'en' : null,
          nextActiveFlag,
          teacherUserId,
          sid
        );

      await db
        .prepare(
          `INSERT INTO staff_profiles (school_id, user_id, staff_code)
           VALUES (?, ?, ?)
           ON CONFLICT(user_id) DO NOTHING`
        )
        .run(sid, teacherUserId, fallbackCode);

      await db
        .prepare(
          `UPDATE staff_profiles SET
            department_id = CASE WHEN ? = 1 THEN ? ELSE department_id END,
            staff_code = COALESCE(?, staff_code),
            job_title = COALESCE(?, job_title),
            qualifications = COALESCE(?, qualifications),
            specialization = COALESCE(?, specialization),
            employment_type = COALESCE(?, employment_type),
            employment_status = COALESCE(?, employment_status),
            hire_date = COALESCE(?, hire_date),
            updated_at = datetime('now')
           WHERE user_id = ? AND school_id = ?`
        )
        .run(
          departmentId !== undefined ? 1 : 0,
          departmentId ? Number(departmentId) : null,
          nextStaffCode ?? null,
          jobTitle !== undefined ? String(jobTitle).trim() : null,
          qualifications !== undefined ? String(qualifications).trim() : null,
          specialization !== undefined ? String(specialization).trim() : null,
          employmentType !== undefined ? String(employmentType).toUpperCase() : null,
          normalizedStatus ?? null,
          hireDate !== undefined ? String(hireDate).trim() : null,
          teacherUserId,
          sid
        );

      if (nextActiveFlag === 0) {
        await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(teacherUserId);
      }
    });

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'teacher_user',
      entityId: teacherUserId,
      action: normalizedStatus ? `TEACHER_STATUS_${normalizedStatus}` : 'TEACHER_UPDATED',
      details: { email: nextEmail, teacherIdNumber: nextStaffCode },
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

teacherPortalRouter.post(
  '/school/teachers/:id/reset-password',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    try {
      await assertTenantQuota(sid, { kind: 'mutation' });
    } catch (err) {
      if (handleQuotaError(res, err)) return;
      throw err;
    }

    const policy = await getAuthPolicySettings();
    const minLen = policy.auth_min_password_length;
    const teacherUserId = Number(req.params.id);
    const provided = req.body?.newPassword ? String(req.body.newPassword) : '';
    const useResetLink = !provided;
    if (!useResetLink && provided.length < minLen) {
      res.status(400).json({ error: `New password must be at least ${minLen} characters.` });
      return;
    }

    const existing = await db
      .prepare(`SELECT id, full_name, email FROM users WHERE id = ? AND school_id = ? AND role = 'teacher'`)
      .get<{ id: number; full_name: string; email: string }>(teacherUserId, sid);
    if (!existing) {
      res.status(404).json({ error: 'Teacher account not found in this school.' });
      return;
    }

    const rawResetToken = useResetLink ? crypto.randomBytes(24).toString('hex') : '';
    const resetExpiresAt = useResetLink
      ? new Date(Date.now() + policy.auth_reset_expiry_minutes * 60 * 1000).toISOString()
      : null;

    await db.transaction(async () => {
      if (useResetLink && rawResetToken && resetExpiresAt) {
        await db
          .prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`)
          .run(teacherUserId);
        await db
          .prepare(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`)
          .run(teacherUserId, hashToken(rawResetToken), resetExpiresAt);
        await db
          .prepare(`UPDATE users SET must_change_password = 1, last_password_changed_at = datetime('now') WHERE id = ? AND school_id = ?`)
          .run(teacherUserId, sid);
      } else {
        await db
          .prepare(`UPDATE users SET password_hash = ?, must_change_password = 1, last_password_changed_at = datetime('now') WHERE id = ? AND school_id = ?`)
          .run(hashPassword(provided), teacherUserId, sid);
      }
      await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(teacherUserId);
    });

    if (useResetLink && rawResetToken) {
      const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
      const resetLink = `${baseUrl}/?reset_token=${encodeURIComponent(rawResetToken)}`;
      const schoolRow = await db.prepare(`SELECT name FROM schools WHERE id = ?`).get<{ name: string }>(sid);
      await sendEmailNotification({
        schoolId: sid,
        to: existing.email,
        subject: `[${schoolRow?.name || 'KRR GLOBAL'}] Teacher Password Reset`,
        category: 'PASSWORD_RESET',
        html: `<p>Dear ${escapeHtml(existing.full_name || existing.email)},</p>
               <p>A school administrator initiated a password reset for your Teacher Portal account. Use this single-use link within ${policy.auth_reset_expiry_minutes} minutes:</p>
               <p><a href="${escapeHtml(resetLink)}">${escapeHtml(resetLink)}</a></p>`,
      });
    }

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'teacher_user',
      entityId: teacherUserId,
      action: 'TEACHER_PASSWORD_RESET_BY_ADMIN',
      details: { email: existing.email, resetMethod: useResetLink ? 'RESET_LINK_EMAIL' : 'EXPLICIT_PASSWORD' },
      ipAddress: req.ip,
    });

    res.json({
      ok: true,
      mustChangePassword: true,
      resetMethod: useResetLink ? 'RESET_LINK_EMAIL' : 'EXPLICIT_PASSWORD',
      resetExpiresAt: resetExpiresAt ?? undefined,
      sessionsRevoked: true,
    });
  }
);

teacherPortalRouter.put(
  '/school/teachers/:id/assignments',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    try {
      await assertTenantQuota(sid, { kind: 'mutation' });
    } catch (err) {
      if (handleQuotaError(res, err)) return;
      throw err;
    }

    const teacherUserId = Number(req.params.id);
    const teacher = await db
      .prepare(`SELECT id FROM users WHERE id = ? AND school_id = ? AND role = 'teacher'`)
      .get(teacherUserId, sid);
    if (!teacher) {
      res.status(404).json({ error: 'Teacher account not found in this school.' });
      return;
    }

    const { assignments, replaceAll } = req.body ?? {};
    if (!Array.isArray(assignments)) {
      res.status(400).json({ error: 'assignments array is required.' });
      return;
    }

    const result = await db.transaction(async () => {
      if (replaceAll !== false) {
        await db.prepare(`DELETE FROM teacher_assignments WHERE school_id = ? AND teacher_user_id = ?`).run(sid, teacherUserId);
      }

      const stmt = db.prepare(
        `INSERT INTO teacher_assignments (
          school_id, teacher_user_id, class_id, subject_id, academic_year_id,
          trade_id, stream_id, term, marks_deadline, notes, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        ON CONFLICT(school_id, teacher_user_id, class_id, subject_id, academic_year_id) DO UPDATE SET
          trade_id = excluded.trade_id,
          stream_id = excluded.stream_id,
          term = excluded.term,
          marks_deadline = excluded.marks_deadline,
          notes = excluded.notes,
          is_active = 1`
      );

      let saved = 0;
      for (const a of assignments) {
        const cid = Number(a?.classId);
        const subId = Number(a?.subjectId);
        const ayId = Number(a?.academicYearId);
        if (!cid || !subId || !ayId) continue;

        const cls = await db
          .prepare(`SELECT id, trade_id, stream_id FROM classes WHERE id = ? AND school_id = ?`)
          .get<{ id: number; trade_id: number | null; stream_id: number | null }>(cid, sid);
        const subj = await db.prepare(`SELECT id FROM subjects WHERE id = ? AND school_id = ?`).get(subId, sid);
        const ay = await db.prepare(`SELECT id FROM academic_years WHERE id = ? AND school_id = ?`).get(ayId, sid);
        if (!cls || !subj || !ay) {
          throw new Error('One or more classes, subjects, or academic years do not belong to this school.');
        }

        await stmt.run(
          sid,
          teacherUserId,
          cid,
          subId,
          ayId,
          a?.tradeId ? Number(a.tradeId) : cls.trade_id,
          a?.streamId ? Number(a.streamId) : cls.stream_id,
          String(a?.term || 'ALL').trim(),
          String(a?.marksDeadline || '').trim(),
          String(a?.notes || '').trim()
        );
        saved += 1;
      }
      return saved;
    });

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'teacher_assignments',
      entityId: teacherUserId,
      action: 'TEACHER_ASSIGNMENTS_UPDATED',
      details: { count: result },
      ipAddress: req.ip,
    });

    res.json({ ok: true, saved: result });
  }
);

teacherPortalRouter.get(
  '/school/teachers/:id/students',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const teacherUserId = Number(req.params.id);
    if (!Number.isFinite(teacherUserId) || teacherUserId <= 0) {
      res.status(400).json({ error: 'Invalid teacher ID.' });
      return;
    }

    const teacher = (await db
      .prepare(
        `SELECT u.id, u.full_name, u.email, sp.staff_code
         FROM users u
         LEFT JOIN staff_profiles sp ON sp.user_id = u.id
         WHERE u.id = ? AND u.school_id = ? AND u.role = 'teacher'
         LIMIT 1`
      )
      .get(teacherUserId, sid)) as
      | { id: number; full_name: string; email: string; staff_code?: string }
      | undefined;
    if (!teacher) {
      res.status(404).json({ error: 'Teacher account not found in this school.' });
      return;
    }

    const allocations = (await db
      .prepare(
        `SELECT ta.id, ta.class_id, ta.subject_id, ta.academic_year_id, ta.term,
                c.name AS class_name, c.section AS class_section,
                s.name AS subject_name, s.code AS subject_code, s.coefficient,
                ay.name AS academic_year_name
         FROM teacher_assignments ta
         JOIN classes c ON c.id = ta.class_id
         JOIN subjects s ON s.id = ta.subject_id
         JOIN academic_years ay ON ay.id = ta.academic_year_id
         WHERE ta.school_id = ? AND ta.teacher_user_id = ? AND COALESCE(ta.is_active, 1) = 1
         ORDER BY ay.is_current DESC, c.level_order ASC, s.name ASC`
      )
      .all(sid, teacherUserId)) as Array<{
      id: number;
      class_id: number;
      subject_id: number;
      academic_year_id: number;
      term: string;
      class_name: string;
      class_section: string;
      subject_name: string;
      subject_code: string;
      coefficient: number;
      academic_year_name: string;
    }>;

    const students = (await db
      .prepare(
        `SELECT st.id, st.student_reg_no, st.full_name, st.gender, st.class_id, st.academic_year_id, st.status,
                c.name AS class_name, c.section AS class_section,
                p.full_name AS parent_name, p.phone AS parent_phone
         FROM students st
         LEFT JOIN classes c ON c.id = st.class_id
         LEFT JOIN parents p ON p.id = st.parent_id
         WHERE st.school_id = ? AND st.status = 'ACTIVE'
         ORDER BY c.level_order ASC, st.full_name ASC`
      )
      .all(sid)) as Array<{
      id: number;
      student_reg_no: string;
      full_name: string;
      gender: string;
      class_id: number;
      academic_year_id: number;
      status: string;
      class_name: string;
      class_section: string;
      parent_name: string;
      parent_phone: string;
    }>;

    const enrolments = (await db
      .prepare(
        `SELECT sse.student_id, sse.subject_id, sse.academic_year_id, sse.class_id, sse.status
         FROM student_subject_enrolments sse
         WHERE sse.school_id = ? AND sse.status = 'ACTIVE'`
      )
      .all(sid)) as Array<{
      student_id: number;
      subject_id: number;
      academic_year_id: number;
      class_id: number | null;
      status: string;
    }>;

    const allocClassSet = new Set(allocations.map((a) => Number(a.class_id)));
    const enrolsByStudent = new Map<number, typeof enrolments>();
    for (const e of enrolments) {
      const stId = Number(e.student_id);
      if (!enrolsByStudent.has(stId)) enrolsByStudent.set(stId, []);
      enrolsByStudent.get(stId)!.push(e);
    }

    const enrichedStudents = students.map((st) => {
      const stEnrols = enrolsByStudent.get(Number(st.id)) || [];
      const enrolledAllocationIds: number[] = [];
      for (const a of allocations) {
        const hasEnrol = stEnrols.some(
          (e) =>
            Number(e.subject_id) === Number(a.subject_id) &&
            Number(e.academic_year_id) === Number(a.academic_year_id) &&
            (Number(st.class_id) === Number(a.class_id) || Number(e.class_id || 0) === Number(a.class_id))
        );
        if (hasEnrol) enrolledAllocationIds.push(Number(a.id));
      }
      const inTeacherClass = allocClassSet.has(Number(st.class_id));
      return {
        ...st,
        inTeacherClass,
        enrolledAllocationIds,
        isAssignedToTeacher: enrolledAllocationIds.length > 0,
      };
    });

    res.json({
      teacher: {
        id: teacher.id,
        full_name: teacher.full_name,
        email: teacher.email,
        teacher_id_number: String(teacher.staff_code || `TCH-${teacher.id}`),
      },
      allocations,
      students: enrichedStudents,
    });
  }
);

teacherPortalRouter.post(
  '/school/teachers/:id/students',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'academics:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    try {
      await assertTenantQuota(sid, { kind: 'mutation' });
    } catch (err) {
      if (handleQuotaError(res, err)) return;
      throw err;
    }

    const teacherUserId = Number(req.params.id);
    const teacher = await db
      .prepare(`SELECT id, full_name FROM users WHERE id = ? AND school_id = ? AND role = 'teacher' LIMIT 1`)
      .get<{ id: number; full_name: string }>(teacherUserId, sid);
    if (!teacher) {
      res.status(404).json({ error: 'Teacher account not found in this school.' });
      return;
    }

    const action = String(req.body?.action || 'ASSIGN').toUpperCase();
    if (!['ASSIGN', 'UNASSIGN', 'SYNC_CLASS_STUDENTS'].includes(action)) {
      res.status(400).json({ error: 'action must be ASSIGN, UNASSIGN, or SYNC_CLASS_STUDENTS.' });
      return;
    }

    const moveToClass = Boolean(req.body?.moveToClass);
    const rawAllocIds: number[] = Array.isArray(req.body?.assignmentIds)
      ? req.body.assignmentIds.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];
    const rawStudentIds: number[] = Array.isArray(req.body?.studentIds)
      ? req.body.studentIds.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
      : [];

    const allTeacherAllocs = (await db
      .prepare(
        `SELECT ta.id, ta.class_id, ta.subject_id, ta.academic_year_id,
                s.name AS subject_name, s.code AS subject_code, s.coefficient
         FROM teacher_assignments ta
         JOIN subjects s ON s.id = ta.subject_id
         WHERE ta.school_id = ? AND ta.teacher_user_id = ? AND COALESCE(ta.is_active, 1) = 1`
      )
      .all(sid, teacherUserId)) as Array<{
      id: number;
      class_id: number;
      subject_id: number;
      academic_year_id: number;
      subject_name: string;
      subject_code: string;
      coefficient: number;
    }>;

    if (allTeacherAllocs.length === 0) {
      res.status(400).json({ error: 'Assign at least one class and subject to this teacher first.' });
      return;
    }

    const selectedAllocs =
      rawAllocIds.length > 0
        ? allTeacherAllocs.filter((a) => rawAllocIds.includes(Number(a.id)))
        : allTeacherAllocs;

    if (selectedAllocs.length === 0) {
      res.status(400).json({ error: 'No matching active class-subject allocations found for this teacher.' });
      return;
    }

    let updatedCount = 0;
    let movedStudentsCount = 0;

    if (action === 'SYNC_CLASS_STUDENTS') {
      for (const a of selectedAllocs) {
        const classStudents = (await db
          .prepare(`SELECT id FROM students WHERE school_id = ? AND class_id = ? AND status = 'ACTIVE'`)
          .all(sid, a.class_id)) as Array<{ id: number }>;
        const csa = await db
          .prepare(
            `SELECT id, curriculum_version_id, coefficient, ca_weight_pct, practical_weight_pct, exam_weight_pct, has_practical, is_compulsory
             FROM class_subject_assignments
             WHERE school_id = ? AND academic_year_id = ? AND subject_id = ? AND (class_id = ? OR class_id IS NULL)
             ORDER BY CASE WHEN class_id = ? THEN 0 ELSE 1 END LIMIT 1`
          )
          .get<{
            id: number;
            curriculum_version_id: number | null;
            coefficient: number;
            ca_weight_pct: number;
            practical_weight_pct: number;
            exam_weight_pct: number;
            has_practical: number;
            is_compulsory: number;
          }>(sid, a.academic_year_id, a.subject_id, a.class_id, a.class_id);

        for (const st of classStudents) {
          await db
            .prepare(
              `INSERT INTO student_subject_enrolments (
                school_id, student_id, academic_year_id, class_id, subject_id,
                assignment_id, curriculum_version_id, enrolment_type,
                subject_name_snapshot, subject_code_snapshot, coefficient_snapshot,
                ca_weight_pct, practical_weight_pct, exam_weight_pct, has_practical, status
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
              ON CONFLICT(school_id, student_id, academic_year_id, subject_id) DO UPDATE SET
                class_id = excluded.class_id,
                status = 'ACTIVE'`
            )
            .run(
              sid,
              st.id,
              a.academic_year_id,
              a.class_id,
              a.subject_id,
              csa?.id ?? null,
              csa?.curriculum_version_id ?? null,
              Number(csa?.is_compulsory ?? 1) === 1 ? 'COMPULSORY' : 'ELECTIVE',
              a.subject_name || '',
              a.subject_code || '',
              Number(csa?.coefficient ?? a.coefficient ?? 1),
              Number(csa?.ca_weight_pct ?? 30),
              Number(csa?.practical_weight_pct ?? 0),
              Number(csa?.exam_weight_pct ?? 70),
              Number(csa?.has_practical ?? 0)
            );
          updatedCount += 1;
        }
      }
    } else {
      if (rawStudentIds.length === 0) {
        res.status(400).json({ error: 'Select at least one registered student.' });
        return;
      }

      const stPlaceholders = rawStudentIds.map(() => '?').join(',');
      const validStudents = (await db
        .prepare(`SELECT id, class_id FROM students WHERE school_id = ? AND status = 'ACTIVE' AND id IN (${stPlaceholders})`)
        .all(sid, ...rawStudentIds)) as Array<{ id: number; class_id: number }>;

      if (validStudents.length === 0) {
        res.status(404).json({ error: 'No active registered students found in this school for the selected IDs.' });
        return;
      }

      if (action === 'UNASSIGN') {
        for (const a of selectedAllocs) {
          for (const st of validStudents) {
            const upd = await db
              .prepare(
                `UPDATE student_subject_enrolments
                 SET status = 'INACTIVE'
                 WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND subject_id = ? AND status = 'ACTIVE'`
              )
              .run(sid, st.id, a.academic_year_id, a.subject_id);
            updatedCount += Number(upd.changes || 0);
          }
        }
      } else {
        const distinctTargetClassIds = Array.from(new Set(selectedAllocs.map((a) => Number(a.class_id))));
        const singleTargetClassId = distinctTargetClassIds.length === 1 ? distinctTargetClassIds[0] : null;

        for (const st of validStudents) {
          if (moveToClass && singleTargetClassId && Number(st.class_id) !== singleTargetClassId) {
            await db
              .prepare(`UPDATE students SET class_id = ? WHERE id = ? AND school_id = ?`)
              .run(singleTargetClassId, st.id, sid);
            movedStudentsCount += 1;
          }
        }

        for (const a of selectedAllocs) {
          const csa = await db
            .prepare(
              `SELECT id, curriculum_version_id, coefficient, ca_weight_pct, practical_weight_pct, exam_weight_pct, has_practical, is_compulsory
               FROM class_subject_assignments
               WHERE school_id = ? AND academic_year_id = ? AND subject_id = ? AND (class_id = ? OR class_id IS NULL)
               ORDER BY CASE WHEN class_id = ? THEN 0 ELSE 1 END LIMIT 1`
            )
            .get<{
              id: number;
              curriculum_version_id: number | null;
              coefficient: number;
              ca_weight_pct: number;
              practical_weight_pct: number;
              exam_weight_pct: number;
              has_practical: number;
              is_compulsory: number;
            }>(sid, a.academic_year_id, a.subject_id, a.class_id, a.class_id);

          for (const st of validStudents) {
            await db
              .prepare(
                `INSERT INTO student_subject_enrolments (
                  school_id, student_id, academic_year_id, class_id, subject_id,
                  assignment_id, curriculum_version_id, enrolment_type,
                  subject_name_snapshot, subject_code_snapshot, coefficient_snapshot,
                  ca_weight_pct, practical_weight_pct, exam_weight_pct, has_practical, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
                ON CONFLICT(school_id, student_id, academic_year_id, subject_id) DO UPDATE SET
                  class_id = excluded.class_id,
                  status = 'ACTIVE'`
              )
              .run(
                sid,
                st.id,
                a.academic_year_id,
                a.class_id,
                a.subject_id,
                csa?.id ?? null,
                csa?.curriculum_version_id ?? null,
                Number(csa?.is_compulsory ?? 1) === 1 ? 'COMPULSORY' : 'ELECTIVE',
                a.subject_name || '',
                a.subject_code || '',
                Number(csa?.coefficient ?? a.coefficient ?? 1),
                Number(csa?.ca_weight_pct ?? 30),
                Number(csa?.practical_weight_pct ?? 0),
                Number(csa?.exam_weight_pct ?? 70),
                Number(csa?.has_practical ?? 0)
              );
            updatedCount += 1;
          }
        }
      }
    }

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'teacher_student_assignments',
      entityId: teacherUserId,
      action:
        action === 'UNASSIGN'
          ? 'TEACHER_STUDENTS_UNASSIGNED'
          : action === 'SYNC_CLASS_STUDENTS'
            ? 'TEACHER_CLASS_STUDENTS_SYNCED'
            : 'TEACHER_STUDENTS_ASSIGNED',
      details: {
        action,
        assignmentIds: selectedAllocs.map((a) => a.id),
        studentCount: rawStudentIds.length,
        updatedCount,
        movedStudentsCount,
      },
      ipAddress: req.ip,
    });

    res.json({
      ok: true,
      action,
      updatedCount,
      movedStudentsCount,
      teacherName: teacher.full_name,
    });
  }
);

teacherPortalRouter.get(
  '/school/marks-submissions',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:review', 'secretary:view', 'secretary:manage', 'report_cards:export']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const canReviewMarks =
      ['platform_super_admin', 'school_owner', 'principal'].includes(req.user!.role) ||
      Boolean(req.user!.permissions?.includes('*') || req.user!.permissions?.includes('marks:review'));
    const classId = req.query.classId ? Number(req.query.classId) : null;
    const subjectId = req.query.subjectId ? Number(req.query.subjectId) : null;
    const teacherUserId = req.query.teacherUserId ? Number(req.query.teacherUserId) : null;
    const term = req.query.term ? String(req.query.term).trim() : null;
    const status = req.query.status ? String(req.query.status).trim().toUpperCase() : null;

    let where = `ar.school_id = ?`;
    const params: unknown[] = [sid];
    if (classId) {
      where += ` AND ar.class_id = ?`;
      params.push(classId);
    }
    if (subjectId) {
      where += ` AND ar.subject_id = ?`;
      params.push(subjectId);
    }
    if (teacherUserId) {
      where += ` AND ar.recorded_by = ?`;
      params.push(teacherUserId);
    }
    if (term) {
      where += ` AND ar.term = ?`;
      params.push(term);
    }
    if (status) {
      where += ` AND COALESCE(ar.submission_status, CASE WHEN ar.is_published = 1 THEN 'PUBLISHED' ELSE 'DRAFT' END) = ?`;
      params.push(status);
    }

    const entries = await db
      .prepare(
        `SELECT ar.*, st.full_name AS student_name, st.student_reg_no,
                c.name AS class_name, s.name AS subject_name, s.code AS subject_code,
                ay.name AS academic_year_name,
                u.full_name AS teacher_name,
                rev.full_name AS reviewer_name
         FROM academic_results ar
         JOIN students st ON st.id = ar.student_id
         JOIN classes c ON c.id = ar.class_id
         JOIN subjects s ON s.id = ar.subject_id
         JOIN academic_years ay ON ay.id = ar.academic_year_id
         LEFT JOIN users u ON u.id = ar.recorded_by
         LEFT JOIN users rev ON rev.id = ar.reviewed_by
         WHERE ${where}
         ORDER BY ar.updated_at DESC, ar.id DESC
         LIMIT 250`
      )
      .all(...params);

    const progress = await db
      .prepare(
        `SELECT ta.teacher_user_id, u.full_name AS teacher_name, sp.staff_code AS teacher_id_number,
                ta.class_id, c.name AS class_name,
                ta.subject_id, s.name AS subject_name, s.code AS subject_code,
                ta.academic_year_id, ay.name AS academic_year_name,
                ta.term AS assigned_term, ta.marks_deadline,
                (SELECT COUNT(DISTINCT st.id) FROM students st WHERE st.school_id = ta.school_id AND st.status = 'ACTIVE' AND (st.class_id = ta.class_id OR EXISTS (SELECT 1 FROM student_subject_enrolments sse WHERE sse.school_id = ta.school_id AND sse.student_id = st.id AND sse.subject_id = ta.subject_id AND sse.academic_year_id = ta.academic_year_id AND sse.class_id = ta.class_id AND sse.status = 'ACTIVE'))) AS class_students,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id) AS entered_count,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id AND ar.submission_status = 'SUBMITTED') AS submitted_count,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id AND ar.submission_status = 'APPROVED') AS approved_count,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id AND ar.submission_status = 'RETURNED_FOR_CORRECTION') AS returned_count,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id AND (ar.submission_status = 'PUBLISHED' OR ar.is_published = 1)) AS published_count
         FROM teacher_assignments ta
         JOIN users u ON u.id = ta.teacher_user_id
         LEFT JOIN staff_profiles sp ON sp.user_id = u.id
         JOIN classes c ON c.id = ta.class_id
         JOIN subjects s ON s.id = ta.subject_id
         JOIN academic_years ay ON ay.id = ta.academic_year_id
         WHERE ta.school_id = ? AND COALESCE(ta.is_active, 1) = 1
         ORDER BY c.level_order ASC, s.name ASC`
      )
      .all(sid);

    const logs = await db
      .prepare(
        `SELECT msl.*, tu.full_name AS teacher_name, au.full_name AS actor_name,
                c.name AS class_name, s.name AS subject_name, ay.name AS academic_year_name
         FROM marks_submission_logs msl
         LEFT JOIN users tu ON tu.id = msl.teacher_user_id
         LEFT JOIN users au ON au.id = msl.actor_user_id
         LEFT JOIN classes c ON c.id = msl.class_id
         LEFT JOIN subjects s ON s.id = msl.subject_id
         LEFT JOIN academic_years ay ON ay.id = msl.academic_year_id
         WHERE msl.school_id = ?
         ORDER BY msl.created_at DESC, msl.id DESC
         LIMIT 60`
      )
      .all(sid);

    res.json({ entries, progress, logs, canReview: canReviewMarks });
  }
);

teacherPortalRouter.post(
  '/school/marks-submissions/review',
  authenticate,
  requireSchoolContext,
  requirePermission('marks:review'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    try {
      await assertTenantQuota(sid, { kind: 'mutation' });
    } catch (err) {
      if (handleQuotaError(res, err)) return;
      throw err;
    }

    const { action, resultIds, classId, subjectId, academicYearId, term, note } = req.body ?? {};
    const validActions = ['APPROVE', 'RETURN_FOR_CORRECTION', 'PUBLISH'] as const;
    if (!validActions.includes(action)) {
      res.status(400).json({ error: 'action must be APPROVE, RETURN_FOR_CORRECTION, or PUBLISH.' });
      return;
    }
    if (action === 'RETURN_FOR_CORRECTION' && !String(note || '').trim()) {
      res.status(400).json({ error: 'A correction note is required when returning marks to a teacher.' });
      return;
    }

    const targetStatus =
      action === 'APPROVE'
        ? 'APPROVED'
        : action === 'PUBLISH'
          ? 'PUBLISHED'
          : 'RETURNED_FOR_CORRECTION';
    const nextPublished = action === 'PUBLISH' ? 1 : 0;
    const cleanNote = String(note || '').trim();

    let updatedRows = 0;
    let firstMeta: { teacher_user_id: number; academic_year_id: number; class_id: number; subject_id: number; term: string } | undefined;

    await db.transaction(async () => {
      if (Array.isArray(resultIds) && resultIds.length > 0) {
        const cleanIds = resultIds.map(Number).filter((n) => Number.isFinite(n) && n > 0);
        if (cleanIds.length === 0) return;
        const placeholders = cleanIds.map(() => '?').join(',');
        firstMeta = await db
          .prepare(
            `SELECT recorded_by AS teacher_user_id, academic_year_id, class_id, subject_id, term
             FROM academic_results WHERE school_id = ? AND id IN (${placeholders}) LIMIT 1`
          )
          .get<typeof firstMeta>(sid, ...cleanIds);

        const r = await db
          .prepare(
            `UPDATE academic_results SET
              submission_status = ?,
              is_published = ?,
              reviewed_by = ?,
              reviewed_at = datetime('now'),
              review_note = ?,
              updated_at = datetime('now')
             WHERE school_id = ? AND id IN (${placeholders})`
          )
          .run(targetStatus, nextPublished, req.user!.id, cleanNote, sid, ...cleanIds);
        updatedRows = r.changes;

        if (firstMeta) {
          await db
            .prepare(
              `UPDATE student_assessments SET
                submission_status = ?,
                reviewed_by = ?,
                reviewed_at = datetime('now'),
                review_note = ?,
                updated_at = datetime('now')
               WHERE school_id = ? AND class_id = ? AND subject_id = ? AND academic_year_id = ? AND term = ?`
            )
            .run(
              targetStatus,
              req.user!.id,
              cleanNote,
              sid,
              firstMeta.class_id,
              firstMeta.subject_id,
              firstMeta.academic_year_id,
              firstMeta.term
            );
        }
      } else if (classId && subjectId && term) {
        let where = `school_id = ? AND class_id = ? AND subject_id = ? AND term = ?`;
        const params: unknown[] = [sid, Number(classId), Number(subjectId), String(term).trim()];
        if (academicYearId) {
          where += ` AND academic_year_id = ?`;
          params.push(Number(academicYearId));
        }

        firstMeta = await db
          .prepare(
            `SELECT recorded_by AS teacher_user_id, academic_year_id, class_id, subject_id, term
             FROM academic_results WHERE ${where} LIMIT 1`
          )
          .get<typeof firstMeta>(...params);

        const r = await db
          .prepare(
            `UPDATE academic_results SET
              submission_status = ?,
              is_published = ?,
              reviewed_by = ?,
              reviewed_at = datetime('now'),
              review_note = ?,
              updated_at = datetime('now')
             WHERE ${where}`
          )
          .run(targetStatus, nextPublished, req.user!.id, cleanNote, ...params);
        updatedRows = r.changes;

        await db
          .prepare(
            `UPDATE student_assessments SET
              submission_status = ?,
              reviewed_by = ?,
              reviewed_at = datetime('now'),
              review_note = ?,
              updated_at = datetime('now')
             WHERE ${where}`
          )
          .run(targetStatus, req.user!.id, cleanNote, ...params);
      }

      if (updatedRows > 0 && firstMeta) {
        await db
          .prepare(
            `INSERT INTO marks_submission_logs (
              school_id, teacher_user_id, academic_year_id, class_id, subject_id, term,
              action, entries_count, status_snapshot, note, actor_user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            sid,
            firstMeta.teacher_user_id,
            firstMeta.academic_year_id,
            firstMeta.class_id,
            firstMeta.subject_id,
            firstMeta.term,
            action === 'APPROVE' ? 'APPROVED' : action === 'PUBLISH' ? 'PUBLISHED' : 'RETURNED_FOR_CORRECTION',
            updatedRows,
            targetStatus,
            cleanNote,
            req.user!.id
          );
      }
    });

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'academic_results_review',
      entityId: classId ? `${classId}:${subjectId}:${term}` : 'batch',
      action: `MARKS_${targetStatus}`,
      details: { updatedRows, note: cleanNote },
      ipAddress: req.ip,
    });

    if (updatedRows > 0 && firstMeta && firstMeta.teacher_user_id && firstMeta.teacher_user_id !== req.user!.id) {
      const clsRow = await db
        .prepare(`SELECT name FROM classes WHERE id = ? AND school_id = ?`)
        .get<{ name: string }>(firstMeta.class_id, sid);
      const subRow = await db
        .prepare(`SELECT name, code FROM subjects WHERE id = ? AND school_id = ?`)
        .get<{ name: string; code: string }>(firstMeta.subject_id, sid);
      const actorInfo = classifyMarksRecipientRole(req.user!.role);
      const msgSubject = `Marks ${targetStatus.replace(/_/g, ' ')}: ${clsRow?.name || 'Class'} · ${subRow?.code || subRow?.name || 'Subject'} (${firstMeta.term})`;
      const msgBody = [
        `Reviewed by: ${req.user!.full_name} (${actorInfo.label})`,
        `Decision: ${targetStatus.replace(/_/g, ' ')}`,
        `Entries Updated: ${updatedRows}`,
        cleanNote ? `Reviewer Note: ${cleanNote}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      await db
        .prepare(
          `INSERT INTO portal_messages (school_id, sender_user_id, recipient_user_id, subject, body, is_read)
           VALUES (?, ?, ?, ?, ?, 0)`
        )
        .run(sid, req.user!.id, firstMeta.teacher_user_id, msgSubject, msgBody);
    }

    res.json({ ok: true, updated: updatedRows, status: targetStatus });
  }
);

// ============================================================================
// B. DEDICATED TEACHER DASHBOARD & MARKS ENTRY WORKFLOW
// ============================================================================

teacherPortalRouter.get(
  '/teacher/dashboard',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:enter', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const teacherUserId =
      req.user!.role === 'teacher'
        ? req.user!.id
        : Number(req.query.teacherUserId || req.user!.id);

    const profile = await db
      .prepare(
        `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.language, u.is_active, u.created_at,
                sp.staff_code, sp.job_title, sp.qualifications, sp.specialization,
                sp.employment_type, sp.employment_status, sp.hire_date,
                d.name_en AS department_name, d.name_fr AS department_name_fr
         FROM users u
         LEFT JOIN staff_profiles sp ON sp.user_id = u.id
         LEFT JOIN departments d ON d.id = sp.department_id
         WHERE u.id = ? AND u.school_id = ?`
      )
      .get<Record<string, unknown>>(teacherUserId, sid);

    if (!profile) {
      res.status(404).json({ error: 'Teacher profile not found.' });
      return;
    }

    const assignments = (await db
      .prepare(
        `SELECT ta.*, c.name AS class_name, c.section AS class_section, c.education_system, c.pathway_type,
                s.name AS subject_name, s.code AS subject_code, s.coefficient,
                ay.name AS academic_year_name, ay.is_current AS is_current_year,
                tt.code AS trade_code, tt.name_en AS trade_name,
                es.code AS stream_code, es.name_en AS stream_name,
                (SELECT COUNT(DISTINCT st.id) FROM students st WHERE st.school_id = ta.school_id AND st.status = 'ACTIVE' AND (st.class_id = ta.class_id OR EXISTS (SELECT 1 FROM student_subject_enrolments sse WHERE sse.school_id = ta.school_id AND sse.student_id = st.id AND sse.subject_id = ta.subject_id AND sse.academic_year_id = ta.academic_year_id AND sse.class_id = ta.class_id AND sse.status = 'ACTIVE'))) AS student_count,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id AND COALESCE(ar.submission_status, 'DRAFT') = 'DRAFT') AS draft_count,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id AND ar.submission_status = 'SUBMITTED') AS submitted_count,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id AND ar.submission_status = 'APPROVED') AS approved_count,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id AND ar.submission_status = 'RETURNED_FOR_CORRECTION') AS returned_count,
                (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id AND ar.academic_year_id = ta.academic_year_id AND (ar.submission_status = 'PUBLISHED' OR ar.is_published = 1)) AS published_count
         FROM teacher_assignments ta
         JOIN classes c ON c.id = ta.class_id
         JOIN subjects s ON s.id = ta.subject_id
         JOIN academic_years ay ON ay.id = ta.academic_year_id
         LEFT JOIN technical_trades tt ON tt.id = ta.trade_id
         LEFT JOIN education_streams es ON es.id = ta.stream_id
         WHERE ta.school_id = ? AND ta.teacher_user_id = ? AND COALESCE(ta.is_active, 1) = 1
         ORDER BY ay.is_current DESC, c.level_order ASC, s.name ASC`
      )
      .all(sid, teacherUserId)) as Array<Record<string, unknown>>;

    const assignedClassIds = Array.from(new Set(assignments.map((a) => Number(a.class_id))));
    let classes: Array<Record<string, unknown>> = [];
    if (assignedClassIds.length > 0) {
      const placeholders = assignedClassIds.map(() => '?').join(',');
      const classRows = (await db
        .prepare(
          `SELECT c.id, c.name, c.section, c.academic_year_id, ay.name AS academic_year_name,
                  c.education_system, c.pathway_type,
                  tt.code AS trade_code, tt.name_en AS trade_name,
                  es.code AS stream_code, es.name_en AS stream_name
           FROM classes c
           JOIN academic_years ay ON ay.id = c.academic_year_id
           LEFT JOIN technical_trades tt ON tt.id = c.trade_id
           LEFT JOIN education_streams es ON es.id = c.stream_id
           WHERE c.school_id = ? AND c.id IN (${placeholders})
           ORDER BY c.level_order ASC`
        )
        .all(sid, ...assignedClassIds)) as Array<Record<string, unknown>>;

      const studentRows = (await db
        .prepare(
          `SELECT DISTINCT st.id, st.student_reg_no, st.full_name, st.gender,
                  COALESCE(
                    CASE WHEN st.class_id IN (${placeholders}) THEN st.class_id ELSE NULL END,
                    sse_match.class_id,
                    st.class_id
                  ) AS class_id,
                  st.class_id AS home_class_id,
                  st.academic_year_id,
                  st.status, st.education_system, st.pathway_type,
                  tt.code AS trade_code, es.code AS stream_code,
                  p.full_name AS parent_name, p.phone AS parent_phone
           FROM students st
           LEFT JOIN (
             SELECT sse.student_id, sse.class_id
             FROM student_subject_enrolments sse
             JOIN teacher_assignments ta
               ON ta.school_id = sse.school_id
               AND ta.teacher_user_id = ?
               AND ta.class_id = sse.class_id
               AND ta.subject_id = sse.subject_id
               AND ta.academic_year_id = sse.academic_year_id
               AND COALESCE(ta.is_active, 1) = 1
             WHERE sse.school_id = ? AND sse.status = 'ACTIVE'
           ) sse_match ON sse_match.student_id = st.id
           LEFT JOIN parents p ON p.id = st.parent_id
           LEFT JOIN technical_trades tt ON tt.id = st.trade_id
           LEFT JOIN education_streams es ON es.id = st.stream_id
           WHERE st.school_id = ? AND st.status = 'ACTIVE'
             AND (st.class_id IN (${placeholders}) OR sse_match.class_id IS NOT NULL)
           ORDER BY st.full_name ASC`
        )
        .all(...assignedClassIds, teacherUserId, sid, sid, ...assignedClassIds)) as Array<Record<string, unknown>>;

      classes = classRows.map((c) => {
        const seen = new Set<number>();
        const roster = studentRows.filter((s) => {
          const matches = Number(s.class_id) === Number(c.id) || Number(s.home_class_id) === Number(c.id);
          if (!matches) return false;
          const sidNum = Number(s.id);
          if (seen.has(sidNum)) return false;
          seen.add(sidNum);
          return true;
        });
        return {
          ...c,
          students: roster,
        };
      });
    }

    const academicYears = await db
      .prepare(`SELECT * FROM academic_years WHERE school_id = ? ORDER BY is_current DESC, start_date DESC`)
      .all(sid);

    const announcements = await db
      .prepare(`SELECT * FROM announcements WHERE school_id = ? ORDER BY created_at DESC LIMIT 12`)
      .all(sid);

    const events = await db
      .prepare(`SELECT * FROM school_events WHERE school_id = ? ORDER BY start_date ASC LIMIT 12`)
      .all(sid);

    const timetable = await db
      .prepare(
        `SELECT ts.*, c.name AS class_name, s.name AS subject_name
         FROM timetable_slots ts
         JOIN classes c ON c.id = ts.class_id
         JOIN subjects s ON s.id = ts.subject_id
         WHERE ts.school_id = ? AND ts.teacher_user_id = ? AND ts.is_published = 1
         ORDER BY ts.day_of_week ASC, ts.start_time ASC`
      )
      .all(sid, teacherUserId);

    const submissionLogs = await db
      .prepare(
        `SELECT msl.*, c.name AS class_name, s.name AS subject_name, s.code AS subject_code,
                ay.name AS academic_year_name, au.full_name AS actor_name
         FROM marks_submission_logs msl
         LEFT JOIN classes c ON c.id = msl.class_id
         LEFT JOIN subjects s ON s.id = msl.subject_id
         LEFT JOIN academic_years ay ON ay.id = msl.academic_year_id
         LEFT JOIN users au ON au.id = msl.actor_user_id
         WHERE msl.school_id = ? AND msl.teacher_user_id = ?
         ORDER BY msl.created_at DESC, msl.id DESC
         LIMIT 40`
      )
      .all(sid, teacherUserId);

    const returnedAlerts = await db
      .prepare(
        `SELECT ar.id, ar.class_id, c.name AS class_name, ar.subject_id, s.name AS subject_name,
                ar.term, ar.review_note, ar.reviewed_at, st.full_name AS student_name
         FROM academic_results ar
         JOIN students st ON st.id = ar.student_id
         JOIN classes c ON c.id = ar.class_id
         JOIN subjects s ON s.id = ar.subject_id
         WHERE ar.school_id = ? AND ar.recorded_by = ? AND ar.submission_status = 'RETURNED_FOR_CORRECTION'
         ORDER BY ar.reviewed_at DESC LIMIT 25`
      )
      .all(sid, teacherUserId);

    res.json({
      profile: {
        ...profile,
        teacher_id_number: String(profile.staff_code || ''),
      },
      academicYears,
      assignments,
      classes,
      announcements,
      events,
      timetable,
      submissionLogs,
      returnedAlerts,
    });
  }
);

teacherPortalRouter.get(
  '/teacher/marks',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:enter', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const classId = Number(req.query.classId);
    const subjectId = Number(req.query.subjectId);
    const term = String(req.query.term || 'Term 1').trim();
    const academicYearIdParam = req.query.academicYearId ? Number(req.query.academicYearId) : null;

    if (!classId || !subjectId) {
      res.status(400).json({ error: 'classId and subjectId are required.' });
      return;
    }

    const cls = await db
      .prepare(`SELECT id, name, academic_year_id, trade_id, stream_id FROM classes WHERE id = ? AND school_id = ?`)
      .get<{ id: number; name: string; academic_year_id: number; trade_id: number | null; stream_id: number | null }>(
        classId,
        sid
      );
    if (!cls) {
      res.status(404).json({ error: 'Class not found in this school.' });
      return;
    }
    const ayId = academicYearIdParam || cls.academic_year_id;

    if (req.user!.role === 'teacher') {
      const assigned = await db
        .prepare(
          `SELECT id, marks_deadline, term FROM teacher_assignments
           WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? AND subject_id = ? AND COALESCE(is_active, 1) = 1`
        )
        .get(sid, req.user!.id, classId, subjectId);
      if (!assigned) {
        res.status(403).json({ error: 'You are not assigned to teach or enter marks for this class and subject.' });
        return;
      }
    }

    const subject = await db
      .prepare(`SELECT id, name, code, coefficient FROM subjects WHERE id = ? AND school_id = ?`)
      .get<{ id: number; name: string; code: string; coefficient: number }>(subjectId, sid);
    if (!subject) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    const students = (await db
      .prepare(
        `SELECT st.id, st.student_reg_no, st.full_name, st.academic_year_id, st.class_id,
                sse.coefficient_snapshot, sse.ca_weight_pct, sse.practical_weight_pct, sse.exam_weight_pct,
                sse.subject_name_snapshot, sse.enrolment_type
         FROM students st
         LEFT JOIN student_subject_enrolments sse
           ON sse.school_id = st.school_id
           AND sse.student_id = st.id
           AND sse.subject_id = ?
           AND sse.academic_year_id = ?
           AND sse.status = 'ACTIVE'
         WHERE st.school_id = ? AND st.status = 'ACTIVE' AND (st.class_id = ? OR (sse.status = 'ACTIVE' AND sse.class_id = ?))
         ORDER BY st.full_name ASC`
      )
      .all(subjectId, ayId, sid, classId, classId)) as Array<Record<string, unknown>>;

    const existingResults = (await db
      .prepare(
        `SELECT * FROM academic_results
         WHERE school_id = ? AND class_id = ? AND subject_id = ? AND academic_year_id = ? AND term = ?`
      )
      .all(sid, classId, subjectId, ayId, term)) as Array<Record<string, unknown>>;
    const byStudent = new Map<number, Record<string, unknown>>();
    for (const r of existingResults) {
      byStudent.set(Number(r.student_id), r);
    }

    const itemizedAssessments = (await db
      .prepare(
        `SELECT * FROM student_assessments
         WHERE school_id = ? AND class_id = ? AND subject_id = ? AND academic_year_id = ? AND term = ?
         ORDER BY assessment_date DESC, id DESC`
      )
      .all(sid, classId, subjectId, ayId, term)) as Array<Record<string, unknown>>;

    const assignmentMeta = await db
      .prepare(
        `SELECT ca_weight_pct, practical_weight_pct, exam_weight_pct, max_score, coefficient
         FROM class_subject_assignments
         WHERE school_id = ? AND academic_year_id = ? AND subject_id = ? AND (class_id = ? OR class_id IS NULL)
         ORDER BY CASE WHEN class_id = ? THEN 0 ELSE 1 END LIMIT 1`
      )
      .get<{ ca_weight_pct: number; practical_weight_pct: number; exam_weight_pct: number; max_score: number; coefficient: number }>(
        sid,
        ayId,
        subjectId,
        classId,
        classId
      );

    const logs = await db
      .prepare(
        `SELECT msl.*, au.full_name AS actor_name
         FROM marks_submission_logs msl
         LEFT JOIN users au ON au.id = msl.actor_user_id
         WHERE msl.school_id = ? AND msl.class_id = ? AND msl.subject_id = ? AND msl.term = ?
         ORDER BY msl.created_at DESC, msl.id DESC
         LIMIT 25`
      )
      .all(sid, classId, subjectId, term);

    const rows = students.map((st) => {
      const existing = byStudent.get(Number(st.id));
      const caWeight = Number(existing?.ca_weight_pct ?? st.ca_weight_pct ?? assignmentMeta?.ca_weight_pct ?? 30);
      const pracWeight = Number(existing?.practical_weight_pct ?? st.practical_weight_pct ?? assignmentMeta?.practical_weight_pct ?? 0);
      const examWeight = Number(existing?.exam_weight_pct ?? st.exam_weight_pct ?? assignmentMeta?.exam_weight_pct ?? 70);
      const maxScore = Number(existing?.max_score ?? assignmentMeta?.max_score ?? 20) || 20;
      const totalScore = Number(existing?.total_score ?? 0);
      const percentage = existing
        ? Number(existing.percentage ?? Number(((totalScore / maxScore) * 100).toFixed(1)))
        : 0;

      return {
        studentId: Number(st.id),
        studentRegNo: String(st.student_reg_no),
        studentName: String(st.full_name),
        coefficient: Number(existing?.coefficient_snapshot ?? st.coefficient_snapshot ?? assignmentMeta?.coefficient ?? subject.coefficient ?? 1),
        weights: { caWeight, pracWeight, examWeight },
        resultId: existing ? Number(existing.id) : null,
        assessmentType: String(existing?.assessment_type || 'TERM_COMPOSITE'),
        caScore: Number(existing?.ca_score ?? 0),
        classTestScore: Number(existing?.class_test_score ?? 0),
        assignmentScore: Number(existing?.assignment_score ?? 0),
        practicalScore: Number(existing?.practical_score ?? 0),
        examScore: Number(existing?.exam_score ?? 0),
        totalScore,
        maxScore,
        percentage,
        weightedScore: Number(existing?.weighted_score ?? 0),
        gradeLetter: String(existing?.grade_letter || ''),
        remarks: String(existing?.remarks || ''),
        assessmentDate: String(existing?.assessment_date || ''),
        submissionStatus: String(
          existing?.submission_status || (existing?.is_published ? 'PUBLISHED' : 'DRAFT')
        ),
        reviewNote: String(existing?.review_note || ''),
        submittedAt: existing?.submitted_at || null,
        reviewedAt: existing?.reviewed_at || null,
        assessments: itemizedAssessments.filter((a) => Number(a.student_id) === Number(st.id)),
      };
    });

    res.json({
      classInfo: cls,
      subject,
      academicYearId: ayId,
      term,
      defaultWeights: {
        caWeight: assignmentMeta?.ca_weight_pct ?? 30,
        pracWeight: assignmentMeta?.practical_weight_pct ?? 0,
        examWeight: assignmentMeta?.exam_weight_pct ?? 70,
        maxScore: assignmentMeta?.max_score ?? 20,
      },
      rows,
      logs,
    });
  }
);

teacherPortalRouter.get(
  '/teacher/marks/recipients',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:enter', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const recipients = await listSchoolMarksRecipients(sid);
    res.json({ recipients });
  }
);

teacherPortalRouter.post(
  '/teacher/marks',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:enter', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    try {
      await assertTenantQuota(sid, { kind: 'mutation' });
    } catch (err) {
      if (handleQuotaError(res, err)) return;
      throw err;
    }

    const { classId, subjectId, academicYearId, term, submitNow, entries, recipientUserIds, submissionNote } = req.body ?? {};
    const cid = Number(classId);
    const subId = Number(subjectId);
    const termStr = String(term || 'Term 1').trim();
    const entryList: Array<Record<string, unknown>> = Array.isArray(entries)
      ? entries
      : req.body?.studentId
        ? [req.body]
        : [];

    if (!cid || !subId || !termStr || entryList.length === 0) {
      res.status(400).json({ error: 'classId, subjectId, term, and at least one student mark entry are required.' });
      return;
    }

    const cls = await db
      .prepare(`SELECT id, academic_year_id FROM classes WHERE id = ? AND school_id = ?`)
      .get<{ id: number; academic_year_id: number }>(cid, sid);
    if (!cls) {
      res.status(404).json({ error: 'Class not found in this school.' });
      return;
    }
    const ayId = Number(academicYearId || cls.academic_year_id);

    if (req.user!.role === 'teacher') {
      const assigned = await db
        .prepare(
          `SELECT id FROM teacher_assignments
           WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? AND subject_id = ? AND COALESCE(is_active, 1) = 1`
        )
        .get(sid, req.user!.id, cid, subId);
      if (!assigned) {
        res.status(403).json({ error: 'Teachers can only enter marks for their assigned classes and subjects.' });
        return;
      }
    }

    const subjectRow = await db
      .prepare(`SELECT id, name, coefficient FROM subjects WHERE id = ? AND school_id = ?`)
      .get<{ id: number; name: string; coefficient: number }>(subId, sid);
    if (!subjectRow) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }

    const assignMeta = await db
      .prepare(
        `SELECT ca_weight_pct, practical_weight_pct, exam_weight_pct, max_score, coefficient
         FROM class_subject_assignments
         WHERE school_id = ? AND academic_year_id = ? AND subject_id = ? AND (class_id = ? OR class_id IS NULL)
         ORDER BY CASE WHEN class_id = ? THEN 0 ELSE 1 END LIMIT 1`
      )
      .get<{ ca_weight_pct: number; practical_weight_pct: number; exam_weight_pct: number; max_score: number; coefficient: number }>(
        sid,
        ayId,
        subId,
        cid,
        cid
      );

    const targetStatus = submitNow ? 'SUBMITTED' : 'DRAFT';
    const savedResults: Array<{ studentId: number; totalScore: number; maxScore: number; percentage: number; gradeLetter: string; submissionStatus: string }> = [];

    try {
      await db.transaction(async () => {
        for (const item of entryList) {
          const studentId = Number(item.studentId);
          if (!studentId) continue;

          const student = await db
            .prepare(`SELECT id, class_id, academic_year_id FROM students WHERE id = ? AND school_id = ?`)
            .get<{ id: number; class_id: number | null; academic_year_id: number | null }>(studentId, sid);
          if (!student) {
            throw new Error(`Student #${studentId} was not found in this school.`);
          }
          if (Number(student.class_id) !== cid) {
            const crossEnrol = await db
              .prepare(
                `SELECT id FROM student_subject_enrolments
                 WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND subject_id = ? AND class_id = ? AND status = 'ACTIVE' LIMIT 1`
              )
              .get(sid, studentId, ayId, subId, cid);
            if (!crossEnrol) {
              throw new Error(`Student #${studentId} is not assigned to this class and subject.`);
            }
          }

          const existing = await db
            .prepare(
              `SELECT * FROM academic_results
               WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND subject_id = ? AND term = ?`
            )
            .get<Record<string, unknown>>(sid, studentId, ayId, subId, termStr);

          if (
            req.user!.role === 'teacher' &&
            existing &&
            ['APPROVED', 'PUBLISHED'].includes(String(existing.submission_status || ''))
          ) {
            throw new Error(
              `Marks for student #${studentId} are already ${String(existing.submission_status)} and locked. Ask a School Administrator to return them for correction first.`
            );
          }

          const enrolment = await db
            .prepare(
              `SELECT * FROM student_subject_enrolments
               WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND subject_id = ? AND status = 'ACTIVE'`
            )
            .get<Record<string, unknown>>(sid, studentId, ayId, subId);

          const assessTypeRaw = String(item.assessmentType || 'TERM_COMPOSITE').toUpperCase();
          const assessmentType = VALID_ASSESSMENT_TYPES.has(assessTypeRaw) ? assessTypeRaw : 'TERM_COMPOSITE';
          const maxScore = Math.max(1, Number(item.maxScore ?? existing?.max_score ?? assignMeta?.max_score ?? 20));
          const assessmentDate = String(item.assessmentDate || existing?.assessment_date || new Date().toISOString().slice(0, 10)).trim();
          const remarks = String(item.remarks ?? item.teacherComment ?? existing?.remarks ?? '').trim();

          let caScore = item.caScore !== undefined ? Number(item.caScore) : Number(existing?.ca_score ?? 0);
          let classTestScore = item.classTestScore !== undefined ? Number(item.classTestScore) : Number(existing?.class_test_score ?? 0);
          let assignmentScore = item.assignmentScore !== undefined ? Number(item.assignmentScore) : Number(existing?.assignment_score ?? 0);
          let practicalScore = item.practicalScore !== undefined ? Number(item.practicalScore) : Number(existing?.practical_score ?? 0);
          let examScore = item.examScore !== undefined ? Number(item.examScore) : Number(existing?.exam_score ?? 0);

          if (item.obtainedScore !== undefined && assessmentType !== 'TERM_COMPOSITE') {
            const singleObt = Number(item.obtainedScore);
            if (singleObt < 0 || singleObt > maxScore) {
              throw new Error(`Obtained mark (${singleObt}) must be between 0 and max score (${maxScore}).`);
            }
            if (assessmentType === 'CLASS_TEST') classTestScore = singleObt;
            else if (assessmentType === 'ASSIGNMENT') assignmentScore = singleObt;
            else if (assessmentType === 'CONTINUOUS_ASSESSMENT') caScore = singleObt;
            else if (assessmentType === 'PRACTICAL') practicalScore = singleObt;
            else if (assessmentType === 'EXAM') examScore = singleObt;
          }

          for (const v of [caScore, classTestScore, assignmentScore, practicalScore, examScore]) {
            if (!Number.isFinite(v) || v < 0 || v > maxScore) {
              throw new Error(`Scores must be valid numbers between 0 and ${maxScore}.`);
            }
          }

          let caW = Number(existing?.ca_weight_pct ?? enrolment?.ca_weight_pct ?? assignMeta?.ca_weight_pct ?? 30);
          let pracW = Number(existing?.practical_weight_pct ?? enrolment?.practical_weight_pct ?? assignMeta?.practical_weight_pct ?? 0);
          let examW = Number(existing?.exam_weight_pct ?? enrolment?.exam_weight_pct ?? assignMeta?.exam_weight_pct ?? 70);
          if (Math.round(caW + pracW + examW) !== 100) {
            caW = 30;
            pracW = 0;
            examW = 70;
          }

          const formativeParts: number[] = [];
          if (caScore > 0 || (classTestScore === 0 && assignmentScore === 0)) formativeParts.push(caScore);
          if (classTestScore > 0) formativeParts.push(classTestScore);
          if (assignmentScore > 0) formativeParts.push(assignmentScore);
          const effectiveCa =
            formativeParts.length > 0
              ? formativeParts.reduce((a, b) => a + b, 0) / formativeParts.length
              : 0;

          const totalScore = Number(((effectiveCa * caW + practicalScore * pracW + examScore * examW) / 100).toFixed(2));
          const percentage = Number(((totalScore / maxScore) * 100).toFixed(1));
          const gradeLetter = gradeFromPct(percentage);
          const coef = Number(existing?.coefficient_snapshot ?? enrolment?.coefficient_snapshot ?? assignMeta?.coefficient ?? subjectRow.coefficient ?? 1);
          const weightedScore = Number((totalScore * coef).toFixed(2));
          const subjNameSnap = String(existing?.subject_name_snapshot || enrolment?.subject_name_snapshot || subjectRow.name);
          const versionId = existing?.curriculum_version_id ?? enrolment?.curriculum_version_id ?? null;

          await db
            .prepare(
              `INSERT INTO academic_results (
                school_id, student_id, academic_year_id, class_id, subject_id, term,
                assessment_type, ca_score, class_test_score, assignment_score, practical_score, exam_score,
                total_score, max_score, percentage, coefficient_snapshot, weighted_score,
                curriculum_version_id, subject_name_snapshot, ca_weight_pct, practical_weight_pct, exam_weight_pct,
                grade_letter, remarks, assessment_date, submission_status, submitted_at, is_published, recorded_by, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'))
              ON CONFLICT(school_id, student_id, academic_year_id, subject_id, term) DO UPDATE SET
                assessment_type = excluded.assessment_type,
                ca_score = excluded.ca_score,
                class_test_score = excluded.class_test_score,
                assignment_score = excluded.assignment_score,
                practical_score = excluded.practical_score,
                exam_score = excluded.exam_score,
                total_score = excluded.total_score,
                max_score = excluded.max_score,
                percentage = excluded.percentage,
                coefficient_snapshot = excluded.coefficient_snapshot,
                weighted_score = excluded.weighted_score,
                ca_weight_pct = excluded.ca_weight_pct,
                practical_weight_pct = excluded.practical_weight_pct,
                exam_weight_pct = excluded.exam_weight_pct,
                grade_letter = excluded.grade_letter,
                remarks = excluded.remarks,
                assessment_date = excluded.assessment_date,
                submission_status = excluded.submission_status,
                submitted_at = CASE WHEN excluded.submission_status = 'SUBMITTED' THEN datetime('now') ELSE academic_results.submitted_at END,
                is_published = 0,
                recorded_by = excluded.recorded_by,
                updated_at = datetime('now')`
            )
            .run(
              sid,
              studentId,
              ayId,
              cid,
              subId,
              termStr,
              assessmentType,
              caScore,
              classTestScore,
              assignmentScore,
              practicalScore,
              examScore,
              totalScore,
              maxScore,
              percentage,
              coef,
              weightedScore,
              versionId ? Number(versionId) : null,
              subjNameSnap,
              caW,
              pracW,
              examW,
              gradeLetter,
              remarks,
              assessmentDate,
              targetStatus,
              submitNow ? new Date().toISOString() : null,
              req.user!.id
            );

          if (item.recordAssessmentEntry !== false) {
            const obtained =
              item.obtainedScore !== undefined
                ? Number(item.obtainedScore)
                : assessmentType === 'CLASS_TEST'
                  ? classTestScore
                  : assessmentType === 'ASSIGNMENT'
                    ? assignmentScore
                    : assessmentType === 'CONTINUOUS_ASSESSMENT'
                      ? caScore
                      : assessmentType === 'PRACTICAL'
                        ? practicalScore
                        : assessmentType === 'EXAM'
                          ? examScore
                          : totalScore;
            const itemPct = Number(((obtained / maxScore) * 100).toFixed(1));
            await db
              .prepare(
                `INSERT INTO student_assessments (
                  school_id, student_id, academic_year_id, class_id, subject_id, teacher_user_id,
                  term, assessment_type, title, assessment_date, obtained_score, max_score, percentage,
                  grade_letter, teacher_comment, submission_status, submitted_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .run(
                sid,
                studentId,
                ayId,
                cid,
                subId,
                req.user!.id,
                termStr,
                assessmentType,
                String(item.assessmentTitle || assessmentType.replace(/_/g, ' ')).trim(),
                assessmentDate,
                obtained,
                maxScore,
                itemPct,
                gradeFromPct(itemPct),
                remarks,
                targetStatus,
                submitNow ? new Date().toISOString() : null
              );
          }

          savedResults.push({
            studentId,
            totalScore,
            maxScore,
            percentage,
            gradeLetter,
            submissionStatus: targetStatus,
          });
        }

        if (savedResults.length > 0 && !submitNow) {
          await db
            .prepare(
              `INSERT INTO marks_submission_logs (
                school_id, teacher_user_id, academic_year_id, class_id, subject_id, term,
                action, entries_count, status_snapshot, note, actor_user_id
              ) VALUES (?, ?, ?, ?, ?, ?, 'SAVED_DRAFT', ?, 'DRAFT', ?, ?)`
            )
            .run(
              sid,
              req.user!.id,
              ayId,
              cid,
              subId,
              termStr,
              savedResults.length,
              String(submissionNote || 'Saved assessment draft').trim(),
              req.user!.id
            );
        }
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }

    let recipients: MarksRecipientRecord[] = [];
    if (submitNow && savedResults.length > 0) {
      const avgScore = savedResults.reduce((acc, r) => acc + r.totalScore, 0) / savedResults.length;
      const passRate = (savedResults.filter((r) => r.percentage >= 50).length / savedResults.length) * 100;
      const dispatch = await dispatchMarksSubmissionNotices({
        schoolId: sid,
        senderUserId: req.user!.id,
        senderName: req.user!.full_name,
        classId: cid,
        subjectId: subId,
        term: termStr,
        entriesCount: savedResults.length,
        averageScore: avgScore,
        maxScore: savedResults[0]?.maxScore || 20,
        passRate,
        requestedRecipientIds: Array.isArray(recipientUserIds) ? recipientUserIds : undefined,
        coverNote: String(submissionNote || '').trim(),
      });
      recipients = dispatch.recipients;

      await db
        .prepare(
          `INSERT INTO marks_submission_logs (
            school_id, teacher_user_id, academic_year_id, class_id, subject_id, term,
            action, entries_count, status_snapshot, note, actor_user_id
          ) VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, 'SUBMITTED', ?, ?)`
        )
        .run(sid, req.user!.id, ayId, cid, subId, termStr, savedResults.length, dispatch.routingNote, req.user!.id);

      await logAudit({
        schoolId: sid,
        actorUserId: req.user!.id,
        entityType: 'marks_submission',
        entityId: `${cid}:${subId}:${termStr}`,
        action: 'MARKS_SUBMITTED',
        details: {
          savedCount: savedResults.length,
          recipientIds: recipients.map((r) => r.id),
          recipientNames: recipients.map((r) => `${r.full_name} (${r.role_label})`),
          note: String(submissionNote || '').trim(),
        },
        ipAddress: req.ip,
      });
    }

    res.status(201).json({
      ok: true,
      savedCount: savedResults.length,
      submissionStatus: targetStatus,
      results: savedResults,
      recipients,
    });
  }
);

teacherPortalRouter.post(
  '/teacher/marks/submit',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:enter', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    try {
      await assertTenantQuota(sid, { kind: 'mutation' });
    } catch (err) {
      if (handleQuotaError(res, err)) return;
      throw err;
    }

    const { classId, subjectId, academicYearId, term, note, recipientUserIds } = req.body ?? {};
    const cid = Number(classId);
    const subId = Number(subjectId);
    const termStr = String(term || 'Term 1').trim();
    if (!cid || !subId || !termStr) {
      res.status(400).json({ error: 'classId, subjectId, and term are required.' });
      return;
    }

    if (req.user!.role === 'teacher') {
      const assigned = await db
        .prepare(
          `SELECT id FROM teacher_assignments
           WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? AND subject_id = ? AND COALESCE(is_active, 1) = 1`
        )
        .get(sid, req.user!.id, cid, subId);
      if (!assigned) {
        res.status(403).json({ error: 'You are not assigned to this class and subject.' });
        return;
      }
    }

    const cls = await db
      .prepare(`SELECT academic_year_id FROM classes WHERE id = ? AND school_id = ?`)
      .get<{ academic_year_id: number }>(cid, sid);
    const ayId = Number(academicYearId || cls?.academic_year_id || 0);

    let submitted = 0;
    await db.transaction(async () => {
      const upd = await db
        .prepare(
          `UPDATE academic_results SET
            submission_status = 'SUBMITTED',
            submitted_at = datetime('now'),
            updated_at = datetime('now')
           WHERE school_id = ? AND class_id = ? AND subject_id = ? AND term = ?
             ${ayId ? 'AND academic_year_id = ?' : ''}
             AND COALESCE(submission_status, 'DRAFT') IN ('DRAFT', 'RETURNED_FOR_CORRECTION')`
        )
        .run(...(ayId ? [sid, cid, subId, termStr, ayId] : [sid, cid, subId, termStr]));
      submitted = upd.changes;

      await db
        .prepare(
          `UPDATE student_assessments SET
            submission_status = 'SUBMITTED',
            submitted_at = datetime('now'),
            updated_at = datetime('now')
           WHERE school_id = ? AND class_id = ? AND subject_id = ? AND term = ?
             ${ayId ? 'AND academic_year_id = ?' : ''}
             AND submission_status IN ('DRAFT', 'RETURNED_FOR_CORRECTION')`
        )
        .run(...(ayId ? [sid, cid, subId, termStr, ayId] : [sid, cid, subId, termStr]));
    });

    if (submitted === 0) {
      res.status(400).json({ error: 'No draft or returned marks found to submit for this class, subject, and term.' });
      return;
    }

    const stats = await db
      .prepare(
        `SELECT AVG(total_score) AS avg_score, MAX(max_score) AS max_score,
                SUM(CASE WHEN percentage >= 50 THEN 1 ELSE 0 END) AS pass_cnt,
                COUNT(*) AS total_cnt
         FROM academic_results
         WHERE school_id = ? AND class_id = ? AND subject_id = ? AND term = ?
           ${ayId ? 'AND academic_year_id = ?' : ''}
           AND submission_status = 'SUBMITTED'`
      )
      .get<{ avg_score: number | null; max_score: number | null; pass_cnt: number; total_cnt: number }>(
        ...(ayId ? [sid, cid, subId, termStr, ayId] : [sid, cid, subId, termStr])
      );
    const totalCnt = Number(stats?.total_cnt || 0);
    const passRate = totalCnt > 0 ? (Number(stats?.pass_cnt || 0) / totalCnt) * 100 : null;

    const dispatch = await dispatchMarksSubmissionNotices({
      schoolId: sid,
      senderUserId: req.user!.id,
      senderName: req.user!.full_name,
      classId: cid,
      subjectId: subId,
      term: termStr,
      entriesCount: submitted,
      averageScore: stats?.avg_score !== null && stats?.avg_score !== undefined ? Number(stats.avg_score) : null,
      maxScore: Number(stats?.max_score || 20),
      passRate,
      requestedRecipientIds: Array.isArray(recipientUserIds) ? recipientUserIds : undefined,
      coverNote: String(note || '').trim(),
    });

    await db
      .prepare(
        `INSERT INTO marks_submission_logs (
          school_id, teacher_user_id, academic_year_id, class_id, subject_id, term,
          action, entries_count, status_snapshot, note, actor_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, 'SUBMITTED', ?, ?)`
      )
      .run(sid, req.user!.id, ayId || null, cid, subId, termStr, submitted, dispatch.routingNote, req.user!.id);

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'marks_submission',
      entityId: `${cid}:${subId}:${termStr}`,
      action: 'MARKS_SUBMITTED',
      details: {
        submitted,
        recipientIds: dispatch.recipients.map((r) => r.id),
        recipientNames: dispatch.recipients.map((r) => `${r.full_name} (${r.role_label})`),
        note: String(note || '').trim(),
      },
      ipAddress: req.ip,
    });

    res.json({ ok: true, submitted, submissionStatus: 'SUBMITTED', recipients: dispatch.recipients });
  }
);

async function computeClassMarksMatrix(opts: {
  schoolId: number;
  classId: number;
  academicYearId: number;
  term: string;
  userId: number;
  userRole: string;
}) {
  const { schoolId: sid, classId, academicYearId: ayId, term, userId, userRole } = opts;

  const cls = await db
    .prepare(`SELECT id, name, academic_year_id FROM classes WHERE id = ? AND school_id = ?`)
    .get<{ id: number; name: string; academic_year_id: number }>(classId, sid);
  if (!cls) return { error: 'Class not found in this school.', status: 404 as const };

  const allTeacherAssigns = (await db
    .prepare(
      `SELECT ta.subject_id, ta.teacher_user_id, u.full_name AS teacher_name
       FROM teacher_assignments ta
       JOIN users u ON u.id = ta.teacher_user_id
       WHERE ta.school_id = ? AND ta.class_id = ? AND COALESCE(ta.is_active, 1) = 1
         AND (ta.academic_year_id = ? OR ta.academic_year_id IS NULL)`
    )
    .all(sid, classId, ayId)) as Array<{ subject_id: number; teacher_user_id: number; teacher_name: string }>;

  const myAssignedSubjectIds =
    userRole === 'teacher'
      ? Array.from(
          new Set(allTeacherAssigns.filter((a) => Number(a.teacher_user_id) === userId).map((a) => Number(a.subject_id)))
        )
      : null; // null = admin/reviewer can edit any subject in class

  if (userRole === 'teacher' && (!myAssignedSubjectIds || myAssignedSubjectIds.length === 0)) {
    return { error: 'You are not assigned to any subject in this class.', status: 403 as const };
  }

  const classSubjMeta = (await db
    .prepare(
      `SELECT csa.subject_id, csa.ca_weight_pct, csa.practical_weight_pct, csa.exam_weight_pct,
              csa.max_score, csa.coefficient, csa.curriculum_version_id
       FROM class_subject_assignments csa
       WHERE csa.school_id = ? AND csa.academic_year_id = ? AND COALESCE(csa.is_active, 1) = 1
         AND (csa.class_id = ? OR csa.class_id IS NULL)
       ORDER BY CASE WHEN csa.class_id = ? THEN 0 ELSE 1 END`
    )
    .all(sid, ayId, classId, classId)) as Array<{
    subject_id: number;
    ca_weight_pct: number;
    practical_weight_pct: number;
    exam_weight_pct: number;
    max_score: number;
    coefficient: number;
    curriculum_version_id: number | null;
  }>;

  const classSubjMetaMap = new Map<number, (typeof classSubjMeta)[number]>();
  for (const m of classSubjMeta) {
    const subId = Number(m.subject_id);
    if (!classSubjMetaMap.has(subId)) classSubjMetaMap.set(subId, m);
  }

  const teacherBySubject = new Map<number, string>();
  for (const a of allTeacherAssigns) {
    const subId = Number(a.subject_id);
    if (Number(a.teacher_user_id) === userId || !teacherBySubject.has(subId)) {
      teacherBySubject.set(subId, a.teacher_name);
    }
  }

  // Active students: homeroom in classId OR cross-class enrolled in an assigned subject at classId
  const myAssignFilterIds = myAssignedSubjectIds && myAssignedSubjectIds.length > 0 ? myAssignedSubjectIds : null;
  const studentRows = (await db
    .prepare(
      `SELECT DISTINCT st.id, st.student_reg_no, st.full_name, st.class_id AS home_class_id
       FROM students st
       LEFT JOIN student_subject_enrolments sse
         ON sse.school_id = st.school_id
         AND sse.student_id = st.id
         AND sse.academic_year_id = ?
         AND sse.class_id = ?
         AND sse.status = 'ACTIVE'
       WHERE st.school_id = ? AND st.status = 'ACTIVE'
         AND (st.class_id = ? OR sse.id IS NOT NULL)
       ORDER BY st.full_name ASC`
    )
    .all(ayId, classId, sid, classId)) as Array<{
    id: number;
    student_reg_no: string;
    full_name: string;
    home_class_id: number | null;
  }>;

  const studentIds = studentRows.map((s) => Number(s.id));
  const studentIdPlaceholders = studentIds.map(() => '?').join(',');

  const enrolRows =
    studentIds.length > 0
      ? ((await db
          .prepare(
            `SELECT student_id, subject_id, class_id, coefficient_snapshot, ca_weight_pct,
                    practical_weight_pct, exam_weight_pct, curriculum_version_id, subject_name_snapshot
             FROM student_subject_enrolments
             WHERE school_id = ? AND academic_year_id = ? AND status = 'ACTIVE'
               AND student_id IN (${studentIdPlaceholders})`
          )
          .all(sid, ayId, ...studentIds)) as Array<{
          student_id: number;
          subject_id: number;
          class_id: number | null;
          coefficient_snapshot: number;
          ca_weight_pct: number;
          practical_weight_pct: number;
          exam_weight_pct: number;
          curriculum_version_id: number | null;
          subject_name_snapshot: string;
        }>)
      : [];

  const resultRows =
    studentIds.length > 0
      ? ((await db
          .prepare(
            `SELECT * FROM academic_results
             WHERE school_id = ? AND academic_year_id = ? AND term = ?
               AND student_id IN (${studentIdPlaceholders})`
          )
          .all(sid, ayId, term, ...studentIds)) as Array<Record<string, unknown>>)
      : [];

  const enrolByStudent = new Map<number, Map<number, (typeof enrolRows)[number]>>();
  for (const e of enrolRows) {
    const stId = Number(e.student_id);
    if (!enrolByStudent.has(stId)) enrolByStudent.set(stId, new Map());
    enrolByStudent.get(stId)!.set(Number(e.subject_id), e);
  }

  const resultByStudentSubj = new Map<string, Record<string, unknown>>();
  for (const r of resultRows) {
    resultByStudentSubj.set(`${Number(r.student_id)}:${Number(r.subject_id)}`, r);
  }

  // Collect all relevant subject IDs
  const allSubjectIdsSet = new Set<number>();
  for (const a of allTeacherAssigns) allSubjectIdsSet.add(Number(a.subject_id));
  for (const m of classSubjMeta) allSubjectIdsSet.add(Number(m.subject_id));
  for (const e of enrolRows) allSubjectIdsSet.add(Number(e.subject_id));
  for (const r of resultRows) allSubjectIdsSet.add(Number(r.subject_id));

  const allSubjectIds = Array.from(allSubjectIdsSet);
  const subjectInfoMap = new Map<number, { id: number; name: string; code: string; coefficient: number }>();
  if (allSubjectIds.length > 0) {
    const sPlaceholders = allSubjectIds.map(() => '?').join(',');
    const subjRows = (await db
      .prepare(
        `SELECT id, name, code, coefficient FROM subjects
         WHERE school_id = ? AND id IN (${sPlaceholders})
         ORDER BY name ASC`
      )
      .all(sid, ...allSubjectIds)) as Array<{ id: number; name: string; code: string; coefficient: number }>;
    for (const s of subjRows) {
      subjectInfoMap.set(Number(s.id), {
        id: Number(s.id),
        name: s.name,
        code: s.code || '',
        coefficient: Number(s.coefficient || 1),
      });
    }
  }

  const assignedSubjectIdsResolved =
    myAssignedSubjectIds !== null
      ? myAssignedSubjectIds.filter((id) => subjectInfoMap.has(id))
      : Array.from(subjectInfoMap.keys());

  const canEditSubject = (subId: number) =>
    myAssignedSubjectIds === null ? true : myAssignedSubjectIds.includes(subId);

  // Filter cross-class students: if teacher, keep only those enrolled in at least one of teacher's assigned subjects in classId
  const visibleStudents = studentRows.filter((st) => {
    const isHome = Number(st.home_class_id) === classId;
    if (isHome) return true;
    const stEnrols = enrolByStudent.get(Number(st.id));
    if (!stEnrols) return false;
    for (const [subId, en] of stEnrols.entries()) {
      if (Number(en.class_id) === classId && (myAssignFilterIds === null || myAssignFilterIds.includes(subId))) {
        return true;
      }
    }
    return false;
  });

  // Track per-subject aggregates
  const subjStatsMap = new Map<
    number,
    {
      expectedStudents: number;
      savedCount: number;
      draftCount: number;
      submittedCount: number;
      approvedCount: number;
      returnedCount: number;
      publishedCount: number;
      missingCount: number;
      scores: number[];
      passes: number;
      missingStudents: Array<{ studentId: number; studentName: string; studentRegNo: string }>;
    }
  >();

  const ensureSubjStats = (subId: number) => {
    if (!subjStatsMap.has(subId)) {
      subjStatsMap.set(subId, {
        expectedStudents: 0,
        savedCount: 0,
        draftCount: 0,
        submittedCount: 0,
        approvedCount: 0,
        returnedCount: 0,
        publishedCount: 0,
        missingCount: 0,
        scores: [],
        passes: 0,
        missingStudents: [],
      });
    }
    return subjStatsMap.get(subId)!;
  };

  const studentsMatrix = visibleStudents.map((st) => {
    const stId = Number(st.id);
    const isCrossClass = Number(st.home_class_id) !== classId;
    const stEnrols = enrolByStudent.get(stId) || new Map();

    // Determine offered subject IDs for this student
    const offeredIds = new Set<number>();
    if (isCrossClass) {
      for (const [subId, en] of stEnrols.entries()) {
        if (Number(en.class_id) === classId && subjectInfoMap.has(subId)) {
          offeredIds.add(subId);
        }
      }
    } else {
      for (const subId of stEnrols.keys()) {
        if (subjectInfoMap.has(subId)) offeredIds.add(subId);
      }
      for (const m of classSubjMeta) {
        if (subjectInfoMap.has(Number(m.subject_id))) offeredIds.add(Number(m.subject_id));
      }
      for (const a of allTeacherAssigns) {
        if (subjectInfoMap.has(Number(a.subject_id))) offeredIds.add(Number(a.subject_id));
      }
      for (const r of resultRows) {
        if (Number(r.student_id) === stId && subjectInfoMap.has(Number(r.subject_id))) {
          offeredIds.add(Number(r.subject_id));
        }
      }
    }

    const offeredSubjects = Array.from(offeredIds)
      .map((subId) => {
        const sub = subjectInfoMap.get(subId)!;
        const en = stEnrols.get(subId);
        const meta = classSubjMetaMap.get(subId);
        const existing = resultByStudentSubj.get(`${stId}:${subId}`);
        const editable = canEditSubject(subId);
        const caWeight = Number(existing?.ca_weight_pct ?? en?.ca_weight_pct ?? meta?.ca_weight_pct ?? 30);
        const pracWeight = Number(existing?.practical_weight_pct ?? en?.practical_weight_pct ?? meta?.practical_weight_pct ?? 0);
        const examWeight = Number(existing?.exam_weight_pct ?? en?.exam_weight_pct ?? meta?.exam_weight_pct ?? 70);
        const maxScore = Number(existing?.max_score ?? meta?.max_score ?? 20) || 20;
        const coef = Number(existing?.coefficient_snapshot ?? en?.coefficient_snapshot ?? meta?.coefficient ?? sub.coefficient ?? 1) || 1;
        const totalScore = Number(existing?.total_score ?? 0);
        const percentage = existing ? Number(existing.percentage ?? ((totalScore / maxScore) * 100).toFixed(1)) : 0;
        const weightedScore = existing ? Number(existing.weighted_score ?? (totalScore * coef).toFixed(2)) : 0;
        const status = existing
          ? String(existing.submission_status || (existing.is_published ? 'PUBLISHED' : 'DRAFT'))
          : 'DRAFT';

        const stats = ensureSubjStats(subId);
        stats.expectedStudents += 1;
        if (existing) {
          stats.savedCount += 1;
          stats.scores.push(totalScore);
          if (percentage >= 50) stats.passes += 1;
          if (status === 'PUBLISHED' || Number(existing.is_published || 0) === 1) stats.publishedCount += 1;
          else if (status === 'APPROVED') stats.approvedCount += 1;
          else if (status === 'SUBMITTED') stats.submittedCount += 1;
          else if (status === 'RETURNED_FOR_CORRECTION') stats.returnedCount += 1;
          else stats.draftCount += 1;
        } else {
          stats.missingCount += 1;
          stats.missingStudents.push({ studentId: stId, studentName: st.full_name, studentRegNo: st.student_reg_no });
        }

        return {
          subjectId: subId,
          subjectName: sub.name,
          subjectCode: sub.code,
          coefficient: coef,
          canEdit: editable,
          assignedTeacherName: teacherBySubject.get(subId) || null,
          weights: { caWeight, pracWeight, examWeight },
          maxScore,
          resultId: existing ? Number(existing.id) : null,
          caScore: Number(existing?.ca_score ?? 0),
          classTestScore: Number(existing?.class_test_score ?? 0),
          assignmentScore: Number(existing?.assignment_score ?? 0),
          practicalScore: Number(existing?.practical_score ?? 0),
          examScore: Number(existing?.exam_score ?? 0),
          totalScore,
          percentage,
          weightedScore,
          gradeLetter: String(existing?.grade_letter || ''),
          remarks: String(existing?.remarks || ''),
          submissionStatus: status,
          reviewNote: String(existing?.review_note || ''),
        };
      })
      .sort((a, b) => {
        if (a.canEdit !== b.canEdit) return a.canEdit ? -1 : 1;
        return a.subjectName.localeCompare(b.subjectName);
      });

    const editableList = offeredSubjects.filter((s) => s.canEdit);
    const editableFilled = editableList.filter((s) => s.resultId !== null).length;
    const totalFilled = offeredSubjects.filter((s) => s.resultId !== null).length;
    const savedForAvg = offeredSubjects.filter((s) => s.resultId !== null);
    const totalCoef = savedForAvg.reduce((acc, s) => acc + s.coefficient, 0);
    const weightedAvg20 =
      totalCoef > 0
        ? Number((savedForAvg.reduce((acc, s) => acc + ((s.totalScore / s.maxScore) * 20) * s.coefficient, 0) / totalCoef).toFixed(2))
        : 0;

    return {
      studentId: stId,
      studentRegNo: st.student_reg_no,
      studentName: st.full_name,
      homeClassId: st.home_class_id ? Number(st.home_class_id) : null,
      isCrossClass,
      offeredSubjects,
      summary: {
        totalOffered: offeredSubjects.length,
        editableTotal: editableList.length,
        editableFilled,
        totalFilled,
        missingEditableCount: editableList.length - editableFilled,
        missingAllCount: offeredSubjects.length - totalFilled,
        weightedAverage: weightedAvg20,
        percentage: Number(((weightedAvg20 / 20) * 100).toFixed(1)),
        readyForReportCard: offeredSubjects.length > 0 && totalFilled === offeredSubjects.length,
      },
    };
  });

  const subjectsSummary = Array.from(subjectInfoMap.values())
    .filter((s) => subjStatsMap.has(s.id) || assignedSubjectIdsResolved.includes(s.id))
    .map((s) => {
      const meta = classSubjMetaMap.get(s.id);
      const st = ensureSubjStats(s.id);
      const avg = st.scores.length > 0 ? Number((st.scores.reduce((a, b) => a + b, 0) / st.scores.length).toFixed(2)) : null;
      const passRate = st.scores.length > 0 ? Number(((st.passes / st.scores.length) * 100).toFixed(1)) : null;
      return {
        id: s.id,
        name: s.name,
        code: s.code,
        coefficient: Number(meta?.coefficient ?? s.coefficient ?? 1),
        maxScore: Number(meta?.max_score ?? 20) || 20,
        weights: {
          caWeight: Number(meta?.ca_weight_pct ?? 30),
          pracWeight: Number(meta?.practical_weight_pct ?? 0),
          examWeight: Number(meta?.exam_weight_pct ?? 70),
        },
        canEdit: canEditSubject(s.id),
        assignedTeacherName: teacherBySubject.get(s.id) || null,
        expectedStudents: st.expectedStudents,
        savedCount: st.savedCount,
        draftCount: st.draftCount,
        submittedCount: st.submittedCount,
        approvedCount: st.approvedCount,
        returnedCount: st.returnedCount,
        publishedCount: st.publishedCount,
        missingCount: st.missingCount,
        averageScore: avg,
        passRate,
      };
    })
    .sort((a, b) => {
      if (a.canEdit !== b.canEdit) return a.canEdit ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  const editableSubjects = subjectsSummary.filter((s) => s.canEdit);
  const otherSubjects = subjectsSummary.filter((s) => !s.canEdit);
  const totalEditableCells = studentsMatrix.reduce((acc, s) => acc + s.summary.editableTotal, 0);
  const filledEditableCells = studentsMatrix.reduce((acc, s) => acc + s.summary.editableFilled, 0);
  const totalOfferedCells = studentsMatrix.reduce((acc, s) => acc + s.summary.totalOffered, 0);
  const filledOfferedCells = studentsMatrix.reduce((acc, s) => acc + s.summary.totalFilled, 0);

  const incompleteSummary = editableSubjects
    .map((s) => ({
      subjectId: s.id,
      subjectName: s.name,
      subjectCode: s.code,
      missingStudents: ensureSubjStats(s.id).missingStudents,
    }))
    .filter((item) => item.missingStudents.length > 0);

  const otherTeachersPendingSubjects = otherSubjects
    .filter((s) => s.missingCount > 0)
    .map((s) => ({
      subjectId: s.id,
      subjectName: s.name,
      subjectCode: s.code,
      assignedTeacherName: s.assignedTeacherName,
      missingCount: s.missingCount,
    }));

  return {
    status: 200 as const,
    data: {
      classInfo: cls,
      academicYearId: ayId,
      term,
      assignedSubjectIds: assignedSubjectIdsResolved,
      subjects: subjectsSummary,
      students: studentsMatrix,
      readiness: {
        totalEditableCells,
        filledEditableCells,
        missingEditableCells: totalEditableCells - filledEditableCells,
        totalOfferedCells,
        filledOfferedCells,
        allAssignedComplete: totalEditableCells > 0 && filledEditableCells === totalEditableCells,
        allReportCardSubjectsComplete: totalOfferedCells > 0 && filledOfferedCells === totalOfferedCells,
        readySubjectsCount: editableSubjects.filter((s) => s.expectedStudents > 0 && s.missingCount === 0).length,
        totalAssignedSubjectsCount: editableSubjects.length,
        draftEditableCount: editableSubjects.reduce((acc, s) => acc + s.draftCount, 0),
        submittedEditableCount: editableSubjects.reduce((acc, s) => acc + s.submittedCount, 0),
        approvedEditableCount: editableSubjects.reduce((acc, s) => acc + s.approvedCount + s.publishedCount, 0),
        returnedEditableCount: editableSubjects.reduce((acc, s) => acc + s.returnedCount, 0),
        incompleteSummary,
        otherTeachersPendingSubjects,
      },
    },
  };
}

async function dispatchConsolidatedMarksNotice(opts: {
  schoolId: number;
  senderUserId: number;
  senderName: string;
  classId: number;
  className: string;
  term: string;
  subjectLines: Array<{
    subjectName: string;
    subjectCode: string;
    entriesCount: number;
    averageScore: number | null;
    maxScore: number;
    passRate: number | null;
    missingCount: number;
  }>;
  totalEntries: number;
  requestedRecipientIds?: number[];
  coverNote?: string;
  allAssignedComplete: boolean;
  allReportCardSubjectsComplete: boolean;
}): Promise<{ recipients: MarksRecipientRecord[]; routingNote: string }> {
  const available = await listSchoolMarksRecipients(opts.schoolId);
  const cleanReqIds = Array.isArray(opts.requestedRecipientIds)
    ? Array.from(new Set(opts.requestedRecipientIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)))
    : [];

  let chosen: MarksRecipientRecord[] = [];
  if (cleanReqIds.length > 0) {
    chosen = available.filter((r) => cleanReqIds.includes(r.id));
  } else {
    chosen = available.filter((r) => ['VP', 'SECRETARY', 'EXAM_OFFICER', 'PRINCIPAL'].includes(r.category));
    if (chosen.length === 0) chosen = available;
  }

  const teacherMeta = await db
    .prepare(`SELECT staff_code FROM staff_profiles WHERE user_id = ? AND school_id = ?`)
    .get<{ staff_code: string }>(opts.senderUserId, opts.schoolId);

  const cleanCover = String(opts.coverNote || '').trim();
  const recipientSummary = chosen.map((r) => `${r.full_name} (${r.role_label})`).join(', ');
  const routingNote = [
    chosen.length > 0 ? `Submitted to: ${recipientSummary}` : 'Submitted to: School Administration',
    `Multi-subject dossier (${opts.subjectLines.length} subject${opts.subjectLines.length === 1 ? '' : 's'})`,
    cleanCover || '',
  ]
    .filter(Boolean)
    .join(' — ');

  if (chosen.length > 0) {
    const msgSubject = `Complete Marks Dossier: ${opts.className} · ${opts.subjectLines.length} Subjects (${opts.term})`;
    const lines = [
      `Teacher: ${opts.senderName}${teacherMeta?.staff_code ? ` (${teacherMeta.staff_code})` : ''}`,
      `Class: ${opts.className}`,
      `Term: ${opts.term}`,
      `Total Student-Subject Entries Submitted: ${opts.totalEntries}`,
      `Assigned Subjects Complete: ${opts.allAssignedComplete ? 'Yes (100%)' : 'Partial submission'}`,
      `Full Report Card Readiness: ${opts.allReportCardSubjectsComplete ? 'All offered subjects filled — ready to generate report cards' : 'Pending remaining subjects from colleagues or teacher'}`,
      '',
      'Subjects Included:',
      ...opts.subjectLines.map((sl) => {
        const label = sl.subjectCode ? `${sl.subjectCode} — ${sl.subjectName}` : sl.subjectName;
        const avgStr = sl.averageScore !== null ? `Avg ${sl.averageScore.toFixed(2)}/${sl.maxScore}` : 'Avg N/A';
        const passStr = sl.passRate !== null ? `Pass ${sl.passRate.toFixed(1)}%` : '';
        const missStr = sl.missingCount > 0 ? `${sl.missingCount} missing` : 'Complete';
        return `• ${label}: ${sl.entriesCount} entries (${[avgStr, passStr, missStr].filter(Boolean).join(', ')})`;
      }),
    ];
    if (cleanCover) {
      lines.push('', `Note from Teacher: ${cleanCover}`);
    }
    lines.push('', 'Open "Teachers & Marks Review" / "Submitted Marks & Roster" to review and generate official report cards.');

    const bodyText = lines.join('\n');
    const insMsg = db.prepare(
      `INSERT INTO portal_messages (school_id, sender_user_id, recipient_user_id, subject, body, is_read)
       VALUES (?, ?, ?, ?, ?, 0)`
    );
    for (const r of chosen) {
      if (r.id === opts.senderUserId && chosen.length > 1) continue;
      await insMsg.run(opts.schoolId, opts.senderUserId, r.id, msgSubject, bodyText);
    }
  }

  return { recipients: chosen, routingNote };
}

teacherPortalRouter.get(
  '/teacher/marks/matrix',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:enter', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const classId = Number(req.query.classId);
    const term = String(req.query.term || 'Term 1').trim();
    if (!classId) {
      res.status(400).json({ error: 'classId is required.' });
      return;
    }

    const cls = await db
      .prepare(`SELECT academic_year_id FROM classes WHERE id = ? AND school_id = ?`)
      .get<{ academic_year_id: number }>(classId, sid);
    if (!cls) {
      res.status(404).json({ error: 'Class not found in this school.' });
      return;
    }
    const ayId = Number(req.query.academicYearId || cls.academic_year_id);

    const out = await computeClassMarksMatrix({
      schoolId: sid,
      classId,
      academicYearId: ayId,
      term,
      userId: req.user!.id,
      userRole: req.user!.role,
    });
    if ('error' in out) {
      res.status(out.status).json({ error: out.error });
      return;
    }
    res.json(out.data);
  }
);

teacherPortalRouter.post(
  '/teacher/marks/batch-multi',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:enter', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    try {
      await assertTenantQuota(sid, { kind: 'mutation' });
    } catch (err) {
      if (handleQuotaError(res, err)) return;
      throw err;
    }

    const {
      classId,
      academicYearId,
      term,
      submitNow,
      allowPartial,
      recipientUserIds,
      submissionNote,
      entries,
      subjectIds,
    } = req.body ?? {};

    const cid = Number(classId);
    const termStr = String(term || 'Term 1').trim();
    const entryList: Array<Record<string, unknown>> = Array.isArray(entries) ? entries : [];
    const requestedSubjIds: number[] = Array.isArray(subjectIds)
      ? Array.from(new Set(subjectIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)))
      : [];

    if (!cid || !termStr) {
      res.status(400).json({ error: 'classId and term are required.' });
      return;
    }
    if (!submitNow && entryList.length === 0) {
      res.status(400).json({ error: 'At least one student-subject mark entry is required.' });
      return;
    }

    const cls = await db
      .prepare(`SELECT id, name, academic_year_id FROM classes WHERE id = ? AND school_id = ?`)
      .get<{ id: number; name: string; academic_year_id: number }>(cid, sid);
    if (!cls) {
      res.status(404).json({ error: 'Class not found in this school.' });
      return;
    }
    const ayId = Number(academicYearId || cls.academic_year_id);

    // Resolve authorized subject IDs for this user
    let allowedSubjectIds: Set<number> | null = null;
    if (req.user!.role === 'teacher') {
      const assigned = (await db
        .prepare(
          `SELECT subject_id FROM teacher_assignments
           WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? AND COALESCE(is_active, 1) = 1`
        )
        .all(sid, req.user!.id, cid)) as Array<{ subject_id: number }>;
      allowedSubjectIds = new Set(assigned.map((a) => Number(a.subject_id)));
      if (allowedSubjectIds.size === 0) {
        res.status(403).json({ error: 'You are not assigned to any subject in this class.' });
        return;
      }
      for (const item of entryList) {
        const subId = Number(item.subjectId);
        if (subId && !allowedSubjectIds.has(subId)) {
          res.status(403).json({ error: `You are not assigned to teach subject #${subId} in this class.` });
          return;
        }
      }
      for (const subId of requestedSubjIds) {
        if (!allowedSubjectIds.has(subId)) {
          res.status(403).json({ error: `You are not assigned to teach subject #${subId} in this class.` });
          return;
        }
      }
    }

    const targetStatus = submitNow ? 'SUBMITTED' : 'DRAFT';
    const touchedSubjectCounts = new Map<number, number>();
    let savedCount = 0;

    try {
      await db.transaction(async () => {
        // 1) Upsert all provided mark entries
        for (const item of entryList) {
          const studentId = Number(item.studentId);
          const subId = Number(item.subjectId);
          if (!studentId || !subId) continue;

          const student = await db
            .prepare(`SELECT id, class_id FROM students WHERE id = ? AND school_id = ?`)
            .get<{ id: number; class_id: number | null }>(studentId, sid);
          if (!student) throw new Error(`Student #${studentId} was not found in this school.`);

          if (Number(student.class_id) !== cid) {
            const crossEnrol = await db
              .prepare(
                `SELECT id FROM student_subject_enrolments
                 WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND subject_id = ? AND class_id = ? AND status = 'ACTIVE' LIMIT 1`
              )
              .get(sid, studentId, ayId, subId, cid);
            if (!crossEnrol) {
              throw new Error(`Student #${studentId} is not enrolled in subject #${subId} for this class.`);
            }
          }

          const existing = await db
            .prepare(
              `SELECT * FROM academic_results
               WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND subject_id = ? AND term = ?`
            )
            .get<Record<string, unknown>>(sid, studentId, ayId, subId, termStr);

          if (
            req.user!.role === 'teacher' &&
            existing &&
            ['APPROVED', 'PUBLISHED'].includes(String(existing.submission_status || ''))
          ) {
            // Skip locked entries during multi-subject bulk saves so other subjects still save cleanly
            continue;
          }

          const subjectRow = await db
            .prepare(`SELECT id, name, coefficient FROM subjects WHERE id = ? AND school_id = ?`)
            .get<{ id: number; name: string; coefficient: number }>(subId, sid);
          if (!subjectRow) throw new Error(`Subject #${subId} not found.`);

          const assignMeta = await db
            .prepare(
              `SELECT ca_weight_pct, practical_weight_pct, exam_weight_pct, max_score, coefficient
               FROM class_subject_assignments
               WHERE school_id = ? AND academic_year_id = ? AND subject_id = ? AND (class_id = ? OR class_id IS NULL)
               ORDER BY CASE WHEN class_id = ? THEN 0 ELSE 1 END LIMIT 1`
            )
            .get<{ ca_weight_pct: number; practical_weight_pct: number; exam_weight_pct: number; max_score: number; coefficient: number }>(
              sid,
              ayId,
              subId,
              cid,
              cid
            );

          const enrolment = await db
            .prepare(
              `SELECT * FROM student_subject_enrolments
               WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND subject_id = ? AND status = 'ACTIVE'`
            )
            .get<Record<string, unknown>>(sid, studentId, ayId, subId);

          const maxScore = Math.max(1, Number(item.maxScore ?? existing?.max_score ?? assignMeta?.max_score ?? 20));
          const assessmentDate = String(item.assessmentDate || existing?.assessment_date || new Date().toISOString().slice(0, 10)).trim();
          const remarks = String(item.remarks ?? existing?.remarks ?? '').trim();

          const caScore = item.caScore !== undefined ? Number(item.caScore) : Number(existing?.ca_score ?? 0);
          const classTestScore = item.classTestScore !== undefined ? Number(item.classTestScore) : Number(existing?.class_test_score ?? 0);
          const assignmentScore = item.assignmentScore !== undefined ? Number(item.assignmentScore) : Number(existing?.assignment_score ?? 0);
          const practicalScore = item.practicalScore !== undefined ? Number(item.practicalScore) : Number(existing?.practical_score ?? 0);
          const examScore = item.examScore !== undefined ? Number(item.examScore) : Number(existing?.exam_score ?? 0);

          for (const v of [caScore, classTestScore, assignmentScore, practicalScore, examScore]) {
            if (!Number.isFinite(v) || v < 0 || v > maxScore) {
              throw new Error(`Scores for student #${studentId} (subject #${subId}) must be between 0 and ${maxScore}.`);
            }
          }

          let caW = Number(existing?.ca_weight_pct ?? enrolment?.ca_weight_pct ?? assignMeta?.ca_weight_pct ?? 30);
          let pracW = Number(existing?.practical_weight_pct ?? enrolment?.practical_weight_pct ?? assignMeta?.practical_weight_pct ?? 0);
          let examW = Number(existing?.exam_weight_pct ?? enrolment?.exam_weight_pct ?? assignMeta?.exam_weight_pct ?? 70);
          if (Math.round(caW + pracW + examW) !== 100) {
            caW = 30;
            pracW = 0;
            examW = 70;
          }

          const formativeParts: number[] = [];
          if (caScore > 0 || (classTestScore === 0 && assignmentScore === 0)) formativeParts.push(caScore);
          if (classTestScore > 0) formativeParts.push(classTestScore);
          if (assignmentScore > 0) formativeParts.push(assignmentScore);
          const effectiveCa =
            formativeParts.length > 0 ? formativeParts.reduce((a, b) => a + b, 0) / formativeParts.length : 0;

          const totalScore = Number(((effectiveCa * caW + practicalScore * pracW + examScore * examW) / 100).toFixed(2));
          const percentage = Number(((totalScore / maxScore) * 100).toFixed(1));
          const gradeLetter = gradeFromPct(percentage);
          const coef = Number(existing?.coefficient_snapshot ?? enrolment?.coefficient_snapshot ?? assignMeta?.coefficient ?? subjectRow.coefficient ?? 1);
          const weightedScore = Number((totalScore * coef).toFixed(2));
          const subjNameSnap = String(existing?.subject_name_snapshot || enrolment?.subject_name_snapshot || subjectRow.name);
          const versionId = existing?.curriculum_version_id ?? enrolment?.curriculum_version_id ?? null;

          // On submitNow, keep status as DRAFT until completeness check passes below (or update directly if allowPartial or checked after)
          const upsertStatus = submitNow ? 'DRAFT' : targetStatus;

          await db
            .prepare(
              `INSERT INTO academic_results (
                school_id, student_id, academic_year_id, class_id, subject_id, term,
                assessment_type, ca_score, class_test_score, assignment_score, practical_score, exam_score,
                total_score, max_score, percentage, coefficient_snapshot, weighted_score,
                curriculum_version_id, subject_name_snapshot, ca_weight_pct, practical_weight_pct, exam_weight_pct,
                grade_letter, remarks, assessment_date, submission_status, submitted_at, is_published, recorded_by, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, 'TERM_COMPOSITE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'))
              ON CONFLICT(school_id, student_id, academic_year_id, subject_id, term) DO UPDATE SET
                ca_score = excluded.ca_score,
                class_test_score = excluded.class_test_score,
                assignment_score = excluded.assignment_score,
                practical_score = excluded.practical_score,
                exam_score = excluded.exam_score,
                total_score = excluded.total_score,
                max_score = excluded.max_score,
                percentage = excluded.percentage,
                coefficient_snapshot = excluded.coefficient_snapshot,
                weighted_score = excluded.weighted_score,
                ca_weight_pct = excluded.ca_weight_pct,
                practical_weight_pct = excluded.practical_weight_pct,
                exam_weight_pct = excluded.exam_weight_pct,
                grade_letter = excluded.grade_letter,
                remarks = excluded.remarks,
                assessment_date = excluded.assessment_date,
                submission_status = CASE WHEN academic_results.submission_status IN ('SUBMITTED','APPROVED','PUBLISHED') THEN academic_results.submission_status ELSE excluded.submission_status END,
                is_published = CASE WHEN academic_results.submission_status IN ('APPROVED','PUBLISHED') THEN academic_results.is_published ELSE 0 END,
                recorded_by = excluded.recorded_by,
                updated_at = datetime('now')`
            )
            .run(
              sid,
              studentId,
              ayId,
              cid,
              subId,
              termStr,
              caScore,
              classTestScore,
              assignmentScore,
              practicalScore,
              examScore,
              totalScore,
              maxScore,
              percentage,
              coef,
              weightedScore,
              versionId ? Number(versionId) : null,
              subjNameSnap,
              caW,
              pracW,
              examW,
              gradeLetter,
              remarks,
              assessmentDate,
              upsertStatus,
              null,
              req.user!.id
            );

          savedCount += 1;
          touchedSubjectCounts.set(subId, (touchedSubjectCounts.get(subId) || 0) + 1);
        }
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }

    // Recompute readiness after saving entries so completeness guardrail reflects latest saved marks
    const matrixOut = await computeClassMarksMatrix({
      schoolId: sid,
      classId: cid,
      academicYearId: ayId,
      term: termStr,
      userId: req.user!.id,
      userRole: req.user!.role,
    });
    if ('error' in matrixOut) {
      res.status(matrixOut.status).json({ error: matrixOut.error });
      return;
    }

    const matrix = matrixOut.data;

    if (!submitNow) {
      // Write draft logs per touched subject
      for (const [subId, count] of touchedSubjectCounts.entries()) {
        await db
          .prepare(
            `INSERT INTO marks_submission_logs (
              school_id, teacher_user_id, academic_year_id, class_id, subject_id, term,
              action, entries_count, status_snapshot, note, actor_user_id
            ) VALUES (?, ?, ?, ?, ?, ?, 'SAVED_DRAFT', ?, 'DRAFT', ?, ?)`
          )
          .run(
            sid,
            req.user!.id,
            ayId,
            cid,
            subId,
            termStr,
            count,
            String(submissionNote || 'Saved multi-subject marks draft').trim(),
            req.user!.id
          );
      }

      await logAudit({
        schoolId: sid,
        actorUserId: req.user!.id,
        entityType: 'marks_submission',
        entityId: `${cid}:MULTI:${termStr}`,
        action: 'MARKS_MULTI_SAVED',
        details: {
          savedCount,
          subjectsCount: touchedSubjectCounts.size,
        },
        ipAddress: req.ip,
      });

      res.status(201).json({
        ok: true,
        savedCount,
        submissionStatus: 'DRAFT',
        readiness: matrix.readiness,
      });
      return;
    }

    // Enforce completeness guardrail unless allowPartial is explicitly true
    if (!allowPartial && !matrix.readiness.allAssignedComplete) {
      res.status(400).json({
        error: `Please fill all marks for every student across all your assigned subjects before submitting (${matrix.readiness.missingEditableCells} missing entries across ${matrix.readiness.incompleteSummary.length} subject${matrix.readiness.incompleteSummary.length === 1 ? '' : 's'}). Draft entries were saved safely.`,
        code: 'INCOMPLETE_MARKS',
        savedCount,
        readiness: matrix.readiness,
      });
      return;
    }

    // Determine which subjects to promote to SUBMITTED
    const targetSubjectIds =
      requestedSubjIds.length > 0
        ? requestedSubjIds
        : matrix.assignedSubjectIds;

    if (targetSubjectIds.length === 0) {
      res.status(400).json({ error: 'No assigned subjects available to submit for this class.' });
      return;
    }

    let totalSubmittedEntries = 0;
    const subjectLines: Array<{
      subjectId: number;
      subjectName: string;
      subjectCode: string;
      entriesCount: number;
      averageScore: number | null;
      maxScore: number;
      passRate: number | null;
      missingCount: number;
    }> = [];

    await db.transaction(async () => {
      for (const subId of targetSubjectIds) {
        const upd = await db
          .prepare(
            `UPDATE academic_results SET
              submission_status = 'SUBMITTED',
              submitted_at = datetime('now'),
              updated_at = datetime('now')
             WHERE school_id = ? AND class_id = ? AND subject_id = ? AND academic_year_id = ? AND term = ?
               AND COALESCE(submission_status, 'DRAFT') IN ('DRAFT', 'RETURNED_FOR_CORRECTION')`
          )
          .run(sid, cid, subId, ayId, termStr);

        await db
          .prepare(
            `UPDATE student_assessments SET
              submission_status = 'SUBMITTED',
              submitted_at = datetime('now'),
              updated_at = datetime('now')
             WHERE school_id = ? AND class_id = ? AND subject_id = ? AND academic_year_id = ? AND term = ?
               AND submission_status IN ('DRAFT', 'RETURNED_FOR_CORRECTION')`
          )
          .run(sid, cid, subId, ayId, termStr);

        const sMeta = matrix.subjects.find((s) => s.id === subId);
        if (upd.changes > 0 && sMeta) {
          totalSubmittedEntries += upd.changes;
          subjectLines.push({
            subjectId: subId,
            subjectName: sMeta.name,
            subjectCode: sMeta.code,
            entriesCount: upd.changes,
            averageScore: sMeta.averageScore,
            maxScore: sMeta.maxScore,
            passRate: sMeta.passRate,
            missingCount: sMeta.missingCount,
          });
        }
      }
    });

    if (totalSubmittedEntries === 0) {
      res.status(400).json({
        error: 'No draft or returned marks found to submit across your assigned subjects.',
        readiness: matrix.readiness,
      });
      return;
    }

    const dispatch = await dispatchConsolidatedMarksNotice({
      schoolId: sid,
      senderUserId: req.user!.id,
      senderName: req.user!.full_name,
      classId: cid,
      className: cls.name,
      term: termStr,
      subjectLines,
      totalEntries: totalSubmittedEntries,
      requestedRecipientIds: Array.isArray(recipientUserIds) ? recipientUserIds : undefined,
      coverNote: String(submissionNote || '').trim(),
      allAssignedComplete: matrix.readiness.allAssignedComplete,
      allReportCardSubjectsComplete: matrix.readiness.allReportCardSubjectsComplete,
    });

    for (const sl of subjectLines) {
      await db
        .prepare(
          `INSERT INTO marks_submission_logs (
            school_id, teacher_user_id, academic_year_id, class_id, subject_id, term,
            action, entries_count, status_snapshot, note, actor_user_id
          ) VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, 'SUBMITTED', ?, ?)`
        )
        .run(sid, req.user!.id, ayId, cid, sl.subjectId, termStr, sl.entriesCount, dispatch.routingNote, req.user!.id);
    }

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'marks_submission',
      entityId: `${cid}:MULTI:${termStr}`,
      action: 'MARKS_MULTI_SUBMITTED',
      details: {
        savedCount,
        totalSubmittedEntries,
        submittedSubjects: subjectLines.map((s) => s.subjectName),
        allowPartial: Boolean(allowPartial),
        recipientIds: dispatch.recipients.map((r) => r.id),
      },
      ipAddress: req.ip,
    });

    res.status(200).json({
      ok: true,
      savedCount,
      submittedSubjects: subjectLines.length,
      totalSubmittedEntries,
      submissionStatus: 'SUBMITTED',
      recipients: dispatch.recipients,
      readiness: matrix.readiness,
    });
  }
);

teacherPortalRouter.get(
  '/school/classes/:id/report-cards',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['marks:enter', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const classId = Number(req.params.id);
    const term = String(req.query.term || 'Term 1').trim();

    if (req.user!.role === 'teacher') {
      const assigned = await db
        .prepare(
          `SELECT id FROM teacher_assignments
           WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? AND COALESCE(is_active, 1) = 1`
        )
        .get(sid, req.user!.id, classId);
      if (!assigned) {
        res.status(403).json({ error: 'Access denied to report cards outside your assigned classes.' });
        return;
      }
    }

    const students = (await db
      .prepare(
        `SELECT st.id, st.student_reg_no, st.full_name, st.class_id, st.academic_year_id
         FROM students st
         WHERE st.school_id = ? AND st.class_id = ? AND st.status = 'ACTIVE'
         ORDER BY st.full_name ASC`
      )
      .all(sid, classId)) as Array<{ id: number; student_reg_no: string; full_name: string; class_id: number; academic_year_id: number }>;

    const cards = await Promise.all(
      students.map(async (st) => {
        const agg = await db
          .prepare(
            `SELECT COUNT(*) AS subject_count,
                    SUM(CASE WHEN is_published = 1 OR submission_status = 'PUBLISHED' THEN 1 ELSE 0 END) AS published_count,
                    SUM(coefficient_snapshot) AS total_coef,
                    SUM(weighted_score) AS total_weighted
             FROM academic_results
             WHERE school_id = ? AND student_id = ? AND term = ?`
          )
          .get<{
            subject_count: number;
            published_count: number;
            total_coef: number | null;
            total_weighted: number | null;
          }>(sid, st.id, term);
        const rcRec = await db
          .prepare(
            `SELECT verification_code, status, issued_at
             FROM report_card_records
             WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
          )
          .get<{ verification_code: string; status: string; issued_at: string }>(sid, st.id, st.academic_year_id, term);

        const totalCoef = Number(agg?.total_coef || 0);
        const weightedAverage = totalCoef > 0 ? Number((Number(agg?.total_weighted || 0) / totalCoef).toFixed(2)) : 0;

        return {
          studentId: st.id,
          studentRegNo: st.student_reg_no,
          studentName: st.full_name,
          subjectCount: Number(agg?.subject_count || 0),
          publishedCount: Number(agg?.published_count || 0),
          weightedAverage,
          percentage: Number(((weightedAverage / 20) * 100).toFixed(1)),
          verificationCode: rcRec?.verification_code || null,
          verificationStatus: rcRec?.status || null,
        };
      })
    );

    cards.sort((a, b) => b.weightedAverage - a.weightedAverage);
    res.json({
      classId,
      term,
      reportCards: cards.map((c, idx) => ({ ...c, rank: c.subjectCount > 0 ? idx + 1 : null })),
    });
  }
);
