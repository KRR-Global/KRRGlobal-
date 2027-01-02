import express from 'express';
import crypto from 'crypto';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { db, logAudit } from '../db.ts';
import {
  authenticate,
  hasPermission,
  requireAnyPermission,
  requirePermission,
  requireSchoolContext,
  wrapRouterAsync,
} from '../security.ts';
import {
  getCloudObjectByUuid,
  readCloudObjectBuffer,
  uploadCloudObject,
} from '../services/storageService.ts';
import { generateProgressionSheetPdf, type ProgressionRowTemplate } from '../services/progressionPdfService.ts';
import { generateOfficialCertificatePdf, type CertificateDesignVariant } from '../services/certificatePdfService.ts';
import {
  computeSchoolRankings,
  syncHonourRollEligibility,
  type EducationalDivision,
  type MissingMarkPolicy,
  type TiePolicy,
} from '../services/academicRankingService.ts';
import { writeEnterpriseAuditLog } from '../services/rbacService.ts';

export const progressionAndHonourRollsRouter = wrapRouterAsync(express.Router());

const uploadProgressionDoc = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const ALLOWED_PROG_EXTS = new Set(['.pdf', '.doc', '.docx']);
const EXT_TO_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function randomRef(prefix: string): string {
  return `${prefix}-${new Date().getFullYear()}-${crypto.randomInt(10000, 99999)}`;
}

export async function loadSchoolBrandingBuffers(schoolId: number): Promise<{
  schoolName: string;
  schoolMotto: string;
  schoolAddress: string;
  schoolContact: string;
  logoBuffer: Buffer | null;
  stampBuffer: Buffer | null;
}> {
  const school = (await db
    .prepare(`SELECT name, slogan AS motto, address, city, phone, email FROM schools WHERE id = ?`)
    .get(schoolId)) as
    | { name?: string; motto?: string; address?: string; city?: string; phone?: string; email?: string }
    | undefined;

  const tryReadAsset = async (assetType: 'MAIN_LOGO' | 'STAMP'): Promise<Buffer | null> => {
    const row = (await db
      .prepare(
        `SELECT stored_filename FROM school_branding_assets
         WHERE school_id = ? AND asset_type = ? AND is_active = 1
         ORDER BY id DESC LIMIT 1`
      )
      .get(schoolId, assetType)) as { stored_filename?: string } | undefined;
    if (!row?.stored_filename) return null;
    try {
      const obj = await getCloudObjectByUuid(row.stored_filename);
      if (obj) return await readCloudObjectBuffer(obj);
    } catch {
      // fall through to safe local check
    }
    const baseDir = path.resolve(process.cwd(), 'storage', 'branding');
    const candidate = path.resolve(baseDir, path.basename(row.stored_filename));
    if (candidate.startsWith(baseDir + path.sep) && fs.existsSync(candidate)) {
      try {
        return fs.readFileSync(candidate);
      } catch {
        return null;
      }
    }
    return null;
  };

  const [logoBuffer, stampBuffer] = await Promise.all([tryReadAsset('MAIN_LOGO'), tryReadAsset('STAMP')]);

  return {
    schoolName: school?.name || 'KRR GLOBAL School',
    schoolMotto: school?.motto || '',
    schoolAddress: [school?.address, school?.city].filter(Boolean).join(', '),
    schoolContact: [school?.phone, school?.email].filter(Boolean).join(' | '),
    logoBuffer,
    stampBuffer,
  };
}

function parseTemplateRows(raw: unknown): ProgressionRowTemplate[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray((parsed as { rows?: unknown }).rows)) {
      return (parsed as { rows: ProgressionRowTemplate[] }).rows;
    }
  } catch {
    // ignore malformed json
  }
  return [];
}

// ============================================================================
// 1. TEACHER PROGRESSION SHEETS — VP MANAGEMENT & MONITORING
// ============================================================================

progressionAndHonourRollsRouter.get(
  '/school/progression-sheets',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['academics:manage', 'academics:view', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const params: unknown[] = [sid];
    let where = `ps.school_id = ?`;
    if (req.query.term && String(req.query.term).toUpperCase() !== 'ALL') {
      where += ` AND ps.term = ?`;
      params.push(String(req.query.term).trim());
    }
    if (req.query.academicYearId && Number(req.query.academicYearId) > 0) {
      where += ` AND ps.academic_year_id = ?`;
      params.push(Number(req.query.academicYearId));
    }
    if (req.query.departmentId && Number(req.query.departmentId) > 0) {
      where += ` AND ps.department_id = ?`;
      params.push(Number(req.query.departmentId));
    }
    if (req.query.classId && Number(req.query.classId) > 0) {
      where += ` AND ps.class_id = ?`;
      params.push(Number(req.query.classId));
    }
    if (req.query.subjectId && Number(req.query.subjectId) > 0) {
      where += ` AND ps.subject_id = ?`;
      params.push(Number(req.query.subjectId));
    }

    const sheets = await db
      .prepare(
        `SELECT ps.*,
                ay.name AS academic_year_name,
                d.name_en AS department_name,
                c.name AS class_name,
                s.name AS subject_name,
                u.full_name AS created_by_name,
                (SELECT COUNT(*) FROM teacher_progression_assignments a WHERE a.sheet_id = ps.id) AS assigned_count,
                (SELECT COUNT(*) FROM teacher_progression_assignments a WHERE a.sheet_id = ps.id AND a.download_count > 0) AS downloaded_count,
                (SELECT COUNT(*) FROM teacher_progression_assignments a WHERE a.sheet_id = ps.id AND a.submission_status IN ('SUBMITTED','APPROVED')) AS submitted_count,
                (SELECT COUNT(*) FROM teacher_progression_assignments a WHERE a.sheet_id = ps.id AND a.submission_status = 'APPROVED') AS approved_count,
                (SELECT COUNT(*) FROM teacher_progression_assignments a WHERE a.sheet_id = ps.id AND a.is_late = 1) AS late_count
         FROM teacher_progression_sheets ps
         LEFT JOIN academic_years ay ON ay.id = ps.academic_year_id
         LEFT JOIN departments d ON d.id = ps.department_id
         LEFT JOIN classes c ON c.id = ps.class_id
         LEFT JOIN subjects s ON s.id = ps.subject_id
         LEFT JOIN users u ON u.id = ps.created_by
         WHERE ${where}
         ORDER BY ps.id DESC`
      )
      .all(...params);

    const assignments = await db
      .prepare(
        `SELECT a.*, ps.title AS sheet_title, ps.term, ps.deadline_date, ps.is_published, ps.source_type, ps.original_filename,
                u.full_name AS teacher_name, u.email AS teacher_email,
                c.name AS class_name, s.name AS subject_name, d.name_en AS department_name,
                ru.full_name AS reviewed_by_name
         FROM teacher_progression_assignments a
         JOIN teacher_progression_sheets ps ON ps.id = a.sheet_id
         JOIN users u ON u.id = a.teacher_user_id
         LEFT JOIN classes c ON c.id = a.class_id
         LEFT JOIN subjects s ON s.id = a.subject_id
         LEFT JOIN departments d ON d.id = a.department_id
         LEFT JOIN users ru ON ru.id = a.reviewed_by
         WHERE a.school_id = ?
         ORDER BY a.updated_at DESC, a.id DESC
         LIMIT 500`
      )
      .all(sid);

    // Monitoring KPIs
    const aRows = assignments as Array<Record<string, unknown>>;
    const today = new Date().toISOString().slice(0, 10);
    const monitoring = {
      totalAssigned: aRows.length,
      downloaded: aRows.filter((a) => Number(a.download_count || 0) > 0).length,
      submitted: aRows.filter((a) => ['SUBMITTED', 'APPROVED'].includes(String(a.submission_status))).length,
      approved: aRows.filter((a) => String(a.submission_status) === 'APPROVED').length,
      returned: aRows.filter((a) => String(a.submission_status) === 'RETURNED').length,
      outstanding: aRows.filter((a) => ['PENDING', 'DOWNLOADED', 'RETURNED'].includes(String(a.submission_status))).length,
      late: aRows.filter(
        (a) =>
          Number(a.is_late || 0) === 1 ||
          (['PENDING', 'DOWNLOADED', 'RETURNED'].includes(String(a.submission_status)) &&
            String(a.deadline_date || '').trim() !== '' &&
            String(a.deadline_date) < today)
      ).length,
    };

    res.json({ sheets, assignments, monitoring });
  }
);

progressionAndHonourRollsRouter.post(
  '/school/progression-sheets',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  uploadProgressionDoc.single('file'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const body = req.body ?? {};
    const title = String(body.title || '').trim();
    if (!title) {
      res.status(400).json({ error: 'Progression sheet title is required.' });
      return;
    }

    let fileUuid = '';
    let originalFilename = '';
    let mimeType = '';
    let sizeBytes = 0;
    let sourceType = req.file ? 'UPLOADED_FILE' : 'TEMPLATE';

    if (req.file) {
      const ext = path.extname(req.file.originalname || '').toLowerCase();
      if (!ALLOWED_PROG_EXTS.has(ext)) {
        res.status(400).json({ error: 'Only PDF, DOC, and DOCX files are supported for progression sheet uploads.' });
        return;
      }
      const detectedMime = EXT_TO_MIME[ext] || req.file.mimetype || 'application/octet-stream';
      const saved = await uploadCloudObject({
        schoolId: sid,
        ownerUserId: req.user!.id,
        bucket: 'general-attachments',
        entityType: 'progression_sheet',
        entityId: String(Date.now()),
        originalFilename: path.basename(req.file.originalname).slice(0, 180),
        buffer: req.file.buffer,
        mimeType: detectedMime,
        ext,
        isImageMedia: false,
        accessLevel: 'PRIVATE',
      });
      fileUuid = saved.file_uuid;
      originalFilename = saved.original_filename;
      mimeType = saved.mime_type;
      sizeBytes = req.file.buffer.length;
    }

    const templateJson = body.templateJson
      ? typeof body.templateJson === 'string'
        ? body.templateJson
        : JSON.stringify(body.templateJson)
      : JSON.stringify({ rows: [] });

    const acadYrId = body.academicYearId ? Number(body.academicYearId) : null;
    const deptId = body.departmentId ? Number(body.departmentId) : null;
    const classId = body.classId ? Number(body.classId) : null;
    const subjectId = body.subjectId ? Number(body.subjectId) : null;
    const term = String(body.term || 'Term 1').trim();
    const deadlineDate = String(body.deadlineDate || '').trim().slice(0, 10);
    const isPublished = body.isPublished === true || body.isPublished === 'true' || body.isPublished === '1' ? 1 : 0;

    const ins = await db
      .prepare(
        `INSERT INTO teacher_progression_sheets (
          school_id, academic_year_id, term, title, description, source_type,
          department_id, class_id, subject_id, deadline_date,
          file_uuid, original_filename, mime_type, size_bytes, template_json,
          status, is_published, published_at, published_by, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        sid,
        acadYrId,
        term,
        title.slice(0, 200),
        String(body.description || '').trim().slice(0, 1000),
        sourceType,
        deptId,
        classId,
        subjectId,
        deadlineDate,
        fileUuid,
        originalFilename,
        mimeType,
        sizeBytes,
        templateJson,
        isPublished ? 'PUBLISHED' : 'DRAFT',
        isPublished,
        isPublished ? new Date().toISOString() : '',
        isPublished ? req.user!.id : null,
        req.user!.id
      );
    const sheetId = Number(ins.lastInsertRowid);

    // Optional immediate assignments: explicit teacherIds OR resolved by department/class/subject
    let teacherIds: number[] = [];
    if (body.teacherIds) {
      try {
        const parsed = typeof body.teacherIds === 'string' ? JSON.parse(body.teacherIds) : body.teacherIds;
        if (Array.isArray(parsed)) {
          teacherIds = parsed.map(Number).filter((n) => Number.isInteger(n) && n > 0);
        }
      } catch {
        teacherIds = String(body.teacherIds).split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);
      }
    }
    let assignedCount = 0;
    if (teacherIds.length > 0) {
      for (const tid of teacherIds) {
        const validUser = await db.prepare(`SELECT id, department_id FROM users WHERE id = ? AND school_id = ?`).get<{ id: number; department_id: number | null }>(tid, sid);
        if (!validUser) continue;
        await db
          .prepare(
            `INSERT INTO teacher_progression_assignments (school_id, sheet_id, teacher_user_id, class_id, subject_id, department_id)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT DO NOTHING`
          )
          .run(sid, sheetId, tid, classId, subjectId, deptId || validUser.department_id || null);
        assignedCount += 1;
      }
    } else if (body.autoAssignByScope === 'true' || body.autoAssignByScope === true) {
      if (classId || subjectId) {
        const taParams: unknown[] = [sid];
        let taWhere = `school_id = ? AND COALESCE(is_active, 1) = 1`;
        if (classId) {
          taWhere += ` AND class_id = ?`;
          taParams.push(classId);
        }
        if (subjectId) {
          taWhere += ` AND subject_id = ?`;
          taParams.push(subjectId);
        }
        const matched = (await db
          .prepare(`SELECT DISTINCT teacher_user_id, class_id, subject_id FROM teacher_assignments WHERE ${taWhere}`)
          .all(...taParams)) as Array<{ teacher_user_id: number; class_id: number; subject_id: number }>;
        for (const m of matched) {
          await db
            .prepare(
              `INSERT INTO teacher_progression_assignments (school_id, sheet_id, teacher_user_id, class_id, subject_id, department_id)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT DO NOTHING`
            )
            .run(sid, sheetId, m.teacher_user_id, m.class_id, m.subject_id, deptId);
          assignedCount += 1;
        }
      } else if (deptId) {
        const matched = (await db
          .prepare(`SELECT id FROM users WHERE school_id = ? AND department_id = ? AND is_active = 1`)
          .all(sid, deptId)) as Array<{ id: number }>;
        for (const m of matched) {
          await db
            .prepare(
              `INSERT INTO teacher_progression_assignments (school_id, sheet_id, teacher_user_id, class_id, subject_id, department_id)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT DO NOTHING`
            )
            .run(sid, sheetId, m.id, classId, subjectId, deptId);
          assignedCount += 1;
        }
      }
    }

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'academics',
      action: 'PROGRESSION_SHEET_CREATED',
      entityType: 'teacher_progression_sheet',
      entityId: sheetId,
      after: { title, sourceType, term, assignedCount, isPublished },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: sheetId, assignedCount, sourceType, originalFilename });
  }
);

progressionAndHonourRollsRouter.put(
  '/school/progression-sheets/:id/file',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  uploadProgressionDoc.single('file'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const existing = await db.prepare(`SELECT id FROM teacher_progression_sheets WHERE id = ? AND school_id = ?`).get(id, sid);
    if (!existing) {
      res.status(404).json({ error: 'Progression sheet not found.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Replacement file is required.' });
      return;
    }
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    if (!ALLOWED_PROG_EXTS.has(ext)) {
      res.status(400).json({ error: 'Only PDF, DOC, and DOCX files are supported.' });
      return;
    }
    const saved = await uploadCloudObject({
      schoolId: sid,
      ownerUserId: req.user!.id,
      bucket: 'general-attachments',
      entityType: 'progression_sheet',
      entityId: String(id),
      originalFilename: path.basename(req.file.originalname).slice(0, 180),
      buffer: req.file.buffer,
      mimeType: EXT_TO_MIME[ext] || req.file.mimetype || 'application/octet-stream',
      ext,
      isImageMedia: false,
      accessLevel: 'PRIVATE',
    });
    await db
      .prepare(
        `UPDATE teacher_progression_sheets
         SET source_type = 'UPLOADED_FILE', file_uuid = ?, original_filename = ?, mime_type = ?, size_bytes = ?, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(saved.file_uuid, saved.original_filename, saved.mime_type, req.file.buffer.length, id, sid);
    res.json({ ok: true, originalFilename: saved.original_filename });
  }
);

progressionAndHonourRollsRouter.post(
  '/school/progression-sheets/:id/assign',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const sheetId = Number(req.params.id);
    const sheet = (await db
      .prepare(`SELECT * FROM teacher_progression_sheets WHERE id = ? AND school_id = ?`)
      .get(sheetId, sid)) as Record<string, unknown> | undefined;
    if (!sheet) {
      res.status(404).json({ error: 'Progression sheet not found.' });
      return;
    }

    const { teacherIds, departmentId, classId, subjectId } = req.body ?? {};
    const targetClassId = classId ? Number(classId) : (sheet.class_id ? Number(sheet.class_id) : null);
    const targetSubjId = subjectId ? Number(subjectId) : (sheet.subject_id ? Number(sheet.subject_id) : null);
    const targetDeptId = departmentId ? Number(departmentId) : (sheet.department_id ? Number(sheet.department_id) : null);

    let assigned = 0;
    const ids: number[] = Array.isArray(teacherIds)
      ? teacherIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : [];

    if (ids.length > 0) {
      for (const tid of ids) {
        const u = await db.prepare(`SELECT id, department_id FROM users WHERE id = ? AND school_id = ?`).get<{ id: number; department_id: number | null }>(tid, sid);
        if (!u) continue;
        await db
          .prepare(
            `INSERT INTO teacher_progression_assignments (school_id, sheet_id, teacher_user_id, class_id, subject_id, department_id)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT DO NOTHING`
          )
          .run(sid, sheetId, tid, targetClassId, targetSubjId, targetDeptId || u.department_id || null);
        assigned += 1;
      }
    } else if (targetDeptId) {
      const users = (await db.prepare(`SELECT id FROM users WHERE school_id = ? AND department_id = ? AND is_active = 1`).all(sid, targetDeptId)) as Array<{ id: number }>;
      for (const u of users) {
        await db
          .prepare(
            `INSERT INTO teacher_progression_assignments (school_id, sheet_id, teacher_user_id, class_id, subject_id, department_id)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT DO NOTHING`
          )
          .run(sid, sheetId, u.id, targetClassId, targetSubjId, targetDeptId);
        assigned += 1;
      }
    } else if (targetClassId || targetSubjId) {
      const p: unknown[] = [sid];
      let w = `school_id = ? AND COALESCE(is_active, 1) = 1`;
      if (targetClassId) {
        w += ` AND class_id = ?`;
        p.push(targetClassId);
      }
      if (targetSubjId) {
        w += ` AND subject_id = ?`;
        p.push(targetSubjId);
      }
      const rows = (await db.prepare(`SELECT DISTINCT teacher_user_id, class_id, subject_id FROM teacher_assignments WHERE ${w}`).all(...p)) as Array<{ teacher_user_id: number; class_id: number; subject_id: number }>;
      for (const r of rows) {
        await db
          .prepare(
            `INSERT INTO teacher_progression_assignments (school_id, sheet_id, teacher_user_id, class_id, subject_id, department_id)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT DO NOTHING`
          )
          .run(sid, sheetId, r.teacher_user_id, r.class_id, r.subject_id, targetDeptId);
        assigned += 1;
      }
    }
    res.json({ ok: true, assigned });
  }
);

progressionAndHonourRollsRouter.patch(
  '/school/progression-sheets/:id/publish',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const sheetId = Number(req.params.id);
    const publish = req.body?.publish !== false;
    await db
      .prepare(
        `UPDATE teacher_progression_sheets
         SET is_published = ?, status = ?, published_at = CASE WHEN ? = 1 THEN datetime('now') ELSE published_at END,
             published_by = CASE WHEN ? = 1 THEN ? ELSE published_by END, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(publish ? 1 : 0, publish ? 'PUBLISHED' : 'DRAFT', publish ? 1 : 0, publish ? 1 : 0, req.user!.id, sheetId, sid);
    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'teacher_progression_sheet',
      entityId: sheetId,
      action: publish ? 'PROGRESSION_SHEET_PUBLISHED' : 'PROGRESSION_SHEET_UNPUBLISHED',
      details: {},
      ipAddress: req.ip,
    });
    res.json({ ok: true, isPublished: publish });
  }
);

// VP review / approve / return submission
progressionAndHonourRollsRouter.patch(
  '/school/progression-assignments/:id/review',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const actionRaw = String(req.body?.status || '').toUpperCase();
    const nextStatus = actionRaw === 'APPROVED' ? 'APPROVED' : 'RETURNED';
    const vpRemarks = String(req.body?.vpRemarks || '').trim().slice(0, 1000);
    await db
      .prepare(
        `UPDATE teacher_progression_assignments
         SET submission_status = ?, vp_remarks = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(nextStatus, vpRemarks, req.user!.id, id, sid);
    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'teacher_progression_assignment',
      entityId: id,
      action: `PROGRESSION_${nextStatus}`,
      details: { vpRemarks },
      ipAddress: req.ip,
    });
    res.json({ ok: true, status: nextStatus });
  }
);

// Teacher Portal: list assigned published progression sheets
progressionAndHonourRollsRouter.get(
  '/teacher/progression-sheets',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const rows = await db
      .prepare(
        `SELECT a.*, ps.title, ps.description, ps.term, ps.source_type, ps.deadline_date,
                ps.file_uuid, ps.original_filename, ps.mime_type, ps.size_bytes, ps.template_json,
                ps.published_at, ay.name AS academic_year_name,
                c.name AS class_name, s.name AS subject_name, d.name_en AS department_name,
                ru.full_name AS reviewed_by_name
         FROM teacher_progression_assignments a
         JOIN teacher_progression_sheets ps ON ps.id = a.sheet_id
         LEFT JOIN academic_years ay ON ay.id = ps.academic_year_id
         LEFT JOIN classes c ON c.id = a.class_id
         LEFT JOIN subjects s ON s.id = a.subject_id
         LEFT JOIN departments d ON d.id = a.department_id
         LEFT JOIN users ru ON ru.id = a.reviewed_by
         WHERE a.school_id = ? AND a.teacher_user_id = ? AND ps.is_published = 1
         ORDER BY ps.published_at DESC, a.id DESC`
      )
      .all(sid, req.user!.id);
    res.json({ assignments: rows });
  }
);

// Download or preview real progression sheet file (tracks teacher downloads!)
progressionAndHonourRollsRouter.get(
  '/school/progression-sheets/:id/download',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const sheetId = Number(req.params.id);
    const assignmentId = req.query.assignmentId ? Number(req.query.assignmentId) : null;
    const isInline = req.query.inline === '1';

    const sheet = (await db
      .prepare(
        `SELECT ps.*, ay.name AS academic_year_name, d.name_en AS department_name,
                c.name AS class_name, s.name AS subject_name
         FROM teacher_progression_sheets ps
         LEFT JOIN academic_years ay ON ay.id = ps.academic_year_id
         LEFT JOIN departments d ON d.id = ps.department_id
         LEFT JOIN classes c ON c.id = ps.class_id
         LEFT JOIN subjects s ON s.id = ps.subject_id
         WHERE ps.id = ? AND ps.school_id = ?`
      )
      .get(sheetId, sid)) as Record<string, unknown> | undefined;
    if (!sheet) {
      res.status(404).json({ error: 'Progression sheet not found.' });
      return;
    }

    const canManage = hasPermission(req.user!, 'academics:manage');
    let assignment: Record<string, unknown> | undefined;
    if (assignmentId) {
      assignment = (await db
        .prepare(
          `SELECT a.*, u.full_name AS teacher_name, c.name AS class_name, s.name AS subject_name, d.name_en AS department_name
           FROM teacher_progression_assignments a
           JOIN users u ON u.id = a.teacher_user_id
           LEFT JOIN classes c ON c.id = a.class_id
           LEFT JOIN subjects s ON s.id = a.subject_id
           LEFT JOIN departments d ON d.id = a.department_id
           WHERE a.id = ? AND a.sheet_id = ? AND a.school_id = ?`
        )
        .get(assignmentId, sheetId, sid)) as Record<string, unknown> | undefined;
    } else if (!canManage) {
      assignment = (await db
        .prepare(
          `SELECT a.*, u.full_name AS teacher_name, c.name AS class_name, s.name AS subject_name, d.name_en AS department_name
           FROM teacher_progression_assignments a
           JOIN users u ON u.id = a.teacher_user_id
           LEFT JOIN classes c ON c.id = a.class_id
           LEFT JOIN subjects s ON s.id = a.subject_id
           LEFT JOIN departments d ON d.id = a.department_id
           WHERE a.sheet_id = ? AND a.teacher_user_id = ? AND a.school_id = ? LIMIT 1`
        )
        .get(sheetId, req.user!.id, sid)) as Record<string, unknown> | undefined;
    }

    if (!canManage && (!assignment || Number(sheet.is_published) !== 1 || Number(assignment.teacher_user_id) !== req.user!.id)) {
      res.status(403).json({ error: 'Access denied to this progression sheet.' });
      return;
    }

    // Track real download event for teacher
    if (assignment && Number(assignment.teacher_user_id) === req.user!.id) {
      await db
        .prepare(
          `UPDATE teacher_progression_assignments
           SET download_count = COALESCE(download_count, 0) + 1,
               downloaded_at = CASE WHEN COALESCE(downloaded_at, '') = '' THEN datetime('now') ELSE downloaded_at END,
               submission_status = CASE WHEN submission_status = 'PENDING' THEN 'DOWNLOADED' ELSE submission_status END,
               updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(Number(assignment.id));
    }

    if (String(sheet.source_type) === 'UPLOADED_FILE' && String(sheet.file_uuid || '')) {
      const obj = await getCloudObjectByUuid(String(sheet.file_uuid));
      if (!obj) {
        res.status(404).json({ error: 'Uploaded file not found in cloud storage.' });
        return;
      }
      const buf = await readCloudObjectBuffer(obj);
      const safeName = String(sheet.original_filename || 'progression_sheet.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', String(sheet.mime_type || 'application/pdf'));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `${isInline ? 'inline' : 'attachment'}; filename="${safeName}"`);
      res.setHeader('Content-Length', String(buf.length));
      res.send(buf);
      return;
    }

    // Otherwise generate authentic PDF from system template + teacher progress data
    const brand = await loadSchoolBrandingBuffers(sid);
    const rows =
      assignment && assignment.actual_content_json && String(assignment.actual_content_json) !== '{}'
        ? parseTemplateRows(assignment.actual_content_json)
        : parseTemplateRows(sheet.template_json);

    const pdf = await generateProgressionSheetPdf({
      schoolName: brand.schoolName,
      schoolAddress: brand.schoolAddress,
      schoolContact: brand.schoolContact,
      logoBuffer: brand.logoBuffer,
      title: String(sheet.title || 'Teaching Progression Sheet'),
      academicYear: String(sheet.academic_year_name || ''),
      term: String(sheet.term || 'Term 1'),
      teacherName: assignment ? String(assignment.teacher_name || '') : '',
      departmentName: String((assignment?.department_name || sheet.department_name) || ''),
      className: String((assignment?.class_name || sheet.class_name) || ''),
      subjectName: String((assignment?.subject_name || sheet.subject_name) || ''),
      deadlineDate: String(sheet.deadline_date || ''),
      rows,
      lessonsCompleted: assignment ? Number(assignment.lessons_completed || 0) : 0,
      lessonsPending: assignment ? Number(assignment.lessons_pending || 0) : 0,
      teachingChallenges: assignment ? String(assignment.teaching_challenges || '') : '',
      teacherRemarks: assignment ? String(assignment.teacher_remarks || '') : '',
      teacherSignatureText: assignment ? String(assignment.teacher_signature_text || '') : '',
      vpRemarks: assignment ? String(assignment.vp_remarks || '') : '',
      submissionStatus: assignment ? String(assignment.submission_status || 'PENDING') : String(sheet.status || 'DRAFT'),
      submittedAt: assignment ? String(assignment.submitted_at || '') : '',
    });
    const safeName = String(sheet.title || 'progression_sheet').replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${isInline ? 'inline' : 'attachment'}; filename="${safeName}.pdf"`);
    res.setHeader('Content-Length', String(pdf.length));
    res.send(pdf);
  }
);

// Teacher submits completed progression sheet
progressionAndHonourRollsRouter.post(
  '/teacher/progression-assignments/:id/submit',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const existing = (await db
      .prepare(
        `SELECT a.*, ps.deadline_date, ps.is_published
         FROM teacher_progression_assignments a
         JOIN teacher_progression_sheets ps ON ps.id = a.sheet_id
         WHERE a.id = ? AND a.school_id = ? AND a.teacher_user_id = ?`
      )
      .get(id, sid, req.user!.id)) as { id: number; deadline_date: string; is_published: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Progression assignment not found.' });
      return;
    }

    const b = req.body ?? {};
    const today = new Date().toISOString().slice(0, 10);
    const isLate = existing.deadline_date && existing.deadline_date < today ? 1 : 0;
    const contentJson = b.actualContent ? JSON.stringify(b.actualContent) : '{}';
    const lessonsCompleted = Math.max(0, Number(b.lessonsCompleted || 0));
    const lessonsPending = Math.max(0, Number(b.lessonsPending || 0));
    const challenges = String(b.teachingChallenges || '').trim().slice(0, 1500);
    const remarks = String(b.teacherRemarks || '').trim().slice(0, 1500);
    const sigText = String(b.teacherSignatureText || '').trim().slice(0, 160);

    await db
      .prepare(
        `UPDATE teacher_progression_assignments
         SET submission_status = 'SUBMITTED', actual_content_json = ?, lessons_completed = ?, lessons_pending = ?,
             teaching_challenges = ?, teacher_remarks = ?, teacher_signature_text = ?,
             submitted_at = datetime('now'), is_late = ?, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(contentJson, lessonsCompleted, lessonsPending, challenges, remarks, sigText, isLate, id, sid);

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'teacher_progression_assignment',
      entityId: id,
      action: 'PROGRESSION_SUBMITTED',
      details: { lessonsCompleted, lessonsPending, isLate },
      ipAddress: req.ip,
    });
    res.json({ ok: true, status: 'SUBMITTED', isLate: Boolean(isLate) });
  }
);

// ============================================================================
// 2. ACADEMIC RANKINGS (SUBJECT, TRADE, CLASS, DIVISION) & HONOUR ROLLS
// ============================================================================

progressionAndHonourRollsRouter.get(
  '/school/academic-rankings',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['academics:manage', 'academics:view', 'marks:review']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const term = String(req.query.term || 'Term 1').trim();
    const academicYearId = req.query.academicYearId ? Number(req.query.academicYearId) : null;
    const classId = req.query.classId ? Number(req.query.classId) : null;
    const tradeId = req.query.tradeId ? Number(req.query.tradeId) : null;
    const divRaw = String(req.query.division || '').toUpperCase();
    const division: EducationalDivision | null =
      divRaw === 'NURSERY' || divRaw === 'PRIMARY' || divRaw === 'SECONDARY' ? divRaw : null;
    const tiePolicy: TiePolicy = String(req.query.tiePolicy || '').toUpperCase() === 'DENSE' ? 'DENSE' : 'STANDARD_COMPETITION';
    const missingPolicy: MissingMarkPolicy =
      String(req.query.missingPolicy || '').toUpperCase() === 'INCLUDE_RECORDED_ONLY'
        ? 'INCLUDE_RECORDED_ONLY'
        : 'EXCLUDE_INCOMPLETE';

    const result = await computeSchoolRankings({
      schoolId: sid,
      term,
      academicYearId,
      classId,
      division,
      tradeId,
      tiePolicy,
      missingPolicy,
      persistSnapshot: req.query.snapshot === '1',
      computedBy: req.user!.id,
    });
    res.json({ term, tiePolicy, missingPolicy, ...result });
  }
);

progressionAndHonourRollsRouter.post(
  '/school/honour-rolls/sync',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const term = String(req.body?.term || 'Term 1').trim();
    const academicYearId = req.body?.academicYearId ? Number(req.body.academicYearId) : null;
    const tiePolicy: TiePolicy = String(req.body?.tiePolicy || '').toUpperCase() === 'DENSE' ? 'DENSE' : 'STANDARD_COMPETITION';
    const missingPolicy: MissingMarkPolicy =
      String(req.body?.missingPolicy || '').toUpperCase() === 'INCLUDE_RECORDED_ONLY'
        ? 'INCLUDE_RECORDED_ONLY'
        : 'EXCLUDE_INCOMPLETE';

    const summary = await syncHonourRollEligibility({
      schoolId: sid,
      term,
      academicYearId,
      tiePolicy,
      missingPolicy,
      computedBy: req.user!.id,
    });
    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'academics',
      action: 'HONOUR_ROLL_SYNCED',
      entityType: 'honour_roll_awards',
      entityId: `${sid}:${term}`,
      after: { term, tiePolicy, ...summary },
      ipAddress: req.ip,
    });
    res.json({ ok: true, term, tiePolicy, ...summary });
  }
);

progressionAndHonourRollsRouter.get(
  '/school/honour-rolls',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const params: unknown[] = [sid];
    let extra = '';

    if (req.user!.role === 'parent') {
      extra += ` AND h.status = 'ISSUED' AND h.student_id IN (SELECT s.id FROM students s JOIN parents p ON p.id = s.parent_id WHERE p.user_id = ? AND p.school_id = ?)`;
      params.push(req.user!.id, sid);
    } else if (req.user!.role === 'student') {
      extra += ` AND h.status = 'ISSUED' AND h.student_id IN (SELECT s.id FROM students s WHERE s.user_id = ? AND s.school_id = ?)`;
      params.push(req.user!.id, sid);
    } else if (!hasPermission(req.user!, 'academics:manage') && !hasPermission(req.user!, 'academics:view')) {
      res.status(403).json({ error: 'Not authorized to view honour roll records.' });
      return;
    }

    if (req.query.term && String(req.query.term).toUpperCase() !== 'ALL') {
      extra += ` AND h.term = ?`;
      params.push(String(req.query.term).trim());
    }
    if (req.query.division && ['NURSERY', 'PRIMARY', 'SECONDARY'].includes(String(req.query.division).toUpperCase())) {
      extra += ` AND h.division = ?`;
      params.push(String(req.query.division).toUpperCase());
    }

    const awards = await db
      .prepare(
        `SELECT h.*, st.full_name AS student_name, st.student_reg_no,
                c.name AS class_name, tt.name_en AS trade_name, ay.name AS academic_year_name,
                au.full_name AS approved_by_name, iu.full_name AS issued_by_name
         FROM honour_roll_awards h
         JOIN students st ON st.id = h.student_id
         LEFT JOIN classes c ON c.id = h.class_id
         LEFT JOIN technical_trades tt ON tt.id = h.trade_id
         LEFT JOIN academic_years ay ON ay.id = h.academic_year_id
         LEFT JOIN users au ON au.id = h.approved_by
         LEFT JOIN users iu ON iu.id = h.issued_by
         WHERE h.school_id = ?${extra}
         ORDER BY CASE h.award_category WHEN 'GOLD_HONOUR_ROLL' THEN 1 WHEN 'SILVER_HONOUR_ROLL' THEN 2 ELSE 3 END,
                  h.weighted_average DESC, st.full_name ASC`
      )
      .all(...params);
    res.json({ awards });
  }
);

function mapAwardToVariant(category: string): CertificateDesignVariant {
  if (category === 'GOLD_HONOUR_ROLL') return 'GOLD_HONOUR_ROLL';
  if (category === 'SILVER_HONOUR_ROLL') return 'SILVER_HONOUR_ROLL';
  return 'CLASS_HONOUR_ROLL';
}

function awardTitleAndDescription(award: Record<string, unknown>): { title: string; body: string; rankingCategory: string; positionLabel: string } {
  const cat = String(award.award_category);
  const div = String(award.division || 'SECONDARY');
  const pos = Number(award.position || 1);
  const ord = pos === 1 ? '1st' : pos === 2 ? '2nd' : pos === 3 ? '3rd' : `${pos}th`;
  const term = String(award.term || 'Term 1');
  const cls = String(award.class_name || '');
  const yr = String(award.academic_year_name || '');

  if (cat === 'GOLD_HONOUR_ROLL') {
    return {
      title: 'Gold Honour Roll Certificate',
      rankingCategory: `${div} Division Champion`,
      positionLabel: `${ord} of ${award.division_size || '?'}`,
      body: `In recognition of extraordinary academic excellence, achieving overall First Position across the entire ${div} educational division for ${term}${yr ? ` (${yr})` : ''}.`,
    };
  }
  if (cat === 'SILVER_HONOUR_ROLL') {
    return {
      title: 'Silver Honour Roll Certificate',
      rankingCategory: `Class First (${cls || div})`,
      positionLabel: `${ord} of ${award.class_size || '?'}`,
      body: `Awarded for outstanding scholarly achievement, attaining First Position in ${cls || 'their class'} for ${term}${yr ? ` (${yr})` : ''}.`,
    };
  }
  return {
    title: 'Class Honour Roll Certificate',
    rankingCategory: `Class Top 3 (${cls || div})`,
    positionLabel: `${ord} of ${award.class_size || '?'}`,
    body: `Awarded for commendable academic performance, placing ${ord} in ${cls || 'their class'} for ${term}${yr ? ` (${yr})` : ''}.`,
  };
}

progressionAndHonourRollsRouter.post(
  '/school/honour-rolls/:id/approve',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    await db
      .prepare(
        `UPDATE honour_roll_awards
         SET status = 'APPROVED', approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND school_id = ? AND status IN ('ELIGIBLE', 'APPROVED')`
      )
      .run(req.user!.id, id, sid);
    res.json({ ok: true, status: 'APPROVED' });
  }
);

progressionAndHonourRollsRouter.post(
  '/school/honour-rolls/:id/issue',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const award = (await db
      .prepare(
        `SELECT h.*, st.full_name AS student_name, st.student_reg_no,
                c.name AS class_name, ay.name AS academic_year_name
         FROM honour_roll_awards h
         JOIN students st ON st.id = h.student_id
         LEFT JOIN classes c ON c.id = h.class_id
         LEFT JOIN academic_years ay ON ay.id = h.academic_year_id
         WHERE h.id = ? AND h.school_id = ?`
      )
      .get(id, sid)) as Record<string, unknown> | undefined;

    if (!award) {
      res.status(404).json({ error: 'Honour roll award not found.' });
      return;
    }

    const brand = await loadSchoolBrandingBuffers(sid);
    const copy = awardTitleAndDescription(award);
    const isReissue = String(award.status) === 'ISSUED';
    const certNumber = String(award.certificate_number || randomRef('HR'));
    const verCode = String(award.verification_code || `KRR-HR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`);
    const issuedDate = new Date().toISOString().slice(0, 10);
    const nextReissueCount = isReissue ? Number(award.reissue_count || 0) + 1 : 0;

    const signatoryName = String(req.body?.signatoryName || req.user!.full_name || 'Principal').trim();
    const signatoryTitle = String(req.body?.signatoryTitle || 'Principal / Vice Principal').trim();

    const pdfBuf = await generateOfficialCertificatePdf({
      variant: mapAwardToVariant(String(award.award_category)),
      schoolName: brand.schoolName,
      schoolMotto: brand.schoolMotto,
      schoolAddress: brand.schoolAddress,
      schoolContact: brand.schoolContact,
      logoBuffer: brand.logoBuffer,
      stampBuffer: brand.stampBuffer,
      title: copy.title,
      certificateType: String(award.award_category),
      certificateNumber: certNumber,
      verificationCode: verCode,
      recipientName: String(award.student_name),
      registrationNo: String(award.student_reg_no || ''),
      classLabel: String(award.class_name || ''),
      academicPeriod: `${award.term}${award.academic_year_name ? ` • ${award.academic_year_name}` : ''}`,
      bodyText: copy.body,
      issuedDate,
      signatoryName,
      signatoryTitle,
      status: 'ISSUED',
      reissueCount: nextReissueCount,
      averageScore: Number(award.weighted_average || 0),
      positionLabel: copy.positionLabel,
      rankingCategory: copy.rankingCategory,
    });

    const stored = await uploadCloudObject({
      schoolId: sid,
      ownerUserId: req.user!.id,
      bucket: 'general-attachments',
      entityType: 'honour_roll_certificate',
      entityId: String(id),
      originalFilename: `${certNumber}.pdf`,
      buffer: pdfBuf,
      mimeType: 'application/pdf',
      ext: '.pdf',
      isImageMedia: false,
      accessLevel: 'PRIVATE',
    });

    let certId = award.certificate_id ? Number(award.certificate_id) : 0;
    if (!certId) {
      const certIns = await db
        .prepare(
          `INSERT INTO issued_certificates (
            school_id, certificate_number, verification_code, student_id,
            certificate_type, title, academic_year_id, issued_date, notes,
            status, workflow_status, template_key, body_text, signatory_name, signatory_title,
            class_label, registration_no_snapshot, student_name_snapshot, school_name_snapshot,
            academic_period_label, pdf_file_uuid, approved_by, approved_at, issued_by, issued_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'VALID', 'ISSUED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, datetime('now'))`
        )
        .run(
          sid,
          certNumber,
          verCode,
          Number(award.student_id),
          String(award.award_category),
          copy.title,
          award.academic_year_id ? Number(award.academic_year_id) : null,
          issuedDate,
          `Average: ${award.weighted_average}/20 | Position: ${copy.positionLabel}`,
          mapAwardToVariant(String(award.award_category)),
          copy.body,
          signatoryName,
          signatoryTitle,
          String(award.class_name || ''),
          String(award.student_reg_no || ''),
          String(award.student_name),
          brand.schoolName,
          `${award.term}${award.academic_year_name ? ` • ${award.academic_year_name}` : ''}`,
          stored.file_uuid,
          req.user!.id,
          req.user!.id
        );
      certId = Number(certIns.lastInsertRowid);
    } else {
      await db
        .prepare(
          `UPDATE issued_certificates
           SET pdf_file_uuid = ?, status = 'VALID', workflow_status = 'ISSUED',
               reissue_count = ?, updated_at = datetime('now')
           WHERE id = ? AND school_id = ?`
        )
        .run(stored.file_uuid, nextReissueCount, certId, sid);
    }

    await db
      .prepare(
        `UPDATE honour_roll_awards
         SET status = 'ISSUED', certificate_id = ?, certificate_number = ?, verification_code = ?,
             pdf_file_uuid = ?, issued_by = ?, issued_at = datetime('now'),
             reissue_count = ?, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      )
      .run(certId, certNumber, verCode, stored.file_uuid, req.user!.id, nextReissueCount, id, sid);

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'academics',
      action: isReissue ? 'HONOUR_ROLL_REISSUED' : 'HONOUR_ROLL_ISSUED',
      entityType: 'honour_roll_award',
      entityId: id,
      after: { certNumber, verCode, category: award.award_category, reissueCount: nextReissueCount },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status: 'ISSUED', certificateNumber: certNumber, verificationCode: verCode, reissueCount: nextReissueCount });
  }
);

progressionAndHonourRollsRouter.patch(
  '/school/honour-rolls/:id/revoke',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const reason = String(req.body?.reason || 'Revoked by school administration').trim();
    const award = (await db
      .prepare(`SELECT certificate_id FROM honour_roll_awards WHERE id = ? AND school_id = ?`)
      .get(id, sid)) as { certificate_id?: number | null } | undefined;
    if (!award) {
      res.status(404).json({ error: 'Honour roll award not found.' });
      return;
    }
    await db
      .prepare(`UPDATE honour_roll_awards SET status = 'REVOKED', revoked_reason = ?, updated_at = datetime('now') WHERE id = ? AND school_id = ?`)
      .run(reason, id, sid);
    if (award.certificate_id) {
      await db
        .prepare(`UPDATE issued_certificates SET status = 'REVOKED', workflow_status = 'REVOKED', revoked_reason = ?, updated_at = datetime('now') WHERE id = ? AND school_id = ?`)
        .run(reason, award.certificate_id, sid);
    }
    res.json({ ok: true, status: 'REVOKED' });
  }
);

progressionAndHonourRollsRouter.get(
  '/school/honour-rolls/:id/pdf',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const id = Number(req.params.id);
    const isInline = req.query.inline === '1';

    const award = (await db
      .prepare(
        `SELECT h.*, st.full_name AS student_name, st.student_reg_no, st.user_id AS student_user_id, st.parent_id,
                c.name AS class_name, ay.name AS academic_year_name
         FROM honour_roll_awards h
         JOIN students st ON st.id = h.student_id
         LEFT JOIN classes c ON c.id = h.class_id
         LEFT JOIN academic_years ay ON ay.id = h.academic_year_id
         WHERE h.id = ? AND h.school_id = ?`
      )
      .get(id, sid)) as Record<string, unknown> | undefined;
    if (!award) {
      res.status(404).json({ error: 'Honour roll award not found.' });
      return;
    }

    // Strict tenant + role ownership check
    const isStaffManager = hasPermission(req.user!, 'academics:manage') || hasPermission(req.user!, 'academics:view');
    if (!isStaffManager) {
      if (String(award.status) !== 'ISSUED') {
        res.status(403).json({ error: 'This honour roll certificate has not been issued.' });
        return;
      }
      if (req.user!.role === 'student' && Number(award.student_user_id) !== req.user!.id) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (req.user!.role === 'parent') {
        const own = await db
          .prepare(`SELECT id FROM parents WHERE id = ? AND user_id = ? AND school_id = ?`)
          .get(Number(award.parent_id || 0), req.user!.id, sid);
        if (!own) {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
      }
    }

    const brand = await loadSchoolBrandingBuffers(sid);
    const copy = awardTitleAndDescription(award);
    const statusNorm = String(award.status) === 'ISSUED' ? 'ISSUED' : String(award.status) === 'REVOKED' ? 'REVOKED' : String(award.status) === 'APPROVED' ? 'APPROVED' : 'DRAFT';

    const pdf = await generateOfficialCertificatePdf({
      variant: mapAwardToVariant(String(award.award_category)),
      schoolName: brand.schoolName,
      schoolMotto: brand.schoolMotto,
      schoolAddress: brand.schoolAddress,
      schoolContact: brand.schoolContact,
      logoBuffer: brand.logoBuffer,
      stampBuffer: brand.stampBuffer,
      title: copy.title,
      certificateType: String(award.award_category),
      certificateNumber: String(award.certificate_number || `PREVIEW-${award.id}`),
      verificationCode: String(award.verification_code || 'NOT-YET-ISSUED'),
      recipientName: String(award.student_name),
      registrationNo: String(award.student_reg_no || ''),
      classLabel: String(award.class_name || ''),
      academicPeriod: `${award.term}${award.academic_year_name ? ` • ${award.academic_year_name}` : ''}`,
      bodyText: copy.body,
      issuedDate: String(award.issued_at || new Date().toISOString()).slice(0, 10),
      signatoryName: 'Principal / Vice Principal',
      signatoryTitle: 'Academic Board',
      status: statusNorm,
      revokedReason: String(award.revoked_reason || ''),
      reissueCount: Number(award.reissue_count || 0),
      averageScore: Number(award.weighted_average || 0),
      positionLabel: copy.positionLabel,
      rankingCategory: copy.rankingCategory,
    });

    await db
      .prepare(`UPDATE honour_roll_awards SET download_count = COALESCE(download_count, 0) + 1, last_downloaded_at = datetime('now') WHERE id = ?`)
      .run(id);

    const safeName = `${String(award.award_category).toLowerCase()}_${String(award.student_reg_no || award.id)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${isInline ? 'inline' : 'attachment'}; filename="${safeName}"`);
    res.setHeader('Content-Length', String(pdf.length));
    res.send(pdf);
  }
);
