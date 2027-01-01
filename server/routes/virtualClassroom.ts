import express from 'express';
import multer from 'multer';
import path from 'path';
import PDFDocument from 'pdfkit';
import { db, logAudit, logInfrastructureAudit } from '../db.ts';
import {
  authenticate,
  hasUserRole,
  requireRoles,
  requireSchoolContext,
  wrapRouterAsync,
} from '../security.ts';
import {
  deleteCloudObject,
  getCloudObjectByUuid,
  readCloudObjectBuffer,
  uploadCloudObject,
} from '../services/storageService.ts';
import {
  buildIceServersList,
  canUserAccessClassroom,
  computeAttendanceStatus,
  createLiveKitRoomToken,
  createWhiteboardVersionSnapshot,
  ensureDefaultWhiteboard,
  generateRoomUuid,
  getClassroomById,
  getMaskedVirtualClassroomPlatformConfig,
  getSchoolVirtualClassroomConfig,
  getVirtualClassroomAnalytics,
  getVirtualClassroomPlatformConfig,
  inviteClassStudentsToRoom,
  isClassroomModerator,
  isLevelEnabledByPlatform,
  isSchoolAdminRole,
  isTeacherOrCoordinatorRole,
  logClassroomEvent,
  normalizeTemplateGroups,
  normalizeWhiteboardMode,
  nowUtcSql,
  resolveStudentClassIdsForUser,
  safeJsonParse,
  saveVirtualClassroomPlatformConfig,
  syncLiveKitEnvToDatabase,
  testLiveKitConnection,
  tryStartLiveKitEgress,
  tryStopLiveKitEgress,
  type EducationLevelCode,
} from '../services/virtualClassroomService.ts';
import {
  broadcastToClassroom,
  disconnectUserFromClassroom,
  getOnlineUserIds,
} from '../services/virtualClassroomWs.ts';

export const virtualClassroomRouter = wrapRouterAsync(express.Router());

const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

function getSafeExt(originalName: string): string {
  const ext = path.extname(originalName || '').replace(/^\./, '').toLowerCase();
  if (/^[a-z0-9]{1,8}$/.test(ext)) return ext;
  return 'bin';
}

function isAllowedMaterialExt(ext: string): boolean {
  return ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'png', 'jpg', 'jpeg', 'webp', 'txt', 'csv', 'mp4', 'webm', 'mp3', 'wav', 'zip'].includes(ext);
}

function isAllowedRecordingMime(mime: string): boolean {
  const m = mime.toLowerCase();
  return m.startsWith('video/') || m.startsWith('audio/') || m === 'application/octet-stream';
}

async function resolveSchoolEducationLevelForClass(schoolId: number, classId: number | null): Promise<EducationLevelCode> {
  if (!classId) return 'SECONDARY';
  const row = (await db
    .prepare(
      `SELECT el.code
       FROM classes c
       LEFT JOIN education_levels el ON el.id = c.education_level_id
       WHERE c.id = ? AND c.school_id = ?
       LIMIT 1`
    )
    .get(classId, schoolId)) as { code?: string } | undefined;
  const code = String(row?.code || 'SECONDARY').toUpperCase();
  if (code === 'NURSERY' || code === 'PRIMARY' || code === 'SECONDARY') return code;
  return 'SECONDARY';
}

// =========================================================================
// SUPER ADMIN CONFIGURATION & PLATFORM ANALYTICS
// =========================================================================

virtualClassroomRouter.get(
  '/super-admin/virtual-classroom/config',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const config = await getMaskedVirtualClassroomPlatformConfig();
    res.json({ config });
  }
);

virtualClassroomRouter.put(
  '/super-admin/virtual-classroom/config',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const before = await getMaskedVirtualClassroomPlatformConfig();
    const updated = await saveVirtualClassroomPlatformConfig(
      (req.body ?? {}) as Record<string, unknown>,
      req.user!.id
    );
    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'VIRTUAL_CLASSROOM',
      configKey: 'platform_config',
      previousValue: { provider: before.provider, enabled_globally: before.enabled_globally },
      newValue: {
        provider: updated.provider,
        enabled_globally: updated.enabled_globally,
        livekit_url: updated.livekit_url,
        livekit_configured: updated.livekit_configured,
      },
      status: 'SUCCESS',
      ipAddress: req.ip || '',
    });
    res.json({ config: updated });
  }
);

virtualClassroomRouter.post(
  '/super-admin/virtual-classroom/config/test',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const result = await testLiveKitConnection();
    res.json(result);
  }
);

virtualClassroomRouter.post(
  '/super-admin/virtual-classroom/config/sync-env',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const syncResult = await syncLiveKitEnvToDatabase(true);
    const config = await getMaskedVirtualClassroomPlatformConfig();
    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'VIRTUAL_CLASSROOM',
      configKey: 'livekit_env_sync',
      previousValue: {},
      newValue: { synced: syncResult.synced, source: syncResult.source, effective_provider: config.effective_provider },
      status: syncResult.synced || config.livekit_configured ? 'SUCCESS' : 'FAILED',
      ipAddress: req.ip || '',
    });
    res.json({ ...syncResult, config });
  }
);

virtualClassroomRouter.get(
  '/super-admin/virtual-classroom/schools',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const schools = (await db
      .prepare(
        `SELECT s.id, s.name, s.slug, s.subscription_status,
                COALESCE(c.enabled, 1) AS vc_enabled,
                COALESCE(c.allow_recording, 1) AS allow_recording,
                COALESCE(c.max_participants, 60) AS max_participants,
                COALESCE(c.max_concurrent_rooms, 10) AS max_concurrent_rooms,
                (SELECT COUNT(*) FROM virtual_classrooms vc WHERE vc.school_id = s.id) AS total_classes,
                (SELECT COUNT(*) FROM virtual_classrooms vc WHERE vc.school_id = s.id AND vc.status = 'LIVE') AS live_classes
         FROM schools s
         LEFT JOIN virtual_classroom_school_configs c ON c.school_id = s.id
         ORDER BY s.name ASC`
      )
      .all()) as Array<Record<string, unknown>>;
    res.json({ schools });
  }
);

virtualClassroomRouter.get(
  '/super-admin/virtual-classroom/schools/:schoolId',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.schoolId);
    if (!Number.isFinite(schoolId) || schoolId <= 0) {
      res.status(400).json({ error: 'Invalid school ID.' });
      return;
    }
    const config = await getSchoolVirtualClassroomConfig(schoolId);
    res.json({ config });
  }
);

virtualClassroomRouter.put(
  '/super-admin/virtual-classroom/schools/:schoolId',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.schoolId);
    const school = await db.prepare(`SELECT id FROM schools WHERE id = ?`).get(schoolId);
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const existing = await getSchoolVirtualClassroomConfig(schoolId);
    const allowedLevels = Array.isArray(body.allowed_levels)
      ? body.allowed_levels.map((l) => String(l).toUpperCase()).filter((l) => ['NURSERY', 'PRIMARY', 'SECONDARY'].includes(l))
      : existing.allowed_levels;
    const toBit = (v: unknown, fb: number) => (v === undefined ? fb : v === true || v === 1 || v === '1' ? 1 : 0);

    await db
      .prepare(
        `INSERT INTO virtual_classroom_school_configs (
           school_id, enabled, allow_recording, require_guardian_consent,
           max_participants, max_concurrent_rooms, waiting_room_default,
           min_attendance_minutes, default_video_quality, allowed_levels_json,
           teacher_can_create, teacher_can_record,
           whiteboard_enabled, whiteboard_max_pages, whiteboard_max_asset_mb,
           whiteboard_pdf_import_enabled, whiteboard_default_mode,
           whiteboard_allowed_templates_json, whiteboard_storage_quota_mb,
           updated_by, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (school_id) DO UPDATE SET
           enabled = EXCLUDED.enabled,
           allow_recording = EXCLUDED.allow_recording,
           require_guardian_consent = EXCLUDED.require_guardian_consent,
           max_participants = EXCLUDED.max_participants,
           max_concurrent_rooms = EXCLUDED.max_concurrent_rooms,
           waiting_room_default = EXCLUDED.waiting_room_default,
           min_attendance_minutes = EXCLUDED.min_attendance_minutes,
           default_video_quality = EXCLUDED.default_video_quality,
           allowed_levels_json = EXCLUDED.allowed_levels_json,
           teacher_can_create = EXCLUDED.teacher_can_create,
           teacher_can_record = EXCLUDED.teacher_can_record,
           whiteboard_enabled = EXCLUDED.whiteboard_enabled,
           whiteboard_max_pages = EXCLUDED.whiteboard_max_pages,
           whiteboard_max_asset_mb = EXCLUDED.whiteboard_max_asset_mb,
           whiteboard_pdf_import_enabled = EXCLUDED.whiteboard_pdf_import_enabled,
           whiteboard_default_mode = EXCLUDED.whiteboard_default_mode,
           whiteboard_allowed_templates_json = EXCLUDED.whiteboard_allowed_templates_json,
           whiteboard_storage_quota_mb = EXCLUDED.whiteboard_storage_quota_mb,
           updated_by = EXCLUDED.updated_by,
           updated_at = EXCLUDED.updated_at`
      )
      .run(
        schoolId,
        toBit(body.enabled, existing.enabled),
        toBit(body.allow_recording, existing.allow_recording),
        toBit(body.require_guardian_consent, existing.require_guardian_consent),
        Math.max(2, Math.min(500, Number(body.max_participants ?? existing.max_participants))),
        Math.max(1, Math.min(100, Number(body.max_concurrent_rooms ?? existing.max_concurrent_rooms))),
        toBit(body.waiting_room_default, existing.waiting_room_default),
        Math.max(1, Math.min(180, Number(body.min_attendance_minutes ?? existing.min_attendance_minutes))),
        ['AUTO', 'LOW', 'AUDIO_ONLY', 'HD'].includes(String(body.default_video_quality || '').toUpperCase())
          ? String(body.default_video_quality).toUpperCase()
          : existing.default_video_quality,
        JSON.stringify(allowedLevels.length ? allowedLevels : ['NURSERY', 'PRIMARY', 'SECONDARY']),
        toBit(body.teacher_can_create, existing.teacher_can_create),
        toBit(body.teacher_can_record, existing.teacher_can_record),
        toBit(body.whiteboard_enabled, existing.whiteboard_enabled),
        Math.max(5, Math.min(100, Number(body.whiteboard_max_pages ?? existing.whiteboard_max_pages))),
        Math.max(2, Math.min(100, Number(body.whiteboard_max_asset_mb ?? existing.whiteboard_max_asset_mb))),
        toBit(body.whiteboard_pdf_import_enabled, existing.whiteboard_pdf_import_enabled),
        normalizeWhiteboardMode(body.whiteboard_default_mode ?? existing.whiteboard_default_mode),
        JSON.stringify(
          normalizeTemplateGroups(
            body.whiteboard_allowed_templates ?? body.whiteboard_allowed_templates_json ?? existing.whiteboard_allowed_templates
          )
        ),
        Math.max(100, Math.min(50000, Number(body.whiteboard_storage_quota_mb ?? existing.whiteboard_storage_quota_mb))),
        req.user!.id,
        nowUtcSql()
      );

    await logAudit({
      schoolId,
      actorUserId: req.user!.id,
      entityType: 'VIRTUAL_CLASSROOM_CONFIG',
      entityId: schoolId,
      action: 'SUPER_ADMIN_UPDATE_SCHOOL_VC_CONFIG',
      details: { enabled: toBit(body.enabled, existing.enabled) },
      ipAddress: req.ip || '',
    });

    res.json({ config: await getSchoolVirtualClassroomConfig(schoolId) });
  }
);

virtualClassroomRouter.get(
  '/super-admin/virtual-classroom/analytics',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const analytics = await getVirtualClassroomAnalytics(null);
    res.json({ analytics });
  }
);

// =========================================================================
// SCHOOL ADMIN CONFIGURATION & ANALYTICS
// =========================================================================

virtualClassroomRouter.get(
  '/school/virtual-classroom/config',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const schoolId = req.effectiveSchoolId!;
    const plat = await getVirtualClassroomPlatformConfig();
    const config = await getSchoolVirtualClassroomConfig(schoolId);
    res.json({
      config,
      platform: {
        enabled_globally: plat.enabled_globally,
        effective_provider: plat.effective_provider,
        livekit_configured: Boolean(plat.livekit_url && plat.livekit_api_key && plat.livekit_api_secret),
        allow_recording_global: plat.allow_recording_global,
        nursery_enabled: plat.nursery_enabled,
        primary_enabled: plat.primary_enabled,
        secondary_enabled: plat.secondary_enabled,
        default_max_participants: plat.default_max_participants,
        max_concurrent_rooms_per_school: plat.max_concurrent_rooms_per_school,
        max_lesson_duration_minutes: plat.max_lesson_duration_minutes,
        recording_retention_days: plat.recording_retention_days,
        whiteboard_enabled_global: plat.whiteboard_enabled_global,
        whiteboard_max_pages: plat.whiteboard_max_pages,
        whiteboard_max_asset_mb: plat.whiteboard_max_asset_mb,
        whiteboard_pdf_import_enabled: plat.whiteboard_pdf_import_enabled,
        whiteboard_allowed_templates: plat.whiteboard_allowed_templates,
        whiteboard_storage_quota_mb: plat.whiteboard_storage_quota_mb,
      },
    });
  }
);

virtualClassroomRouter.put(
  '/school/virtual-classroom/config',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    if (!isSchoolAdminRole(req.user!)) {
      res.status(403).json({ error: 'Only school administrators can update Virtual Classroom settings.' });
      return;
    }
    const schoolId = req.effectiveSchoolId!;
    const plat = await getVirtualClassroomPlatformConfig();
    const existing = await getSchoolVirtualClassroomConfig(schoolId);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const toBit = (v: unknown, fb: number) => (v === undefined ? fb : v === true || v === 1 || v === '1' ? 1 : 0);
    const allowedLevels = Array.isArray(body.allowed_levels)
      ? body.allowed_levels.map((l) => String(l).toUpperCase()).filter((l) => ['NURSERY', 'PRIMARY', 'SECONDARY'].includes(l))
      : existing.allowed_levels;

    await db
      .prepare(
        `INSERT INTO virtual_classroom_school_configs (
           school_id, enabled, allow_recording, require_guardian_consent,
           max_participants, max_concurrent_rooms, waiting_room_default,
           min_attendance_minutes, default_video_quality, allowed_levels_json,
           teacher_can_create, teacher_can_record,
           whiteboard_enabled, whiteboard_max_pages, whiteboard_max_asset_mb,
           whiteboard_pdf_import_enabled, whiteboard_default_mode,
           whiteboard_allowed_templates_json, whiteboard_storage_quota_mb,
           updated_by, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (school_id) DO UPDATE SET
           enabled = EXCLUDED.enabled,
           allow_recording = EXCLUDED.allow_recording,
           require_guardian_consent = EXCLUDED.require_guardian_consent,
           max_participants = EXCLUDED.max_participants,
           max_concurrent_rooms = EXCLUDED.max_concurrent_rooms,
           waiting_room_default = EXCLUDED.waiting_room_default,
           min_attendance_minutes = EXCLUDED.min_attendance_minutes,
           default_video_quality = EXCLUDED.default_video_quality,
           allowed_levels_json = EXCLUDED.allowed_levels_json,
           teacher_can_create = EXCLUDED.teacher_can_create,
           teacher_can_record = EXCLUDED.teacher_can_record,
           whiteboard_enabled = EXCLUDED.whiteboard_enabled,
           whiteboard_max_pages = EXCLUDED.whiteboard_max_pages,
           whiteboard_max_asset_mb = EXCLUDED.whiteboard_max_asset_mb,
           whiteboard_pdf_import_enabled = EXCLUDED.whiteboard_pdf_import_enabled,
           whiteboard_default_mode = EXCLUDED.whiteboard_default_mode,
           whiteboard_allowed_templates_json = EXCLUDED.whiteboard_allowed_templates_json,
           whiteboard_storage_quota_mb = EXCLUDED.whiteboard_storage_quota_mb,
           updated_by = EXCLUDED.updated_by,
           updated_at = EXCLUDED.updated_at`
      )
      .run(
        schoolId,
        toBit(body.enabled, existing.enabled),
        plat.allow_recording_global ? toBit(body.allow_recording, existing.allow_recording) : 0,
        plat.require_guardian_consent ? 1 : toBit(body.require_guardian_consent, existing.require_guardian_consent),
        Math.min(plat.default_max_participants, Math.max(2, Number(body.max_participants ?? existing.max_participants))),
        Math.min(plat.max_concurrent_rooms_per_school, Math.max(1, Number(body.max_concurrent_rooms ?? existing.max_concurrent_rooms))),
        toBit(body.waiting_room_default, existing.waiting_room_default),
        Math.max(1, Math.min(180, Number(body.min_attendance_minutes ?? existing.min_attendance_minutes))),
        ['AUTO', 'LOW', 'AUDIO_ONLY', 'HD'].includes(String(body.default_video_quality || '').toUpperCase())
          ? String(body.default_video_quality).toUpperCase()
          : existing.default_video_quality,
        JSON.stringify(allowedLevels.length ? allowedLevels : ['NURSERY', 'PRIMARY', 'SECONDARY']),
        toBit(body.teacher_can_create, existing.teacher_can_create),
        toBit(body.teacher_can_record, existing.teacher_can_record),
        plat.whiteboard_enabled_global ? toBit(body.whiteboard_enabled, existing.whiteboard_enabled) : 0,
        Math.min(plat.whiteboard_max_pages, Math.max(5, Number(body.whiteboard_max_pages ?? existing.whiteboard_max_pages))),
        Math.min(plat.whiteboard_max_asset_mb, Math.max(2, Number(body.whiteboard_max_asset_mb ?? existing.whiteboard_max_asset_mb))),
        plat.whiteboard_pdf_import_enabled ? toBit(body.whiteboard_pdf_import_enabled, existing.whiteboard_pdf_import_enabled) : 0,
        normalizeWhiteboardMode(body.whiteboard_default_mode ?? existing.whiteboard_default_mode),
        JSON.stringify(
          normalizeTemplateGroups(
            body.whiteboard_allowed_templates ?? body.whiteboard_allowed_templates_json ?? existing.whiteboard_allowed_templates
          ).filter((t) => plat.whiteboard_allowed_templates.includes(t))
        ),
        Math.min(plat.whiteboard_storage_quota_mb, Math.max(100, Number(body.whiteboard_storage_quota_mb ?? existing.whiteboard_storage_quota_mb))),
        req.user!.id,
        nowUtcSql()
      );

    await logAudit({
      schoolId,
      actorUserId: req.user!.id,
      entityType: 'VIRTUAL_CLASSROOM_CONFIG',
      entityId: schoolId,
      action: 'SCHOOL_ADMIN_UPDATE_VC_CONFIG',
      details: body,
      ipAddress: req.ip || '',
    });

    res.json({ config: await getSchoolVirtualClassroomConfig(schoolId) });
  }
);

virtualClassroomRouter.get(
  '/school/virtual-classroom/analytics',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    if (!isSchoolAdminRole(req.user!) && req.user!.role !== 'platform_super_admin') {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    const analytics = await getVirtualClassroomAnalytics(req.effectiveSchoolId!);
    res.json({ analytics });
  }
);

virtualClassroomRouter.get(
  '/school/virtual-classroom/meta',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const schoolId = req.effectiveSchoolId!;
    const isAdmin = isSchoolAdminRole(req.user!);
    const allClassesRaw = (await db
      .prepare(
        `SELECT c.id, c.name, c.level_order, c.section, c.education_level_id,
                COALESCE(el.code, '') AS raw_level_code,
                COALESCE(el.name_en, '') AS raw_level_name
         FROM classes c
         LEFT JOIN education_levels el ON el.id = c.education_level_id
         WHERE c.school_id = ?
         ORDER BY c.level_order ASC, c.name ASC`
      )
      .all(schoolId)) as Array<Record<string, unknown>>;

    const inferLevel = (rawCode: string, name: string, section: string): EducationLevelCode => {
      const code = rawCode.toUpperCase();
      if (code === 'NURSERY' || code === 'PRIMARY' || code === 'SECONDARY') return code;
      const hay = `${name} ${section}`.toLowerCase();
      if (/nursery|maternelle|pre-?nursery|kg|kinder|petite|moyenne|grande section|ecole maternelle/.test(hay)) return 'NURSERY';
      if (/primary|primaire|class\s*[1-6]|cp|ce[12]|cm[12]|sil\b|grade\s*[1-6]/.test(hay)) return 'PRIMARY';
      return 'SECONDARY';
    };

    const assignedClassIds = new Set<number>();
    const classSubjectMap = new Map<number, Set<number>>();
    try {
      const taRows = (await db
        .prepare(`SELECT class_id, subject_id, teacher_user_id FROM teacher_assignments WHERE school_id = ?`)
        .all(schoolId)) as Array<{ class_id: number; subject_id: number | null; teacher_user_id: number }>;
      for (const ta of taRows) {
        if (Number(ta.teacher_user_id) === req.user!.id) assignedClassIds.add(Number(ta.class_id));
        if (ta.subject_id) {
          let s = classSubjectMap.get(Number(ta.class_id));
          if (!s) { s = new Set<number>(); classSubjectMap.set(Number(ta.class_id), s); }
          s.add(Number(ta.subject_id));
        }
      }
    } catch {
      // teacher_assignments may not exist in older fixtures
    }
    try {
      const csaRows = (await db
        .prepare(`SELECT class_id, subject_id FROM class_subject_assignments WHERE school_id = ?`)
        .all(schoolId)) as Array<{ class_id: number; subject_id: number }>;
      for (const csa of csaRows) {
        let s = classSubjectMap.get(Number(csa.class_id));
        if (!s) { s = new Set<number>(); classSubjectMap.set(Number(csa.class_id), s); }
        s.add(Number(csa.subject_id));
      }
    } catch {
      // ignore if absent
    }

    const levelLabelMap: Record<EducationLevelCode, string> = {
      NURSERY: 'Nursery / Maternelle',
      PRIMARY: 'Primary / Primaire',
      SECONDARY: 'Secondary / Secondaire',
    };
    const levelOrderMap: Record<EducationLevelCode, number> = { NURSERY: 1, PRIMARY: 2, SECONDARY: 3 };

    const effectiveClasses = allClassesRaw
      .map((c) => {
        const levelCode = inferLevel(
          String(c.raw_level_code || ''),
          String(c.name || ''),
          String(c.section || '')
        );
        const id = Number(c.id);
        return {
          id,
          name: String(c.name || ''),
          section: String(c.section || ''),
          education_level_code: levelCode,
          education_level_name: String(c.raw_level_name || levelLabelMap[levelCode]),
          level_order: Number(c.level_order ?? 1),
          is_assigned: isAdmin || assignedClassIds.has(id),
          subject_ids: Array.from(classSubjectMap.get(id) || []),
        };
      })
      .sort((a, b) => {
        const lo = levelOrderMap[a.education_level_code] - levelOrderMap[b.education_level_code];
        if (lo !== 0) return lo;
        if (a.level_order !== b.level_order) return a.level_order - b.level_order;
        return a.name.localeCompare(b.name);
      });

    const educationLevels = (['NURSERY', 'PRIMARY', 'SECONDARY'] as EducationLevelCode[]).map((code) => ({
      code,
      label: levelLabelMap[code],
      class_count: effectiveClasses.filter((c) => c.education_level_code === code).length,
    }));

    const subjects = (await db
      .prepare(`SELECT id, name, code FROM subjects WHERE school_id = ? ORDER BY name ASC`)
      .all(schoolId)) as Array<Record<string, unknown>>;

    const teachers = (await db
      .prepare(
        `SELECT id, full_name, email, role FROM users
         WHERE school_id = ? AND is_active = 1
           AND role IN ('teacher','nursery_teacher','primary_teacher','hod','vice_principal','principal','academic_coordinator','nursery_coordinator','primary_coordinator')
         ORDER BY full_name ASC`
      )
      .all(schoolId)) as Array<Record<string, unknown>>;

    res.json({ classes: effectiveClasses, education_levels: educationLevels, subjects, teachers });
  }
);

virtualClassroomRouter.get(
  '/school/virtual-classroom/report.csv',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    if (!isSchoolAdminRole(req.user!) && req.user!.role !== 'platform_super_admin') {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    const schoolId = req.effectiveSchoolId!;
    const rows = (await db
      .prepare(
        `SELECT vc.id, vc.title, vc.education_level_code, vc.status, vc.scheduled_start, vc.scheduled_end,
                vc.started_at, vc.ended_at, c.name AS class_name, s.name AS subject_name, u.full_name AS teacher_name,
                (SELECT COUNT(*) FROM virtual_classroom_participants p WHERE p.classroom_id = vc.id AND p.role_in_room = 'STUDENT' AND p.attendance_status IN ('PRESENT','LATE')) AS attended_count,
                (SELECT COUNT(*) FROM virtual_classroom_participants p WHERE p.classroom_id = vc.id AND p.role_in_room = 'STUDENT') AS total_invited
         FROM virtual_classrooms vc
         LEFT JOIN classes c ON c.id = vc.class_id
         LEFT JOIN subjects s ON s.id = vc.subject_id
         LEFT JOIN users u ON u.id = vc.teacher_user_id
         WHERE vc.school_id = ?
         ORDER BY vc.scheduled_start DESC`
      )
      .all(schoolId)) as Array<Record<string, unknown>>;

    const headers = ['ID', 'Title', 'Level', 'Class', 'Subject', 'Teacher', 'Status', 'Scheduled Start', 'Scheduled End', 'Started At', 'Ended At', 'Attended', 'Invited'];
    const lines = [
      headers.map(csvCell).join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.title,
          r.education_level_code,
          r.class_name || '',
          r.subject_name || '',
          r.teacher_name || '',
          r.status,
          r.scheduled_start,
          r.scheduled_end,
          r.started_at || '',
          r.ended_at || '',
          r.attended_count || 0,
          r.total_invited || 0,
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="virtual-classroom-report.csv"');
    res.send(lines.join('\n'));
  }
);

// =========================================================================
// CLASSROOM CRUD & LIFECYCLE
// =========================================================================

virtualClassroomRouter.get(
  '/virtual-classrooms',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const schoolId = req.effectiveSchoolId!;
    const user = req.user!;
    const statusFilter = String(req.query.status || '').toUpperCase();
    const levelFilter = String(req.query.level || '').toUpperCase();
    const isAdmin = isSchoolAdminRole(user);

    const conditions: string[] = ['vc.school_id = ?'];
    const params: unknown[] = [schoolId];

    if (['SCHEDULED', 'LIVE', 'PAUSED', 'ENDED', 'CANCELLED'].includes(statusFilter)) {
      conditions.push('vc.status = ?');
      params.push(statusFilter);
    }
    if (['NURSERY', 'PRIMARY', 'SECONDARY'].includes(levelFilter)) {
      conditions.push('vc.education_level_code = ?');
      params.push(levelFilter);
    }

    if (hasUserRole(user, 'student')) {
      const classIds = await resolveStudentClassIdsForUser(schoolId, user.id);
      if (classIds.length > 0) {
        conditions.push(
          `(vc.class_id IN (${classIds.map(() => '?').join(',')}) OR vc.class_id IS NULL OR EXISTS (SELECT 1 FROM virtual_classroom_participants vp WHERE vp.classroom_id = vc.id AND vp.user_id = ?))`
        );
        params.push(...classIds, user.id);
      } else {
        conditions.push(
          `(vc.class_id IS NULL OR EXISTS (SELECT 1 FROM virtual_classroom_participants vp WHERE vp.classroom_id = vc.id AND vp.user_id = ?))`
        );
        params.push(user.id);
      }
    } else if (!isAdmin) {
      // Teachers see their own classes + co-teaching + invited
      conditions.push(
        `(vc.teacher_user_id = ? OR vc.co_teacher_user_ids_json LIKE ? OR EXISTS (SELECT 1 FROM virtual_classroom_participants vp WHERE vp.classroom_id = vc.id AND vp.user_id = ?))`
      );
      params.push(user.id, `%${user.id}%`, user.id);
    }

    const rows = (await db
      .prepare(
        `SELECT vc.*,
                c.name AS class_name,
                s.name AS subject_name,
                u.full_name AS teacher_name,
                (SELECT COUNT(*) FROM virtual_classroom_participants p WHERE p.classroom_id = vc.id) AS participant_count,
                (SELECT COUNT(*) FROM virtual_classroom_recordings r WHERE r.classroom_id = vc.id AND r.status = 'READY' ${hasUserRole(user, 'student') ? 'AND r.available_to_students = 1' : ''}) AS recording_count,
                (SELECT COUNT(*) FROM virtual_classroom_materials m WHERE m.classroom_id = vc.id) AS material_count
         FROM virtual_classrooms vc
         LEFT JOIN classes c ON c.id = vc.class_id
         LEFT JOIN subjects s ON s.id = vc.subject_id
         LEFT JOIN users u ON u.id = vc.teacher_user_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY
           CASE vc.status WHEN 'LIVE' THEN 0 WHEN 'PAUSED' THEN 1 WHEN 'SCHEDULED' THEN 2 WHEN 'ENDED' THEN 3 ELSE 4 END,
           vc.scheduled_start DESC
         LIMIT 200`
      )
      .all(...params)) as Array<Record<string, unknown>>;

    const enriched = rows.map((r) => ({
      ...r,
      online_count: getOnlineUserIds(Number(r.id)).length,
    }));

    const plat = await getVirtualClassroomPlatformConfig();
    const schoolCfg = await getSchoolVirtualClassroomConfig(schoolId);

    res.json({
      classrooms: enriched,
      config: {
        enabled: plat.enabled_globally === 1 && schoolCfg.enabled === 1,
        effective_provider: plat.effective_provider,
        livekit_configured: Boolean(plat.livekit_url && plat.livekit_api_key && plat.livekit_api_secret),
        livekit_source: plat.livekit_source,
        teacher_can_create: schoolCfg.teacher_can_create === 1,
        allow_recording: plat.allow_recording_global === 1 && schoolCfg.allow_recording === 1,
        allowed_levels: schoolCfg.allowed_levels,
      },
    });
  }
);

virtualClassroomRouter.post(
  '/virtual-classrooms',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const schoolId = req.effectiveSchoolId!;
    const user = req.user!;
    const isStudentCreator = hasUserRole(user, 'student') && !isTeacherOrCoordinatorRole(user);
    if (!isTeacherOrCoordinatorRole(user) && !isStudentCreator) {
      res.status(403).json({ error: 'Only teachers, administrators, and enrolled students can create classrooms.' });
      return;
    }

    const plat = await getVirtualClassroomPlatformConfig();
    const schoolCfg = await getSchoolVirtualClassroomConfig(schoolId);
    if (!plat.enabled_globally || !schoolCfg.enabled) {
      res.status(403).json({ error: 'Virtual Classroom is currently disabled for this school.' });
      return;
    }
    if (!isStudentCreator && !isSchoolAdminRole(user) && !schoolCfg.teacher_can_create) {
      res.status(403).json({ error: 'Teachers do not currently have permission to create virtual classrooms.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = String(body.title || '').trim().slice(0, 180);
    if (!title) {
      res.status(400).json({ error: 'Class title is required.' });
      return;
    }

    let classId = body.class_id ? Number(body.class_id) : null;
    if (isStudentCreator && !classId) {
      const stuClassIds = await resolveStudentClassIdsForUser(schoolId, user.id);
      if (stuClassIds.length > 0) classId = stuClassIds[0];
    }
    if (classId) {
      const cls = await db.prepare(`SELECT id FROM classes WHERE id = ? AND school_id = ?`).get(classId, schoolId);
      if (!cls) {
        res.status(400).json({ error: 'Selected class does not belong to this school.' });
        return;
      }
    }

    const subjectId = body.subject_id ? Number(body.subject_id) : null;
    if (subjectId) {
      const subj = await db.prepare(`SELECT id FROM subjects WHERE id = ? AND school_id = ?`).get(subjectId, schoolId);
      if (!subj) {
        res.status(400).json({ error: 'Selected subject does not belong to this school.' });
        return;
      }
    }

    const levelCodeRaw = String(body.education_level_code || '').toUpperCase();
    const levelCode: EducationLevelCode =
      levelCodeRaw === 'NURSERY' || levelCodeRaw === 'PRIMARY' || levelCodeRaw === 'SECONDARY'
        ? levelCodeRaw
        : await resolveSchoolEducationLevelForClass(schoolId, classId);

    if (!isLevelEnabledByPlatform(plat, levelCode) || !schoolCfg.allowed_levels.includes(levelCode)) {
      res.status(403).json({ error: `Virtual Classroom is disabled for ${levelCode} education.` });
      return;
    }

    const startNow = body.start_now === true || body.start_now === 1;
    if (startNow) {
      const liveCnt = (await db
        .prepare(`SELECT COUNT(*) AS cnt FROM virtual_classrooms WHERE school_id = ? AND status = 'LIVE'`)
        .get(schoolId)) as { cnt: number };
      if (Number(liveCnt?.cnt ?? 0) >= schoolCfg.max_concurrent_rooms) {
        res.status(409).json({
          error: `Maximum concurrent live classes (${schoolCfg.max_concurrent_rooms}) reached for your school.`,
        });
        return;
      }
    }

    const teacherUserId =
      isSchoolAdminRole(user) && body.teacher_user_id ? Number(body.teacher_user_id) : user.id;

    // Verify teacher belongs to this school
    const teacherCheck = await db
      .prepare(`SELECT id FROM users WHERE id = ? AND (school_id = ? OR role = 'platform_super_admin')`)
      .get(teacherUserId, schoolId);
    if (!teacherCheck) {
      res.status(400).json({ error: 'Selected teacher does not belong to this school.' });
      return;
    }

    const nowIso = new Date();
    const scheduledStart = startNow
      ? nowIso.toISOString()
      : String(body.scheduled_start || nowIso.toISOString());
    const defaultEnd = new Date(nowIso.getTime() + 60 * 60 * 1000).toISOString();
    const scheduledEnd = startNow ? defaultEnd : String(body.scheduled_end || defaultEnd);

    const maxParticipants = Math.min(
      schoolCfg.max_participants,
      Math.max(2, Number(body.max_participants ?? schoolCfg.max_participants))
    );

    const sessionKind: 'TEACHER_CLASS' | 'STUDENT_STUDY' =
      isStudentCreator || String(body.session_kind || '').toUpperCase() === 'STUDENT_STUDY'
        ? 'STUDENT_STUDY'
        : 'TEACHER_CLASS';
    const roomUuid = generateRoomUuid();
    const status = startNow ? 'LIVE' : 'SCHEDULED';
    const created = (await db
      .prepare(
        `INSERT INTO virtual_classrooms (
           room_uuid, school_id, academic_year_id, term_label, department_id,
           class_id, subject_id, education_level_code, teacher_user_id, co_teacher_user_ids_json,
           title, description, objectives, required_materials,
           scheduled_start, scheduled_end, timezone, recurrence_rule,
           status, started_at, max_participants, waiting_room_enabled, room_locked,
           chat_enabled, student_mic_allowed, student_cam_allowed, student_screen_allowed,
           recording_enabled, min_attendance_minutes, language, session_kind
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING *`
      )
      .get(
        roomUuid,
        schoolId,
        body.academic_year_id ? Number(body.academic_year_id) : null,
        String(body.term_label || 'Term 1').slice(0, 40),
        body.department_id ? Number(body.department_id) : null,
        classId,
        subjectId,
        levelCode,
        teacherUserId,
        JSON.stringify(Array.isArray(body.co_teacher_user_ids) ? body.co_teacher_user_ids.map(Number).filter(Boolean) : []),
        title,
        String(body.description || '').slice(0, 2000),
        String(body.objectives || '').slice(0, 1500),
        String(body.required_materials || '').slice(0, 1000),
        scheduledStart,
        scheduledEnd,
        String(body.timezone || 'Africa/Douala'),
        ['NONE', 'DAILY', 'WEEKLY'].includes(String(body.recurrence_rule || '').toUpperCase())
          ? String(body.recurrence_rule).toUpperCase()
          : 'NONE',
        status,
        startNow ? nowUtcSql() : null,
        maxParticipants,
        sessionKind === 'STUDENT_STUDY'
          ? 0
          : body.waiting_room_enabled === undefined
            ? schoolCfg.waiting_room_default
            : body.waiting_room_enabled ? 1 : 0,
        body.chat_enabled === undefined ? plat.allow_chat_default : body.chat_enabled ? 1 : 0,
        body.student_mic_allowed === undefined ? 1 : body.student_mic_allowed ? 1 : 0,
        body.student_cam_allowed === undefined ? 1 : body.student_cam_allowed ? 1 : 0,
        sessionKind === 'STUDENT_STUDY' || body.student_screen_allowed ? 1 : 0,
        sessionKind === 'STUDENT_STUDY'
          ? 0
          : plat.allow_recording_global && schoolCfg.allow_recording && body.recording_enabled !== false ? 1 : 0,
        Math.max(1, Math.min(180, Number(body.min_attendance_minutes ?? schoolCfg.min_attendance_minutes))),
        body.language === 'fr' ? 'fr' : 'en',
        sessionKind
      )) as Record<string, unknown>;

    const classroomId = Number(created.id);
    await db
      .prepare(
        `INSERT INTO virtual_classroom_participants (
           classroom_id, school_id, user_id, role_in_room, admission_status,
           can_draw_whiteboard, can_share_screen, attendance_status
         ) VALUES (?, ?, ?, 'TEACHER', 'ADMITTED', 1, 1, 'PRESENT')
         ON CONFLICT (classroom_id, user_id) DO NOTHING`
      )
      .run(classroomId, schoolId, teacherUserId);

    await ensureDefaultWhiteboard(classroomId, schoolId, teacherUserId);
    const invitedCount = await inviteClassStudentsToRoom(created as unknown as Parameters<typeof inviteClassStudentsToRoom>[0]);

    await logClassroomEvent({
      classroomId,
      schoolId,
      actorUserId: user.id,
      eventType: startNow ? 'CLASS_STARTED_INSTANT' : 'CLASS_SCHEDULED',
      details: { title, invitedCount, levelCode },
    });

    res.status(201).json({ classroom: created, invitedCount });
  }
);

virtualClassroomRouter.get(
  '/virtual-classrooms/:id',
  authenticate,
  async (req, res) => {
    const id = Number(req.params.id);
    const room = await getClassroomById(id);
    if (!room) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = await canUserAccessClassroom(req.user!, room);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied.' });
      return;
    }

    const meta = (await db
      .prepare(
        `SELECT c.name AS class_name, s.name AS subject_name, u.full_name AS teacher_name
         FROM virtual_classrooms vc
         LEFT JOIN classes c ON c.id = vc.class_id
         LEFT JOIN subjects s ON s.id = vc.subject_id
         LEFT JOIN users u ON u.id = vc.teacher_user_id
         WHERE vc.id = ?`
      )
      .get(room.id)) as Record<string, unknown> | undefined;

    const participants = (await db
      .prepare(
        `SELECT p.*, u.full_name, u.email, u.role
         FROM virtual_classroom_participants p
         JOIN users u ON u.id = p.user_id
         WHERE p.classroom_id = ?
         ORDER BY CASE p.role_in_room WHEN 'TEACHER' THEN 0 WHEN 'CO_TEACHER' THEN 1 ELSE 2 END, u.full_name ASC`
      )
      .all(room.id)) as Array<Record<string, unknown>>;

    const onlineSet = new Set(getOnlineUserIds(room.id));
    res.json({
      classroom: { ...room, ...meta },
      roleInRoom: access.roleInRoom,
      isModerator: isClassroomModerator(req.user!, room),
      onlineUserIds: Array.from(onlineSet),
      participants: participants.map((p) => ({ ...p, is_online: onlineSet.has(Number(p.user_id)) })),
    });
  }
);

virtualClassroomRouter.patch(
  '/virtual-classrooms/:id',
  authenticate,
  async (req, res) => {
    const id = Number(req.params.id);
    const room = await getClassroomById(id);
    if (!room) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    if (!isClassroomModerator(req.user!, room)) {
      res.status(403).json({ error: 'Only the class host or administrator can edit this lesson.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    await db
      .prepare(
        `UPDATE virtual_classrooms SET
           title = ?,
           description = ?,
           objectives = ?,
           required_materials = ?,
           scheduled_start = ?,
           scheduled_end = ?,
           updated_at = ?
         WHERE id = ?`
      )
      .run(
        body.title !== undefined ? String(body.title).trim().slice(0, 180) : room.title,
        body.description !== undefined ? String(body.description).slice(0, 2000) : room.description,
        body.objectives !== undefined ? String(body.objectives).slice(0, 1500) : room.objectives,
        body.required_materials !== undefined ? String(body.required_materials).slice(0, 1000) : room.required_materials,
        body.scheduled_start !== undefined ? String(body.scheduled_start) : room.scheduled_start,
        body.scheduled_end !== undefined ? String(body.scheduled_end) : room.scheduled_end,
        nowUtcSql(),
        room.id
      );
    const updated = await getClassroomById(room.id);
    broadcastToClassroom(room.id, { type: 'room:updated', classroom: updated });
    res.json({ classroom: updated });
  }
);

virtualClassroomRouter.post('/virtual-classrooms/:id/start', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) {
    res.status(404).json({ error: 'Virtual classroom not found.' });
    return;
  }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher or administrator can start this class.' });
    return;
  }
  const schoolCfg = await getSchoolVirtualClassroomConfig(room.school_id);
  const liveCnt = (await db
    .prepare(`SELECT COUNT(*) AS cnt FROM virtual_classrooms WHERE school_id = ? AND status = 'LIVE' AND id <> ?`)
    .get(room.school_id, room.id)) as { cnt: number };
  if (Number(liveCnt?.cnt ?? 0) >= schoolCfg.max_concurrent_rooms) {
    res.status(409).json({
      error: `Maximum concurrent live classes (${schoolCfg.max_concurrent_rooms}) reached.`,
    });
    return;
  }
  const startedAt = room.started_at || nowUtcSql();
  await db
    .prepare(`UPDATE virtual_classrooms SET status = 'LIVE', started_at = ?, updated_at = ? WHERE id = ?`)
    .run(startedAt, nowUtcSql(), room.id);
  await inviteClassStudentsToRoom(room);
  const updated = await getClassroomById(room.id);
  broadcastToClassroom(room.id, { type: 'room:status', status: 'LIVE', classroom: updated });
  await logClassroomEvent({
    classroomId: room.id,
    schoolId: room.school_id,
    actorUserId: req.user!.id,
    eventType: 'CLASS_STARTED',
  });
  res.json({ classroom: updated });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/pause', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) {
    res.status(404).json({ error: 'Virtual classroom not found.' });
    return;
  }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the host can pause this class.' });
    return;
  }
  await db
    .prepare(`UPDATE virtual_classrooms SET status = 'PAUSED', updated_at = ? WHERE id = ?`)
    .run(nowUtcSql(), room.id);
  const updated = await getClassroomById(room.id);
  broadcastToClassroom(room.id, { type: 'room:status', status: 'PAUSED', classroom: updated });
  res.json({ classroom: updated });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/end', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) {
    res.status(404).json({ error: 'Virtual classroom not found.' });
    return;
  }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the host can end this class.' });
    return;
  }
  const endedAt = nowUtcSql();
  await db
    .prepare(`UPDATE virtual_classrooms SET status = 'ENDED', ended_at = ?, recording_active = 0, updated_at = ? WHERE id = ?`)
    .run(endedAt, endedAt, room.id);
  const updated = await getClassroomById(room.id);
  broadcastToClassroom(room.id, { type: 'room:status', status: 'ENDED', classroom: updated });
  // Disconnect active non-host participants cleanly so nobody remains stuck in an ended live session
  const onlineIds = getOnlineUserIds(room.id);
  setTimeout(() => {
    for (const uid of onlineIds) {
      if (uid !== room.teacher_user_id && uid !== req.user!.id) {
        disconnectUserFromClassroom(room.id, uid, 'This class has ended.');
      }
    }
  }, 150);
  await logClassroomEvent({
    classroomId: room.id,
    schoolId: room.school_id,
    actorUserId: req.user!.id,
    eventType: 'CLASS_ENDED',
  });
  res.json({ classroom: updated });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/cancel', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) {
    res.status(404).json({ error: 'Virtual classroom not found.' });
    return;
  }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the host can cancel this class.' });
    return;
  }
  await db
    .prepare(`UPDATE virtual_classrooms SET status = 'CANCELLED', updated_at = ? WHERE id = ?`)
    .run(nowUtcSql(), room.id);
  const updated = await getClassroomById(room.id);
  broadcastToClassroom(room.id, { type: 'room:status', status: 'CANCELLED', classroom: updated });
  res.json({ classroom: updated });
});

virtualClassroomRouter.delete('/virtual-classrooms/:id', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) {
    res.status(404).json({ error: 'Virtual classroom not found.' });
    return;
  }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher or administrator can delete this class.' });
    return;
  }
  if (room.status === 'LIVE') {
    res.status(409).json({ error: 'End the live class before deleting it.' });
    return;
  }
  await db.prepare(`DELETE FROM virtual_classrooms WHERE id = ?`).run(room.id);
  res.json({ ok: true });
});

// =========================================================================
// JOIN TOKEN (SHORT-LIVED LIVEKIT OR DIRECT WEBRTC + WS)
// =========================================================================

virtualClassroomRouter.post('/virtual-classrooms/:id/join-token', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) {
    res.status(404).json({ error: 'Virtual classroom not found.' });
    return;
  }
  const user = req.user!;
  const access = await canUserAccessClassroom(user, room);
  if (!access.allowed) {
    res.status(403).json({ error: access.reason || 'Access denied.' });
    return;
  }

  const plat = await getVirtualClassroomPlatformConfig();
  const schoolCfg = await getSchoolVirtualClassroomConfig(room.school_id);
  if (!plat.enabled_globally || !schoolCfg.enabled) {
    res.status(403).json({ error: 'Virtual Classroom is currently disabled.' });
    return;
  }

  const isMod = isClassroomModerator(user, room);
  if (room.status === 'CANCELLED') {
    res.status(409).json({ error: 'This class has been cancelled.' });
    return;
  }
  if (!isMod && room.status === 'ENDED') {
    res.status(409).json({ error: 'This class has already ended. Review materials or recordings instead.' });
    return;
  }

  const existingPart = (await db
    .prepare(`SELECT * FROM virtual_classroom_participants WHERE classroom_id = ? AND user_id = ?`)
    .get(room.id, user.id)) as Record<string, unknown> | undefined;

  if (!isMod && (existingPart?.admission_status === 'BANNED' || existingPart?.admission_status === 'REMOVED')) {
    res.status(403).json({ error: 'You have been removed from this classroom by the teacher.' });
    return;
  }

  if (!isMod && room.room_locked === 1 && existingPart?.admission_status !== 'ADMITTED') {
    res.status(423).json({ error: 'This classroom is currently locked by the teacher.' });
    return;
  }

  const onlineCount = getOnlineUserIds(room.id).length;
  if (!isMod && onlineCount >= room.max_participants && !getOnlineUserIds(room.id).includes(user.id)) {
    res.status(429).json({ error: 'Classroom has reached its maximum participant capacity.' });
    return;
  }

  const admissionStatus = isMod
    ? 'ADMITTED'
    : existingPart?.admission_status === 'ADMITTED'
      ? 'ADMITTED'
      : room.waiting_room_enabled === 1
        ? 'WAITING'
        : 'ADMITTED';

    const isPeerStudy = room.session_kind === 'STUDENT_STUDY';
    await db
      .prepare(
        `INSERT INTO virtual_classroom_participants (
           classroom_id, school_id, user_id, role_in_room, admission_status,
           can_draw_whiteboard, can_share_screen, joined_at, last_seen_at, attendance_status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (classroom_id, user_id) DO UPDATE SET
           last_seen_at = EXCLUDED.last_seen_at,
           role_in_room = EXCLUDED.role_in_room,
           can_draw_whiteboard = GREATEST(virtual_classroom_participants.can_draw_whiteboard, EXCLUDED.can_draw_whiteboard),
           can_share_screen = GREATEST(virtual_classroom_participants.can_share_screen, EXCLUDED.can_share_screen)`
      )
      .run(
        room.id,
        room.school_id,
        user.id,
        access.roleInRoom,
        admissionStatus,
        isMod || isPeerStudy ? 1 : 0,
        isMod || (isPeerStudy && room.student_screen_allowed === 1) ? 1 : 0,
        admissionStatus === 'ADMITTED' ? nowUtcSql() : null,
        nowUtcSql(),
        admissionStatus === 'ADMITTED' ? 'PARTIAL' : 'ABSENT'
      );

  const canPublish =
    isMod || (admissionStatus === 'ADMITTED' && (room.student_mic_allowed === 1 || room.student_cam_allowed === 1));
  const livekit =
    admissionStatus === 'ADMITTED'
      ? await createLiveKitRoomToken({
          roomUuid: room.room_uuid,
          userId: user.id,
          userName: user.full_name,
          roleInRoom: access.roleInRoom,
          canPublish,
          canPublishData: admissionStatus === 'ADMITTED',
          ttlSeconds: Math.min(4 * 3600, plat.max_lesson_duration_minutes * 60 + 1800),
        })
      : null;

  const myPart = (await db
    .prepare(`SELECT * FROM virtual_classroom_participants WHERE classroom_id = ? AND user_id = ?`)
    .get(room.id, user.id)) as Record<string, unknown>;

  res.json({
    mode: livekit ? 'LIVEKIT' : 'WEBRTC_DIRECT',
    classroom: room,
    roleInRoom: access.roleInRoom,
    isModerator: isMod,
    admissionStatus,
    permissions: {
      canDrawWhiteboard: isMod || Number(myPart?.can_draw_whiteboard ?? 0) === 1,
      canShareScreen: isMod || Number(myPart?.can_share_screen ?? 0) === 1 || room.student_screen_allowed === 1,
      canChat: isMod || room.chat_enabled === 1,
      isMutedByHost: Number(myPart?.is_muted_by_host ?? 0) === 1,
      studentMicAllowed: room.student_mic_allowed === 1,
      studentCamAllowed: room.student_cam_allowed === 1,
      canRecord: isMod && plat.allow_recording_global === 1 && schoolCfg.allow_recording === 1 && (isSchoolAdminRole(user) || schoolCfg.teacher_can_record === 1),
    },
    livekit: livekit ? { url: livekit.url, token: livekit.token } : null,
    iceServers: buildIceServersList(plat),
    defaultVideoQuality: schoolCfg.default_video_quality || plat.default_video_quality,
    wsPath: `/ws/virtual-classroom?classroomId=${room.id}`,
  });
});

// =========================================================================
// MODERATION CONTROLS (HOST / CO-TEACHER / ADMIN ONLY)
// =========================================================================

virtualClassroomRouter.post('/virtual-classrooms/:id/moderation', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) {
    res.status(404).json({ error: 'Virtual classroom not found.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const action = String(body.action || '').toUpperCase();

  // Any authenticated admitted participant may submit an abuse report
  if (action === 'REPORT_ABUSE') {
    const access = await canUserAccessClassroom(req.user!, room);
    if (!access.allowed) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    await logClassroomEvent({
      classroomId: room.id,
      schoolId: room.school_id,
      actorUserId: req.user!.id,
      eventType: 'ABUSE_REPORT',
      details: {
        targetUserId: body.target_user_id ? Number(body.target_user_id) : null,
        reason: String(body.reason || '').slice(0, 500),
      },
    });
    res.json({ ok: true, message: 'Report submitted to school administration.' });
    return;
  }

  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the host or co-teacher can perform moderation actions.' });
    return;
  }

  const targetUserId = body.target_user_id ? Number(body.target_user_id) : 0;

  switch (action) {
    case 'LOCK_ROOM':
      await db.prepare(`UPDATE virtual_classrooms SET room_locked = 1, updated_at = ? WHERE id = ?`).run(nowUtcSql(), room.id);
      break;
    case 'UNLOCK_ROOM':
      await db.prepare(`UPDATE virtual_classrooms SET room_locked = 0, updated_at = ? WHERE id = ?`).run(nowUtcSql(), room.id);
      break;
    case 'TOGGLE_CHAT':
      await db.prepare(`UPDATE virtual_classrooms SET chat_enabled = ?, updated_at = ? WHERE id = ?`).run(body.enabled ? 1 : 0, nowUtcSql(), room.id);
      break;
    case 'TOGGLE_WAITING_ROOM':
      await db.prepare(`UPDATE virtual_classrooms SET waiting_room_enabled = ?, updated_at = ? WHERE id = ?`).run(body.enabled ? 1 : 0, nowUtcSql(), room.id);
      break;
    case 'TOGGLE_STUDENT_MIC':
      await db.prepare(`UPDATE virtual_classrooms SET student_mic_allowed = ?, updated_at = ? WHERE id = ?`).run(body.enabled ? 1 : 0, nowUtcSql(), room.id);
      break;
    case 'TOGGLE_STUDENT_CAM':
      await db.prepare(`UPDATE virtual_classrooms SET student_cam_allowed = ?, updated_at = ? WHERE id = ?`).run(body.enabled ? 1 : 0, nowUtcSql(), room.id);
      break;
    case 'TOGGLE_STUDENT_SCREEN':
      await db.prepare(`UPDATE virtual_classrooms SET student_screen_allowed = ?, updated_at = ? WHERE id = ?`).run(body.enabled ? 1 : 0, nowUtcSql(), room.id);
      break;
    case 'MUTE_ALL':
      await db
        .prepare(
          `UPDATE virtual_classroom_participants SET is_muted_by_host = 1
           WHERE classroom_id = ? AND role_in_room = 'STUDENT'`
        )
        .run(room.id);
      break;
    case 'UNMUTE_ALL':
      await db
        .prepare(`UPDATE virtual_classroom_participants SET is_muted_by_host = 0 WHERE classroom_id = ?`)
        .run(room.id);
      break;
    case 'MUTE_USER':
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      await db
        .prepare(`UPDATE virtual_classroom_participants SET is_muted_by_host = 1 WHERE classroom_id = ? AND user_id = ?`)
        .run(room.id, targetUserId);
      break;
    case 'UNMUTE_USER':
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      await db
        .prepare(`UPDATE virtual_classroom_participants SET is_muted_by_host = 0 WHERE classroom_id = ? AND user_id = ?`)
        .run(room.id, targetUserId);
      break;
    case 'ADMIT_USER':
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      await db
        .prepare(
          `UPDATE virtual_classroom_participants
           SET admission_status = 'ADMITTED', joined_at = COALESCE(joined_at, ?), attendance_status = CASE WHEN attendance_status = 'ABSENT' THEN 'PARTIAL' ELSE attendance_status END
           WHERE classroom_id = ? AND user_id = ?`
        )
        .run(nowUtcSql(), room.id, targetUserId);
      break;
    case 'ADMIT_ALL':
      await db
        .prepare(
          `UPDATE virtual_classroom_participants
           SET admission_status = 'ADMITTED', joined_at = COALESCE(joined_at, ?), attendance_status = CASE WHEN attendance_status = 'ABSENT' THEN 'PARTIAL' ELSE attendance_status END
           WHERE classroom_id = ? AND admission_status = 'WAITING'`
        )
        .run(nowUtcSql(), room.id);
      break;
    case 'REMOVE_USER':
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      await db
        .prepare(`UPDATE virtual_classroom_participants SET admission_status = 'REMOVED' WHERE classroom_id = ? AND user_id = ?`)
        .run(room.id, targetUserId);
      disconnectUserFromClassroom(room.id, targetUserId, 'Removed by teacher');
      break;
    case 'BAN_USER':
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      await db
        .prepare(`UPDATE virtual_classroom_participants SET admission_status = 'BANNED' WHERE classroom_id = ? AND user_id = ?`)
        .run(room.id, targetUserId);
      disconnectUserFromClassroom(room.id, targetUserId, 'Banned from this classroom');
      break;
    case 'GRANT_WHITEBOARD':
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      await db
        .prepare(`UPDATE virtual_classroom_participants SET can_draw_whiteboard = 1 WHERE classroom_id = ? AND user_id = ?`)
        .run(room.id, targetUserId);
      break;
    case 'REVOKE_WHITEBOARD':
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      await db
        .prepare(`UPDATE virtual_classroom_participants SET can_draw_whiteboard = 0 WHERE classroom_id = ? AND user_id = ?`)
        .run(room.id, targetUserId);
      break;
    case 'LOWER_HAND':
      if (targetUserId) {
        await db
          .prepare(`UPDATE virtual_classroom_participants SET hand_raised = 0, hand_raised_at = NULL WHERE classroom_id = ? AND user_id = ?`)
          .run(room.id, targetUserId);
      } else {
        await db
          .prepare(`UPDATE virtual_classroom_participants SET hand_raised = 0, hand_raised_at = NULL WHERE classroom_id = ?`)
          .run(room.id);
      }
      break;
    case 'LOWER_ALL_HANDS':
      await db
        .prepare(`UPDATE virtual_classroom_participants SET hand_raised = 0, hand_raised_at = NULL WHERE classroom_id = ?`)
        .run(room.id);
      break;
    case 'ALLOW_ALL_WHITEBOARD':
      await db
        .prepare(`UPDATE virtual_classroom_participants SET can_draw_whiteboard = 1 WHERE classroom_id = ? AND role_in_room = 'STUDENT'`)
        .run(room.id);
      await db
        .prepare(`UPDATE virtual_classroom_whiteboards SET board_mode = 'COLLABORATIVE', updated_by = ?, updated_at = ? WHERE classroom_id = ?`)
        .run(req.user!.id, nowUtcSql(), room.id);
      broadcastToClassroom(room.id, { type: 'whiteboard:mode', boardMode: 'COLLABORATIVE', updatedBy: req.user!.id });
      break;
    case 'REVOKE_ALL_WHITEBOARD':
      await db
        .prepare(`UPDATE virtual_classroom_participants SET can_draw_whiteboard = 0 WHERE classroom_id = ? AND role_in_room = 'STUDENT'`)
        .run(room.id);
      await db
        .prepare(`UPDATE virtual_classroom_whiteboards SET board_mode = 'TEACHER_ONLY', updated_by = ?, updated_at = ? WHERE classroom_id = ?`)
        .run(req.user!.id, nowUtcSql(), room.id);
      broadcastToClassroom(room.id, { type: 'whiteboard:mode', boardMode: 'TEACHER_ONLY', updatedBy: req.user!.id });
      break;
    case 'SET_WHITEBOARD_MODE': {
      const nextMode = normalizeWhiteboardMode(body.mode ?? body.boardMode);
      await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
      await db
        .prepare(`UPDATE virtual_classroom_whiteboards SET board_mode = ?, updated_by = ?, updated_at = ? WHERE classroom_id = ?`)
        .run(nextMode, req.user!.id, nowUtcSql(), room.id);
      broadcastToClassroom(room.id, { type: 'whiteboard:mode', boardMode: nextMode, updatedBy: req.user!.id });
      break;
    }
    case 'REQUEST_UNMUTE':
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      await db
        .prepare(`UPDATE virtual_classroom_participants SET is_muted_by_host = 0 WHERE classroom_id = ? AND user_id = ?`)
        .run(room.id, targetUserId);
      broadcastToClassroom(
        room.id,
        { type: 'media:request_unmute', fromUserId: req.user!.id, fromUserName: req.user!.full_name },
        { targetUserIds: [targetUserId] }
      );
      break;
    case 'PIN_VIDEO':
      broadcastToClassroom(room.id, { type: 'room:pinned', targetUserId: targetUserId || null, byUserId: req.user!.id });
      break;
    case 'ASSIGN_CO_TEACHER':
    case 'PROMOTE_CO_TEACHER': {
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      const u = await db.prepare(`SELECT id FROM users WHERE id = ? AND school_id = ?`).get(targetUserId, room.school_id);
      if (!u) { res.status(404).json({ error: 'User not found in this school.' }); return; }
      const co = new Set(safeJsonParse<number[]>(room.co_teacher_user_ids_json, []));
      co.add(targetUserId);
      await db
        .prepare(`UPDATE virtual_classrooms SET co_teacher_user_ids_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify(Array.from(co)), nowUtcSql(), room.id);
      await db
        .prepare(
          `INSERT INTO virtual_classroom_participants (classroom_id, school_id, user_id, role_in_room, admission_status, can_draw_whiteboard, can_share_screen)
           VALUES (?, ?, ?, 'CO_TEACHER', 'ADMITTED', 1, 1)
           ON CONFLICT (classroom_id, user_id) DO UPDATE SET role_in_room = 'CO_TEACHER', admission_status = 'ADMITTED', can_draw_whiteboard = 1, can_share_screen = 1`
        )
        .run(room.id, room.school_id, targetUserId);
      break;
    }
    case 'DEMOTE_CO_TEACHER': {
      if (!targetUserId) { res.status(400).json({ error: 'target_user_id required.' }); return; }
      const co = new Set(safeJsonParse<number[]>(room.co_teacher_user_ids_json, []));
      co.delete(targetUserId);
      await db
        .prepare(`UPDATE virtual_classrooms SET co_teacher_user_ids_json = ?, updated_at = ? WHERE id = ?`)
        .run(JSON.stringify(Array.from(co)), nowUtcSql(), room.id);
      await db
        .prepare(`UPDATE virtual_classroom_participants SET role_in_room = 'STUDENT', can_share_screen = 0 WHERE classroom_id = ? AND user_id = ?`)
        .run(room.id, targetUserId);
      break;
    }
    default:
      res.status(400).json({ error: `Unknown moderation action: ${action}` });
      return;
  }

  const updatedRoom = await getClassroomById(room.id);
  const participants = (await db
    .prepare(
      `SELECT p.*, u.full_name, u.email, u.role
       FROM virtual_classroom_participants p
       JOIN users u ON u.id = p.user_id
       WHERE p.classroom_id = ?`
    )
    .all(room.id)) as Array<Record<string, unknown>>;

  broadcastToClassroom(room.id, {
    type: 'moderation:updated',
    action,
    targetUserId: targetUserId || null,
    classroom: updatedRoom,
    participants,
  });

  await logClassroomEvent({
    classroomId: room.id,
    schoolId: room.school_id,
    actorUserId: req.user!.id,
    eventType: `MOD_${action}`,
    details: { targetUserId: targetUserId || null },
  });

  res.json({ ok: true, classroom: updatedRoom, participants });
});

// =========================================================================
// COLLABORATIVE WHITEBOARD
// =========================================================================

// =========================================================================
// WHITEBOARD LIBRARY (LIST / SEARCH / FILTER)
// =========================================================================

virtualClassroomRouter.get('/virtual-classrooms/whiteboards/library', authenticate, requireSchoolContext, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const isAdmin = isSchoolAdminRole(req.user!);
  const isTeacher = isTeacherOrCoordinatorRole(req.user!);
  const search = String(req.query.q || '').trim().toLowerCase();
  const archivedFilter = req.query.archived === '1' ? 1 : 0;
  const subjectId = req.query.subjectId ? Number(req.query.subjectId) : null;
  const classId = req.query.classId ? Number(req.query.classId) : null;

  const params: unknown[] = [schoolId, archivedFilter];
  let where = `wb.school_id = ? AND wb.is_archived = ?`;

  if (!isAdmin && !isTeacher) {
    // Students only see published boards from their classes or classrooms they joined
    const studentClasses = await resolveStudentClassIdsForUser(req.user!.id, schoolId);
    if (studentClasses.length > 0) {
      const ph = studentClasses.map(() => '?').join(',');
      where += ` AND wb.is_published_to_students = 1 AND (vc.class_id IN (${ph}) OR EXISTS (SELECT 1 FROM virtual_classroom_participants p WHERE p.classroom_id = wb.classroom_id AND p.user_id = ?))`;
      params.push(...studentClasses, req.user!.id);
    } else {
      where += ` AND wb.is_published_to_students = 1 AND EXISTS (SELECT 1 FROM virtual_classroom_participants p WHERE p.classroom_id = wb.classroom_id AND p.user_id = ?)`;
      params.push(req.user!.id);
    }
  } else if (!isAdmin) {
    where += ` AND (vc.teacher_user_id = ? OR EXISTS (SELECT 1 FROM virtual_classroom_participants p WHERE p.classroom_id = wb.classroom_id AND p.user_id = ?))`;
    params.push(req.user!.id, req.user!.id);
  }

  if (subjectId) {
    where += ` AND COALESCE(wb.subject_id, vc.subject_id) = ?`;
    params.push(subjectId);
  }
  if (classId) {
    where += ` AND COALESCE(wb.class_id, vc.class_id) = ?`;
    params.push(classId);
  }

  const rows = (await db
    .prepare(
      `SELECT wb.id, wb.classroom_id, wb.school_id, wb.title, wb.board_mode,
              COALESCE(wb.subject_id, vc.subject_id) AS subject_id,
              COALESCE(wb.class_id, vc.class_id) AS class_id,
              COALESCE(NULLIF(wb.term_label, ''), vc.term_label) AS term_label,
              wb.is_archived, wb.is_published_to_students, wb.presentation_sync,
              wb.active_page_index, wb.version, wb.last_saved_at, wb.updated_at, wb.created_at,
              wb.pages_json,
              vc.title AS classroom_title, vc.status AS classroom_status,
              vc.education_level_code, vc.teacher_user_id,
              u.full_name AS teacher_name,
              c.name AS class_name,
              s.name AS subject_name,
              (SELECT COUNT(*) FROM virtual_classroom_whiteboard_versions v WHERE v.whiteboard_id = wb.id) AS version_count
       FROM virtual_classroom_whiteboards wb
       JOIN virtual_classrooms vc ON vc.id = wb.classroom_id
       LEFT JOIN users u ON u.id = vc.teacher_user_id
       LEFT JOIN classes c ON c.id = COALESCE(wb.class_id, vc.class_id)
       LEFT JOIN subjects s ON s.id = COALESCE(wb.subject_id, vc.subject_id)
       WHERE ${where}
       ORDER BY wb.updated_at DESC
       LIMIT 100`
    )
    .all(...params)) as Array<Record<string, unknown>>;

  const filtered = rows
    .filter((r) => {
      if (!search) return true;
      const hay = `${String(r.title || '')} ${String(r.classroom_title || '')} ${String(r.class_name || '')} ${String(r.subject_name || '')} ${String(r.teacher_name || '')}`.toLowerCase();
      return hay.includes(search);
    })
    .map((r) => {
      const parsedPages = safeJsonParse<unknown[]>(r.pages_json, []);
      return {
        id: r.id,
        classroom_id: r.classroom_id,
        title: r.title,
        board_mode: normalizeWhiteboardMode(r.board_mode),
        subject_id: r.subject_id,
        class_id: r.class_id,
        term_label: r.term_label,
        is_archived: Number(r.is_archived ?? 0),
        is_published_to_students: Number(r.is_published_to_students ?? 0),
        presentation_sync: Number(r.presentation_sync ?? 1),
        page_count: parsedPages.length,
        version: Number(r.version ?? 1),
        version_count: Number(r.version_count ?? 0),
        last_saved_at: r.last_saved_at,
        updated_at: r.updated_at,
        classroom_title: r.classroom_title,
        classroom_status: r.classroom_status,
        education_level_code: r.education_level_code,
        teacher_name: r.teacher_name,
        class_name: r.class_name,
        subject_name: r.subject_name,
      };
    });

  res.json({ boards: filtered });
});

virtualClassroomRouter.get('/virtual-classrooms/:id/whiteboard', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const wb = await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
  const schoolCfg = await getSchoolVirtualClassroomConfig(room.school_id);
  const assets = (await db
    .prepare(
      `SELECT id, file_uuid, asset_type, original_filename, page_count, mime_type, size_bytes, created_at
       FROM virtual_classroom_whiteboard_assets
       WHERE classroom_id = ? AND school_id = ?
       ORDER BY id DESC`
    )
    .all(room.id, room.school_id)) as Array<Record<string, unknown>>;

  res.json({
    whiteboard: {
      ...wb,
      board_mode: normalizeWhiteboardMode(wb.board_mode),
      presentation_sync: Number(wb.presentation_sync ?? 1) === 1,
      is_archived: Number(wb.is_archived ?? 0) === 1,
      is_published_to_students: Number(wb.is_published_to_students ?? 0) === 1,
      settings: safeJsonParse(wb.settings_json, {}),
      pages: safeJsonParse(wb.pages_json, [{ id: 'page-1', name: 'Page 1', background: 'plain', strokes: [] }]),
      assets,
    },
    config: {
      enabled: schoolCfg.whiteboard_enabled === 1,
      maxPages: schoolCfg.whiteboard_max_pages,
      maxAssetMb: schoolCfg.whiteboard_max_asset_mb,
      pdfImportEnabled: schoolCfg.whiteboard_pdf_import_enabled === 1,
      allowedTemplates: schoolCfg.whiteboard_allowed_templates,
    },
  });
});

virtualClassroomRouter.put('/virtual-classrooms/:id/whiteboard', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const wb = await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
  const boardMode = normalizeWhiteboardMode(wb.board_mode);
  const isMod = isClassroomModerator(req.user!, room);
  if (!isMod) {
    if (boardMode === 'READ_ONLY') {
      res.status(403).json({ error: 'Whiteboard is in read-only mode.' });
      return;
    }
    if (boardMode !== 'COLLABORATIVE') {
      const p = (await db
        .prepare(`SELECT can_draw_whiteboard FROM virtual_classroom_participants WHERE classroom_id = ? AND user_id = ?`)
        .get(room.id, req.user!.id)) as { can_draw_whiteboard?: number } | undefined;
      if (Number(p?.can_draw_whiteboard ?? 0) !== 1) {
        res.status(403).json({ error: 'Whiteboard editing is locked for students.' });
        return;
      }
    }
  }
  const schoolCfg = await getSchoolVirtualClassroomConfig(room.school_id);
  const maxPages = Math.max(5, Math.min(100, schoolCfg.whiteboard_max_pages || 40));
  const body = (req.body ?? {}) as Record<string, unknown>;
  const pages = Array.isArray(body.pages) ? body.pages.slice(0, maxPages) : [];
  if (pages.length === 0) {
    res.status(400).json({ error: 'At least one whiteboard page is required.' });
    return;
  }
  const activeIdx = Math.max(0, Math.min(Math.max(0, pages.length - 1), Number(body.activePageIndex ?? 0)));
  const savedAt = nowUtcSql();
  const nextVersion = Number(wb.version ?? 1) + 1;

  if (body.saveSnapshot === true) {
    await createWhiteboardVersionSnapshot({
      whiteboardId: Number(wb.id),
      classroomId: room.id,
      schoolId: room.school_id,
      label: String(body.snapshotLabel || 'Manual Save').slice(0, 120),
      pagesJson: JSON.stringify(pages),
      activePageIndex: activeIdx,
      versionNumber: nextVersion,
      userId: req.user!.id,
    });
  }

  await db
    .prepare(
      `UPDATE virtual_classroom_whiteboards
       SET pages_json = ?, active_page_index = ?, title = COALESCE(?, title),
           version = ?, updated_by = ?, updated_at = ?, last_saved_at = ?
       WHERE classroom_id = ?`
    )
    .run(
      JSON.stringify(pages),
      activeIdx,
      body.title ? String(body.title).slice(0, 120) : null,
      nextVersion,
      req.user!.id,
      savedAt,
      savedAt,
      room.id
    );

  broadcastToClassroom(
    room.id,
    {
      type: 'whiteboard:state',
      pages,
      activePageIndex: activeIdx,
      boardMode,
      presentationSync: Number(wb.presentation_sync ?? 1) === 1,
      version: nextVersion,
    },
    { excludeUserId: req.user!.id }
  );
  res.json({ ok: true, activePageIndex: activeIdx, version: nextVersion, last_saved_at: savedAt });
});

virtualClassroomRouter.patch('/virtual-classrooms/:id/whiteboard/meta', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only teachers or administrators can update whiteboard settings.' });
    return;
  }
  const wb = await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 120) || String(wb.title) : String(wb.title);
  const nextMode = body.board_mode !== undefined ? normalizeWhiteboardMode(body.board_mode) : normalizeWhiteboardMode(wb.board_mode);
  const nextArchived = body.is_archived !== undefined ? (body.is_archived ? 1 : 0) : Number(wb.is_archived ?? 0);
  const nextPublished = body.is_published_to_students !== undefined ? (body.is_published_to_students ? 1 : 0) : Number(wb.is_published_to_students ?? 0);
  const nextSync = body.presentation_sync !== undefined ? (body.presentation_sync ? 1 : 0) : Number(wb.presentation_sync ?? 1);
  const nextTerm = body.term_label !== undefined ? String(body.term_label).slice(0, 40) : String(wb.term_label || '');
  const updatedAt = nowUtcSql();

  await db
    .prepare(
      `UPDATE virtual_classroom_whiteboards
       SET title = ?, board_mode = ?, is_archived = ?, is_published_to_students = ?,
           presentation_sync = ?, term_label = ?, updated_by = ?, updated_at = ?
       WHERE classroom_id = ?`
    )
    .run(nextTitle, nextMode, nextArchived, nextPublished, nextSync, nextTerm, req.user!.id, updatedAt, room.id);

  broadcastToClassroom(room.id, {
    type: 'whiteboard:mode',
    boardMode: nextMode,
    presentationSync: nextSync === 1,
    updatedBy: req.user!.id,
  });

  res.json({
    ok: true,
    meta: {
      title: nextTitle,
      board_mode: nextMode,
      is_archived: nextArchived === 1,
      is_published_to_students: nextPublished === 1,
      presentation_sync: nextSync === 1,
      term_label: nextTerm,
      updated_at: updatedAt,
    },
  });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/whiteboard/duplicate', authenticate, async (req, res) => {
  const sourceRoom = await getClassroomById(Number(req.params.id));
  if (!sourceRoom) { res.status(404).json({ error: 'Source classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, sourceRoom)) {
    res.status(403).json({ error: 'Only teachers or administrators can duplicate whiteboards.' });
    return;
  }
  const sourceWb = await ensureDefaultWhiteboard(sourceRoom.id, sourceRoom.school_id, req.user!.id);
  const newTitle = String(req.body?.title || `${String(sourceWb.title || sourceRoom.title)} (Copy)`).slice(0, 120);
  const roomUuid = generateRoomUuid();
  const nowSql = nowUtcSql();
  const newRoom = (await db
    .prepare(
      `INSERT INTO virtual_classrooms (
         room_uuid, school_id, term_label, class_id, subject_id, education_level_code,
         teacher_user_id, title, description, scheduled_start, scheduled_end, status, language
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED', ?)
       RETURNING id`
    )
    .get(
      roomUuid,
      sourceRoom.school_id,
      sourceRoom.term_label,
      sourceRoom.class_id,
      sourceRoom.subject_id,
      sourceRoom.education_level_code,
      req.user!.id,
      newTitle,
      `Duplicated whiteboard from "${sourceRoom.title}".`,
      nowSql,
      nowSql,
      sourceRoom.language || 'en'
    )) as { id: number };

  await db
    .prepare(
      `INSERT INTO virtual_classroom_whiteboards (
         classroom_id, school_id, title, board_mode, subject_id, class_id, term_label,
         pages_json, active_page_index, version, updated_by, last_saved_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(
      newRoom.id,
      sourceRoom.school_id,
      newTitle,
      normalizeWhiteboardMode(sourceWb.board_mode),
      sourceWb.subject_id ?? sourceRoom.subject_id,
      sourceWb.class_id ?? sourceRoom.class_id,
      sourceWb.term_label ?? sourceRoom.term_label,
      sourceWb.pages_json,
      Number(sourceWb.active_page_index ?? 0),
      req.user!.id,
      nowSql
    );

  res.status(201).json({ ok: true, classroomId: newRoom.id, title: newTitle });
});

virtualClassroomRouter.get('/virtual-classrooms/:id/whiteboard/versions', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const wb = await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
  const versions = (await db
    .prepare(
      `SELECT v.id, v.version_number, v.label, v.active_page_index, v.created_by, v.created_at,
              u.full_name AS created_by_name
       FROM virtual_classroom_whiteboard_versions v
       LEFT JOIN users u ON u.id = v.created_by
       WHERE v.whiteboard_id = ?
       ORDER BY v.id DESC
       LIMIT 30`
    )
    .all(Number(wb.id))) as Array<Record<string, unknown>>;
  res.json({ versions });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/whiteboard/versions', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only teachers can save named version snapshots.' });
    return;
  }
  const wb = await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
  const label = String(req.body?.label || `Snapshot v${Number(wb.version ?? 1)}`).trim().slice(0, 120);
  const pagesJson = Array.isArray(req.body?.pages) ? JSON.stringify(req.body.pages) : String(wb.pages_json || '[]');
  const snapshot = await createWhiteboardVersionSnapshot({
    whiteboardId: Number(wb.id),
    classroomId: room.id,
    schoolId: room.school_id,
    label,
    pagesJson,
    activePageIndex: Number(req.body?.activePageIndex ?? wb.active_page_index ?? 0),
    versionNumber: Number(wb.version ?? 1),
    userId: req.user!.id,
  });
  res.status(201).json({ version: snapshot });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/whiteboard/versions/:verId/restore', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only teachers can restore whiteboard versions.' });
    return;
  }
  const wb = await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
  const ver = (await db
    .prepare(
      `SELECT * FROM virtual_classroom_whiteboard_versions
       WHERE id = ? AND whiteboard_id = ? AND school_id = ?`
    )
    .get(Number(req.params.verId), Number(wb.id), room.school_id)) as Record<string, unknown> | undefined;
  if (!ver) { res.status(404).json({ error: 'Snapshot not found.' }); return; }

  // Backup current state before restoring
  await createWhiteboardVersionSnapshot({
    whiteboardId: Number(wb.id),
    classroomId: room.id,
    schoolId: room.school_id,
    label: `Auto-backup before restoring "${String(ver.label || '')}"`,
    pagesJson: String(wb.pages_json || '[]'),
    activePageIndex: Number(wb.active_page_index ?? 0),
    versionNumber: Number(wb.version ?? 1),
    userId: req.user!.id,
  });

  const nextVersion = Number(wb.version ?? 1) + 1;
  const pages = safeJsonParse<unknown[]>(ver.pages_json, [{ id: 'page-1', name: 'Page 1', background: 'plain', strokes: [] }]);
  const activeIdx = Math.max(0, Math.min(pages.length - 1, Number(ver.active_page_index ?? 0)));
  const nowSql = nowUtcSql();

  await db
    .prepare(
      `UPDATE virtual_classroom_whiteboards
       SET pages_json = ?, active_page_index = ?, version = ?, updated_by = ?, updated_at = ?, last_saved_at = ?
       WHERE id = ?`
    )
    .run(JSON.stringify(pages), activeIdx, nextVersion, req.user!.id, nowSql, nowSql, Number(wb.id));

  broadcastToClassroom(room.id, {
    type: 'whiteboard:state',
    pages,
    activePageIndex: activeIdx,
    boardMode: normalizeWhiteboardMode(wb.board_mode),
    version: nextVersion,
  });

  res.json({ ok: true, pages, activePageIndex: activeIdx, version: nextVersion });
});

virtualClassroomRouter.get('/virtual-classrooms/:id/whiteboard/assets', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const assets = (await db
    .prepare(
      `SELECT id, file_uuid, asset_type, original_filename, page_count, mime_type, size_bytes, created_at
       FROM virtual_classroom_whiteboard_assets
       WHERE classroom_id = ? AND school_id = ?
       ORDER BY id DESC`
    )
    .all(room.id, room.school_id)) as Array<Record<string, unknown>>;
  res.json({ assets });
});

virtualClassroomRouter.post(
  '/virtual-classrooms/:id/whiteboard/assets',
  authenticate,
  uploadMemory.single('file'),
  async (req, res) => {
    const room = await getClassroomById(Number(req.params.id));
    if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
    if (!isClassroomModerator(req.user!, room)) {
      res.status(403).json({ error: 'Only teachers can import documents or images onto the whiteboard.' });
      return;
    }
    const file = req.file;
    if (!file) { res.status(400).json({ error: 'No file uploaded.' }); return; }
    const schoolCfg = await getSchoolVirtualClassroomConfig(room.school_id);
    const maxBytes = Math.max(2, schoolCfg.whiteboard_max_asset_mb || 25) * 1024 * 1024;
    if (file.size > maxBytes) {
      res.status(413).json({ error: `File exceeds maximum allowed whiteboard asset size (${schoolCfg.whiteboard_max_asset_mb} MB).` });
      return;
    }
    const ext = getSafeExt(file.originalname);
    const isPdf = ext === 'pdf' || file.mimetype === 'application/pdf';
    const isImg = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) || file.mimetype.startsWith('image/');
    if (!isPdf && !isImg) {
      res.status(400).json({ error: 'Only PDF documents and image files (PNG, JPG, WebP, GIF) are allowed on the whiteboard.' });
      return;
    }
    if (isPdf && !schoolCfg.whiteboard_pdf_import_enabled) {
      res.status(403).json({ error: 'PDF import is currently disabled by your school administrator.' });
      return;
    }

    const wb = await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
    const stored = await uploadCloudObject({
      schoolId: room.school_id,
      ownerUserId: req.user!.id,
      bucket: 'school-documents',
      entityType: 'virtual_classroom_whiteboard_asset',
      entityId: room.id,
      originalFilename: file.originalname,
      buffer: file.buffer,
      mimeType: isPdf ? 'application/pdf' : file.mimetype,
      ext,
      isImageMedia: isImg,
      accessLevel: 'PRIVATE',
    });

    const pageCount = Math.max(1, Math.min(100, Number(req.body?.page_count ?? 1)));
    const inserted = (await db
      .prepare(
        `INSERT INTO virtual_classroom_whiteboard_assets (
           whiteboard_id, classroom_id, school_id, file_uuid, asset_type, original_filename,
           page_count, mime_type, size_bytes, uploaded_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, file_uuid, asset_type, original_filename, page_count, mime_type, size_bytes, created_at`
      )
      .get(
        Number(wb.id),
        room.id,
        room.school_id,
        stored.file_uuid,
        isPdf ? 'PDF' : 'IMAGE',
        String(file.originalname || '').slice(0, 200),
        pageCount,
        isPdf ? 'application/pdf' : file.mimetype,
        file.size,
        req.user!.id
      )) as Record<string, unknown>;

    res.status(201).json({ asset: inserted });
  }
);

virtualClassroomRouter.delete('/virtual-classrooms/:id/whiteboard/assets/:assetId', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only teachers can delete whiteboard assets.' });
    return;
  }
  const asset = (await db
    .prepare(
      `SELECT * FROM virtual_classroom_whiteboard_assets
       WHERE id = ? AND classroom_id = ? AND school_id = ?`
    )
    .get(Number(req.params.assetId), room.id, room.school_id)) as { id: number; file_uuid: string } | undefined;
  if (!asset) { res.status(404).json({ error: 'Asset not found.' }); return; }
  await db.prepare(`DELETE FROM virtual_classroom_whiteboard_assets WHERE id = ?`).run(asset.id);
  if (asset.file_uuid) {
    try {
      const obj = await getCloudObjectByUuid(asset.file_uuid);
      if (obj) await deleteCloudObject(obj);
    } catch {
      // ignore missing storage object cleanup error
    }
  }
  res.json({ ok: true });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/whiteboard/export-pdf', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const wb = await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
  const body = (req.body ?? {}) as {
    title?: string;
    pageImages?: Array<{ name?: string; dataUrl?: string }>;
  };
  const boardTitle = String(body.title || wb.title || room.title || 'KRR Whiteboard').slice(0, 140);
  const pageImages = Array.isArray(body.pageImages) ? body.pageImages.slice(0, 40) : [];

  const pdfDoc = new PDFDocument({ layout: 'landscape', size: 'A4', margin: 28, autoFirstPage: false });
  const chunks: Buffer[] = [];
  pdfDoc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    pdfDoc.on('end', () => resolve(Buffer.concat(chunks)));
    pdfDoc.on('error', reject);
  });

  if (pageImages.length > 0) {
    for (let i = 0; i < pageImages.length; i++) {
      const entry = pageImages[i];
      pdfDoc.addPage({ layout: 'landscape', size: 'A4', margin: 28 });
      pdfDoc.fontSize(10).fillColor('#0f172a').text(`${boardTitle} — ${entry?.name || `Page ${i + 1}`}`, 28, 16, { width: 700 });
      pdfDoc.fontSize(8).fillColor('#64748b').text(`Exported ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, 650, 16, { align: 'right', width: 164 });
      const rawUrl = String(entry?.dataUrl || '');
      const m = rawUrl.match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
      if (m) {
        try {
          const imgBuf = Buffer.from(m[2], 'base64');
          pdfDoc.image(imgBuf, 28, 36, { fit: [786, 530], align: 'center', valign: 'center' });
        } catch {
          pdfDoc.fontSize(11).fillColor('#991b1b').text('Unable to render image for this page.', 28, 100);
        }
      } else {
        pdfDoc.fontSize(11).fillColor('#64748b').text('(Empty page)', 28, 100);
      }
    }
  } else {
    // Fallback vector-summary PDF if client did not send rasterized page snapshots
    const storedPages = safeJsonParse<Array<{ name?: string; background?: string; strokes?: Array<Record<string, unknown>> }>>(
      wb.pages_json,
      [{ name: 'Page 1', background: 'plain', strokes: [] }]
    );
    for (let i = 0; i < storedPages.length; i++) {
      const pg = storedPages[i];
      pdfDoc.addPage({ layout: 'landscape', size: 'A4', margin: 36 });
      pdfDoc.fontSize(14).fillColor('#065f46').text(`${boardTitle} — ${pg.name || `Page ${i + 1}`}`);
      pdfDoc.moveDown(0.5);
      pdfDoc.fontSize(9).fillColor('#475569').text(`Background: ${pg.background || 'plain'} | Objects: ${(pg.strokes || []).length}`);
      pdfDoc.moveDown(1);
      for (const obj of (pg.strokes || []).slice(0, 60)) {
        if (obj.text) {
          pdfDoc.fontSize(11).fillColor('#0f172a').text(`• ${String(obj.text)}`);
        }
      }
    }
  }

  pdfDoc.end();
  const buffer = await done;
  const safeName = boardTitle.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'whiteboard';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}.pdf"`);
  res.send(buffer);
});

virtualClassroomRouter.post('/virtual-classrooms/:id/whiteboard/stroke', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const wb = await ensureDefaultWhiteboard(room.id, room.school_id, req.user!.id);
  const boardMode = normalizeWhiteboardMode(wb.board_mode);
  const isMod = isClassroomModerator(req.user!, room);
  if (!isMod) {
    if (boardMode === 'READ_ONLY') {
      res.status(403).json({ error: 'Whiteboard is in read-only mode.' });
      return;
    }
    if (boardMode !== 'COLLABORATIVE') {
      const p = (await db
        .prepare(`SELECT can_draw_whiteboard FROM virtual_classroom_participants WHERE classroom_id = ? AND user_id = ?`)
        .get(room.id, req.user!.id)) as { can_draw_whiteboard?: number } | undefined;
      if (Number(p?.can_draw_whiteboard ?? 0) !== 1) {
        res.status(403).json({ error: 'You do not have permission to draw on this whiteboard.' });
        return;
      }
    }
  }
  const pages = safeJsonParse<Array<{ id: string; name: string; background: string; strokes: Array<Record<string, unknown>> }>>(
    wb.pages_json,
    [{ id: 'page-1', name: 'Page 1', background: 'plain', strokes: [] }]
  );
  const idx = Math.max(0, Math.min(pages.length - 1, Number(req.body?.pageIndex ?? wb.active_page_index ?? 0)));
  if (req.body?.stroke && typeof req.body.stroke === 'object') {
    const stroke = req.body.stroke as Record<string, unknown>;
    const list = Array.isArray(pages[idx].strokes) ? pages[idx].strokes : [];
    const sid = stroke.id ? String(stroke.id) : '';
    const existingIdx = sid ? list.findIndex((o) => String(o?.id || '') === sid) : -1;
    if (existingIdx >= 0) list[existingIdx] = stroke;
    else list.push(stroke);
    pages[idx].strokes = list.slice(-2500);
    await db
      .prepare(
        `UPDATE virtual_classroom_whiteboards SET pages_json = ?, version = version + 1, updated_by = ?, updated_at = ?, last_saved_at = ? WHERE classroom_id = ?`
      )
      .run(JSON.stringify(pages), req.user!.id, nowUtcSql(), nowUtcSql(), room.id);
    broadcastToClassroom(room.id, { type: 'whiteboard:object:upsert', pageIndex: idx, object: stroke }, { excludeUserId: req.user!.id });
  }
  res.json({ ok: true });
});

// =========================================================================
// LIVE Q&A PANEL
// =========================================================================

virtualClassroomRouter.get('/virtual-classrooms/:id/qa', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const rows = (await db
    .prepare(
      `SELECT * FROM virtual_classroom_questions
       WHERE classroom_id = ? AND school_id = ?
       ORDER BY is_pinned DESC, id DESC
       LIMIT 200`
    )
    .all(room.id, room.school_id)) as Array<Record<string, unknown>>;
  res.json({
    questions: rows.map((q) => {
      const upvotes = safeJsonParse<number[]>(q.upvote_user_ids_json, []);
      return {
        id: q.id,
        classroom_id: q.classroom_id,
        asked_by: q.asked_by,
        asked_by_name: q.asked_by_name,
        question_text: q.question_text,
        answer_text: q.answer_text,
        answered_by: q.answered_by,
        answered_by_name: q.answered_by_name,
        status: q.status,
        is_pinned: Number(q.is_pinned ?? 0),
        upvote_count: upvotes.length,
        has_upvoted: upvotes.includes(req.user!.id),
        created_at: q.created_at,
        answered_at: q.answered_at,
      };
    }),
  });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/qa', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const text = String(req.body?.question_text || '').trim().slice(0, 1000);
  if (!text) { res.status(400).json({ error: 'Question text is required.' }); return; }
  const inserted = (await db
    .prepare(
      `INSERT INTO virtual_classroom_questions (
         classroom_id, school_id, asked_by, asked_by_name, question_text, status
       ) VALUES (?, ?, ?, ?, ?, 'OPEN')
       RETURNING *`
    )
    .get(room.id, room.school_id, req.user!.id, req.user!.full_name || 'Participant', text)) as Record<string, unknown>;
  broadcastToClassroom(room.id, { type: 'qa:updated', questionId: inserted.id });
  res.status(201).json({
    question: {
      ...inserted,
      upvote_count: 0,
      has_upvoted: false,
    },
  });
});

virtualClassroomRouter.patch('/virtual-classrooms/:id/qa/:qaId', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const qRow = (await db
    .prepare(`SELECT * FROM virtual_classroom_questions WHERE id = ? AND classroom_id = ? AND school_id = ?`)
    .get(Number(req.params.qaId), room.id, room.school_id)) as Record<string, unknown> | undefined;
  if (!qRow) { res.status(404).json({ error: 'Question not found.' }); return; }

  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.action === 'upvote') {
    const upvotes = new Set(safeJsonParse<number[]>(qRow.upvote_user_ids_json, []));
    if (upvotes.has(req.user!.id)) upvotes.delete(req.user!.id);
    else upvotes.add(req.user!.id);
    await db
      .prepare(`UPDATE virtual_classroom_questions SET upvote_user_ids_json = ? WHERE id = ?`)
      .run(JSON.stringify(Array.from(upvotes)), Number(qRow.id));
    broadcastToClassroom(room.id, { type: 'qa:updated', questionId: qRow.id });
    res.json({ ok: true, upvote_count: upvotes.size, has_upvoted: upvotes.has(req.user!.id) });
    return;
  }

  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only teachers can answer, pin, or resolve questions.' });
    return;
  }
  const answerText = body.answer_text !== undefined ? String(body.answer_text).trim().slice(0, 2000) : String(qRow.answer_text || '');
  const nextStatus = body.status === 'ANSWERED' || body.status === 'OPEN' || body.status === 'DISMISSED'
    ? String(body.status)
    : answerText ? 'ANSWERED' : String(qRow.status || 'OPEN');
  const nextPinned = body.is_pinned !== undefined ? (body.is_pinned ? 1 : 0) : Number(qRow.is_pinned ?? 0);

  await db
    .prepare(
      `UPDATE virtual_classroom_questions
       SET answer_text = ?, answered_by = ?, answered_by_name = ?, status = ?, is_pinned = ?, answered_at = ?
       WHERE id = ?`
    )
    .run(
      answerText,
      answerText ? req.user!.id : qRow.answered_by,
      answerText ? req.user!.full_name : String(qRow.answered_by_name || ''),
      nextStatus,
      nextPinned,
      answerText ? nowUtcSql() : qRow.answered_at,
      Number(qRow.id)
    );
  broadcastToClassroom(room.id, { type: 'qa:updated', questionId: qRow.id });
  res.json({ ok: true });
});

virtualClassroomRouter.delete('/virtual-classrooms/:id/qa/:qaId', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const qRow = (await db
    .prepare(`SELECT id, asked_by FROM virtual_classroom_questions WHERE id = ? AND classroom_id = ? AND school_id = ?`)
    .get(Number(req.params.qaId), room.id, room.school_id)) as { id: number; asked_by: number } | undefined;
  if (!qRow) { res.status(404).json({ error: 'Question not found.' }); return; }
  if (!isClassroomModerator(req.user!, room) && qRow.asked_by !== req.user!.id) {
    res.status(403).json({ error: 'Not authorized to delete this question.' });
    return;
  }
  await db.prepare(`DELETE FROM virtual_classroom_questions WHERE id = ?`).run(qRow.id);
  broadcastToClassroom(room.id, { type: 'qa:updated', questionId: qRow.id });
  res.json({ ok: true });
});

// =========================================================================
// CHAT (CLASS & PRIVATE + MODERATION + REACTIONS)
// =========================================================================

virtualClassroomRouter.get('/virtual-classrooms/:id/messages', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const isMod = isClassroomModerator(req.user!, room);

  const rows = (await db
    .prepare(
      isMod
        ? `SELECT * FROM virtual_classroom_messages WHERE classroom_id = ? ORDER BY id ASC LIMIT 300`
        : `SELECT * FROM virtual_classroom_messages
           WHERE classroom_id = ? AND (recipient_user_id IS NULL OR sender_user_id = ? OR recipient_user_id = ?)
           ORDER BY id ASC LIMIT 300`
    )
    .all(...(isMod ? [room.id] : [room.id, req.user!.id, req.user!.id]))) as Array<Record<string, unknown>>;

  res.json({
    messages: rows.map((m) => ({
      ...m,
      body: Number(m.is_deleted) === 1 ? 'Message removed by host.' : m.body,
      reactions: safeJsonParse<Record<string, number[]>>(m.reactions_json, {}),
    })),
  });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/messages', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const isMod = isClassroomModerator(req.user!, room);
  if (!isMod && room.chat_enabled !== 1) {
    res.status(403).json({ error: 'Chat is currently disabled by the teacher.' });
    return;
  }
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  if (!body) { res.status(400).json({ error: 'Message body is required.' }); return; }
  const recipientUserId = req.body?.recipient_user_id ? Number(req.body.recipient_user_id) : null;
  const inserted = (await db
    .prepare(
      `INSERT INTO virtual_classroom_messages (
         classroom_id, school_id, sender_user_id, recipient_user_id,
         sender_name, sender_role, body
       ) VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    )
    .get(room.id, room.school_id, req.user!.id, recipientUserId, req.user!.full_name, access.roleInRoom, body)) as Record<string, unknown>;

  const msg = { ...inserted, reactions: {} };
  if (recipientUserId) {
    broadcastToClassroom(room.id, { type: 'chat:message', message: msg }, { targetUserIds: [req.user!.id, recipientUserId, room.teacher_user_id] });
  } else {
    broadcastToClassroom(room.id, { type: 'chat:message', message: msg });
  }
  res.status(201).json({ message: msg });
});

virtualClassroomRouter.delete('/virtual-classrooms/:id/messages/:msgId', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the host can delete messages.' });
    return;
  }
  const msgId = Number(req.params.msgId);
  await db
    .prepare(`UPDATE virtual_classroom_messages SET is_deleted = 1, deleted_by = ? WHERE id = ? AND classroom_id = ?`)
    .run(req.user!.id, msgId, room.id);
  broadcastToClassroom(room.id, { type: 'chat:deleted', messageId: msgId });
  res.json({ ok: true });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/messages/:msgId/react', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const emoji = String(req.body?.emoji || '').trim().slice(0, 8);
  if (!['👍', '👏', '❤️', '😂', '❓', '✅'].includes(emoji)) {
    res.status(400).json({ error: 'Unsupported reaction.' });
    return;
  }
  const msgId = Number(req.params.msgId);
  const row = (await db
    .prepare(`SELECT reactions_json FROM virtual_classroom_messages WHERE id = ? AND classroom_id = ?`)
    .get(msgId, room.id)) as { reactions_json?: string } | undefined;
  if (!row) { res.status(404).json({ error: 'Message not found.' }); return; }
  const reactions = safeJsonParse<Record<string, number[]>>(row.reactions_json, {});
  const cur = new Set(Array.isArray(reactions[emoji]) ? reactions[emoji] : []);
  if (cur.has(req.user!.id)) cur.delete(req.user!.id);
  else cur.add(req.user!.id);
  reactions[emoji] = Array.from(cur);
  await db
    .prepare(`UPDATE virtual_classroom_messages SET reactions_json = ? WHERE id = ?`)
    .run(JSON.stringify(reactions), msgId);
  broadcastToClassroom(room.id, { type: 'chat:reaction', messageId: msgId, reactions });
  res.json({ ok: true, reactions });
});

// =========================================================================
// LIVE POLLS & QUIZZES
// =========================================================================

virtualClassroomRouter.get('/virtual-classrooms/:id/polls', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const isMod = isClassroomModerator(req.user!, room);

  const polls = (await db
    .prepare(`SELECT * FROM virtual_classroom_polls WHERE classroom_id = ? ORDER BY id DESC`)
    .all(room.id)) as Array<Record<string, unknown>>;

  const responses = (await db
    .prepare(
      `SELECT pr.*, u.full_name
       FROM virtual_classroom_poll_responses pr
       JOIN users u ON u.id = pr.user_id
       WHERE pr.classroom_id = ?`
    )
    .all(room.id)) as Array<Record<string, unknown>>;

  res.json({
    polls: polls.map((p) => {
      const pRes = responses.filter((r) => Number(r.poll_id) === Number(p.id));
      const myResp = pRes.find((r) => Number(r.user_id) === req.user!.id) || null;
      return {
        ...p,
        correct_answer: isMod || p.status === 'CLOSED' ? p.correct_answer : '',
        options: safeJsonParse<string[]>(p.options_json, []),
        responseCount: pRes.length,
        myResponse: myResp,
        responses: isMod ? pRes : [],
      };
    }),
  });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/polls', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher can create polls or quizzes.' });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const title = String(body.title || '').trim().slice(0, 300);
  if (!title) { res.status(400).json({ error: 'Question title is required.' }); return; }
  const pollType = ['MCQ', 'TRUE_FALSE', 'SHORT_ANSWER'].includes(String(body.poll_type || '').toUpperCase())
    ? String(body.poll_type).toUpperCase()
    : 'MCQ';
  const options =
    pollType === 'TRUE_FALSE'
      ? ['True', 'False']
      : Array.isArray(body.options)
        ? body.options.map((o) => String(o || '').trim()).filter(Boolean).slice(0, 10)
        : [];
  const status = body.publish_now === false ? 'DRAFT' : 'ACTIVE';

  const created = (await db
    .prepare(
      `INSERT INTO virtual_classroom_polls (
         classroom_id, school_id, created_by, title, poll_type, options_json,
         correct_answer, time_limit_seconds, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    )
    .get(
      room.id,
      room.school_id,
      req.user!.id,
      title,
      pollType,
      JSON.stringify(options),
      String(body.correct_answer || '').trim().slice(0, 300),
      Math.max(0, Math.min(3600, Number(body.time_limit_seconds ?? 0))),
      status
    )) as Record<string, unknown>;

  broadcastToClassroom(room.id, { type: 'poll:updated', pollId: created.id, status });
  res.status(201).json({ poll: { ...created, options } });
});

virtualClassroomRouter.patch('/virtual-classrooms/:id/polls/:pollId', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher can update polls.' });
    return;
  }
  const status = String(req.body?.status || '').toUpperCase();
  if (!['DRAFT', 'ACTIVE', 'CLOSED'].includes(status)) {
    res.status(400).json({ error: 'Invalid poll status.' });
    return;
  }
  await db
    .prepare(`UPDATE virtual_classroom_polls SET status = ?, closed_at = ? WHERE id = ? AND classroom_id = ?`)
    .run(status, status === 'CLOSED' ? nowUtcSql() : null, Number(req.params.pollId), room.id);
  broadcastToClassroom(room.id, { type: 'poll:updated', pollId: Number(req.params.pollId), status });
  res.json({ ok: true, status });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/polls/:pollId/respond', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const poll = (await db
    .prepare(`SELECT * FROM virtual_classroom_polls WHERE id = ? AND classroom_id = ?`)
    .get(Number(req.params.pollId), room.id)) as Record<string, unknown> | undefined;
  if (!poll) { res.status(404).json({ error: 'Poll not found.' }); return; }
  if (String(poll.status) !== 'ACTIVE') {
    res.status(409).json({ error: 'This poll is no longer accepting responses.' });
    return;
  }
  const answerText = String(req.body?.answer_text || '').trim().slice(0, 1000);
  if (!answerText) { res.status(400).json({ error: 'Answer is required.' }); return; }
  const correct = String(poll.correct_answer || '').trim();
  const isCorrect = correct
    ? answerText.toLowerCase() === correct.toLowerCase() ? 1 : 0
    : null;

  const saved = (await db
    .prepare(
      `INSERT INTO virtual_classroom_poll_responses (poll_id, classroom_id, school_id, user_id, answer_text, is_correct)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (poll_id, user_id) DO UPDATE SET
         answer_text = EXCLUDED.answer_text,
         is_correct = EXCLUDED.is_correct,
         submitted_at = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
       RETURNING *`
    )
    .get(Number(poll.id), room.id, room.school_id, req.user!.id, answerText, isCorrect)) as Record<string, unknown>;

  await db
    .prepare(
      `UPDATE virtual_classroom_participants SET engagement_events_count = engagement_events_count + 1
       WHERE classroom_id = ? AND user_id = ?`
    )
    .run(room.id, req.user!.id);

  broadcastToClassroom(room.id, { type: 'poll:response', pollId: Number(poll.id) }, { moderatorsOnly: true });
  res.json({ response: saved });
});

virtualClassroomRouter.patch(
  '/virtual-classrooms/:id/polls/:pollId/responses/:respId/grade',
  authenticate,
  async (req, res) => {
    const room = await getClassroomById(Number(req.params.id));
    if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
    if (!isClassroomModerator(req.user!, room)) {
      res.status(403).json({ error: 'Only the teacher can grade quiz responses.' });
      return;
    }
    const score = req.body?.teacher_score === undefined ? null : Number(req.body.teacher_score);
    const feedback = String(req.body?.teacher_feedback || '').slice(0, 500);
    await db
      .prepare(
        `UPDATE virtual_classroom_poll_responses SET teacher_score = ?, teacher_feedback = ?
         WHERE id = ? AND poll_id = ? AND classroom_id = ?`
      )
      .run(score, feedback, Number(req.params.respId), Number(req.params.pollId), room.id);
    res.json({ ok: true });
  }
);

// =========================================================================
// LESSON MATERIALS & ASSIGNMENTS (REUSES EXISTING CLOUD STORAGE)
// =========================================================================

virtualClassroomRouter.get('/virtual-classrooms/:id/materials', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }

  const materials = (await db
    .prepare(
      `SELECT m.*, u.full_name AS uploaded_by_name,
              (SELECT COUNT(*) FROM virtual_classroom_submissions s WHERE s.material_id = m.id) AS submission_count
       FROM virtual_classroom_materials m
       JOIN users u ON u.id = m.uploaded_by
       WHERE m.classroom_id = ?
       ORDER BY m.id DESC`
    )
    .all(room.id)) as Array<Record<string, unknown>>;

  res.json({ materials });
});

virtualClassroomRouter.post(
  '/virtual-classrooms/:id/materials',
  authenticate,
  uploadMemory.single('file'),
  async (req, res) => {
    const room = await getClassroomById(Number(req.params.id));
    if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
    if (!isClassroomModerator(req.user!, room)) {
      res.status(403).json({ error: 'Only teachers or administrators can upload class materials.' });
      return;
    }
    const title = String(req.body?.title || '').trim().slice(0, 200);
    if (!title) { res.status(400).json({ error: 'Title is required.' }); return; }
    const materialType = ['NOTE', 'PDF', 'SLIDES', 'IMAGE', 'VIDEO', 'ASSIGNMENT', 'LINK'].includes(
      String(req.body?.material_type || '').toUpperCase()
    )
      ? String(req.body.material_type).toUpperCase()
      : 'NOTE';

    let fileUuid = '';
    if (req.file) {
      const ext = getSafeExt(req.file.originalname);
      if (!isAllowedMaterialExt(ext)) {
        res.status(400).json({ error: `Unsupported file extension (.${ext}).` });
        return;
      }
      const stored = await uploadCloudObject({
        schoolId: room.school_id,
        ownerUserId: req.user!.id,
        bucket: 'school-documents',
        entityType: 'virtual_classroom_material',
        entityId: room.id,
        originalFilename: req.file.originalname,
        buffer: req.file.buffer,
        mimeType: req.file.mimetype || 'application/octet-stream',
        ext,
        accessLevel: 'PRIVATE',
      });
      fileUuid = stored.file_uuid;
    }

    const externalUrl = String(req.body?.external_url || '').trim();
    if (externalUrl && !/^https?:\/\//i.test(externalUrl)) {
      res.status(400).json({ error: 'External link must start with http:// or https://.' });
      return;
    }

    const created = (await db
      .prepare(
        `INSERT INTO virtual_classroom_materials (
           classroom_id, school_id, uploaded_by, title, description, material_type,
           file_uuid, external_url, due_date, max_score
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING *`
      )
      .get(
        room.id,
        room.school_id,
        req.user!.id,
        title,
        String(req.body?.description || '').slice(0, 2000),
        materialType,
        fileUuid,
        externalUrl,
        req.body?.due_date ? String(req.body.due_date) : null,
        Math.max(1, Math.min(100, Number(req.body?.max_score ?? 20)))
      )) as Record<string, unknown>;

    broadcastToClassroom(room.id, { type: 'material:added', material: created });
    res.status(201).json({ material: created });
  }
);

virtualClassroomRouter.post(
  '/virtual-classrooms/:id/materials/:matId/submit',
  authenticate,
  uploadMemory.single('file'),
  async (req, res) => {
    const room = await getClassroomById(Number(req.params.id));
    if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
    const access = await canUserAccessClassroom(req.user!, room);
    if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
    const mat = await db
      .prepare(`SELECT id FROM virtual_classroom_materials WHERE id = ? AND classroom_id = ?`)
      .get(Number(req.params.matId), room.id);
    if (!mat) { res.status(404).json({ error: 'Assignment not found.' }); return; }

    let fileUuid = '';
    if (req.file) {
      const ext = getSafeExt(req.file.originalname);
      if (!isAllowedMaterialExt(ext)) {
        res.status(400).json({ error: `Unsupported file extension (.${ext}).` });
        return;
      }
      const stored = await uploadCloudObject({
        schoolId: room.school_id,
        ownerUserId: req.user!.id,
        bucket: 'student-documents',
        entityType: 'virtual_classroom_submission',
        entityId: Number(req.params.matId),
        originalFilename: req.file.originalname,
        buffer: req.file.buffer,
        mimeType: req.file.mimetype || 'application/octet-stream',
        ext,
        accessLevel: 'PRIVATE',
      });
      fileUuid = stored.file_uuid;
    }

    const sub = (await db
      .prepare(
        `INSERT INTO virtual_classroom_submissions (
           material_id, classroom_id, school_id, student_user_id, notes, file_uuid, status
         ) VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED')
         ON CONFLICT (material_id, student_user_id) DO UPDATE SET
           notes = EXCLUDED.notes,
           file_uuid = CASE WHEN EXCLUDED.file_uuid <> '' THEN EXCLUDED.file_uuid ELSE virtual_classroom_submissions.file_uuid END,
           status = 'SUBMITTED',
           submitted_at = to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
         RETURNING *`
      )
      .get(Number(req.params.matId), room.id, room.school_id, req.user!.id, String(req.body?.notes || '').slice(0, 2000), fileUuid)) as Record<string, unknown>;

    res.status(201).json({ submission: sub });
  }
);

virtualClassroomRouter.get(
  '/virtual-classrooms/:id/materials/:matId/submissions',
  authenticate,
  async (req, res) => {
    const room = await getClassroomById(Number(req.params.id));
    if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
    const isMod = isClassroomModerator(req.user!, room);
    const access = await canUserAccessClassroom(req.user!, room);
    if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }

    const rows = (await db
      .prepare(
        isMod
          ? `SELECT s.*, u.full_name AS student_name, u.email AS student_email
             FROM virtual_classroom_submissions s
             JOIN users u ON u.id = s.student_user_id
             WHERE s.material_id = ? AND s.classroom_id = ?
             ORDER BY s.submitted_at DESC`
          : `SELECT s.*, u.full_name AS student_name
             FROM virtual_classroom_submissions s
             JOIN users u ON u.id = s.student_user_id
             WHERE s.material_id = ? AND s.classroom_id = ? AND s.student_user_id = ?`
      )
      .all(...(isMod ? [Number(req.params.matId), room.id] : [Number(req.params.matId), room.id, req.user!.id]))) as Array<Record<string, unknown>>;

    res.json({ submissions: rows });
  }
);

virtualClassroomRouter.patch(
  '/virtual-classrooms/:id/submissions/:subId/grade',
  authenticate,
  async (req, res) => {
    const room = await getClassroomById(Number(req.params.id));
    if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
    if (!isClassroomModerator(req.user!, room)) {
      res.status(403).json({ error: 'Only the teacher can grade submissions.' });
      return;
    }
    const score = Number(req.body?.score ?? 0);
    const feedback = String(req.body?.feedback || '').slice(0, 1000);
    await db
      .prepare(
        `UPDATE virtual_classroom_submissions
         SET score = ?, feedback = ?, status = 'GRADED', graded_at = ?, graded_by = ?
         WHERE id = ? AND classroom_id = ?`
      )
      .run(score, feedback, nowUtcSql(), req.user!.id, Number(req.params.subId), room.id);
    res.json({ ok: true });
  }
);

// =========================================================================
// RECORDINGS (LIVEKIT EGRESS + CLOUD UPLOAD FALLBACK)
// =========================================================================

virtualClassroomRouter.get('/virtual-classrooms/:id/recordings', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const isMod = isClassroomModerator(req.user!, room);

  const rows = (await db
    .prepare(
      isMod
        ? `SELECT * FROM virtual_classroom_recordings WHERE classroom_id = ? AND status <> 'DELETED' ORDER BY id DESC`
        : `SELECT * FROM virtual_classroom_recordings WHERE classroom_id = ? AND status = 'READY' AND available_to_students = 1 ORDER BY id DESC`
    )
    .all(room.id)) as Array<Record<string, unknown>>;

  res.json({ recordings: rows });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/recordings/start', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher can start recording.' });
    return;
  }
  const plat = await getVirtualClassroomPlatformConfig();
  const schoolCfg = await getSchoolVirtualClassroomConfig(room.school_id);
  if (!plat.allow_recording_global || !schoolCfg.allow_recording) {
    res.status(403).json({ error: 'Recording is disabled by policy.' });
    return;
  }
  if (!isSchoolAdminRole(req.user!) && !schoolCfg.teacher_can_record) {
    res.status(403).json({ error: 'Teachers do not have permission to record classes.' });
    return;
  }

  const title = String(req.body?.title || `${room.title} - Recording`).slice(0, 180);
  const egressId = await tryStartLiveKitEgress(room.room_uuid, `vc-${room.school_id}-${room.id}-${Date.now()}`);
  const expiresAt = new Date(Date.now() + plat.recording_retention_days * 86400_000).toISOString();

  const rec = (await db
    .prepare(
      `INSERT INTO virtual_classroom_recordings (
         classroom_id, school_id, title, provider, egress_id, status, available_to_students, expires_at, started_by
       ) VALUES (?, ?, ?, ?, ?, 'RECORDING', 1, ?, ?)
       RETURNING *`
    )
    .get(room.id, room.school_id, title, egressId ? 'LIVEKIT_EGRESS' : 'CLOUD_UPLOAD', egressId || '', expiresAt, req.user!.id)) as Record<string, unknown>;

  await db.prepare(`UPDATE virtual_classrooms SET recording_active = 1, updated_at = ? WHERE id = ?`).run(nowUtcSql(), room.id);
  broadcastToClassroom(room.id, { type: 'room:recording', active: true, recordingId: rec.id });
  await logClassroomEvent({
    classroomId: room.id,
    schoolId: room.school_id,
    actorUserId: req.user!.id,
    eventType: 'RECORDING_STARTED',
    details: { recordingId: rec.id, provider: rec.provider },
  });
  res.status(201).json({ recording: rec, mode: egressId ? 'LIVEKIT_EGRESS' : 'BROWSER_RECORDER' });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/recordings/stop', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher can stop recording.' });
    return;
  }
  const recId = Number(req.body?.recording_id || 0);
  const rec = recId
    ? ((await db.prepare(`SELECT * FROM virtual_classroom_recordings WHERE id = ? AND classroom_id = ?`).get(recId, room.id)) as Record<string, unknown> | undefined)
    : ((await db.prepare(`SELECT * FROM virtual_classroom_recordings WHERE classroom_id = ? AND status = 'RECORDING' ORDER BY id DESC LIMIT 1`).get(room.id)) as Record<string, unknown> | undefined);

  if (rec?.egress_id) {
    await tryStopLiveKitEgress(String(rec.egress_id));
  }
  await db.prepare(`UPDATE virtual_classrooms SET recording_active = 0, updated_at = ? WHERE id = ?`).run(nowUtcSql(), room.id);
  broadcastToClassroom(room.id, { type: 'room:recording', active: false });
  res.json({ ok: true, recording: rec || null });
});

virtualClassroomRouter.post(
  '/virtual-classrooms/:id/recordings/upload',
  authenticate,
  uploadMemory.single('file'),
  async (req, res) => {
    const room = await getClassroomById(Number(req.params.id));
    if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
    if (!isClassroomModerator(req.user!, room)) {
      res.status(403).json({ error: 'Only the teacher can upload class recordings.' });
      return;
    }
    if (!req.file) { res.status(400).json({ error: 'Recording media file is required.' }); return; }
    if (!isAllowedRecordingMime(req.file.mimetype || '')) {
      res.status(400).json({ error: 'Invalid recording format.' });
      return;
    }
    const plat = await getVirtualClassroomPlatformConfig();
    const ext = getSafeExt(req.file.originalname || 'recording.webm');
    const stored = await uploadCloudObject({
      schoolId: room.school_id,
      ownerUserId: req.user!.id,
      bucket: 'school-media',
      entityType: 'virtual_classroom_recording',
      entityId: room.id,
      originalFilename: req.file.originalname || `class-${room.id}.webm`,
      buffer: req.file.buffer,
      mimeType: req.file.mimetype || 'video/webm',
      ext,
      accessLevel: 'PRIVATE',
    });

    const recId = req.body?.recording_id ? Number(req.body.recording_id) : 0;
    const duration = Math.max(0, Number(req.body?.duration_seconds ?? 0));
    const availToStudents =
      req.body?.available_to_students === '0' || req.body?.available_to_students === false || req.body?.available_to_students === 0
        ? 0
        : 1;
    if (recId) {
      await db
        .prepare(
          `UPDATE virtual_classroom_recordings
           SET file_uuid = ?, duration_seconds = ?, size_bytes = ?, status = 'READY', available_to_students = ?
           WHERE id = ? AND classroom_id = ?`
        )
        .run(stored.file_uuid, duration, req.file.buffer.length, availToStudents, recId, room.id);
      const updated = await db.prepare(`SELECT * FROM virtual_classroom_recordings WHERE id = ?`).get(recId);
      res.json({ recording: updated });
      return;
    }
    const expiresAt = new Date(Date.now() + plat.recording_retention_days * 86400_000).toISOString();
    const created = await db
      .prepare(
        `INSERT INTO virtual_classroom_recordings (
           classroom_id, school_id, title, provider, file_uuid, duration_seconds, size_bytes,
           status, available_to_students, expires_at, started_by
         ) VALUES (?, ?, ?, 'CLOUD_UPLOAD', ?, ?, ?, 'READY', ?, ?, ?)
         RETURNING *`
      )
      .get(
        room.id,
        room.school_id,
        String(req.body?.title || `${room.title} - Recording`).slice(0, 180),
        stored.file_uuid,
        duration,
        req.file.buffer.length,
        availToStudents,
        expiresAt,
        req.user!.id
      );
    await logClassroomEvent({
      classroomId: room.id,
      schoolId: room.school_id,
      actorUserId: req.user!.id,
      eventType: 'RECORDING_UPLOADED',
      details: { recordingId: (created as { id?: number })?.id, sizeBytes: req.file.buffer.length, availableToStudents: availToStudents },
    });
    res.status(201).json({ recording: created });
  }
);

virtualClassroomRouter.patch('/virtual-classrooms/:id/recordings/:recId', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the host or administrator can update recordings.' });
    return;
  }
  const rec = (await db
    .prepare(`SELECT * FROM virtual_classroom_recordings WHERE id = ? AND classroom_id = ?`)
    .get(Number(req.params.recId), room.id)) as Record<string, unknown> | undefined;
  if (!rec) { res.status(404).json({ error: 'Recording not found.' }); return; }

  const title = req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 180) || String(rec.title) : String(rec.title);
  const avail =
    req.body?.available_to_students !== undefined
      ? req.body.available_to_students ? 1 : 0
      : Number(rec.available_to_students ?? 1);
  await db
    .prepare(`UPDATE virtual_classroom_recordings SET title = ?, available_to_students = ? WHERE id = ? AND classroom_id = ?`)
    .run(title, avail, Number(rec.id), room.id);
  const updated = await db.prepare(`SELECT * FROM virtual_classroom_recordings WHERE id = ?`).get(Number(rec.id));
  res.json({ recording: updated });
});

virtualClassroomRouter.get('/virtual-classrooms/:id/recordings/:recId/stream', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const isMod = isClassroomModerator(req.user!, room);
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }

  const rec = (await db
    .prepare(`SELECT * FROM virtual_classroom_recordings WHERE id = ? AND classroom_id = ? AND status <> 'DELETED'`)
    .get(Number(req.params.recId), room.id)) as Record<string, unknown> | undefined;
  if (!rec || !rec.file_uuid) { res.status(404).json({ error: 'Recording file not found.' }); return; }
  if (!isMod && (rec.status !== 'READY' || Number(rec.available_to_students) !== 1)) {
    res.status(403).json({ error: 'This recording has not been shared with students yet.' });
    return;
  }

  const obj = await getCloudObjectByUuid(String(rec.file_uuid));
  if (!obj) { res.status(404).json({ error: 'Recording payload not found in storage.' }); return; }
  const buffer = await readCloudObjectBuffer(obj);
  const total = buffer.length;
  const safeName = obj.original_filename.replace(/"/g, '').replace(/[\r\n]/g, '');
  res.setHeader('Content-Type', obj.mime_type || 'video/webm');
  res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
  res.setHeader('Accept-Ranges', 'bytes');

  const range = req.headers.range;
  if (range && typeof range === 'string') {
    const m = /bytes=(\d+)-(\d*)/.exec(range);
    if (m) {
      const start = Number(m[1]);
      const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < total) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        res.send(buffer.subarray(start, end + 1));
        return;
      }
    }
  }
  res.setHeader('Content-Length', String(total));
  res.send(buffer);
});

virtualClassroomRouter.get('/virtual-classrooms/:id/absent-students', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher or administrator can view absent students.' });
    return;
  }

  // Merge invited classroom participants with enrolled students in the class (if assigned)
  const partRows = (await db
    .prepare(
      `SELECT p.user_id, u.full_name, u.email, p.attendance_status, p.total_duration_seconds,
              st.id AS student_id, par.user_id AS parent_user_id, par.full_name AS parent_name
       FROM virtual_classroom_participants p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN students st ON st.school_id = p.school_id AND st.user_id = p.user_id
       LEFT JOIN parents par ON par.id = st.parent_id AND par.school_id = st.school_id
       WHERE p.classroom_id = ? AND p.role_in_room = 'STUDENT'
       ORDER BY u.full_name ASC`
    )
    .all(room.id)) as Array<Record<string, unknown>>;

  const seenUserIds = new Set(partRows.map((r) => Number(r.user_id)));
  const merged: Array<Record<string, unknown>> = partRows.map((r) => ({
    user_id: Number(r.user_id),
    student_id: r.student_id ? Number(r.student_id) : null,
    full_name: String(r.full_name || ''),
    email: String(r.email || ''),
    attendance_status: String(r.attendance_status || 'ABSENT'),
    total_duration_seconds: Number(r.total_duration_seconds || 0),
    parent_user_id: r.parent_user_id ? Number(r.parent_user_id) : null,
    parent_name: r.parent_name ? String(r.parent_name) : '',
  }));

  if (room.class_id) {
    const enrolled = (await db
      .prepare(
        `SELECT st.id AS student_id, st.user_id, COALESCE(u.full_name, st.full_name) AS full_name,
                COALESCE(u.email, '') AS email, par.user_id AS parent_user_id, par.full_name AS parent_name
         FROM students st
         JOIN users u ON u.id = st.user_id
         LEFT JOIN parents par ON par.id = st.parent_id AND par.school_id = st.school_id
         WHERE st.school_id = ? AND st.class_id = ? AND st.user_id IS NOT NULL
         ORDER BY st.full_name ASC`
      )
      .all(room.school_id, room.class_id)) as Array<Record<string, unknown>>;

    for (const s of enrolled) {
      const uid = Number(s.user_id);
      if (!uid || seenUserIds.has(uid)) continue;
      seenUserIds.add(uid);
      merged.push({
        user_id: uid,
        student_id: s.student_id ? Number(s.student_id) : null,
        full_name: String(s.full_name || ''),
        email: String(s.email || ''),
        attendance_status: 'ABSENT',
        total_duration_seconds: 0,
        parent_user_id: s.parent_user_id ? Number(s.parent_user_id) : null,
        parent_name: s.parent_name ? String(s.parent_name) : '',
      });
    }
  }

  merged.sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
  res.json({
    students: merged,
    summary: {
      total: merged.length,
      absent: merged.filter((s) => s.attendance_status === 'ABSENT').length,
      partial: merged.filter((s) => s.attendance_status === 'PARTIAL').length,
      present: merged.filter((s) => s.attendance_status === 'PRESENT' || s.attendance_status === 'LATE').length,
    },
  });
});

virtualClassroomRouter.post(
  '/virtual-classrooms/:id/recordings/:recId/send-to-absent',
  authenticate,
  async (req, res) => {
    const room = await getClassroomById(Number(req.params.id));
    if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
    if (!isClassroomModerator(req.user!, room)) {
      res.status(403).json({ error: 'Only the teacher or administrator can send recordings to absent students.' });
      return;
    }

    const rec = (await db
      .prepare(`SELECT * FROM virtual_classroom_recordings WHERE id = ? AND classroom_id = ? AND status = 'READY'`)
      .get(Number(req.params.recId), room.id)) as Record<string, unknown> | undefined;
    if (!rec || !rec.file_uuid) {
      res.status(404).json({ error: 'Recording not found or not yet ready to share.' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const includePartial = body.include_partial === true || body.include_partial === 1;
    const notifyParents = body.notify_parents === true || body.notify_parents === 1;
    const customNote = String(body.message || '').trim().slice(0, 1200);
    const explicitUserIds = Array.isArray(body.student_user_ids)
      ? Array.from(new Set(body.student_user_ids.map(Number).filter((n) => Number.isFinite(n) && n > 0)))
      : [];

    // Ensure recording is marked available to students
    await db
      .prepare(`UPDATE virtual_classroom_recordings SET available_to_students = 1 WHERE id = ? AND classroom_id = ?`)
      .run(Number(rec.id), room.id);

    // Resolve eligible target students strictly inside this school & classroom
    const allowedStatuses = includePartial ? ['ABSENT', 'PARTIAL'] : ['ABSENT'];
    const targetMap = new Map<number, { user_id: number; student_id: number | null; full_name: string; parent_user_id: number | null }>();

    const partRows = (await db
      .prepare(
        `SELECT p.user_id, u.full_name, p.attendance_status, st.id AS student_id, par.user_id AS parent_user_id
         FROM virtual_classroom_participants p
         JOIN users u ON u.id = p.user_id
         LEFT JOIN students st ON st.school_id = p.school_id AND st.user_id = p.user_id
         LEFT JOIN parents par ON par.id = st.parent_id AND par.school_id = st.school_id
         WHERE p.classroom_id = ? AND p.school_id = ? AND p.role_in_room = 'STUDENT'`
      )
      .all(room.id, room.school_id)) as Array<Record<string, unknown>>;

    for (const r of partRows) {
      const uid = Number(r.user_id);
      const status = String(r.attendance_status || 'ABSENT');
      const matches = explicitUserIds.length > 0 ? explicitUserIds.includes(uid) : allowedStatuses.includes(status);
      if (matches && uid > 0) {
        targetMap.set(uid, {
          user_id: uid,
          student_id: r.student_id ? Number(r.student_id) : null,
          full_name: String(r.full_name || 'Student'),
          parent_user_id: r.parent_user_id ? Number(r.parent_user_id) : null,
        });
      }
    }

    if (room.class_id) {
      const enrolled = (await db
        .prepare(
          `SELECT st.id AS student_id, st.user_id, COALESCE(u.full_name, st.full_name) AS full_name,
                  par.user_id AS parent_user_id
           FROM students st
           JOIN users u ON u.id = st.user_id
           LEFT JOIN parents par ON par.id = st.parent_id AND par.school_id = st.school_id
           WHERE st.school_id = ? AND st.class_id = ? AND st.user_id IS NOT NULL`
        )
        .all(room.school_id, room.class_id)) as Array<Record<string, unknown>>;

      const presentIds = new Set(
        partRows
          .filter((r) => ['PRESENT', 'LATE'].includes(String(r.attendance_status || '')))
          .map((r) => Number(r.user_id))
      );

      for (const s of enrolled) {
        const uid = Number(s.user_id);
        if (!uid || targetMap.has(uid)) continue;
        const matches = explicitUserIds.length > 0 ? explicitUserIds.includes(uid) : !presentIds.has(uid);
        if (matches) {
          targetMap.set(uid, {
            user_id: uid,
            student_id: s.student_id ? Number(s.student_id) : null,
            full_name: String(s.full_name || 'Student'),
            parent_user_id: s.parent_user_id ? Number(s.parent_user_id) : null,
          });
        }
      }
    }

    const targets = Array.from(targetMap.values());
    if (targets.length === 0) {
      res.status(400).json({ error: 'No matching absent students found to send this recording to.' });
      return;
    }

    const recTitle = String(rec.title || room.title);
    const durationSec = Number(rec.duration_seconds || 0);
    const durationLabel = durationSec > 0 ? `${Math.floor(durationSec / 60)}m ${durationSec % 60}s` : '';
    const subjectLine = `Class Recording: ${recTitle}`;

    let sentCount = 0;
    let parentNotifiedCount = 0;
    const notifiedParents = new Set<number>();

    for (const target of targets) {
      const msgLines = [
        `Hello ${target.full_name},`,
        '',
        `Your teacher (${req.user!.full_name}) shared a video/audio recording from "${room.title}" (${recTitle}${durationLabel ? `, ${durationLabel}` : ''}) because you missed the live session.`,
      ];
      if (customNote) {
        msgLines.push('', `Teacher's note: ${customNote}`);
      }
      msgLines.push(
        '',
        'Open Student Portal -> Online Classes -> Recordings to watch, listen, or download this lesson.'
      );

      await db
        .prepare(
          `INSERT INTO portal_messages (school_id, sender_user_id, recipient_user_id, student_id, subject, body, is_read)
           VALUES (?, ?, ?, ?, ?, ?, 0)`
        )
        .run(room.school_id, req.user!.id, target.user_id, target.student_id, subjectLine, msgLines.join('\n'));
      sentCount += 1;

      if (notifyParents && target.parent_user_id && !notifiedParents.has(target.parent_user_id)) {
        const parentLines = [
          `Hello Parent/Guardian,`,
          '',
          `A lesson recording from "${room.title}" (${recTitle}) has been shared with ${target.full_name} by ${req.user!.full_name}.`,
        ];
        if (customNote) parentLines.push('', `Teacher's note: ${customNote}`);
        parentLines.push('', 'Your child can watch, listen, or download it inside Student Portal -> Online Classes.');
        await db
          .prepare(
            `INSERT INTO portal_messages (school_id, sender_user_id, recipient_user_id, student_id, subject, body, is_read)
             VALUES (?, ?, ?, ?, ?, ?, 0)`
          )
          .run(room.school_id, req.user!.id, target.parent_user_id, target.student_id, subjectLine, parentLines.join('\n'));
        notifiedParents.add(target.parent_user_id);
        parentNotifiedCount += 1;
      }
    }

    broadcastToClassroom(room.id, {
      type: 'recording:shared',
      recordingId: Number(rec.id),
      sentCount,
    });

    await logClassroomEvent({
      classroomId: room.id,
      schoolId: room.school_id,
      actorUserId: req.user!.id,
      eventType: 'RECORDING_SENT_TO_ABSENT',
      details: {
        recordingId: Number(rec.id),
        sentCount,
        parentNotifiedCount,
        recipientUserIds: targets.map((t) => t.user_id),
      },
    });

    res.json({
      ok: true,
      sentCount,
      parentNotifiedCount,
      recipients: targets.map((t) => ({ user_id: t.user_id, full_name: t.full_name })),
    });
  }
);

virtualClassroomRouter.delete('/virtual-classrooms/:id/recordings/:recId', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the host or administrator can delete recordings.' });
    return;
  }
  const rec = (await db
    .prepare(`SELECT * FROM virtual_classroom_recordings WHERE id = ? AND classroom_id = ?`)
    .get(Number(req.params.recId), room.id)) as Record<string, unknown> | undefined;
  if (!rec) { res.status(404).json({ error: 'Recording not found.' }); return; }
  if (rec.file_uuid) {
    const obj = await getCloudObjectByUuid(String(rec.file_uuid));
    if (obj) {
      await deleteCloudObject(obj).catch(() => {});
    }
  }
  await db.prepare(`UPDATE virtual_classroom_recordings SET status = 'DELETED' WHERE id = ?`).run(Number(rec.id));
  res.json({ ok: true });
});

// =========================================================================
// ATTENDANCE & PARTICIPATION
// =========================================================================

virtualClassroomRouter.get('/virtual-classrooms/:id/attendance', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const isMod = isClassroomModerator(req.user!, room);

  const rows = (await db
    .prepare(
      isMod
        ? `SELECT p.*, u.full_name, u.email, u.role
           FROM virtual_classroom_participants p
           JOIN users u ON u.id = p.user_id
           WHERE p.classroom_id = ?
           ORDER BY CASE p.role_in_room WHEN 'TEACHER' THEN 0 ELSE 1 END, u.full_name ASC`
        : `SELECT p.*, u.full_name, u.role
           FROM virtual_classroom_participants p
           JOIN users u ON u.id = p.user_id
           WHERE p.classroom_id = ? AND p.user_id = ?`
    )
    .all(...(isMod ? [room.id] : [room.id, req.user!.id]))) as Array<Record<string, unknown>>;

  res.json({
    attendance: rows,
    minAttendanceMinutes: room.min_attendance_minutes,
    summary: {
      total: rows.length,
      present: rows.filter((r) => r.attendance_status === 'PRESENT').length,
      late: rows.filter((r) => r.attendance_status === 'LATE').length,
      partial: rows.filter((r) => r.attendance_status === 'PARTIAL').length,
      absent: rows.filter((r) => r.attendance_status === 'ABSENT').length,
    },
  });
});

virtualClassroomRouter.patch('/virtual-classrooms/:id/attendance/:participantId', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher can override attendance.' });
    return;
  }
  const status = String(req.body?.attendance_status || '').toUpperCase();
  if (!['PRESENT', 'LATE', 'PARTIAL', 'ABSENT'].includes(status)) {
    res.status(400).json({ error: 'Invalid attendance status.' });
    return;
  }
  await db
    .prepare(
      `UPDATE virtual_classroom_participants
       SET attendance_status = ?, attendance_override = 1, notes = ?
       WHERE id = ? AND classroom_id = ?`
    )
    .run(status, String(req.body?.notes || '').slice(0, 300), Number(req.params.participantId), room.id);
  res.json({ ok: true });
});

virtualClassroomRouter.get('/virtual-classrooms/:id/attendance/export.csv', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher or administrator can export attendance.' });
    return;
  }
  const rows = (await db
    .prepare(
      `SELECT p.*, u.full_name, u.email
       FROM virtual_classroom_participants p
       JOIN users u ON u.id = p.user_id
       WHERE p.classroom_id = ?
       ORDER BY u.full_name ASC`
    )
    .all(room.id)) as Array<Record<string, unknown>>;

  const headers = ['Participant', 'Email', 'Role', 'Status', 'Joined At', 'Left At', 'Duration (min)', 'Reconnects', 'Engagement Events', 'Guardian Consent', 'Notes'];
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((r) =>
      [
        r.full_name,
        r.email,
        r.role_in_room,
        r.attendance_status,
        r.joined_at || '',
        r.left_at || '',
        Math.round((Number(r.total_duration_seconds ?? 0) / 60) * 10) / 10,
        r.reconnect_count ?? 0,
        r.engagement_events_count ?? 0,
        Number(r.guardian_consent_verified) ? 'YES' : 'NO',
        r.notes || '',
      ]
        .map(csvCell)
        .join(',')
    ),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="attendance-class-${room.id}.csv"`);
  res.send(lines.join('\n'));
});

// =========================================================================
// BREAKOUT ROOMS
// =========================================================================

virtualClassroomRouter.get('/virtual-classrooms/:id/breakouts', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  const access = await canUserAccessClassroom(req.user!, room);
  if (!access.allowed) { res.status(403).json({ error: 'Access denied.' }); return; }
  const rows = (await db
    .prepare(`SELECT * FROM virtual_classroom_breakout_rooms WHERE classroom_id = ? ORDER BY id ASC`)
    .all(room.id)) as Array<Record<string, unknown>>;
  res.json({
    breakouts: rows.map((r) => ({
      ...r,
      assigned_user_ids: safeJsonParse<number[]>(r.assigned_user_ids_json, []),
    })),
  });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/breakouts', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher can create breakout rooms.' });
    return;
  }
  const name = String(req.body?.name || '').trim().slice(0, 80);
  if (!name) { res.status(400).json({ error: 'Breakout room name is required.' }); return; }
  const assigned = Array.isArray(req.body?.assigned_user_ids)
    ? req.body.assigned_user_ids.map(Number).filter(Boolean)
    : [];
  const durationMinutes = Math.max(5, Math.min(120, Number(req.body?.duration_minutes ?? 15)));
  const endsAt = new Date(Date.now() + durationMinutes * 60_000).toISOString();

  const created = (await db
    .prepare(
      `INSERT INTO virtual_classroom_breakout_rooms (
         classroom_id, school_id, name, assigned_user_ids_json, duration_minutes, ends_at, status, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?)
       RETURNING *`
    )
    .get(room.id, room.school_id, name, JSON.stringify(assigned), durationMinutes, endsAt, req.user!.id)) as Record<string, unknown>;

  broadcastToClassroom(room.id, { type: 'breakout:updated' });
  res.status(201).json({ breakout: { ...created, assigned_user_ids: assigned } });
});

virtualClassroomRouter.patch('/virtual-classrooms/:id/breakouts/:roomId', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher can manage breakout rooms.' });
    return;
  }
  const assigned = Array.isArray(req.body?.assigned_user_ids)
    ? req.body.assigned_user_ids.map(Number).filter(Boolean)
    : undefined;
  const status = req.body?.status === 'CLOSED' ? 'CLOSED' : req.body?.status === 'OPEN' ? 'OPEN' : undefined;

  if (assigned) {
    await db
      .prepare(`UPDATE virtual_classroom_breakout_rooms SET assigned_user_ids_json = ? WHERE id = ? AND classroom_id = ?`)
      .run(JSON.stringify(assigned), Number(req.params.roomId), room.id);
  }
  if (status) {
    await db
      .prepare(`UPDATE virtual_classroom_breakout_rooms SET status = ? WHERE id = ? AND classroom_id = ?`)
      .run(status, Number(req.params.roomId), room.id);
  }
  broadcastToClassroom(room.id, { type: 'breakout:updated' });
  res.json({ ok: true });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/breakouts/broadcast', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher can broadcast announcements.' });
    return;
  }
  const message = String(req.body?.message || '').trim().slice(0, 500);
  if (!message) { res.status(400).json({ error: 'Announcement message is required.' }); return; }
  broadcastToClassroom(room.id, { type: 'room:announcement', message, from: req.user!.full_name });
  res.json({ ok: true });
});

virtualClassroomRouter.post('/virtual-classrooms/:id/breakouts/close-all', authenticate, async (req, res) => {
  const room = await getClassroomById(Number(req.params.id));
  if (!room) { res.status(404).json({ error: 'Classroom not found.' }); return; }
  if (!isClassroomModerator(req.user!, room)) {
    res.status(403).json({ error: 'Only the teacher can close breakout rooms.' });
    return;
  }
  await db
    .prepare(`UPDATE virtual_classroom_breakout_rooms SET status = 'CLOSED' WHERE classroom_id = ?`)
    .run(room.id);
  broadcastToClassroom(room.id, { type: 'breakout:updated', recalled: true });
  res.json({ ok: true });
});

// =========================================================================
// PARENT PORTAL (READ-ONLY CHILDREN'S SCHEDULE, ATTENDANCE & CONSENT)
// =========================================================================

virtualClassroomRouter.get(
  '/parent/virtual-classrooms',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const user = req.user!;
    const schoolId = req.effectiveSchoolId!;
    if (!hasUserRole(user, 'parent') && !isSchoolAdminRole(user)) {
      res.status(403).json({ error: 'Parent portal access required.' });
      return;
    }

    const parentRow = (await db
      .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ? LIMIT 1`)
      .get(schoolId, user.id)) as { id: number } | undefined;

    if (!parentRow) {
      res.json({ children: [], classrooms: [] });
      return;
    }

    const children = (await db
      .prepare(
        `SELECT s.id AS student_id, s.user_id, s.full_name, s.class_id, c.name AS class_name,
                COALESCE(vc.recording_consent, 0) AS recording_consent,
                COALESCE(vc.live_video_consent, 1) AS live_video_consent
         FROM students s
         LEFT JOIN classes c ON c.id = s.class_id
         LEFT JOIN virtual_classroom_consents vc ON vc.school_id = s.school_id AND vc.student_user_id = s.user_id
         WHERE s.school_id = ? AND s.parent_id = ?`
      )
      .all(schoolId, parentRow.id)) as Array<Record<string, unknown>>;

    const classIds = Array.from(
      new Set(children.map((c) => Number(c.class_id)).filter((n) => Number.isFinite(n) && n > 0))
    );
    const childUserIds = children.map((c) => Number(c.user_id)).filter((n) => Number.isFinite(n) && n > 0);

    let classrooms: Array<Record<string, unknown>> = [];
    if (classIds.length > 0) {
      classrooms = (await db
        .prepare(
          `SELECT vc.id, vc.title, vc.education_level_code, vc.status, vc.scheduled_start, vc.scheduled_end,
                  vc.class_id, c.name AS class_name, s.name AS subject_name, u.full_name AS teacher_name,
                  (SELECT COUNT(*) FROM virtual_classroom_materials m WHERE m.classroom_id = vc.id AND m.material_type = 'ASSIGNMENT') AS assignments_count
           FROM virtual_classrooms vc
           LEFT JOIN classes c ON c.id = vc.class_id
           LEFT JOIN subjects s ON s.id = vc.subject_id
           LEFT JOIN users u ON u.id = vc.teacher_user_id
           WHERE vc.school_id = ? AND vc.class_id IN (${classIds.map(() => '?').join(',')})
           ORDER BY vc.scheduled_start DESC
           LIMIT 100`
        )
        .all(schoolId, ...classIds)) as Array<Record<string, unknown>>;
    }

    const attendanceByChild =
      childUserIds.length > 0
        ? ((await db
            .prepare(
              `SELECT p.classroom_id, p.user_id, p.attendance_status, p.total_duration_seconds
               FROM virtual_classroom_participants p
               WHERE p.school_id = ? AND p.user_id IN (${childUserIds.map(() => '?').join(',')})`
            )
            .all(schoolId, ...childUserIds)) as Array<Record<string, unknown>>)
        : [];

    res.json({ children, classrooms, attendance: attendanceByChild });
  }
);

virtualClassroomRouter.put(
  '/parent/virtual-classrooms/consent/:studentUserId',
  authenticate,
  requireSchoolContext,
  async (req, res) => {
    const user = req.user!;
    const schoolId = req.effectiveSchoolId!;
    const studentUserId = Number(req.params.studentUserId);

    // Strictly verify this parent owns this child record in this school
    const parentRow = (await db
      .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ? LIMIT 1`)
      .get(schoolId, user.id)) as { id: number } | undefined;
    if (!parentRow) {
      res.status(403).json({ error: 'Parent profile not found.' });
      return;
    }
    const child = await db
      .prepare(`SELECT id FROM students WHERE school_id = ? AND parent_id = ? AND user_id = ? LIMIT 1`)
      .get(schoolId, parentRow.id, studentUserId);
    if (!child) {
      res.status(403).json({ error: 'You are not authorized to update consent for this student.' });
      return;
    }

    const recordingConsent = req.body?.recording_consent ? 1 : 0;
    const liveVideoConsent = req.body?.live_video_consent === false ? 0 : 1;

    await db
      .prepare(
        `INSERT INTO virtual_classroom_consents (school_id, student_user_id, parent_user_id, recording_consent, live_video_consent, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (school_id, student_user_id) DO UPDATE SET
           parent_user_id = EXCLUDED.parent_user_id,
           recording_consent = EXCLUDED.recording_consent,
           live_video_consent = EXCLUDED.live_video_consent,
           updated_at = EXCLUDED.updated_at`
      )
      .run(schoolId, studentUserId, user.id, recordingConsent, liveVideoConsent, nowUtcSql());

    await db
      .prepare(
        `UPDATE virtual_classroom_participants SET guardian_consent_verified = ?
         WHERE school_id = ? AND user_id = ?`
      )
      .run(recordingConsent, schoolId, studentUserId);

    res.json({ ok: true, recording_consent: recordingConsent, live_video_consent: liveVideoConsent });
  }
);
