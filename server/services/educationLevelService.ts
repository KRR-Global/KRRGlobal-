import crypto from 'crypto';
import { db } from '../db.ts';
import {
  DEFAULT_NURSERY_LEARNING_AREAS,
  DEFAULT_NURSERY_SCALES,
  DEFAULT_PRIMARY_SUBJECTS,
  NURSERY_CLASS_PRESETS,
  PRIMARY_CLASS_PRESETS,
} from '../defaults/educationLevelDefaults.ts';
import { decryptInfraSecret, encryptInfraSecret } from '../security.ts';

export class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface EducationLevelRow {
  id: number;
  code: string;
  name_en: string;
  name_fr: string;
  description: string;
  sort_order: number;
  is_system: number;
  is_active: number;
  default_naming_scheme: string;
  uses_numeric_marks: number;
  uses_qualitative_indicators: number;
  assessment_model: string;
  min_age: number | null;
  max_age: number | null;
  admission_requirements_json: string;
  default_attendance_policy_json: string;
  default_promotion_policy_json: string;
  default_timetable_settings_json: string;
  default_language_policy: string;
  default_report_template_code: string;
  default_modules_json: string;
}

export interface SchoolEducationLevelRow {
  id: number;
  school_id: number;
  education_level_id: number;
  level_code: string;
  name_en: string;
  name_fr: string;
  assessment_model: string;
  uses_numeric_marks: number;
  uses_qualitative_indicators: number;
  is_active: number;
  naming_scheme: string;
  grading_scale_id: number | null;
  report_card_template_id: number | null;
  promotion_policy_json: string;
  attendance_policy_json: string;
  admission_requirements_json: string;
  timetable_settings_json: string;
  fee_policy_json: string;
  exam_system_json: string;
  language_mode: string;
  enabled_modules_json: string;
  role_permissions_json: string;
  sort_order: number;
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function encryptSensitiveNote(plaintext: string): string {
  const clean = String(plaintext || '').trim();
  if (!clean) return '';
  return encryptInfraSecret(clean);
}

export function decryptSensitiveNote(encoded: string): string {
  const clean = String(encoded || '').trim();
  if (!clean) return '';
  try {
    return decryptInfraSecret(clean);
  } catch {
    return '';
  }
}

export function canUserViewMedicalInfo(user: { role: string; permissions?: string[] }, isOwnParent = false, isAssignedClassTeacher = false): boolean {
  if (isOwnParent || isAssignedClassTeacher) return true;
  if (['platform_super_admin', 'school_owner', 'principal', 'head_teacher', 'school_nurse', 'nursery_coordinator', 'primary_coordinator', 'welfare_officer'].includes(user.role)) {
    return true;
  }
  return Boolean(user.permissions?.includes('*') || user.permissions?.includes('medical:view'));
}

export async function getAllEducationLevels(includeInactive = true): Promise<EducationLevelRow[]> {
  if (includeInactive) {
    return (await db
      .prepare(`SELECT * FROM education_levels ORDER BY sort_order ASC, id ASC`)
      .all()) as EducationLevelRow[];
  }
  return (await db
    .prepare(`SELECT * FROM education_levels WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`)
    .all()) as EducationLevelRow[];
}

export async function getEducationLevelByCode(code: string): Promise<EducationLevelRow | null> {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return null;
  const row = (await db
    .prepare(`SELECT * FROM education_levels WHERE UPPER(code) = ? LIMIT 1`)
    .get(clean)) as EducationLevelRow | undefined;
  return row ?? null;
}

export async function getSchoolEducationLevels(schoolId: number, activeOnly = true): Promise<SchoolEducationLevelRow[]> {
  const sql = activeOnly
    ? `SELECT sel.id, sel.school_id, sel.education_level_id, el.code AS level_code,
              el.name_en, el.name_fr, el.assessment_model, el.uses_numeric_marks,
              el.uses_qualitative_indicators, el.sort_order,
              sel.is_active, sel.naming_scheme, sel.grading_scale_id, sel.report_card_template_id,
              sel.promotion_policy_json, sel.attendance_policy_json, sel.admission_requirements_json,
              sel.timetable_settings_json, sel.fee_policy_json, sel.exam_system_json,
              sel.language_mode, sel.enabled_modules_json, sel.role_permissions_json
       FROM school_education_levels sel
       JOIN education_levels el ON el.id = sel.education_level_id
       WHERE sel.school_id = ? AND sel.is_active = 1 AND el.is_active = 1
       ORDER BY el.sort_order ASC, el.id ASC`
    : `SELECT sel.id, sel.school_id, sel.education_level_id, el.code AS level_code,
              el.name_en, el.name_fr, el.assessment_model, el.uses_numeric_marks,
              el.uses_qualitative_indicators, el.sort_order,
              sel.is_active, sel.naming_scheme, sel.grading_scale_id, sel.report_card_template_id,
              sel.promotion_policy_json, sel.attendance_policy_json, sel.admission_requirements_json,
              sel.timetable_settings_json, sel.fee_policy_json, sel.exam_system_json,
              sel.language_mode, sel.enabled_modules_json, sel.role_permissions_json
       FROM school_education_levels sel
       JOIN education_levels el ON el.id = sel.education_level_id
       WHERE sel.school_id = ?
       ORDER BY el.sort_order ASC, el.id ASC`;
  return (await db.prepare(sql).all(schoolId)) as SchoolEducationLevelRow[];
}

export async function assertSchoolHasEducationLevel(schoolId: number, levelCodeOrId: string | number): Promise<SchoolEducationLevelRow> {
  const levels = await getSchoolEducationLevels(schoolId, true);
  const match =
    typeof levelCodeOrId === 'number'
      ? levels.find((l) => Number(l.education_level_id) === levelCodeOrId)
      : levels.find((l) => l.level_code.toUpperCase() === String(levelCodeOrId).trim().toUpperCase());
  if (!match) {
    throw new HttpError(
      403,
      `The requested education level (${levelCodeOrId}) is not authorized or active for this institution.`,
      'EDUCATION_LEVEL_NOT_AUTHORIZED'
    );
  }
  return match;
}

export async function assertUserLevelScope(
  schoolId: number,
  user: { id: number; role: string },
  educationLevelId: number,
  requireManage = false
): Promise<void> {
  if (['platform_super_admin', 'school_owner', 'principal', 'school_administrator', 'head_teacher'].includes(user.role)) {
    return;
  }
  const scopes = (await db
    .prepare(
      `SELECT education_level_id, can_manage
       FROM role_education_level_scopes
       WHERE school_id = ? AND (user_id = ? OR (user_id IS NULL AND role_code = ?))`
    )
    .all(schoolId, user.id, user.role)) as Array<{ education_level_id: number; can_manage: number }>;

  // If explicit scopes exist for this user/role, strictly enforce them
  if (scopes.length > 0) {
    const matched = scopes.find((s) => Number(s.education_level_id) === Number(educationLevelId));
    if (!matched) {
      throw new HttpError(403, 'You are not assigned to manage or view this education level.', 'LEVEL_SCOPE_DENIED');
    }
    if (requireManage && Number(matched.can_manage) !== 1 && !['nursery_coordinator', 'primary_coordinator', 'nursery_teacher', 'primary_teacher', 'teacher'].includes(user.role)) {
      throw new HttpError(403, 'Your scope for this education level is read-only.', 'LEVEL_SCOPE_READ_ONLY');
    }
  }
}

export async function getCurrentAcademicYearId(schoolId: number): Promise<number> {
  const cur = (await db
    .prepare(`SELECT id FROM academic_years WHERE school_id = ? AND is_current = 1 ORDER BY id DESC LIMIT 1`)
    .get(schoolId)) as { id: number } | undefined;
  if (cur) return Number(cur.id);
  const anyYear = (await db
    .prepare(`SELECT id FROM academic_years WHERE school_id = ? ORDER BY id DESC LIMIT 1`)
    .get(schoolId)) as { id: number } | undefined;
  if (anyYear) return Number(anyYear.id);
  const yearNum = new Date().getUTCFullYear();
  const label = `${yearNum}/${yearNum + 1}`;
  const ins = await db
    .prepare(`INSERT INTO academic_years (school_id, name, start_date, end_date, is_current) VALUES (?, ?, ?, ?, 1)`)
    .run(schoolId, label, `${yearNum}-09-01`, `${yearNum + 1}-06-30`);
  return Number(ins.lastInsertRowid);
}

export async function generateUniqueAdmissionNo(schoolId: number, levelCode: string): Promise<string> {
  const prefix = levelCode.toUpperCase().slice(0, 3) || 'STU';
  const year = String(new Date().getUTCFullYear()).slice(-2);
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  const countRow = (await db
    .prepare(`SELECT COUNT(*) AS cnt FROM students WHERE school_id = ?`)
    .get(schoolId)) as { cnt: number };
  const seq = String(Number(countRow?.cnt ?? 0) + 1).padStart(4, '0');
  return `${prefix}-${year}-${seq}-${rand.slice(0, 3)}`;
}

export async function applyLevelPresetToSchool(params: {
  schoolId: number;
  levelCode: string;
  namingScheme?: string;
  streams?: string[];
  academicYearId?: number;
  actorUserId?: number | null;
}): Promise<{ classesCreated: number; subjectsCreated: number; learningAreasReady: number }> {
  const sel = await assertSchoolHasEducationLevel(params.schoolId, params.levelCode);
  const academicYearId = params.academicYearId || (await getCurrentAcademicYearId(params.schoolId));
  const code = sel.level_code.toUpperCase();

  let classesCreated = 0;
  let subjectsCreated = 0;
  let learningAreasReady = 0;

  if (code === 'NURSERY') {
    const scheme = params.namingScheme && NURSERY_CLASS_PRESETS[params.namingScheme] ? params.namingScheme : 'NURSERY_1_3';
    const preset = NURSERY_CLASS_PRESETS[scheme];
    const streams = params.streams && params.streams.length > 0 ? params.streams : [''];
    for (const cls of preset) {
      for (const stream of streams) {
        const cleanStream = stream.trim();
        const section = cleanStream ? `Stream ${cleanStream}` : 'Nursery';
        const existing = await db
          .prepare(
            `SELECT id FROM classes WHERE school_id = ? AND academic_year_id = ? AND name = ? AND section = ? LIMIT 1`
          )
          .get(params.schoolId, academicYearId, cls.name, section);
        if (!existing) {
          await db
            .prepare(
              `INSERT INTO classes (
                school_id, academic_year_id, name, section, level_order, min_promotion_average,
                education_system, pathway_type, name_en, name_fr, stream, stream_label,
                capacity, admission_eligible, is_active, education_level_id, min_age, max_age, sort_order
              ) VALUES (?, ?, ?, ?, ?, 0, 'ANGLOPHONE', 'GENERAL', ?, ?, ?, ?, 30, 1, 1, ?, ?, ?, ?)`
            )
            .run(
              params.schoolId,
              academicYearId,
              cls.name,
              section,
              cls.sort_order,
              cls.name_en,
              cls.name_fr,
              cleanStream,
              cleanStream,
              sel.education_level_id,
              cls.min_age,
              cls.max_age,
              cls.sort_order
            );
          classesCreated += 1;
        }
      }
    }

    // Clone default global learning areas into school scope if school has none yet
    const schoolAreaCount = (await db
      .prepare(`SELECT COUNT(*) AS cnt FROM nursery_learning_areas WHERE school_id = ?`)
      .get(params.schoolId)) as { cnt: number };
    if (Number(schoolAreaCount?.cnt ?? 0) === 0) {
      for (const area of DEFAULT_NURSERY_LEARNING_AREAS) {
        await db
          .prepare(
            `INSERT INTO nursery_learning_areas (
              school_id, education_level_id, code, name_en, name_fr, description, category, sort_order, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
          )
          .run(params.schoolId, sel.education_level_id, area.code, area.name_en, area.name_fr, area.description, area.category, area.sort_order);
        learningAreasReady += 1;
      }
    } else {
      learningAreasReady = Number(schoolAreaCount.cnt);
    }

    const schoolScaleCount = (await db
      .prepare(`SELECT COUNT(*) AS cnt FROM nursery_assessment_scales WHERE school_id = ?`)
      .get(params.schoolId)) as { cnt: number };
    if (Number(schoolScaleCount?.cnt ?? 0) === 0) {
      for (const sc of DEFAULT_NURSERY_SCALES) {
        await db
          .prepare(
            `INSERT INTO nursery_assessment_scales (
              school_id, code, label_en, label_fr, description, score_rank, color_hex, is_default, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
          )
          .run(params.schoolId, sc.code, sc.label_en, sc.label_fr, sc.description, sc.score_rank, sc.color_hex, sc.is_default);
      }
    }

    await db
      .prepare(`UPDATE school_education_levels SET naming_scheme = ?, updated_at = ? WHERE school_id = ? AND education_level_id = ?`)
      .run(scheme, new Date().toISOString().slice(0, 19).replace('T', ' '), params.schoolId, sel.education_level_id);
  }

  if (code === 'PRIMARY') {
    const scheme = params.namingScheme && PRIMARY_CLASS_PRESETS[params.namingScheme] ? params.namingScheme : 'CLASS_1_6';
    const preset = PRIMARY_CLASS_PRESETS[scheme];
    const streams = params.streams && params.streams.length > 0 ? params.streams : ['A'];
    for (const cls of preset) {
      for (const stream of streams) {
        const cleanStream = stream.trim();
        const section = cleanStream ? `Stream ${cleanStream}` : 'Primary';
        const existing = await db
          .prepare(
            `SELECT id FROM classes WHERE school_id = ? AND academic_year_id = ? AND name = ? AND section = ? LIMIT 1`
          )
          .get(params.schoolId, academicYearId, cls.name, section);
        if (!existing) {
          await db
            .prepare(
              `INSERT INTO classes (
                school_id, academic_year_id, name, section, level_order, min_promotion_average,
                education_system, pathway_type, name_en, name_fr, stream, stream_label,
                capacity, admission_eligible, is_active, education_level_id, min_age, max_age, sort_order
              ) VALUES (?, ?, ?, ?, ?, 10, 'ANGLOPHONE', 'GENERAL', ?, ?, ?, ?, 45, 1, 1, ?, ?, ?, ?)`
            )
            .run(
              params.schoolId,
              academicYearId,
              cls.name,
              section,
              cls.sort_order,
              cls.name_en,
              cls.name_fr,
              cleanStream,
              cleanStream,
              sel.education_level_id,
              cls.min_age,
              cls.max_age,
              cls.sort_order
            );
          classesCreated += 1;
        }
      }
    }

    for (const subj of DEFAULT_PRIMARY_SUBJECTS) {
      const existing = await db
        .prepare(`SELECT id FROM subjects WHERE school_id = ? AND code = ? LIMIT 1`)
        .get(params.schoolId, subj.code);
      if (!existing) {
        await db
          .prepare(
            `INSERT INTO subjects (
              school_id, name, code, coefficient, name_en, name_fr, subject_type,
              department, default_has_practical, is_active, education_level_id, category, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, 'CORE', 'Primary', 0, 1, ?, ?, ?)`
          )
          .run(
            params.schoolId,
            subj.name,
            subj.code,
            subj.coefficient,
            subj.name_en,
            subj.name_fr,
            sel.education_level_id,
            subj.category,
            subj.sort_order
          );
        subjectsCreated += 1;
      }
    }

    const existingWeight = await db
      .prepare(`SELECT id FROM primary_assessment_weights WHERE school_id = ? AND education_level_id = ? AND term_label = 'ALL' LIMIT 1`)
      .get(params.schoolId, sel.education_level_id);
    if (!existingWeight) {
      await db
        .prepare(
          `INSERT INTO primary_assessment_weights (
            school_id, education_level_id, term_label, exercises_pct, assignments_pct,
            ca_pct, tests_pct, midterm_pct, end_of_term_pct, end_of_year_pct,
            max_score, passing_score, updated_by
          ) VALUES (?, ?, 'ALL', 10, 10, 10, 10, 20, 40, 0, 20, 10, ?)`
        )
        .run(params.schoolId, sel.education_level_id, params.actorUserId ?? null);
    }

    await db
      .prepare(`UPDATE school_education_levels SET naming_scheme = ?, updated_at = ? WHERE school_id = ? AND education_level_id = ?`)
      .run(scheme, new Date().toISOString().slice(0, 19).replace('T', ' '), params.schoolId, sel.education_level_id);
  }

  return { classesCreated, subjectsCreated, learningAreasReady };
}

export async function getEffectiveNurseryLearningAreas(schoolId: number) {
  const custom = (await db
    .prepare(
      `SELECT * FROM nursery_learning_areas WHERE school_id = ? ORDER BY sort_order ASC, id ASC`
    )
    .all(schoolId)) as Array<Record<string, unknown>>;
  if (custom.length > 0) return custom;
  return (await db
    .prepare(
      `SELECT * FROM nursery_learning_areas WHERE school_id IS NULL ORDER BY sort_order ASC, id ASC`
    )
    .all()) as Array<Record<string, unknown>>;
}

export async function getEffectiveNurseryScales(schoolId: number) {
  const custom = (await db
    .prepare(
      `SELECT * FROM nursery_assessment_scales WHERE school_id = ? ORDER BY score_rank DESC, id ASC`
    )
    .all(schoolId)) as Array<Record<string, unknown>>;
  if (custom.length > 0) return custom;
  return (await db
    .prepare(
      `SELECT * FROM nursery_assessment_scales WHERE school_id IS NULL ORDER BY score_rank DESC, id ASC`
    )
    .all()) as Array<Record<string, unknown>>;
}

export async function getEffectivePrimaryWeights(schoolId: number, educationLevelId: number, termLabel = 'ALL') {
  const specific = (await db
    .prepare(
      `SELECT * FROM primary_assessment_weights WHERE school_id = ? AND education_level_id = ? AND term_label = ? LIMIT 1`
    )
    .get(schoolId, educationLevelId, termLabel)) as Record<string, unknown> | undefined;
  if (specific) return specific;
  const fallback = (await db
    .prepare(
      `SELECT * FROM primary_assessment_weights WHERE school_id = ? AND education_level_id = ? AND term_label = 'ALL' LIMIT 1`
    )
    .get(schoolId, educationLevelId)) as Record<string, unknown> | undefined;
  if (fallback) return fallback;
  return {
    term_label: 'ALL',
    exercises_pct: 10,
    assignments_pct: 10,
    ca_pct: 10,
    tests_pct: 10,
    midterm_pct: 20,
    end_of_term_pct: 40,
    end_of_year_pct: 0,
    max_score: 20,
    passing_score: 10,
  };
}

export function computeWeightedScore(
  inputs: {
    exercises?: number;
    assignments?: number;
    ca?: number;
    tests?: number;
    midterm?: number;
    endOfTerm?: number;
    endOfYear?: number;
  },
  weights: {
    exercises_pct: number;
    assignments_pct: number;
    ca_pct: number;
    tests_pct: number;
    midterm_pct: number;
    end_of_term_pct: number;
    end_of_year_pct: number;
    max_score: number;
  }
): { totalScore: number; percentage: number; gradeLetter: string; remarkEn: string; remarkFr: string } {
  const maxScore = Math.max(1, Number(weights.max_score || 20));
  const totalWeight =
    Number(weights.exercises_pct || 0) +
    Number(weights.assignments_pct || 0) +
    Number(weights.ca_pct || 0) +
    Number(weights.tests_pct || 0) +
    Number(weights.midterm_pct || 0) +
    Number(weights.end_of_term_pct || 0) +
    Number(weights.end_of_year_pct || 0);
  const denom = totalWeight > 0 ? totalWeight : 100;

  const weightedSum =
    (Number(inputs.exercises || 0) * Number(weights.exercises_pct || 0) +
      Number(inputs.assignments || 0) * Number(weights.assignments_pct || 0) +
      Number(inputs.ca || 0) * Number(weights.ca_pct || 0) +
      Number(inputs.tests || 0) * Number(weights.tests_pct || 0) +
      Number(inputs.midterm || 0) * Number(weights.midterm_pct || 0) +
      Number(inputs.endOfTerm || 0) * Number(weights.end_of_term_pct || 0) +
      Number(inputs.endOfYear || 0) * Number(weights.end_of_year_pct || 0)) /
    denom;

  const clamped = Math.max(0, Math.min(maxScore, Number(weightedSum.toFixed(2))));
  const pct = Number(((clamped / maxScore) * 100).toFixed(1));

  let gradeLetter = 'D';
  let remarkEn = 'Needs Improvement';
  let remarkFr = 'Insuffisant';
  if (pct >= 85) {
    gradeLetter = 'A+';
    remarkEn = 'Excellent';
    remarkFr = 'Excellent';
  } else if (pct >= 75) {
    gradeLetter = 'A';
    remarkEn = 'Very Good';
    remarkFr = 'Très Bien';
  } else if (pct >= 65) {
    gradeLetter = 'B';
    remarkEn = 'Good';
    remarkFr = 'Bien';
  } else if (pct >= 50) {
    gradeLetter = 'C';
    remarkEn = 'Pass / Satisfactory';
    remarkFr = 'Passable';
  } else if (pct >= 40) {
    gradeLetter = 'D';
    remarkEn = 'Fair / Weak';
    remarkFr = 'Faible';
  } else {
    gradeLetter = 'E';
    remarkEn = 'Below Average';
    remarkFr = 'Très Faible';
  }
  return { totalScore: clamped, percentage: pct, gradeLetter, remarkEn, remarkFr };
}

export async function getStudentAttendanceSummary(schoolId: number, studentId: number, startDate?: string, endDate?: string) {
  let rows: Array<{ status: string }>;
  if (startDate && endDate) {
    rows = (await db
      .prepare(
        `SELECT status FROM attendance WHERE school_id = ? AND student_id = ? AND attendance_date >= ? AND attendance_date <= ?`
      )
      .all(schoolId, studentId, startDate, endDate)) as Array<{ status: string }>;
  } else {
    rows = (await db
      .prepare(`SELECT status FROM attendance WHERE school_id = ? AND student_id = ?`)
      .all(schoolId, studentId)) as Array<{ status: string }>;
  }
  let present = 0;
  let absent = 0;
  let late = 0;
  let excused = 0;
  for (const r of rows) {
    const s = String(r.status || '').toUpperCase();
    if (s === 'PRESENT') present += 1;
    else if (s === 'ABSENT') absent += 1;
    else if (s === 'LATE') late += 1;
    else if (s === 'EXCUSED') excused += 1;
  }
  const total = rows.length;
  const ratePct = total > 0 ? Number((((present + late) / total) * 100).toFixed(1)) : 100;
  return { total, present, absent, late, excused, ratePct };
}
