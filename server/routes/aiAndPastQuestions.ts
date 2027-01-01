import express from 'express';
import multer from 'multer';
import path from 'path';
import { db, logAudit } from '../db.ts';
import {
  authenticate,
  hasUserRole,
  requireSchoolContext,
  wrapRouterAsync,
} from '../security.ts';
import {
  DEFAULT_GEMINI_MODEL,
  generateAiAssistantReply,
  type AiPortalScope,
} from '../services/aiAssistantService.ts';
import {
  deleteCloudObject,
  getCloudObjectByUuid,
  getResolvedGeminiConfig,
  readCloudObjectBuffer,
  uploadCloudObject,
} from '../services/storageService.ts';

export const aiAndPastQuestionsRouter = wrapRouterAsync(express.Router());

const uploadPaper = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const ALLOWED_PAPER_EXTS = new Set([
  'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'png', 'jpg', 'jpeg', 'webp', 'txt',
]);

const EXAM_BODIES = new Set([
  'GCE_OL',
  'GCE_AL',
  'BEPC',
  'PROBATOIRE',
  'BACCALAUREAT',
  'CAP',
  'FSLC',
  'CEP',
  'MOCK',
  'SCHOOL_EXAM',
  'OTHER',
]);

const PAPER_TYPES = new Set([
  'QUESTION_PAPER',
  'MARKING_SCHEME',
  'REVISION_NOTES',
  'MODEL_ANSWER',
]);

function canManagePastQuestions(user: Express.Request['user']): boolean {
  if (!user) return false;
  if (
    hasUserRole(
      user,
      'platform_super_admin',
      'school_owner',
      'school_administrator',
      'principal',
      'vice_principal',
      'head_teacher',
      'exam_officer',
      'hod',
      'academic_coordinator',
      'primary_coordinator',
      'teacher',
      'primary_teacher'
    )
  ) {
    return true;
  }
  const perms = user.permissions || [];
  return perms.includes('*') || perms.includes('academics:manage') || perms.includes('exams:manage') || perms.includes('report_cards:approve');
}

function isStudentOnly(user: Express.Request['user']): boolean {
  if (!user) return false;
  return hasUserRole(user, 'student') && !canManagePastQuestions(user);
}

function isTeacherOrStaffForAi(user: Express.Request['user']): boolean {
  if (!user) return false;
  return hasUserRole(
    user,
    'platform_super_admin',
    'school_owner',
    'school_administrator',
    'principal',
    'vice_principal',
    'head_teacher',
    'exam_officer',
    'hod',
    'academic_coordinator',
    'nursery_coordinator',
    'primary_coordinator',
    'teacher',
    'nursery_teacher',
    'primary_teacher'
  );
}

function getSafeExt(name: string): string {
  const ext = path.extname(name || '').replace(/^\./, '').toLowerCase();
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : '';
}

function isLikelyExamClass(name: string): boolean {
  return /\b(form\s*5|lower\s*sixth|upper\s*sixth|class\s*6|cm2|3[eè]me|premi[eè]re|terminale|year\s*4|year\s*5|year\s*7|cap|bep|bac|exam|grade\s*6|grade\s*12)\b/i.test(
    name || ''
  );
}

async function getStudentClassIds(schoolId: number, userId: number): Promise<number[]> {
  const rows = (await db
    .prepare(`SELECT DISTINCT class_id FROM students WHERE school_id = ? AND user_id = ? AND class_id IS NOT NULL`)
    .all(schoolId, userId)) as Array<{ class_id: number }>;
  return rows.map((r) => Number(r.class_id)).filter((n) => Number.isFinite(n));
}

// =========================================================================
// VP / SCHOOL PAST EXAM QUESTIONS REPOSITORY
// =========================================================================

aiAndPastQuestionsRouter.get(
  '/past-questions/meta',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const schoolId = req.effectiveSchoolId!;
    const [classesRaw, subjects] = await Promise.all([
      db
        .prepare(
          `SELECT c.id, c.name, c.section, c.pathway_type,
                  COALESCE(el.code, 'SECONDARY') AS education_level_code
           FROM classes c
           LEFT JOIN education_levels el ON el.id = c.education_level_id
           WHERE c.school_id = ? AND c.is_active = 1
           ORDER BY c.level_order ASC, c.name ASC`
        )
        .all(schoolId),
      db
        .prepare(`SELECT id, name, code FROM subjects WHERE school_id = ? ORDER BY name ASC`)
        .all(schoolId),
    ]);

    const classes = (classesRaw as Array<Record<string, unknown>>).map((c) => ({
      ...c,
      is_exam_class: isLikelyExamClass(String(c.name || '')),
    }));

    const yearRows = (await db
      .prepare(`SELECT DISTINCT exam_year FROM past_exam_questions WHERE school_id = ? ORDER BY exam_year DESC`)
      .all(schoolId)) as Array<{ exam_year: number }>;

    res.json({
      classes,
      subjects,
      years: yearRows.map((y) => Number(y.exam_year)),
      canManage: canManagePastQuestions(req.user),
    });
  }
);

aiAndPastQuestionsRouter.get(
  '/past-questions',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const schoolId = req.effectiveSchoolId!;
    const studentOnly = isStudentOnly(req.user);

    const conditions: string[] = ['pq.school_id = ?'];
    const params: unknown[] = [schoolId];

    if (studentOnly) {
      conditions.push('pq.is_published = 1');
      const stuClassIds = await getStudentClassIds(schoolId, req.user!.id);
      if (stuClassIds.length > 0) {
        conditions.push(
          `(pq.class_id IS NULL OR pq.class_id IN (${stuClassIds.map(() => '?').join(',')}))`
        );
        params.push(...stuClassIds);
      } else {
        conditions.push('pq.class_id IS NULL');
      }
    }

    if (req.query.classId && Number(req.query.classId) > 0) {
      conditions.push('pq.class_id = ?');
      params.push(Number(req.query.classId));
    }
    if (req.query.subjectId && Number(req.query.subjectId) > 0) {
      conditions.push('pq.subject_id = ?');
      params.push(Number(req.query.subjectId));
    }
    if (req.query.examBody && String(req.query.examBody).trim() !== '' && String(req.query.examBody).toUpperCase() !== 'ALL') {
      conditions.push('UPPER(pq.exam_body) = ?');
      params.push(String(req.query.examBody).trim().toUpperCase());
    }
    if (req.query.paperType && String(req.query.paperType).trim() !== '' && String(req.query.paperType).toUpperCase() !== 'ALL') {
      conditions.push('UPPER(pq.paper_type) = ?');
      params.push(String(req.query.paperType).trim().toUpperCase());
    }
    if (req.query.examYear && Number(req.query.examYear) > 1990) {
      conditions.push('pq.exam_year = ?');
      params.push(Number(req.query.examYear));
    }
    if (req.query.search && String(req.query.search).trim()) {
      const q = `%${String(req.query.search).trim()}%`;
      conditions.push('(LOWER(pq.title) LIKE LOWER(?) OR LOWER(pq.description) LIKE LOWER(?) OR LOWER(pq.original_filename) LIKE LOWER(?))');
      params.push(q, q, q);
    }

    const rows = await db
      .prepare(
        `SELECT pq.*,
                c.name AS class_name,
                sub.name AS subject_name,
                sub.code AS subject_code,
                u.full_name AS uploaded_by_name
         FROM past_exam_questions pq
         LEFT JOIN classes c ON c.id = pq.class_id
         LEFT JOIN subjects sub ON sub.id = pq.subject_id
         LEFT JOIN users u ON u.id = pq.uploaded_by_user_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY pq.exam_year DESC, pq.created_at DESC
         LIMIT 250`
      )
      .all(...params);

    res.json({ pastQuestions: rows, canManage: canManagePastQuestions(req.user) });
  }
);

aiAndPastQuestionsRouter.post(
  '/past-questions',
  authenticate,
  requireSchoolContext,
  uploadPaper.single('file'),
  async (req, res) => {
    if (!canManagePastQuestions(req.user)) {
      res.status(403).json({ error: 'Only the Vice Principal, Principal, Exam Officer, or authorized teachers can upload past questions.' });
      return;
    }
    const schoolId = req.effectiveSchoolId!;
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
      res.status(400).json({ error: 'Please choose a real exam paper file to upload (PDF, Word, image, or text).' });
      return;
    }

    const ext = getSafeExt(file.originalname);
    if (!ext || !ALLOWED_PAPER_EXTS.has(ext)) {
      res.status(400).json({ error: 'Unsupported file format. Please upload PDF, DOC, DOCX, PPT, PPTX, PNG, JPG, WEBP, or TXT.' });
      return;
    }

    const title = String(req.body?.title || path.basename(file.originalname, path.extname(file.originalname))).trim().slice(0, 200);
    if (!title) {
      res.status(400).json({ error: 'Paper title is required.' });
      return;
    }

    const classId = req.body?.classId && Number(req.body.classId) > 0 ? Number(req.body.classId) : null;
    if (classId) {
      const cls = await db.prepare(`SELECT id FROM classes WHERE id = ? AND school_id = ?`).get(classId, schoolId);
      if (!cls) {
        res.status(400).json({ error: 'Selected class does not belong to this school.' });
        return;
      }
    }

    const subjectId = req.body?.subjectId && Number(req.body.subjectId) > 0 ? Number(req.body.subjectId) : null;
    if (subjectId) {
      const sub = await db.prepare(`SELECT id FROM subjects WHERE id = ? AND school_id = ?`).get(subjectId, schoolId);
      if (!sub) {
        res.status(400).json({ error: 'Selected subject does not belong to this school.' });
        return;
      }
    }

    const examBodyRaw = String(req.body?.examBody || 'SCHOOL_EXAM').toUpperCase();
    const examBody = EXAM_BODIES.has(examBodyRaw) ? examBodyRaw : 'OTHER';
    const paperTypeRaw = String(req.body?.paperType || 'QUESTION_PAPER').toUpperCase();
    const paperType = PAPER_TYPES.has(paperTypeRaw) ? paperTypeRaw : 'QUESTION_PAPER';
    const levelRaw = String(req.body?.educationLevelCode || 'SECONDARY').toUpperCase();
    const levelCode = ['NURSERY', 'PRIMARY', 'SECONDARY'].includes(levelRaw) ? levelRaw : 'SECONDARY';
    const examYear = Math.min(2035, Math.max(1990, Number(req.body?.examYear) || new Date().getFullYear()));
    const isPublished = req.body?.isPublished === '0' || req.body?.isPublished === false || req.body?.isPublished === 'false' ? 0 : 1;

    const stored = await uploadCloudObject({
      buffer: file.buffer,
      originalFilename: file.originalname,
      mimeType: file.mimetype || 'application/pdf',
      ext,
      bucket: 'examination-documents',
      schoolId,
      ownerUserId: req.user!.id,
      entityType: 'PAST_EXAM_QUESTION',
      entityId: `${examBody}-${examYear}`,
      accessLevel: 'PRIVATE',
    });

    const created = (await db
      .prepare(
        `INSERT INTO past_exam_questions (
           school_id, class_id, subject_id, education_level_code, exam_body, exam_year,
           paper_type, title, description, original_filename, mime_type, file_ext,
           size_bytes, storage_file_uuid, is_published, uploaded_by_user_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING *`
      )
      .get(
        schoolId,
        classId,
        subjectId,
        levelCode,
        examBody,
        examYear,
        paperType,
        title,
        String(req.body?.description || '').trim().slice(0, 1500),
        file.originalname,
        file.mimetype || 'application/pdf',
        ext,
        file.buffer.length,
        stored.file_uuid,
        isPublished,
        req.user!.id
      )) as Record<string, unknown>;

    await logAudit({
      schoolId,
      actorUserId: req.user!.id,
      entityType: 'past_exam_questions',
      entityId: String(created.id),
      action: 'UPLOAD',
      details: { title, examBody, examYear, paperType, classId, subjectId, filename: file.originalname },
    });

    res.status(201).json({ pastQuestion: created });
  }
);

aiAndPastQuestionsRouter.patch(
  '/past-questions/:id',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    if (!canManagePastQuestions(req.user)) {
      res.status(403).json({ error: 'Only authorized academic staff can update past questions.' });
      return;
    }
    const id = Number(req.params.id);
    const schoolId = req.effectiveSchoolId!;
    const existing = (await db
      .prepare(`SELECT * FROM past_exam_questions WHERE id = ? AND school_id = ?`)
      .get(id, schoolId)) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Past question paper not found.' });
      return;
    }

    const isPublished =
      req.body?.isPublished === undefined
        ? Number(existing.is_published)
        : req.body.isPublished === true || req.body.isPublished === 1 || req.body.isPublished === '1'
          ? 1
          : 0;
    const title = req.body?.title ? String(req.body.title).trim().slice(0, 200) : String(existing.title);
    const description =
      req.body?.description === undefined
        ? String(existing.description || '')
        : String(req.body.description).trim().slice(0, 1500);

    const updated = await db
      .prepare(
        `UPDATE past_exam_questions
         SET title = ?, description = ?, is_published = ?, updated_at = datetime('now')
         WHERE id = ? AND school_id = ?
         RETURNING *`
      )
      .get(title, description, isPublished, id, schoolId);

    res.json({ pastQuestion: updated });
  }
);

aiAndPastQuestionsRouter.delete(
  '/past-questions/:id',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    if (!canManagePastQuestions(req.user)) {
      res.status(403).json({ error: 'Only authorized academic staff can delete past questions.' });
      return;
    }
    const id = Number(req.params.id);
    const schoolId = req.effectiveSchoolId!;
    const existing = (await db
      .prepare(`SELECT * FROM past_exam_questions WHERE id = ? AND school_id = ?`)
      .get(id, schoolId)) as { id: number; storage_file_uuid: string; title: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Past question paper not found.' });
      return;
    }

    if (existing.storage_file_uuid) {
      const obj = await getCloudObjectByUuid(existing.storage_file_uuid);
      if (obj) {
        try {
          await deleteCloudObject(obj);
        } catch {
          // Non-fatal cleanup error; metadata row still removed
        }
      }
    }
    await db.prepare(`DELETE FROM past_exam_questions WHERE id = ? AND school_id = ?`).run(id, schoolId);

    await logAudit({
      schoolId,
      actorUserId: req.user!.id,
      entityType: 'past_exam_questions',
      entityId: String(id),
      action: 'DELETE',
      details: { title: existing.title },
    });

    res.json({ ok: true });
  }
);

aiAndPastQuestionsRouter.get(
  '/past-questions/:id/download',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const id = Number(req.params.id);
    const schoolId = req.effectiveSchoolId!;
    const row = (await db
      .prepare(`SELECT * FROM past_exam_questions WHERE id = ? AND school_id = ?`)
      .get(id, schoolId)) as
      | {
          id: number;
          class_id: number | null;
          is_published: number;
          storage_file_uuid: string;
          original_filename: string;
          mime_type: string;
        }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Past question paper not found.' });
      return;
    }
    if (isStudentOnly(req.user)) {
      if (Number(row.is_published) !== 1) {
        res.status(403).json({ error: 'This paper is not published yet.' });
        return;
      }
      if (row.class_id) {
        const classIds = await getStudentClassIds(schoolId, req.user!.id);
        if (!classIds.includes(Number(row.class_id))) {
          res.status(403).json({ error: 'This past paper belongs to another class.' });
          return;
        }
      }
    }

    const obj = await getCloudObjectByUuid(row.storage_file_uuid);
    if (!obj) {
      res.status(404).json({ error: 'Stored file could not be located.' });
      return;
    }

    const buf = await readCloudObjectBuffer(obj);
    await db
      .prepare(`UPDATE past_exam_questions SET download_count = download_count + 1 WHERE id = ?`)
      .run(row.id);

    const safeName = String(row.original_filename || `past-paper-${row.id}.pdf`).replace(/[^a-zA-Z0-9._ -]/g, '_');
    res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Length', String(buf.length));
    res.send(buf);
  }
);

// =========================================================================
// REAL GEMINI AI ASSISTANTS (STUDENT STUDY TUTOR & TEACHER LESSON PREP)
// =========================================================================

function resolveAuthorizedScope(req: express.Request): AiPortalScope | null {
  const requested = String(req.body?.portalScope || req.query?.portalScope || '').toUpperCase();
  if (requested === 'TEACHER') {
    return isTeacherOrStaffForAi(req.user) ? 'TEACHER' : null;
  }
  if (requested === 'STUDENT') {
    return hasUserRole(req.user!, 'student', 'platform_super_admin') || isTeacherOrStaffForAi(req.user)
      ? 'STUDENT'
      : null;
  }
  return isTeacherOrStaffForAi(req.user) ? 'TEACHER' : 'STUDENT';
}

aiAndPastQuestionsRouter.get(
  '/ai-assistant/status',
  authenticate,
  requireSchoolContext,
  async (_req, res) => {
    const cfg = getResolvedGeminiConfig();
    res.json({
      configured: cfg.configured,
      model: DEFAULT_GEMINI_MODEL,
    });
  }
);

aiAndPastQuestionsRouter.get(
  '/ai-assistant/conversations',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const scope = resolveAuthorizedScope(req);
    if (!scope) {
      res.status(403).json({ error: 'Not authorized for this AI assistant workspace.' });
      return;
    }
    const rows = await db
      .prepare(
        `SELECT id, title, subject_name, class_name, mode_key, language, portal_scope, created_at, updated_at
         FROM ai_assistant_conversations
         WHERE school_id = ? AND user_id = ? AND portal_scope = ?
         ORDER BY updated_at DESC, id DESC
         LIMIT 50`
      )
      .all(req.effectiveSchoolId!, req.user!.id, scope);
    res.json({ conversations: rows });
  }
);

aiAndPastQuestionsRouter.get(
  '/ai-assistant/conversations/:id/messages',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const convId = Number(req.params.id);
    const conv = await db
      .prepare(`SELECT * FROM ai_assistant_conversations WHERE id = ? AND school_id = ? AND user_id = ?`)
      .get(convId, req.effectiveSchoolId!, req.user!.id);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const messages = await db
      .prepare(
        `SELECT id, role, content, model_name, created_at
         FROM ai_assistant_messages
         WHERE conversation_id = ? AND school_id = ? AND user_id = ?
         ORDER BY id ASC`
      )
      .all(convId, req.effectiveSchoolId!, req.user!.id);
    res.json({ conversation: conv, messages });
  }
);

aiAndPastQuestionsRouter.delete(
  '/ai-assistant/conversations/:id',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const convId = Number(req.params.id);
    const del = await db
      .prepare(`DELETE FROM ai_assistant_conversations WHERE id = ? AND school_id = ? AND user_id = ?`)
      .run(convId, req.effectiveSchoolId!, req.user!.id);
    if (!del.changes) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ ok: true });
  }
);

aiAndPastQuestionsRouter.post(
  '/ai-assistant/chat',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const scope = resolveAuthorizedScope(req);
    if (!scope) {
      res.status(403).json({ error: 'You are not authorized to use this AI workspace.' });
      return;
    }
    const schoolId = req.effectiveSchoolId!;
    const userId = req.user!.id;
    const prompt = String(req.body?.message || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Please type a question or prompt first.' });
      return;
    }
    if (prompt.length > 6000) {
      res.status(400).json({ error: 'Please keep your prompt under 6,000 characters.' });
      return;
    }

    const subjectName = String(req.body?.subjectName || '').trim().slice(0, 120);
    const className = String(req.body?.className || '').trim().slice(0, 120);
    const modeKey = String(req.body?.modeKey || 'general').trim().slice(0, 40);
    const language: 'en' | 'fr' = req.body?.language === 'fr' ? 'fr' : 'en';

    let conversationId = req.body?.conversationId ? Number(req.body.conversationId) : 0;
    if (conversationId > 0) {
      const owned = await db
        .prepare(`SELECT id FROM ai_assistant_conversations WHERE id = ? AND school_id = ? AND user_id = ? AND portal_scope = ?`)
        .get(conversationId, schoolId, userId, scope);
      if (!owned) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      await db
        .prepare(
          `UPDATE ai_assistant_conversations
           SET subject_name = ?, class_name = ?, mode_key = ?, language = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(subjectName, className, modeKey, language, conversationId);
    } else {
      const title = prompt.replace(/\s+/g, ' ').slice(0, 72) || 'Study Session';
      const created = (await db
        .prepare(
          `INSERT INTO ai_assistant_conversations (
             school_id, user_id, portal_scope, title, subject_name, class_name, mode_key, language
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           RETURNING id`
        )
        .get(schoolId, userId, scope, title, subjectName, className, modeKey, language)) as { id: number };
      conversationId = Number(created.id);
    }

    const userMsg = await db
      .prepare(
        `INSERT INTO ai_assistant_messages (conversation_id, school_id, user_id, role, content, model_name)
         VALUES (?, ?, ?, 'user', ?, '')
         RETURNING id, role, content, model_name, created_at`
      )
      .get(conversationId, schoolId, userId, prompt);

    try {
      const reply = await generateAiAssistantReply({
        schoolId,
        userId,
        userName: req.user!.full_name,
        portalScope: scope,
        conversationId,
        subjectName,
        className,
        modeKey,
        language,
      });

      const assistantMsg = await db
        .prepare(
          `INSERT INTO ai_assistant_messages (conversation_id, school_id, user_id, role, content, model_name)
           VALUES (?, ?, ?, 'assistant', ?, ?)
           RETURNING id, role, content, model_name, created_at`
        )
        .get(conversationId, schoolId, userId, reply.text, reply.model);

      await db
        .prepare(`UPDATE ai_assistant_conversations SET updated_at = datetime('now') WHERE id = ?`)
        .run(conversationId);

      res.json({
        conversationId,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        model: reply.model,
      });
    } catch (err) {
      const status = (err as { status?: number })?.status || 502;
      res.status(status).json({
        conversationId,
        userMessage: userMsg,
        error: (err as Error).message || 'Could not reach the AI service right now.',
      });
    }
  }
);
