import crypto from 'crypto';
import { AccessToken, EncodedFileOutput, EncodedFileType, EgressClient, RoomServiceClient } from 'livekit-server-sdk';
import { db } from '../db.ts';
import {
  decryptInfraSecret,
  encryptInfraSecret,
  hasUserRole,
  type AuthUser,
} from '../security.ts';
import { maskSecret } from './whatsappService.ts';

export type VideoQualityPreset = 'AUTO' | 'LOW' | 'AUDIO_ONLY' | 'HD';
export type EducationLevelCode = 'NURSERY' | 'PRIMARY' | 'SECONDARY';
export type ClassroomStatus = 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'ENDED' | 'CANCELLED';
export type RoomRole = 'TEACHER' | 'CO_TEACHER' | 'STUDENT' | 'OBSERVER';

export interface ResolvedVcPlatformConfig {
  enabled_globally: number;
  provider: 'LIVEKIT' | 'WEBRTC_DIRECT';
  effective_provider: 'LIVEKIT' | 'WEBRTC_DIRECT';
  livekit_url: string;
  livekit_api_key: string;
  livekit_api_secret: string;
  livekit_source: 'DB' | 'ENV' | 'NONE';
  stun_servers: string[];
  turn_url: string;
  turn_username: string;
  turn_credential: string;
  default_max_participants: number;
  max_lesson_duration_minutes: number;
  max_concurrent_rooms_per_school: number;
  allow_recording_global: number;
  recording_retention_days: number;
  require_guardian_consent: number;
  default_video_quality: VideoQualityPreset;
  waiting_room_default: number;
  allow_chat_default: number;
  allow_whiteboard_default: number;
  min_attendance_percent: number;
  nursery_enabled: number;
  primary_enabled: number;
  secondary_enabled: number;
  whiteboard_enabled_global: number;
  whiteboard_max_pages: number;
  whiteboard_max_asset_mb: number;
  whiteboard_pdf_import_enabled: number;
  whiteboard_default_mode: 'TEACHER_ONLY' | 'COLLABORATIVE' | 'READ_ONLY';
  whiteboard_allowed_templates: string[];
  whiteboard_storage_quota_mb: number;
  last_tested_at: string | null;
  last_test_status: string;
  last_test_message: string;
  updated_at: string;
}

export interface SchoolVcConfig {
  school_id: number;
  enabled: number;
  allow_recording: number;
  require_guardian_consent: number;
  max_participants: number;
  max_concurrent_rooms: number;
  waiting_room_default: number;
  min_attendance_minutes: number;
  default_video_quality: VideoQualityPreset;
  allowed_levels: EducationLevelCode[];
  teacher_can_create: number;
  teacher_can_record: number;
  whiteboard_enabled: number;
  whiteboard_max_pages: number;
  whiteboard_max_asset_mb: number;
  whiteboard_pdf_import_enabled: number;
  whiteboard_default_mode: 'TEACHER_ONLY' | 'COLLABORATIVE' | 'READ_ONLY';
  whiteboard_allowed_templates: string[];
  whiteboard_storage_quota_mb: number;
  updated_at?: string;
}

export const ALL_WHITEBOARD_TEMPLATE_GROUPS = [
  'GENERAL',
  'MATH_SCIENCE',
  'TECHNICAL_CONSTRUCTION',
  'NURSERY_PRIMARY',
] as const;

export type WhiteboardMode = 'TEACHER_ONLY' | 'COLLABORATIVE' | 'READ_ONLY';

export function normalizeWhiteboardMode(val: unknown): WhiteboardMode {
  const s = String(val || 'TEACHER_ONLY').toUpperCase();
  if (s === 'COLLABORATIVE' || s === 'READ_ONLY') return s;
  return 'TEACHER_ONLY';
}

export function normalizeTemplateGroups(raw: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? safeJsonParse<string[]>(raw, [...ALL_WHITEBOARD_TEMPLATE_GROUPS])
      : [...ALL_WHITEBOARD_TEMPLATE_GROUPS];
  const valid = arr
    .map((x) => String(x || '').toUpperCase())
    .filter((x) => (ALL_WHITEBOARD_TEMPLATE_GROUPS as readonly string[]).includes(x));
  return valid.length ? Array.from(new Set(valid)) : [...ALL_WHITEBOARD_TEMPLATE_GROUPS];
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function nowUtcSql(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export function generateRoomUuid(): string {
  return `krr-vc-${crypto.randomUUID().replace(/-/g, '')}`;
}

export function isSchoolAdminRole(user: AuthUser): boolean {
  return hasUserRole(
    user,
    'platform_super_admin',
    'school_owner',
    'principal',
    'school_administrator',
    'vice_principal',
    'head_teacher',
    'academic_coordinator',
    'nursery_coordinator',
    'primary_coordinator'
  );
}

export function isTeacherOrCoordinatorRole(user: AuthUser): boolean {
  return (
    isSchoolAdminRole(user) ||
    hasUserRole(user, 'teacher', 'nursery_teacher', 'primary_teacher', 'hod', 'exam_officer')
  );
}

export function normalizeHttpUrlForLiveKit(wsUrl: string): string {
  const clean = wsUrl.trim().replace(/\/+$/, '');
  if (clean.startsWith('wss://')) return `https://${clean.slice(6)}`;
  if (clean.startsWith('ws://')) return `http://${clean.slice(5)}`;
  return clean;
}

let livekitEnvAutoSyncDone = false;

export async function syncLiveKitEnvToDatabase(forceOverwrite = false): Promise<{
  synced: boolean;
  message: string;
  source: 'ENV' | 'DB' | 'NONE';
}> {
  await db
    .prepare(`INSERT INTO virtual_classroom_platform_configs (id) VALUES (1) ON CONFLICT (id) DO NOTHING`)
    .run();
  const row = (await db
    .prepare(`SELECT * FROM virtual_classroom_platform_configs WHERE id = 1`)
    .get()) as Record<string, unknown> | undefined;

  const envLkUrl = String(process.env.LIVEKIT_URL || '').trim();
  const envLkKey = String(process.env.LIVEKIT_API_KEY || '').trim();
  const envLkSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();
  const hasEnvLk = Boolean(envLkUrl && envLkKey && envLkSecret);

  const envTurnUrl = String(process.env.WEBRTC_TURN_URL || '').trim();
  const envTurnUser = String(process.env.WEBRTC_TURN_USERNAME || '').trim();
  const envTurnCred = String(process.env.WEBRTC_TURN_CREDENTIAL || '').trim();

  const dbLkUrl = String(row?.livekit_url || '').trim();
  const dbLkKey = String(row?.livekit_api_key || '').trim();
  const dbLkSecretEnc = String(row?.livekit_api_secret_encrypted || '').trim();
  const hasDbLk = Boolean(dbLkUrl && dbLkKey && dbLkSecretEnc);

  if (!hasEnvLk) {
    return {
      synced: false,
      source: hasDbLk ? 'DB' : 'NONE',
      message: hasDbLk
        ? 'No complete LiveKit environment variables found; keeping saved database credentials.'
        : 'LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET are not all set in environment variables.',
    };
  }

  const needsSync =
    forceOverwrite ||
    !hasDbLk ||
    (String(row?.provider || 'WEBRTC_DIRECT') !== 'LIVEKIT' && !dbLkUrl);

  if (!needsSync) {
    return {
      synced: false,
      source: 'DB',
      message: 'LiveKit credentials are already saved in the database.',
    };
  }

  const nextTurnUrl = envTurnUrl || String(row?.turn_url || '').trim();
  const nextTurnUser = envTurnUser || String(row?.turn_username || '').trim();
  const nextTurnCredEnc = envTurnCred
    ? encryptInfraSecret(envTurnCred)
    : String(row?.turn_credential_encrypted || '').trim();

  await db
    .prepare(
      `UPDATE virtual_classroom_platform_configs
       SET provider = 'LIVEKIT',
           livekit_url = ?,
           livekit_api_key = ?,
           livekit_api_secret_encrypted = ?,
           turn_url = ?,
           turn_username = ?,
           turn_credential_encrypted = ?,
           updated_at = ?
       WHERE id = 1`
    )
    .run(
      envLkUrl,
      envLkKey,
      encryptInfraSecret(envLkSecret),
      nextTurnUrl,
      nextTurnUser,
      nextTurnCredEnc,
      nowUtcSql()
    );

  return {
    synced: true,
    source: 'ENV',
    message: 'LiveKit environment credentials encrypted, saved permanently to the database, and activated.',
  };
}

export async function getVirtualClassroomPlatformConfig(): Promise<ResolvedVcPlatformConfig> {
  if (!livekitEnvAutoSyncDone) {
    livekitEnvAutoSyncDone = true;
    try {
      await syncLiveKitEnvToDatabase(false);
    } catch (err) {
      console.warn('[VirtualClassroom] LiveKit env auto-sync skipped:', (err as Error).message);
    }
  }
  await db
    .prepare(`INSERT INTO virtual_classroom_platform_configs (id) VALUES (1) ON CONFLICT (id) DO NOTHING`)
    .run();
  const row = (await db
    .prepare(`SELECT * FROM virtual_classroom_platform_configs WHERE id = 1`)
    .get()) as Record<string, unknown> | undefined;

  const dbLkUrl = String(row?.livekit_url || '').trim();
  const dbLkKey = String(row?.livekit_api_key || '').trim();
  const dbLkSecret = row?.livekit_api_secret_encrypted
    ? decryptInfraSecret(String(row.livekit_api_secret_encrypted))
    : '';

  const envLkUrl = String(process.env.LIVEKIT_URL || '').trim();
  const envLkKey = String(process.env.LIVEKIT_API_KEY || '').trim();
  const envLkSecret = String(process.env.LIVEKIT_API_SECRET || '').trim();

  const livekitUrl = dbLkUrl || envLkUrl;
  const livekitApiKey = dbLkKey || envLkKey;
  const livekitApiSecret = dbLkSecret || envLkSecret;

  let livekitSource: 'DB' | 'ENV' | 'NONE' = 'NONE';
  if (dbLkUrl && dbLkKey && dbLkSecret) livekitSource = 'DB';
  else if (livekitUrl && livekitApiKey && livekitApiSecret) livekitSource = 'ENV';

  const dbTurnCred = row?.turn_credential_encrypted
    ? decryptInfraSecret(String(row.turn_credential_encrypted))
    : '';
  const turnUrl = String(row?.turn_url || process.env.WEBRTC_TURN_URL || '').trim();
  const turnUsername = String(row?.turn_username || process.env.WEBRTC_TURN_USERNAME || '').trim();
  const turnCredential = dbTurnCred || String(process.env.WEBRTC_TURN_CREDENTIAL || '').trim();

  const requestedProvider = String(row?.provider || 'WEBRTC_DIRECT') === 'LIVEKIT' ? 'LIVEKIT' : 'WEBRTC_DIRECT';
  const hasLiveKit = Boolean(livekitUrl && livekitApiKey && livekitApiSecret);
  const effectiveProvider: 'LIVEKIT' | 'WEBRTC_DIRECT' =
    hasLiveKit && (requestedProvider === 'LIVEKIT' || livekitSource === 'ENV')
      ? 'LIVEKIT'
      : 'WEBRTC_DIRECT';

  const stunRaw = safeJsonParse<string[]>(
    row?.stun_servers_json,
    ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302']
  );
  const stunServers = Array.isArray(stunRaw)
    ? stunRaw.map((s) => String(s || '').trim()).filter((s) => /^stuns?:/i.test(s))
    : ['stun:stun.l.google.com:19302'];

  const qRaw = String(row?.default_video_quality || 'AUTO').toUpperCase();
  const defaultQuality: VideoQualityPreset =
    qRaw === 'LOW' || qRaw === 'AUDIO_ONLY' || qRaw === 'HD' ? qRaw : 'AUTO';

  return {
    enabled_globally: Number(row?.enabled_globally ?? 1) ? 1 : 0,
    provider: requestedProvider,
    effective_provider: effectiveProvider,
    livekit_url: livekitUrl,
    livekit_api_key: livekitApiKey,
    livekit_api_secret: livekitApiSecret,
    livekit_source: livekitSource,
    stun_servers: stunServers.length ? stunServers : ['stun:stun.l.google.com:19302'],
    turn_url: turnUrl,
    turn_username: turnUsername,
    turn_credential: turnCredential,
    default_max_participants: Math.max(2, Math.min(500, Number(row?.default_max_participants ?? 60))),
    max_lesson_duration_minutes: Math.max(15, Math.min(480, Number(row?.max_lesson_duration_minutes ?? 120))),
    max_concurrent_rooms_per_school: Math.max(1, Math.min(100, Number(row?.max_concurrent_rooms_per_school ?? 10))),
    allow_recording_global: Number(row?.allow_recording_global ?? 1) ? 1 : 0,
    recording_retention_days: Math.max(7, Math.min(730, Number(row?.recording_retention_days ?? 90))),
    require_guardian_consent: Number(row?.require_guardian_consent ?? 1) ? 1 : 0,
    default_video_quality: defaultQuality,
    waiting_room_default: Number(row?.waiting_room_default ?? 1) ? 1 : 0,
    allow_chat_default: Number(row?.allow_chat_default ?? 1) ? 1 : 0,
    allow_whiteboard_default: Number(row?.allow_whiteboard_default ?? 1) ? 1 : 0,
    min_attendance_percent: Math.max(10, Math.min(100, Number(row?.min_attendance_percent ?? 60))),
    nursery_enabled: Number(row?.nursery_enabled ?? 1) ? 1 : 0,
    primary_enabled: Number(row?.primary_enabled ?? 1) ? 1 : 0,
    secondary_enabled: Number(row?.secondary_enabled ?? 1) ? 1 : 0,
    whiteboard_enabled_global: Number(row?.whiteboard_enabled_global ?? 1) ? 1 : 0,
    whiteboard_max_pages: Math.max(5, Math.min(100, Number(row?.whiteboard_max_pages ?? 40))),
    whiteboard_max_asset_mb: Math.max(2, Math.min(100, Number(row?.whiteboard_max_asset_mb ?? 25))),
    whiteboard_pdf_import_enabled: Number(row?.whiteboard_pdf_import_enabled ?? 1) ? 1 : 0,
    whiteboard_default_mode: normalizeWhiteboardMode(row?.whiteboard_default_mode),
    whiteboard_allowed_templates: normalizeTemplateGroups(row?.whiteboard_allowed_templates_json),
    whiteboard_storage_quota_mb: Math.max(100, Math.min(50000, Number(row?.whiteboard_storage_quota_mb ?? 2048))),
    last_tested_at: row?.last_tested_at ? String(row.last_tested_at) : null,
    last_test_status: String(row?.last_test_status || 'UNTESTED'),
    last_test_message: String(row?.last_test_message || ''),
    updated_at: String(row?.updated_at || nowUtcSql()),
  };
}

export async function getMaskedVirtualClassroomPlatformConfig() {
  const cfg = await getVirtualClassroomPlatformConfig();
  return {
    enabled_globally: cfg.enabled_globally,
    provider: cfg.provider,
    effective_provider: cfg.effective_provider,
    livekit_configured: Boolean(cfg.livekit_url && cfg.livekit_api_key && cfg.livekit_api_secret),
    livekit_source: cfg.livekit_source,
    livekit_url: cfg.livekit_url,
    livekit_api_key: cfg.livekit_api_key,
    livekit_api_secret_masked: cfg.livekit_api_secret ? maskSecret(cfg.livekit_api_secret) : '',
    stun_servers: cfg.stun_servers,
    turn_url: cfg.turn_url,
    turn_username: cfg.turn_username,
    turn_credential_configured: Boolean(cfg.turn_credential),
    turn_credential_masked: cfg.turn_credential ? maskSecret(cfg.turn_credential) : '',
    default_max_participants: cfg.default_max_participants,
    max_lesson_duration_minutes: cfg.max_lesson_duration_minutes,
    max_concurrent_rooms_per_school: cfg.max_concurrent_rooms_per_school,
    allow_recording_global: cfg.allow_recording_global,
    recording_retention_days: cfg.recording_retention_days,
    require_guardian_consent: cfg.require_guardian_consent,
    default_video_quality: cfg.default_video_quality,
    waiting_room_default: cfg.waiting_room_default,
    allow_chat_default: cfg.allow_chat_default,
    allow_whiteboard_default: cfg.allow_whiteboard_default,
    min_attendance_percent: cfg.min_attendance_percent,
    nursery_enabled: cfg.nursery_enabled,
    primary_enabled: cfg.primary_enabled,
    secondary_enabled: cfg.secondary_enabled,
    whiteboard_enabled_global: cfg.whiteboard_enabled_global,
    whiteboard_max_pages: cfg.whiteboard_max_pages,
    whiteboard_max_asset_mb: cfg.whiteboard_max_asset_mb,
    whiteboard_pdf_import_enabled: cfg.whiteboard_pdf_import_enabled,
    whiteboard_default_mode: cfg.whiteboard_default_mode,
    whiteboard_allowed_templates: cfg.whiteboard_allowed_templates,
    whiteboard_storage_quota_mb: cfg.whiteboard_storage_quota_mb,
    last_tested_at: cfg.last_tested_at,
    last_test_status: cfg.last_test_status,
    last_test_message: cfg.last_test_message,
    updated_at: cfg.updated_at,
  };
}

export async function saveVirtualClassroomPlatformConfig(
  payload: Record<string, unknown>,
  actorUserId: number
): Promise<ReturnType<typeof getMaskedVirtualClassroomPlatformConfig>> {
  await db
    .prepare(`INSERT INTO virtual_classroom_platform_configs (id) VALUES (1) ON CONFLICT (id) DO NOTHING`)
    .run();
  const existing = (await db
    .prepare(`SELECT * FROM virtual_classroom_platform_configs WHERE id = 1`)
    .get()) as Record<string, unknown>;

  const livekitSecretEncrypted = payload.clear_livekit_secret
    ? ''
    : typeof payload.livekit_api_secret === 'string' && payload.livekit_api_secret.trim()
      ? encryptInfraSecret(payload.livekit_api_secret.trim())
      : String(existing.livekit_api_secret_encrypted || '');

  const turnCredentialEncrypted = payload.clear_turn_credential
    ? ''
    : typeof payload.turn_credential === 'string' && payload.turn_credential.trim()
      ? encryptInfraSecret(payload.turn_credential.trim())
      : String(existing.turn_credential_encrypted || '');

  const stunServers = Array.isArray(payload.stun_servers)
    ? payload.stun_servers.map((s) => String(s || '').trim()).filter((s) => /^stuns?:/i.test(s))
    : typeof payload.stun_servers_json === 'string'
      ? safeJsonParse<string[]>(payload.stun_servers_json, [])
      : safeJsonParse<string[]>(existing.stun_servers_json, ['stun:stun.l.google.com:19302']);

  const provider =
    payload.provider === 'LIVEKIT' || payload.provider === 'WEBRTC_DIRECT'
      ? payload.provider
      : String(existing.provider || 'WEBRTC_DIRECT');

  const qualityRaw = String(payload.default_video_quality ?? existing.default_video_quality ?? 'AUTO').toUpperCase();
  const defaultVideoQuality: VideoQualityPreset =
    qualityRaw === 'LOW' || qualityRaw === 'AUDIO_ONLY' || qualityRaw === 'HD' ? qualityRaw : 'AUTO';

  const toBit = (val: unknown, fallback: unknown) =>
    val === undefined ? (Number(fallback ?? 0) ? 1 : 0) : val === true || val === 1 || val === '1' ? 1 : 0;

  await db
    .prepare(
      `UPDATE virtual_classroom_platform_configs SET
        enabled_globally = ?,
        provider = ?,
        livekit_url = ?,
        livekit_api_key = ?,
        livekit_api_secret_encrypted = ?,
        stun_servers_json = ?,
        turn_url = ?,
        turn_username = ?,
        turn_credential_encrypted = ?,
        default_max_participants = ?,
        max_lesson_duration_minutes = ?,
        max_concurrent_rooms_per_school = ?,
        allow_recording_global = ?,
        recording_retention_days = ?,
        require_guardian_consent = ?,
        default_video_quality = ?,
        waiting_room_default = ?,
        allow_chat_default = ?,
        allow_whiteboard_default = ?,
        min_attendance_percent = ?,
        nursery_enabled = ?,
        primary_enabled = ?,
        secondary_enabled = ?,
        whiteboard_enabled_global = ?,
        whiteboard_max_pages = ?,
        whiteboard_max_asset_mb = ?,
        whiteboard_pdf_import_enabled = ?,
        whiteboard_default_mode = ?,
        whiteboard_allowed_templates_json = ?,
        whiteboard_storage_quota_mb = ?,
        updated_by = ?,
        updated_at = ?
       WHERE id = 1`
    )
    .run(
      toBit(payload.enabled_globally, existing.enabled_globally),
      provider,
      payload.livekit_url !== undefined ? String(payload.livekit_url).trim() : String(existing.livekit_url || ''),
      payload.livekit_api_key !== undefined ? String(payload.livekit_api_key).trim() : String(existing.livekit_api_key || ''),
      livekitSecretEncrypted,
      JSON.stringify(stunServers.length ? stunServers : ['stun:stun.l.google.com:19302']),
      payload.turn_url !== undefined ? String(payload.turn_url).trim() : String(existing.turn_url || ''),
      payload.turn_username !== undefined ? String(payload.turn_username).trim() : String(existing.turn_username || ''),
      turnCredentialEncrypted,
      Math.max(2, Math.min(500, Number(payload.default_max_participants ?? existing.default_max_participants ?? 60))),
      Math.max(15, Math.min(480, Number(payload.max_lesson_duration_minutes ?? existing.max_lesson_duration_minutes ?? 120))),
      Math.max(1, Math.min(100, Number(payload.max_concurrent_rooms_per_school ?? existing.max_concurrent_rooms_per_school ?? 10))),
      toBit(payload.allow_recording_global, existing.allow_recording_global),
      Math.max(7, Math.min(730, Number(payload.recording_retention_days ?? existing.recording_retention_days ?? 90))),
      toBit(payload.require_guardian_consent, existing.require_guardian_consent),
      defaultVideoQuality,
      toBit(payload.waiting_room_default, existing.waiting_room_default),
      toBit(payload.allow_chat_default, existing.allow_chat_default),
      toBit(payload.allow_whiteboard_default, existing.allow_whiteboard_default),
      Math.max(10, Math.min(100, Number(payload.min_attendance_percent ?? existing.min_attendance_percent ?? 60))),
      toBit(payload.nursery_enabled, existing.nursery_enabled),
      toBit(payload.primary_enabled, existing.primary_enabled),
      toBit(payload.secondary_enabled, existing.secondary_enabled),
      toBit(payload.whiteboard_enabled_global, existing.whiteboard_enabled_global ?? 1),
      Math.max(5, Math.min(100, Number(payload.whiteboard_max_pages ?? existing.whiteboard_max_pages ?? 40))),
      Math.max(2, Math.min(100, Number(payload.whiteboard_max_asset_mb ?? existing.whiteboard_max_asset_mb ?? 25))),
      toBit(payload.whiteboard_pdf_import_enabled, existing.whiteboard_pdf_import_enabled ?? 1),
      normalizeWhiteboardMode(payload.whiteboard_default_mode ?? existing.whiteboard_default_mode),
      JSON.stringify(
        normalizeTemplateGroups(
          payload.whiteboard_allowed_templates ?? payload.whiteboard_allowed_templates_json ?? existing.whiteboard_allowed_templates_json
        )
      ),
      Math.max(100, Math.min(50000, Number(payload.whiteboard_storage_quota_mb ?? existing.whiteboard_storage_quota_mb ?? 2048))),
      actorUserId,
      nowUtcSql()
    );

  return getMaskedVirtualClassroomPlatformConfig();
}

export async function testLiveKitConnection(): Promise<{
  ok: boolean;
  provider: string;
  status: string;
  message: string;
  roomCount?: number;
}> {
  const cfg = await getVirtualClassroomPlatformConfig();
  const checkedAt = nowUtcSql();

  if (!cfg.livekit_url || !cfg.livekit_api_key || !cfg.livekit_api_secret) {
    const msg =
      'LiveKit SFU credentials are not configured yet. Built-in Direct WebRTC + WebSocket classroom mode remains active.';
    await db
      .prepare(
        `UPDATE virtual_classroom_platform_configs
         SET last_tested_at = ?, last_test_status = 'FALLBACK_ACTIVE', last_test_message = ?
         WHERE id = 1`
      )
      .run(checkedAt, msg);
    return { ok: true, provider: 'WEBRTC_DIRECT', status: 'FALLBACK_ACTIVE', message: msg };
  }

  try {
    const httpUrl = normalizeHttpUrlForLiveKit(cfg.livekit_url);
    const client = new RoomServiceClient(httpUrl, cfg.livekit_api_key, cfg.livekit_api_secret);
    const rooms = await client.listRooms();
    const msg = `Connected to LiveKit SFU (${rooms.length} active room${rooms.length === 1 ? '' : 's'}).`;
    await db
      .prepare(
        `UPDATE virtual_classroom_platform_configs
         SET last_tested_at = ?, last_test_status = 'OK', last_test_message = ?
         WHERE id = 1`
      )
      .run(checkedAt, msg);
    return { ok: true, provider: 'LIVEKIT', status: 'OK', message: msg, roomCount: rooms.length };
  } catch (err) {
    const detail = (err as Error).message || 'Unable to reach LiveKit server.';
    const msg = `LiveKit probe failed: ${detail.slice(0, 260)}`;
    await db
      .prepare(
        `UPDATE virtual_classroom_platform_configs
         SET last_tested_at = ?, last_test_status = 'FAILED', last_test_message = ?
         WHERE id = 1`
      )
      .run(checkedAt, msg);
    return { ok: false, provider: 'LIVEKIT', status: 'FAILED', message: msg };
  }
}

export async function getSchoolVirtualClassroomConfig(schoolId: number): Promise<SchoolVcConfig> {
  const plat = await getVirtualClassroomPlatformConfig();
  const row = (await db
    .prepare(`SELECT * FROM virtual_classroom_school_configs WHERE school_id = ?`)
    .get(schoolId)) as Record<string, unknown> | undefined;

  const allowedLevelsRaw = safeJsonParse<string[]>(
    row?.allowed_levels_json,
    ['NURSERY', 'PRIMARY', 'SECONDARY']
  );
  const allowedLevels = (Array.isArray(allowedLevelsRaw) ? allowedLevelsRaw : ['NURSERY', 'PRIMARY', 'SECONDARY'])
    .map((l) => String(l).toUpperCase())
    .filter((l): l is EducationLevelCode => l === 'NURSERY' || l === 'PRIMARY' || l === 'SECONDARY');

  const qRaw = String(row?.default_video_quality || plat.default_video_quality || 'AUTO').toUpperCase();
  const quality: VideoQualityPreset =
    qRaw === 'LOW' || qRaw === 'AUDIO_ONLY' || qRaw === 'HD' ? qRaw : 'AUTO';

  return {
    school_id: schoolId,
    enabled: row ? (Number(row.enabled) ? 1 : 0) : 1,
    allow_recording: row ? (Number(row.allow_recording) ? 1 : 0) : plat.allow_recording_global,
    require_guardian_consent: row
      ? Number(row.require_guardian_consent) ? 1 : 0
      : plat.require_guardian_consent,
    max_participants: Math.min(
      plat.default_max_participants,
      Math.max(2, Number(row?.max_participants ?? plat.default_max_participants))
    ),
    max_concurrent_rooms: Math.min(
      plat.max_concurrent_rooms_per_school,
      Math.max(1, Number(row?.max_concurrent_rooms ?? plat.max_concurrent_rooms_per_school))
    ),
    waiting_room_default: row ? (Number(row.waiting_room_default) ? 1 : 0) : plat.waiting_room_default,
    min_attendance_minutes: Math.max(1, Math.min(180, Number(row?.min_attendance_minutes ?? 15))),
    default_video_quality: quality,
    allowed_levels: allowedLevels.length ? allowedLevels : ['NURSERY', 'PRIMARY', 'SECONDARY'],
    teacher_can_create: row ? (Number(row.teacher_can_create) ? 1 : 0) : 1,
    teacher_can_record: row ? (Number(row.teacher_can_record) ? 1 : 0) : 1,
    whiteboard_enabled: plat.whiteboard_enabled_global
      ? (row ? (Number(row.whiteboard_enabled ?? 1) ? 1 : 0) : 1)
      : 0,
    whiteboard_max_pages: Math.min(
      plat.whiteboard_max_pages,
      Math.max(5, Number(row?.whiteboard_max_pages ?? plat.whiteboard_max_pages))
    ),
    whiteboard_max_asset_mb: Math.min(
      plat.whiteboard_max_asset_mb,
      Math.max(2, Number(row?.whiteboard_max_asset_mb ?? plat.whiteboard_max_asset_mb))
    ),
    whiteboard_pdf_import_enabled: plat.whiteboard_pdf_import_enabled
      ? (row ? (Number(row.whiteboard_pdf_import_enabled ?? 1) ? 1 : 0) : 1)
      : 0,
    whiteboard_default_mode: normalizeWhiteboardMode(row?.whiteboard_default_mode ?? plat.whiteboard_default_mode),
    whiteboard_allowed_templates: normalizeTemplateGroups(
      row?.whiteboard_allowed_templates_json ?? plat.whiteboard_allowed_templates
    ).filter((t) => plat.whiteboard_allowed_templates.includes(t)),
    whiteboard_storage_quota_mb: Math.min(
      plat.whiteboard_storage_quota_mb,
      Math.max(100, Number(row?.whiteboard_storage_quota_mb ?? 1024))
    ),
    updated_at: row?.updated_at ? String(row.updated_at) : undefined,
  };
}

export function isLevelEnabledByPlatform(plat: ResolvedVcPlatformConfig, level: string): boolean {
  const code = String(level || 'SECONDARY').toUpperCase();
  if (code === 'NURSERY') return plat.nursery_enabled === 1;
  if (code === 'PRIMARY') return plat.primary_enabled === 1;
  return plat.secondary_enabled === 1;
}

export function buildIceServersList(plat: ResolvedVcPlatformConfig): Array<{
  urls: string | string[];
  username?: string;
  credential?: string;
}> {
  const servers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: plat.stun_servers.length ? plat.stun_servers : ['stun:stun.l.google.com:19302'] },
  ];
  if (plat.turn_url) {
    servers.push({
      urls: plat.turn_url,
      ...(plat.turn_username ? { username: plat.turn_username } : {}),
      ...(plat.turn_credential ? { credential: plat.turn_credential } : {}),
    });
  }
  return servers;
}

export async function createLiveKitRoomToken(params: {
  roomUuid: string;
  userId: number;
  userName: string;
  roleInRoom: RoomRole;
  canPublish: boolean;
  canPublishData: boolean;
  ttlSeconds?: number;
}): Promise<{ token: string; url: string } | null> {
  const plat = await getVirtualClassroomPlatformConfig();
  if (plat.effective_provider !== 'LIVEKIT' || !plat.livekit_url || !plat.livekit_api_key || !plat.livekit_api_secret) {
    return null;
  }
  const at = new AccessToken(plat.livekit_api_key, plat.livekit_api_secret, {
    identity: `user-${params.userId}`,
    name: params.userName,
    ttl: params.ttlSeconds ?? 3600,
    metadata: JSON.stringify({ userId: params.userId, role: params.roleInRoom }),
  });
  at.addGrant({
    roomJoin: true,
    room: params.roomUuid,
    canPublish: params.canPublish,
    canSubscribe: true,
    canPublishData: params.canPublishData,
    roomAdmin: params.roleInRoom === 'TEACHER' || params.roleInRoom === 'CO_TEACHER',
  });
  const token = await at.toJwt();
  return { token, url: plat.livekit_url };
}

export async function tryStartLiveKitEgress(roomUuid: string, filePrefix: string): Promise<string | null> {
  const plat = await getVirtualClassroomPlatformConfig();
  if (plat.effective_provider !== 'LIVEKIT' || !plat.livekit_url || !plat.livekit_api_key || !plat.livekit_api_secret) {
    return null;
  }
  try {
    const httpUrl = normalizeHttpUrlForLiveKit(plat.livekit_url);
    const client = new EgressClient(httpUrl, plat.livekit_api_key, plat.livekit_api_secret);
    const output = new EncodedFileOutput({
      fileType: EncodedFileType.MP4,
      filepath: `${filePrefix}.mp4`,
    });
    const info = await client.startRoomCompositeEgress(roomUuid, { file: output });
    return info.egressId || null;
  } catch (err) {
    console.warn('[VirtualClassroom] LiveKit egress unavailable, falling back to browser recording:', (err as Error).message);
    return null;
  }
}

export async function tryStopLiveKitEgress(egressId: string): Promise<boolean> {
  if (!egressId) return false;
  const plat = await getVirtualClassroomPlatformConfig();
  if (plat.effective_provider !== 'LIVEKIT' || !plat.livekit_url || !plat.livekit_api_key || !plat.livekit_api_secret) {
    return false;
  }
  try {
    const httpUrl = normalizeHttpUrlForLiveKit(plat.livekit_url);
    const client = new EgressClient(httpUrl, plat.livekit_api_key, plat.livekit_api_secret);
    await client.stopEgress(egressId);
    return true;
  } catch {
    return false;
  }
}

export interface ClassroomRow {
  id: number;
  room_uuid: string;
  school_id: number;
  academic_year_id: number | null;
  term_label: string;
  department_id: number | null;
  class_id: number | null;
  subject_id: number | null;
  education_level_code: string;
  teacher_user_id: number;
  co_teacher_user_ids_json: string;
  title: string;
  description: string;
  objectives: string;
  required_materials: string;
  scheduled_start: string;
  scheduled_end: string;
  timezone: string;
  recurrence_rule: string;
  status: ClassroomStatus;
  started_at: string | null;
  ended_at: string | null;
  max_participants: number;
  waiting_room_enabled: number;
  room_locked: number;
  chat_enabled: number;
  student_mic_allowed: number;
  student_cam_allowed: number;
  student_screen_allowed: number;
  recording_enabled: number;
  recording_active: number;
  min_attendance_minutes: number;
  language: string;
  session_kind?: 'TEACHER_CLASS' | 'STUDENT_STUDY';
  settings_json: string;
  created_at: string;
  updated_at: string;
}

export async function getClassroomById(classroomId: number): Promise<ClassroomRow | undefined> {
  return (await db
    .prepare(`SELECT * FROM virtual_classrooms WHERE id = ?`)
    .get(classroomId)) as ClassroomRow | undefined;
}

export function isClassroomModerator(user: AuthUser, room: ClassroomRow): boolean {
  if (user.role === 'platform_super_admin') return true;
  if (user.school_id !== room.school_id) return false;
  if (room.teacher_user_id === user.id) return true;
  const coTeachers = safeJsonParse<number[]>(room.co_teacher_user_ids_json, []);
  if (Array.isArray(coTeachers) && coTeachers.includes(user.id)) return true;
  return isSchoolAdminRole(user);
}

export async function resolveStudentClassIdsForUser(schoolId: number, userId: number): Promise<number[]> {
  const rows = (await db
    .prepare(
      `SELECT DISTINCT s.class_id
       FROM students s
       WHERE s.school_id = ? AND s.user_id = ? AND s.class_id IS NOT NULL`
    )
    .all(schoolId, userId)) as Array<{ class_id: number }>;
  return rows.map((r) => Number(r.class_id)).filter((n) => Number.isFinite(n));
}

export async function canUserAccessClassroom(user: AuthUser, room: ClassroomRow): Promise<{
  allowed: boolean;
  roleInRoom: RoomRole;
  reason?: string;
}> {
  if (user.role === 'platform_super_admin') {
    return { allowed: true, roleInRoom: 'OBSERVER' };
  }
  if (user.school_id !== room.school_id) {
    return { allowed: false, roleInRoom: 'STUDENT', reason: 'Cross-school access denied.' };
  }
  if (room.teacher_user_id === user.id) {
    return { allowed: true, roleInRoom: 'TEACHER' };
  }
  const coTeachers = safeJsonParse<number[]>(room.co_teacher_user_ids_json, []);
  if (Array.isArray(coTeachers) && coTeachers.includes(user.id)) {
    return { allowed: true, roleInRoom: 'CO_TEACHER' };
  }
  if (isSchoolAdminRole(user)) {
    return { allowed: true, roleInRoom: 'OBSERVER' };
  }
  if (hasUserRole(user, 'student')) {
    if (!room.class_id) {
      return { allowed: true, roleInRoom: 'STUDENT' };
    }
    const classIds = await resolveStudentClassIdsForUser(room.school_id, user.id);
    if (classIds.includes(Number(room.class_id))) {
      return { allowed: true, roleInRoom: 'STUDENT' };
    }
    // Also allow if explicitly invited in participants table
    const invited = await db
      .prepare(`SELECT id FROM virtual_classroom_participants WHERE classroom_id = ? AND user_id = ?`)
      .get(room.id, user.id);
    if (invited) {
      return { allowed: true, roleInRoom: 'STUDENT' };
    }
    return { allowed: false, roleInRoom: 'STUDENT', reason: 'You are not enrolled in this class.' };
  }
  if (hasUserRole(user, 'teacher', 'nursery_teacher', 'primary_teacher', 'hod', 'exam_officer')) {
    // Allow teachers assigned to the same class or invited as participant
    const invited = await db
      .prepare(`SELECT id, role_in_room FROM virtual_classroom_participants WHERE classroom_id = ? AND user_id = ?`)
      .get(room.id, user.id) as { id: number; role_in_room: RoomRole } | undefined;
    if (invited) return { allowed: true, roleInRoom: invited.role_in_room || 'CO_TEACHER' };
    if (room.class_id) {
      const ta = await db
        .prepare(`SELECT id FROM teacher_assignments WHERE school_id = ? AND teacher_user_id = ? AND class_id = ? LIMIT 1`)
        .get(room.school_id, user.id, room.class_id);
      if (ta) return { allowed: true, roleInRoom: 'OBSERVER' };
    }
  }
  return { allowed: false, roleInRoom: 'STUDENT', reason: 'Not authorized for this virtual classroom.' };
}

export function computeAttendanceStatus(params: {
  durationSeconds: number;
  minAttendanceMinutes: number;
  startedAt: string | null;
  joinedAt: string | null;
}): 'PRESENT' | 'LATE' | 'PARTIAL' | 'ABSENT' {
  const minSec = Math.max(60, params.minAttendanceMinutes * 60);
  if (params.durationSeconds <= 0 && !params.joinedAt) return 'ABSENT';
  if (params.durationSeconds >= minSec) {
    if (params.startedAt && params.joinedAt) {
      const startMs = Date.parse(params.startedAt.replace(' ', 'T') + (params.startedAt.includes('Z') ? '' : 'Z'));
      const joinMs = Date.parse(params.joinedAt.replace(' ', 'T') + (params.joinedAt.includes('Z') ? '' : 'Z'));
      if (Number.isFinite(startMs) && Number.isFinite(joinMs) && joinMs - startMs > 10 * 60 * 1000) {
        return 'LATE';
      }
    }
    return 'PRESENT';
  }
  return 'PARTIAL';
}

export async function logClassroomEvent(params: {
  classroomId: number | null;
  schoolId: number | null;
  actorUserId: number | null;
  eventType: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO virtual_classroom_events_log (classroom_id, school_id, actor_user_id, event_type, details_json)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        params.classroomId,
        params.schoolId,
        params.actorUserId,
        params.eventType,
        JSON.stringify(params.details ?? {})
      );
  } catch (err) {
    console.warn('[VirtualClassroom] Event log warning:', (err as Error).message);
  }
}

export async function ensureDefaultWhiteboard(classroomId: number, schoolId: number, userId: number | null) {
  const room = await getClassroomById(classroomId);
  const schoolCfg = await getSchoolVirtualClassroomConfig(schoolId);
  await db
    .prepare(
      `INSERT INTO virtual_classroom_whiteboards (
         classroom_id, school_id, title, board_mode, subject_id, class_id, term_label,
         pages_json, active_page_index, version, updated_by
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)
       ON CONFLICT (classroom_id) DO NOTHING`
    )
    .run(
      classroomId,
      schoolId,
      room ? `${room.title} — Board` : 'Main Whiteboard',
      schoolCfg.whiteboard_default_mode || 'TEACHER_ONLY',
      room?.subject_id ?? null,
      room?.class_id ?? null,
      room?.term_label ?? 'Term 1',
      JSON.stringify([{ id: 'page-1', name: 'Page 1', background: 'plain', bgColor: '#ffffff', gridColor: '#cbd5e1', gridSize: 32, strokes: [] }]),
      userId
    );
  return (await db
    .prepare(`SELECT * FROM virtual_classroom_whiteboards WHERE classroom_id = ?`)
    .get(classroomId)) as Record<string, unknown>;
}

export async function createWhiteboardVersionSnapshot(params: {
  whiteboardId: number;
  classroomId: number;
  schoolId: number;
  label: string;
  pagesJson: string;
  activePageIndex: number;
  versionNumber: number;
  userId: number | null;
}): Promise<Record<string, unknown> | null> {
  const inserted = (await db
    .prepare(
      `INSERT INTO virtual_classroom_whiteboard_versions (
         whiteboard_id, classroom_id, school_id, version_number, label, pages_json, active_page_index, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id, whiteboard_id, version_number, label, active_page_index, created_by, created_at`
    )
    .get(
      params.whiteboardId,
      params.classroomId,
      params.schoolId,
      params.versionNumber,
      String(params.label || 'Snapshot').slice(0, 120),
      params.pagesJson,
      params.activePageIndex,
      params.userId
    )) as Record<string, unknown> | undefined;

  // Keep latest 30 snapshots per whiteboard so storage stays bounded
  await db
    .prepare(
      `DELETE FROM virtual_classroom_whiteboard_versions
       WHERE whiteboard_id = ?
         AND id NOT IN (
           SELECT id FROM virtual_classroom_whiteboard_versions
           WHERE whiteboard_id = ?
           ORDER BY id DESC
           LIMIT 30
         )`
    )
    .run(params.whiteboardId, params.whiteboardId);

  return inserted ?? null;
}

export async function inviteClassStudentsToRoom(room: ClassroomRow): Promise<number> {
  if (!room.class_id) return 0;
  const students = (await db
    .prepare(
      `SELECT DISTINCT s.user_id
       FROM students s
       WHERE s.school_id = ? AND s.class_id = ? AND s.user_id IS NOT NULL`
    )
    .all(room.school_id, room.class_id)) as Array<{ user_id: number }>;

  let added = 0;
  for (const st of students) {
    const uid = Number(st.user_id);
    if (!uid) continue;
    const consent = (await db
      .prepare(
        `SELECT recording_consent FROM virtual_classroom_consents WHERE school_id = ? AND student_user_id = ?`
      )
      .get(room.school_id, uid)) as { recording_consent?: number } | undefined;
    const r = await db
      .prepare(
        `INSERT INTO virtual_classroom_participants (
           classroom_id, school_id, user_id, role_in_room, admission_status,
           guardian_consent_verified, attendance_status
         ) VALUES (?, ?, ?, 'STUDENT', ?, ?, 'ABSENT')
         ON CONFLICT (classroom_id, user_id) DO NOTHING`
      )
      .run(
        room.id,
        room.school_id,
        uid,
        room.waiting_room_enabled ? 'WAITING' : 'ADMITTED',
        Number(consent?.recording_consent ?? 0) ? 1 : 0
      );
    if (Number(r.changes ?? 0) > 0) added++;
  }
  return added;
}

export async function getVirtualClassroomAnalytics(schoolId: number | null) {
  const where = schoolId ? `WHERE school_id = ?` : '';
  const params = schoolId ? [schoolId] : [];

  const counts = (await db
    .prepare(
      `SELECT
         COUNT(*) AS total_classes,
         SUM(CASE WHEN status = 'SCHEDULED' THEN 1 ELSE 0 END) AS upcoming_classes,
         SUM(CASE WHEN status = 'LIVE' THEN 1 ELSE 0 END) AS active_classes,
         SUM(CASE WHEN status = 'PAUSED' THEN 1 ELSE 0 END) AS paused_classes,
         SUM(CASE WHEN status = 'ENDED' THEN 1 ELSE 0 END) AS completed_classes,
         SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled_classes
       FROM virtual_classrooms ${where}`
    )
    .get(...params)) as Record<string, unknown> | undefined;

  const attendance = (await db
    .prepare(
      `SELECT
         COUNT(*) AS total_records,
         COALESCE(SUM(total_duration_seconds), 0) AS total_seconds,
         SUM(CASE WHEN attendance_status = 'PRESENT' THEN 1 ELSE 0 END) AS present_count,
         SUM(CASE WHEN attendance_status = 'LATE' THEN 1 ELSE 0 END) AS late_count,
         SUM(CASE WHEN attendance_status = 'PARTIAL' THEN 1 ELSE 0 END) AS partial_count,
         SUM(CASE WHEN attendance_status = 'ABSENT' THEN 1 ELSE 0 END) AS absent_count,
         COALESCE(SUM(engagement_events_count), 0) AS engagement_events
       FROM virtual_classroom_participants ${where}`
    )
    .get(...params)) as Record<string, unknown> | undefined;

  const recordings = (await db
    .prepare(
      `SELECT
         COUNT(*) AS total_recordings,
         COALESCE(SUM(size_bytes), 0) AS total_bytes,
         SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) AS failed_recordings
       FROM virtual_classroom_recordings ${where}`
    )
    .get(...params)) as Record<string, unknown> | undefined;

  const levelBreakdown = (await db
    .prepare(
      `SELECT education_level_code, COUNT(*) AS cnt
       FROM virtual_classrooms ${where}
       GROUP BY education_level_code`
    )
    .all(...params)) as Array<{ education_level_code: string; cnt: number }>;

  const totalHours = Math.round((Number(attendance?.total_seconds ?? 0) / 3600) * 10) / 10;
  const totalAtt = Number(attendance?.total_records ?? 0);
  const attended = Number(attendance?.present_count ?? 0) + Number(attendance?.late_count ?? 0);
  const attendanceRate = totalAtt > 0 ? Math.round((attended / totalAtt) * 100) : 0;

  return {
    totalClasses: Number(counts?.total_classes ?? 0),
    upcomingClasses: Number(counts?.upcoming_classes ?? 0),
    activeClasses: Number(counts?.active_classes ?? 0),
    pausedClasses: Number(counts?.paused_classes ?? 0),
    completedClasses: Number(counts?.completed_classes ?? 0),
    cancelledClasses: Number(counts?.cancelled_classes ?? 0),
    totalParticipantHours: totalHours,
    attendanceRate,
    presentCount: Number(attendance?.present_count ?? 0),
    lateCount: Number(attendance?.late_count ?? 0),
    partialCount: Number(attendance?.partial_count ?? 0),
    absentCount: Number(attendance?.absent_count ?? 0),
    engagementEvents: Number(attendance?.engagement_events ?? 0),
    totalRecordings: Number(recordings?.total_recordings ?? 0),
    recordingStorageMb: Math.round((Number(recordings?.total_bytes ?? 0) / (1024 * 1024)) * 10) / 10,
    failedRecordings: Number(recordings?.failed_recordings ?? 0),
    byEducationLevel: levelBreakdown.map((r) => ({
      level: String(r.education_level_code || 'SECONDARY'),
      count: Number(r.cnt ?? 0),
    })),
  };
}
