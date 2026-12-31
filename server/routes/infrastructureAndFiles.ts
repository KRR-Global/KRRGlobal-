import { Router } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  DATA_DIR,
  db,
  getDatabaseAdapter,
  getDatabaseDiagnosticsSummary,
  logAudit,
  logInfrastructureAudit,
  testDatabaseConnection,
} from '../db.ts';
import {
  authenticate,
  encryptInfraSecret,
  hasUserRole,
  requireRoles,
  validateCloudDocumentFile,
  wrapRouterAsync,
} from '../security.ts';
import {
  canUserAccessClassroom,
  getClassroomById,
  isClassroomModerator,
} from '../services/virtualClassroomService.ts';
import {
  createVerifiedSnapshotBackup,
  listCloudBackups,
  readBackupSnapshotBuffer,
} from '../services/backupService.ts';
import {
  getResolvedDomainConfig,
  normalizeBaseUrlWithPath,
  normalizeOriginUrl,
  parseAllowedOriginsInput,
  refreshDomainConfigCache,
} from '../services/domainConfigService.ts';
import {
  getPostgreSqlTableRowCounts,
  getSchemaMigrationsLedger,
  listRecentMigrationReports,
  migrateSqliteToPostgres,
} from '../services/migrationService.ts';
import {
  getResolvedSmtpConfig,
  isWhatsAppConfigured,
  sendEmailNotification,
  testSmtpConnection,
  testWhatsAppConnection,
} from '../services/notificationService.ts';
import {
  CLOUD_STORAGE_BUCKETS,
  type CloudStorageBucket,
  createSignedDownloadUrl,
  deleteCloudObject,
  getCloudObjectByUuid,
  getResolvedCloudinaryConfig,
  getResolvedCronConfig,
  getResolvedGeminiConfig,
  getResolvedSupabaseConfig,
  getStorageConfig,
  initializeAllSupabaseBuckets,
  isCloudinaryConfigured,
  isStrictCloudStorageRequired,
  isSupabaseConfigured,
  readCloudObjectBuffer,
  refreshCloudCredentialsCache,
  testCloudStorageConnectivity,
  uploadCloudObject,
} from '../services/storageService.ts';
import { getPlatformSettings } from '../services/saasService.ts';
import { getResolvedWhatsappConfig } from '../services/whatsappService.ts';

export const infrastructureAndFilesRouter = wrapRouterAsync(Router());

const uploadCloudFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const PROTECTED_DOCUMENT_BUCKETS = new Set<string>([
  'school-documents',
  'certificates',
  'reports',
  'generated-pdfs',
  'system-backups',
]);

// ============================================================================
// 1. UNIFIED CLOUD DOCUMENT & MEDIA VAULT (/api/files/*)
// ============================================================================

infrastructureAndFilesRouter.post(
  '/files/upload',
  authenticate,
  uploadCloudFile.single('file'),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'File upload payload is required.' });
      return;
    }

    const user = req.user!;
    const requestedBucket = String(req.body?.bucket || 'general-attachments').trim() as CloudStorageBucket;
    if (!CLOUD_STORAGE_BUCKETS.includes(requestedBucket)) {
      res.status(400).json({ error: 'Invalid cloud storage bucket.' });
      return;
    }

    if (requestedBucket === 'system-backups' && user.role !== 'platform_super_admin') {
      res.status(403).json({ error: 'Only Platform Super Administrators may upload system backup objects.' });
      return;
    }

    if ((user.role === 'parent' || user.role === 'student') && PROTECTED_DOCUMENT_BUCKETS.has(requestedBucket)) {
      res.status(403).json({ error: 'Insufficient permissions for this institutional document bucket.' });
      return;
    }

    const schoolId =
      user.role === 'platform_super_admin' && req.body?.schoolId !== undefined
        ? req.body.schoolId === '' || req.body.schoolId === 'null'
          ? null
          : Number(req.body.schoolId)
        : req.effectiveSchoolId ?? null;

    if (user.role !== 'platform_super_admin' && !schoolId) {
      res.status(400).json({ error: 'Active school tenant context is required for file upload.' });
      return;
    }

    const storageCfg = await getStorageConfig();
    const check = validateCloudDocumentFile(req.file.buffer, req.file.originalname, req.file.mimetype, {
      maxSizeMb: storageCfg.max_upload_size_mb,
      allowedExtensions: storageCfg.allowed_extensions,
    });

    if (!check.valid) {
      res.status(400).json({ error: check.error || 'File failed security validation.' });
      return;
    }

    const entityType = String(req.body?.entityType || 'general_attachment')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 60);
    const entityId = String(req.body?.entityId || '').trim().slice(0, 80);
    const accessLevel =
      user.role !== 'parent' && user.role !== 'student' && req.body?.accessLevel === 'PUBLIC'
        ? 'PUBLIC'
        : storageCfg.bucket_privacy[requestedBucket] === 'PUBLIC'
          ? 'PUBLIC'
          : 'PRIVATE';

    const saved = await uploadCloudObject({
      schoolId,
      ownerUserId: user.id,
      bucket: requestedBucket,
      entityType: entityType || 'general_attachment',
      entityId,
      originalFilename: path.basename(req.file.originalname).slice(0, 220),
      buffer: req.file.buffer,
      mimeType: check.detectedMime,
      ext: check.ext,
      isImageMedia: check.isImage,
      accessLevel,
    });

    await logAudit({
      schoolId,
      actorUserId: user.id,
      entityType: 'cloud_storage_object',
      entityId: saved.file_uuid,
      action: 'CLOUD_FILE_UPLOADED',
      details: {
        bucket: saved.storage_bucket,
        provider: saved.storage_provider,
        mimeType: saved.mime_type,
        sizeBytes: saved.size_bytes,
      },
      ipAddress: req.ip,
    });

    res.status(201).json({ file: saved });
  }
);

infrastructureAndFilesRouter.get('/files', authenticate, async (req, res) => {
  const user = req.user!;
  const bucketFilter = req.query.bucket ? String(req.query.bucket) : null;
  const entityFilter = req.query.entityType ? String(req.query.entityType) : null;
  const conditions: string[] = [`retention_status != 'DELETED'`];
  const params: unknown[] = [];

  if (user.role === 'platform_super_admin') {
    if (req.query.schoolId) {
      conditions.push(`school_id = ?`);
      params.push(Number(req.query.schoolId));
    }
  } else if (user.role === 'parent' || user.role === 'student') {
    conditions.push(`school_id = ? AND (owner_user_id = ? OR access_level = 'PUBLIC')`);
    params.push(req.effectiveSchoolId, user.id);
  } else {
    conditions.push(`school_id = ?`);
    params.push(req.effectiveSchoolId);
  }

  if (bucketFilter) {
    conditions.push(`storage_bucket = ?`);
    params.push(bucketFilter);
  }
  if (entityFilter) {
    conditions.push(`entity_type = ?`);
    params.push(entityFilter);
  }

  const files = await db
    .prepare(
      `SELECT id, file_uuid, school_id, owner_user_id, entity_type, entity_id,
              original_filename, storage_provider, storage_bucket, object_key,
              mime_type, file_ext, size_bytes, sha256, access_level,
              verification_status, retention_status, created_at
       FROM cloud_storage_objects
       WHERE ${conditions.join(' AND ')}
       ORDER BY id DESC LIMIT 200`
    )
    .all(...params);

  res.json({ files });
});

async function authorizeObjectAccess(
  fileUuid: string,
  user: Express.Request['user'] & {},
  effectiveSchoolId: number | null | undefined
) {
  const obj = await getCloudObjectByUuid(fileUuid);
  if (!obj) {
    return { status: 404 as const, error: 'Cloud file not found.' };
  }
  if (user.role === 'platform_super_admin') {
    return { status: 200 as const, obj };
  }
  if (obj.storage_bucket === 'system-backups') {
    return { status: 403 as const, error: 'System backups are restricted to Platform Super Administrators.' };
  }
  if (obj.access_level === 'PUBLIC' && obj.school_id === effectiveSchoolId) {
    return { status: 200 as const, obj };
  }
  if (obj.school_id !== effectiveSchoolId) {
    return { status: 403 as const, error: 'Cross-tenant file access denied.' };
  }
  if (user.role === 'parent' || user.role === 'student') {
    if (obj.owner_user_id !== user.id) {
      // Allow students & linked parents to access virtual classroom recordings, lesson materials, and whiteboard assets
      if (
        obj.entity_type === 'virtual_classroom_recording' ||
        obj.entity_type === 'virtual_classroom_material' ||
        obj.entity_type === 'virtual_classroom_whiteboard_asset'
      ) {
        const roomId = Number(obj.entity_id || 0);
        const room = roomId > 0 ? await getClassroomById(roomId) : null;
        if (room && room.school_id === effectiveSchoolId) {
          let allowed = false;
          if (hasUserRole(user, 'student')) {
            const access = await canUserAccessClassroom(user, room);
            allowed = access.allowed;
          } else if (hasUserRole(user, 'parent')) {
            const parentRow = (await db
              .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ? LIMIT 1`)
              .get(room.school_id, user.id)) as { id: number } | undefined;
            if (parentRow && room.class_id) {
              const linked = await db
                .prepare(`SELECT id FROM students WHERE school_id = ? AND parent_id = ? AND class_id = ? LIMIT 1`)
                .get(room.school_id, parentRow.id, room.class_id);
              allowed = Boolean(linked);
            } else if (parentRow) {
              const linkedPart = await db
                .prepare(
                  `SELECT p.id FROM virtual_classroom_participants p
                   JOIN students s ON s.user_id = p.user_id AND s.school_id = p.school_id
                   WHERE p.classroom_id = ? AND s.parent_id = ? LIMIT 1`
                )
                .get(room.id, parentRow.id);
              allowed = Boolean(linkedPart);
            }
          }
          if (allowed) {
            if (obj.entity_type === 'virtual_classroom_recording' && !isClassroomModerator(user, room)) {
              const rec = await db
                .prepare(
                  `SELECT id FROM virtual_classroom_recordings
                   WHERE classroom_id = ? AND file_uuid = ? AND status = 'READY' AND available_to_students = 1
                   LIMIT 1`
                )
                .get(room.id, obj.file_uuid);
              if (rec) return { status: 200 as const, obj };
            } else {
              return { status: 200 as const, obj };
            }
          }
        }
      }
      return { status: 403 as const, error: 'Access denied to this private file.' };
    }
  }
  return { status: 200 as const, obj };
}

infrastructureAndFilesRouter.get('/files/:uuid/signed-url', authenticate, async (req, res) => {
  const authz = await authorizeObjectAccess(String(req.params.uuid), req.user!, req.effectiveSchoolId);
  if (authz.status !== 200) {
    res.status(authz.status).json({ error: authz.error });
    return;
  }
  const expires = req.query.expiresIn ? Number(req.query.expiresIn) : undefined;
  const signed = await createSignedDownloadUrl(authz.obj, expires);
  res.json({
    fileUuid: authz.obj.file_uuid,
    originalFilename: authz.obj.original_filename,
    mimeType: authz.obj.mime_type,
    url: signed.signedUrl,
    ...signed,
  });
});

infrastructureAndFilesRouter.get('/files/:uuid/download', authenticate, async (req, res) => {
  const authz = await authorizeObjectAccess(String(req.params.uuid), req.user!, req.effectiveSchoolId);
  if (authz.status !== 200) {
    res.status(authz.status).json({ error: authz.error });
    return;
  }

  try {
    const buffer = await readCloudObjectBuffer(authz.obj);
    const total = buffer.length;
    const safeName = authz.obj.original_filename.replace(/"/g, '').replace(/[\r\n]/g, '');
    res.setHeader('Content-Type', authz.obj.mime_type || 'application/octet-stream');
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
  } catch (err) {
    res.status(404).json({ error: (err as Error).message || 'File payload could not be downloaded.' });
  }
});

infrastructureAndFilesRouter.delete('/files/:uuid', authenticate, async (req, res) => {
  const authz = await authorizeObjectAccess(String(req.params.uuid), req.user!, req.effectiveSchoolId);
  if (authz.status !== 200) {
    res.status(authz.status).json({ error: authz.error });
    return;
  }

  const user = req.user!;
  const obj = authz.obj;

  if (user.role !== 'platform_super_admin') {
    if (['financial-documents', 'generated-pdfs', 'system-backups'].includes(obj.storage_bucket)) {
      res.status(403).json({ error: 'Financial and official generated PDFs are immutable audit records.' });
      return;
    }
    const isAdmin = ['school_owner', 'principal', 'admissions_officer'].includes(user.role);
    if (!isAdmin && obj.owner_user_id !== user.id) {
      res.status(403).json({ error: 'Only the file owner or school administrator may delete this file.' });
      return;
    }
  }

  await deleteCloudObject(obj);
  await logAudit({
    schoolId: obj.school_id,
    actorUserId: user.id,
    entityType: 'cloud_storage_object',
    entityId: obj.file_uuid,
    action: 'CLOUD_FILE_DELETED',
    details: { bucket: obj.storage_bucket, objectKey: obj.object_key },
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

// ============================================================================
// 2. INFRASTRUCTURE CONTROL CENTRE (/api/infrastructure/* — Super Admin ONLY)
// ============================================================================

function safeParseJson<T>(raw: unknown, fallback: T): T {
  try {
    return typeof raw === 'string' && raw.trim() ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function ensureInfrastructureSettingsRow(): Promise<void> {
  await db.prepare(`INSERT OR IGNORE INTO infrastructure_settings (id) VALUES (1)`).run();
}

function maskInfraSettings(row: Record<string, unknown> | undefined) {
  const r = row || {};
  const hasStoredPass = Boolean(String(r.smtp_pass_encrypted || '').trim());
  const hasEnvPass = Boolean(process.env.SMTP_PASS?.trim());
  const hasStoredSupaKey = Boolean(String(r.supabase_service_role_key_encrypted || '').trim());
  const hasStoredCloudSecret = Boolean(String(r.cloudinary_api_secret_encrypted || '').trim());
  const hasStoredGeminiKey = Boolean(String(r.gemini_api_key_encrypted || '').trim());
  const hasStoredCronSecret = Boolean(String(r.cron_secret_encrypted || '').trim());
  const supaResolved = getResolvedSupabaseConfig();
  const cloudResolved = getResolvedCloudinaryConfig();
  const geminiResolved = getResolvedGeminiConfig();
  const cronResolved = getResolvedCronConfig();
  return {
    active_storage_provider: String(r.active_storage_provider || 'AUTO'),
    cloudinary_enabled: Number(r.cloudinary_enabled ?? 1),
    signed_url_expiry_seconds: Number(r.signed_url_expiry_seconds ?? 300),
    max_upload_size_mb: Number(r.max_upload_size_mb ?? 15),
    allowed_mime_types: safeParseJson<string[]>(r.allowed_mime_types_json, []),
    allowed_extensions: safeParseJson<string[]>(r.allowed_extensions_json, []),
    retention_days: Number(r.retention_days ?? 1825),
    bucket_privacy: safeParseJson<Record<string, 'PRIVATE' | 'PUBLIC'>>(r.bucket_privacy_json, {}),
    auth_require_email_verification: Number(r.auth_require_email_verification ?? 0),
    auth_min_password_length: Number(r.auth_min_password_length ?? 8),
    auth_reset_expiry_minutes: Number(r.auth_reset_expiry_minutes ?? 60),
    auth_session_expiry_hours: Number(r.auth_session_expiry_hours ?? 168),
    auth_max_failed_attempts: Number(r.auth_max_failed_attempts ?? 8),
    auth_lockout_minutes: Number(r.auth_lockout_minutes ?? 15),
    smtp_host_override: String(r.smtp_host_override || ''),
    smtp_port_override: Number(r.smtp_port_override ?? 587),
    smtp_secure_override: Number(r.smtp_secure_override ?? 0),
    smtp_user_override: String(r.smtp_user_override || ''),
    smtp_pass_masked: hasStoredPass ? '••••••••' : '',
    smtp_pass_configured: hasStoredPass || hasEnvPass,
    smtp_from_override: String(r.smtp_from_override || ''),
    smtp_sender_name: String(r.smtp_sender_name || 'KRR GLOBAL'),
    supabase_url_override: String(r.supabase_url_override || ''),
    supabase_key_masked: hasStoredSupaKey ? '••••••••' : '',
    supabase_key_configured: hasStoredSupaKey || Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
    supabase_source: supaResolved.source,
    cloudinary_cloud_name_override: String(r.cloudinary_cloud_name_override || ''),
    cloudinary_api_key_override: String(r.cloudinary_api_key_override || ''),
    cloudinary_api_secret_masked: hasStoredCloudSecret ? '••••••••' : '',
    cloudinary_api_secret_configured: hasStoredCloudSecret || Boolean(process.env.CLOUDINARY_API_SECRET?.trim()),
    cloudinary_source: cloudResolved.source,
    gemini_api_key_masked: hasStoredGeminiKey ? '••••••••' : '',
    gemini_api_key_configured: geminiResolved.configured,
    gemini_source: geminiResolved.source,
    cron_secret_masked: hasStoredCronSecret ? '••••••••' : '',
    cron_secret_configured: cronResolved.configured,
    cron_source: cronResolved.source,
    primary_domain_url: String(r.primary_domain_url || ''),
    allowed_origins: safeParseJson<string[]>(r.allowed_origins_json, []),
    api_base_url_override: String(r.api_base_url_override || ''),
    contact_recipient_email: String(r.contact_recipient_email || ''),
    api_rate_limit_per_minute: Number(r.rate_limit_max_requests ?? 120),
    rate_limit_window_seconds: Number(r.rate_limit_window_seconds ?? 60),
    maintenance_mode: Number(r.maintenance_mode ?? 0),
    maintenance_message: String(r.maintenance_message || ''),
    backup_retention_count: Number(r.backup_retention_count ?? 14),
    updated_at: r.updated_at || null,
  };
}

infrastructureAndFilesRouter.get(
  '/infrastructure/overview',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const dbSummary = getDatabaseDiagnosticsSummary();
    const dbConn = await testDatabaseConnection();
    const schemaMigrations = await getSchemaMigrationsLedger();
    const recentMigrations = listRecentMigrationReports(5);

    await refreshCloudCredentialsCache();
    await ensureInfrastructureSettingsRow();
    const settingsRow = (await db
      .prepare(`SELECT * FROM infrastructure_settings WHERE id = 1`)
      .get()) as Record<string, unknown> | undefined;
    const settings = maskInfraSettings(settingsRow);

    const storageStats = await db
      .prepare(
        `SELECT storage_provider, storage_bucket, COUNT(*) AS file_count, COALESCE(SUM(size_bytes), 0) AS total_bytes
         FROM cloud_storage_objects
         WHERE retention_status != 'DELETED'
         GROUP BY storage_provider, storage_bucket`
      )
      .all();

    const userStats = (await db
      .prepare(
        `SELECT COUNT(*) AS total_users,
                SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_users,
                SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS suspended_users
         FROM users`
      )
      .get()) as Record<string, unknown>;

    const activeSessions = (await db
      .prepare(`SELECT COUNT(*) AS cnt FROM sessions`)
      .get()) as { cnt: number };

    const recentFailures = (await db
      .prepare(`SELECT COUNT(*) AS cnt FROM user_login_history WHERE outcome != 'SUCCESS'`)
      .get()) as { cnt: number };

    const emailCounts = (await db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'SENT' THEN 1 ELSE 0 END) AS sent,
                SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS failed,
                SUM(CASE WHEN status = 'QUEUED_NO_SMTP' THEN 1 ELSE 0 END) AS queued
         FROM email_logs`
      )
      .get()) as Record<string, unknown>;

    const errorCount = (await db
      .prepare(`SELECT COUNT(*) AS cnt FROM system_error_logs`)
      .get()) as { cnt: number };

    const backups = await listCloudBackups(5);
    const resolvedSmtp = await getResolvedSmtpConfig();
    const resolvedDomains = await getResolvedDomainConfig();

    res.json({
      database: {
        ...dbSummary,
        connection: dbConn,
        localSqliteSourceAvailable: false,
        schemaMigrations,
        recentMigrations,
      },
      storage: {
        supabaseConfigured: isSupabaseConfigured(),
        cloudinaryConfigured: isCloudinaryConfigured(),
        strictCloudEnforced: isStrictCloudStorageRequired(),
        buckets: CLOUD_STORAGE_BUCKETS,
        stats: storageStats,
      },
      auth: {
        ...userStats,
        activeSessions: Number(activeSessions?.cnt ?? 0),
        failedLoginsRecorded: Number(recentFailures?.cnt ?? 0),
      },
      email: {
        configured: resolvedSmtp.configured,
        source: resolvedSmtp.source,
        host: resolvedSmtp.host,
        port: resolvedSmtp.port,
        secure: resolvedSmtp.secure,
        user: resolvedSmtp.user,
        from: resolvedSmtp.from,
        senderName: resolvedSmtp.senderName,
        contactRecipientEmail: resolvedDomains.contactRecipientEmail,
        contactFormSmtpOnly: true,
        logsSummary: emailCounts,
      },
      api: {
        officialDomain: resolvedDomains.primaryDomainUrl,
        apiBaseUrl: resolvedDomains.apiBaseUrl,
        allowedOrigins: resolvedDomains.allowedOrigins,
        hasExplicitPrimaryDomain: resolvedDomains.hasExplicitPrimaryDomain,
        hasExplicitApiBaseUrl: resolvedDomains.hasExplicitApiBaseUrl,
        vercelRuntime: process.env.VERCEL === '1',
        maintenanceMode: settings.maintenance_mode === 1,
        maintenanceMessage: settings.maintenance_message,
        rateLimitPerMinute: settings.api_rate_limit_per_minute,
        recordedErrorsCount: Number(errorCount?.cnt ?? 0),
      },
      backups: {
        recent: backups,
      },
      settings,
    });
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/settings',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    await ensureInfrastructureSettingsRow();
    const row = (await db
      .prepare(`SELECT * FROM infrastructure_settings WHERE id = 1`)
      .get()) as Record<string, unknown> | undefined;
    res.json({ settings: maskInfraSettings(row) });
  }
);

infrastructureAndFilesRouter.put(
  '/infrastructure/settings',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    await ensureInfrastructureSettingsRow();
    const prevRow = (await db
      .prepare(`SELECT * FROM infrastructure_settings WHERE id = 1`)
      .get()) as Record<string, unknown> | undefined;
    const body = req.body ?? {};

    let nextPassEncrypted = String(prevRow?.smtp_pass_encrypted || '');
    if (body.clearSmtpPassword === true) {
      nextPassEncrypted = '';
    } else if (
      typeof body.smtp_pass_override === 'string' &&
      body.smtp_pass_override.trim() !== '' &&
      body.smtp_pass_override.trim() !== '••••••••'
    ) {
      nextPassEncrypted = encryptInfraSecret(body.smtp_pass_override.trim());
    }

    let nextSupaKeyEncrypted = String(prevRow?.supabase_service_role_key_encrypted || '');
    if (body.clearSupabaseKey === true) {
      nextSupaKeyEncrypted = '';
    } else if (
      typeof body.supabase_service_role_key_override === 'string' &&
      body.supabase_service_role_key_override.trim() !== '' &&
      body.supabase_service_role_key_override.trim() !== '••••••••'
    ) {
      nextSupaKeyEncrypted = encryptInfraSecret(body.supabase_service_role_key_override.trim());
    }

    let nextCloudinarySecretEncrypted = String(prevRow?.cloudinary_api_secret_encrypted || '');
    if (body.clearCloudinarySecret === true) {
      nextCloudinarySecretEncrypted = '';
    } else if (
      typeof body.cloudinary_api_secret_override === 'string' &&
      body.cloudinary_api_secret_override.trim() !== '' &&
      body.cloudinary_api_secret_override.trim() !== '••••••••'
    ) {
      nextCloudinarySecretEncrypted = encryptInfraSecret(body.cloudinary_api_secret_override.trim());
    }

    let nextGeminiKeyEncrypted = String(prevRow?.gemini_api_key_encrypted || '');
    if (body.clearGeminiKey === true) {
      nextGeminiKeyEncrypted = '';
    } else if (
      typeof body.gemini_api_key_override === 'string' &&
      body.gemini_api_key_override.trim() !== '' &&
      body.gemini_api_key_override.trim() !== '••••••••'
    ) {
      nextGeminiKeyEncrypted = encryptInfraSecret(body.gemini_api_key_override.trim());
    }

    let nextCronSecretEncrypted = String(prevRow?.cron_secret_encrypted || '');
    if (body.clearCronSecret === true) {
      nextCronSecretEncrypted = '';
    } else if (
      typeof body.cron_secret_override === 'string' &&
      body.cron_secret_override.trim() !== '' &&
      body.cron_secret_override.trim() !== '••••••••'
    ) {
      nextCronSecretEncrypted = encryptInfraSecret(body.cron_secret_override.trim());
    }

    let nextSupabaseUrl = String(prevRow?.supabase_url_override || '');
    if (body.supabase_url_override !== undefined) {
      const rawSupaUrl = String(body.supabase_url_override || '').trim();
      if (!rawSupaUrl) {
        nextSupabaseUrl = '';
      } else {
        try {
          const parsed = new URL(rawSupaUrl);
          if (!['https:', 'http:'].includes(parsed.protocol)) {
            res.status(400).json({ error: 'Supabase URL must start with https:// or http://.' });
            return;
          }
          nextSupabaseUrl = rawSupaUrl.replace(/\/+$/, '');
        } catch {
          res.status(400).json({ error: 'Please enter a valid Supabase URL (example: https://xyz.supabase.co).' });
          return;
        }
      }
    }

    if (body.active_storage_provider === 'LOCAL_PRIVATE' && isStrictCloudStorageRequired()) {
      res.status(400).json({
        error:
          'LOCAL_PRIVATE disk storage cannot be enabled in production. Use SUPABASE or AUTO backed by live Supabase Storage and Cloudinary.',
      });
      return;
    }

    const activeStorage = ['AUTO', 'SUPABASE', 'LOCAL_PRIVATE'].includes(body.active_storage_provider)
      ? body.active_storage_provider
      : String(prevRow?.active_storage_provider || 'AUTO');

    const clampInt = (raw: unknown, fallback: number, min: number, max: number) => {
      const n = Number(raw);
      return Math.max(min, Math.min(max, Number.isFinite(n) ? Math.round(n) : fallback));
    };
    const minPwLen = clampInt(body.auth_min_password_length ?? prevRow?.auth_min_password_length, 8, 6, 64);
    const resetExpiry = clampInt(body.auth_reset_expiry_minutes ?? prevRow?.auth_reset_expiry_minutes, 60, 5, 1440);
    const sessionHours = clampInt(body.auth_session_expiry_hours ?? prevRow?.auth_session_expiry_hours, 168, 1, 720);
    const maxFailed = clampInt(body.auth_max_failed_attempts ?? prevRow?.auth_max_failed_attempts, 8, 3, 50);
    const lockoutMins = clampInt(body.auth_lockout_minutes ?? prevRow?.auth_lockout_minutes, 15, 1, 1440);
    const signedUrlExpiry = clampInt(body.signed_url_expiry_seconds ?? prevRow?.signed_url_expiry_seconds, 300, 60, 86400);
    const maxUploadMb = clampInt(body.max_upload_size_mb ?? prevRow?.max_upload_size_mb, 15, 1, 50);
    const retentionDays = clampInt(body.retention_days ?? prevRow?.retention_days, 1825, 30, 36500);
    const apiRateLimit = clampInt(
      body.api_rate_limit_per_minute ?? body.rate_limit_max_requests ?? prevRow?.rate_limit_max_requests,
      120,
      10,
      10000
    );
    const backupRetentionCount = clampInt(body.backup_retention_count ?? prevRow?.backup_retention_count, 14, 1, 365);

    let nextPrimaryDomain = String(prevRow?.primary_domain_url || '');
    if (body.primary_domain_url !== undefined) {
      const rawPrimary = String(body.primary_domain_url || '').trim();
      if (!rawPrimary) {
        nextPrimaryDomain = '';
      } else {
        const normalizedPrimary = normalizeOriginUrl(rawPrimary);
        if (!normalizedPrimary) {
          res.status(400).json({ error: 'Invalid Primary Live Domain URL. Example: https://krrglobal.online' });
          return;
        }
        nextPrimaryDomain = normalizedPrimary;
      }
    }

    let nextApiBaseUrl = String(prevRow?.api_base_url_override || '');
    if (body.api_base_url_override !== undefined) {
      const rawApiBase = String(body.api_base_url_override || '').trim();
      if (!rawApiBase) {
        nextApiBaseUrl = '';
      } else {
        const normalizedApiBase = normalizeBaseUrlWithPath(rawApiBase);
        if (!normalizedApiBase) {
          res.status(400).json({ error: 'Invalid Public API Base URL. Example: https://krrglobal.online/api' });
          return;
        }
        nextApiBaseUrl = normalizedApiBase;
      }
    }

    const nextAllowedOriginsJson =
      body.allowed_origins !== undefined
        ? JSON.stringify(parseAllowedOriginsInput(body.allowed_origins))
        : String(prevRow?.allowed_origins_json || '[]');

    let nextContactRecipient = String(prevRow?.contact_recipient_email || '');
    if (body.contact_recipient_email !== undefined) {
      const rawEmail = String(body.contact_recipient_email || '').trim().toLowerCase();
      if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        res.status(400).json({ error: 'Invalid Contact Form Recipient Email address.' });
        return;
      }
      nextContactRecipient = rawEmail;
    }

    const upd = await db
      .prepare(
        `UPDATE infrastructure_settings SET
          active_storage_provider = ?,
          cloudinary_enabled = ?,
          signed_url_expiry_seconds = ?,
          max_upload_size_mb = ?,
          allowed_mime_types_json = ?,
          allowed_extensions_json = ?,
          retention_days = ?,
          bucket_privacy_json = ?,
          auth_require_email_verification = ?,
          auth_min_password_length = ?,
          auth_reset_expiry_minutes = ?,
          auth_session_expiry_hours = ?,
          auth_max_failed_attempts = ?,
          auth_lockout_minutes = ?,
          smtp_host_override = ?,
          smtp_port_override = ?,
          smtp_secure_override = ?,
          smtp_user_override = ?,
          smtp_pass_encrypted = ?,
          smtp_from_override = ?,
          smtp_sender_name = ?,
          supabase_url_override = ?,
          supabase_service_role_key_encrypted = ?,
          cloudinary_cloud_name_override = ?,
          cloudinary_api_key_override = ?,
          cloudinary_api_secret_encrypted = ?,
          gemini_api_key_encrypted = ?,
          cron_secret_encrypted = ?,
          primary_domain_url = ?,
          allowed_origins_json = ?,
          api_base_url_override = ?,
          contact_recipient_email = ?,
          rate_limit_max_requests = ?,
          maintenance_mode = ?,
          maintenance_message = ?,
          backup_retention_count = ?,
          updated_by = ?,
          updated_at = datetime('now')
         WHERE id = 1`
      )
      .run(
        activeStorage,
        body.cloudinary_enabled !== undefined ? (body.cloudinary_enabled ? 1 : 0) : Number(prevRow?.cloudinary_enabled ?? 1),
        signedUrlExpiry,
        maxUploadMb,
        Array.isArray(body.allowed_mime_types)
          ? JSON.stringify(body.allowed_mime_types)
          : String(prevRow?.allowed_mime_types_json || '[]'),
        Array.isArray(body.allowed_extensions)
          ? JSON.stringify(body.allowed_extensions)
          : String(prevRow?.allowed_extensions_json || '[]'),
        retentionDays,
        body.bucket_privacy && typeof body.bucket_privacy === 'object'
          ? JSON.stringify(body.bucket_privacy)
          : String(prevRow?.bucket_privacy_json || '{}'),
        body.auth_require_email_verification !== undefined
          ? body.auth_require_email_verification
            ? 1
            : 0
          : Number(prevRow?.auth_require_email_verification ?? 0),
        minPwLen,
        resetExpiry,
        sessionHours,
        maxFailed,
        lockoutMins,
        body.smtp_host_override !== undefined
          ? String(body.smtp_host_override ?? '').trim()
          : String(prevRow?.smtp_host_override || ''),
        body.smtp_port_override !== undefined
          ? clampInt(body.smtp_port_override, 587, 1, 65535)
          : clampInt(prevRow?.smtp_port_override, 587, 1, 65535),
        body.smtp_secure_override !== undefined
          ? body.smtp_secure_override
            ? 1
            : 0
          : Number(prevRow?.smtp_secure_override ?? 0),
        body.smtp_user_override !== undefined
          ? String(body.smtp_user_override ?? '').trim()
          : String(prevRow?.smtp_user_override || ''),
        nextPassEncrypted,
        body.smtp_from_override !== undefined
          ? String(body.smtp_from_override ?? '').trim()
          : String(prevRow?.smtp_from_override || ''),
        body.smtp_sender_name !== undefined
          ? String(body.smtp_sender_name ?? '').trim() || 'KRR GLOBAL'
          : String(prevRow?.smtp_sender_name || 'KRR GLOBAL'),
        nextSupabaseUrl,
        nextSupaKeyEncrypted,
        body.cloudinary_cloud_name_override !== undefined
          ? String(body.cloudinary_cloud_name_override ?? '').trim()
          : String(prevRow?.cloudinary_cloud_name_override || ''),
        body.cloudinary_api_key_override !== undefined
          ? String(body.cloudinary_api_key_override ?? '').trim()
          : String(prevRow?.cloudinary_api_key_override || ''),
        nextCloudinarySecretEncrypted,
        nextGeminiKeyEncrypted,
        nextCronSecretEncrypted,
        nextPrimaryDomain,
        nextAllowedOriginsJson,
        nextApiBaseUrl,
        nextContactRecipient,
        apiRateLimit,
        body.maintenance_mode !== undefined ? (body.maintenance_mode ? 1 : 0) : Number(prevRow?.maintenance_mode ?? 0),
        body.maintenance_message !== undefined
          ? String(body.maintenance_message ?? '').trim()
          : String(prevRow?.maintenance_message || ''),
        backupRetentionCount,
        req.user!.id
      );

    if (upd.changes === 0) {
      throw new Error('Failed to persist infrastructure settings to PostgreSQL (row id=1 was not updated).');
    }

    await Promise.all([refreshDomainConfigCache(), refreshCloudCredentialsCache()]);

    const nextRow = (await db
      .prepare(`SELECT * FROM infrastructure_settings WHERE id = 1`)
      .get()) as Record<string, unknown> | undefined;

    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'INFRASTRUCTURE_SETTINGS',
      configKey: 'infrastructure_settings',
      previousValue: maskInfraSettings(prevRow),
      newValue: maskInfraSettings(nextRow),
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    res.json({ settings: maskInfraSettings(nextRow) });
  }
);

infrastructureAndFilesRouter.post(
  '/infrastructure/database/test',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const summary = getDatabaseDiagnosticsSummary();
    const conn = await testDatabaseConnection();
    res.json({ summary, connection: conn });
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/database/tables',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const tables = await getPostgreSqlTableRowCounts();
    const totalRows = tables.reduce((s, t) => s + t.count, 0);
    res.json({ tables, tableCount: tables.length, totalRows });
  }
);

infrastructureAndFilesRouter.post(
  '/infrastructure/database/migrate-sqlite',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    res.status(410).json({
      error:
        'SQLite has been completely removed from KRR GLOBAL. The platform now runs exclusively on PostgreSQL (Neon PostgreSQL in production and embedded PGlite PostgreSQL in local development/tests).',
    });
  }
);

infrastructureAndFilesRouter.post(
  '/infrastructure/storage/test',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    await refreshCloudCredentialsCache();
    const connectivity = await testCloudStorageConnectivity();
    res.json({ connectivity });
  }
);

infrastructureAndFilesRouter.post(
  '/infrastructure/storage/init-buckets',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const result = await initializeAllSupabaseBuckets();
    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'STORAGE_CONTROL',
      configKey: 'supabase_buckets',
      newValue: result,
      status: result.ok ? 'SUCCESS' : 'FAILED',
      reason: result.error,
      ipAddress: req.ip,
    });
    res.status(result.ok ? 200 : 400).json(result);
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/storage/objects',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const bucket = req.query.bucket ? String(req.query.bucket) : null;
    const provider = req.query.provider ? String(req.query.provider) : null;
    const conds = [`retention_status != 'DELETED'`];
    const params: unknown[] = [];
    if (bucket) {
      conds.push(`storage_bucket = ?`);
      params.push(bucket);
    }
    if (provider) {
      conds.push(`storage_provider = ?`);
      params.push(provider);
    }
    const objects = await db
      .prepare(
        `SELECT o.*, sc.name AS school_name
         FROM cloud_storage_objects o
         LEFT JOIN schools sc ON sc.id = o.school_id
         WHERE ${conds.join(' AND ')}
         ORDER BY o.id DESC LIMIT 200`
      )
      .all(...params);
    res.json({ objects });
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/auth/login-history',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const history = await db
      .prepare(
        `SELECT lh.*, sc.name AS school_name
         FROM user_login_history lh
         LEFT JOIN schools sc ON sc.id = lh.school_id
         ORDER BY lh.id DESC LIMIT 100`
      )
      .all();
    res.json({ history });
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/auth/users',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const where = q ? `WHERE LOWER(u.email) LIKE ? OR LOWER(u.full_name) LIKE ?` : '';
    const params = q ? [`%${q}%`, `%${q}%`] : [];
    const users = await db
      .prepare(
        `SELECT u.id, u.school_id, u.full_name, u.email, u.phone, u.role, u.language, u.is_active, u.created_at,
                sc.name AS school_name
         FROM users u
         LEFT JOIN schools sc ON sc.id = u.school_id
         ${where}
         ORDER BY u.id DESC LIMIT 200`
      )
      .all(...params);
    res.json({ users });
  }
);

infrastructureAndFilesRouter.patch(
  '/infrastructure/auth/users/:id/status',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const targetId = Number(req.params.id);
    const isActive = req.body?.isActive ? 1 : 0;

    if (targetId === req.user!.id && isActive === 0) {
      res.status(400).json({ error: 'You cannot suspend your own active Super Administrator account.' });
      return;
    }

    const target = (await db
      .prepare(`SELECT id, email, role, is_active FROM users WHERE id = ?`)
      .get(targetId)) as { id: number; email: string; role: string; is_active: number } | undefined;
    if (!target) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    if (target.role === 'platform_super_admin' && isActive === 0) {
      const cntRow = (await db
        .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'platform_super_admin' AND is_active = 1`)
        .get()) as { cnt: number };
      if (Number(cntRow?.cnt ?? 0) <= 1) {
        res.status(400).json({ error: 'Cannot suspend the last active Platform Super Administrator.' });
        return;
      }
    }

    await db.prepare(`UPDATE users SET is_active = ? WHERE id = ?`).run(isActive, targetId);
    if (isActive === 0) {
      await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
    }

    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'AUTH_SECURITY',
      configKey: `user_status:${target.email}`,
      previousValue: { is_active: target.is_active },
      newValue: { is_active: isActive },
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    res.json({ ok: true, id: targetId, isActive: isActive === 1 });
  }
);

infrastructureAndFilesRouter.post(
  '/infrastructure/email/test',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const verifyRes = await testSmtpConnection();
    const targetEmail = String(req.body?.to || '').trim();
    let sendRes: { sent: boolean; status: string; detail: string } | null = null;
    if (targetEmail && verifyRes.status === 'OPERATIONAL') {
      sendRes = await sendEmailNotification({
        schoolId: null,
        to: targetEmail,
        subject: '[KRR GLOBAL] Infrastructure SMTP Diagnostics Test',
        category: 'INFRA_SMTP_TEST',
        html: `<p>This is a verified SMTP test message dispatched from the <strong>KRR GLOBAL Infrastructure Control Centre</strong>.</p>
               <p>Timestamp: ${new Date().toISOString()}</p>`,
      });
    }
    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'EMAIL_SMTP',
      configKey: 'smtp_test',
      newValue: { verifyRes, sendRes, targetEmail },
      status: verifyRes.status === 'OPERATIONAL' ? 'SUCCESS' : 'FAILED',
      reason: verifyRes.detail,
      ipAddress: req.ip,
    });
    res.json({ verify: verifyRes, send: sendRes });
  }
);

async function probeGeminiApiKey(apiKey: string): Promise<{
  status: 'OPERATIONAL' | 'NOT_CONFIGURED' | 'INVALID' | 'FAILED';
  detail: string;
  modelCount?: number;
  latencyMs?: number;
}> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return { status: 'NOT_CONFIGURED', detail: 'No Gemini API key is saved in the database or hosting environment.' };
  }
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=20', {
      headers: { 'x-goog-api-key': cleanKey },
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
      return {
        status: 'INVALID',
        detail: `Gemini API rejected the configured key (HTTP ${resp.status}). Verify the key is active and permitted for the Generative Language API.`,
        latencyMs,
      };
    }
    if (!resp.ok) {
      return {
        status: 'FAILED',
        detail: `Gemini API returned HTTP ${resp.status}. Please retry in a moment.`,
        latencyMs,
      };
    }
    const payload = (await resp.json().catch(() => ({}))) as { models?: unknown[] };
    const modelCount = Array.isArray(payload.models) ? payload.models.length : 0;
    return {
      status: 'OPERATIONAL',
      detail: `Gemini API key validated (${modelCount} model(s) reachable).`,
      modelCount,
      latencyMs,
    };
  } catch (err) {
    return {
      status: 'FAILED',
      detail: `Unable to reach Gemini API: ${(err as Error).message}`,
      latencyMs: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function evaluatePaymentGatewaysHealth(): Promise<{
  status: 'OPERATIONAL' | 'WARNING' | 'INVALID' | 'NOT_CONFIGURED';
  detail: string;
  channels: Array<{
    key: 'MTN_MOMO' | 'ORANGE_MONEY';
    label: string;
    enabled: boolean;
    phoneConfigured: boolean;
    isPlaceholder: boolean;
    validFormat: boolean;
    accountNameConfigured: boolean;
    status: 'ACTIVE' | 'WARNING' | 'INVALID' | 'DISABLED';
    detail: string;
  }>;
}> {
  const settings = await getPlatformSettings();
  const PLACEHOLDER_NUMBERS = new Set(['237670000100', '237690000200', '237600000000']);

  const checkChannel = (
    key: 'MTN_MOMO' | 'ORANGE_MONEY',
    label: string,
    enabled: boolean,
    phoneRaw: string,
    accountNameRaw: string
  ) => {
    const digits = String(phoneRaw || '').replace(/\D/g, '');
    const phoneConfigured = digits.length > 0;
    const isPlaceholder = PLACEHOLDER_NUMBERS.has(digits);
    const validFormat = digits.length >= 9 && digits.length <= 15;
    const accountNameConfigured = Boolean(String(accountNameRaw || '').trim());

    if (!enabled) {
      return {
        key,
        label,
        enabled: false,
        phoneConfigured,
        isPlaceholder,
        validFormat,
        accountNameConfigured,
        status: 'DISABLED' as const,
        detail: `${label} is turned off in platform settings.`,
      };
    }
    if (!phoneConfigured || !validFormat) {
      return {
        key,
        label,
        enabled: true,
        phoneConfigured,
        isPlaceholder,
        validFormat,
        accountNameConfigured,
        status: 'INVALID' as const,
        detail: `${label} is enabled but does not have a valid phone number (9–15 digits).`,
      };
    }
    if (isPlaceholder) {
      return {
        key,
        label,
        enabled: true,
        phoneConfigured,
        isPlaceholder,
        validFormat,
        accountNameConfigured,
        status: 'WARNING' as const,
        detail: `${label} is still using the default placeholder number. Replace it with your live collection account.`,
      };
    }
    if (!accountNameConfigured) {
      return {
        key,
        label,
        enabled: true,
        phoneConfigured,
        isPlaceholder,
        validFormat,
        accountNameConfigured,
        status: 'WARNING' as const,
        detail: `${label} number is valid, but account holder name is blank.`,
      };
    }
    return {
      key,
      label,
      enabled: true,
      phoneConfigured,
      isPlaceholder,
      validFormat,
      accountNameConfigured,
      status: 'ACTIVE' as const,
      detail: `${label} is active and ready to receive subscription proofs.`,
    };
  };

  const mtn = checkChannel(
    'MTN_MOMO',
    'MTN Mobile Money',
    Boolean(settings.mtn_momo_enabled),
    settings.mtn_momo_number,
    settings.mtn_momo_account_name
  );
  const om = checkChannel(
    'ORANGE_MONEY',
    'Orange Money',
    Boolean(settings.orange_money_enabled),
    settings.orange_money_number,
    settings.orange_money_account_name
  );
  const channels = [mtn, om];
  const enabledChannels = channels.filter((c) => c.enabled);

  if (enabledChannels.length === 0) {
    return {
      status: 'NOT_CONFIGURED',
      detail: 'Both MTN Mobile Money and Orange Money are currently disabled.',
      channels,
    };
  }
  if (enabledChannels.some((c) => c.status === 'INVALID')) {
    return {
      status: 'INVALID',
      detail: enabledChannels.filter((c) => c.status === 'INVALID').map((c) => c.detail).join(' '),
      channels,
    };
  }
  if (enabledChannels.some((c) => c.status === 'WARNING')) {
    return {
      status: 'WARNING',
      detail: enabledChannels.filter((c) => c.status === 'WARNING').map((c) => c.detail).join(' '),
      channels,
    };
  }
  return {
    status: 'OPERATIONAL',
    detail: `${enabledChannels.length} Mobile Money collection channel(s) active and valid.`,
    channels,
  };
}

infrastructureAndFilesRouter.post(
  '/infrastructure/whatsapp/test',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const cfg = await getResolvedWhatsappConfig();
    const result = await testWhatsAppConnection();
    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'WHATSAPP_CLOUD',
      configKey: 'whatsapp_test',
      newValue: { status: result.status, source: cfg.source, enabled: cfg.enabled },
      status: result.status === 'OPERATIONAL' ? 'SUCCESS' : 'FAILED',
      reason: result.detail,
      ipAddress: req.ip,
    });
    res.json({
      source: cfg.source,
      enabled: cfg.enabled,
      configured: cfg.configured,
      ...result,
    });
  }
);

infrastructureAndFilesRouter.post(
  '/infrastructure/payment-gateway/test',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const result = await evaluatePaymentGatewaysHealth();
    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'PAYMENT_GATEWAY',
      configKey: 'momo_channels_test',
      newValue: {
        status: result.status,
        channels: result.channels.map((c) => ({ key: c.key, status: c.status, enabled: c.enabled })),
      },
      status: result.status === 'OPERATIONAL' ? 'SUCCESS' : 'FAILED',
      reason: result.detail,
      ipAddress: req.ip,
    });
    res.json(result);
  }
);

infrastructureAndFilesRouter.post(
  '/infrastructure/gemini/test',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    await refreshCloudCredentialsCache();
    const cfg = getResolvedGeminiConfig();
    const result = await probeGeminiApiKey(cfg.apiKey);
    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'AI_INTEGRATION',
      configKey: 'gemini_api_key_test',
      newValue: { status: result.status, source: cfg.source, modelCount: result.modelCount ?? null },
      status: result.status === 'OPERATIONAL' ? 'SUCCESS' : 'FAILED',
      reason: result.detail,
      ipAddress: req.ip,
    });
    res.json({ source: cfg.source, configured: cfg.configured, ...result });
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/errors',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const errors = await db
      .prepare(`SELECT * FROM system_error_logs ORDER BY id DESC LIMIT 100`)
      .all();
    res.json({ errors });
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/audit-logs',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const logs = await db
      .prepare(`SELECT * FROM infrastructure_audit_logs ORDER BY id DESC LIMIT 100`)
      .all();
    res.json({ logs });
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/backups',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const backups = await listCloudBackups(30);
    res.json({ backups });
  }
);

infrastructureAndFilesRouter.post(
  '/infrastructure/backups/trigger',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const notes = String(req.body?.notes || 'Manual Platform Super Admin snapshot').trim();
    const record = await createVerifiedSnapshotBackup({
      triggeredByUserId: req.user!.id,
      notes,
      backupType: 'FULL_SNAPSHOT',
    });

    await logInfrastructureAudit({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      category: 'BACKUP_RECOVERY',
      configKey: record.backup_id,
      newValue: {
        storage_provider: record.storage_provider,
        tables_count: record.tables_count,
        total_rows: record.total_rows,
        checksum_sha256: record.checksum_sha256,
      },
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    res.status(201).json({ backup: record });
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/backups/:backupId/download',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    try {
      const { record, buffer } = await readBackupSnapshotBuffer(String(req.params.backupId));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${record.backup_id}.json"`);
      res.send(buffer);
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  }
);

infrastructureAndFilesRouter.get(
  '/infrastructure/secrets-status',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const runProbe = String(req.query.probe || '') === '1';
    const checkedAt = new Date().toISOString();

    await refreshCloudCredentialsCache();
    const dbSummary = getDatabaseDiagnosticsSummary();
    const dbConn = await testDatabaseConnection();
    const smtpCfg = await getResolvedSmtpConfig();
    const supaCfg = getResolvedSupabaseConfig();
    const cloudCfg = getResolvedCloudinaryConfig();
    const geminiCfg = getResolvedGeminiConfig();
    const cronCfg = getResolvedCronConfig();

    const storageProbe = runProbe ? await testCloudStorageConnectivity() : null;
    const smtpProbe = runProbe ? await testSmtpConnection() : null;
    const waCfg = await getResolvedWhatsappConfig();
    const whatsappProbe = runProbe ? await testWhatsAppConnection() : null;
    const geminiProbe = runProbe && geminiCfg.configured ? await probeGeminiApiKey(geminiCfg.apiKey) : null;
    const paymentHealth = await evaluatePaymentGatewaysHealth();
    const waSourceLabel =
      waCfg.source === 'DB'
        ? 'INFRA_SETTINGS'
        : waCfg.source === 'MIXED'
          ? 'INFRA_SETTINGS + ENV'
          : waCfg.source;

    const secrets = [
      {
        key: 'DATABASE_URL',
        label: 'Neon PostgreSQL Database Connection',
        category: 'DATABASE',
        configured: Boolean(process.env.DATABASE_URL?.trim()) || dbSummary.isPostgres,
        source: process.env.DATABASE_URL?.trim() ? 'ENV' : dbSummary.driver,
        probeStatus: dbConn.ok ? 'OPERATIONAL' : 'FAILED',
        probeLatencyMs: dbConn.latencyMs ?? null,
        detail: dbConn.ok ? `${dbSummary.driver} connected` : dbConn.error || 'Connection probe failed',
        lastCheckedAt: checkedAt,
      },
      {
        key: 'SUPABASE_STORAGE',
        label: 'Supabase Storage (URL & Service Role Key)',
        category: 'STORAGE',
        configured: supaCfg.configured,
        source: supaCfg.source,
        probeStatus: storageProbe
          ? !storageProbe.supabase.configured
            ? 'NOT_CONFIGURED'
            : storageProbe.supabase.connected
              ? 'OPERATIONAL'
              : 'FAILED'
          : supaCfg.configured
            ? 'CONFIGURED'
            : 'NOT_CONFIGURED',
        probeLatencyMs: null,
        detail: storageProbe
          ? storageProbe.supabase.connected
            ? `Connected (${storageProbe.supabase.bucketCount} bucket(s) accessible).`
            : storageProbe.supabase.error || 'Supabase credentials not configured.'
          : supaCfg.configured
            ? `Supabase credentials active (${supaCfg.source === 'INFRA_SETTINGS' ? 'Saved in Database' : 'Hosting Environment'}). Click Run Live Probes to verify bucket API.`
            : 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured.',
        lastCheckedAt: checkedAt,
      },
      {
        key: 'CLOUDINARY',
        label: 'Cloudinary Media Optimization',
        category: 'STORAGE',
        configured: cloudCfg.configured,
        source: cloudCfg.source,
        probeStatus: storageProbe
          ? !storageProbe.cloudinary.configured
            ? 'NOT_CONFIGURED'
            : storageProbe.cloudinary.connected
              ? 'OPERATIONAL'
              : 'FAILED'
          : cloudCfg.configured
            ? 'CONFIGURED'
            : 'NOT_CONFIGURED',
        probeLatencyMs: null,
        detail: storageProbe
          ? storageProbe.cloudinary.connected
            ? `Connected (cloud: ${storageProbe.cloudinary.cloudName}).`
            : storageProbe.cloudinary.error || 'Cloudinary credentials not configured.'
          : cloudCfg.configured
            ? `Cloudinary active (${cloudCfg.source === 'INFRA_SETTINGS' ? 'Saved in Database' : 'Hosting Environment'}).`
            : 'CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET not configured.',
        lastCheckedAt: checkedAt,
      },
      {
        key: 'SMTP_MAILER',
        label: 'SMTP Transactional Email Service',
        category: 'MESSAGING',
        configured: smtpCfg.configured,
        source: smtpCfg.source,
        probeStatus: smtpProbe
          ? smtpProbe.status
          : smtpCfg.configured
            ? 'CONFIGURED'
            : 'NOT_CONFIGURED',
        probeLatencyMs: null,
        detail: smtpProbe
          ? smtpProbe.detail
          : smtpCfg.configured
            ? `${smtpCfg.host}:${smtpCfg.port} (${smtpCfg.source})`
            : 'SMTP_HOST, SMTP_USER, or SMTP_PASS missing.',
        lastCheckedAt: checkedAt,
      },
      {
        key: 'WHATSAPP_CLOUD',
        label: 'WhatsApp Business Cloud API',
        category: 'MESSAGING',
        configured: waCfg.configured,
        source: waSourceLabel,
        probeStatus: whatsappProbe
          ? whatsappProbe.status
          : waCfg.configured
            ? waCfg.enabled
              ? 'CONFIGURED'
              : 'WARNING'
            : 'AWAITING_CREDENTIALS',
        probeLatencyMs: null,
        detail: whatsappProbe
          ? whatsappProbe.detail
          : waCfg.configured
            ? waCfg.enabled
              ? `WhatsApp credentials active (${waCfg.source === 'DB' ? 'Saved in Database' : waCfg.source === 'MIXED' ? 'Database + Environment' : 'Hosting Environment'}).`
              : 'Credentials are saved, but WhatsApp sending is currently turned off in WhatsApp settings.'
            : 'WhatsApp Phone Number ID or Access Token missing.',
        lastCheckedAt: checkedAt,
      },
      {
        key: 'PAYMENT_GATEWAYS',
        label: 'Payment Gateways (MTN MoMo & Orange Money)',
        category: 'PAYMENTS',
        configured: paymentHealth.channels.some((c) => c.enabled && c.validFormat),
        source: 'INFRA_SETTINGS',
        probeStatus: paymentHealth.status,
        probeLatencyMs: null,
        detail: paymentHealth.detail,
        lastCheckedAt: checkedAt,
      },
      {
        key: 'INFRA_SECRET_KEY',
        label: 'Infrastructure AES-256-GCM Master Key',
        category: 'SECURITY',
        configured: Boolean(process.env.INFRA_SECRET_KEY?.trim() || process.env.SESSION_SECRET?.trim()),
        source: process.env.INFRA_SECRET_KEY?.trim()
          ? 'ENV (INFRA_SECRET_KEY)'
          : process.env.SESSION_SECRET?.trim()
            ? 'ENV (SESSION_SECRET fallback)'
            : 'FALLBACK',
        probeStatus: process.env.INFRA_SECRET_KEY?.trim() ? 'OPERATIONAL' : 'WARNING',
        probeLatencyMs: null,
        detail: process.env.INFRA_SECRET_KEY?.trim()
          ? 'Dedicated encryption key active for SMTP passwords and webhook secrets.'
          : 'Dedicated INFRA_SECRET_KEY env var not set; using fallback key chain.',
        lastCheckedAt: checkedAt,
      },
      {
        key: 'CRON_SECRET',
        label: 'Scheduled Reminders Cron Bearer Secret',
        category: 'SECURITY',
        configured: cronCfg.configured,
        source: cronCfg.source,
        probeStatus: cronCfg.configured ? 'OPERATIONAL' : 'NOT_CONFIGURED',
        probeLatencyMs: null,
        detail: cronCfg.configured
          ? `Bearer token protecting /api/cron/reminders is configured (${cronCfg.source === 'INFRA_SETTINGS' ? 'Saved in Database' : 'Hosting Environment'}).`
          : 'CRON_SECRET missing; /api/cron/reminders rejects unauthenticated runs.',
        lastCheckedAt: checkedAt,
      },
      {
        key: 'GEMINI_API_KEY',
        label: 'Gemini Document Vision / Scanner Key',
        category: 'AI',
        configured: geminiCfg.configured,
        source: geminiCfg.source,
        probeStatus: geminiProbe
          ? geminiProbe.status
          : geminiCfg.configured
            ? 'CONFIGURED'
            : 'NOT_CONFIGURED',
        probeLatencyMs: geminiProbe?.latencyMs ?? null,
        detail: geminiProbe
          ? geminiProbe.detail
          : geminiCfg.configured
            ? `Gemini API key configured (${geminiCfg.source === 'INFRA_SETTINGS' ? 'Saved in Database' : 'Hosting Environment'}). Click Test All Connections to validate.`
            : 'Optional GEMINI_API_KEY not configured.',
        lastCheckedAt: checkedAt,
      },
    ];

    res.json({
      checkedAt,
      probedLive: runProbe,
      secrets,
    });
  }
);
