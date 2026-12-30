import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { v2 as cloudinary } from 'cloudinary';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db, STORAGE_BASE_DIR } from '../db.ts';
import { isProductionDatabaseRequired } from '../db/adapter.ts';
import { decryptInfraSecret, resolveSafePrivatePath } from '../security.ts';

export function isStrictCloudStorageRequired(): boolean {
  if (process.env.FORCE_STRICT_CLOUD_STORAGE === '1') return true;
  if (process.env.FORCE_STRICT_CLOUD_STORAGE === '0') return false;
  return isProductionDatabaseRequired();
}

export const CLOUD_STORAGE_BUCKETS = [
  'student-documents',
  'teacher-documents',
  'parent-documents',
  'school-documents',
  'certificates',
  'examination-documents',
  'financial-documents',
  'reports',
  'generated-pdfs',
  'profile-images',
  'school-media',
  'general-attachments',
  'system-backups',
] as const;

export type CloudStorageBucket = (typeof CLOUD_STORAGE_BUCKETS)[number];

export interface InfrastructureStorageConfig {
  active_storage_provider: 'AUTO' | 'SUPABASE' | 'LOCAL_PRIVATE';
  cloudinary_enabled: number;
  signed_url_expiry_seconds: number;
  max_upload_size_mb: number;
  allowed_mime_types: string[];
  allowed_extensions: string[];
  retention_days: number;
  bucket_privacy: Record<string, 'PRIVATE' | 'PUBLIC'>;
}

export interface StoredCloudObject {
  id: number;
  file_uuid: string;
  school_id: number | null;
  owner_user_id: number | null;
  entity_type: string;
  entity_id: string;
  original_filename: string;
  storage_provider: 'SUPABASE' | 'CLOUDINARY' | 'LOCAL_PRIVATE';
  storage_bucket: string;
  object_key: string;
  cloudinary_public_id: string;
  cloudinary_url: string;
  mime_type: string;
  file_ext: string;
  size_bytes: number;
  sha256: string;
  access_level: 'PRIVATE' | 'PUBLIC';
  verification_status: string;
  retention_status: string;
  created_at: string;
}

const DEFAULT_BUCKET_PRIVACY: Record<CloudStorageBucket, 'PRIVATE' | 'PUBLIC'> = {
  'student-documents': 'PRIVATE',
  'teacher-documents': 'PRIVATE',
  'parent-documents': 'PRIVATE',
  'school-documents': 'PRIVATE',
  certificates: 'PRIVATE',
  'examination-documents': 'PRIVATE',
  'financial-documents': 'PRIVATE',
  reports: 'PRIVATE',
  'generated-pdfs': 'PRIVATE',
  'profile-images': 'PRIVATE',
  'school-media': 'PUBLIC',
  'general-attachments': 'PRIVATE',
  'system-backups': 'PRIVATE',
};

let cachedSupabase: { url: string; key: string; client: SupabaseClient } | null = null;
const verifiedBuckets = new Set<string>();

interface CloudOverridesCache {
  supabaseUrl: string;
  supabaseServiceKey: string;
  cloudinaryCloudName: string;
  cloudinaryApiKey: string;
  cloudinaryApiSecret: string;
  geminiApiKey: string;
  cronSecret: string;
}

let cloudOverridesCache: CloudOverridesCache = {
  supabaseUrl: '',
  supabaseServiceKey: '',
  cloudinaryCloudName: '',
  cloudinaryApiKey: '',
  cloudinaryApiSecret: '',
  geminiApiKey: '',
  cronSecret: '',
};

export async function refreshCloudCredentialsCache(): Promise<CloudOverridesCache> {
  try {
    const row = (await db
      .prepare(
        `SELECT supabase_url_override, supabase_service_role_key_encrypted,
                cloudinary_cloud_name_override, cloudinary_api_key_override,
                cloudinary_api_secret_encrypted, gemini_api_key_encrypted,
                cron_secret_encrypted
         FROM infrastructure_settings WHERE id = 1`
      )
      .get()) as Record<string, unknown> | undefined;

    cloudOverridesCache = {
      supabaseUrl: String(row?.supabase_url_override || '').trim(),
      supabaseServiceKey: row?.supabase_service_role_key_encrypted
        ? decryptInfraSecret(String(row.supabase_service_role_key_encrypted))
        : '',
      cloudinaryCloudName: String(row?.cloudinary_cloud_name_override || '').trim(),
      cloudinaryApiKey: String(row?.cloudinary_api_key_override || '').trim(),
      cloudinaryApiSecret: row?.cloudinary_api_secret_encrypted
        ? decryptInfraSecret(String(row.cloudinary_api_secret_encrypted))
        : '',
      geminiApiKey: row?.gemini_api_key_encrypted
        ? decryptInfraSecret(String(row.gemini_api_key_encrypted))
        : '',
      cronSecret: row?.cron_secret_encrypted
        ? decryptInfraSecret(String(row.cron_secret_encrypted))
        : '',
    };
    cachedSupabase = null;
    verifiedBuckets.clear();
  } catch {
    // Keep existing cache/env fallback if table not yet ready
  }
  return cloudOverridesCache;
}

export type CredentialSource = 'INFRA_SETTINGS' | 'ENV' | 'UNCONFIGURED';

export function getResolvedSupabaseConfig(): {
  configured: boolean;
  url: string;
  key: string;
  source: CredentialSource;
} {
  const dbUrl = cloudOverridesCache.supabaseUrl;
  const dbKey = cloudOverridesCache.supabaseServiceKey;
  const envUrl = process.env.SUPABASE_URL?.trim() || '';
  const envKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  const url = dbUrl || envUrl;
  const key = dbKey || envKey;
  const configured = Boolean(url && key);
  const source: CredentialSource = !configured
    ? 'UNCONFIGURED'
    : dbUrl || dbKey
      ? 'INFRA_SETTINGS'
      : 'ENV';
  return { configured, url, key, source };
}

export function getResolvedCloudinaryConfig(): {
  configured: boolean;
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  source: CredentialSource;
} {
  const dbCloud = cloudOverridesCache.cloudinaryCloudName;
  const dbKey = cloudOverridesCache.cloudinaryApiKey;
  const dbSecret = cloudOverridesCache.cloudinaryApiSecret;
  const envCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim() || '';
  const envKey = process.env.CLOUDINARY_API_KEY?.trim() || '';
  const envSecret = process.env.CLOUDINARY_API_SECRET?.trim() || '';
  const cloudName = dbCloud || envCloud;
  const apiKey = dbKey || envKey;
  const apiSecret = dbSecret || envSecret;
  const configured = Boolean(cloudName && apiKey && apiSecret);
  const source: CredentialSource = !configured
    ? 'UNCONFIGURED'
    : dbCloud || dbKey || dbSecret
      ? 'INFRA_SETTINGS'
      : 'ENV';
  return { configured, cloudName, apiKey, apiSecret, source };
}

export function getResolvedGeminiConfig(): { configured: boolean; apiKey: string; source: CredentialSource } {
  const dbKey = cloudOverridesCache.geminiApiKey;
  const envKey = process.env.GEMINI_API_KEY?.trim() || '';
  const apiKey = dbKey || envKey;
  return {
    configured: Boolean(apiKey),
    apiKey,
    source: !apiKey ? 'UNCONFIGURED' : dbKey ? 'INFRA_SETTINGS' : 'ENV',
  };
}

export function getResolvedCronConfig(): { configured: boolean; secret: string; source: CredentialSource } {
  const dbSecret = cloudOverridesCache.cronSecret;
  const envSecret = process.env.CRON_SECRET?.trim() || '';
  const secret = dbSecret || envSecret;
  return {
    configured: Boolean(secret),
    secret,
    source: !secret ? 'UNCONFIGURED' : dbSecret ? 'INFRA_SETTINGS' : 'ENV',
  };
}

export function isSupabaseConfigured(): boolean {
  return getResolvedSupabaseConfig().configured;
}

export function isCloudinaryConfigured(): boolean {
  return getResolvedCloudinaryConfig().configured;
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const cfg = getResolvedSupabaseConfig();
  if (!cfg.configured) return null;
  if (!cachedSupabase || cachedSupabase.url !== cfg.url || cachedSupabase.key !== cfg.key) {
    cachedSupabase = {
      url: cfg.url,
      key: cfg.key,
      client: createClient(cfg.url, cfg.key, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
    };
  }
  return cachedSupabase.client;
}

function configureCloudinary(): boolean {
  const cfg = getResolvedCloudinaryConfig();
  if (!cfg.configured) return false;
  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true,
  });
  return true;
}

export async function getStorageConfig(): Promise<InfrastructureStorageConfig> {
  const row = await db
    .prepare(
      `SELECT active_storage_provider, cloudinary_enabled, signed_url_expiry_seconds,
              max_upload_size_mb, allowed_mime_types_json, allowed_extensions_json,
              retention_days, bucket_privacy_json
       FROM infrastructure_settings WHERE id = 1`
    )
    .get<{
      active_storage_provider: string;
      cloudinary_enabled: number;
      signed_url_expiry_seconds: number;
      max_upload_size_mb: number;
      allowed_mime_types_json: string;
      allowed_extensions_json: string;
      retention_days: number;
      bucket_privacy_json: string;
    }>();

  const parseArray = (raw: string | undefined, fallback: string[]) => {
    try {
      const parsed = JSON.parse(raw || '[]');
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : fallback;
    } catch {
      return fallback;
    }
  };

  let bucketPrivacy: Record<string, 'PRIVATE' | 'PUBLIC'> = { ...DEFAULT_BUCKET_PRIVACY };
  if (row?.bucket_privacy_json) {
    try {
      bucketPrivacy = { ...bucketPrivacy, ...JSON.parse(row.bucket_privacy_json) };
    } catch {
      // keep defaults
    }
  }

  return {
    active_storage_provider:
      (row?.active_storage_provider as 'AUTO' | 'SUPABASE' | 'LOCAL_PRIVATE') || 'AUTO',
    cloudinary_enabled: row?.cloudinary_enabled ?? 1,
    signed_url_expiry_seconds: Math.max(60, Math.min(86400, Number(row?.signed_url_expiry_seconds ?? 300))),
    max_upload_size_mb: Math.max(1, Math.min(50, Number(row?.max_upload_size_mb ?? 15))),
    allowed_mime_types: parseArray(row?.allowed_mime_types_json, [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'text/plain',
      'application/rtf',
      'application/zip',
    ]),
    allowed_extensions: parseArray(row?.allowed_extensions_json, [
      '.pdf',
      '.jpg',
      '.jpeg',
      '.png',
      '.webp',
      '.doc',
      '.docx',
      '.xls',
      '.xlsx',
      '.csv',
      '.ppt',
      '.pptx',
      '.txt',
      '.rtf',
      '.zip',
    ]),
    retention_days: Number(row?.retention_days ?? 1825),
    bucket_privacy: bucketPrivacy,
  };
}

export async function ensureSupabaseBucket(
  client: SupabaseClient,
  bucket: string,
  isPublic = false
): Promise<void> {
  if (verifiedBuckets.has(`${bucket}:${isPublic ? 'pub' : 'priv'}`)) return;
  const { data: existing, error: listErr } = await client.storage.listBuckets();
  if (listErr) {
    throw new Error(`Supabase listBuckets failed: ${listErr.message}`);
  }
  const found = (existing || []).find((b) => b.name === bucket);
  if (!found) {
    const { error: createErr } = await client.storage.createBucket(bucket, {
      public: isPublic,
      fileSizeLimit: 25 * 1024 * 1024,
    });
    if (createErr && !/already exists/i.test(createErr.message)) {
      throw new Error(`Supabase createBucket(${bucket}) failed: ${createErr.message}`);
    }
  }
  verifiedBuckets.add(`${bucket}:${isPublic ? 'pub' : 'priv'}`);
}

function getLocalBucketDir(bucket: string): string {
  const safeBucket = bucket.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dir = path.join(STORAGE_BASE_DIR, 'buckets', safeBucket);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function sanitizeKeySegment(seg: string): string {
  return seg.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '_');
}

export async function uploadCloudObject(params: {
  schoolId: number | null;
  ownerUserId: number | null;
  bucket: CloudStorageBucket;
  entityType: string;
  entityId?: string | number;
  originalFilename: string;
  buffer: Buffer;
  mimeType: string;
  ext: string;
  isImageMedia?: boolean;
  accessLevel?: 'PRIVATE' | 'PUBLIC';
  legacyMirrorDir?: string;
  legacyStoredFilename?: string;
  customObjectKey?: string;
}): Promise<StoredCloudObject> {
  const cfg = await getStorageConfig();
  if (params.schoolId && params.bucket !== 'system-backups') {
    const subRow = (await db
      .prepare(
        `SELECT ss.storage_limit_mb, p.storage_limit_mb AS plan_storage_mb
         FROM school_subscriptions ss
         LEFT JOIN saas_subscription_plans p ON p.id = ss.plan_id
         WHERE ss.school_id = ?
         ORDER BY ss.id DESC LIMIT 1`
      )
      .get(params.schoolId)) as { storage_limit_mb?: number; plan_storage_mb?: number } | undefined;
    const limitMb = Math.max(1, Number(subRow?.storage_limit_mb || subRow?.plan_storage_mb || 0));
    if (subRow && limitMb > 0) {
      const usedRow = (await db
        .prepare(
          `SELECT COALESCE(SUM(size_bytes), 0) AS total_bytes
           FROM cloud_storage_objects
           WHERE school_id = ? AND storage_bucket <> 'system-backups'`
        )
        .get(params.schoolId)) as { total_bytes?: number } | undefined;
      const usedBytes = Number(usedRow?.total_bytes ?? 0);
      if (usedBytes + params.buffer.length > limitMb * 1024 * 1024) {
        const err = new Error(
          `School storage limit exceeded (${(usedBytes / (1024 * 1024)).toFixed(1)} MB used of ${limitMb} MB allowed on your active subscription plan). Upgrade your plan to upload more files.`
        ) as Error & { status?: number; code?: string };
        err.status = 402;
        err.code = 'STORAGE_QUOTA_EXCEEDED';
        throw err;
      }
    }
  }
  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const fileUuid = crypto.randomUUID();
  const safeExt = params.ext.startsWith('.') ? params.ext.toLowerCase() : `.${params.ext.toLowerCase()}`;
  const accessLevel =
    params.accessLevel ||
    (cfg.bucket_privacy[params.bucket] === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE');

  const schoolSegment = params.schoolId ? `school_${params.schoolId}` : 'platform';
  const safeFilename = params.legacyStoredFilename
    ? path.basename(params.legacyStoredFilename)
    : `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`;
  const objectKey = params.customObjectKey
    ? params.customObjectKey
    : `${schoolSegment}/${sanitizeKeySegment(params.entityType)}/${sanitizeKeySegment(safeFilename)}`;

  let storageProvider: 'SUPABASE' | 'CLOUDINARY' | 'LOCAL_PRIVATE' = 'LOCAL_PRIVATE';
  let cloudinaryPublicId = '';
  let cloudinaryUrl = '';

  const strictCloud = isStrictCloudStorageRequired();
  if (strictCloud && cfg.active_storage_provider === 'LOCAL_PRIVATE') {
    throw new Error(
      'LOCAL_PRIVATE disk storage is disabled in production. Switch Active Storage Provider to SUPABASE or AUTO and ensure Supabase Storage / Cloudinary environment variables are configured.'
    );
  }

  const isRasterImage = ['.jpg', '.jpeg', '.png', '.webp'].includes(safeExt);
  const canUseCloudinary =
    Boolean(params.isImageMedia) &&
    isRasterImage &&
    cfg.cloudinary_enabled === 1 &&
    isCloudinaryConfigured() &&
    cfg.active_storage_provider !== 'LOCAL_PRIVATE';

  if (canUseCloudinary && configureCloudinary()) {
    const folder = `krr_global/${params.bucket}/${schoolSegment}`;
    const dataUri = `data:${params.mimeType};base64,${params.buffer.toString('base64')}`;
    const uploaded = await cloudinary.uploader.upload(dataUri, {
      folder,
      public_id: path.parse(safeFilename).name,
      resource_type: 'image',
      type: accessLevel === 'PUBLIC' ? 'upload' : 'authenticated',
      overwrite: true,
    });
    storageProvider = 'CLOUDINARY';
    cloudinaryPublicId = uploaded.public_id;
    cloudinaryUrl = uploaded.secure_url || '';
  } else {
    const supabase =
      cfg.active_storage_provider === 'LOCAL_PRIVATE' ? null : getSupabaseAdminClient();
    if (supabase) {
      await ensureSupabaseBucket(supabase, params.bucket, accessLevel === 'PUBLIC');
      const { error: uploadErr } = await supabase.storage
        .from(params.bucket)
        .upload(objectKey, params.buffer, {
          contentType: params.mimeType,
          upsert: true,
        });
      if (uploadErr) {
        throw new Error(`Supabase upload failed (${params.bucket}/${objectKey}): ${uploadErr.message}`);
      }
      storageProvider = 'SUPABASE';
    } else if (cfg.active_storage_provider === 'SUPABASE' || strictCloud) {
      const missing: string[] = [];
      if (!isSupabaseConfigured()) missing.push('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
      if (Boolean(params.isImageMedia) && isRasterImage && !isCloudinaryConfigured()) {
        missing.push('CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET');
      }
      throw new Error(
        `Live cloud storage upload required in production — refusing ephemeral local disk fallback. Missing configuration: ${
          missing.length > 0 ? missing.join(' and ') : 'Supabase Storage credentials'
        }.`
      );
    } else {
      // Local private fallback (only permitted in non-production preview/test environments)
      const localBucketDir = getLocalBucketDir(params.bucket);
      const localTarget = path.resolve(localBucketDir, objectKey.replace(/\//g, '__'));
      if (!localTarget.startsWith(localBucketDir + path.sep)) {
        throw new Error('Blocked unsafe local storage object path.');
      }
      fs.writeFileSync(localTarget, params.buffer);
      storageProvider = 'LOCAL_PRIVATE';
    }
  }

  // Optional legacy directory mirror only outside strict cloud production mode
  if (!strictCloud && params.legacyMirrorDir && params.legacyStoredFilename) {
    try {
      const legacyPath = resolveSafePrivatePath(params.legacyMirrorDir, params.legacyStoredFilename);
      fs.writeFileSync(legacyPath, params.buffer);
    } catch {
      // ignore if read-only in serverless when cloud storage already succeeded
    }
  }

  const insertRes = await db
    .prepare(
      `INSERT INTO cloud_storage_objects (
        file_uuid, school_id, owner_user_id, entity_type, entity_id,
        original_filename, storage_provider, storage_bucket, object_key,
        cloudinary_public_id, cloudinary_url, mime_type, file_ext,
        size_bytes, sha256, access_level, verification_status, retention_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', 'ACTIVE')`
    )
    .run(
      fileUuid,
      params.schoolId,
      params.ownerUserId,
      params.entityType,
      String(params.entityId ?? ''),
      params.originalFilename.slice(0, 240),
      storageProvider,
      params.bucket,
      objectKey,
      cloudinaryPublicId,
      cloudinaryUrl,
      params.mimeType,
      safeExt,
      params.buffer.length,
      sha256,
      accessLevel
    );

  const saved = await db
    .prepare(`SELECT * FROM cloud_storage_objects WHERE id = ?`)
    .get<StoredCloudObject>(insertRes.lastInsertRowid);

  if (!saved) {
    throw new Error('Failed to persist cloud storage object metadata.');
  }
  return saved;
}

export async function getCloudObjectByUuid(fileUuid: string): Promise<StoredCloudObject | undefined> {
  return db
    .prepare(`SELECT * FROM cloud_storage_objects WHERE file_uuid = ? AND retention_status != 'DELETED'`)
    .get<StoredCloudObject>(fileUuid);
}

export async function findCloudObjectByObjectKeyOrFilename(
  keyOrFilename: string,
  schoolId?: number | null
): Promise<StoredCloudObject | undefined> {
  const base = path.basename(keyOrFilename);
  if (schoolId) {
    const scoped = await db
      .prepare(
        `SELECT * FROM cloud_storage_objects
         WHERE (object_key = ? OR object_key LIKE ?) AND school_id = ? AND retention_status != 'DELETED'
         ORDER BY id DESC LIMIT 1`
      )
      .get<StoredCloudObject>(keyOrFilename, `%/${base}`, schoolId);
    if (scoped) return scoped;
  }
  return db
    .prepare(
      `SELECT * FROM cloud_storage_objects
       WHERE (object_key = ? OR object_key LIKE ?) AND retention_status != 'DELETED'
       ORDER BY id DESC LIMIT 1`
    )
    .get<StoredCloudObject>(keyOrFilename, `%/${base}`);
}

export async function readCloudObjectBuffer(obj: StoredCloudObject, legacyFallbackPath?: string): Promise<Buffer> {
  if (obj.storage_provider === 'SUPABASE') {
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new Error('Supabase credentials missing to download stored object.');
    }
    const { data, error } = await supabase.storage
      .from(obj.storage_bucket)
      .download(obj.object_key);
    if (error || !data) {
      throw new Error(`Supabase download failed: ${error?.message || 'empty payload'}`);
    }
    const arr = await data.arrayBuffer();
    return Buffer.from(arr);
  }

  if (obj.storage_provider === 'CLOUDINARY') {
    let downloadUrl = obj.cloudinary_url;
    if (obj.access_level === 'PRIVATE' && configureCloudinary() && obj.cloudinary_public_id) {
      downloadUrl = cloudinary.url(obj.cloudinary_public_id, {
        secure: true,
        type: 'authenticated',
        sign_url: true,
      });
    }
    const resp = await fetch(downloadUrl);
    if (!resp.ok) {
      throw new Error(`Cloudinary download failed with status ${resp.status}`);
    }
    return Buffer.from(await resp.arrayBuffer());
  }

  // LOCAL_PRIVATE
  const localBucketDir = getLocalBucketDir(obj.storage_bucket);
  const localPath = path.resolve(localBucketDir, obj.object_key.replace(/\//g, '__'));
  if (localPath.startsWith(localBucketDir + path.sep) && fs.existsSync(localPath)) {
    return fs.readFileSync(localPath);
  }
  if (legacyFallbackPath && fs.existsSync(legacyFallbackPath)) {
    return fs.readFileSync(legacyFallbackPath);
  }
  throw new Error('Stored file payload could not be located on disk or cloud storage.');
}

export async function readLegacyOrCloudBuffer(params: {
  storedFilename: string;
  schoolId?: number | null;
  legacyDir: string;
}): Promise<{ buffer: Buffer; mimeType?: string; originalFilename?: string }> {
  const cloudObj = await findCloudObjectByObjectKeyOrFilename(params.storedFilename, params.schoolId);
  const legacyPath = resolveSafePrivatePath(params.legacyDir, params.storedFilename);

  if (cloudObj) {
    try {
      const buffer = await readCloudObjectBuffer(cloudObj, legacyPath);
      return {
        buffer,
        mimeType: cloudObj.mime_type,
        originalFilename: cloudObj.original_filename,
      };
    } catch (err) {
      if (
        !isStrictCloudStorageRequired() &&
        cloudObj.storage_provider === 'LOCAL_PRIVATE' &&
        fs.existsSync(legacyPath)
      ) {
        return { buffer: fs.readFileSync(legacyPath), mimeType: cloudObj.mime_type, originalFilename: cloudObj.original_filename };
      }
      throw err;
    }
  }

  if (fs.existsSync(legacyPath)) {
    return { buffer: fs.readFileSync(legacyPath) };
  }

  throw new Error('Requested file does not exist.');
}

export async function createSignedDownloadUrl(
  obj: StoredCloudObject,
  expiresInSeconds?: number
): Promise<{
  provider: string;
  signedUrl: string;
  expiresInSeconds: number;
  isInternalProxy: boolean;
}> {
  const cfg = await getStorageConfig();
  const ttl = Math.max(30, Math.min(86400, expiresInSeconds || cfg.signed_url_expiry_seconds));

  if (obj.storage_provider === 'SUPABASE') {
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      throw new Error('Supabase client is not configured.');
    }
    const { data, error } = await supabase.storage
      .from(obj.storage_bucket)
      .createSignedUrl(obj.object_key, ttl);
    if (error || !data?.signedUrl) {
      throw new Error(`Failed to sign Supabase URL: ${error?.message || 'unknown error'}`);
    }
    return {
      provider: 'SUPABASE',
      signedUrl: data.signedUrl,
      expiresInSeconds: ttl,
      isInternalProxy: false,
    };
  }

  if (obj.storage_provider === 'CLOUDINARY' && configureCloudinary()) {
    const url = cloudinary.url(obj.cloudinary_public_id, {
      secure: true,
      type: obj.access_level === 'PUBLIC' ? 'upload' : 'authenticated',
      sign_url: obj.access_level !== 'PUBLIC',
      fetch_format: 'auto',
      quality: 'auto',
    });
    return {
      provider: 'CLOUDINARY',
      signedUrl: url,
      expiresInSeconds: ttl,
      isInternalProxy: false,
    };
  }

  return {
    provider: 'LOCAL_PRIVATE',
    signedUrl: `/api/files/${obj.file_uuid}/download`,
    expiresInSeconds: ttl,
    isInternalProxy: true,
  };
}

export async function deleteCloudObject(obj: StoredCloudObject): Promise<void> {
  const strictCloud = isStrictCloudStorageRequired();
  if (obj.storage_provider === 'SUPABASE') {
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      if (strictCloud) {
        throw new Error('Supabase credentials missing to delete cloud object.');
      }
    } else {
      const { error: rmErr } = await supabase.storage.from(obj.storage_bucket).remove([obj.object_key]);
      if (rmErr) {
        throw new Error(`Supabase delete failed (${obj.storage_bucket}/${obj.object_key}): ${rmErr.message}`);
      }
    }
  } else if (obj.storage_provider === 'CLOUDINARY') {
    if (!configureCloudinary()) {
      if (strictCloud) {
        throw new Error('Cloudinary credentials missing to delete cloud media object.');
      }
    } else if (obj.cloudinary_public_id) {
      await cloudinary.uploader.destroy(obj.cloudinary_public_id, {
        type: obj.access_level === 'PUBLIC' ? 'upload' : 'authenticated',
        invalidate: true,
      });
    }
  } else {
    const localBucketDir = getLocalBucketDir(obj.storage_bucket);
    const localPath = path.resolve(localBucketDir, obj.object_key.replace(/\//g, '__'));
    if (localPath.startsWith(localBucketDir + path.sep) && fs.existsSync(localPath)) {
      fs.unlinkSync(localPath);
    }
  }

  await db
    .prepare(
      `UPDATE cloud_storage_objects
       SET retention_status = 'DELETED', updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(obj.id);
}

export async function testCloudStorageConnectivity(): Promise<{
  supabase: {
    configured: boolean;
    connected: boolean;
    bucketCount: number;
    buckets: string[];
    error?: string;
  };
  cloudinary: {
    configured: boolean;
    connected: boolean;
    cloudName: string;
    error?: string;
  };
}> {
  const supabaseResult: {
    configured: boolean;
    connected: boolean;
    bucketCount: number;
    buckets: string[];
    error?: string;
  } = {
    configured: isSupabaseConfigured(),
    connected: false,
    bucketCount: 0,
    buckets: [],
  };

  if (supabaseResult.configured) {
    try {
      const client = getSupabaseAdminClient()!;
      const { data, error } = await client.storage.listBuckets();
      if (error) {
        supabaseResult.error = error.message;
      } else {
        supabaseResult.connected = true;
        supabaseResult.buckets = (data || []).map((b) => b.name);
        supabaseResult.bucketCount = supabaseResult.buckets.length;
      }
    } catch (err) {
      supabaseResult.error = (err as Error).message;
    }
  } else {
    supabaseResult.error = 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured.';
  }

  const resolvedCloudinary = getResolvedCloudinaryConfig();
  const cloudinaryResult: {
    configured: boolean;
    connected: boolean;
    cloudName: string;
    error?: string;
  } = {
    configured: resolvedCloudinary.configured,
    connected: false,
    cloudName: resolvedCloudinary.cloudName,
  };

  if (cloudinaryResult.configured && configureCloudinary()) {
    try {
      await cloudinary.api.ping();
      cloudinaryResult.connected = true;
    } catch (err) {
      cloudinaryResult.error = (err as Error).message;
    }
  } else {
    cloudinaryResult.error = 'Cloudinary credentials are not configured (set in Database or hosting environment).';
  }

  return { supabase: supabaseResult, cloudinary: cloudinaryResult };
}

export async function initializeAllSupabaseBuckets(): Promise<{
  ok: boolean;
  createdOrVerified: string[];
  created: string[];
  existing: string[];
  error?: string;
}> {
  const client = getSupabaseAdminClient();
  if (!client) {
    return {
      ok: false,
      createdOrVerified: [],
      created: [],
      existing: [],
      error: 'Supabase environment variables are not configured.',
    };
  }
  const cfg = await getStorageConfig();
  const createdOrVerified: string[] = [];
  const created: string[] = [];
  const existing: string[] = [];
  try {
    const { data: listed, error: listErr } = await client.storage.listBuckets();
    if (listErr) {
      throw new Error(`Supabase listBuckets failed: ${listErr.message}`);
    }
    const existingNames = new Set((listed || []).map((b) => b.name));
    for (const bucket of CLOUD_STORAGE_BUCKETS) {
      const isPublic = cfg.bucket_privacy[bucket] === 'PUBLIC';
      const alreadyThere = existingNames.has(bucket);
      await ensureSupabaseBucket(client, bucket, isPublic);
      createdOrVerified.push(bucket);
      if (alreadyThere) {
        existing.push(bucket);
      } else {
        created.push(bucket);
      }
    }
    return { ok: true, createdOrVerified, created, existing };
  } catch (err) {
    return { ok: false, createdOrVerified, created, existing, error: (err as Error).message };
  }
}
