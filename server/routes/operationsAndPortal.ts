import crypto from 'crypto';
import { Router } from 'express';
import { db, logAudit } from '../db.ts';
import {
  authenticate,
  escapeHtml,
  getAuthPolicySettings,
  hashPassword,
  hashToken,
  hasPermission,
  rateLimit,
  requireAnyPermission,
  requirePermission,
  requireRoles,
  requireSchoolContext,
  verifyPassword,
  wrapRouterAsync,
} from '../security.ts';
import { sendEmailNotification } from '../services/notificationService.ts';
import { writeEnterpriseAuditLog } from '../services/rbacService.ts';
import { getEffectiveSchoolSubscription } from '../services/saasService.ts';
import { generateTimetablePdf, type TimetablePdfSlot } from '../services/timetablePdfService.ts';
import { computeSchoolRankings, type MissingMarkPolicy, type TiePolicy } from '../services/academicRankingService.ts';

export const operationsAndPortalRouter = wrapRouterAsync(Router());

export async function getOrInitModuleSettings(schoolId: number) {
  await db.prepare(`INSERT OR IGNORE INTO school_module_settings (school_id) VALUES (?)`).run(schoolId);
  return (await db.prepare(`SELECT * FROM school_module_settings WHERE school_id = ?`).get(schoolId)) as {
    school_id: number;
    library_enabled: number;
    resources_enabled: number;
    transport_enabled: number;
    boarding_enabled: number;
    messaging_enabled: number;
    timetable_enabled: number;
    hr_attendance_enabled: number;
    inventory_enabled: number;
    security_enabled: number;
    discipline_enabled: number;
    hr_payroll_enabled: number;
    certificates_enabled: number;
    welfare_enabled: number;
    secretary_enabled: number;
  };
}

const FLAG_TO_PLAN_MODULE: Record<string, string> = {
  library_enabled: 'library',
  resources_enabled: 'resources',
  transport_enabled: 'transport',
  boarding_enabled: 'boarding',
  messaging_enabled: 'messaging',
  timetable_enabled: 'timetable',
  hr_attendance_enabled: 'hr_attendance',
};

type ModuleFlagKey =
  | 'library_enabled'
  | 'resources_enabled'
  | 'transport_enabled'
  | 'boarding_enabled'
  | 'messaging_enabled'
  | 'timetable_enabled'
  | 'hr_attendance_enabled'
  | 'inventory_enabled'
  | 'security_enabled'
  | 'discipline_enabled'
  | 'hr_payroll_enabled'
  | 'certificates_enabled'
  | 'welfare_enabled'
  | 'secretary_enabled';

async function assertModuleEnabled(schoolId: number, flag: ModuleFlagKey): Promise<boolean> {
  const settings = await getOrInitModuleSettings(schoolId);
  if (settings[flag] === 0) return false;
  const subStatus = await getEffectiveSchoolSubscription(schoolId);
  if (subStatus.isSuspendedBlocked || subStatus.isExpiredBlocked) return false;
  const modKey = FLAG_TO_PLAN_MODULE[flag];
  if (modKey && subStatus.limits.allowedModules[modKey] === false) return false;
  return true;
}

async function getParentForUser(schoolId: number, userId: number) {
  return db
    .prepare(`SELECT * FROM parents WHERE school_id = ? AND user_id = ?`)
    .get<{ id: number; full_name: string }>(schoolId, userId);
}

// ---------------------------------------------------------------------------
// 1. PASSWORD CHANGE, FORGOT PASSWORD & RESET PASSWORD
// ---------------------------------------------------------------------------

operationsAndPortalRouter.post('/auth/change-password', authenticate, rateLimit(15, 60_000), async (req, res) => {
  const policy = await getAuthPolicySettings();
  const minLen = policy.auth_min_password_length;
  const { currentPassword, newPassword } = req.body ?? {};
  if (!currentPassword || !newPassword || String(newPassword).length < minLen) {
    res.status(400).json({ error: `Current password and new password (min ${minLen} chars) are required.` });
    return;
  }

  const userRow = await db
    .prepare(`SELECT id, school_id, password_hash FROM users WHERE id = ?`)
    .get<{ id: number; school_id: number | null; password_hash: string }>(req.user!.id);

  if (!userRow || !verifyPassword(String(currentPassword), userRow.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  const newHash = hashPassword(String(newPassword));
  await db.transaction(async () => {
    await db
      .prepare(`UPDATE users SET password_hash = ?, must_change_password = 0, last_password_changed_at = datetime('now') WHERE id = ?`)
      .run(newHash, userRow.id);
    // Invalidate other active sessions when password changes
    const currentToken = req.headers.authorization?.slice(7).trim();
    if (currentToken) {
      await db.prepare(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`).run(userRow.id, hashToken(currentToken));
    }
    await logAudit({
      schoolId: userRow.school_id,
      actorUserId: userRow.id,
      entityType: 'user_security',
      entityId: userRow.id,
      action: 'PASSWORD_CHANGED',
      ipAddress: req.ip,
    });
  });

  res.json({ ok: true });
});

operationsAndPortalRouter.post('/auth/forgot-password', rateLimit(10, 60_000), async (req, res) => {
  const cleanIdentifier = String(req.body?.email || req.body?.identifier || '').trim().toLowerCase();
  if (!cleanIdentifier) {
    res.status(400).json({ error: 'Valid account email address or username is required.' });
    return;
  }

  const userRow = await db
    .prepare(
      `SELECT id, school_id, full_name, email, is_active FROM users
       WHERE LOWER(email) = ? OR (username IS NOT NULL AND username != '' AND LOWER(username) = ?)
       LIMIT 1`
    )
    .get<{ id: number; school_id: number | null; full_name: string; email: string; is_active: number }>(
      cleanIdentifier,
      cleanIdentifier
    );

  // Never disclose account existence and NEVER return raw reset tokens in HTTP JSON
  if (userRow && userRow.is_active) {
    const policy = await getAuthPolicySettings();
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + policy.auth_reset_expiry_minutes * 60 * 1000).toISOString();

    await db
      .prepare(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`)
      .run(userRow.id, tokenHash, expiresAt);

    const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
    const resetLink = `${baseUrl}/reset-password?reset_token=${encodeURIComponent(rawToken)}`;

    await sendEmailNotification({
      schoolId: userRow.school_id,
      to: userRow.email,
      subject: 'KRR GLOBAL — Password Reset Request',
      category: 'PASSWORD_RESET',
      html: `<p>Dear ${escapeHtml(userRow.full_name)},</p>
             <p>A password reset was requested for your KRR GLOBAL account. Use the single-use link below within ${policy.auth_reset_expiry_minutes} minutes:</p>
             <p><a href="${escapeHtml(resetLink)}">${escapeHtml(resetLink)}</a></p>
             <p>If you did not request this reset, you can safely ignore this message.</p>`,
    });

    await logAudit({
      schoolId: userRow.school_id,
      actorUserId: userRow.id,
      entityType: 'user_security',
      entityId: userRow.id,
      action: 'PASSWORD_RESET_REQUESTED',
      ipAddress: req.ip,
    });
  }

  res.json({
    ok: true,
    message: 'If an active account matches that email or username, password reset instructions have been processed.',
  });
});

operationsAndPortalRouter.post('/auth/reset-password', rateLimit(10, 60_000), async (req, res) => {
  const policy = await getAuthPolicySettings();
  const minLen = policy.auth_min_password_length;
  const { token, newPassword } = req.body ?? {};
  if (!token || !newPassword || String(newPassword).length < minLen) {
    res.status(400).json({ error: `Valid reset token and new password (min ${minLen} chars) are required.` });
    return;
  }

  const tokenHash = hashToken(String(token).trim());
  const row = await db
    .prepare(
      `SELECT prt.*, u.school_id, u.email, u.full_name, u.is_active
       FROM password_reset_tokens prt
       JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = ?`
    )
    .get<{
      id: number;
      user_id: number;
      school_id: number | null;
      email: string;
      full_name: string;
      expires_at: string;
      used_at: string | null;
      is_active: number;
    }>(tokenHash);

  if (!row || !row.is_active || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    return;
  }

  const newHash = hashPassword(String(newPassword));
  await db.transaction(async () => {
    await db
      .prepare(
        `UPDATE users SET password_hash = ?, must_change_password = 0, email_verified = 1, last_password_changed_at = datetime('now')
         WHERE id = ?`
      )
      .run(newHash, row.user_id);
    await db.prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?`).run(row.id);
    // Security: revoke all existing bearer sessions after password reset
    await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(row.user_id);
    await logAudit({
      schoolId: row.school_id,
      actorUserId: row.user_id,
      entityType: 'user_security',
      entityId: row.user_id,
      action: 'PASSWORD_RESET_COMPLETED',
      ipAddress: req.ip,
    });
  });

  await sendEmailNotification({
    schoolId: row.school_id,
    to: row.email,
    subject: 'KRR GLOBAL — Password Updated',
    category: 'SECURITY_ALERT',
    html: `<p>Dear ${escapeHtml(row.full_name || row.email)},</p>
           <p>Your KRR GLOBAL account password was successfully reset and all previous sessions were signed out.</p>`,
  });

  res.json({ ok: true });
});

operationsAndPortalRouter.post('/auth/activate-account', rateLimit(15, 60_000), async (req, res) => {
  const policy = await getAuthPolicySettings();
  const minLen = policy.auth_min_password_length;
  const { token, newPassword } = req.body ?? {};
  if (!token || !newPassword || String(newPassword).length < minLen) {
    res.status(400).json({ error: `Valid activation token and password (min ${minLen} chars) are required.` });
    return;
  }

  const tokenHash = hashToken(String(token).trim());
  const row = await db
    .prepare(
      `SELECT avt.*, u.school_id, u.email, u.full_name, u.is_active
       FROM account_verification_tokens avt
       JOIN users u ON u.id = avt.user_id
       WHERE avt.token_hash = ?`
    )
    .get<{
      id: number;
      user_id: number;
      school_id: number | null;
      email: string;
      full_name: string;
      expires_at: string;
      verified_at: string | null;
      is_active: number;
    }>(tokenHash);

  if (!row || !row.is_active || row.verified_at || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Activation token is invalid or has expired.' });
    return;
  }

  const newHash = hashPassword(String(newPassword));
  await db.transaction(async () => {
    await db
      .prepare(
        `UPDATE users SET password_hash = ?, must_change_password = 0, email_verified = 1, last_password_changed_at = datetime('now')
         WHERE id = ?`
      )
      .run(newHash, row.user_id);
    await db
      .prepare(`UPDATE account_verification_tokens SET verified_at = datetime('now') WHERE id = ?`)
      .run(row.id);
    await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(row.user_id);
    await logAudit({
      schoolId: row.school_id,
      actorUserId: row.user_id,
      entityType: 'user_security',
      entityId: row.user_id,
      action: 'ACCOUNT_ACTIVATED_WITH_PASSWORD',
      ipAddress: req.ip,
    });
  });

  await sendEmailNotification({
    schoolId: row.school_id,
    to: row.email,
    subject: 'KRR GLOBAL — Account Activated',
    category: 'ACCOUNT_ACTIVATION',
    html: `<p>Dear ${escapeHtml(row.full_name || row.email)},</p>
           <p>Your institutional account has been activated. You may now sign in with your credentials.</p>`,
  });

  res.json({ ok: true, email: row.email });
});

// ---------------------------------------------------------------------------
// 2. CONFIGURABLE SCHOOL MODULE SETTINGS
// ---------------------------------------------------------------------------

operationsAndPortalRouter.get('/school/modules', authenticate, requireSchoolContext, async (req, res) => {
  const modules = await getOrInitModuleSettings(req.effectiveSchoolId!);
  res.json({ modules });
});

operationsAndPortalRouter.put(
  '/school/modules',
  authenticate,
  requireSchoolContext,
  requirePermission('settings:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const current = await getOrInitModuleSettings(sid);
    const {
      libraryEnabled,
      resourcesEnabled,
      transportEnabled,
      boardingEnabled,
      messagingEnabled,
      timetableEnabled,
      hrAttendanceEnabled,
      inventoryEnabled,
      securityEnabled,
      disciplineEnabled,
      hrPayrollEnabled,
      certificatesEnabled,
      welfareEnabled,
      secretaryEnabled,
    } = req.body ?? {};

    await db
      .prepare(
        `UPDATE school_module_settings SET
          library_enabled = ?,
          resources_enabled = ?,
          transport_enabled = ?,
          boarding_enabled = ?,
          messaging_enabled = ?,
          timetable_enabled = ?,
          hr_attendance_enabled = ?,
          inventory_enabled = ?,
          security_enabled = ?,
          discipline_enabled = ?,
          hr_payroll_enabled = ?,
          certificates_enabled = ?,
          welfare_enabled = ?,
          secretary_enabled = ?,
          updated_by = ?,
          updated_at = datetime('now')
         WHERE school_id = ?`
      )
      .run(
        libraryEnabled === undefined ? current.library_enabled : libraryEnabled ? 1 : 0,
        resourcesEnabled === undefined ? current.resources_enabled : resourcesEnabled ? 1 : 0,
        transportEnabled === undefined ? current.transport_enabled : transportEnabled ? 1 : 0,
        boardingEnabled === undefined ? current.boarding_enabled : boardingEnabled ? 1 : 0,
        messagingEnabled === undefined ? current.messaging_enabled : messagingEnabled ? 1 : 0,
        timetableEnabled === undefined ? current.timetable_enabled : timetableEnabled ? 1 : 0,
        hrAttendanceEnabled === undefined ? current.hr_attendance_enabled : hrAttendanceEnabled ? 1 : 0,
        inventoryEnabled === undefined ? current.inventory_enabled : inventoryEnabled ? 1 : 0,
        securityEnabled === undefined ? current.security_enabled : securityEnabled ? 1 : 0,
        disciplineEnabled === undefined ? current.discipline_enabled : disciplineEnabled ? 1 : 0,
        hrPayrollEnabled === undefined ? current.hr_payroll_enabled : hrPayrollEnabled ? 1 : 0,
        certificatesEnabled === undefined ? current.certificates_enabled : certificatesEnabled ? 1 : 0,
        welfareEnabled === undefined ? current.welfare_enabled : welfareEnabled ? 1 : 0,
        secretaryEnabled === undefined ? current.secretary_enabled : secretaryEnabled ? 1 : 0,
        req.user!.id,
        sid
      );

    const modules = await getOrInitModuleSettings(sid);
    res.json({ modules });
  }
);

// ---------------------------------------------------------------------------
// 3. STUDENT PORTAL ACCOUNT PROVISIONING & STUDENT PORTAL DATA
// ---------------------------------------------------------------------------

operationsAndPortalRouter.post(
  '/school/students/:id/account',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['students:manage', 'users:provision']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const studentId = Number(req.params.id);
    const policy = await getAuthPolicySettings();
    const minLen = policy.auth_min_password_length;
    const { email, password, language } = req.body ?? {};

    if (!email || !password || String(password).length < minLen) {
      res.status(400).json({ error: `Student login email and password (min ${minLen} chars) are required.` });
      return;
    }

    const student = await db
      .prepare(`SELECT * FROM students WHERE id = ? AND school_id = ?`)
      .get<{ id: number; full_name: string; user_id: number | null; student_reg_no: string }>(studentId, sid);

    if (!student) {
      res.status(404).json({ error: 'Student not found in this school.' });
      return;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const existingEmail = student.user_id
      ? await db.prepare(`SELECT id FROM users WHERE email = ? AND id != ?`).get(cleanEmail, student.user_id)
      : await db.prepare(`SELECT id FROM users WHERE email = ?`).get(cleanEmail);
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = await db.transaction(async () => {
      if (student.user_id) {
        await db
          .prepare(`UPDATE users SET email = ?, password_hash = ?, language = ? WHERE id = ? AND school_id = ?`)
          .run(cleanEmail, hashPassword(String(password)), language === 'fr' ? 'fr' : 'en', student.user_id, sid);
        return student.user_id;
      }

      const uRes = await db
        .prepare(
          `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language)
           VALUES (?, ?, ?, '', ?, 'student', ?)`
        )
        .run(sid, student.full_name, cleanEmail, hashPassword(String(password)), language === 'fr' ? 'fr' : 'en');
      const uid = Number(uRes.lastInsertRowid);
      await db.prepare(`UPDATE students SET user_id = ? WHERE id = ? AND school_id = ?`).run(uid, student.id, sid);

      await logAudit({
        schoolId: sid,
        actorUserId: req.user!.id,
        entityType: 'student_portal_account',
        entityId: student.id,
        action: 'STUDENT_PORTAL_LOGIN_PROVISIONED',
        details: { studentRegNo: student.student_reg_no, email: cleanEmail },
        ipAddress: req.ip,
      });

      return uid;
    });

    res.status(201).json({ userId, email: cleanEmail, studentId: student.id });
  }
);

operationsAndPortalRouter.get(
  '/student/portal',
  authenticate,
  requireSchoolContext,
  requireRoles('student'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const student = await db
      .prepare(
        `SELECT st.*, c.name AS class_name, c.section AS class_section, ay.name AS academic_year_name,
                tt.code AS trade_code, tt.name_en AS trade_name,
                es.code AS stream_code, es.name_en AS stream_name
         FROM students st
         LEFT JOIN classes c ON c.id = st.class_id
         LEFT JOIN academic_years ay ON ay.id = st.academic_year_id
         LEFT JOIN technical_trades tt ON tt.id = COALESCE(st.trade_id, c.trade_id)
         LEFT JOIN education_streams es ON es.id = COALESCE(st.stream_id, c.stream_id)
         WHERE st.school_id = ? AND st.user_id = ?`
      )
      .get<Record<string, unknown> & { id: number; class_id: number | null }>(sid, req.user!.id);

    if (!student) {
      res.status(404).json({ error: 'Student profile is not yet linked to this login.' });
      return;
    }

    const timetable = student.class_id
      ? await db
          .prepare(
            `SELECT ts.*, c.name AS class_name, s.name AS subject_name, u.full_name AS teacher_name
             FROM timetable_slots ts
             JOIN classes c ON c.id = ts.class_id
             JOIN subjects s ON s.id = ts.subject_id
             LEFT JOIN users u ON u.id = ts.teacher_user_id
             WHERE ts.school_id = ? AND ts.class_id = ? AND ts.is_published = 1
             ORDER BY ts.day_of_week ASC, ts.start_time ASC`
          )
          .all(sid, student.class_id)
      : [];

    const results = await db
      .prepare(
        `SELECT ar.*, COALESCE(NULLIF(ar.subject_name_snapshot, ''), s.name) AS subject_name,
                s.code AS subject_code,
                COALESCE(NULLIF(ar.coefficient_snapshot, 0), s.coefficient) AS coefficient
         FROM academic_results ar
         JOIN subjects s ON s.id = ar.subject_id
         WHERE ar.school_id = ? AND ar.student_id = ? AND ar.is_published = 1
         ORDER BY ar.term ASC, subject_name ASC`
      )
      .all(sid, student.id);

    const attendance = await db
      .prepare(
        `SELECT att.*, c.name AS class_name
         FROM attendance att
         LEFT JOIN classes c ON c.id = att.class_id
         WHERE att.school_id = ? AND att.student_id = ?
         ORDER BY att.attendance_date DESC LIMIT 60`
      )
      .all(sid, student.id);

    const invoices = (await db
      .prepare(
        `SELECT inv.id, inv.invoice_number, inv.title, inv.category, inv.total_amount, inv.confirmed_paid, inv.status, inv.due_date
         FROM student_invoices inv
         WHERE inv.school_id = ? AND inv.student_id = ? AND inv.status != 'CANCELLED'
         ORDER BY inv.due_date ASC`
      )
      .all(sid, student.id)) as Array<{ total_amount: number; confirmed_paid: number }>;

    const totalFees = invoices.reduce((s, i) => s + Number(i.total_amount || 0), 0);
    const totalPaid = invoices.reduce((s, i) => s + Number(i.confirmed_paid || 0), 0);

    const events = await db
      .prepare(`SELECT * FROM school_events WHERE school_id = ? ORDER BY start_date ASC LIMIT 25`)
      .all(sid);

    const messages = await db
      .prepare(
        `SELECT pm.*, su.full_name AS sender_name, ru.full_name AS recipient_name
         FROM portal_messages pm
         JOIN users su ON su.id = pm.sender_user_id
         LEFT JOIN users ru ON ru.id = pm.recipient_user_id
         WHERE pm.school_id = ? AND (pm.sender_user_id = ? OR pm.recipient_user_id = ?)
         ORDER BY pm.created_at DESC LIMIT 50`
      )
      .all(sid, req.user!.id, req.user!.id);

    const modules = await getOrInitModuleSettings(sid);
    const resources = modules.resources_enabled
      ? await db
          .prepare(
            `SELECT sr.*, c.name AS class_name, s.name AS subject_name
             FROM school_resources sr
             LEFT JOIN classes c ON c.id = sr.class_id
             LEFT JOIN subjects s ON s.id = sr.subject_id
             WHERE sr.school_id = ? AND (sr.class_id IS NULL OR sr.class_id = ?)
             ORDER BY sr.created_at DESC`
          )
          .all(sid, student.class_id)
      : [];

    res.json({
      student,
      timetable,
      results,
      attendance,
      invoices,
      feeSummary: {
        totalFees,
        totalPaid,
        balance: Math.max(0, totalFees - totalPaid),
      },
      events,
      messages,
      resources,
      modules,
    });
  }
);

// ---------------------------------------------------------------------------
// 4. ATTENDANCE REGISTERS, HR, DEPARTMENTS & STAFF ATTENDANCE
// ---------------------------------------------------------------------------

operationsAndPortalRouter.get('/school/attendance', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const classId = req.query.classId ? Number(req.query.classId) : null;
  const date = req.query.date ? String(req.query.date) : null;

  let where = `att.school_id = ?`;
  const params: unknown[] = [sid];

  if (req.user!.role === 'parent') {
    const parent = await getParentForUser(sid, req.user!.id);
    if (!parent) {
      res.json({ records: [] });
      return;
    }
    where += ` AND st.parent_id = ?`;
    params.push(parent.id);
  } else if (req.user!.role === 'student') {
    where += ` AND st.user_id = ?`;
    params.push(req.user!.id);
  } else if (req.user!.role === 'teacher') {
    where += ` AND att.class_id IN (SELECT class_id FROM teacher_assignments WHERE school_id = ? AND teacher_user_id = ? AND COALESCE(is_active,1) = 1)`;
    params.push(sid, req.user!.id);
  } else if (
    !hasPermission(req.user!, 'discipline:view') &&
    !hasPermission(req.user!, 'academics:view') &&
    !hasPermission(req.user!, 'students:view')
  ) {
    res.status(403).json({ error: 'Access denied to attendance registers.' });
    return;
  }

  if (classId) {
    where += ` AND att.class_id = ?`;
    params.push(classId);
  }
  if (date) {
    where += ` AND att.attendance_date = ?`;
    params.push(date);
  }

  const records = await db
    .prepare(
      `SELECT att.*, st.full_name AS student_name, st.student_reg_no, c.name AS class_name
       FROM attendance att
       JOIN students st ON st.id = att.student_id
       LEFT JOIN classes c ON c.id = att.class_id
       WHERE ${where}
       ORDER BY att.attendance_date DESC, st.full_name ASC
       LIMIT 200`
    )
    .all(...params);

  res.json({ records });
});

operationsAndPortalRouter.post(
  '/school/attendance/bulk',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['academics:manage', 'marks:enter', 'discipline:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { classId, attendanceDate, records } = req.body ?? {};
    const targetClassId = Number(classId);
    const targetDate = String(attendanceDate || new Date().toISOString().slice(0, 10));

    if (!targetClassId || !Array.isArray(records) || records.length === 0) {
      res.status(400).json({ error: 'classId and non-empty records array are required.' });
      return;
    }

    if (req.user!.role === 'teacher') {
      const assigned = await db
        .prepare(
          `SELECT id FROM teacher_assignments
           WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? AND COALESCE(is_active, 1) = 1`
        )
        .get(sid, req.user!.id, targetClassId);
      if (!assigned) {
        res.status(403).json({ error: 'Teachers may only record attendance for assigned classes.' });
        return;
      }
    }

    const cls = await db
      .prepare(`SELECT id, academic_year_id FROM classes WHERE id = ? AND school_id = ?`)
      .get<{ id: number; academic_year_id: number }>(targetClassId, sid);
    if (!cls) {
      res.status(404).json({ error: 'Class not found in this school.' });
      return;
    }

    const upsert = db.prepare(
      `INSERT INTO attendance (school_id, student_id, class_id, academic_year_id, attendance_date, status, note, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(school_id, student_id, attendance_date) DO UPDATE SET
         status = excluded.status,
         note = excluded.note,
         recorded_by = excluded.recorded_by`
    );

    let saved = 0;
    await db.transaction(async () => {
      for (const item of records as Array<{ studentId: number; status: string; note?: string }>) {
        if (!['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(String(item.status))) {
          throw new Error('INVALID_ATTENDANCE_STATUS');
        }
        const stu = await db
          .prepare(`SELECT id FROM students WHERE id = ? AND school_id = ? AND class_id = ?`)
          .get(Number(item.studentId), sid, targetClassId);
        if (!stu) continue;
        await upsert.run(sid, Number(item.studentId), targetClassId, cls.academic_year_id, targetDate, item.status, String(item.note || '').trim(), req.user!.id);
        saved += 1;
      }
    });

    res.status(201).json({ ok: true, saved });
  }
);

operationsAndPortalRouter.get('/school/departments', authenticate, requireSchoolContext, async (req, res) => {
  const departments = await db
    .prepare(
      `SELECT d.*, u.full_name AS head_name
       FROM departments d
       LEFT JOIN users u ON u.id = d.head_user_id
       WHERE d.school_id = ?
       ORDER BY d.name_en ASC`
    )
    .all(req.effectiveSchoolId);
  res.json({ departments });
});

operationsAndPortalRouter.post(
  '/school/departments',
  authenticate,
  requireSchoolContext,
  requirePermission('org:manage'),
  async (req, res) => {
    const { code, nameEn, nameFr, headUserId } = req.body ?? {};
    if (!code || !nameEn) {
      res.status(400).json({ error: 'Department code and nameEn are required.' });
      return;
    }
    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
    try {
      const r = await db
        .prepare(`INSERT INTO departments (school_id, code, name_en, name_fr, head_user_id) VALUES (?, ?, ?, ?, ?)`)
        .run(req.effectiveSchoolId, cleanCode, String(nameEn).trim(), String(nameFr || nameEn).trim(), headUserId ? Number(headUserId) : null);
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: `Department code "${cleanCode}" already exists.` });
    }
  }
);

operationsAndPortalRouter.delete(
  '/school/departments/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('org:manage'),
  async (req, res) => {
    await db.prepare(`DELETE FROM departments WHERE id = ? AND school_id = ?`).run(Number(req.params.id), req.effectiveSchoolId);
    res.json({ ok: true });
  }
);

operationsAndPortalRouter.patch(
  '/school/staff/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'users:provision']),
  async (req, res) => {
    const staffId = Number(req.params.id);
    const sid = req.effectiveSchoolId!;
    const existing = await db
      .prepare(`SELECT id, role, is_active FROM users WHERE id = ? AND school_id = ? AND role NOT IN ('parent', 'student')`)
      .get<{ id: number; role: string; is_active: number }>(staffId, sid);
    if (!existing) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    const { role, isActive, fullName, phone, dutyPostId, departmentId, portalKey, suspendedReason } = req.body ?? {};
    if (role !== undefined) {
      const roleDef = await db
        .prepare(
          `SELECT id FROM rbac_roles
           WHERE code = ? AND is_active = 1 AND (school_id = ? OR school_id IS NULL) LIMIT 1`
        )
        .get(String(role), sid);
      if (!roleDef || ['parent', 'student', 'platform_super_admin'].includes(String(role))) {
        res.status(400).json({ error: 'Invalid staff role.' });
        return;
      }
    }
    await db
      .prepare(
        `UPDATE users SET
          role = COALESCE(?, role),
          is_active = COALESCE(?, is_active),
          full_name = COALESCE(?, full_name),
          phone = COALESCE(?, phone),
          duty_post_id = CASE WHEN ? = 1 THEN ? ELSE duty_post_id END,
          department_id = CASE WHEN ? = 1 THEN ? ELSE department_id END,
          portal_key = COALESCE(?, portal_key),
          suspended_reason = COALESCE(?, suspended_reason)
         WHERE id = ? AND school_id = ?`
      )
      .run(
        role ?? null,
        isActive === undefined ? null : isActive ? 1 : 0,
        fullName ?? null,
        phone ?? null,
        dutyPostId !== undefined ? 1 : 0,
        dutyPostId ? Number(dutyPostId) : null,
        departmentId !== undefined ? 1 : 0,
        departmentId ? Number(departmentId) : null,
        portalKey !== undefined ? String(portalKey).trim() : null,
        suspendedReason !== undefined ? String(suspendedReason).trim() : null,
        staffId,
        sid
      );

    if (isActive === false) {
      await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(staffId);
    }

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'STAFF',
      action: isActive === false ? 'STAFF_SUSPENDED' : 'STAFF_UPDATED',
      entityType: 'user',
      entityId: staffId,
      before: existing,
      after: req.body ?? {},
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  }
);

operationsAndPortalRouter.put(
  '/school/staff/:id/profile',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'users:provision']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const staffUserId = Number(req.params.id);
    const staff = await db
      .prepare(`SELECT id FROM users WHERE id = ? AND school_id = ? AND role NOT IN ('parent', 'student')`)
      .get(staffUserId, sid);
    if (!staff) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    const {
      departmentId,
      dutyPostId,
      staffCode,
      jobTitle,
      staffCategory,
      contractType,
      employmentType,
      employmentStatus,
      hireDate,
      qualifications,
      specialization,
      emergencyContact,
      residentialAddress,
      dateOfBirth,
      gender,
      nationalIdNumber,
      baseSalary,
      salaryCurrency,
      bankOrMomoAccount,
      appraisalNotes,
    } = req.body ?? {};
    const validStatus = ['ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'INACTIVE'].includes(String(employmentStatus || 'ACTIVE').toUpperCase())
      ? String(employmentStatus || 'ACTIVE').toUpperCase()
      : 'ACTIVE';
    const canEditPayroll = hasPermission(req.user!, 'payroll:manage') || hasPermission(req.user!, 'staff:manage');
    await db
      .prepare(
        `INSERT INTO staff_profiles (
          school_id, user_id, department_id, duty_post_id, staff_code, job_title,
          staff_category, contract_type, employment_type, employment_status, hire_date,
          qualifications, specialization, emergency_contact, residential_address,
          date_of_birth, gender, national_id_number, base_salary, salary_currency,
          bank_or_momo_account, appraisal_notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           department_id = excluded.department_id,
           duty_post_id = excluded.duty_post_id,
           staff_code = excluded.staff_code,
           job_title = excluded.job_title,
           staff_category = excluded.staff_category,
           contract_type = excluded.contract_type,
           employment_type = excluded.employment_type,
           employment_status = excluded.employment_status,
           hire_date = excluded.hire_date,
           qualifications = excluded.qualifications,
           specialization = excluded.specialization,
           emergency_contact = excluded.emergency_contact,
           residential_address = excluded.residential_address,
           date_of_birth = excluded.date_of_birth,
           gender = excluded.gender,
           national_id_number = excluded.national_id_number,
           base_salary = CASE WHEN ? = 1 THEN excluded.base_salary ELSE staff_profiles.base_salary END,
           salary_currency = excluded.salary_currency,
           bank_or_momo_account = CASE WHEN ? = 1 THEN excluded.bank_or_momo_account ELSE staff_profiles.bank_or_momo_account END,
           appraisal_notes = excluded.appraisal_notes,
           updated_at = datetime('now')`
      )
      .run(
        sid,
        staffUserId,
        departmentId ? Number(departmentId) : null,
        dutyPostId ? Number(dutyPostId) : null,
        String(staffCode || '').trim(),
        String(jobTitle || '').trim(),
        String(staffCategory || 'TEACHING').toUpperCase(),
        String(contractType || 'PERMANENT').toUpperCase(),
        String(employmentType || 'FULL_TIME').toUpperCase(),
        validStatus,
        String(hireDate || '').trim(),
        String(qualifications || '').trim(),
        String(specialization || '').trim(),
        String(emergencyContact || '').trim(),
        String(residentialAddress || '').trim(),
        String(dateOfBirth || '').trim(),
        String(gender || '').trim(),
        String(nationalIdNumber || '').trim(),
        Number(baseSalary || 0),
        String(salaryCurrency || 'XAF').toUpperCase(),
        String(bankOrMomoAccount || '').trim(),
        String(appraisalNotes || '').trim(),
        canEditPayroll && baseSalary !== undefined ? 1 : 0,
        canEditPayroll && bankOrMomoAccount !== undefined ? 1 : 0
      );
    res.json({ ok: true });
  }
);

operationsAndPortalRouter.get(
  '/school/staff-attendance',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:view', 'staff:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertModuleEnabled(sid, 'hr_attendance_enabled'))) {
      res.status(403).json({ error: 'HR attendance tracking module is disabled for this school.' });
      return;
    }
    const records = await db
      .prepare(
        `SELECT sa.*, u.full_name AS staff_name, u.role AS staff_role
         FROM staff_attendance sa
         JOIN users u ON u.id = sa.user_id
         WHERE sa.school_id = ?
         ORDER BY sa.attendance_date DESC, u.full_name ASC
         LIMIT 150`
      )
      .all(sid);
    res.json({ records });
  }
);

operationsAndPortalRouter.post(
  '/school/staff-attendance',
  authenticate,
  requireSchoolContext,
  requirePermission('staff:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertModuleEnabled(sid, 'hr_attendance_enabled'))) {
      res.status(403).json({ error: 'HR attendance tracking module is disabled for this school.' });
      return;
    }
    const { userId, attendanceDate, status, note } = req.body ?? {};
    if (!userId || !['PRESENT', 'ABSENT', 'LATE', 'ON_LEAVE'].includes(String(status))) {
      res.status(400).json({ error: 'Valid staff userId and attendance status are required.' });
      return;
    }
    const staff = await db
      .prepare(`SELECT id FROM users WHERE id = ? AND school_id = ? AND role NOT IN ('parent', 'student')`)
      .get(Number(userId), sid);
    if (!staff) {
      res.status(404).json({ error: 'Staff member not found in this school.' });
      return;
    }
    await db
      .prepare(
        `INSERT INTO staff_attendance (school_id, user_id, attendance_date, status, note, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(school_id, user_id, attendance_date) DO UPDATE SET
           status = excluded.status,
           note = excluded.note,
           recorded_by = excluded.recorded_by`
      )
      .run(
        sid,
        Number(userId),
        String(attendanceDate || new Date().toISOString().slice(0, 10)),
        status,
        String(note || '').trim(),
        req.user!.id
      );
    res.status(201).json({ ok: true });
  }
);

// ---------------------------------------------------------------------------
// 5. TIMETABLE, EVENTS, ANNOUNCEMENTS DELETE, LEAVE REQUESTS & DISCIPLINE
// ---------------------------------------------------------------------------

const ALLOWED_SLOT_TYPES = new Set(['LESSON', 'PRACTICAL', 'WORKSHOP', 'LAB', 'DOUBLE_PERIOD', 'REVISION', 'ASSEMBLY', 'BREAK', 'EXAM']);

function isValidTimeHHMM(val: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(val);
}

function durationMinutes(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return Math.max(0, eh * 60 + em - (sh * 60 + sm));
}

async function detectTimetableConflicts(params: {
  schoolId: number;
  excludeId?: number;
  academicYearId: number | null;
  term: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  classId: number;
  subjectId?: number;
  teacherUserId: number | null;
  roomLabel: string;
  slotType: string;
}): Promise<Array<{ type: 'TEACHER' | 'CLASS' | 'ROOM' | 'SUBJECT_SESSION'; message: string; conflictingSlotId: number }>> {
  const conflicts: Array<{ type: 'TEACHER' | 'CLASS' | 'ROOM' | 'SUBJECT_SESSION'; message: string; conflictingSlotId: number }> = [];
  const baseParams: unknown[] = [params.schoolId, params.dayOfWeek, params.term, params.endTime, params.startTime];
  let whereExtra = '';
  if (params.excludeId && params.excludeId > 0) {
    whereExtra += ' AND ts.id != ?';
    baseParams.push(params.excludeId);
  }
  if (params.academicYearId) {
    whereExtra += ' AND (ts.academic_year_id IS NULL OR ts.academic_year_id = ?)';
    baseParams.push(params.academicYearId);
  }

  const overlapping = (await db
    .prepare(
      `SELECT ts.id, ts.class_id, ts.subject_id, ts.teacher_user_id, ts.room_label, ts.start_time, ts.end_time,
              c.name AS class_name, s.name AS subject_name, u.full_name AS teacher_name
       FROM timetable_slots ts
       JOIN classes c ON c.id = ts.class_id
       JOIN subjects s ON s.id = ts.subject_id
       LEFT JOIN users u ON u.id = ts.teacher_user_id
       WHERE ts.school_id = ? AND ts.day_of_week = ? AND ts.term = ?
         AND ts.start_time < ? AND ts.end_time > ?${whereExtra}`
    )
    .all(...baseParams)) as Array<{
    id: number;
    class_id: number;
    subject_id: number;
    teacher_user_id: number | null;
    room_label: string;
    start_time: string;
    end_time: string;
    class_name: string;
    subject_name: string;
    teacher_name?: string;
  }>;

  const cleanRoom = params.roomLabel.trim().toLowerCase();
  for (const row of overlapping) {
    if (Number(row.class_id) === Number(params.classId)) {
      conflicts.push({
        type: 'CLASS',
        conflictingSlotId: row.id,
        message: `Class conflict: ${row.class_name} already has ${row.subject_name} (${row.start_time}–${row.end_time}).`,
      });
      if (params.subjectId && Number(row.subject_id) === Number(params.subjectId)) {
        conflicts.push({
          type: 'SUBJECT_SESSION',
          conflictingSlotId: row.id,
          message: `Subject-session conflict: ${row.subject_name} is already scheduled for ${row.class_name} during ${row.start_time}–${row.end_time}.`,
        });
      }
    }
    if (
      params.slotType !== 'BREAK' &&
      params.teacherUserId &&
      row.teacher_user_id &&
      Number(row.teacher_user_id) === Number(params.teacherUserId)
    ) {
      conflicts.push({
        type: 'TEACHER',
        conflictingSlotId: row.id,
        message: `Teacher conflict: ${row.teacher_name || 'Teacher'} is already teaching ${row.class_name} (${row.subject_name}, ${row.start_time}–${row.end_time}).`,
      });
    }
    if (
      params.slotType !== 'BREAK' &&
      cleanRoom &&
      String(row.room_label || '').trim().toLowerCase() === cleanRoom
    ) {
      conflicts.push({
        type: 'ROOM',
        conflictingSlotId: row.id,
        message: `Room conflict: "${row.room_label}" is already booked for ${row.class_name} (${row.start_time}–${row.end_time}).`,
      });
    }
  }
  return conflicts;
}

operationsAndPortalRouter.get('/school/timetable', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  if (!(await assertModuleEnabled(sid, 'timetable_enabled'))) {
    res.json({ slots: [], teacherWorkload: [], rooms: [] });
    return;
  }

  const canManage = hasPermission(req.user!, 'academics:manage');
  let where = `ts.school_id = ?`;
  const params: unknown[] = [sid];

  if (req.user!.role === 'parent') {
    const p = await getParentForUser(sid, req.user!.id);
    if (!p) {
      res.json({ slots: [], teacherWorkload: [], rooms: [] });
      return;
    }
    where += ` AND ts.is_published = 1 AND ts.class_id IN (SELECT class_id FROM students WHERE school_id = ? AND parent_id = ? AND class_id IS NOT NULL)`;
    params.push(sid, p.id);
  } else if (req.user!.role === 'student') {
    where += ` AND ts.is_published = 1 AND ts.class_id IN (SELECT class_id FROM students WHERE school_id = ? AND user_id = ? AND class_id IS NOT NULL)`;
    params.push(sid, req.user!.id);
  } else if (!canManage) {
    where += ` AND ts.is_published = 1`;
    if (req.user!.role === 'teacher' && req.query.scope !== 'school') {
      where += ` AND ts.teacher_user_id = ?`;
      params.push(req.user!.id);
    }
  }

  if (req.query.classId && Number(req.query.classId) > 0) {
    where += ` AND ts.class_id = ?`;
    params.push(Number(req.query.classId));
  }
  if (req.query.subjectId && Number(req.query.subjectId) > 0) {
    where += ` AND ts.subject_id = ?`;
    params.push(Number(req.query.subjectId));
  }
  if (req.query.teacherId && Number(req.query.teacherId) > 0) {
    where += ` AND ts.teacher_user_id = ?`;
    params.push(Number(req.query.teacherId));
  }
  if (req.query.dayOfWeek && Number(req.query.dayOfWeek) >= 1 && Number(req.query.dayOfWeek) <= 7) {
    where += ` AND ts.day_of_week = ?`;
    params.push(Number(req.query.dayOfWeek));
  }
  if (req.query.roomLabel && String(req.query.roomLabel).trim()) {
    where += ` AND LOWER(COALESCE(ts.room_label, '')) = LOWER(?)`;
    params.push(String(req.query.roomLabel).trim());
  }
  if (req.query.term && String(req.query.term).trim() && String(req.query.term).toUpperCase() !== 'ALL') {
    where += ` AND ts.term = ?`;
    params.push(String(req.query.term).trim());
  }
  if (req.query.academicYearId && Number(req.query.academicYearId) > 0) {
    where += ` AND ts.academic_year_id = ?`;
    params.push(Number(req.query.academicYearId));
  }

  const slots = (await db
    .prepare(
      `SELECT ts.*, c.name AS class_name, c.stream_label, s.name AS subject_name, s.code AS subject_code,
              u.full_name AS teacher_name, tt.name_en AS trade_name, es.name_en AS stream_name
       FROM timetable_slots ts
       JOIN classes c ON c.id = ts.class_id
       JOIN subjects s ON s.id = ts.subject_id
       LEFT JOIN users u ON u.id = ts.teacher_user_id
       LEFT JOIN technical_trades tt ON tt.id = COALESCE(ts.trade_id, c.trade_id)
       LEFT JOIN education_streams es ON es.id = COALESCE(ts.stream_id, c.stream_id)
       WHERE ${where}
       ORDER BY ts.day_of_week ASC, ts.start_time ASC`
    )
    .all(...params)) as Array<Record<string, unknown>>;

  // Calculate consolidated multi-subject weekly teacher workload from real slots
  const workloadMap = new Map<
    number,
    {
      teacherUserId: number;
      teacherName: string;
      totalPeriods: number;
      totalMinutes: number;
      totalHours: number;
      subjects: Map<number, { subjectId: number; subjectName: string; periods: number; minutes: number }>;
      classes: Map<number, { classId: number; className: string; periods: number }>;
    }
  >();
  const roomSet = new Set<string>();
  for (const sl of slots) {
    const rm = String(sl.room_label || '').trim();
    if (rm) roomSet.add(rm);
    const tid = sl.teacher_user_id ? Number(sl.teacher_user_id) : 0;
    if (!tid || String(sl.slot_type || '').toUpperCase() === 'BREAK') continue;
    const mins = durationMinutes(String(sl.start_time || '00:00'), String(sl.end_time || '00:00'));
    const periods = Math.max(1, Number(sl.period_count || (String(sl.slot_type) === 'DOUBLE_PERIOD' ? 2 : 1)));
    let rec = workloadMap.get(tid);
    if (!rec) {
      rec = {
        teacherUserId: tid,
        teacherName: String(sl.teacher_name || `Teacher #${tid}`),
        totalPeriods: 0,
        totalMinutes: 0,
        totalHours: 0,
        subjects: new Map(),
        classes: new Map(),
      };
      workloadMap.set(tid, rec);
    }
    rec.totalPeriods += periods;
    rec.totalMinutes += mins;
    rec.totalHours = Number((rec.totalMinutes / 60).toFixed(2));
    const subId = Number(sl.subject_id);
    const sEntry = rec.subjects.get(subId) || { subjectId: subId, subjectName: String(sl.subject_name || ''), periods: 0, minutes: 0 };
    sEntry.periods += periods;
    sEntry.minutes += mins;
    rec.subjects.set(subId, sEntry);
    const clsId = Number(sl.class_id);
    const cEntry = rec.classes.get(clsId) || { classId: clsId, className: String(sl.class_name || ''), periods: 0 };
    cEntry.periods += periods;
    rec.classes.set(clsId, cEntry);
  }

  const teacherWorkload = Array.from(workloadMap.values())
    .map((w) => ({
      teacherUserId: w.teacherUserId,
      teacherName: w.teacherName,
      totalPeriods: w.totalPeriods,
      totalMinutes: w.totalMinutes,
      totalHours: w.totalHours,
      subjectCount: w.subjects.size,
      classCount: w.classes.size,
      subjects: Array.from(w.subjects.values()).map((s) => ({ ...s, hours: Number((s.minutes / 60).toFixed(2)) })),
      classes: Array.from(w.classes.values()),
    }))
    .sort((a, b) => b.totalMinutes - a.totalMinutes || a.teacherName.localeCompare(b.teacherName));

  res.json({ slots, teacherWorkload, rooms: Array.from(roomSet).sort() });
});

// Multi-subject teacher linkage summary (marks, attendance, progression sheets, timetable slots)
operationsAndPortalRouter.get('/school/timetable/teacher-assignments-summary', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const canManage = hasPermission(req.user!, 'academics:manage');
  const teacherIdParam = req.query.teacherId ? Number(req.query.teacherId) : null;
  const targetTeacherId = canManage ? teacherIdParam : req.user!.id;
  const params: unknown[] = [sid];
  let extra = '';
  if (targetTeacherId && targetTeacherId > 0) {
    extra += ` AND ta.teacher_user_id = ?`;
    params.push(targetTeacherId);
  }
  const rows = await db
    .prepare(
      `SELECT ta.id, ta.teacher_user_id, u.full_name AS teacher_name,
              ta.class_id, c.name AS class_name,
              ta.subject_id, s.name AS subject_name,
              ta.academic_year_id, ay.name AS academic_year_name,
              (SELECT COUNT(*) FROM timetable_slots ts WHERE ts.school_id = ta.school_id AND ts.teacher_user_id = ta.teacher_user_id AND ts.class_id = ta.class_id AND ts.subject_id = ta.subject_id) AS timetable_slot_count,
              (SELECT COUNT(*) FROM academic_results ar WHERE ar.school_id = ta.school_id AND ar.class_id = ta.class_id AND ar.subject_id = ta.subject_id) AS marks_count,
              (SELECT COUNT(*) FROM attendance att WHERE att.school_id = ta.school_id AND att.class_id = ta.class_id) AS attendance_count,
              (SELECT COUNT(*) FROM teacher_progression_assignments tpa WHERE tpa.school_id = ta.school_id AND tpa.teacher_user_id = ta.teacher_user_id AND tpa.class_id = ta.class_id AND tpa.subject_id = ta.subject_id) AS progression_sheet_count
       FROM teacher_assignments ta
       JOIN users u ON u.id = ta.teacher_user_id
       JOIN classes c ON c.id = ta.class_id
       JOIN subjects s ON s.id = ta.subject_id
       LEFT JOIN academic_years ay ON ay.id = ta.academic_year_id
       WHERE ta.school_id = ? AND COALESCE(ta.is_active, 1) = 1${extra}
       ORDER BY u.full_name ASC, c.name ASC, s.name ASC`
    )
    .all(...params);
  res.json({ assignments: rows });
});

operationsAndPortalRouter.post(
  '/school/timetable',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertModuleEnabled(sid, 'timetable_enabled'))) {
      res.status(403).json({ error: 'Timetable module is disabled for this school.' });
      return;
    }
    const {
      academicYearId,
      classId,
      subjectId,
      teacherUserId,
      dayOfWeek,
      startTime,
      endTime,
      roomLabel,
      term,
      slotType,
      notes,
      isPublished,
    } = req.body ?? {};
    const dow = Number(dayOfWeek);
    const cleanStart = String(startTime || '').trim();
    const cleanEnd = String(endTime || '').trim();
    const cleanTerm = String(term || 'Term 1').trim() || 'Term 1';
    const cleanTypeRaw = String(slotType || 'LESSON').trim().toUpperCase();
    const cleanType = ALLOWED_SLOT_TYPES.has(cleanTypeRaw) ? cleanTypeRaw : 'LESSON';
    const cleanRoom = String(roomLabel || '').trim();
    const cleanNotes = String(notes || '').trim().slice(0, 400);
    const acadYrId = academicYearId ? Number(academicYearId) : null;
    const tUserId = teacherUserId ? Number(teacherUserId) : null;

    if (!classId || !subjectId || !Number.isInteger(dow) || dow < 1 || dow > 7 || !cleanStart || !cleanEnd) {
      res.status(400).json({ error: 'classId, subjectId, dayOfWeek (1-7), startTime, and endTime are required.' });
      return;
    }
    if (!isValidTimeHHMM(cleanStart) || !isValidTimeHHMM(cleanEnd) || cleanStart >= cleanEnd) {
      res.status(400).json({ error: 'Start time and end time must use HH:MM format with start time before end time.' });
      return;
    }

    // Tenant ownership checks
    const cls = await db.prepare(`SELECT id FROM classes WHERE id = ? AND school_id = ?`).get(Number(classId), sid);
    const sub = await db.prepare(`SELECT id FROM subjects WHERE id = ? AND school_id = ?`).get(Number(subjectId), sid);
    if (!cls || !sub) {
      res.status(400).json({ error: 'Selected class or subject does not belong to this school.' });
      return;
    }
    if (tUserId) {
      const tUser = await db.prepare(`SELECT id FROM users WHERE id = ? AND school_id = ?`).get(tUserId, sid);
      if (!tUser) {
        res.status(400).json({ error: 'Selected teacher does not belong to this school.' });
        return;
      }
    }

    const conflicts = await detectTimetableConflicts({
      schoolId: sid,
      academicYearId: acadYrId,
      term: cleanTerm,
      dayOfWeek: dow,
      startTime: cleanStart,
      endTime: cleanEnd,
      classId: Number(classId),
      subjectId: Number(subjectId),
      teacherUserId: tUserId,
      roomLabel: cleanRoom,
      slotType: cleanType,
    });
    if (conflicts.length > 0) {
      res.status(409).json({
        error: conflicts[0].message,
        conflicts,
      });
      return;
    }

    const periodCount = Math.max(1, Number(req.body?.periodCount || (cleanType === 'DOUBLE_PERIOD' ? 2 : 1)));
    const streamId = req.body?.streamId ? Number(req.body.streamId) : null;
    const tradeId = req.body?.tradeId ? Number(req.body.tradeId) : null;
    const subjectSessionCode = String(req.body?.subjectSessionCode || '').trim().slice(0, 60);

    const pub = isPublished ? 1 : 0;
    const r = await db
      .prepare(
        `INSERT INTO timetable_slots (
          school_id, academic_year_id, class_id, subject_id, teacher_user_id,
          day_of_week, start_time, end_time, room_label, term, slot_type,
          stream_id, trade_id, period_count, subject_session_code, notes,
          is_published, published_at, published_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      )
      .run(
        sid,
        acadYrId,
        Number(classId),
        Number(subjectId),
        tUserId,
        dow,
        cleanStart,
        cleanEnd,
        cleanRoom,
        cleanTerm,
        cleanType,
        streamId,
        tradeId,
        periodCount,
        subjectSessionCode,
        cleanNotes,
        pub,
        pub ? new Date().toISOString() : '',
        pub ? req.user!.id : null
      );
    const id = Number(r.lastInsertRowid);

    // Ensure teacher_assignments link exists for multi-subject marks/attendance/progression linkage
    if (tUserId && acadYrId && cleanType !== 'BREAK') {
      await db
        .prepare(
          `INSERT INTO teacher_assignments (school_id, teacher_user_id, class_id, subject_id, academic_year_id, trade_id, stream_id, is_active, term)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'ALL')
           ON CONFLICT DO NOTHING`
        )
        .run(sid, tUserId, Number(classId), Number(subjectId), acadYrId, tradeId, streamId)
        .catch(() => {});
    }

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'timetable_slot',
      entityId: id,
      action: 'TIMETABLE_SLOT_CREATED',
      details: { classId, subjectId, teacherUserId: tUserId, dayOfWeek: dow, startTime: cleanStart, endTime: cleanEnd, term: cleanTerm, slotType: cleanType, periodCount },
      ipAddress: req.ip,
    });
    res.status(201).json({ id });
  }
);

operationsAndPortalRouter.put(
  '/school/timetable/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const slotId = Number(req.params.id);
    const existing = (await db
      .prepare(`SELECT * FROM timetable_slots WHERE id = ? AND school_id = ?`)
      .get(slotId, sid)) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Timetable slot not found.' });
      return;
    }

    const body = req.body ?? {};
    const classId = body.classId !== undefined ? Number(body.classId) : Number(existing.class_id);
    const subjectId = body.subjectId !== undefined ? Number(body.subjectId) : Number(existing.subject_id);
    const teacherUserId = body.teacherUserId !== undefined ? (body.teacherUserId ? Number(body.teacherUserId) : null) : (existing.teacher_user_id ? Number(existing.teacher_user_id) : null);
    const academicYearId = body.academicYearId !== undefined ? (body.academicYearId ? Number(body.academicYearId) : null) : (existing.academic_year_id ? Number(existing.academic_year_id) : null);
    const dow = body.dayOfWeek !== undefined ? Number(body.dayOfWeek) : Number(existing.day_of_week);
    const cleanStart = body.startTime !== undefined ? String(body.startTime).trim() : String(existing.start_time);
    const cleanEnd = body.endTime !== undefined ? String(body.endTime).trim() : String(existing.end_time);
    const cleanRoom = body.roomLabel !== undefined ? String(body.roomLabel).trim() : String(existing.room_label || '');
    const cleanTerm = body.term !== undefined ? String(body.term).trim() || 'Term 1' : String(existing.term || 'Term 1');
    const cleanTypeRaw = body.slotType !== undefined ? String(body.slotType).trim().toUpperCase() : String(existing.slot_type || 'LESSON');
    const cleanType = ALLOWED_SLOT_TYPES.has(cleanTypeRaw) ? cleanTypeRaw : 'LESSON';
    const cleanNotes = body.notes !== undefined ? String(body.notes).trim().slice(0, 400) : String(existing.notes || '');

    if (!Number.isInteger(dow) || dow < 1 || dow > 7 || !isValidTimeHHMM(cleanStart) || !isValidTimeHHMM(cleanEnd) || cleanStart >= cleanEnd) {
      res.status(400).json({ error: 'Invalid day of week or time range (use HH:MM with start < end).' });
      return;
    }

    const conflicts = await detectTimetableConflicts({
      schoolId: sid,
      excludeId: slotId,
      academicYearId,
      term: cleanTerm,
      dayOfWeek: dow,
      startTime: cleanStart,
      endTime: cleanEnd,
      classId,
      subjectId,
      teacherUserId,
      roomLabel: cleanRoom,
      slotType: cleanType,
    });
    if (conflicts.length > 0) {
      res.status(409).json({
        error: conflicts[0].message,
        conflicts,
      });
      return;
    }

    const periodCount = body.periodCount !== undefined
      ? Math.max(1, Number(body.periodCount))
      : Math.max(1, Number(existing.period_count || (cleanType === 'DOUBLE_PERIOD' ? 2 : 1)));

    await db
      .prepare(
        `UPDATE timetable_slots
         SET academic_year_id = ?, class_id = ?, subject_id = ?, teacher_user_id = ?,
             day_of_week = ?, start_time = ?, end_time = ?, room_label = ?, term = ?,
             slot_type = ?, period_count = ?, notes = ?, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(
        academicYearId,
        classId,
        subjectId,
        teacherUserId,
        dow,
        cleanStart,
        cleanEnd,
        cleanRoom,
        cleanTerm,
        cleanType,
        periodCount,
        cleanNotes,
        slotId,
        sid
      );

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'timetable_slot',
      entityId: slotId,
      action: 'TIMETABLE_SLOT_UPDATED',
      details: { classId, subjectId, teacherUserId, dayOfWeek: dow, startTime: cleanStart, endTime: cleanEnd, term: cleanTerm },
      ipAddress: req.ip,
    });
    res.json({ ok: true, id: slotId });
  }
);

operationsAndPortalRouter.post(
  '/school/timetable/publish',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { term, classId, notifyTeachers } = req.body ?? {};
    const params: unknown[] = [new Date().toISOString(), req.user!.id, sid];
    let where = `school_id = ?`;
    if (term && String(term).trim() && String(term).toUpperCase() !== 'ALL') {
      where += ` AND term = ?`;
      params.push(String(term).trim());
    }
    if (classId && Number(classId) > 0) {
      where += ` AND class_id = ?`;
      params.push(Number(classId));
    }

    const result = await db
      .prepare(
        `UPDATE timetable_slots
         SET is_published = 1, published_at = ?, published_by = ?, updated_at = datetime('now')
         WHERE ${where}`
      )
      .run(...params);

    const publishedCount = Number(result.changes || 0);
    if (publishedCount > 0) {
      const labelTerm = term && String(term).toUpperCase() !== 'ALL' ? String(term).trim() : 'All Terms';
      await db
        .prepare(
          `INSERT INTO announcements (school_id, title, body, is_public, created_by)
           VALUES (?, ?, ?, 0, ?)`
        )
        .run(
          sid,
          `Timetable Published (${labelTerm})`,
          `The updated teaching timetable (${publishedCount} scheduled period${publishedCount === 1 ? '' : 's'}) has been published and is now visible across Teacher, Student, and Parent portals.`,
          req.user!.id
        );

      if (notifyTeachers) {
        const teachers = (await db
          .prepare(
            `SELECT DISTINCT u.email, u.full_name
             FROM timetable_slots ts
             JOIN users u ON u.id = ts.teacher_user_id
             WHERE ts.school_id = ? AND ts.is_published = 1 AND u.email != ''`
          )
          .all(sid)) as Array<{ email: string; full_name: string }>;
        for (const t of teachers.slice(0, 60)) {
          await sendEmailNotification({
            schoolId: sid,
            to: t.email,
            subject: `Teaching Timetable Published — ${labelTerm}`,
            category: 'TIMETABLE_PUBLISHED',
            html: `<p>Dear ${escapeHtml(t.full_name)},</p><p>The school timetable for <strong>${escapeHtml(labelTerm)}</strong> has been published. Please sign in to your Teacher Portal to view your latest periods and room assignments.</p>`,
          }).catch(() => {});
        }
      }

      await logAudit({
        schoolId: sid,
        actorUserId: req.user!.id,
        entityType: 'timetable',
        entityId: sid,
        action: 'TIMETABLE_PUBLISHED',
        details: { term: labelTerm, classId: classId || null, publishedCount },
        ipAddress: req.ip,
      });
    }

    res.json({ ok: true, publishedCount });
  }
);

operationsAndPortalRouter.post(
  '/school/timetable/unpublish',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { term, classId } = req.body ?? {};
    const params: unknown[] = [sid];
    let where = `school_id = ?`;
    if (term && String(term).trim() && String(term).toUpperCase() !== 'ALL') {
      where += ` AND term = ?`;
      params.push(String(term).trim());
    }
    if (classId && Number(classId) > 0) {
      where += ` AND class_id = ?`;
      params.push(Number(classId));
    }
    const result = await db
      .prepare(`UPDATE timetable_slots SET is_published = 0, updated_at = datetime('now') WHERE ${where}`)
      .run(...params);
    res.json({ ok: true, unpublishedCount: Number(result.changes || 0) });
  }
);

operationsAndPortalRouter.get('/school/timetable/pdf', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const canManage = hasPermission(req.user!, 'academics:manage');
  const viewMode: 'weekly' | 'daily' = String(req.query.view || 'weekly') === 'daily' ? 'daily' : 'weekly';
  const dayFilter = req.query.day ? Number(req.query.day) : undefined;
  const term = req.query.term && String(req.query.term).trim() ? String(req.query.term).trim() : 'Term 1';
  const lang: 'en' | 'fr' = req.query.lang === 'fr' || req.user!.language === 'fr' ? 'fr' : 'en';

  const school = (await db
    .prepare(`SELECT name, address, city, phone, email FROM schools WHERE id = ?`)
    .get(sid)) as { name: string; address?: string; city?: string; phone?: string; email?: string } | undefined;

  let where = `ts.school_id = ?`;
  const params: unknown[] = [sid];
  if (term.toUpperCase() !== 'ALL') {
    where += ` AND ts.term = ?`;
    params.push(term);
  }
  if (!canManage) {
    where += ` AND ts.is_published = 1`;
  }
  if (req.user!.role === 'student') {
    where += ` AND ts.class_id IN (SELECT class_id FROM students WHERE school_id = ? AND user_id = ? AND class_id IS NOT NULL)`;
    params.push(sid, req.user!.id);
  } else if (req.user!.role === 'parent') {
    const p = await getParentForUser(sid, req.user!.id);
    if (!p) {
      res.status(403).json({ error: 'No student link found.' });
      return;
    }
    where += ` AND ts.class_id IN (SELECT class_id FROM students WHERE school_id = ? AND parent_id = ? AND class_id IS NOT NULL)`;
    params.push(sid, p.id);
  } else if (req.user!.role === 'teacher' && !canManage) {
    where += ` AND ts.teacher_user_id = ?`;
    params.push(req.user!.id);
  }
  if (req.query.classId && Number(req.query.classId) > 0) {
    where += ` AND ts.class_id = ?`;
    params.push(Number(req.query.classId));
  }
  if (req.query.teacherId && Number(req.query.teacherId) > 0 && canManage) {
    where += ` AND ts.teacher_user_id = ?`;
    params.push(Number(req.query.teacherId));
  }

  const slots = (await db
    .prepare(
      `SELECT ts.id, ts.day_of_week, ts.start_time, ts.end_time, ts.room_label, ts.term, ts.slot_type, ts.is_published,
              c.name AS class_name, s.name AS subject_name, u.full_name AS teacher_name
       FROM timetable_slots ts
       JOIN classes c ON c.id = ts.class_id
       JOIN subjects s ON s.id = ts.subject_id
       LEFT JOIN users u ON u.id = ts.teacher_user_id
       WHERE ${where}
       ORDER BY ts.day_of_week ASC, ts.start_time ASC`
    )
    .all(...params)) as TimetablePdfSlot[];

  const pdfBuffer = await generateTimetablePdf({
    schoolName: school?.name || 'KRR GLOBAL School',
    schoolAddress: [school?.address, school?.city].filter(Boolean).join(', '),
    schoolContact: [school?.phone, school?.email].filter(Boolean).join(' | '),
    title: lang === 'fr' ? 'EMPLOI DU TEMPS OFFICIEL' : 'OFFICIAL TIMETABLE',
    subtitle: viewMode === 'daily' ? (lang === 'fr' ? 'Vue journalière' : 'Daily View') : (lang === 'fr' ? 'Vue hebdomadaire' : 'Weekly View'),
    term,
    viewMode,
    dayFilter,
    lang,
    slots,
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="timetable_${term.replace(/[^a-zA-Z0-9_-]/g, '_')}_${viewMode}.pdf"`);
  res.setHeader('Content-Length', String(pdfBuffer.length));
  res.send(pdfBuffer);
});

operationsAndPortalRouter.delete(
  '/school/timetable/:id',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    await db.prepare(`DELETE FROM timetable_slots WHERE id = ? AND school_id = ?`).run(Number(req.params.id), req.effectiveSchoolId);
    res.json({ ok: true });
  }
);

operationsAndPortalRouter.get('/school/events', authenticate, requireSchoolContext, async (req, res) => {
  const events = await db
    .prepare(`SELECT * FROM school_events WHERE school_id = ? ORDER BY start_date ASC`)
    .all(req.effectiveSchoolId);
  res.json({ events });
});

operationsAndPortalRouter.post(
  '/school/events',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'admissions:manage', 'settings:manage', 'security:manage']),
  async (req, res) => {
    const { titleEn, titleFr, eventType, startDate, endDate, location, description, isPublic } = req.body ?? {};
    if (!titleEn || !startDate) {
      res.status(400).json({ error: 'Event titleEn and startDate are required.' });
      return;
    }
    const r = await db
      .prepare(
        `INSERT INTO school_events (school_id, title_en, title_fr, event_type, start_date, end_date, location, description, is_public, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.effectiveSchoolId,
        String(titleEn).trim(),
        String(titleFr || titleEn).trim(),
        String(eventType || 'ACADEMIC').toUpperCase(),
        String(startDate).trim(),
        String(endDate || '').trim(),
        String(location || '').trim(),
        String(description || '').trim(),
        isPublic === false ? 0 : 1,
        req.user!.id
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  }
);

operationsAndPortalRouter.delete(
  '/school/events/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'admissions:manage', 'settings:manage']),
  async (req, res) => {
    await db.prepare(`DELETE FROM school_events WHERE id = ? AND school_id = ?`).run(Number(req.params.id), req.effectiveSchoolId);
    res.json({ ok: true });
  }
);

operationsAndPortalRouter.get('/school/announcements', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const isManager =
    hasPermission(req.user!, 'secretary:manage') ||
    hasPermission(req.user!, 'admissions:manage') ||
    hasPermission(req.user!, 'settings:manage');
  const announcements = await db
    .prepare(
      `SELECT id, title, body, is_public, audience_type, target_ids_json, status, published_at, created_at, updated_at
       FROM announcements
       WHERE school_id = ? ${isManager ? '' : `AND COALESCE(status, 'PUBLISHED') = 'PUBLISHED'`}
       ORDER BY created_at DESC, id DESC
       LIMIT 100`
    )
    .all(sid);
  res.json({ announcements });
});

operationsAndPortalRouter.put(
  '/school/announcements/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'admissions:manage', 'settings:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const existing = (await db
      .prepare(`SELECT * FROM announcements WHERE id = ? AND school_id = ?`)
      .get(id, sid)) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }
    const body = req.body ?? {};
    const title = body.title !== undefined ? String(body.title).trim() : String(existing.title);
    const content = body.body !== undefined ? String(body.body).trim() : String(existing.body);
    if (!title || !content) {
      res.status(400).json({ error: 'Title and body are required.' });
      return;
    }
    const allowedAudiences = new Set(['ALL', 'PARENTS', 'STUDENTS', 'TEACHERS', 'DEPARTMENT', 'CLASS', 'CUSTOM_GROUP']);
    const audienceRaw = String(body.audienceType || existing.audience_type || 'ALL').toUpperCase();
    const audienceType = allowedAudiences.has(audienceRaw) ? audienceRaw : 'ALL';
    const targetIdsJson = body.targetIds !== undefined
      ? JSON.stringify(Array.isArray(body.targetIds) ? body.targetIds : [])
      : String(existing.target_ids_json || '[]');
    const isPublic = body.isPublic !== undefined ? (body.isPublic ? 1 : 0) : Number(existing.is_public ?? 1);
    const status = body.status !== undefined
      ? (String(body.status).toUpperCase() === 'DRAFT' ? 'DRAFT' : 'PUBLISHED')
      : String(existing.status || 'PUBLISHED');

    await db
      .prepare(
        `UPDATE announcements
         SET title = ?, body = ?, is_public = ?, audience_type = ?, target_ids_json = ?,
             status = ?, published_at = CASE WHEN ? = 'PUBLISHED' AND COALESCE(published_at, '') = '' THEN datetime('now') ELSE published_at END,
             updated_by = ?, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(title, content, isPublic, audienceType, targetIdsJson, status, status, req.user!.id, id, sid);

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'announcement',
      entityId: id,
      action: 'ANNOUNCEMENT_UPDATED',
      details: { title, audienceType, status },
      ipAddress: req.ip,
    });
    res.json({ ok: true, id, status, audienceType });
  }
);

operationsAndPortalRouter.patch(
  '/school/announcements/:id/publish',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'admissions:manage', 'settings:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const publish = req.body?.publish !== false;
    const status = publish ? 'PUBLISHED' : 'DRAFT';
    await db
      .prepare(
        `UPDATE announcements
         SET status = ?, published_at = CASE WHEN ? = 'PUBLISHED' THEN datetime('now') ELSE published_at END,
             updated_by = ?, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(status, status, req.user!.id, id, sid);
    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'announcement',
      entityId: id,
      action: publish ? 'ANNOUNCEMENT_PUBLISHED' : 'ANNOUNCEMENT_UNPUBLISHED',
      details: { status },
      ipAddress: req.ip,
    });
    res.json({ ok: true, status });
  }
);

operationsAndPortalRouter.delete(
  '/school/announcements/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'admissions:manage', 'settings:manage']),
  async (req, res) => {
    const id = Number(req.params.id);
    await db.prepare(`DELETE FROM announcements WHERE id = ? AND school_id = ?`).run(id, req.effectiveSchoolId);
    await logAudit({
      schoolId: req.effectiveSchoolId!,
      actorUserId: req.user!.id,
      entityType: 'announcement',
      entityId: id,
      action: 'ANNOUNCEMENT_DELETED',
      details: {},
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  }
);

operationsAndPortalRouter.get('/school/leave-requests', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  let where = `lr.school_id = ?`;
  const params: unknown[] = [sid];

  if (req.user!.role === 'parent') {
    const p = await getParentForUser(sid, req.user!.id);
    where += ` AND (lr.requester_user_id = ? ${p ? 'OR st.parent_id = ?' : ''})`;
    params.push(req.user!.id);
    if (p) params.push(p.id);
  } else if (req.user!.role === 'student') {
    where += ` AND st.user_id = ?`;
    params.push(req.user!.id);
  } else if (
    !hasPermission(req.user!, 'staff:manage') &&
    !hasPermission(req.user!, 'approvals:manage') &&
    !hasPermission(req.user!, 'discipline:manage')
  ) {
    where += ` AND lr.requester_user_id = ?`;
    params.push(req.user!.id);
  }

  const requests = await db
    .prepare(
      `SELECT lr.*, u.full_name AS requester_name, st.full_name AS student_name
       FROM leave_requests lr
       JOIN users u ON u.id = lr.requester_user_id
       LEFT JOIN students st ON st.id = lr.student_id
       WHERE ${where}
       ORDER BY lr.created_at DESC`
    )
    .all(...params);
  res.json({ requests });
});

operationsAndPortalRouter.post('/school/leave-requests', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const { studentId, leaveType, startDate, endDate, reason } = req.body ?? {};
  if (!startDate || !endDate || !reason) {
    res.status(400).json({ error: 'startDate, endDate, and reason are required.' });
    return;
  }

  let linkedStudentId: number | null = studentId ? Number(studentId) : null;
  if (req.user!.role === 'parent') {
    if (!linkedStudentId) {
      res.status(400).json({ error: 'Please select a child for the absence request.' });
      return;
    }
    const p = await getParentForUser(sid, req.user!.id);
    const owned = await db
      .prepare(`SELECT id FROM students WHERE id = ? AND school_id = ? AND parent_id = ?`)
      .get(linkedStudentId, sid, p?.id ?? -1);
    if (!owned) {
      res.status(403).json({ error: 'You can only submit leave requests for your own children.' });
      return;
    }
  } else if (req.user!.role === 'student') {
    const selfStu = await db
      .prepare(`SELECT id FROM students WHERE school_id = ? AND user_id = ?`)
      .get<{ id: number }>(sid, req.user!.id);
    linkedStudentId = selfStu?.id ?? null;
  }

  const r = await db
    .prepare(
      `INSERT INTO leave_requests (school_id, requester_user_id, student_id, leave_type, start_date, end_date, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(sid, req.user!.id, linkedStudentId, String(leaveType || 'MEDICAL').toUpperCase(), startDate, endDate, String(reason).trim());

  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

operationsAndPortalRouter.patch(
  '/school/leave-requests/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'approvals:manage', 'discipline:manage']),
  async (req, res) => {
    const { status, reviewNote } = req.body ?? {};
    if (!['APPROVED', 'REJECTED'].includes(String(status))) {
      res.status(400).json({ error: 'Status must be APPROVED or REJECTED.' });
      return;
    }
    const r = await db
      .prepare(
        `UPDATE leave_requests SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(status, String(reviewNote || '').trim(), req.user!.id, Number(req.params.id), req.effectiveSchoolId);
    if (r.changes === 0) {
      res.status(404).json({ error: 'Leave request not found.' });
      return;
    }
    res.json({ ok: true });
  }
);

operationsAndPortalRouter.get('/school/disciplinary', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  let where = `dr.school_id = ?`;
  const params: unknown[] = [sid];

  if (req.user!.role === 'parent') {
    const p = await getParentForUser(sid, req.user!.id);
    if (!p) {
      res.json({ records: [] });
      return;
    }
    where += ` AND st.parent_id = ?`;
    params.push(p.id);
  } else if (req.user!.role === 'student') {
    where += ` AND st.user_id = ?`;
    params.push(req.user!.id);
  } else if (!hasPermission(req.user!, 'discipline:view') && req.user!.role !== 'teacher') {
    res.status(403).json({ error: 'Access denied to disciplinary records.' });
    return;
  }

  const records = await db
    .prepare(
      `SELECT dr.*, st.full_name AS student_name, st.student_reg_no, u.full_name AS recorded_by_name
       FROM disciplinary_records dr
       JOIN students st ON st.id = dr.student_id
       LEFT JOIN users u ON u.id = dr.recorded_by
       WHERE ${where}
       ORDER BY dr.incident_date DESC, dr.id DESC`
    )
    .all(...params);
  res.json({ records });
});

operationsAndPortalRouter.post(
  '/school/disciplinary',
  authenticate,
  requireSchoolContext,
  requirePermission('discipline:manage', 'teacher'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const { studentId, incidentDate, category, severity, description, actionTaken, parentNotified } = req.body ?? {};
    if (!studentId || !incidentDate || !description) {
      res.status(400).json({ error: 'studentId, incidentDate, and description are required.' });
      return;
    }
    const stu = await db.prepare(`SELECT id FROM students WHERE id = ? AND school_id = ?`).get(Number(studentId), sid);
    if (!stu) {
      res.status(404).json({ error: 'Student not found in this school.' });
      return;
    }
    const sev = ['LOW', 'MODERATE', 'HIGH'].includes(String(severity || 'LOW').toUpperCase())
      ? String(severity || 'LOW').toUpperCase()
      : 'LOW';
    const r = await db
      .prepare(
        `INSERT INTO disciplinary_records (
          school_id, student_id, incident_date, category, severity, description, action_taken, parent_notified, recorded_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        Number(studentId),
        incidentDate,
        String(category || 'CONDUCT').trim(),
        sev,
        String(description).trim(),
        String(actionTaken || '').trim(),
        parentNotified ? 1 : 0,
        req.user!.id
      );
    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'DISCIPLINE',
      action: 'DISCIPLINARY_RECORD_CREATED',
      entityType: 'disciplinary_record',
      entityId: Number(r.lastInsertRowid),
      after: { studentId, severity: sev, category },
      ipAddress: req.ip,
    });
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  }
);

// ---------------------------------------------------------------------------
// 6. CLASS MERIT RANKINGS & CUMULATIVE ACADEMIC TRANSCRIPT
// ---------------------------------------------------------------------------

operationsAndPortalRouter.get(
  '/school/classes/:id/rankings',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['academics:view', 'marks:review', 'marks:enter']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const classId = Number(req.params.id);
    const term = String(req.query.term || 'Term 1').trim();

    if (req.user!.role === 'teacher') {
      const assigned = await db
        .prepare(
          `SELECT id FROM teacher_assignments
           WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? AND COALESCE(is_active,1) = 1`
        )
        .get(sid, req.user!.id, classId);
      if (!assigned) {
        res.status(403).json({ error: 'Teachers may only view rankings for assigned classes.' });
        return;
      }
    }

    const tiePolicy: TiePolicy = String(req.query.tiePolicy || '').toUpperCase() === 'DENSE' ? 'DENSE' : 'STANDARD_COMPETITION';
    const missingPolicy: MissingMarkPolicy =
      String(req.query.missingPolicy || '').toUpperCase() === 'INCLUDE_RECORDED_ONLY'
        ? 'INCLUDE_RECORDED_ONLY'
        : 'EXCLUDE_INCOMPLETE';
    const computed = await computeSchoolRankings({
      schoolId: sid,
      term,
      classId,
      tiePolicy,
      missingPolicy,
    });
    const rows = computed.entries.map((e) => ({
      studentId: e.studentId,
      fullName: e.fullName,
      studentRegNo: e.studentRegNo,
      subjectCount: e.subjectCount,
      expectedSubjectCount: e.expectedSubjectCount,
      isIncomplete: e.isIncomplete,
      weightedAverage: e.weightedAverage,
      rank: e.classRank,
      classRank: e.classRank,
      tradeRank: e.tradeRank,
      divisionRank: e.divisionRank,
      classSize: e.classSize,
      division: e.division,
      tradeName: e.tradeName,
    }));

    res.json({ term, classId, tiePolicy, missingPolicy, rankings: rows, subjectRankings: computed.subjectRankings });
  }
);

operationsAndPortalRouter.get('/students/:id/transcript', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const studentId = Number(req.params.id);

  const student = await db
    .prepare(
      `SELECT st.*, c.name AS class_name, ay.name AS academic_year_name,
              tt.code AS trade_code, tt.name_en AS trade_name,
              es.code AS stream_code, es.name_en AS stream_name
       FROM students st
       LEFT JOIN classes c ON c.id = st.class_id
       LEFT JOIN academic_years ay ON ay.id = st.academic_year_id
       LEFT JOIN technical_trades tt ON tt.id = COALESCE(st.trade_id, c.trade_id)
       LEFT JOIN education_streams es ON es.id = COALESCE(st.stream_id, c.stream_id)
       WHERE st.id = ? AND st.school_id = ?`
    )
    .get<Record<string, unknown> & { id: number; parent_id: number; user_id: number | null; class_id: number | null }>(
      studentId,
      sid
    );

  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  if (req.user!.role === 'parent') {
    const p = await getParentForUser(sid, req.user!.id);
    if (!p || p.id !== student.parent_id) {
      res.status(403).json({ error: 'Access denied to this transcript.' });
      return;
    }
  } else if (req.user!.role === 'student') {
    if (student.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Access denied to another student transcript.' });
      return;
    }
  } else if (req.user!.role === 'teacher') {
    const assigned = student.class_id
      ? await db
          .prepare(
            `SELECT id FROM teacher_assignments WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? AND COALESCE(is_active,1) = 1`
          )
          .get(sid, req.user!.id, student.class_id)
      : null;
    if (!assigned) {
      res.status(403).json({ error: 'Access denied to student transcript outside assigned classes.' });
      return;
    }
  } else if (
    !hasPermission(req.user!, 'academics:view') &&
    !hasPermission(req.user!, 'marks:review') &&
    !hasPermission(req.user!, 'students:view')
  ) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const onlyPublished = req.user!.role === 'parent' || req.user!.role === 'student';
  const results = (await db
    .prepare(
      `SELECT ar.*, ay.name AS academic_year_name,
              COALESCE(NULLIF(ar.subject_name_snapshot, ''), s.name) AS subject_name,
              s.code AS subject_code,
              COALESCE(NULLIF(ar.coefficient_snapshot, 0), s.coefficient) AS coefficient
       FROM academic_results ar
       JOIN academic_years ay ON ay.id = ar.academic_year_id
       JOIN subjects s ON s.id = ar.subject_id
       WHERE ar.school_id = ? AND ar.student_id = ? ${onlyPublished ? 'AND ar.is_published = 1' : ''}
       ORDER BY ay.start_date ASC, ar.term ASC, subject_name ASC`
    )
    .all(sid, studentId)) as Array<Record<string, unknown> & { total_score: number; coefficient: number }>;

  const totalCoefficient = results.reduce((sum, r) => sum + Number(r.coefficient || 0), 0);
  const totalWeighted = results.reduce((sum, r) => sum + Number(r.total_score || 0) * Number(r.coefficient || 0), 0);
  const cumulativeAverage = totalCoefficient > 0 ? Number((totalWeighted / totalCoefficient).toFixed(2)) : 0;

  res.json({
    student,
    cumulativeAverage,
    totalCoefficient,
    results,
  });
});

// ---------------------------------------------------------------------------
// 7. BIDIRECTIONAL INTERNAL MESSAGING
// ---------------------------------------------------------------------------

operationsAndPortalRouter.get('/messages', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  if (!(await assertModuleEnabled(sid, 'messaging_enabled'))) {
    res.json({ messages: [] });
    return;
  }

  const isExecutive =
    hasPermission(req.user!, 'secretary:manage') ||
    hasPermission(req.user!, 'admissions:manage') ||
    hasPermission(req.user!, 'settings:manage');
  const messages = await db
    .prepare(
      `SELECT pm.*, su.full_name AS sender_name, su.role AS sender_role,
              ru.full_name AS recipient_name, ru.role AS recipient_role
       FROM portal_messages pm
       JOIN users su ON su.id = pm.sender_user_id
       LEFT JOIN users ru ON ru.id = pm.recipient_user_id
       WHERE pm.school_id = ?
         AND (pm.sender_user_id = ? OR pm.recipient_user_id = ? ${isExecutive ? 'OR pm.recipient_user_id IS NULL' : ''})
       ORDER BY pm.created_at DESC
       LIMIT 100`
    )
    .all(sid, req.user!.id, req.user!.id);

  res.json({ messages });
});

operationsAndPortalRouter.get('/messages/contacts', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  if (req.user!.role === 'parent' || req.user!.role === 'student') {
    const contacts = await db
      .prepare(
        `SELECT id, full_name, role FROM users
         WHERE school_id = ? AND is_active = 1 AND role NOT IN ('parent', 'student')
         ORDER BY full_name ASC`
      )
      .all(sid);
    res.json({ contacts });
    return;
  }

  const contacts = await db
    .prepare(
      `SELECT id, full_name, role FROM users
       WHERE school_id = ? AND is_active = 1 AND id != ?
       ORDER BY role ASC, full_name ASC`
    )
    .all(sid, req.user!.id);
  res.json({ contacts });
});

operationsAndPortalRouter.post('/messages', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  if (!(await assertModuleEnabled(sid, 'messaging_enabled'))) {
    res.status(403).json({ error: 'Messaging module is disabled for this school.' });
    return;
  }

  const { recipientUserId, studentId, subject, body } = req.body ?? {};
  if (!subject || !body) {
    res.status(400).json({ error: 'Subject and message body are required.' });
    return;
  }

  const recId = recipientUserId ? Number(recipientUserId) : null;
  if (recId) {
    const recipient = await db
      .prepare(`SELECT id, role FROM users WHERE id = ? AND school_id = ? AND is_active = 1`)
      .get<{ id: number; role: string }>(recId, sid);
    if (!recipient) {
      res.status(404).json({ error: 'Recipient not found in this school.' });
      return;
    }
    if ((req.user!.role === 'student' || req.user!.role === 'parent') && (recipient.role === 'parent' || recipient.role === 'student')) {
      res.status(403).json({ error: 'Students and parents may only send direct messages to school staff and administration.' });
      return;
    }
  }

  const stuId = studentId ? Number(studentId) : null;
  if (stuId) {
    const stu = await db
      .prepare(`SELECT id, parent_id, user_id FROM students WHERE id = ? AND school_id = ?`)
      .get<{ id: number; parent_id: number; user_id: number | null }>(stuId, sid);
    if (!stu) {
      res.status(404).json({ error: 'Referenced student not found.' });
      return;
    }
    if (req.user!.role === 'parent') {
      const p = await getParentForUser(sid, req.user!.id);
      if (!p || p.id !== stu.parent_id) {
        res.status(403).json({ error: 'Access denied to referenced child.' });
        return;
      }
    } else if (req.user!.role === 'student' && stu.user_id !== req.user!.id) {
      res.status(403).json({ error: 'Students may only reference their own record.' });
      return;
    }
  }

  const r = await db
    .prepare(
      `INSERT INTO portal_messages (school_id, sender_user_id, recipient_user_id, student_id, subject, body)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(sid, req.user!.id, recId, stuId, String(subject).trim(), String(body).trim());

  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

// ---------------------------------------------------------------------------
// 8. CONFIGURABLE MODULES: LIBRARY, RESOURCES, TRANSPORT & BOARDING
// ---------------------------------------------------------------------------

operationsAndPortalRouter.get('/school/library/books', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  if (!(await assertModuleEnabled(sid, 'library_enabled'))) {
    res.json({ books: [] });
    return;
  }
  const books = await db.prepare(`SELECT * FROM library_books WHERE school_id = ? ORDER BY title ASC`).all(sid);
  res.json({ books });
});

operationsAndPortalRouter.post(
  '/school/library/books',
  authenticate,
  requireSchoolContext,
  requirePermission('library:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertModuleEnabled(sid, 'library_enabled'))) {
      res.status(403).json({ error: 'Library module is disabled for this school.' });
      return;
    }
    const { title, author, isbn, category, copiesTotal, shelfCode } = req.body ?? {};
    if (!title) {
      res.status(400).json({ error: 'Book title is required.' });
      return;
    }
    const copies = Math.max(1, Number(copiesTotal ?? 1));
    const r = await db
      .prepare(
        `INSERT INTO library_books (school_id, title, author, isbn, category, copies_total, copies_available, shelf_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        String(title).trim(),
        String(author || '').trim(),
        String(isbn || '').trim(),
        String(category || 'General').trim(),
        copies,
        copies,
        String(shelfCode || '').trim()
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  }
);

operationsAndPortalRouter.get('/school/library/loans', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  if (!(await assertModuleEnabled(sid, 'library_enabled'))) {
    res.json({ loans: [] });
    return;
  }
  const loans = await db
    .prepare(
      `SELECT ll.*, lb.title AS book_title, st.full_name AS student_name, st.student_reg_no
       FROM library_loans ll
       JOIN library_books lb ON lb.id = ll.book_id
       LEFT JOIN students st ON st.id = ll.student_id
       WHERE ll.school_id = ?
       ORDER BY ll.borrowed_at DESC`
    )
    .all(sid);
  res.json({ loans });
});

operationsAndPortalRouter.post(
  '/school/library/loans',
  authenticate,
  requireSchoolContext,
  requirePermission('library:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertModuleEnabled(sid, 'library_enabled'))) {
      res.status(403).json({ error: 'Library module is disabled for this school.' });
      return;
    }
    const { bookId, studentId, dueDate } = req.body ?? {};
    if (!bookId || !studentId || !dueDate) {
      res.status(400).json({ error: 'bookId, studentId, and dueDate are required.' });
      return;
    }
    const book = await db
      .prepare(`SELECT id, copies_available FROM library_books WHERE id = ? AND school_id = ?`)
      .get<{ id: number; copies_available: number }>(Number(bookId), sid);
    if (!book || book.copies_available < 1) {
      res.status(400).json({ error: 'Book unavailable or no copies remaining.' });
      return;
    }
    const stu = await db.prepare(`SELECT id FROM students WHERE id = ? AND school_id = ?`).get(Number(studentId), sid);
    if (!stu) {
      res.status(404).json({ error: 'Student not found in this school.' });
      return;
    }

    const loanId = await db.transaction(async () => {
      await db.prepare(`UPDATE library_books SET copies_available = copies_available - 1 WHERE id = ?`).run(book.id);
      const ins = await db
        .prepare(
          `INSERT INTO library_loans (school_id, book_id, student_id, due_date, status, issued_by)
           VALUES (?, ?, ?, ?, 'BORROWED', ?)`
        )
        .run(sid, book.id, Number(studentId), String(dueDate), req.user!.id);
      return Number(ins.lastInsertRowid);
    });

    res.status(201).json({ id: loanId });
  }
);

operationsAndPortalRouter.post(
  '/school/library/loans/:id/return',
  authenticate,
  requireSchoolContext,
  requirePermission('library:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const loan = await db
      .prepare(`SELECT * FROM library_loans WHERE id = ? AND school_id = ? AND status != 'RETURNED'`)
      .get<{ id: number; book_id: number }>(Number(req.params.id), sid);
    if (!loan) {
      res.status(404).json({ error: 'Active loan not found.' });
      return;
    }
    await db.transaction(async () => {
      await db.prepare(`UPDATE library_loans SET status = 'RETURNED', returned_at = datetime('now') WHERE id = ?`).run(loan.id);
      await db
        .prepare(
          `UPDATE library_books
           SET copies_available = CASE WHEN copies_available + 1 < copies_total THEN copies_available + 1 ELSE copies_total END
           WHERE id = ?`
        )
        .run(loan.book_id);
    });
    res.json({ ok: true });
  }
);

operationsAndPortalRouter.get('/school/resources', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  if (!(await assertModuleEnabled(sid, 'resources_enabled'))) {
    res.json({ resources: [] });
    return;
  }
  const resources = await db
    .prepare(
      `SELECT sr.*, c.name AS class_name, s.name AS subject_name
       FROM school_resources sr
       LEFT JOIN classes c ON c.id = sr.class_id
       LEFT JOIN subjects s ON s.id = sr.subject_id
       WHERE sr.school_id = ?
       ORDER BY sr.created_at DESC`
    )
    .all(sid);
  res.json({ resources });
});

operationsAndPortalRouter.post(
  '/school/resources',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['academics:manage', 'marks:enter', 'library:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertModuleEnabled(sid, 'resources_enabled'))) {
      res.status(403).json({ error: 'Learning resources module is disabled for this school.' });
      return;
    }
    const { classId, subjectId, title, resourceType, urlOrRef, description, isPublic } = req.body ?? {};
    if (!title || !urlOrRef) {
      res.status(400).json({ error: 'Resource title and urlOrRef are required.' });
      return;
    }
    const r = await db
      .prepare(
        `INSERT INTO school_resources (school_id, class_id, subject_id, title, resource_type, url_or_ref, description, is_public, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        classId ? Number(classId) : null,
        subjectId ? Number(subjectId) : null,
        String(title).trim(),
        String(resourceType || 'STUDY_GUIDE').toUpperCase(),
        String(urlOrRef).trim(),
        String(description || '').trim(),
        isPublic ? 1 : 0,
        req.user!.id
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  }
);

operationsAndPortalRouter.get('/school/transport/routes', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  if (!(await assertModuleEnabled(sid, 'transport_enabled'))) {
    res.json({ routes: [], allocations: [] });
    return;
  }
  const routes = await db.prepare(`SELECT * FROM transport_routes WHERE school_id = ? ORDER BY route_name ASC`).all(sid);
  const allocations = await db
    .prepare(
      `SELECT ta.*, tr.route_name, st.full_name AS student_name, st.student_reg_no
       FROM transport_allocations ta
       JOIN transport_routes tr ON tr.id = ta.route_id
       JOIN students st ON st.id = ta.student_id
       WHERE ta.school_id = ?
       ORDER BY tr.route_name ASC, st.full_name ASC`
    )
    .all(sid);
  res.json({ routes, allocations });
});

operationsAndPortalRouter.post(
  '/school/transport/routes',
  authenticate,
  requireSchoolContext,
  requirePermission('campus_ops:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertModuleEnabled(sid, 'transport_enabled'))) {
      res.status(403).json({ error: 'Transport module is disabled for this school.' });
      return;
    }
    const { routeName, driverName, driverPhone, vehiclePlate, annualFee, stopsSummary } = req.body ?? {};
    if (!routeName) {
      res.status(400).json({ error: 'Route name is required.' });
      return;
    }
    const r = await db
      .prepare(
        `INSERT INTO transport_routes (school_id, route_name, driver_name, driver_phone, vehicle_plate, annual_fee, stops_summary)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        String(routeName).trim(),
        String(driverName || '').trim(),
        String(driverPhone || '').trim(),
        String(vehiclePlate || '').trim(),
        Number(annualFee ?? 0),
        String(stopsSummary || '').trim()
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  }
);

operationsAndPortalRouter.post(
  '/school/transport/allocations',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['campus_ops:manage', 'admissions:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertModuleEnabled(sid, 'transport_enabled'))) {
      res.status(403).json({ error: 'Transport module is disabled for this school.' });
      return;
    }
    const { routeId, studentId, pickupStop } = req.body ?? {};
    if (!routeId || !studentId) {
      res.status(400).json({ error: 'routeId and studentId are required.' });
      return;
    }
    const route = await db.prepare(`SELECT id FROM transport_routes WHERE id = ? AND school_id = ?`).get(Number(routeId), sid);
    const stu = await db.prepare(`SELECT id FROM students WHERE id = ? AND school_id = ?`).get(Number(studentId), sid);
    if (!route || !stu) {
      res.status(404).json({ error: 'Route or student not found in this school.' });
      return;
    }
    await db
      .prepare(
        `INSERT INTO transport_allocations (school_id, route_id, student_id, pickup_stop, status)
         VALUES (?, ?, ?, ?, 'ACTIVE')
         ON CONFLICT(school_id, student_id) DO UPDATE SET
           route_id = excluded.route_id,
           pickup_stop = excluded.pickup_stop,
           status = 'ACTIVE'`
      )
      .run(sid, Number(routeId), Number(studentId), String(pickupStop || '').trim());
    res.status(201).json({ ok: true });
  }
);

operationsAndPortalRouter.get('/school/boarding/allocations', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  if (!(await assertModuleEnabled(sid, 'boarding_enabled'))) {
    res.json({ allocations: [] });
    return;
  }
  const allocations = await db
    .prepare(
      `SELECT ba.*, st.full_name AS student_name, st.student_reg_no
       FROM boarding_allocations ba
       JOIN students st ON st.id = ba.student_id
       WHERE ba.school_id = ?
       ORDER BY ba.dormitory_name ASC, ba.room_number ASC`
    )
    .all(sid);
  res.json({ allocations });
});

operationsAndPortalRouter.post(
  '/school/boarding/allocations',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['campus_ops:manage', 'admissions:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    if (!(await assertModuleEnabled(sid, 'boarding_enabled'))) {
      res.status(403).json({ error: 'Boarding / hostel module is disabled for this school.' });
      return;
    }
    const { studentId, dormitoryName, roomNumber, bedNumber } = req.body ?? {};
    if (!studentId || !dormitoryName || !roomNumber) {
      res.status(400).json({ error: 'studentId, dormitoryName, and roomNumber are required.' });
      return;
    }
    const stu = await db.prepare(`SELECT id FROM students WHERE id = ? AND school_id = ?`).get(Number(studentId), sid);
    if (!stu) {
      res.status(404).json({ error: 'Student not found in this school.' });
      return;
    }
    await db
      .prepare(
        `INSERT INTO boarding_allocations (school_id, student_id, dormitory_name, room_number, bed_number, status)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE')
         ON CONFLICT(school_id, student_id) DO UPDATE SET
           dormitory_name = excluded.dormitory_name,
           room_number = excluded.room_number,
           bed_number = excluded.bed_number,
           status = 'ACTIVE'`
      )
      .run(sid, Number(studentId), String(dormitoryName).trim(), String(roomNumber).trim(), String(bedNumber || '').trim());
    res.status(201).json({ ok: true });
  }
);
