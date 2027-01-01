import crypto from 'crypto';
import { Router } from 'express';
import { db } from '../db.ts';
import {
  DEFAULT_EDUCATION_LEVELS,
  DEFAULT_NURSERY_LEARNING_AREAS,
  DEFAULT_NURSERY_SCALES,
} from '../defaults/educationLevelDefaults.ts';
import {
  authenticate,
  hashPassword,
  requireRoles,
  requireSchoolContext,
  wrapRouterAsync,
} from '../security.ts';
import {
  applyLevelPresetToSchool,
  assertSchoolHasEducationLevel,
  assertUserLevelScope,
  canUserViewMedicalInfo,
  computeWeightedScore,
  decryptSensitiveNote,
  encryptSensitiveNote,
  generateUniqueAdmissionNo,
  getAllEducationLevels,
  getCurrentAcademicYearId,
  getEducationLevelByCode,
  getEffectiveNurseryLearningAreas,
  getEffectiveNurseryScales,
  getEffectivePrimaryWeights,
  getSchoolEducationLevels,
  getStudentAttendanceSummary,
  HttpError,
  safeJsonParse,
} from '../services/educationLevelService.ts';
import { generateNurseryReportPdf, generatePrimaryReportPdf } from '../services/educationReportPdfService.ts';

export const educationLevelsRouter = wrapRouterAsync(Router());

function nowIsoUtc(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function userHasPerm(req: { user?: { role: string; permissions?: string[] } }, perm: string): boolean {
  const role = req.user?.role || '';
  if (['platform_super_admin', 'school_owner', 'principal'].includes(role)) return true;
  const perms = req.user?.permissions || [];
  return perms.includes('*') || perms.includes(perm);
}

function isSchoolAdminOrExec(role: string): boolean {
  return ['platform_super_admin', 'school_owner', 'principal', 'school_administrator', 'head_teacher'].includes(role);
}

function canManageNurseryRole(req: { user?: { role: string; permissions?: string[] } }): boolean {
  const role = req.user?.role || '';
  return (
    isSchoolAdminOrExec(role) ||
    ['nursery_coordinator', 'nursery_teacher', 'vice_principal', 'academic_coordinator', 'teacher'].includes(role) ||
    userHasPerm(req, 'nursery:manage')
  );
}

function canApproveNurseryRole(req: { user?: { role: string; permissions?: string[] } }): boolean {
  const role = req.user?.role || '';
  return (
    isSchoolAdminOrExec(role) ||
    ['nursery_coordinator', 'vice_principal'].includes(role) ||
    userHasPerm(req, 'report_cards:approve')
  );
}

function canManagePrimaryRole(req: { user?: { role: string; permissions?: string[] } }): boolean {
  const role = req.user?.role || '';
  return (
    isSchoolAdminOrExec(role) ||
    ['primary_coordinator', 'primary_teacher', 'vice_principal', 'academic_coordinator', 'exam_officer', 'teacher'].includes(role) ||
    userHasPerm(req, 'primary:manage')
  );
}

function canApprovePrimaryRole(req: { user?: { role: string; permissions?: string[] } }): boolean {
  const role = req.user?.role || '';
  return (
    isSchoolAdminOrExec(role) ||
    ['primary_coordinator', 'vice_principal', 'exam_officer'].includes(role) ||
    userHasPerm(req, 'report_cards:approve') ||
    userHasPerm(req, 'marks:review')
  );
}

function canApprovePromotions(req: { user?: { role: string; permissions?: string[] } }): boolean {
  const role = req.user?.role || '';
  return isSchoolAdminOrExec(role) || ['vice_principal'].includes(role) || userHasPerm(req, 'promotions:approve');
}

async function getSchoolBrandingRow(schoolId: number) {
  const row = (await db
    .prepare(`SELECT name, slogan, address, city, phone, email, default_language, report_language_mode FROM schools WHERE id = ? LIMIT 1`)
    .get(schoolId)) as
    | {
        name: string;
        slogan?: string;
        address?: string;
        city?: string;
        phone?: string;
        email?: string;
        default_language?: string;
        report_language_mode?: string;
      }
    | undefined;
  return row ?? { name: 'KRR GLOBAL School' };
}

async function isParentOfStudent(schoolId: number, userId: number, studentId: number): Promise<boolean> {
  const row = (await db
    .prepare(
      `SELECT s.id FROM students s JOIN parents p ON p.id = s.parent_id WHERE s.id = ? AND s.school_id = ? AND p.user_id = ? LIMIT 1`
    )
    .get(studentId, schoolId, userId)) as { id: number } | undefined;
  return Boolean(row);
}

// =========================================================================
// 1. SUPER ADMIN: EDUCATION LEVELS & GLOBAL CONFIGURATION
// =========================================================================

educationLevelsRouter.get(
  '/super-admin/education-levels',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const levels = await getAllEducationLevels(true);
    const schools = (await db
      .prepare(`SELECT id, name, slug, city, school_type, is_active FROM schools ORDER BY name ASC`)
      .all()) as Array<{ id: number; name: string; slug: string; city: string; school_type: string; is_active: number }>;

    const assignments = (await db
      .prepare(
        `SELECT sel.school_id, sel.education_level_id, sel.is_active, el.code AS level_code,
                sel.naming_scheme, sel.language_mode
         FROM school_education_levels sel
         JOIN education_levels el ON el.id = sel.education_level_id`
      )
      .all()) as Array<{
      school_id: number;
      education_level_id: number;
      is_active: number;
      level_code: string;
      naming_scheme: string;
      language_mode: string;
    }>;

    const learningAreas = await db
      .prepare(`SELECT * FROM nursery_learning_areas WHERE school_id IS NULL ORDER BY sort_order ASC, id ASC`)
      .all();
    const nurseryScales = await db
      .prepare(`SELECT * FROM nursery_assessment_scales WHERE school_id IS NULL ORDER BY score_rank DESC, id ASC`)
      .all();

    res.json({
      levels: levels.map((l) => ({
        ...l,
        admission_requirements: safeJsonParse<string[]>(l.admission_requirements_json, []),
        default_attendance_policy: safeJsonParse<Record<string, unknown>>(l.default_attendance_policy_json, {}),
        default_promotion_policy: safeJsonParse<Record<string, unknown>>(l.default_promotion_policy_json, {}),
        default_timetable_settings: safeJsonParse<Record<string, unknown>>(l.default_timetable_settings_json, {}),
        default_modules: safeJsonParse<string[]>(l.default_modules_json, []),
      })),
      schools: schools.map((s) => ({
        ...s,
        assigned_levels: assignments.filter((a) => Number(a.school_id) === Number(s.id)),
      })),
      nurseryLearningAreas: learningAreas,
      nurseryScales,
    });
  }
);

educationLevelsRouter.post(
  '/super-admin/education-levels',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const nameEn = String(req.body?.name_en || '').trim();
    const nameFr = String(req.body?.name_fr || nameEn).trim();
    if (!code || !nameEn) {
      throw new HttpError(400, 'Education level code and English name are required.');
    }
    const existing = await getEducationLevelByCode(code);
    if (existing) {
      throw new HttpError(409, `Education level with code "${code}" already exists.`);
    }
    const assessmentModel = String(req.body?.assessment_model || 'NUMERIC_WEIGHTED').toUpperCase();
    const usesNumeric = assessmentModel === 'QUALITATIVE' ? 0 : Number(req.body?.uses_numeric_marks ?? 1) ? 1 : 0;
    const usesQual = assessmentModel === 'QUALITATIVE' ? 1 : Number(req.body?.uses_qualitative_indicators ?? 0) ? 1 : 0;
    const ins = await db
      .prepare(
        `INSERT INTO education_levels (
          code, name_en, name_fr, description, sort_order, is_system, is_active,
          default_naming_scheme, uses_numeric_marks, uses_qualitative_indicators,
          assessment_model, min_age, max_age, admission_requirements_json,
          default_attendance_policy_json, default_promotion_policy_json,
          default_timetable_settings_json, default_language_policy,
          default_report_template_code, default_modules_json
        ) VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        nameEn,
        nameFr,
        String(req.body?.description || '').trim(),
        Number(req.body?.sort_order ?? 10),
        String(req.body?.default_naming_scheme || 'STANDARD'),
        usesNumeric,
        usesQual,
        assessmentModel,
        req.body?.min_age !== undefined && req.body?.min_age !== '' ? Number(req.body.min_age) : null,
        req.body?.max_age !== undefined && req.body?.max_age !== '' ? Number(req.body.max_age) : null,
        JSON.stringify(Array.isArray(req.body?.admission_requirements) ? req.body.admission_requirements : []),
        JSON.stringify(req.body?.default_attendance_policy || { mode: 'DAILY', alert_after_absences: 3 }),
        JSON.stringify(req.body?.default_promotion_policy || { require_approval: true, min_average: 10, min_attendance_pct: 75 }),
        JSON.stringify(req.body?.default_timetable_settings || { periods_per_day: 6, period_minutes: 45 }),
        String(req.body?.default_language_policy || 'bilingual'),
        String(req.body?.default_report_template_code || ''),
        JSON.stringify(Array.isArray(req.body?.default_modules) ? req.body.default_modules : [])
      );
    const created = await db.prepare(`SELECT * FROM education_levels WHERE id = ?`).get(Number(ins.lastInsertRowid));
    res.status(201).json({ level: created });
  }
);

educationLevelsRouter.patch(
  '/super-admin/education-levels/:id',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    const existing = (await db.prepare(`SELECT * FROM education_levels WHERE id = ?`).get(id)) as Record<string, unknown> | undefined;
    if (!existing) throw new HttpError(404, 'Education level not found.');

    const nameEn = req.body?.name_en !== undefined ? String(req.body.name_en).trim() : String(existing.name_en);
    const nameFr = req.body?.name_fr !== undefined ? String(req.body.name_fr).trim() : String(existing.name_fr);
    const description = req.body?.description !== undefined ? String(req.body.description).trim() : String(existing.description || '');
    const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : Number(existing.is_active);
    const sortOrder = req.body?.sort_order !== undefined ? Number(req.body.sort_order) : Number(existing.sort_order);
    const defaultNaming =
      req.body?.default_naming_scheme !== undefined
        ? String(req.body.default_naming_scheme)
        : String(existing.default_naming_scheme || 'STANDARD');
    const usesNumeric =
      req.body?.uses_numeric_marks !== undefined ? (req.body.uses_numeric_marks ? 1 : 0) : Number(existing.uses_numeric_marks);
    const usesQual =
      req.body?.uses_qualitative_indicators !== undefined
        ? req.body.uses_qualitative_indicators ? 1 : 0
        : Number(existing.uses_qualitative_indicators);
    const assessmentModel =
      req.body?.assessment_model !== undefined
        ? String(req.body.assessment_model)
        : String(existing.assessment_model || 'NUMERIC_WEIGHTED');
    const minAge =
      req.body?.min_age !== undefined
        ? req.body.min_age === null || req.body.min_age === '' ? null : Number(req.body.min_age)
        : (existing.min_age as number | null);
    const maxAge =
      req.body?.max_age !== undefined
        ? req.body.max_age === null || req.body.max_age === '' ? null : Number(req.body.max_age)
        : (existing.max_age as number | null);
    const admReqsJson =
      req.body?.admission_requirements !== undefined
        ? JSON.stringify(Array.isArray(req.body.admission_requirements) ? req.body.admission_requirements : [])
        : String(existing.admission_requirements_json || '[]');
    const attPolicyJson =
      req.body?.default_attendance_policy !== undefined
        ? JSON.stringify(req.body.default_attendance_policy || {})
        : String(existing.default_attendance_policy_json || '{}');
    const promPolicyJson =
      req.body?.default_promotion_policy !== undefined
        ? JSON.stringify(req.body.default_promotion_policy || {})
        : String(existing.default_promotion_policy_json || '{}');
    const ttSettingsJson =
      req.body?.default_timetable_settings !== undefined
        ? JSON.stringify(req.body.default_timetable_settings || {})
        : String(existing.default_timetable_settings_json || '{}');
    const langPolicy =
      req.body?.default_language_policy !== undefined
        ? String(req.body.default_language_policy)
        : String(existing.default_language_policy || 'bilingual');
    const reportTpl =
      req.body?.default_report_template_code !== undefined
        ? String(req.body.default_report_template_code)
        : String(existing.default_report_template_code || '');
    const modulesJson =
      req.body?.default_modules !== undefined
        ? JSON.stringify(Array.isArray(req.body.default_modules) ? req.body.default_modules : [])
        : String(existing.default_modules_json || '[]');

    await db
      .prepare(
        `UPDATE education_levels
         SET name_en = ?, name_fr = ?, description = ?, is_active = ?, sort_order = ?,
             default_naming_scheme = ?, uses_numeric_marks = ?, uses_qualitative_indicators = ?,
             assessment_model = ?, min_age = ?, max_age = ?, admission_requirements_json = ?,
             default_attendance_policy_json = ?, default_promotion_policy_json = ?,
             default_timetable_settings_json = ?, default_language_policy = ?,
             default_report_template_code = ?, default_modules_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        nameEn,
        nameFr,
        description,
        isActive,
        sortOrder,
        defaultNaming,
        usesNumeric,
        usesQual,
        assessmentModel,
        minAge,
        maxAge,
        admReqsJson,
        attPolicyJson,
        promPolicyJson,
        ttSettingsJson,
        langPolicy,
        reportTpl,
        modulesJson,
        nowIsoUtc(),
        id
      );

    const updated = await db.prepare(`SELECT * FROM education_levels WHERE id = ?`).get(id);
    res.json({ level: updated });
  }
);

educationLevelsRouter.get(
  '/super-admin/education-levels/schools/:schoolId',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.schoolId);
    const levels = await getSchoolEducationLevels(schoolId, false);
    const terms = await db
      .prepare(
        `SELECT t.*, el.code AS level_code FROM education_level_terms t
         JOIN education_levels el ON el.id = t.education_level_id
         WHERE t.school_id = ? ORDER BY el.sort_order ASC, t.sort_order ASC`
      )
      .all(schoolId);
    res.json({
      schoolId,
      assignedLevels: levels.map((l) => ({
        ...l,
        promotion_policy: safeJsonParse<Record<string, unknown>>(l.promotion_policy_json, {}),
        attendance_policy: safeJsonParse<Record<string, unknown>>(l.attendance_policy_json, {}),
        admission_requirements: safeJsonParse<string[]>(l.admission_requirements_json, []),
        timetable_settings: safeJsonParse<Record<string, unknown>>(l.timetable_settings_json, {}),
        fee_policy: safeJsonParse<Record<string, unknown>>(l.fee_policy_json, {}),
        exam_system: safeJsonParse<Record<string, unknown>>(l.exam_system_json, {}),
        enabled_modules: safeJsonParse<string[]>(l.enabled_modules_json, []),
        role_permissions: safeJsonParse<Record<string, unknown>>(l.role_permissions_json, {}),
      })),
      terms,
    });
  }
);

educationLevelsRouter.put(
  '/super-admin/education-levels/schools/:schoolId',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.schoolId);
    const school = await db.prepare(`SELECT id FROM schools WHERE id = ?`).get(schoolId);
    if (!school) throw new HttpError(404, 'School not found.');

    const items = Array.isArray(req.body?.levels) ? req.body.levels : [];
    if (items.length === 0) {
      throw new HttpError(400, 'Provide at least one education level configuration.');
    }

    const updated = nowIsoUtc();
    for (const item of items) {
      const levelId = Number(item.education_level_id);
      if (!Number.isFinite(levelId) || levelId <= 0) continue;
      const isActive = item.is_active ? 1 : 0;
      const existing = (await db
        .prepare(`SELECT id FROM school_education_levels WHERE school_id = ? AND education_level_id = ?`)
        .get(schoolId, levelId)) as { id: number } | undefined;

      const namingScheme = String(item.naming_scheme || '');
      const languageMode = String(item.language_mode || 'bilingual');
      const gradingScaleId = item.grading_scale_id ? Number(item.grading_scale_id) : null;
      const reportTemplateId = item.report_card_template_id ? Number(item.report_card_template_id) : null;
      const promJson = JSON.stringify(item.promotion_policy || {});
      const attJson = JSON.stringify(item.attendance_policy || {});
      const admJson = JSON.stringify(Array.isArray(item.admission_requirements) ? item.admission_requirements : []);
      const ttJson = JSON.stringify(item.timetable_settings || {});
      const feeJson = JSON.stringify(item.fee_policy || {});
      const examJson = JSON.stringify(item.exam_system || {});
      const modJson = JSON.stringify(Array.isArray(item.enabled_modules) ? item.enabled_modules : []);
      const roleJson = JSON.stringify(item.role_permissions || {});

      if (existing) {
        await db
          .prepare(
            `UPDATE school_education_levels
             SET is_active = ?, naming_scheme = ?, grading_scale_id = ?, report_card_template_id = ?,
                 promotion_policy_json = ?, attendance_policy_json = ?, admission_requirements_json = ?,
                 timetable_settings_json = ?, fee_policy_json = ?, exam_system_json = ?,
                 language_mode = ?, enabled_modules_json = ?, role_permissions_json = ?,
                 assigned_by = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(
            isActive,
            namingScheme,
            gradingScaleId,
            reportTemplateId,
            promJson,
            attJson,
            admJson,
            ttJson,
            feeJson,
            examJson,
            languageMode,
            modJson,
            roleJson,
            req.user!.id,
            updated,
            existing.id
          );
      } else {
        await db
          .prepare(
            `INSERT INTO school_education_levels (
              school_id, education_level_id, is_active, naming_scheme, grading_scale_id,
              report_card_template_id, promotion_policy_json, attendance_policy_json,
              admission_requirements_json, timetable_settings_json, fee_policy_json,
              exam_system_json, language_mode, enabled_modules_json, role_permissions_json,
              assigned_by, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            schoolId,
            levelId,
            isActive,
            namingScheme,
            gradingScaleId,
            reportTemplateId,
            promJson,
            attJson,
            admJson,
            ttJson,
            feeJson,
            examJson,
            languageMode,
            modJson,
            roleJson,
            req.user!.id,
            updated
          );
      }
    }

    const levels = await getSchoolEducationLevels(schoolId, false);
    res.json({ ok: true, assignedLevels: levels });
  }
);

educationLevelsRouter.post(
  '/super-admin/education-levels/schools/:schoolId/apply-preset',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.schoolId);
    const levelCode = String(req.body?.levelCode || '').toUpperCase();
    const namingScheme = req.body?.namingScheme ? String(req.body.namingScheme) : undefined;
    const streams = Array.isArray(req.body?.streams) ? req.body.streams.map(String) : undefined;
    const result = await applyLevelPresetToSchool({
      schoolId,
      levelCode,
      namingScheme,
      streams,
      actorUserId: req.user!.id,
    });
    res.json({ ok: true, ...result });
  }
);

educationLevelsRouter.post(
  '/super-admin/education-levels/restore-defaults',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    for (const lvl of DEFAULT_EDUCATION_LEVELS) {
      await db
        .prepare(
          `UPDATE education_levels
           SET default_naming_scheme = ?, default_attendance_policy_json = ?, default_promotion_policy_json = ?,
               default_timetable_settings_json = ?, admission_requirements_json = ?, default_modules_json = ?,
               is_active = 1, updated_at = ?
           WHERE code = ?`
        )
        .run(
          lvl.default_naming_scheme,
          JSON.stringify(lvl.default_attendance_policy),
          JSON.stringify(lvl.default_promotion_policy),
          JSON.stringify(lvl.default_timetable_settings),
          JSON.stringify(lvl.admission_requirements),
          JSON.stringify(lvl.default_modules),
          nowIsoUtc(),
          lvl.code
        );
    }
    const nursery = await getEducationLevelByCode('NURSERY');
    if (nursery) {
      for (const area of DEFAULT_NURSERY_LEARNING_AREAS) {
        const ex = await db
          .prepare(`SELECT id FROM nursery_learning_areas WHERE school_id IS NULL AND code = ? LIMIT 1`)
          .get(area.code);
        if (!ex) {
          await db
            .prepare(
              `INSERT INTO nursery_learning_areas (school_id, education_level_id, code, name_en, name_fr, description, category, sort_order, is_active)
               VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, 1)`
            )
            .run(nursery.id, area.code, area.name_en, area.name_fr, area.description, area.category, area.sort_order);
        }
      }
      for (const sc of DEFAULT_NURSERY_SCALES) {
        const ex = await db
          .prepare(`SELECT id FROM nursery_assessment_scales WHERE school_id IS NULL AND code = ? LIMIT 1`)
          .get(sc.code);
        if (!ex) {
          await db
            .prepare(
              `INSERT INTO nursery_assessment_scales (school_id, code, label_en, label_fr, description, score_rank, color_hex, is_default, is_active)
               VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, 1)`
            )
            .run(sc.code, sc.label_en, sc.label_fr, sc.description, sc.score_rank, sc.color_hex, sc.is_default);
        }
      }
    }
    res.json({ ok: true, message: 'Default Nursery, Primary, and Secondary configurations restored without touching historical student records.' });
  }
);

// =========================================================================
// 2. SCHOOL-LEVEL EDUCATION CONFIGURATION, CLASSES, STUDENTS & FEES
// =========================================================================

educationLevelsRouter.get('/school/education/levels', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levels = await getSchoolEducationLevels(schoolId, true);
  res.json({
    levels: levels.map((l) => ({
      ...l,
      promotion_policy: safeJsonParse<Record<string, unknown>>(l.promotion_policy_json, {}),
      attendance_policy: safeJsonParse<Record<string, unknown>>(l.attendance_policy_json, {}),
      admission_requirements: safeJsonParse<string[]>(l.admission_requirements_json, []),
      timetable_settings: safeJsonParse<Record<string, unknown>>(l.timetable_settings_json, {}),
      fee_policy: safeJsonParse<Record<string, unknown>>(l.fee_policy_json, {}),
      exam_system: safeJsonParse<Record<string, unknown>>(l.exam_system_json, {}),
      enabled_modules: safeJsonParse<string[]>(l.enabled_modules_json, []),
    })),
  });
});

educationLevelsRouter.get('/school/education/terms', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.query.levelCode || '').trim().toUpperCase();
  if (levelCode) {
    const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
    const terms = await db
      .prepare(
        `SELECT t.*, ay.name AS academic_year_name, el.code AS level_code
         FROM education_level_terms t
         JOIN academic_years ay ON ay.id = t.academic_year_id
         JOIN education_levels el ON el.id = t.education_level_id
         WHERE t.school_id = ? AND t.education_level_id = ?
         ORDER BY t.sort_order ASC, t.id ASC`
      )
      .all(schoolId, sel.education_level_id);
    res.json({ terms });
    return;
  }
  const terms = await db
    .prepare(
      `SELECT t.*, ay.name AS academic_year_name, el.code AS level_code
       FROM education_level_terms t
       JOIN academic_years ay ON ay.id = t.academic_year_id
       JOIN education_levels el ON el.id = t.education_level_id
       WHERE t.school_id = ?
       ORDER BY el.sort_order ASC, t.sort_order ASC`
    )
    .all(schoolId);
  res.json({ terms });
});

educationLevelsRouter.post('/school/education/terms', authenticate, requireSchoolContext, async (req, res) => {
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'academics:manage')) {
    throw new HttpError(403, 'Insufficient permissions to configure academic terms.');
  }
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, String(req.body?.levelCode || req.body?.education_level_id || ''));
  const academicYearId = req.body?.academic_year_id ? Number(req.body.academic_year_id) : await getCurrentAcademicYearId(schoolId);
  const code = String(req.body?.code || '').trim().toUpperCase();
  const nameEn = String(req.body?.name_en || '').trim();
  const nameFr = String(req.body?.name_fr || nameEn).trim();
  if (!code || !nameEn) throw new HttpError(400, 'Term code and name are required.');

  const ins = await db
    .prepare(
      `INSERT INTO education_level_terms (
        school_id, academic_year_id, education_level_id, code, name_en, name_fr,
        term_type, start_date, end_date, sort_order, is_current, is_locked
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      academicYearId,
      sel.education_level_id,
      code,
      nameEn,
      nameFr,
      String(req.body?.term_type || 'TERM').toUpperCase(),
      String(req.body?.start_date || ''),
      String(req.body?.end_date || ''),
      Number(req.body?.sort_order ?? 1),
      req.body?.is_current ? 1 : 0,
      req.body?.is_locked ? 1 : 0
    );
  const term = await db.prepare(`SELECT * FROM education_level_terms WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ term });
});

educationLevelsRouter.post('/school/education/apply-preset', authenticate, requireSchoolContext, async (req, res) => {
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'academics:manage')) {
    throw new HttpError(403, 'Insufficient permissions to apply level presets.');
  }
  const schoolId = req.effectiveSchoolId!;
  const result = await applyLevelPresetToSchool({
    schoolId,
    levelCode: String(req.body?.levelCode || '').toUpperCase(),
    namingScheme: req.body?.namingScheme ? String(req.body.namingScheme) : undefined,
    streams: Array.isArray(req.body?.streams) ? req.body.streams.map(String) : undefined,
    actorUserId: req.user!.id,
  });
  res.json({ ok: true, ...result });
});

educationLevelsRouter.get('/school/education/classes', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.query.levelCode || '').trim().toUpperCase();
  if (levelCode) {
    const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
    await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, false);
    const classes = await db
      .prepare(
        `SELECT c.*, el.code AS level_code, el.name_en AS level_name_en,
                u.full_name AS class_teacher_name,
                (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id AND s.school_id = c.school_id AND s.status = 'ACTIVE') AS student_count
         FROM classes c
         LEFT JOIN education_levels el ON el.id = c.education_level_id
         LEFT JOIN users u ON u.id = c.class_teacher_user_id
         WHERE c.school_id = ? AND c.education_level_id = ?
         ORDER BY c.sort_order ASC, c.level_order ASC, c.name ASC, c.section ASC`
      )
      .all(schoolId, sel.education_level_id);
    res.json({ classes });
    return;
  }
  const classes = await db
    .prepare(
      `SELECT c.*, el.code AS level_code, el.name_en AS level_name_en,
              u.full_name AS class_teacher_name,
              (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id AND s.school_id = c.school_id AND s.status = 'ACTIVE') AS student_count
       FROM classes c
       LEFT JOIN education_levels el ON el.id = c.education_level_id
       LEFT JOIN users u ON u.id = c.class_teacher_user_id
       WHERE c.school_id = ?
       ORDER BY COALESCE(el.sort_order, 99) ASC, c.sort_order ASC, c.name ASC`
    )
    .all(schoolId);
  res.json({ classes });
});

educationLevelsRouter.post('/school/education/classes', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.body?.levelCode || '').toUpperCase();
  const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'academics:manage') && !userHasPerm(req, `${levelCode.toLowerCase()}:manage`)) {
    throw new HttpError(403, 'Insufficient permissions to create classes for this education level.');
  }
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, true);

  const name = String(req.body?.name || '').trim();
  const streamLabel = String(req.body?.stream_label || req.body?.stream || '').trim();
  const section = String(req.body?.section || (streamLabel ? `Stream ${streamLabel}` : levelCode === 'NURSERY' ? 'Nursery' : 'Primary')).trim();
  if (!name) throw new HttpError(400, 'Class name is required.');
  const academicYearId = req.body?.academic_year_id ? Number(req.body.academic_year_id) : await getCurrentAcademicYearId(schoolId);

  const ins = await db
    .prepare(
      `INSERT INTO classes (
        school_id, academic_year_id, name, section, level_order, min_promotion_average,
        education_system, pathway_type, name_en, name_fr, stream, stream_label,
        capacity, class_teacher_user_id, admission_eligible, is_active,
        education_level_id, min_age, max_age, sort_order, admission_requirements_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'GENERAL', ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      academicYearId,
      name,
      section,
      Number(req.body?.sort_order ?? req.body?.level_order ?? 1),
      Number(req.body?.min_promotion_average ?? (levelCode === 'NURSERY' ? 0 : 10)),
      String(req.body?.education_system || 'ANGLOPHONE'),
      String(req.body?.name_en || name),
      String(req.body?.name_fr || name),
      streamLabel,
      streamLabel,
      Number(req.body?.capacity ?? (levelCode === 'NURSERY' ? 30 : 45)),
      req.body?.class_teacher_user_id ? Number(req.body.class_teacher_user_id) : null,
      sel.education_level_id,
      req.body?.min_age !== undefined && req.body?.min_age !== '' ? Number(req.body.min_age) : null,
      req.body?.max_age !== undefined && req.body?.max_age !== '' ? Number(req.body.max_age) : null,
      Number(req.body?.sort_order ?? 1),
      JSON.stringify(Array.isArray(req.body?.admission_requirements) ? req.body.admission_requirements : [])
    );
  const created = await db.prepare(`SELECT * FROM classes WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ class: created });
});

educationLevelsRouter.patch('/school/education/classes/:id', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const classId = Number(req.params.id);
  const existing = (await db.prepare(`SELECT * FROM classes WHERE id = ? AND school_id = ?`).get(classId, schoolId)) as Record<string, unknown> | undefined;
  if (!existing) throw new HttpError(404, 'Class not found.');
  if (existing.education_level_id) {
    await assertUserLevelScope(schoolId, req.user!, Number(existing.education_level_id), true);
  }
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'academics:manage') && !userHasPerm(req, 'nursery:manage') && !userHasPerm(req, 'primary:manage')) {
    throw new HttpError(403, 'Insufficient permissions to edit class.');
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : String(existing.name);
  const nameEn = req.body?.name_en !== undefined ? String(req.body.name_en).trim() : String(existing.name_en || name);
  const nameFr = req.body?.name_fr !== undefined ? String(req.body.name_fr).trim() : String(existing.name_fr || name);
  const streamLabel = req.body?.stream_label !== undefined ? String(req.body.stream_label).trim() : String(existing.stream_label || '');
  const section = req.body?.section !== undefined ? String(req.body.section).trim() : String(existing.section || '');
  const sortOrder = req.body?.sort_order !== undefined ? Number(req.body.sort_order) : Number(existing.sort_order || 0);
  const minAge = req.body?.min_age !== undefined ? (req.body.min_age === '' || req.body.min_age === null ? null : Number(req.body.min_age)) : (existing.min_age as number | null);
  const maxAge = req.body?.max_age !== undefined ? (req.body.max_age === '' || req.body.max_age === null ? null : Number(req.body.max_age)) : (existing.max_age as number | null);
  const capacity = req.body?.capacity !== undefined ? Number(req.body.capacity) : Number(existing.capacity || 40);
  const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : Number(existing.is_active ?? 1);
  const classTeacherId =
    req.body?.class_teacher_user_id !== undefined
      ? req.body.class_teacher_user_id ? Number(req.body.class_teacher_user_id) : null
      : (existing.class_teacher_user_id as number | null);
  const admReqsJson =
    req.body?.admission_requirements !== undefined
      ? JSON.stringify(Array.isArray(req.body.admission_requirements) ? req.body.admission_requirements : [])
      : String(existing.admission_requirements_json || '[]');

  await db
    .prepare(
      `UPDATE classes
       SET name = ?, name_en = ?, name_fr = ?, stream = ?, stream_label = ?, section = ?,
           sort_order = ?, level_order = ?, min_age = ?, max_age = ?, capacity = ?,
           is_active = ?, class_teacher_user_id = ?, admission_requirements_json = ?
       WHERE id = ? AND school_id = ?`
    )
    .run(name, nameEn, nameFr, streamLabel, streamLabel, section, sortOrder, sortOrder, minAge, maxAge, capacity, isActive, classTeacherId, admReqsJson, classId, schoolId);

  const updated = await db.prepare(`SELECT * FROM classes WHERE id = ?`).get(classId);
  res.json({ class: updated });
});

educationLevelsRouter.delete('/school/education/classes/:id', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const classId = Number(req.params.id);
  const existing = (await db.prepare(`SELECT * FROM classes WHERE id = ? AND school_id = ?`).get(classId, schoolId)) as Record<string, unknown> | undefined;
  if (!existing) throw new HttpError(404, 'Class not found.');
  if (existing.education_level_id) {
    await assertUserLevelScope(schoolId, req.user!, Number(existing.education_level_id), true);
  }
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'academics:manage') && !userHasPerm(req, 'nursery:manage') && !userHasPerm(req, 'primary:manage')) {
    throw new HttpError(403, 'Insufficient permissions to delete class.');
  }
  const stuCount = Number(
    ((await db.prepare(`SELECT COUNT(*) AS cnt FROM students WHERE school_id = ? AND class_id = ? AND status = 'ACTIVE'`).get(schoolId, classId)) as { cnt: number }).cnt
  );
  if (stuCount > 0) {
    await db.prepare(`UPDATE classes SET is_active = 0 WHERE id = ? AND school_id = ?`).run(classId, schoolId);
    res.json({ ok: true, archived: true, message: `Class has ${stuCount} enrolled learner(s) and was archived instead of deleted.` });
    return;
  }
  await db.prepare(`DELETE FROM classes WHERE id = ? AND school_id = ?`).run(classId, schoolId);
  res.json({ ok: true, deleted: true });
});

educationLevelsRouter.get('/school/education/students', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.query.levelCode || '').trim().toUpperCase();
  const classId = req.query.classId ? Number(req.query.classId) : null;

  let rows: Array<Record<string, unknown>>;
  if (levelCode) {
    const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
    await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, false);
    if (classId) {
      rows = (await db
        .prepare(
          `SELECT s.*, c.name AS class_name, c.section AS class_section, c.stream_label AS class_stream,
                  c.class_teacher_user_id, el.code AS level_code,
                  p.full_name AS parent_name, p.phone AS parent_phone, p.email AS parent_email,
                  ep.nationality AS ext_nationality, ep.residential_address, ep.previous_school AS ext_previous_school,
                  ep.emergency_contacts_json, ep.authorized_collectors_json, ep.medical_allergies_enc,
                  ep.blood_group, ep.special_needs_note_enc, ep.admission_date AS ext_admission_date,
                  ep.enrollment_status
           FROM students s
           LEFT JOIN classes c ON c.id = s.class_id
           LEFT JOIN education_levels el ON el.id = s.education_level_id
           LEFT JOIN parents p ON p.id = s.parent_id
           LEFT JOIN student_extended_profiles ep ON ep.student_id = s.id
           WHERE s.school_id = ? AND s.education_level_id = ? AND s.class_id = ?
           ORDER BY s.full_name ASC`
        )
        .all(schoolId, sel.education_level_id, classId)) as Array<Record<string, unknown>>;
    } else {
      rows = (await db
        .prepare(
          `SELECT s.*, c.name AS class_name, c.section AS class_section, c.stream_label AS class_stream,
                  c.class_teacher_user_id, el.code AS level_code,
                  p.full_name AS parent_name, p.phone AS parent_phone, p.email AS parent_email,
                  ep.nationality AS ext_nationality, ep.residential_address, ep.previous_school AS ext_previous_school,
                  ep.emergency_contacts_json, ep.authorized_collectors_json, ep.medical_allergies_enc,
                  ep.blood_group, ep.special_needs_note_enc, ep.admission_date AS ext_admission_date,
                  ep.enrollment_status
           FROM students s
           LEFT JOIN classes c ON c.id = s.class_id
           LEFT JOIN education_levels el ON el.id = s.education_level_id
           LEFT JOIN parents p ON p.id = s.parent_id
           LEFT JOIN student_extended_profiles ep ON ep.student_id = s.id
           WHERE s.school_id = ? AND s.education_level_id = ?
           ORDER BY s.full_name ASC`
        )
        .all(schoolId, sel.education_level_id)) as Array<Record<string, unknown>>;
    }
  } else {
    rows = (await db
      .prepare(
        `SELECT s.*, c.name AS class_name, c.section AS class_section, c.stream_label AS class_stream,
                c.class_teacher_user_id, el.code AS level_code,
                p.full_name AS parent_name, p.phone AS parent_phone, p.email AS parent_email,
                ep.nationality AS ext_nationality, ep.residential_address, ep.previous_school AS ext_previous_school,
                ep.emergency_contacts_json, ep.authorized_collectors_json, ep.medical_allergies_enc,
                ep.blood_group, ep.special_needs_note_enc, ep.admission_date AS ext_admission_date,
                ep.enrollment_status
         FROM students s
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN education_levels el ON el.id = s.education_level_id
         LEFT JOIN parents p ON p.id = s.parent_id
         LEFT JOIN student_extended_profiles ep ON ep.student_id = s.id
         WHERE s.school_id = ?
         ORDER BY s.full_name ASC`
      )
      .all(schoolId)) as Array<Record<string, unknown>>;
  }

  const sanitized = rows.map((r) => {
    const isAssignedTeacher = Number(r.class_teacher_user_id || 0) === Number(req.user!.id);
    const allowMedical = canUserViewMedicalInfo(req.user!, false, isAssignedTeacher);
    return {
      id: r.id,
      school_id: r.school_id,
      student_reg_no: r.student_reg_no,
      full_name: r.full_name,
      date_of_birth: r.date_of_birth,
      gender: r.gender,
      nationality: r.ext_nationality || r.nationality || '',
      class_id: r.class_id,
      class_name: r.class_name,
      class_section: r.class_section,
      class_stream: r.class_stream,
      academic_year_id: r.academic_year_id,
      education_level_id: r.education_level_id,
      level_code: r.level_code,
      status: r.status,
      enrollment_status: r.enrollment_status || r.status,
      admission_date: r.ext_admission_date || r.admission_date || '',
      previous_school: r.ext_previous_school || r.previous_school || '',
      residential_address: r.residential_address || '',
      parent_id: r.parent_id,
      parent_name: r.parent_name || '',
      parent_phone: r.parent_phone || r.guardian_phone || '',
      parent_email: r.parent_email || '',
      emergency_contacts: safeJsonParse<Array<{ name: string; phone: string; relationship?: string }>>(r.emergency_contacts_json, []),
      authorized_collectors: safeJsonParse<Array<{ name: string; phone: string; relationship?: string; id_ref?: string }>>(r.authorized_collectors_json, []),
      blood_group: allowMedical ? String(r.blood_group || '') : '[RESTRICTED]',
      medical_allergies: allowMedical ? decryptSensitiveNote(String(r.medical_allergies_enc || '')) : '[RESTRICTED]',
      special_needs_note: allowMedical ? decryptSensitiveNote(String(r.special_needs_note_enc || '')) : '[RESTRICTED]',
      medical_restricted: !allowMedical,
    };
  });

  res.json({ students: sanitized });
});

async function registerSingleStudentForLevel(params: {
  schoolId: number;
  levelCode: string;
  actorUserId: number;
  payload: Record<string, unknown>;
}) {
  const { schoolId, levelCode, payload } = params;
  const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
  const fullName = String(payload.full_name || '').trim();
  const classId = Number(payload.class_id);
  const parentName = String(payload.parent_name || 'Parent / Guardian').trim();
  const parentPhone = String(payload.parent_phone || payload.emergency_contact || '').trim();
  const parentEmailRaw = String(payload.parent_email || '').trim().toLowerCase();

  if (!fullName) throw new HttpError(400, 'Student full name is required.');
  if (!Number.isFinite(classId) || classId <= 0) throw new HttpError(400, 'A valid class is required.');

  const cls = (await db
    .prepare(`SELECT id, academic_year_id, education_level_id, stream_label FROM classes WHERE id = ? AND school_id = ? LIMIT 1`)
    .get(classId, schoolId)) as { id: number; academic_year_id: number; education_level_id: number | null; stream_label: string } | undefined;
  if (!cls) throw new HttpError(404, 'Selected class not found for this school.');
  if (cls.education_level_id && Number(cls.education_level_id) !== Number(sel.education_level_id)) {
    throw new HttpError(400, 'Selected class does not belong to the specified education level.');
  }

  const academicYearId = payload.academic_year_id ? Number(payload.academic_year_id) : Number(cls.academic_year_id);

  // Resolve or create parent record
  let parentId: number;
  if (payload.parent_id && Number(payload.parent_id) > 0) {
    const existingParent = (await db
      .prepare(`SELECT id FROM parents WHERE id = ? AND school_id = ? LIMIT 1`)
      .get(Number(payload.parent_id), schoolId)) as { id: number } | undefined;
    if (!existingParent) throw new HttpError(404, 'Selected parent account not found in this school.');
    parentId = Number(existingParent.id);
  } else {
    const safeEmail = parentEmailRaw || `guardian.${crypto.randomBytes(4).toString('hex')}@school.local`;
    const existingUser = (await db
      .prepare(`SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1`)
      .get(safeEmail)) as { id: number } | undefined;

    let userId: number;
    if (existingUser) {
      userId = Number(existingUser.id);
    } else {
      const tempPass = crypto.randomBytes(12).toString('base64url');
      const userIns = await db
        .prepare(
          `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, is_active, must_change_password)
           VALUES (?, ?, ?, ?, ?, 'parent', 'en', 1, 1)`
        )
        .run(schoolId, parentName, safeEmail, parentPhone, hashPassword(tempPass));
      userId = Number(userIns.lastInsertRowid);
    }

    const existingParent = (await db
      .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ? LIMIT 1`)
      .get(schoolId, userId)) as { id: number } | undefined;
    if (existingParent) {
      parentId = Number(existingParent.id);
    } else {
      const pIns = await db
        .prepare(
          `INSERT INTO parents (school_id, user_id, full_name, email, phone, whatsapp_number, address, emergency_contact, verification_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED')`
        )
        .run(
          schoolId,
          userId,
          parentName,
          safeEmail,
          parentPhone,
          parentPhone,
          String(payload.residential_address || ''),
          String(payload.emergency_contact || parentPhone)
        );
      parentId = Number(pIns.lastInsertRowid);
    }
  }

  const regNo = String(payload.student_reg_no || '').trim() || (await generateUniqueAdmissionNo(schoolId, levelCode));
  const admissionDate = String(payload.admission_date || new Date().toISOString().slice(0, 10));

  const stuIns = await db
    .prepare(
      `INSERT INTO students (
        school_id, parent_id, student_reg_no, full_name, date_of_birth, gender, nationality,
        class_id, academic_year_id, status, emergency_contact, admission_date, previous_school,
        guardian_phone, education_level_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      parentId,
      regNo,
      fullName,
      String(payload.date_of_birth || ''),
      String(payload.gender || ''),
      String(payload.nationality || 'Cameroonian'),
      classId,
      academicYearId,
      String(payload.emergency_contact || parentPhone),
      admissionDate,
      String(payload.previous_school || ''),
      parentPhone,
      sel.education_level_id
    );
  const studentId = Number(stuIns.lastInsertRowid);

  await db
    .prepare(
      `INSERT INTO student_extended_profiles (
        school_id, student_id, education_level_id, stream_label, nationality,
        residential_address, previous_school, emergency_contacts_json, authorized_collectors_json,
        medical_allergies_enc, blood_group, special_needs_note_enc, admission_date, enrollment_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      studentId,
      sel.education_level_id,
      String(payload.stream_label || cls.stream_label || ''),
      String(payload.nationality || 'Cameroonian'),
      String(payload.residential_address || ''),
      String(payload.previous_school || ''),
      JSON.stringify(Array.isArray(payload.emergency_contacts) ? payload.emergency_contacts : []),
      JSON.stringify(Array.isArray(payload.authorized_collectors) ? payload.authorized_collectors : []),
      encryptSensitiveNote(String(payload.medical_allergies || '')),
      String(payload.blood_group || ''),
      encryptSensitiveNote(String(payload.special_needs_note || '')),
      admissionDate,
      String(payload.enrollment_status || 'ACTIVE')
    );

  return { studentId, student_reg_no: regNo, parentId };
}

educationLevelsRouter.post('/school/education/students', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.body?.levelCode || '').toUpperCase();
  if (!levelCode) throw new HttpError(400, 'levelCode is required.');
  const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
  if (
    !isSchoolAdminOrExec(req.user!.role) &&
    !userHasPerm(req, 'students:manage') &&
    !userHasPerm(req, `${levelCode.toLowerCase()}:manage`)
  ) {
    throw new HttpError(403, 'Insufficient permissions to register students.');
  }
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, true);

  const created = await registerSingleStudentForLevel({
    schoolId,
    levelCode,
    actorUserId: req.user!.id,
    payload: req.body || {},
  });
  res.status(201).json({ ok: true, ...created });
});

educationLevelsRouter.post('/school/education/students/bulk-import', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.body?.levelCode || '').toUpperCase();
  const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'students:manage')) {
    throw new HttpError(403, 'Insufficient permissions for bulk student import.');
  }
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, true);

  const rows = Array.isArray(req.body?.students) ? req.body.students : [];
  if (rows.length === 0) throw new HttpError(400, 'No student rows provided for import.');
  if (rows.length > 500) throw new HttpError(400, 'Maximum 500 students per bulk import batch.');

  const imported: Array<{ row: number; studentId: number; student_reg_no: string }> = [];
  const errors: Array<{ row: number; error: string }> = [];

  for (let i = 0; i < rows.length; i++) {
    try {
      const r = await registerSingleStudentForLevel({
        schoolId,
        levelCode,
        actorUserId: req.user!.id,
        payload: rows[i] as Record<string, unknown>,
      });
      imported.push({ row: i + 1, studentId: r.studentId, student_reg_no: r.student_reg_no });
    } catch (err) {
      errors.push({ row: i + 1, error: (err as Error).message });
    }
  }
  res.json({ ok: true, importedCount: imported.length, errorCount: errors.length, imported, errors });
});

educationLevelsRouter.patch('/school/education/students/:id/extended-profile', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const studentId = Number(req.params.id);
  const student = (await db
    .prepare(`SELECT id, education_level_id FROM students WHERE id = ? AND school_id = ? LIMIT 1`)
    .get(studentId, schoolId)) as { id: number; education_level_id: number | null } | undefined;
  if (!student) throw new HttpError(404, 'Student not found.');
  if (student.education_level_id) {
    await assertUserLevelScope(schoolId, req.user!, Number(student.education_level_id), true);
  }
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'students:manage') && !userHasPerm(req, 'nursery:manage') && !userHasPerm(req, 'primary:manage')) {
    throw new HttpError(403, 'Insufficient permissions to update student profile.');
  }

  const existing = (await db
    .prepare(`SELECT * FROM student_extended_profiles WHERE student_id = ? AND school_id = ? LIMIT 1`)
    .get(studentId, schoolId)) as Record<string, unknown> | undefined;

  const emergencyJson =
    req.body?.emergency_contacts !== undefined
      ? JSON.stringify(Array.isArray(req.body.emergency_contacts) ? req.body.emergency_contacts : [])
      : String(existing?.emergency_contacts_json || '[]');
  const collectorsJson =
    req.body?.authorized_collectors !== undefined
      ? JSON.stringify(Array.isArray(req.body.authorized_collectors) ? req.body.authorized_collectors : [])
      : String(existing?.authorized_collectors_json || '[]');
  const medicalEnc =
    req.body?.medical_allergies !== undefined
      ? encryptSensitiveNote(String(req.body.medical_allergies || ''))
      : String(existing?.medical_allergies_enc || '');
  const specialEnc =
    req.body?.special_needs_note !== undefined
      ? encryptSensitiveNote(String(req.body.special_needs_note || ''))
      : String(existing?.special_needs_note_enc || '');
  const bloodGroup = req.body?.blood_group !== undefined ? String(req.body.blood_group || '') : String(existing?.blood_group || '');
  const address = req.body?.residential_address !== undefined ? String(req.body.residential_address || '') : String(existing?.residential_address || '');
  const nationality = req.body?.nationality !== undefined ? String(req.body.nationality || '') : String(existing?.nationality || '');
  const prevSchool = req.body?.previous_school !== undefined ? String(req.body.previous_school || '') : String(existing?.previous_school || '');
  const enrollStatus = req.body?.enrollment_status !== undefined ? String(req.body.enrollment_status || 'ACTIVE') : String(existing?.enrollment_status || 'ACTIVE');

  if (existing) {
    await db
      .prepare(
        `UPDATE student_extended_profiles
         SET nationality = ?, residential_address = ?, previous_school = ?, emergency_contacts_json = ?,
             authorized_collectors_json = ?, medical_allergies_enc = ?, blood_group = ?,
             special_needs_note_enc = ?, enrollment_status = ?, updated_at = ?
         WHERE student_id = ? AND school_id = ?`
      )
      .run(nationality, address, prevSchool, emergencyJson, collectorsJson, medicalEnc, bloodGroup, specialEnc, enrollStatus, nowIsoUtc(), studentId, schoolId);
  } else {
    await db
      .prepare(
        `INSERT INTO student_extended_profiles (
          school_id, student_id, education_level_id, nationality, residential_address, previous_school,
          emergency_contacts_json, authorized_collectors_json, medical_allergies_enc, blood_group,
          special_needs_note_enc, enrollment_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(schoolId, studentId, student.education_level_id, nationality, address, prevSchool, emergencyJson, collectorsJson, medicalEnc, bloodGroup, specialEnc, enrollStatus);
  }

  res.json({ ok: true });
});

// Level-scoped Fee Structures
educationLevelsRouter.get('/school/education/fees', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.query.levelCode || '').trim().toUpperCase();
  if (levelCode) {
    const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
    const fees = await db
      .prepare(
        `SELECT f.*, c.name AS class_name, el.code AS level_code, ay.name AS academic_year_name
         FROM fee_structures f
         LEFT JOIN classes c ON c.id = f.class_id
         LEFT JOIN education_levels el ON el.id = f.education_level_id
         LEFT JOIN academic_years ay ON ay.id = f.academic_year_id
         WHERE f.school_id = ? AND f.education_level_id = ?
         ORDER BY f.id DESC`
      )
      .all(schoolId, sel.education_level_id);
    res.json({ fees });
    return;
  }
  const fees = await db
    .prepare(
      `SELECT f.*, c.name AS class_name, el.code AS level_code, ay.name AS academic_year_name
       FROM fee_structures f
       LEFT JOIN classes c ON c.id = f.class_id
       LEFT JOIN education_levels el ON el.id = f.education_level_id
       LEFT JOIN academic_years ay ON ay.id = f.academic_year_id
       WHERE f.school_id = ?
       ORDER BY COALESCE(el.sort_order, 99) ASC, f.id DESC`
    )
    .all(schoolId);
  res.json({ fees });
});

educationLevelsRouter.post('/school/education/fees', authenticate, requireSchoolContext, async (req, res) => {
  if (!isSchoolAdminOrExec(req.user!.role) && !['bursar', 'accountant'].includes(req.user!.role) && !userHasPerm(req, 'finance:configure')) {
    throw new HttpError(403, 'Only authorized finance officers or administrators can configure fees.');
  }
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, String(req.body?.levelCode || ''));
  const academicYearId = req.body?.academic_year_id ? Number(req.body.academic_year_id) : await getCurrentAcademicYearId(schoolId);
  const title = String(req.body?.title || '').trim();
  const amount = Number(req.body?.amount);
  const category = String(req.body?.fee_category || req.body?.category || 'TUITION').toUpperCase();
  const dueDate = String(req.body?.due_date || new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10));
  if (!title || !Number.isFinite(amount) || amount < 0) {
    throw new HttpError(400, 'Fee title and a valid non-negative amount are required.');
  }
  const ins = await db
    .prepare(
      `INSERT INTO fee_structures (
        school_id, academic_year_id, class_id, category, fee_category, title, amount,
        currency, due_date, is_mandatory, description, is_active, education_level_id, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(
      schoolId,
      academicYearId,
      req.body?.class_id ? Number(req.body.class_id) : null,
      category,
      category,
      title,
      amount,
      String(req.body?.currency || 'XAF').toUpperCase(),
      dueDate,
      req.body?.is_mandatory === false ? 0 : 1,
      String(req.body?.description || ''),
      sel.education_level_id,
      req.user!.id
    );
  const fee = await db.prepare(`SELECT * FROM fee_structures WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ fee });
});

// Role / Staff Education Level Scopes (backend-enforced access control)
educationLevelsRouter.get('/school/education/role-scopes', authenticate, requireSchoolContext, async (req, res) => {
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'rbac:manage')) {
    throw new HttpError(403, 'Insufficient permissions to view role education-level scopes.');
  }
  const scopes = await db
    .prepare(
      `SELECT rs.*, u.full_name AS user_name, u.email AS user_email, el.code AS level_code,
              el.name_en AS level_name_en, c.name AS class_name
       FROM role_education_level_scopes rs
       LEFT JOIN users u ON u.id = rs.user_id
       JOIN education_levels el ON el.id = rs.education_level_id
       LEFT JOIN classes c ON c.id = rs.class_id
       WHERE rs.school_id = ?
       ORDER BY rs.id DESC`
    )
    .all(req.effectiveSchoolId!);
  res.json({ scopes });
});

educationLevelsRouter.post('/school/education/role-scopes', authenticate, requireSchoolContext, async (req, res) => {
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'rbac:manage')) {
    throw new HttpError(403, 'Insufficient permissions to configure role education-level scopes.');
  }
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, String(req.body?.levelCode || req.body?.education_level_id || ''));
  const ins = await db
    .prepare(
      `INSERT INTO role_education_level_scopes (
        school_id, user_id, role_code, education_level_id, class_id, department_id, can_manage, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      req.body?.user_id ? Number(req.body.user_id) : null,
      String(req.body?.role_code || ''),
      sel.education_level_id,
      req.body?.class_id ? Number(req.body.class_id) : null,
      req.body?.department_id ? Number(req.body.department_id) : null,
      req.body?.can_manage ? 1 : 0,
      req.user!.id
    );
  const scope = await db.prepare(`SELECT * FROM role_education_level_scopes WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ scope });
});

educationLevelsRouter.delete('/school/education/role-scopes/:id', authenticate, requireSchoolContext, async (req, res) => {
  if (!isSchoolAdminOrExec(req.user!.role) && !userHasPerm(req, 'rbac:manage')) {
    throw new HttpError(403, 'Insufficient permissions to delete role scope.');
  }
  await db
    .prepare(`DELETE FROM role_education_level_scopes WHERE id = ? AND school_id = ?`)
    .run(Number(req.params.id), req.effectiveSchoolId!);
  res.json({ ok: true });
});

// =========================================================================
// 3. NURSERY SCHOOL MANAGEMENT MODULE
// =========================================================================

educationLevelsRouter.get('/school/education/nursery/learning-areas', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  const learningAreas = await getEffectiveNurseryLearningAreas(schoolId);
  res.json({ learningAreas });
});

educationLevelsRouter.post('/school/education/nursery/learning-areas', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  if (!canManageNurseryRole(req)) throw new HttpError(403, 'Insufficient permissions to manage Nursery learning areas.');
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_') || `LA_${Date.now()}`;
  const nameEn = String(req.body?.name_en || '').trim();
  const nameFr = String(req.body?.name_fr || nameEn).trim();
  if (!nameEn) throw new HttpError(400, 'Learning area name is required.');
  const ins = await db
    .prepare(
      `INSERT INTO nursery_learning_areas (school_id, education_level_id, code, name_en, name_fr, description, category, sort_order, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(schoolId, sel.education_level_id, code, nameEn, nameFr, String(req.body?.description || ''), String(req.body?.category || 'DEVELOPMENT'), Number(req.body?.sort_order ?? 20));
  const area = await db.prepare(`SELECT * FROM nursery_learning_areas WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ learningArea: area });
});

educationLevelsRouter.patch('/school/education/nursery/learning-areas/:id', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  if (!canManageNurseryRole(req)) throw new HttpError(403, 'Insufficient permissions to edit Nursery learning areas.');
  const id = Number(req.params.id);
  const existing = (await db.prepare(`SELECT * FROM nursery_learning_areas WHERE id = ? AND school_id = ?`).get(id, schoolId)) as Record<string, unknown> | undefined;
  if (!existing) throw new HttpError(404, 'Learning area not found.');
  const nameEn = req.body?.name_en !== undefined ? String(req.body.name_en).trim() : String(existing.name_en);
  const nameFr = req.body?.name_fr !== undefined ? String(req.body.name_fr).trim() : String(existing.name_fr);
  const category = req.body?.category !== undefined ? String(req.body.category).trim() : String(existing.category);
  const description = req.body?.description !== undefined ? String(req.body.description).trim() : String(existing.description || '');
  if (!nameEn) throw new HttpError(400, 'Learning area name is required.');
  await db
    .prepare(`UPDATE nursery_learning_areas SET name_en = ?, name_fr = ?, category = ?, description = ? WHERE id = ? AND school_id = ?`)
    .run(nameEn, nameFr, category, description, id, schoolId);
  const updated = await db.prepare(`SELECT * FROM nursery_learning_areas WHERE id = ?`).get(id);
  res.json({ learningArea: updated });
});

educationLevelsRouter.delete('/school/education/nursery/learning-areas/:id', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  if (!canManageNurseryRole(req)) throw new HttpError(403, 'Insufficient permissions to delete Nursery learning areas.');
  const id = Number(req.params.id);
  const existing = (await db.prepare(`SELECT id FROM nursery_learning_areas WHERE id = ? AND school_id = ?`).get(id, schoolId)) as { id: number } | undefined;
  if (!existing) throw new HttpError(404, 'Learning area not found.');
  const used = Number(((await db.prepare(`SELECT COUNT(*) AS cnt FROM nursery_assessments WHERE school_id = ? AND learning_area_id = ?`).get(schoolId, id)) as { cnt: number }).cnt);
  if (used > 0) {
    await db.prepare(`UPDATE nursery_learning_areas SET is_active = 0 WHERE id = ? AND school_id = ?`).run(id, schoolId);
    res.json({ ok: true, archived: true });
    return;
  }
  await db.prepare(`DELETE FROM nursery_learning_areas WHERE id = ? AND school_id = ?`).run(id, schoolId);
  res.json({ ok: true, deleted: true });
});

educationLevelsRouter.get('/school/education/nursery/scales', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  const scales = await getEffectiveNurseryScales(schoolId);
  res.json({ scales });
});

educationLevelsRouter.post('/school/education/nursery/scales', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  if (!isSchoolAdminOrExec(req.user!.role) && req.user!.role !== 'nursery_coordinator') {
    throw new HttpError(403, 'Only administrators or Nursery coordinators can configure assessment scales.');
  }
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const labelEn = String(req.body?.label_en || '').trim();
  const labelFr = String(req.body?.label_fr || labelEn).trim();
  if (!code || !labelEn) throw new HttpError(400, 'Scale code and label are required.');
  const ins = await db
    .prepare(
      `INSERT INTO nursery_assessment_scales (school_id, code, label_en, label_fr, description, score_rank, color_hex, is_default, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1)`
    )
    .run(schoolId, code, labelEn, labelFr, String(req.body?.description || ''), Number(req.body?.score_rank ?? 3), String(req.body?.color_hex || '#2563EB'));
  const scale = await db.prepare(`SELECT * FROM nursery_assessment_scales WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ scale });
});

educationLevelsRouter.get('/school/education/nursery/attendance', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, false);
  const classId = Number(req.query.classId);
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  if (!Number.isFinite(classId) || classId <= 0) throw new HttpError(400, 'classId is required.');

  const records = await db
    .prepare(
      `SELECT a.*, s.full_name AS student_name, s.student_reg_no
       FROM attendance a
       JOIN students s ON s.id = a.student_id
       WHERE a.school_id = ? AND a.class_id = ? AND a.attendance_date = ?
       ORDER BY s.full_name ASC`
    )
    .all(schoolId, classId, date);
  res.json({ date, classId, records });
});

educationLevelsRouter.post('/school/education/nursery/attendance', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  if (!canManageNurseryRole(req)) throw new HttpError(403, 'Insufficient permissions to record Nursery attendance.');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, true);

  const classId = Number(req.body?.class_id);
  const date = String(req.body?.attendance_date || new Date().toISOString().slice(0, 10));
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  if (!Number.isFinite(classId) || classId <= 0 || entries.length === 0) throw new HttpError(400, 'class_id and entries are required.');
  const academicYearId = await getCurrentAcademicYearId(schoolId);
  let savedCount = 0;

  for (const e of entries) {
    const studentId = Number(e.student_id);
    const status = String(e.status || 'PRESENT').toUpperCase();
    if (!Number.isFinite(studentId) || studentId <= 0 || !['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(status)) continue;
    const note = String(e.note || '').trim();
    const existing = (await db
      .prepare(`SELECT id FROM attendance WHERE school_id = ? AND student_id = ? AND attendance_date = ? LIMIT 1`)
      .get(schoolId, studentId, date)) as { id: number } | undefined;
    if (existing) {
      await db
        .prepare(`UPDATE attendance SET status = ?, note = ?, recorded_by = ? WHERE id = ?`)
        .run(status, note, req.user!.id, existing.id);
    } else {
      await db
        .prepare(
          `INSERT INTO attendance (school_id, student_id, class_id, academic_year_id, attendance_date, status, note, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(schoolId, studentId, classId, academicYearId, date, status, note, req.user!.id);
    }
    savedCount++;
  }
  res.json({ ok: true, count: savedCount });
});

educationLevelsRouter.get('/school/education/nursery/collection-logs', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, false);
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const logs = await db
    .prepare(
      `SELECT l.*, s.full_name AS student_name, s.student_reg_no, c.name AS class_name
       FROM nursery_collection_logs l
       JOIN students s ON s.id = l.student_id
       JOIN classes c ON c.id = l.class_id
       WHERE l.school_id = ? AND l.attendance_date = ?
       ORDER BY l.created_at DESC`
    )
    .all(schoolId, date);
  res.json({ date, logs });
});

educationLevelsRouter.post('/school/education/nursery/collection-logs', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  if (!canManageNurseryRole(req) && req.user!.role !== 'security_personnel') {
    throw new HttpError(403, 'Insufficient permissions to record Nursery check-in/out logs.');
  }
  const studentId = Number(req.body?.student_id);
  const student = (await db
    .prepare(`SELECT id, class_id FROM students WHERE id = ? AND school_id = ? LIMIT 1`)
    .get(studentId, schoolId)) as { id: number; class_id: number } | undefined;
  if (!student) throw new HttpError(404, 'Nursery learner not found.');
  const date = String(req.body?.attendance_date || new Date().toISOString().slice(0, 10));
  const ins = await db
    .prepare(
      `INSERT INTO nursery_collection_logs (
        school_id, student_id, class_id, attendance_date, check_in_at, check_out_at,
        dropped_by_name, collected_by_name, authorized_person_ref, relationship,
        verified_id_check, notes, recorded_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      studentId,
      Number(req.body?.class_id || student.class_id),
      date,
      String(req.body?.check_in_at || ''),
      String(req.body?.check_out_at || ''),
      String(req.body?.dropped_by_name || ''),
      String(req.body?.collected_by_name || ''),
      String(req.body?.authorized_person_ref || ''),
      String(req.body?.relationship || ''),
      req.body?.verified_id_check ? 1 : 0,
      String(req.body?.notes || ''),
      req.user!.id
    );
  const log = await db.prepare(`SELECT * FROM nursery_collection_logs WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ log });
});

educationLevelsRouter.get('/school/education/nursery/assessments', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, false);
  const studentId = Number(req.query.studentId);
  const termLabel = String(req.query.termLabel || 'Term 1');
  if (!Number.isFinite(studentId) || studentId <= 0) throw new HttpError(400, 'studentId is required.');

  const academicYearId = req.query.academicYearId ? Number(req.query.academicYearId) : await getCurrentAcademicYearId(schoolId);
  const rows = await db
    .prepare(
      `SELECT na.*, la.name_en AS area_name_en, la.name_fr AS area_name_fr, la.category, sc.color_hex
       FROM nursery_assessments na
       JOIN nursery_learning_areas la ON la.id = na.learning_area_id
       LEFT JOIN nursery_assessment_scales sc ON sc.id = na.scale_id
       WHERE na.school_id = ? AND na.student_id = ? AND na.academic_year_id = ? AND na.term_label = ?
       ORDER BY la.sort_order ASC`
    )
    .all(schoolId, studentId, academicYearId, termLabel);
  res.json({ assessments: rows, termLabel, academicYearId });
});

educationLevelsRouter.post('/school/education/nursery/assessments', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  if (!canManageNurseryRole(req)) throw new HttpError(403, 'Insufficient permissions to record Nursery assessments.');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, true);

  const studentId = Number(req.body?.student_id);
  const termLabel = String(req.body?.term_label || 'Term 1').trim();
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!studentId || items.length === 0) throw new HttpError(400, 'student_id and qualitative assessment items are required.');

  const student = (await db
    .prepare(`SELECT id, class_id, academic_year_id FROM students WHERE id = ? AND school_id = ? LIMIT 1`)
    .get(studentId, schoolId)) as { id: number; class_id: number; academic_year_id: number } | undefined;
  if (!student) throw new HttpError(404, 'Nursery learner not found.');

  const scales = (await getEffectiveNurseryScales(schoolId)) as Array<{ id: number; code: string; label_en: string; label_fr: string }>;
  const scaleByCode = new Map(scales.map((s) => [s.code.toUpperCase(), s]));
  const status = String(req.body?.status || 'DRAFT').toUpperCase() === 'SUBMITTED' ? 'SUBMITTED' : 'DRAFT';
  const updated = nowIsoUtc();

  for (const item of items) {
    const learningAreaId = Number(item.learning_area_id);
    const indicatorCode = String(item.indicator_code || '').toUpperCase();
    const scale = scaleByCode.get(indicatorCode);
    if (!learningAreaId || !indicatorCode) continue;

    const existing = (await db
      .prepare(
        `SELECT id, status FROM nursery_assessments
         WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term_label = ? AND learning_area_id = ? LIMIT 1`
      )
      .get(schoolId, studentId, student.academic_year_id, termLabel, learningAreaId)) as { id: number; status: string } | undefined;

    if (existing) {
      if (existing.status === 'APPROVED' && !canApproveNurseryRole(req)) {
        throw new HttpError(403, 'Approved Nursery assessments are locked and cannot be overwritten without Head Teacher approval.');
      }
      await db
        .prepare(
          `UPDATE nursery_assessments
           SET scale_id = ?, indicator_code = ?, indicator_label_en = ?, indicator_label_fr = ?,
               teacher_comment = ?, status = ?, assessed_by = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          scale ? Number(scale.id) : null,
          indicatorCode,
          scale?.label_en || indicatorCode,
          scale?.label_fr || indicatorCode,
          String(item.teacher_comment || '').trim(),
          status,
          req.user!.id,
          updated,
          existing.id
        );
    } else {
      await db
        .prepare(
          `INSERT INTO nursery_assessments (
            school_id, student_id, class_id, academic_year_id, term_label,
            learning_area_id, scale_id, indicator_code, indicator_label_en,
            indicator_label_fr, teacher_comment, status, assessed_by, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          schoolId,
          studentId,
          student.class_id,
          student.academic_year_id,
          termLabel,
          learningAreaId,
          scale ? Number(scale.id) : null,
          indicatorCode,
          scale?.label_en || indicatorCode,
          scale?.label_fr || indicatorCode,
          String(item.teacher_comment || '').trim(),
          status,
          req.user!.id,
          updated
        );
    }
  }
  res.json({ ok: true, count: items.length, status });
});

educationLevelsRouter.post('/school/education/nursery/assessments/approve', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  if (!canApproveNurseryRole(req)) {
    throw new HttpError(403, 'Only Head Teacher, Nursery Coordinator, or Principal can approve Nursery assessments.');
  }
  const studentId = Number(req.body?.student_id);
  const termLabel = String(req.body?.term_label || 'Term 1');
  const academicYearId = req.body?.academic_year_id ? Number(req.body.academic_year_id) : await getCurrentAcademicYearId(schoolId);
  await db
    .prepare(
      `UPDATE nursery_assessments
       SET status = 'APPROVED', approved_by = ?, approved_at = ?, updated_at = ?
       WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term_label = ?`
    )
    .run(req.user!.id, nowIsoUtc(), nowIsoUtc(), schoolId, studentId, academicYearId, termLabel);
  res.json({ ok: true });
});

educationLevelsRouter.get('/school/education/nursery/report-cards', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  const rows = await db
    .prepare(
      `SELECT rc.*, s.full_name AS student_name, s.student_reg_no, c.name AS class_name, ay.name AS academic_year_name
       FROM nursery_report_cards rc
       JOIN students s ON s.id = rc.student_id
       JOIN classes c ON c.id = rc.class_id
       JOIN academic_years ay ON ay.id = rc.academic_year_id
       WHERE rc.school_id = ?
       ORDER BY rc.issued_at DESC`
    )
    .all(schoolId);
  res.json({ reportCards: rows });
});

educationLevelsRouter.post('/school/education/nursery/report-cards/generate', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'NURSERY');
  if (!canManageNurseryRole(req)) throw new HttpError(403, 'Insufficient permissions to generate Nursery report cards.');

  const studentId = Number(req.body?.student_id);
  const termLabel = String(req.body?.term_label || 'Term 1').trim();
  const student = (await db
    .prepare(`SELECT s.*, c.name AS class_name, ay.name AS academic_year_name FROM students s JOIN classes c ON c.id = s.class_id JOIN academic_years ay ON ay.id = s.academic_year_id WHERE s.id = ? AND s.school_id = ? LIMIT 1`)
    .get(studentId, schoolId)) as { id: number; class_id: number; academic_year_id: number; full_name: string } | undefined;
  if (!student) throw new HttpError(404, 'Nursery learner not found.');

  const assessments = (await db
    .prepare(
      `SELECT na.indicator_code, na.indicator_label_en, na.indicator_label_fr, na.teacher_comment,
              la.name_en, la.name_fr, la.category, sc.color_hex
       FROM nursery_assessments na
       JOIN nursery_learning_areas la ON la.id = na.learning_area_id
       LEFT JOIN nursery_assessment_scales sc ON sc.id = na.scale_id
       WHERE na.school_id = ? AND na.student_id = ? AND na.academic_year_id = ? AND na.term_label = ?
       ORDER BY la.sort_order ASC`
    )
    .all(schoolId, studentId, student.academic_year_id, termLabel)) as Array<Record<string, unknown>>;

  const attendance = await getStudentAttendanceSummary(schoolId, studentId);
  const verificationCode = `NUR-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

  const ins = await db
    .prepare(
      `INSERT INTO nursery_report_cards (
        school_id, student_id, class_id, academic_year_id, term_label,
        attendance_summary_json, items_snapshot_json, teacher_comment, head_teacher_comment,
        teacher_signature_name, head_teacher_signature_name, status, verification_code, issued_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?)`
    )
    .run(
      schoolId,
      studentId,
      student.class_id,
      student.academic_year_id,
      termLabel,
      JSON.stringify(attendance),
      JSON.stringify(assessments),
      String(req.body?.teacher_comment || ''),
      String(req.body?.head_teacher_comment || ''),
      String(req.body?.teacher_signature_name || req.user!.full_name),
      String(req.body?.head_teacher_signature_name || ''),
      verificationCode,
      req.user!.id
    );
  const rc = await db.prepare(`SELECT * FROM nursery_report_cards WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ reportCard: rc });
});

educationLevelsRouter.get('/school/education/nursery/report-cards/:id/pdf', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const rcId = Number(req.params.id);
  const rc = (await db
    .prepare(
      `SELECT rc.*, s.full_name, s.student_reg_no, s.date_of_birth, s.gender, c.name AS class_name, ay.name AS academic_year_name
       FROM nursery_report_cards rc
       JOIN students s ON s.id = rc.student_id
       JOIN classes c ON c.id = rc.class_id
       JOIN academic_years ay ON ay.id = rc.academic_year_id
       WHERE rc.id = ? AND rc.school_id = ? LIMIT 1`
    )
    .get(rcId, schoolId)) as Record<string, unknown> | undefined;
  if (!rc) throw new HttpError(404, 'Nursery report card not found.');

  if (req.user!.role === 'parent') {
    const owns = await isParentOfStudent(schoolId, req.user!.id, Number(rc.student_id));
    if (!owns) throw new HttpError(403, 'Access denied to this student report card.');
  }

  const school = await getSchoolBrandingRow(schoolId);
  const langParam = String(req.query.lang || school.report_language_mode || 'bilingual');
  const language: 'en' | 'fr' | 'bilingual' = langParam === 'fr' ? 'fr' : langParam === 'en' ? 'en' : 'bilingual';

  const pdfBuf = await generateNurseryReportPdf({
    school,
    student: {
      full_name: String(rc.full_name),
      student_reg_no: String(rc.student_reg_no),
      date_of_birth: String(rc.date_of_birth || ''),
      gender: String(rc.gender || ''),
      class_name: String(rc.class_name),
    },
    academicYear: String(rc.academic_year_name),
    termLabel: String(rc.term_label),
    verificationCode: String(rc.verification_code),
    issuedAt: String(rc.issued_at),
    language,
    attendance: safeJsonParse(String(rc.attendance_summary_json || '{}'), { total: 0, present: 0, absent: 0, late: 0, excused: 0, ratePct: 100 }),
    items: safeJsonParse(String(rc.items_snapshot_json || '[]'), []),
    teacherComment: String(rc.teacher_comment || ''),
    headTeacherComment: String(rc.head_teacher_comment || ''),
    teacherSignatureName: String(rc.teacher_signature_name || ''),
    headTeacherSignatureName: String(rc.head_teacher_signature_name || ''),
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="nursery-report-${String(rc.student_reg_no)}.pdf"`);
  res.send(pdfBuf);
});

// =========================================================================
// 4. PRIMARY SCHOOL MANAGEMENT MODULE
// =========================================================================

educationLevelsRouter.get('/school/education/primary/subjects', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  const subjects = await db
    .prepare(
      `SELECT * FROM subjects WHERE school_id = ? AND education_level_id = ? ORDER BY sort_order ASC, name ASC`
    )
    .all(schoolId, sel.education_level_id);
  res.json({ subjects });
});

educationLevelsRouter.post('/school/education/primary/subjects', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canManagePrimaryRole(req)) throw new HttpError(403, 'Insufficient permissions to manage Primary subjects.');
  const nameEn = String(req.body?.name_en || req.body?.name || '').trim();
  const nameFr = String(req.body?.name_fr || nameEn).trim();
  const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_') || `PRI_${Date.now()}`;
  if (!nameEn) throw new HttpError(400, 'Subject name is required.');
  const ins = await db
    .prepare(
      `INSERT INTO subjects (
        school_id, name, code, coefficient, name_en, name_fr, subject_type,
        department, default_has_practical, is_active, education_level_id, category, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Primary', 0, 1, ?, ?, ?)`
    )
    .run(
      schoolId,
      nameEn,
      code,
      Number(req.body?.coefficient ?? 1),
      nameEn,
      nameFr,
      String(req.body?.subject_type || 'CORE'),
      sel.education_level_id,
      String(req.body?.category || 'CORE'),
      Number(req.body?.sort_order ?? 20)
    );
  const subject = await db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ subject });
});

educationLevelsRouter.patch('/school/education/primary/subjects/:id', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canManagePrimaryRole(req)) throw new HttpError(403, 'Insufficient permissions to edit Primary subjects.');
  const id = Number(req.params.id);
  const existing = (await db.prepare(`SELECT * FROM subjects WHERE id = ? AND school_id = ?`).get(id, schoolId)) as Record<string, unknown> | undefined;
  if (!existing) throw new HttpError(404, 'Primary subject not found.');
  const nameEn = req.body?.name_en !== undefined ? String(req.body.name_en).trim() : String(existing.name_en || existing.name);
  const nameFr = req.body?.name_fr !== undefined ? String(req.body.name_fr).trim() : String(existing.name_fr || nameEn);
  const code = req.body?.code !== undefined ? String(req.body.code).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_') : String(existing.code || '');
  const coeff = req.body?.coefficient !== undefined ? Number(req.body.coefficient) : Number(existing.coefficient ?? 1);
  if (!nameEn) throw new HttpError(400, 'Subject name is required.');
  await db
    .prepare(`UPDATE subjects SET name = ?, name_en = ?, name_fr = ?, code = ?, coefficient = ? WHERE id = ? AND school_id = ?`)
    .run(nameEn, nameEn, nameFr, code, coeff, id, schoolId);
  const updated = await db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id);
  res.json({ subject: updated });
});

educationLevelsRouter.delete('/school/education/primary/subjects/:id', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canManagePrimaryRole(req)) throw new HttpError(403, 'Insufficient permissions to delete Primary subjects.');
  const id = Number(req.params.id);
  const existing = (await db.prepare(`SELECT id FROM subjects WHERE id = ? AND school_id = ?`).get(id, schoolId)) as { id: number } | undefined;
  if (!existing) throw new HttpError(404, 'Primary subject not found.');
  const used = Number(((await db.prepare(`SELECT COUNT(*) AS cnt FROM academic_results WHERE school_id = ? AND subject_id = ?`).get(schoolId, id)) as { cnt: number }).cnt);
  if (used > 0) {
    await db.prepare(`UPDATE subjects SET is_active = 0 WHERE id = ? AND school_id = ?`).run(id, schoolId);
    res.json({ ok: true, archived: true });
    return;
  }
  await db.prepare(`DELETE FROM subjects WHERE id = ? AND school_id = ?`).run(id, schoolId);
  res.json({ ok: true, deleted: true });
});

educationLevelsRouter.get('/school/education/primary/attendance', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, false);
  const classId = Number(req.query.classId);
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  if (!Number.isFinite(classId) || classId <= 0) throw new HttpError(400, 'classId is required.');
  const records = await db
    .prepare(
      `SELECT a.*, s.full_name AS student_name, s.student_reg_no
       FROM attendance a
       JOIN students s ON s.id = a.student_id
       WHERE a.school_id = ? AND a.class_id = ? AND a.attendance_date = ?
       ORDER BY s.full_name ASC`
    )
    .all(schoolId, classId, date);
  res.json({ date, classId, records });
});

educationLevelsRouter.post('/school/education/primary/attendance', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canManagePrimaryRole(req)) throw new HttpError(403, 'Insufficient permissions to record Primary attendance.');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, true);
  const classId = Number(req.body?.class_id);
  const date = String(req.body?.attendance_date || new Date().toISOString().slice(0, 10));
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  if (!Number.isFinite(classId) || classId <= 0 || entries.length === 0) throw new HttpError(400, 'class_id and entries are required.');
  const academicYearId = await getCurrentAcademicYearId(schoolId);
  let savedCount = 0;
  for (const e of entries) {
    const studentId = Number(e.student_id);
    const status = String(e.status || 'PRESENT').toUpperCase();
    if (!Number.isFinite(studentId) || studentId <= 0 || !['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'].includes(status)) continue;
    const note = String(e.note || '').trim();
    const existing = (await db
      .prepare(`SELECT id FROM attendance WHERE school_id = ? AND student_id = ? AND attendance_date = ? LIMIT 1`)
      .get(schoolId, studentId, date)) as { id: number } | undefined;
    if (existing) {
      await db
        .prepare(`UPDATE attendance SET status = ?, note = ?, recorded_by = ? WHERE id = ?`)
        .run(status, note, req.user!.id, existing.id);
    } else {
      await db
        .prepare(
          `INSERT INTO attendance (school_id, student_id, class_id, academic_year_id, attendance_date, status, note, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(schoolId, studentId, classId, academicYearId, date, status, note, req.user!.id);
    }
    savedCount++;
  }
  res.json({ ok: true, count: savedCount });
});

educationLevelsRouter.get('/school/education/primary/weights', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  const weights = await getEffectivePrimaryWeights(schoolId, sel.education_level_id, String(req.query.termLabel || 'ALL'));
  res.json({ weights });
});

educationLevelsRouter.put('/school/education/primary/weights', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!isSchoolAdminOrExec(req.user!.role) && !['primary_coordinator', 'exam_officer'].includes(req.user!.role)) {
    throw new HttpError(403, 'Insufficient permissions to configure Primary assessment weights.');
  }
  const termLabel = String(req.body?.term_label || 'ALL');
  const values = [
    Number(req.body?.exercises_pct ?? 10),
    Number(req.body?.assignments_pct ?? 10),
    Number(req.body?.ca_pct ?? 10),
    Number(req.body?.tests_pct ?? 10),
    Number(req.body?.midterm_pct ?? 20),
    Number(req.body?.end_of_term_pct ?? 40),
    Number(req.body?.end_of_year_pct ?? 0),
    Number(req.body?.max_score ?? 20),
    Number(req.body?.passing_score ?? 10),
  ];
  const existing = (await db
    .prepare(`SELECT id FROM primary_assessment_weights WHERE school_id = ? AND education_level_id = ? AND term_label = ? LIMIT 1`)
    .get(schoolId, sel.education_level_id, termLabel)) as { id: number } | undefined;

  if (existing) {
    await db
      .prepare(
        `UPDATE primary_assessment_weights
         SET exercises_pct = ?, assignments_pct = ?, ca_pct = ?, tests_pct = ?,
             midterm_pct = ?, end_of_term_pct = ?, end_of_year_pct = ?,
             max_score = ?, passing_score = ?, updated_by = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(...values, req.user!.id, nowIsoUtc(), existing.id);
  } else {
    await db
      .prepare(
        `INSERT INTO primary_assessment_weights (
          school_id, education_level_id, term_label, exercises_pct, assignments_pct,
          ca_pct, tests_pct, midterm_pct, end_of_term_pct, end_of_year_pct,
          max_score, passing_score, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(schoolId, sel.education_level_id, termLabel, ...values, req.user!.id);
  }
  const weights = await getEffectivePrimaryWeights(schoolId, sel.education_level_id, termLabel);
  res.json({ ok: true, weights });
});

educationLevelsRouter.get('/school/education/primary/lesson-plans', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, false);
  const plans = await db
    .prepare(
      `SELECT lp.*, c.name AS class_name, sub.name AS subject_name, u.full_name AS teacher_name
       FROM primary_lesson_plans lp
       JOIN classes c ON c.id = lp.class_id
       LEFT JOIN subjects sub ON sub.id = lp.subject_id
       JOIN users u ON u.id = lp.teacher_user_id
       WHERE lp.school_id = ? AND lp.education_level_id = ?
       ORDER BY lp.created_at DESC`
    )
    .all(schoolId, sel.education_level_id);
  res.json({ lessonPlans: plans });
});

educationLevelsRouter.post('/school/education/primary/lesson-plans', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canManagePrimaryRole(req)) throw new HttpError(403, 'Insufficient permissions to create lesson plans.');
  const title = String(req.body?.title || '').trim();
  const classId = Number(req.body?.class_id);
  if (!title || !classId) throw new HttpError(400, 'class_id and title are required.');
  const ins = await db
    .prepare(
      `INSERT INTO primary_lesson_plans (
        school_id, education_level_id, class_id, subject_id, teacher_user_id,
        term_label, week_label, title, objectives, lesson_notes, activities, resources, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      sel.education_level_id,
      classId,
      req.body?.subject_id ? Number(req.body.subject_id) : null,
      req.user!.id,
      String(req.body?.term_label || 'Term 1'),
      String(req.body?.week_label || ''),
      title,
      String(req.body?.objectives || ''),
      String(req.body?.lesson_notes || ''),
      String(req.body?.activities || ''),
      String(req.body?.resources || ''),
      String(req.body?.status || 'SUBMITTED')
    );
  const plan = await db.prepare(`SELECT * FROM primary_lesson_plans WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ lessonPlan: plan });
});

educationLevelsRouter.get('/school/education/primary/homework', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  const classId = req.query.classId ? Number(req.query.classId) : null;
  if (classId) {
    const homework = await db
      .prepare(
        `SELECT hw.*, c.name AS class_name, sub.name AS subject_name, u.full_name AS teacher_name
         FROM primary_homework hw
         JOIN classes c ON c.id = hw.class_id
         LEFT JOIN subjects sub ON sub.id = hw.subject_id
         JOIN users u ON u.id = hw.teacher_user_id
         WHERE hw.school_id = ? AND hw.education_level_id = ? AND hw.class_id = ?
         ORDER BY hw.due_date DESC, hw.id DESC`
      )
      .all(schoolId, sel.education_level_id, classId);
    res.json({ homework });
    return;
  }
  const homework = await db
    .prepare(
      `SELECT hw.*, c.name AS class_name, sub.name AS subject_name, u.full_name AS teacher_name
       FROM primary_homework hw
       JOIN classes c ON c.id = hw.class_id
       LEFT JOIN subjects sub ON sub.id = hw.subject_id
       JOIN users u ON u.id = hw.teacher_user_id
       WHERE hw.school_id = ? AND hw.education_level_id = ?
       ORDER BY hw.due_date DESC, hw.id DESC`
    )
    .all(schoolId, sel.education_level_id);
  res.json({ homework });
});

educationLevelsRouter.post('/school/education/primary/homework', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canManagePrimaryRole(req)) throw new HttpError(403, 'Insufficient permissions to assign homework.');
  const title = String(req.body?.title || '').trim();
  const classId = Number(req.body?.class_id);
  if (!title || !classId) throw new HttpError(400, 'class_id and title are required.');
  const ins = await db
    .prepare(
      `INSERT INTO primary_homework (
        school_id, education_level_id, class_id, subject_id, teacher_user_id,
        title, instructions, due_date, activity_type, is_published
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      schoolId,
      sel.education_level_id,
      classId,
      req.body?.subject_id ? Number(req.body.subject_id) : null,
      req.user!.id,
      title,
      String(req.body?.instructions || ''),
      String(req.body?.due_date || ''),
      String(req.body?.activity_type || 'HOMEWORK').toUpperCase()
    );
  const hw = await db.prepare(`SELECT * FROM primary_homework WHERE id = ?`).get(Number(ins.lastInsertRowid));
  res.status(201).json({ homework: hw });
});

educationLevelsRouter.delete('/school/education/primary/lesson-plans/:id', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canManagePrimaryRole(req)) throw new HttpError(403, 'Insufficient permissions to delete Primary lesson plans.');
  const id = Number(req.params.id);
  await db.prepare(`DELETE FROM primary_lesson_plans WHERE id = ? AND school_id = ?`).run(id, schoolId);
  res.json({ ok: true, deleted: true });
});

educationLevelsRouter.delete('/school/education/primary/homework/:id', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canManagePrimaryRole(req)) throw new HttpError(403, 'Insufficient permissions to delete Primary homework.');
  const id = Number(req.params.id);
  await db.prepare(`DELETE FROM primary_homework WHERE id = ? AND school_id = ?`).run(id, schoolId);
  res.json({ ok: true, deleted: true });
});

educationLevelsRouter.get('/school/education/primary/results', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, false);
  const classId = Number(req.query.classId);
  const subjectId = req.query.subjectId ? Number(req.query.subjectId) : null;
  const termLabel = String(req.query.termLabel || 'Term 1');
  if (!Number.isFinite(classId) || classId <= 0) throw new HttpError(400, 'classId is required.');

  const results = subjectId && Number.isFinite(subjectId)
    ? await db
        .prepare(
          `SELECT ar.*, s.full_name AS student_name, s.student_reg_no, sub.name AS subject_name, sub.name_fr AS subject_name_fr, sub.code AS subject_code
           FROM academic_results ar
           JOIN students s ON s.id = ar.student_id
           JOIN subjects sub ON sub.id = ar.subject_id
           WHERE ar.school_id = ? AND ar.class_id = ? AND ar.subject_id = ? AND ar.term = ?
           ORDER BY s.full_name ASC, sub.sort_order ASC`
        )
        .all(schoolId, classId, subjectId, termLabel)
    : await db
        .prepare(
          `SELECT ar.*, s.full_name AS student_name, s.student_reg_no, sub.name AS subject_name, sub.name_fr AS subject_name_fr, sub.code AS subject_code
           FROM academic_results ar
           JOIN students s ON s.id = ar.student_id
           JOIN subjects sub ON sub.id = ar.subject_id
           WHERE ar.school_id = ? AND ar.class_id = ? AND ar.term = ?
           ORDER BY s.full_name ASC, sub.sort_order ASC`
        )
        .all(schoolId, classId, termLabel);
  res.json({ results, termLabel, classId });
});

educationLevelsRouter.post('/school/education/primary/results', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const sel = await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canManagePrimaryRole(req)) throw new HttpError(403, 'Insufficient permissions to enter Primary marks.');
  await assertUserLevelScope(schoolId, req.user!, sel.education_level_id, true);

  const classId = Number(req.body?.class_id);
  const subjectId = Number(req.body?.subject_id);
  const termLabel = String(req.body?.term_label || 'Term 1').trim();
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  if (!classId || !subjectId || entries.length === 0) {
    throw new HttpError(400, 'class_id, subject_id, and entries are required.');
  }

  const subject = (await db
    .prepare(`SELECT id, name, coefficient FROM subjects WHERE id = ? AND school_id = ? LIMIT 1`)
    .get(subjectId, schoolId)) as { id: number; name: string; coefficient: number } | undefined;
  if (!subject) throw new HttpError(404, 'Subject not found.');

  const weights = (await getEffectivePrimaryWeights(schoolId, sel.education_level_id, termLabel)) as {
    exercises_pct: number;
    assignments_pct: number;
    ca_pct: number;
    tests_pct: number;
    midterm_pct: number;
    end_of_term_pct: number;
    end_of_year_pct: number;
    max_score: number;
  };
  const academicYearId = await getCurrentAcademicYearId(schoolId);
  const updated = nowIsoUtc();

  const saved: Array<{ student_id: number; total_score: number; weighted_score: number; grade_letter: string }> = [];
  for (const e of entries) {
    const studentId = Number(e.student_id);
    if (!studentId) continue;

    const existing = (await db
      .prepare(
        `SELECT id, submission_status FROM academic_results
         WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND subject_id = ? AND term = ? LIMIT 1`
      )
      .get(schoolId, studentId, academicYearId, subjectId, termLabel)) as { id: number; submission_status: string } | undefined;

    if (existing && existing.submission_status === 'APPROVED' && !canApprovePrimaryRole(req)) {
      throw new HttpError(403, 'Approved marks are locked and cannot be silently overwritten.');
    }

    const calc = computeWeightedScore(
      {
        exercises: Number(e.exercises ?? e.ca_score ?? 0),
        assignments: Number(e.assignments ?? e.ca_score ?? 0),
        ca: Number(e.ca_score ?? 0),
        tests: Number(e.tests ?? e.ca_score ?? 0),
        midterm: Number(e.midterm ?? e.exam_score ?? 0),
        endOfTerm: Number(e.end_of_term ?? e.exam_score ?? 0),
        endOfYear: Number(e.end_of_year ?? 0),
      },
      weights
    );
    const coeff = Number(subject.coefficient || 1);
    const weighted = Number((calc.totalScore * coeff).toFixed(2));
    const caScore = Number(e.ca_score ?? 0);
    const examScore = Number(e.exam_score ?? e.end_of_term ?? 0);
    const status = String(req.body?.status || 'SUBMITTED').toUpperCase() === 'DRAFT' ? 'DRAFT' : 'SUBMITTED';

    if (existing) {
      await db
        .prepare(
          `UPDATE academic_results
           SET ca_score = ?, exam_score = ?, total_score = ?, weighted_score = ?,
               coefficient_snapshot = ?, subject_name_snapshot = ?, percentage = ?,
               grade_letter = ?, remarks = ?, max_score = ?, submission_status = ?,
               recorded_by = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          caScore,
          examScore,
          calc.totalScore,
          weighted,
          coeff,
          subject.name,
          calc.percentage,
          calc.gradeLetter,
          String(e.remarks || calc.remarkEn),
          Number(weights.max_score || 20),
          status,
          req.user!.id,
          updated,
          existing.id
        );
    } else {
      await db
        .prepare(
          `INSERT INTO academic_results (
            school_id, student_id, academic_year_id, class_id, subject_id, term,
            ca_score, exam_score, total_score, grade_letter, remarks, is_published,
            recorded_by, coefficient_snapshot, weighted_score, subject_name_snapshot,
            max_score, percentage, submission_status, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          schoolId,
          studentId,
          academicYearId,
          classId,
          subjectId,
          termLabel,
          caScore,
          examScore,
          calc.totalScore,
          calc.gradeLetter,
          String(e.remarks || calc.remarkEn),
          req.user!.id,
          coeff,
          weighted,
          subject.name,
          Number(weights.max_score || 20),
          calc.percentage,
          status,
          updated
        );
    }
    saved.push({ student_id: studentId, total_score: calc.totalScore, weighted_score: weighted, grade_letter: calc.gradeLetter });
  }

  res.json({ ok: true, count: saved.length, saved });
});

educationLevelsRouter.post('/school/education/primary/results/approve', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  await assertSchoolHasEducationLevel(schoolId, 'PRIMARY');
  if (!canApprovePrimaryRole(req)) {
    throw new HttpError(403, 'Only Head Teacher, Primary Coordinator, Exam Officer, or Principal can approve Primary results.');
  }
  const classId = Number(req.body?.class_id);
  const termLabel = String(req.body?.term_label || 'Term 1');
  const academicYearId = await getCurrentAcademicYearId(schoolId);
  await db
    .prepare(
      `UPDATE academic_results
       SET submission_status = 'APPROVED', is_published = 1, reviewed_by = ?, reviewed_at = ?, updated_at = ?
       WHERE school_id = ? AND class_id = ? AND academic_year_id = ? AND term = ?`
    )
    .run(req.user!.id, nowIsoUtc(), nowIsoUtc(), schoolId, classId, academicYearId, termLabel);
  res.json({ ok: true });
});

async function buildPrimaryReportCardPdfBuffer(params: {
  schoolId: number;
  studentId: number;
  termLabel: string;
  language: 'en' | 'fr' | 'bilingual';
}): Promise<{ buffer: Buffer; filename: string }> {
  const { schoolId, studentId, termLabel, language } = params;
  const student = (await db
    .prepare(
      `SELECT s.*, c.name AS class_name, c.stream_label, c.min_promotion_average, ay.name AS academic_year_name
       FROM students s
       JOIN classes c ON c.id = s.class_id
       JOIN academic_years ay ON ay.id = s.academic_year_id
       WHERE s.id = ? AND s.school_id = ? LIMIT 1`
    )
    .get(studentId, schoolId)) as Record<string, unknown> | undefined;
  if (!student) throw new HttpError(404, 'Student not found.');

  const results = (await db
    .prepare(
      `SELECT ar.*, sub.code AS subject_code, sub.name_en, sub.name_fr
       FROM academic_results ar
       JOIN subjects sub ON sub.id = ar.subject_id
       WHERE ar.school_id = ? AND ar.student_id = ? AND ar.academic_year_id = ? AND ar.term = ?
       ORDER BY sub.sort_order ASC, sub.name ASC`
    )
    .all(schoolId, studentId, student.academic_year_id, termLabel)) as Array<Record<string, unknown>>;

  let totalCoeff = 0;
  let totalWeighted = 0;
  let maxScore = 20;
  const subjects = results.map((r) => {
    const coeff = Number(r.coefficient_snapshot || 1);
    const total = Number(r.total_score || 0);
    const weighted = Number(r.weighted_score || total * coeff);
    maxScore = Number(r.max_score || 20);
    totalCoeff += coeff;
    totalWeighted += weighted;
    return {
      name_en: String(r.name_en || r.subject_name_snapshot || 'Subject'),
      name_fr: String(r.name_fr || r.name_en || r.subject_name_snapshot || 'Matière'),
      code: String(r.subject_code || ''),
      coefficient: coeff,
      ca_score: Number(r.ca_score || 0),
      exam_score: Number(r.exam_score || 0),
      total_score: total,
      weighted_score: weighted,
      grade_letter: String(r.grade_letter || ''),
      remarks: String(r.remarks || ''),
    };
  });
  const average = totalCoeff > 0 ? totalWeighted / totalCoeff : 0;

  // Compute class ranking
  const classAverages = (await db
    .prepare(
      `SELECT student_id,
              CASE WHEN SUM(coefficient_snapshot) > 0 THEN SUM(weighted_score) / SUM(coefficient_snapshot) ELSE 0 END AS avg_score
       FROM academic_results
       WHERE school_id = ? AND class_id = ? AND academic_year_id = ? AND term = ?
       GROUP BY student_id
       ORDER BY avg_score DESC`
    )
    .all(schoolId, student.class_id, student.academic_year_id, termLabel)) as Array<{ student_id: number; avg_score: number }>;
  const rankIdx = classAverages.findIndex((x) => Number(x.student_id) === Number(studentId));
  const rank = rankIdx >= 0 ? rankIdx + 1 : null;
  const attendance = await getStudentAttendanceSummary(schoolId, studentId);
  const school = await getSchoolBrandingRow(schoolId);
  const passMark = Number(student.min_promotion_average || 10);
  const decision = average >= passMark ? (language === 'fr' ? 'Admis(e) / Satisfaisant' : 'Passed / On Track') : (language === 'fr' ? 'À Encourager / Soutien' : 'Needs Support');
  const verificationCode = `PRI-${student.student_reg_no}-${termLabel.replace(/\s+/g, '')}`.toUpperCase();

  const buffer = await generatePrimaryReportPdf({
    school,
    student: {
      full_name: String(student.full_name),
      student_reg_no: String(student.student_reg_no),
      date_of_birth: String(student.date_of_birth || ''),
      gender: String(student.gender || ''),
      class_name: String(student.class_name),
      stream_label: String(student.stream_label || ''),
    },
    academicYear: String(student.academic_year_name),
    termLabel,
    verificationCode,
    issuedAt: nowIsoUtc(),
    language,
    maxScore,
    attendance,
    subjects,
    summary: { totalCoeff, totalWeighted, average, rank, classSize: classAverages.length || null, decision },
    teacherComment: average >= passMark ? 'Good effort this term. Keep building strong foundations.' : 'Additional revision and reading practice recommended.',
    headTeacherComment: average >= passMark ? 'Satisfactory progress. Approved.' : 'Parent-teacher review recommended.',
  });

  return { buffer, filename: `primary-report-${String(student.student_reg_no)}-${termLabel.replace(/\s+/g, '_')}.pdf` };
}

educationLevelsRouter.get('/school/education/primary/report-cards/:studentId/pdf', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const studentId = Number(req.params.studentId);
  if (req.user!.role === 'parent') {
    const owns = await isParentOfStudent(schoolId, req.user!.id, studentId);
    if (!owns) throw new HttpError(403, 'Access denied to this student report card.');
  }
  const school = await getSchoolBrandingRow(schoolId);
  const langParam = String(req.query.lang || school.report_language_mode || 'bilingual');
  const language: 'en' | 'fr' | 'bilingual' = langParam === 'fr' ? 'fr' : langParam === 'en' ? 'en' : 'bilingual';
  const termLabel = String(req.query.termLabel || 'Term 1');
  const { buffer, filename } = await buildPrimaryReportCardPdfBuffer({ schoolId, studentId, termLabel, language });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
});

// =========================================================================
// 5. UNIVERSAL PROMOTION & PROGRESSION ENGINE
// =========================================================================

educationLevelsRouter.get('/school/education/promotions', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.query.levelCode || '').trim().toUpperCase();
  if (levelCode) {
    const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
    const promotions = await db
      .prepare(
        `SELECT sp.*, s.full_name AS student_name, s.student_reg_no, el.code AS level_code,
                fc.name AS from_class_name, tc.name AS to_class_name,
                u.full_name AS approved_by_name
         FROM student_promotions sp
         JOIN students s ON s.id = sp.student_id
         JOIN education_levels el ON el.id = sp.education_level_id
         LEFT JOIN classes fc ON fc.id = sp.from_class_id
         LEFT JOIN classes tc ON tc.id = sp.to_class_id
         LEFT JOIN users u ON u.id = sp.approved_by
         WHERE sp.school_id = ? AND sp.education_level_id = ?
         ORDER BY sp.created_at DESC`
      )
      .all(schoolId, sel.education_level_id);
    res.json({ promotions });
    return;
  }
  const promotions = await db
    .prepare(
      `SELECT sp.*, s.full_name AS student_name, s.student_reg_no, el.code AS level_code,
              fc.name AS from_class_name, tc.name AS to_class_id_name,
              tc.name AS to_class_name, u.full_name AS approved_by_name
       FROM student_promotions sp
       JOIN students s ON s.id = sp.student_id
       JOIN education_levels el ON el.id = sp.education_level_id
       LEFT JOIN classes fc ON fc.id = sp.from_class_id
       LEFT JOIN classes tc ON tc.id = sp.to_class_id
       LEFT JOIN users u ON u.id = sp.approved_by
       WHERE sp.school_id = ?
       ORDER BY sp.created_at DESC`
    )
    .all(schoolId);
  res.json({ promotions });
});

educationLevelsRouter.get('/school/education/promotions/candidates', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.query.levelCode || '').toUpperCase();
  const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
  const classId = req.query.classId ? Number(req.query.classId) : null;

  const students = (classId
    ? await db
        .prepare(
          `SELECT s.id, s.full_name, s.student_reg_no, s.class_id, s.academic_year_id, c.name AS class_name, c.min_promotion_average
           FROM students s
           JOIN classes c ON c.id = s.class_id
           WHERE s.school_id = ? AND s.education_level_id = ? AND s.class_id = ? AND s.status = 'ACTIVE'
           ORDER BY s.full_name ASC`
        )
        .all(schoolId, sel.education_level_id, classId)
    : await db
        .prepare(
          `SELECT s.id, s.full_name, s.student_reg_no, s.class_id, s.academic_year_id, c.name AS class_name, c.min_promotion_average
           FROM students s
           JOIN classes c ON c.id = s.class_id
           WHERE s.school_id = ? AND s.education_level_id = ? AND s.status = 'ACTIVE'
           ORDER BY c.sort_order ASC, s.full_name ASC`
        )
        .all(schoolId, sel.education_level_id)) as Array<{
    id: number;
    full_name: string;
    student_reg_no: string;
    class_id: number;
    academic_year_id: number;
    class_name: string;
    min_promotion_average: number;
  }>;

  const policy = safeJsonParse<{ min_average?: number; min_attendance_pct?: number }>(sel.promotion_policy_json, {});
  const minAtt = Number(policy.min_attendance_pct ?? 75);
  const candidates = [];

  for (const stu of students) {
    const att = await getStudentAttendanceSummary(schoolId, stu.id);
    if (levelCode === 'NURSERY') {
      const approvedCountRow = (await db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM nursery_assessments WHERE school_id = ? AND student_id = ? AND status = 'APPROVED'`
        )
        .get(schoolId, stu.id)) as { cnt: number };
      const approvedAssessments = Number(approvedCountRow?.cnt ?? 0);
      const recommended = approvedAssessments > 0 && att.ratePct >= minAtt ? 'PROMOTED' : 'REVIEW';
      candidates.push({
        ...stu,
        level_code: levelCode,
        average_score: null,
        approved_assessments: approvedAssessments,
        attendance_rate: att.ratePct,
        recommended_decision: recommended,
        requires_head_teacher_approval: true,
      });
    } else {
      const avgRow = (await db
        .prepare(
          `SELECT CASE WHEN SUM(coefficient_snapshot) > 0 THEN SUM(weighted_score) / SUM(coefficient_snapshot) ELSE NULL END AS avg_score
           FROM academic_results WHERE school_id = ? AND student_id = ? AND academic_year_id = ?`
        )
        .get(schoolId, stu.id, stu.academic_year_id)) as { avg_score: number | null } | undefined;
      const avg = avgRow?.avg_score !== null && avgRow?.avg_score !== undefined ? Number(Number(avgRow.avg_score).toFixed(2)) : null;
      const passMark = Number(policy.min_average ?? stu.min_promotion_average ?? 10);
      const recommended = avg !== null && avg >= passMark && att.ratePct >= minAtt ? 'PROMOTED' : avg !== null && avg < passMark ? 'REPEATED' : 'REVIEW';
      candidates.push({
        ...stu,
        level_code: levelCode,
        average_score: avg,
        pass_mark: passMark,
        attendance_rate: att.ratePct,
        recommended_decision: recommended,
        requires_head_teacher_approval: true,
      });
    }
  }

  res.json({ levelCode, candidates });
});

educationLevelsRouter.post('/school/education/promotions/request', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const levelCode = String(req.body?.levelCode || '').toUpperCase();
  const sel = await assertSchoolHasEducationLevel(schoolId, levelCode);
  const requests = Array.isArray(req.body?.requests) ? req.body.requests : [req.body];
  if (requests.length === 0) throw new HttpError(400, 'At least one promotion request is required.');

  const createdIds: number[] = [];
  for (const r of requests) {
    const studentId = Number(r.student_id);
    if (!studentId) continue;
    const student = (await db
      .prepare(`SELECT id, class_id, academic_year_id FROM students WHERE id = ? AND school_id = ? LIMIT 1`)
      .get(studentId, schoolId)) as { id: number; class_id: number; academic_year_id: number } | undefined;
    if (!student) continue;

    const decision = String(r.decision || 'PROMOTED').toUpperCase();
    if (!['PROMOTED', 'REPEATED', 'REVIEW', 'TRANSFERRED'].includes(decision)) {
      throw new HttpError(400, `Invalid progression decision: ${decision}`);
    }
    const ins = await db
      .prepare(
        `INSERT INTO student_promotions (
          school_id, student_id, education_level_id, from_class_id, to_class_id,
          from_academic_year_id, to_academic_year_id, decision, average_score, attendance_rate,
          criteria_snapshot_json, teacher_recommendation, approval_status, requested_by,
          transfer_school_name, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)`
      )
      .run(
        schoolId,
        studentId,
        sel.education_level_id,
        student.class_id,
        r.to_class_id ? Number(r.to_class_id) : null,
        student.academic_year_id,
        r.to_academic_year_id ? Number(r.to_academic_year_id) : student.academic_year_id,
        decision,
        r.average_score !== undefined && r.average_score !== null ? Number(r.average_score) : null,
        r.attendance_rate !== undefined && r.attendance_rate !== null ? Number(r.attendance_rate) : null,
        JSON.stringify(r.criteria_snapshot || {}),
        String(r.teacher_recommendation || ''),
        req.user!.id,
        String(r.transfer_school_name || ''),
        String(r.notes || '')
      );
    createdIds.push(Number(ins.lastInsertRowid));
  }

  // Never auto-promote — always starts PENDING approval workflow!
  res.status(201).json({ ok: true, approvalStatus: 'PENDING', createdCount: createdIds.length, ids: createdIds });
});

educationLevelsRouter.post('/school/education/promotions/approve', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  if (!canApprovePromotions(req)) {
    throw new HttpError(403, 'Only authorized approvers (Principal, Head Teacher, School Owner) can approve promotions.');
  }
  const promotionIds: number[] = Array.isArray(req.body?.promotion_ids)
    ? req.body.promotion_ids.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
    : req.body?.promotion_id
      ? [Number(req.body.promotion_id)]
      : [];
  const action = String(req.body?.action || 'APPROVE').toUpperCase();
  if (promotionIds.length === 0) throw new HttpError(400, 'Provide promotion_id or promotion_ids.');
  if (!['APPROVE', 'REJECT'].includes(action)) throw new HttpError(400, 'action must be APPROVE or REJECT.');

  const approvedAt = nowIsoUtc();
  for (const pid of promotionIds) {
    const promo = (await db
      .prepare(`SELECT * FROM student_promotions WHERE id = ? AND school_id = ? LIMIT 1`)
      .get(pid, schoolId)) as Record<string, unknown> | undefined;
    if (!promo || promo.approval_status !== 'PENDING') continue;

    if (action === 'REJECT') {
      await db
        .prepare(`UPDATE student_promotions SET approval_status = 'REJECTED', approved_by = ?, approved_at = ?, notes = ?, updated_at = ? WHERE id = ?`)
        .run(req.user!.id, approvedAt, String(req.body?.notes || promo.notes || ''), approvedAt, pid);
      continue;
    }

    await db
      .prepare(`UPDATE student_promotions SET approval_status = 'APPROVED', approved_by = ?, approved_at = ?, updated_at = ? WHERE id = ?`)
      .run(req.user!.id, approvedAt, approvedAt, pid);

    const decision = String(promo.decision);
    if (decision === 'PROMOTED' && promo.to_class_id) {
      await db
        .prepare(`UPDATE students SET class_id = ?, academic_year_id = ? WHERE id = ? AND school_id = ?`)
        .run(Number(promo.to_class_id), Number(promo.to_academic_year_id || promo.from_academic_year_id), Number(promo.student_id), schoolId);
    } else if (decision === 'TRANSFERRED') {
      await db
        .prepare(`UPDATE students SET status = 'TRANSFERRED' WHERE id = ? AND school_id = ?`)
        .run(Number(promo.student_id), schoolId);
    }

    await db
      .prepare(
        `INSERT INTO academic_history (school_id, student_id, academic_year_id, from_class_id, to_class_id, action, average_score, notes, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        schoolId,
        Number(promo.student_id),
        Number(promo.to_academic_year_id || promo.from_academic_year_id),
        promo.from_class_id ? Number(promo.from_class_id) : null,
        promo.to_class_id ? Number(promo.to_class_id) : null,
        decision,
        promo.average_score !== null && promo.average_score !== undefined ? Number(promo.average_score) : null,
        String(promo.teacher_recommendation || promo.notes || ''),
        req.user!.id
      );
  }

  res.json({ ok: true, action, processedCount: promotionIds.length });
});

// =========================================================================
// 6. UNIVERSAL PARENT PORTAL (ACROSS NURSERY, PRIMARY & SECONDARY)
// =========================================================================

educationLevelsRouter.get('/portal/children/overview', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const parent = (await db
    .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ? LIMIT 1`)
    .get(schoolId, req.user!.id)) as { id: number } | undefined;
  if (!parent) {
    res.json({ children: [] });
    return;
  }

  const children = (await db
    .prepare(
      `SELECT s.id, s.full_name, s.student_reg_no, s.date_of_birth, s.gender, s.status,
              s.class_id, c.name AS class_name, c.section AS class_section, c.stream_label,
              el.code AS level_code, el.name_en AS level_name_en, el.name_fr AS level_name_fr,
              el.uses_qualitative_indicators, el.uses_numeric_marks,
              ay.name AS academic_year_name
       FROM students s
       LEFT JOIN classes c ON c.id = s.class_id
       LEFT JOIN education_levels el ON el.id = s.education_level_id
       LEFT JOIN academic_years ay ON ay.id = s.academic_year_id
       WHERE s.school_id = ? AND s.parent_id = ?
       ORDER BY COALESCE(el.sort_order, 99) ASC, s.full_name ASC`
    )
    .all(schoolId, parent.id)) as Array<Record<string, unknown>>;

  const enriched = [];
  for (const ch of children) {
    const sid = Number(ch.id);
    const att = await getStudentAttendanceSummary(schoolId, sid);
    const invRow = (await db
      .prepare(
        `SELECT COALESCE(SUM(total_amount), 0) AS total_fees, COALESCE(SUM(confirmed_paid), 0) AS paid
         FROM student_invoices WHERE school_id = ? AND student_id = ?`
      )
      .get(schoolId, sid)) as { total_fees: number; paid: number };
    enriched.push({
      ...ch,
      level_code: String(ch.level_code || 'SECONDARY'),
      attendance: att,
      fees: {
        total: Number(invRow?.total_fees ?? 0),
        paid: Number(invRow?.paid ?? 0),
        outstanding: Math.max(0, Number(invRow?.total_fees ?? 0) - Number(invRow?.paid ?? 0)),
      },
    });
  }

  res.json({ children: enriched });
});

educationLevelsRouter.get('/portal/children/:studentId/details', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const studentId = Number(req.params.studentId);
  const isParent = req.user!.role === 'parent';
  const owns = isParent ? await isParentOfStudent(schoolId, req.user!.id, studentId) : true;
  if (!owns) throw new HttpError(403, 'You do not have access to this child profile.');

  const student = (await db
    .prepare(
      `SELECT s.*, c.name AS class_name, c.stream_label, el.code AS level_code,
              el.uses_qualitative_indicators, ay.name AS academic_year_name,
              ep.blood_group, ep.medical_allergies_enc, ep.authorized_collectors_json
       FROM students s
       LEFT JOIN classes c ON c.id = s.class_id
       LEFT JOIN education_levels el ON el.id = s.education_level_id
       LEFT JOIN academic_years ay ON ay.id = s.academic_year_id
       LEFT JOIN student_extended_profiles ep ON ep.student_id = s.id
       WHERE s.id = ? AND s.school_id = ? LIMIT 1`
    )
    .get(studentId, schoolId)) as Record<string, unknown> | undefined;
  if (!student) throw new HttpError(404, 'Student not found.');

  const levelCode = String(student.level_code || 'SECONDARY');
  const attendance = await getStudentAttendanceSummary(schoolId, studentId);
  const invoices = await db
    .prepare(`SELECT * FROM student_invoices WHERE school_id = ? AND student_id = ? ORDER BY id DESC`)
    .all(schoolId, studentId);

  const allowMedical = canUserViewMedicalInfo(req.user!, owns && isParent, false);
  const profile = {
    id: student.id,
    full_name: student.full_name,
    student_reg_no: student.student_reg_no,
    date_of_birth: student.date_of_birth,
    gender: student.gender,
    class_name: student.class_name,
    stream_label: student.stream_label,
    level_code: levelCode,
    academic_year_name: student.academic_year_name,
    authorized_collectors: safeJsonParse(String(student.authorized_collectors_json || '[]'), []),
    blood_group: allowMedical ? String(student.blood_group || '') : '[RESTRICTED]',
    medical_allergies: allowMedical ? decryptSensitiveNote(String(student.medical_allergies_enc || '')) : '[RESTRICTED]',
  };

  if (levelCode === 'NURSERY') {
    const assessments = await db
      .prepare(
        `SELECT na.*, la.name_en AS area_name_en, la.name_fr AS area_name_fr, sc.color_hex
         FROM nursery_assessments na
         JOIN nursery_learning_areas la ON la.id = na.learning_area_id
         LEFT JOIN nursery_assessment_scales sc ON sc.id = na.scale_id
         WHERE na.school_id = ? AND na.student_id = ?
         ORDER BY na.term_label DESC, la.sort_order ASC`
      )
      .all(schoolId, studentId);
    const reportCards = await db
      .prepare(
        `SELECT id, term_label, status, issued_at, verification_code, teacher_comment, head_teacher_comment
         FROM nursery_report_cards WHERE school_id = ? AND student_id = ? ORDER BY issued_at DESC`
      )
      .all(schoolId, studentId);
    const collectionLogs = await db
      .prepare(
        `SELECT * FROM nursery_collection_logs WHERE school_id = ? AND student_id = ? ORDER BY attendance_date DESC, id DESC LIMIT 20`
      )
      .all(schoolId, studentId);
    res.json({ levelCode, student: profile, attendance, invoices, assessments, reportCards, collectionLogs });
    return;
  }

  if (levelCode === 'PRIMARY') {
    const homework = await db
      .prepare(
        `SELECT hw.*, sub.name AS subject_name
         FROM primary_homework hw
         LEFT JOIN subjects sub ON sub.id = hw.subject_id
         WHERE hw.school_id = ? AND hw.class_id = ? AND hw.is_published = 1
         ORDER BY hw.due_date DESC LIMIT 25`
      )
      .all(schoolId, student.class_id);
    const results = await db
      .prepare(
        `SELECT ar.*, sub.name_en AS subject_name, sub.name_fr AS subject_name_fr
         FROM academic_results ar
         JOIN subjects sub ON sub.id = ar.subject_id
         WHERE ar.school_id = ? AND ar.student_id = ? AND ar.is_published = 1
         ORDER BY ar.term DESC, sub.sort_order ASC`
      )
      .all(schoolId, studentId);
    res.json({ levelCode, student: profile, attendance, invoices, homework, results });
    return;
  }

  // Secondary (preserved)
  const results = await db
    .prepare(
      `SELECT ar.*, sub.name AS subject_name
       FROM academic_results ar
       JOIN subjects sub ON sub.id = ar.subject_id
       WHERE ar.school_id = ? AND ar.student_id = ? AND ar.is_published = 1
       ORDER BY ar.term DESC`
    )
    .all(schoolId, studentId);
  res.json({ levelCode, student: profile, attendance, invoices, results });
});

educationLevelsRouter.get('/portal/children/:studentId/primary-report-pdf', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const studentId = Number(req.params.studentId);
  if (req.user!.role === 'parent') {
    const owns = await isParentOfStudent(schoolId, req.user!.id, studentId);
    if (!owns) throw new HttpError(403, 'Access denied to this child report card.');
  }
  const school = await getSchoolBrandingRow(schoolId);
  const langParam = String(req.query.lang || school.report_language_mode || 'bilingual');
  const language: 'en' | 'fr' | 'bilingual' = langParam === 'fr' ? 'fr' : langParam === 'en' ? 'en' : 'bilingual';
  const termLabel = String(req.query.termLabel || 'Term 1');
  const { buffer, filename } = await buildPrimaryReportCardPdfBuffer({ schoolId, studentId, termLabel, language });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
});
