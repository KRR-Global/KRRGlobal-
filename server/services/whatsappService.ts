import crypto from 'crypto';
import { db } from '../db.ts';
import { decryptInfraSecret, encryptInfraSecret } from '../security.ts';
import {
  createSupportTicketIfOpenMissing,
  detectLanguage,
  generateWhatsappAiReply,
  getWhatsappAiConfig,
} from './whatsappAiService.ts';

export const DEFAULT_META_API_VERSION = 'v22.0';
const OPT_OUT_KEYWORDS = new Set(['STOP', 'ARRET', 'ARRÊT', 'UNSUBSCRIBE', 'STOPALL', 'CANCEL', 'END', 'QUIT']);
const OPT_IN_KEYWORDS = new Set(['START', 'UNSTOP', 'REPRENDRE', 'SUBSCRIBE', 'OUI']);

export interface ResolvedWhatsappConfig {
  configured: boolean;
  enabled: boolean;
  source: 'DB' | 'ENV' | 'MIXED' | 'UNCONFIGURED';
  phoneNumberId: string;
  businessAccountId: string;
  metaAppId: string;
  apiVersion: string;
  accessToken: string;
  appSecret: string;
  verifyToken: string;
  senderName: string;
  businessDisplayName: string;
  webhookStatus: string;
  connectionStatus: string;
  lastTestedAt: string | null;
  lastWebhookAt: string | null;
  lastError: string;
  retryMaxAttempts: number;
  retryIntervalSeconds: number;
  rateLimitPerMinute: number;
  dailySchoolLimit: number;
  updatedAt: string | null;
}

export interface WhatsappTargetSpec {
  all_parents?: boolean;
  all_students?: boolean;
  all_staff?: boolean;
  all_eligible?: boolean;
  roles?: string[];
  department_ids?: number[];
  class_ids?: number[];
  user_ids?: number[];
  group_ids?: number[];
  manual_phones?: Array<{ phone: string; name?: string; role?: string }>;
}

export interface ResolvedRecipient {
  phone: string;
  name: string;
  role: string;
  userId: number | null;
  schoolId: number | null;
  optedIn: boolean;
  optOutReason?: string;
  schoolName?: string;
  source: string;
}

export function maskSecret(value: string | undefined | null): string {
  const clean = String(value || '').trim();
  if (!clean) return '';
  if (clean.length <= 6) return '••••••';
  return `${clean.slice(0, 3)}••••${clean.slice(-3)}`;
}

export function normalizePhoneE164(raw: string | null | undefined, defaultCountryCode = '237'): string {
  if (!raw) return '';
  let s = String(raw).trim();
  if (!s) return '';
  const hasPlus = s.startsWith('+');
  s = s.replace(/[^\d]/g, '');
  if (!s) return '';
  if (s.startsWith('00')) {
    s = s.slice(2);
  } else if (!hasPlus && s.length === 9 && defaultCountryCode) {
    // Common Cameroon 9-digit local mobile format (6xxxxxxxx)
    s = `${defaultCountryCode}${s}`;
  } else if (!hasPlus && s.startsWith('0') && s.length === 10 && defaultCountryCode) {
    s = `${defaultCountryCode}${s.slice(1)}`;
  }
  if (s.length < 8 || s.length > 15) return '';
  return `+${s}`;
}

export function toMetaRecipientDigits(phoneE164: string): string {
  return phoneE164.replace(/^\+/, '').replace(/[^\d]/g, '');
}

export async function ensureWhatsappConfigRows(): Promise<void> {
  await db.prepare(`INSERT OR IGNORE INTO whatsapp_platform_configs (id) VALUES (1)`).run();
  await db.prepare(`INSERT OR IGNORE INTO whatsapp_ai_configs (id) VALUES (1)`).run();
}

export async function getResolvedWhatsappConfig(): Promise<ResolvedWhatsappConfig> {
  await ensureWhatsappConfigRows();
  const row = (await db
    .prepare(`SELECT * FROM whatsapp_platform_configs WHERE id = 1`)
    .get()) as Record<string, unknown> | undefined;

  const envPhone = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const envWaba = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() || '';
  const envAppId = process.env.WHATSAPP_APP_ID?.trim() || '';
  const envToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  const envSecret = process.env.WHATSAPP_APP_SECRET?.trim() || '';
  const envVerify = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() || '';
  const envVer = process.env.WHATSAPP_API_VERSION?.trim() || '';

  const dbPhone = String(row?.phone_number_id || '').trim();
  const dbWaba = String(row?.business_account_id || '').trim();
  const dbAppId = String(row?.meta_app_id || '').trim();
  const dbToken = row?.access_token_enc ? decryptInfraSecret(String(row.access_token_enc)) : '';
  const dbSecret = row?.app_secret_enc ? decryptInfraSecret(String(row.app_secret_enc)) : '';
  const dbVerify = row?.verify_token_enc ? decryptInfraSecret(String(row.verify_token_enc)) : '';
  const dbVer = String(row?.api_version || '').trim();

  const phoneNumberId = dbPhone || envPhone;
  const businessAccountId = dbWaba || envWaba;
  const metaAppId = dbAppId || envAppId;
  const accessToken = dbToken || envToken;
  const appSecret = dbSecret || envSecret;
  const verifyToken = dbVerify || envVerify;
  const apiVersion = /^v\d+\.\d+$/.test(dbVer)
    ? dbVer
    : /^v\d+\.\d+$/.test(envVer)
      ? envVer
      : DEFAULT_META_API_VERSION;

  const configured = Boolean(phoneNumberId && accessToken);
  const usedDb = Boolean(dbPhone || dbToken || dbWaba || dbSecret || dbVerify);
  const usedEnv = Boolean((!dbPhone && envPhone) || (!dbToken && envToken));
  const source: ResolvedWhatsappConfig['source'] = !configured
    ? 'UNCONFIGURED'
    : usedDb && usedEnv
      ? 'MIXED'
      : usedDb
        ? 'DB'
        : 'ENV';

  const enabledFlag = Number(row?.enabled ?? 0) === 1;

  return {
    configured,
    enabled: configured ? enabledFlag : false,
    source,
    phoneNumberId,
    businessAccountId,
    metaAppId,
    apiVersion,
    accessToken,
    appSecret,
    verifyToken,
    senderName: String(row?.sender_name || 'KRR GLOBAL').trim() || 'KRR GLOBAL',
    businessDisplayName: String(row?.business_display_name || 'KRR GLOBAL Academic Portal').trim(),
    webhookStatus: String(row?.webhook_status || 'NOT_VERIFIED'),
    connectionStatus: configured ? String(row?.connection_status || 'CONFIGURED') : 'AWAITING_CREDENTIALS',
    lastTestedAt: row?.last_tested_at ? String(row.last_tested_at) : null,
    lastWebhookAt: row?.last_webhook_at ? String(row.last_webhook_at) : null,
    lastError: String(row?.last_error || ''),
    retryMaxAttempts: Math.max(1, Math.min(10, Number(row?.retry_max_attempts ?? 3))),
    retryIntervalSeconds: Math.max(15, Math.min(3600, Number(row?.retry_interval_seconds ?? 120))),
    rateLimitPerMinute: Math.max(1, Math.min(600, Number(row?.rate_limit_per_minute ?? 30))),
    dailySchoolLimit: Math.max(1, Math.min(50000, Number(row?.daily_school_limit ?? 500))),
    updatedAt: row?.updated_at ? String(row.updated_at) : null,
  };
}

export async function getPublicSafeWhatsappPlatformConfig() {
  const cfg = await getResolvedWhatsappConfig();
  const row = (await db.prepare(`SELECT enabled FROM whatsapp_platform_configs WHERE id = 1`).get()) as
    | { enabled: number }
    | undefined;
  return {
    configured: cfg.configured,
    enabled: Number(row?.enabled ?? 0) === 1,
    source: cfg.source,
    phone_number_id: cfg.phoneNumberId,
    business_account_id: cfg.businessAccountId,
    meta_app_id: cfg.metaAppId,
    api_version: cfg.apiVersion,
    access_token_configured: Boolean(cfg.accessToken),
    access_token_masked: maskSecret(cfg.accessToken),
    app_secret_configured: Boolean(cfg.appSecret),
    app_secret_masked: maskSecret(cfg.appSecret),
    verify_token_configured: Boolean(cfg.verifyToken),
    verify_token_masked: maskSecret(cfg.verifyToken),
    sender_name: cfg.senderName,
    business_display_name: cfg.businessDisplayName,
    webhook_status: cfg.webhookStatus,
    connection_status: cfg.connectionStatus,
    last_tested_at: cfg.lastTestedAt,
    last_webhook_at: cfg.lastWebhookAt,
    last_error: cfg.lastError,
    retry_max_attempts: cfg.retryMaxAttempts,
    retry_interval_seconds: cfg.retryIntervalSeconds,
    rate_limit_per_minute: cfg.rateLimitPerMinute,
    daily_school_limit: cfg.dailySchoolLimit,
    updated_at: cfg.updatedAt,
  };
}

export async function saveWhatsappPlatformConfig(
  payload: Record<string, unknown>,
  actorUserId: number
): Promise<ReturnType<typeof getPublicSafeWhatsappPlatformConfig>> {
  await ensureWhatsappConfigRows();
  const prev = (await db.prepare(`SELECT * FROM whatsapp_platform_configs WHERE id = 1`).get()) as Record<
    string,
    unknown
  >;

  const keepOrEncrypt = (incoming: unknown, existingEnc: unknown, clearFlag?: unknown): string => {
    if (clearFlag === true) return '';
    if (typeof incoming !== 'string') return String(existingEnc || '');
    const trimmed = incoming.trim();
    if (!trimmed || trimmed.includes('••••')) return String(existingEnc || '');
    return encryptInfraSecret(trimmed);
  };

  const apiVersionRaw = String(payload.api_version ?? prev?.api_version ?? DEFAULT_META_API_VERSION).trim();
  const apiVersion = /^v\d+\.\d+$/.test(apiVersionRaw) ? apiVersionRaw : DEFAULT_META_API_VERSION;

  const clamp = (raw: unknown, fallback: number, min: number, max: number) => {
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };

  const nextPhoneId =
    payload.phone_number_id !== undefined
      ? String(payload.phone_number_id || '').trim()
      : String(prev?.phone_number_id || '');
  const nextTokenEnc = keepOrEncrypt(payload.access_token, prev?.access_token_enc, payload.clear_access_token);
  const nextSecretEnc = keepOrEncrypt(payload.app_secret, prev?.app_secret_enc, payload.clear_app_secret);
  const nextVerifyEnc = keepOrEncrypt(payload.verify_token, prev?.verify_token_enc, payload.clear_verify_token);
  const hasCreds = Boolean(
    (nextPhoneId || process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()) &&
      (nextTokenEnc || process.env.WHATSAPP_ACCESS_TOKEN?.trim())
  );

  await db
    .prepare(
      `UPDATE whatsapp_platform_configs SET
        enabled = ?,
        phone_number_id = ?,
        business_account_id = ?,
        meta_app_id = ?,
        api_version = ?,
        access_token_enc = ?,
        app_secret_enc = ?,
        verify_token_enc = ?,
        sender_name = ?,
        business_display_name = ?,
        connection_status = ?,
        retry_max_attempts = ?,
        retry_interval_seconds = ?,
        rate_limit_per_minute = ?,
        daily_school_limit = ?,
        updated_by = ?,
        updated_at = ?
       WHERE id = 1`
    )
    .run(
      payload.enabled !== undefined ? (payload.enabled ? 1 : 0) : Number(prev?.enabled ?? 0),
      nextPhoneId,
      payload.business_account_id !== undefined
        ? String(payload.business_account_id || '').trim()
        : String(prev?.business_account_id || ''),
      payload.meta_app_id !== undefined
        ? String(payload.meta_app_id || '').trim()
        : String(prev?.meta_app_id || ''),
      apiVersion,
      nextTokenEnc,
      nextSecretEnc,
      nextVerifyEnc,
      payload.sender_name !== undefined
        ? String(payload.sender_name || 'KRR GLOBAL').trim().slice(0, 100) || 'KRR GLOBAL'
        : String(prev?.sender_name || 'KRR GLOBAL'),
      payload.business_display_name !== undefined
        ? String(payload.business_display_name || '').trim().slice(0, 120)
        : String(prev?.business_display_name || 'KRR GLOBAL Academic Portal'),
      hasCreds ? (String(prev?.connection_status || '') === 'OPERATIONAL' ? 'OPERATIONAL' : 'CONFIGURED') : 'AWAITING_CREDENTIALS',
      clamp(payload.retry_max_attempts, Number(prev?.retry_max_attempts ?? 3), 1, 10),
      clamp(payload.retry_interval_seconds, Number(prev?.retry_interval_seconds ?? 120), 15, 3600),
      clamp(payload.rate_limit_per_minute, Number(prev?.rate_limit_per_minute ?? 30), 1, 600),
      clamp(payload.daily_school_limit, Number(prev?.daily_school_limit ?? 500), 1, 50000),
      actorUserId,
      new Date().toISOString()
    );

  return getPublicSafeWhatsappPlatformConfig();
}

export async function testWhatsappCloudConnection(): Promise<{
  status: 'OPERATIONAL' | 'AWAITING_CREDENTIALS' | 'CONNECTION_FAILED';
  detail: string;
  verifiedName?: string;
  displayPhoneNumber?: string;
  apiVersion: string;
}> {
  const cfg = await getResolvedWhatsappConfig();
  const nowIso = new Date().toISOString();

  if (!cfg.configured) {
    await db
      .prepare(
        `UPDATE whatsapp_platform_configs
         SET connection_status = 'AWAITING_CREDENTIALS', last_tested_at = ?, last_error = ?
         WHERE id = 1`
      )
      .run(nowIso, 'WhatsApp Phone Number ID or Access Token is not configured.');
    return {
      status: 'AWAITING_CREDENTIALS',
      detail: 'WhatsApp Phone Number ID or Access Token is awaiting configuration.',
      apiVersion: cfg.apiVersion,
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    let resp: Response;
    try {
      resp = await fetch(
        `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.phoneNumberId)}?fields=id,display_phone_number,verified_name,quality_rating`,
        {
          headers: { Authorization: `Bearer ${cfg.accessToken}` },
          signal: controller.signal,
        }
      );
    } finally {
      clearTimeout(timer);
    }

    const bodyText = await resp.text();
    if (!resp.ok) {
      const errDetail = `Meta Graph API HTTP ${resp.status}: ${bodyText.slice(0, 220)}`;
      await db
        .prepare(
          `UPDATE whatsapp_platform_configs
           SET connection_status = 'CONNECTION_FAILED', last_tested_at = ?, last_error = ?
           WHERE id = 1`
        )
        .run(nowIso, errDetail);
      return { status: 'CONNECTION_FAILED', detail: errDetail, apiVersion: cfg.apiVersion };
    }

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(bodyText) as Record<string, unknown>;
    } catch {
      // ignore
    }
    const detail = `Verified phone ${String(parsed.display_phone_number || cfg.phoneNumberId)} (${String(
      parsed.verified_name || cfg.businessDisplayName
    )}) via Meta Graph API ${cfg.apiVersion}.`;
    await db
      .prepare(
        `UPDATE whatsapp_platform_configs
         SET connection_status = 'OPERATIONAL', last_tested_at = ?, last_error = ''
         WHERE id = 1`
      )
      .run(nowIso);
    return {
      status: 'OPERATIONAL',
      detail,
      verifiedName: parsed.verified_name ? String(parsed.verified_name) : undefined,
      displayPhoneNumber: parsed.display_phone_number ? String(parsed.display_phone_number) : undefined,
      apiVersion: cfg.apiVersion,
    };
  } catch (err) {
    const errDetail = (err as Error).message || 'Meta Graph API connection failed.';
    await db
      .prepare(
        `UPDATE whatsapp_platform_configs
         SET connection_status = 'CONNECTION_FAILED', last_tested_at = ?, last_error = ?
         WHERE id = 1`
      )
      .run(nowIso, errDetail.slice(0, 260));
    return { status: 'CONNECTION_FAILED', detail: errDetail, apiVersion: cfg.apiVersion };
  }
}

export async function syncMetaTemplates(): Promise<{
  ok: boolean;
  synced: number;
  detail: string;
}> {
  const cfg = await getResolvedWhatsappConfig();
  if (!cfg.configured || !cfg.businessAccountId) {
    return {
      ok: false,
      synced: 0,
      detail: 'WhatsApp Access Token and Business Account ID (WABA ID) are required to sync templates from Meta.',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    let resp: Response;
    try {
      resp = await fetch(
        `https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(cfg.businessAccountId)}/message_templates?limit=100`,
        {
          headers: { Authorization: `Bearer ${cfg.accessToken}` },
          signal: controller.signal,
        }
      );
    } finally {
      clearTimeout(timer);
    }

    const txt = await resp.text();
    if (!resp.ok) {
      return { ok: false, synced: 0, detail: `Meta API HTTP ${resp.status}: ${txt.slice(0, 220)}` };
    }

    const json = JSON.parse(txt) as {
      data?: Array<{
        id: string;
        name: string;
        category: string;
        language: string;
        status: string;
        components?: Array<{ type: string; text?: string }>;
      }>;
    };
    const items = Array.isArray(json.data) ? json.data : [];
    const nowIso = new Date().toISOString();
    let synced = 0;

    for (const item of items) {
      const lang = String(item.language || 'en').slice(0, 10);
      const header = item.components?.find((c) => c.type === 'HEADER')?.text || '';
      const body = item.components?.find((c) => c.type === 'BODY')?.text || '';
      const footer = item.components?.find((c) => c.type === 'FOOTER')?.text || '';
      const statusRaw = String(item.status || 'PENDING').toUpperCase();
      const metaStatus = ['APPROVED', 'PENDING', 'REJECTED'].includes(statusRaw) ? statusRaw : 'PENDING';

      const existing = (await db
        .prepare(`SELECT id FROM whatsapp_templates WHERE school_id IS NULL AND name = ? AND language = ? LIMIT 1`)
        .get(item.name, lang)) as { id: number } | undefined;

      if (existing) {
        await db
          .prepare(
            `UPDATE whatsapp_templates
             SET meta_template_id = ?, meta_status = ?, category = ?, header_text = ?, body_text = ?, footer_text = ?,
                 synced_at = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(item.id, metaStatus, item.category || 'UTILITY', header, body || '(Meta template)', footer, nowIso, nowIso, existing.id);
      } else {
        await db
          .prepare(
            `INSERT INTO whatsapp_templates (
              school_id, name, category, language, header_text, body_text, footer_text,
              variables_json, meta_template_id, meta_status, is_active, synced_at
            ) VALUES (NULL, ?, ?, ?, ?, ?, ?, '[]', ?, ?, 1, ?)`
          )
          .run(item.name, item.category || 'UTILITY', lang, header, body || '(Meta template)', footer, item.id, metaStatus, nowIso);
      }
      synced += 1;
    }

    return {
      ok: true,
      synced,
      detail: `Synced ${synced} template(s) from Meta WhatsApp Business Account.`,
    };
  } catch (err) {
    return { ok: false, synced: 0, detail: (err as Error).message || 'Template sync failed.' };
  }
}

export function renderWhatsappTemplate(
  text: string,
  vars: Record<string, string | number | undefined | null>
): string {
  let out = String(text || '');
  for (const [key, val] of Object.entries(vars)) {
    const safeVal = val === undefined || val === null ? '' : String(val);
    out = out.split(`{{${key}}}`).join(safeVal);
    out = out.split(`{${key}}`).join(safeVal);
  }
  return out;
}

export async function getSchoolWhatsappConfig(schoolId: number) {
  const row = (await db
    .prepare(`SELECT * FROM whatsapp_school_configs WHERE school_id = ?`)
    .get(schoolId)) as Record<string, unknown> | undefined;
  const platformCfg = await getResolvedWhatsappConfig();
  return {
    school_id: schoolId,
    enabled: row ? Number(row.enabled) === 1 : true,
    allow_bulk: row ? Number(row.allow_bulk) === 1 : true,
    daily_limit: row ? Number(row.daily_limit) : Math.min(250, platformCfg.dailySchoolLimit),
    sender_label: row ? String(row.sender_label || '') : '',
    notification_rules: (() => {
      try {
        return row?.notification_rules_json ? JSON.parse(String(row.notification_rules_json)) : {};
      } catch {
        return {};
      }
    })() as Record<string, boolean>,
    updated_at: row?.updated_at ? String(row.updated_at) : null,
  };
}

export async function sendMetaCloudMessage(params: {
  cfg: ResolvedWhatsappConfig;
  toPhoneE164: string;
  messageType?: string;
  bodyText: string;
  templateName?: string;
  templateLanguage?: string;
  templateParameters?: string[];
  mediaUrl?: string;
  mediaMime?: string;
  mediaFilename?: string;
}): Promise<{
  ok: boolean;
  providerMessageId: string | null;
  errorCode: string;
  errorMessage: string;
  rawResponse: string;
  httpStatus: number;
}> {
  const toDigits = toMetaRecipientDigits(params.toPhoneE164);
  if (!toDigits) {
    return {
      ok: false,
      providerMessageId: null,
      errorCode: 'INVALID_PHONE',
      errorMessage: 'Recipient phone number is invalid for WhatsApp E.164 format.',
      rawResponse: '',
      httpStatus: 0,
    };
  }

  let payload: Record<string, unknown>;
  const mType = String(params.messageType || 'TEXT').toUpperCase();

  if (mType === 'TEMPLATE' && params.templateName) {
    const components: Array<Record<string, unknown>> = [];
    if (params.templateParameters && params.templateParameters.length > 0) {
      components.push({
        type: 'body',
        parameters: params.templateParameters.map((p) => ({ type: 'text', text: String(p).slice(0, 1024) })),
      });
    }
    payload = {
      messaging_product: 'whatsapp',
      to: toDigits,
      type: 'template',
      template: {
        name: params.templateName,
        language: { code: params.templateLanguage || 'en' },
        ...(components.length > 0 ? { components } : {}),
      },
    };
  } else if ((mType === 'DOCUMENT' || (params.mediaUrl && params.mediaMime === 'application/pdf')) && params.mediaUrl) {
    payload = {
      messaging_product: 'whatsapp',
      to: toDigits,
      type: 'document',
      document: {
        link: params.mediaUrl,
        caption: params.bodyText.slice(0, 1024),
        filename: params.mediaFilename || 'document.pdf',
      },
    };
  } else if ((mType === 'IMAGE' || (params.mediaUrl && String(params.mediaMime || '').startsWith('image/'))) && params.mediaUrl) {
    payload = {
      messaging_product: 'whatsapp',
      to: toDigits,
      type: 'image',
      image: {
        link: params.mediaUrl,
        caption: params.bodyText.slice(0, 1024),
      },
    };
  } else {
    payload = {
      messaging_product: 'whatsapp',
      to: toDigits,
      type: 'text',
      text: {
        preview_url: false,
        body: params.bodyText.slice(0, 4096),
      },
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    let resp: Response;
    try {
      resp = await fetch(
        `https://graph.facebook.com/${params.cfg.apiVersion}/${encodeURIComponent(params.cfg.phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${params.cfg.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        }
      );
    } finally {
      clearTimeout(timer);
    }

    const rawText = await resp.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      // keep rawText
    }

    if (!resp.ok) {
      const errObj = (parsed.error || {}) as Record<string, unknown>;
      return {
        ok: false,
        providerMessageId: null,
        errorCode: String(errObj.code || resp.status),
        errorMessage: String(errObj.message || rawText.slice(0, 260)),
        rawResponse: rawText.slice(0, 1000),
        httpStatus: resp.status,
      };
    }

    const msgs = Array.isArray(parsed.messages) ? (parsed.messages as Array<{ id?: string }>) : [];
    const providerId = msgs[0]?.id ? String(msgs[0].id) : null;
    return {
      ok: true,
      providerMessageId: providerId,
      errorCode: '',
      errorMessage: '',
      rawResponse: rawText.slice(0, 1000),
      httpStatus: resp.status,
    };
  } catch (err) {
    return {
      ok: false,
      providerMessageId: null,
      errorCode: 'NETWORK_ERROR',
      errorMessage: (err as Error).message || 'Network failure contacting Meta Graph API.',
      rawResponse: '',
      httpStatus: 0,
    };
  }
}

export async function isPhoneOptedOut(phoneE164: string, schoolId: number | null): Promise<{ optedOut: boolean; reason: string }> {
  try {
    const rows = (await db
      .prepare(
        `SELECT school_id, opted_in, opt_out_reason
         FROM whatsapp_consents
         WHERE phone_e164 = ? AND (school_id IS NULL OR school_id = ?)
         ORDER BY CASE WHEN school_id IS NULL THEN 1 ELSE 0 END ASC`
      )
      .all(phoneE164, schoolId ?? 0)) as Array<{ school_id: number | null; opted_in: number; opt_out_reason: string }>;

    const optOut = rows.find((r) => Number(r.opted_in) === 0);
    if (optOut) {
      return { optedOut: true, reason: optOut.opt_out_reason || 'Recipient opted out of WhatsApp messages' };
    }
  } catch {
    // non-fatal
  }
  return { optedOut: false, reason: '' };
}

export async function setWhatsappConsent(params: {
  schoolId: number | null;
  phone: string;
  userId?: number | null;
  role?: string;
  optedIn: boolean;
  reason?: string;
  source?: string;
}): Promise<string> {
  const phoneE164 = normalizePhoneE164(params.phone);
  if (!phoneE164) throw new Error('Invalid phone number for WhatsApp consent record.');
  const nowIso = new Date().toISOString();

  const existing = (
    params.schoolId === null
      ? await db
          .prepare(`SELECT id, role FROM whatsapp_consents WHERE phone_e164 = ? AND school_id IS NULL LIMIT 1`)
          .get(phoneE164)
      : await db
          .prepare(`SELECT id, role FROM whatsapp_consents WHERE phone_e164 = ? AND school_id = ? LIMIT 1`)
          .get(phoneE164, params.schoolId)
  ) as { id: number; role: string } | undefined;

  if (existing) {
    await db
      .prepare(
        `UPDATE whatsapp_consents
         SET opted_in = ?, opt_out_reason = ?, source = ?, user_id = COALESCE(?, user_id),
             role = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        params.optedIn ? 1 : 0,
        params.reason || '',
        params.source || 'ADMIN',
        params.userId ?? null,
        params.role || existing.role || '',
        nowIso,
        existing.id
      );
  } else {
    await db
      .prepare(
        `INSERT INTO whatsapp_consents (school_id, phone_e164, user_id, role, opted_in, opt_out_reason, source, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.schoolId,
        phoneE164,
        params.userId ?? null,
        params.role || '',
        params.optedIn ? 1 : 0,
        params.reason || '',
        params.source || 'ADMIN',
        nowIso
      );
  }

  // Keep parents.whatsapp_opt_in aligned when phone matches
  if (params.schoolId) {
    await db
      .prepare(
        `UPDATE parents SET whatsapp_opt_in = ?
         WHERE school_id = ? AND (whatsapp_number = ? OR phone = ? OR whatsapp_number = ?)`
      )
      .run(params.optedIn ? 1 : 0, params.schoolId, phoneE164, phoneE164, phoneE164.replace(/^\+/, ''));
  }

  return phoneE164;
}

export async function resolveCampaignRecipients(params: {
  schoolId: number | null;
  target: WhatsappTargetSpec;
}): Promise<ResolvedRecipient[]> {
  const { schoolId } = params;
  let target: WhatsappTargetSpec = { ...params.target };

  // Expand saved custom groups strictly scoped to schoolId
  if (schoolId && Array.isArray(target.group_ids) && target.group_ids.length > 0) {
    for (const gid of target.group_ids) {
      const grp = (await db
        .prepare(
          `SELECT member_filter_json, manual_recipients_json
           FROM whatsapp_recipient_groups WHERE id = ? AND school_id = ?`
        )
        .get(Number(gid), schoolId)) as
        | { member_filter_json: string; manual_recipients_json: string }
        | undefined;
      if (!grp) continue;
      try {
        const filter = JSON.parse(grp.member_filter_json || '{}') as WhatsappTargetSpec;
        target.all_parents = target.all_parents || filter.all_parents;
        target.all_students = target.all_students || filter.all_students;
        target.all_staff = target.all_staff || filter.all_staff;
        target.all_eligible = target.all_eligible || filter.all_eligible;
        target.roles = Array.from(new Set([...(target.roles || []), ...(filter.roles || [])]));
        target.department_ids = Array.from(new Set([...(target.department_ids || []), ...(filter.department_ids || [])]));
        target.class_ids = Array.from(new Set([...(target.class_ids || []), ...(filter.class_ids || [])]));
        target.user_ids = Array.from(new Set([...(target.user_ids || []), ...(filter.user_ids || [])]));
      } catch {
        // ignore invalid json
      }
      try {
        const manual = JSON.parse(grp.manual_recipients_json || '[]') as Array<{ phone: string; name?: string; role?: string }>;
        target.manual_phones = [...(target.manual_phones || []), ...manual];
      } catch {
        // ignore
      }
    }
  }

  let schoolName = 'KRR GLOBAL';
  if (schoolId) {
    const sc = (await db.prepare(`SELECT name FROM schools WHERE id = ?`).get(schoolId)) as { name: string } | undefined;
    if (sc?.name) schoolName = sc.name;
  }

  const byPhone = new Map<string, ResolvedRecipient>();
  const addCandidate = async (cand: {
    rawPhone: string;
    name: string;
    role: string;
    userId: number | null;
    schoolId: number | null;
    source: string;
    explicitOptIn?: boolean;
    schoolName?: string;
  }) => {
    const phone = normalizePhoneE164(cand.rawPhone);
    if (!phone) return;
    if (byPhone.has(phone)) return;
    const consent = await isPhoneOptedOut(phone, cand.schoolId);
    const optedIn = cand.explicitOptIn === false ? false : !consent.optedOut;
    byPhone.set(phone, {
      phone,
      name: cand.name || 'Member',
      role: cand.role || 'member',
      userId: cand.userId,
      schoolId: cand.schoolId,
      optedIn,
      optOutReason:
        cand.explicitOptIn === false
          ? 'Opted out in parent communication preferences'
          : consent.optedOut
            ? consent.reason
            : undefined,
      schoolName: cand.schoolName || schoolName,
      source: cand.source,
    });
  };

  // Users table (covers staff, teachers, principals, bursars, secretaries, security, exam officers, school_owners, custom roles, students, parents)
  const schoolClause = schoolId ? `u.school_id = ? AND u.is_active = 1` : `u.is_active = 1`;
  const baseParams: unknown[] = schoolId ? [schoolId] : [];

  if (target.all_eligible) {
    const users = (await db
      .prepare(
        `SELECT u.id, u.school_id, u.full_name, u.phone, u.role, sc.name AS school_name
         FROM users u LEFT JOIN schools sc ON sc.id = u.school_id
         WHERE ${schoolClause} AND COALESCE(u.phone, '') != ''`
      )
      .all(...baseParams)) as Array<Record<string, unknown>>;
    for (const u of users) {
      await addCandidate({
        rawPhone: String(u.phone || ''),
        name: String(u.full_name || ''),
        role: String(u.role || ''),
        userId: Number(u.id),
        schoolId: u.school_id ? Number(u.school_id) : null,
        schoolName: u.school_name ? String(u.school_name) : schoolName,
        source: 'ALL_ELIGIBLE',
      });
    }
  }

  if (target.all_staff) {
    const staffUsers = (await db
      .prepare(
        `SELECT u.id, u.school_id, u.full_name, u.phone, u.role, sc.name AS school_name
         FROM users u LEFT JOIN schools sc ON sc.id = u.school_id
         WHERE ${schoolClause} AND u.role NOT IN ('parent', 'student') AND COALESCE(u.phone, '') != ''`
      )
      .all(...baseParams)) as Array<Record<string, unknown>>;
    for (const u of staffUsers) {
      await addCandidate({
        rawPhone: String(u.phone || ''),
        name: String(u.full_name || ''),
        role: String(u.role || ''),
        userId: Number(u.id),
        schoolId: u.school_id ? Number(u.school_id) : null,
        schoolName: u.school_name ? String(u.school_name) : schoolName,
        source: 'ALL_STAFF',
      });
    }
  }

  if (target.all_parents || target.all_eligible) {
    const parents = (await db
      .prepare(
        `SELECT p.id, p.school_id, p.user_id, p.full_name, p.phone, p.whatsapp_number, p.whatsapp_opt_in, sc.name AS school_name
         FROM parents p LEFT JOIN schools sc ON sc.id = p.school_id
         WHERE ${schoolId ? 'p.school_id = ?' : '1=1'}
           AND (COALESCE(p.whatsapp_number, '') != '' OR COALESCE(p.phone, '') != '')`
      )
      .all(...(schoolId ? [schoolId] : []))) as Array<Record<string, unknown>>;
    for (const p of parents) {
      await addCandidate({
        rawPhone: String(p.whatsapp_number || p.phone || ''),
        name: String(p.full_name || 'Parent'),
        role: 'parent',
        userId: p.user_id ? Number(p.user_id) : null,
        schoolId: p.school_id ? Number(p.school_id) : null,
        schoolName: p.school_name ? String(p.school_name) : schoolName,
        explicitOptIn: Number(p.whatsapp_opt_in ?? 1) === 1,
        source: 'ALL_PARENTS',
      });
    }
  }

  if (target.all_students) {
    const students = (await db
      .prepare(
        `SELECT u.id, u.school_id, u.full_name, u.phone, u.role, sc.name AS school_name
         FROM users u LEFT JOIN schools sc ON sc.id = u.school_id
         WHERE ${schoolClause} AND u.role = 'student' AND COALESCE(u.phone, '') != ''`
      )
      .all(...baseParams)) as Array<Record<string, unknown>>;
    for (const u of students) {
      await addCandidate({
        rawPhone: String(u.phone || ''),
        name: String(u.full_name || 'Student'),
        role: 'student',
        userId: Number(u.id),
        schoolId: u.school_id ? Number(u.school_id) : null,
        schoolName: u.school_name ? String(u.school_name) : schoolName,
        source: 'ALL_STUDENTS',
      });
    }
  }

  if (Array.isArray(target.roles) && target.roles.length > 0) {
    const cleanRoles = target.roles.map((r) => String(r || '').trim()).filter(Boolean);
    if (cleanRoles.length > 0) {
      const ph = cleanRoles.map(() => '?').join(',');
      const roleUsers = (await db
        .prepare(
          `SELECT u.id, u.school_id, u.full_name, u.phone, u.role, sc.name AS school_name
           FROM users u LEFT JOIN schools sc ON sc.id = u.school_id
           WHERE ${schoolClause} AND u.role IN (${ph}) AND COALESCE(u.phone, '') != ''`
        )
        .all(...baseParams, ...cleanRoles)) as Array<Record<string, unknown>>;
      for (const u of roleUsers) {
        await addCandidate({
          rawPhone: String(u.phone || ''),
          name: String(u.full_name || ''),
          role: String(u.role || ''),
          userId: Number(u.id),
          schoolId: u.school_id ? Number(u.school_id) : null,
          schoolName: u.school_name ? String(u.school_name) : schoolName,
          source: `ROLE:${u.role}`,
        });
      }
      // Also match custom RBAC assignments
      const rbacUsers = (await db
        .prepare(
          `SELECT DISTINCT u.id, u.school_id, u.full_name, u.phone, r.code AS assigned_role, sc.name AS school_name
           FROM user_role_assignments ura
           JOIN rbac_roles r ON r.id = ura.role_id
           JOIN users u ON u.id = ura.user_id
           LEFT JOIN schools sc ON sc.id = u.school_id
           WHERE ${schoolClause} AND r.code IN (${ph}) AND COALESCE(u.phone, '') != ''`
        )
        .all(...baseParams, ...cleanRoles)) as Array<Record<string, unknown>>;
      for (const u of rbacUsers) {
        await addCandidate({
          rawPhone: String(u.phone || ''),
          name: String(u.full_name || ''),
          role: String(u.assigned_role || ''),
          userId: Number(u.id),
          schoolId: u.school_id ? Number(u.school_id) : null,
          schoolName: u.school_name ? String(u.school_name) : schoolName,
          source: `RBAC_ROLE:${u.assigned_role}`,
        });
      }
    }
  }

  if (Array.isArray(target.department_ids) && target.department_ids.length > 0) {
    const ids = target.department_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length > 0) {
      const ph = ids.map(() => '?').join(',');
      const deptUsers = (await db
        .prepare(
          `SELECT u.id, u.school_id, u.full_name, u.phone, u.role, sc.name AS school_name
           FROM users u LEFT JOIN schools sc ON sc.id = u.school_id
           WHERE ${schoolClause} AND u.department_id IN (${ph}) AND COALESCE(u.phone, '') != ''`
        )
        .all(...baseParams, ...ids)) as Array<Record<string, unknown>>;
      for (const u of deptUsers) {
        await addCandidate({
          rawPhone: String(u.phone || ''),
          name: String(u.full_name || ''),
          role: String(u.role || ''),
          userId: Number(u.id),
          schoolId: u.school_id ? Number(u.school_id) : null,
          schoolName: u.school_name ? String(u.school_name) : schoolName,
          source: 'DEPARTMENT',
        });
      }
    }
  }

  if (Array.isArray(target.class_ids) && target.class_ids.length > 0) {
    const ids = target.class_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length > 0) {
      const ph = ids.map(() => '?').join(',');
      const clsParents = (await db
        .prepare(
          `SELECT DISTINCT p.id, p.school_id, p.user_id, p.full_name, p.phone, p.whatsapp_number, p.whatsapp_opt_in, sc.name AS school_name
           FROM students st
           JOIN parents p ON p.id = st.parent_id
           LEFT JOIN schools sc ON sc.id = p.school_id
           WHERE ${schoolId ? 'st.school_id = ? AND' : ''} st.class_id IN (${ph})
             AND (COALESCE(p.whatsapp_number, '') != '' OR COALESCE(p.phone, '') != '')`
        )
        .all(...(schoolId ? [schoolId, ...ids] : ids))) as Array<Record<string, unknown>>;
      for (const p of clsParents) {
        await addCandidate({
          rawPhone: String(p.whatsapp_number || p.phone || ''),
          name: String(p.full_name || 'Parent'),
          role: 'parent',
          userId: p.user_id ? Number(p.user_id) : null,
          schoolId: p.school_id ? Number(p.school_id) : null,
          schoolName: p.school_name ? String(p.school_name) : schoolName,
          explicitOptIn: Number(p.whatsapp_opt_in ?? 1) === 1,
          source: 'CLASS_PARENTS',
        });
      }
      const clsStudents = (await db
        .prepare(
          `SELECT DISTINCT u.id, u.school_id, u.full_name, u.phone, u.role, sc.name AS school_name
           FROM students st
           JOIN users u ON u.id = st.user_id
           LEFT JOIN schools sc ON sc.id = u.school_id
           WHERE ${schoolId ? 'st.school_id = ? AND' : ''} st.class_id IN (${ph})
             AND COALESCE(u.phone, '') != ''`
        )
        .all(...(schoolId ? [schoolId, ...ids] : ids))) as Array<Record<string, unknown>>;
      for (const u of clsStudents) {
        await addCandidate({
          rawPhone: String(u.phone || ''),
          name: String(u.full_name || 'Student'),
          role: 'student',
          userId: Number(u.id),
          schoolId: u.school_id ? Number(u.school_id) : null,
          schoolName: u.school_name ? String(u.school_name) : schoolName,
          source: 'CLASS_STUDENTS',
        });
      }
    }
  }

  if (Array.isArray(target.user_ids) && target.user_ids.length > 0) {
    const ids = target.user_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length > 0) {
      const ph = ids.map(() => '?').join(',');
      const users = (await db
        .prepare(
          `SELECT u.id, u.school_id, u.full_name, u.phone, u.role, sc.name AS school_name
           FROM users u LEFT JOIN schools sc ON sc.id = u.school_id
           WHERE ${schoolClause} AND u.id IN (${ph}) AND COALESCE(u.phone, '') != ''`
        )
        .all(...baseParams, ...ids)) as Array<Record<string, unknown>>;
      for (const u of users) {
        await addCandidate({
          rawPhone: String(u.phone || ''),
          name: String(u.full_name || ''),
          role: String(u.role || ''),
          userId: Number(u.id),
          schoolId: u.school_id ? Number(u.school_id) : null,
          schoolName: u.school_name ? String(u.school_name) : schoolName,
          source: 'INDIVIDUAL_USER',
        });
      }
    }
  }

  if (Array.isArray(target.manual_phones)) {
    for (const m of target.manual_phones) {
      await addCandidate({
        rawPhone: String(m.phone || ''),
        name: String(m.name || 'Recipient'),
        role: String(m.role || 'external'),
        userId: null,
        schoolId,
        schoolName,
        source: 'MANUAL',
      });
    }
  }

  return Array.from(byPhone.values());
}

export async function refreshCampaignCounters(campaignId: number): Promise<void> {
  const stats = (await db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status IN ('SENT', 'ACCEPTED', 'DELIVERED', 'READ') THEN 1 ELSE 0 END) AS sent_cnt,
              SUM(CASE WHEN status IN ('DELIVERED', 'READ') THEN 1 ELSE 0 END) AS deliv_cnt,
              SUM(CASE WHEN status = 'READ' THEN 1 ELSE 0 END) AS read_cnt,
              SUM(CASE WHEN status IN ('FAILED', 'QUEUED_NO_WHATSAPP') THEN 1 ELSE 0 END) AS fail_cnt,
              SUM(CASE WHEN status = 'SKIPPED_OPT_OUT' THEN 1 ELSE 0 END) AS skip_cnt,
              SUM(CASE WHEN status IN ('QUEUED', 'SCHEDULED', 'PROCESSING') THEN 1 ELSE 0 END) AS pending_cnt,
              SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancel_cnt
       FROM whatsapp_messages WHERE campaign_id = ?`
    )
    .get(campaignId)) as Record<string, unknown> | undefined;

  if (!stats) return;
  const total = Number(stats.total ?? 0);
  const sent = Number(stats.sent_cnt ?? 0);
  const delivered = Number(stats.deliv_cnt ?? 0);
  const read = Number(stats.read_cnt ?? 0);
  const failed = Number(stats.fail_cnt ?? 0);
  const skipped = Number(stats.skip_cnt ?? 0);
  const pending = Number(stats.pending_cnt ?? 0);
  const cancelled = Number(stats.cancel_cnt ?? 0);

  let status = 'COMPLETED';
  if (total === 0) status = 'COMPLETED';
  else if (cancelled === total) status = 'CANCELLED';
  else if (pending > 0) status = sent > 0 || failed > 0 ? 'PROCESSING' : 'SCHEDULED';
  else if (failed > 0 && sent > 0) status = 'PARTIAL';
  else if (failed > 0 && sent === 0) status = 'FAILED';

  await db
    .prepare(
      `UPDATE whatsapp_campaigns
       SET status = ?, total_recipients = ?, sent_count = ?, delivered_count = ?,
           read_count = ?, failed_count = ?, skipped_count = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(status, total, sent, delivered, read, failed, skipped, new Date().toISOString(), campaignId);
}

export async function enqueueWhatsappCampaign(params: {
  schoolId: number | null;
  createdBy: number;
  title: string;
  category: string;
  messageBody: string;
  target: WhatsappTargetSpec;
  templateId?: number | null;
  mediaFileUuid?: string;
  mediaUrl?: string;
  mediaFilename?: string;
  mediaMime?: string;
  scheduledAt?: string | null;
  portalUrl?: string;
}): Promise<{
  campaignId: number;
  total: number;
  queued: number;
  skippedOptOut: number;
  status: string;
}> {
  const cfg = await getResolvedWhatsappConfig();
  if (params.schoolId) {
    const schoolCfg = await getSchoolWhatsappConfig(params.schoolId);
    if (!schoolCfg.enabled) {
      throw new Error('WhatsApp messaging is disabled for this school by administrator policy.');
    }
    const recipientsCheck = await resolveCampaignRecipients({ schoolId: params.schoolId, target: params.target });
    if (recipientsCheck.length > 1 && !schoolCfg.allow_bulk) {
      throw new Error('Bulk WhatsApp messaging is disabled for this school.');
    }
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const todayRow = (await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM whatsapp_messages
         WHERE school_id = ? AND direction = 'OUTBOUND' AND created_at >= ? AND status NOT IN ('CANCELLED', 'SKIPPED_OPT_OUT')`
      )
      .get(params.schoolId, `${todayPrefix} 00:00:00`)) as { cnt: number } | undefined;
    const usedToday = Number(todayRow?.cnt ?? 0);
    const maxLimit = Math.min(schoolCfg.daily_limit, cfg.dailySchoolLimit);
    if (usedToday + recipientsCheck.filter((r) => r.optedIn).length > maxLimit) {
      throw new Error(
        `Daily school WhatsApp limit exceeded (${usedToday}/${maxLimit} already used today). Reduce recipients or contact Platform Super Admin.`
      );
    }
  }

  const recipients = await resolveCampaignRecipients({ schoolId: params.schoolId, target: params.target });
  if (recipients.length === 0) {
    throw new Error('No eligible recipients with valid WhatsApp phone numbers matched your selection.');
  }

  let tpl: { id: number; name: string; body_text: string; language: string; meta_status: string } | undefined;
  if (params.templateId) {
    tpl = (await db
      .prepare(`SELECT id, name, body_text, language, meta_status FROM whatsapp_templates WHERE id = ?`)
      .get(params.templateId)) as typeof tpl;
  }

  const isScheduled = Boolean(params.scheduledAt && Date.parse(params.scheduledAt) > Date.now() + 30_000);
  const normalizedScheduled = isScheduled ? new Date(params.scheduledAt!).toISOString() : null;
  const initialCampaignStatus = isScheduled ? 'SCHEDULED' : 'PROCESSING';
  const nowIso = new Date().toISOString();

  const mediaType = params.mediaUrl
    ? String(params.mediaMime || '').startsWith('image/')
      ? 'IMAGE'
      : 'DOCUMENT'
    : tpl && tpl.meta_status === 'APPROVED'
      ? 'TEMPLATE'
      : 'TEXT';

  const campIns = await db
    .prepare(
      `INSERT INTO whatsapp_campaigns (
        school_id, created_by, title, category, notification_type, targeting_json,
        message_body, template_id, media_file_uuid, media_url, media_filename, media_mime,
        scheduled_at, status, total_recipients, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.schoolId,
      params.createdBy,
      params.title.slice(0, 180),
      params.category.slice(0, 60),
      mediaType,
      JSON.stringify(params.target),
      params.messageBody,
      tpl?.id ?? null,
      params.mediaFileUuid || '',
      params.mediaUrl || '',
      params.mediaFilename || '',
      params.mediaMime || '',
      normalizedScheduled,
      initialCampaignStatus,
      recipients.length,
      nowIso,
      nowIso
    );

  const campaignId = Number(campIns.lastInsertRowid);
  let queued = 0;
  let skippedOptOut = 0;
  const portalUrl = params.portalUrl || process.env.APP_URL || 'https://krrglobal.online';

  for (const r of recipients) {
    const renderedBody = renderWhatsappTemplate(params.messageBody || tpl?.body_text || '', {
      name: r.name,
      school_name: r.schoolName || 'KRR GLOBAL',
      portal_url: portalUrl,
      message: params.messageBody,
    });
    const idemKey = `camp:${campaignId}:${r.phone}`;
    if (!r.optedIn) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO whatsapp_messages (
            campaign_id, school_id, recipient_user_id, recipient_role, recipient_name, recipient_phone,
            direction, sender_kind, category, template_id, template_name, message_type,
            body_text, media_file_uuid, media_url, media_mime, media_filename,
            idempotency_key, status, max_attempts, error_message, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'OUTBOUND', 'CAMPAIGN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SKIPPED_OPT_OUT', 1, ?, ?, ?)`
        )
        .run(
          campaignId,
          r.schoolId ?? params.schoolId,
          r.userId,
          r.role,
          r.name,
          r.phone,
          params.category,
          tpl?.id ?? null,
          tpl?.name || '',
          mediaType,
          renderedBody,
          params.mediaFileUuid || '',
          params.mediaUrl || '',
          params.mediaMime || '',
          params.mediaFilename || '',
          idemKey,
          r.optOutReason || 'Opted out',
          nowIso,
          nowIso
        );
      skippedOptOut += 1;
      continue;
    }

    await db
      .prepare(
        `INSERT OR IGNORE INTO whatsapp_messages (
          campaign_id, school_id, recipient_user_id, recipient_role, recipient_name, recipient_phone,
          direction, sender_kind, category, template_id, template_name, message_type,
          body_text, media_file_uuid, media_url, media_mime, media_filename,
          idempotency_key, status, attempts, max_attempts, next_attempt_at, scheduled_at,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'OUTBOUND', 'CAMPAIGN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
      )
      .run(
        campaignId,
        r.schoolId ?? params.schoolId,
        r.userId,
        r.role,
        r.name,
        r.phone,
        params.category,
        tpl?.id ?? null,
        tpl?.name || '',
        mediaType,
        renderedBody,
        params.mediaFileUuid || '',
        params.mediaUrl || '',
        params.mediaMime || '',
        params.mediaFilename || '',
        idemKey,
        isScheduled ? 'SCHEDULED' : 'QUEUED',
        cfg.retryMaxAttempts,
        normalizedScheduled || nowIso,
        normalizedScheduled,
        nowIso,
        nowIso
      );
    queued += 1;
  }

  await refreshCampaignCounters(campaignId);

  return {
    campaignId,
    total: recipients.length,
    queued,
    skippedOptOut,
    status: initialCampaignStatus,
  };
}

export async function enqueueSingleWhatsappMessage(params: {
  schoolId: number | null;
  conversationId?: number | null;
  recipientUserId?: number | null;
  recipientRole?: string;
  recipientName?: string;
  toPhone: string;
  senderKind?: 'SYSTEM' | 'AI' | 'HUMAN' | 'TEST';
  category?: string;
  bodyText: string;
  templateId?: number | null;
  templateName?: string;
  messageType?: string;
  idempotencyKey?: string;
  skipConsentCheck?: boolean;
}): Promise<{ id: number; status: string; phone: string }> {
  const phone = normalizePhoneE164(params.toPhone);
  if (!phone) {
    throw new Error('Invalid recipient WhatsApp phone number.');
  }
  const cfg = await getResolvedWhatsappConfig();
  const nowIso = new Date().toISOString();

  if (!params.skipConsentCheck) {
    const optOut = await isPhoneOptedOut(phone, params.schoolId);
    if (optOut.optedOut) {
      const ins = await db
        .prepare(
          `INSERT INTO whatsapp_messages (
            school_id, conversation_id, recipient_user_id, recipient_role, recipient_name, recipient_phone,
            direction, sender_kind, category, template_id, template_name, message_type,
            body_text, idempotency_key, status, max_attempts, error_message, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'OUTBOUND', ?, ?, ?, ?, ?, ?, ?, 'SKIPPED_OPT_OUT', 1, ?, ?, ?)`
        )
        .run(
          params.schoolId,
          params.conversationId ?? null,
          params.recipientUserId ?? null,
          params.recipientRole || '',
          params.recipientName || '',
          phone,
          params.senderKind || 'SYSTEM',
          params.category || 'GENERAL',
          params.templateId ?? null,
          params.templateName || '',
          params.messageType || 'TEXT',
          params.bodyText,
          params.idempotencyKey || `single:${crypto.randomUUID()}`,
          optOut.reason,
          nowIso,
          nowIso
        );
      return { id: Number(ins.lastInsertRowid), status: 'SKIPPED_OPT_OUT', phone };
    }
  }

  const idemKey = params.idempotencyKey || `single:${crypto.randomUUID()}`;
  const ins = await db
    .prepare(
      `INSERT INTO whatsapp_messages (
        school_id, conversation_id, recipient_user_id, recipient_role, recipient_name, recipient_phone,
        direction, sender_kind, category, template_id, template_name, message_type,
        body_text, idempotency_key, status, attempts, max_attempts, next_attempt_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'OUTBOUND', ?, ?, ?, ?, ?, ?, ?, 'QUEUED', 0, ?, ?, ?, ?)
      ON CONFLICT (idempotency_key) DO NOTHING`
    )
    .run(
      params.schoolId,
      params.conversationId ?? null,
      params.recipientUserId ?? null,
      params.recipientRole || '',
      params.recipientName || '',
      phone,
      params.senderKind || 'SYSTEM',
      params.category || 'GENERAL',
      params.templateId ?? null,
      params.templateName || '',
      params.messageType || 'TEXT',
      params.bodyText,
      idemKey,
      cfg.retryMaxAttempts,
      nowIso,
      nowIso,
      nowIso
    );

  return { id: Number(ins.lastInsertRowid), status: 'QUEUED', phone };
}

export async function cancelWhatsappCampaign(campaignId: number, schoolId: number | null): Promise<{ cancelledMessages: number }> {
  const camp = (await db
    .prepare(`SELECT id, school_id FROM whatsapp_campaigns WHERE id = ?`)
    .get(campaignId)) as { id: number; school_id: number | null } | undefined;
  if (!camp) {
    throw Object.assign(new Error('Campaign not found.'), { status: 404 });
  }
  if (schoolId !== null && camp.school_id !== schoolId) {
    throw Object.assign(new Error('Cross-tenant access denied.'), { status: 403 });
  }
  const nowIso = new Date().toISOString();
  const upd = await db
    .prepare(
      `UPDATE whatsapp_messages
       SET status = 'CANCELLED', error_message = 'Cancelled prior to dispatch', updated_at = ?
       WHERE campaign_id = ? AND status IN ('QUEUED', 'SCHEDULED')`
    )
    .run(nowIso, campaignId);
  await refreshCampaignCounters(campaignId);
  return { cancelledMessages: Number(upd.changes ?? 0) };
}

export async function processWhatsappQueueBatch(limit = 20): Promise<{
  processed: number;
  sent: number;
  failed: number;
  requeued: number;
  skipped: number;
}> {
  const cfg = await getResolvedWhatsappConfig();
  const nowIso = new Date().toISOString();
  const effectiveLimit = Math.max(1, Math.min(limit, cfg.rateLimitPerMinute));

  const dueRows = (await db
    .prepare(
      `SELECT id, campaign_id, school_id, recipient_phone, recipient_name, sender_kind, category,
              template_id, template_name, message_type, body_text, media_url, media_mime, media_filename,
              attempts, max_attempts
       FROM whatsapp_messages
       WHERE direction = 'OUTBOUND'
         AND status IN ('QUEUED', 'SCHEDULED')
         AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
       ORDER BY id ASC
       LIMIT ?`
    )
    .all(nowIso, effectiveLimit)) as Array<{
    id: number;
    campaign_id: number | null;
    school_id: number | null;
    recipient_phone: string;
    recipient_name: string;
    sender_kind: string;
    category: string;
    template_id: number | null;
    template_name: string;
    message_type: string;
    body_text: string;
    media_url: string;
    media_mime: string;
    media_filename: string;
    attempts: number;
    max_attempts: number;
  }>;

  let processed = 0;
  let sent = 0;
  let failed = 0;
  let requeued = 0;
  let skipped = 0;
  const touchedCampaigns = new Set<number>();

  for (const row of dueRows) {
    // Claim row atomically
    const claim = await db
      .prepare(
        `UPDATE whatsapp_messages
         SET status = 'PROCESSING', attempts = attempts + 1, updated_at = ?
         WHERE id = ? AND status IN ('QUEUED', 'SCHEDULED')`
      )
      .run(new Date().toISOString(), row.id);
    if (!claim.changes) continue;

    processed += 1;
    if (row.campaign_id) touchedCampaigns.add(row.campaign_id);

    // Re-check opt-out immediately before send (skip only for explicit admin connection tests)
    if (row.sender_kind !== 'TEST') {
      const optOut = await isPhoneOptedOut(row.recipient_phone, row.school_id);
      if (optOut.optedOut) {
        await db
          .prepare(
            `UPDATE whatsapp_messages
             SET status = 'SKIPPED_OPT_OUT', error_message = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(optOut.reason, new Date().toISOString(), row.id);
        skipped += 1;
        continue;
      }
    }

    if (!cfg.configured || !cfg.enabled) {
      const reason = !cfg.configured
        ? 'WhatsApp Cloud API credentials are awaiting configuration.'
        : 'WhatsApp Cloud API integration is currently disabled by Super Administrator.';
      await db
        .prepare(
          `UPDATE whatsapp_messages
           SET status = 'QUEUED_NO_WHATSAPP', error_code = ?, error_message = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(!cfg.configured ? 'AWAITING_CREDENTIALS' : 'INTEGRATION_DISABLED', reason, new Date().toISOString(), row.id);
      failed += 1;
      continue;
    }

    let templateLang = 'en';
    let sendType = row.message_type;
    if (sendType === 'TEMPLATE' && row.template_id) {
      const tplRow = (await db
        .prepare(`SELECT language, meta_status FROM whatsapp_templates WHERE id = ?`)
        .get(row.template_id)) as { language: string; meta_status: string } | undefined;
      if (tplRow) {
        templateLang = tplRow.language || 'en';
        if (tplRow.meta_status !== 'APPROVED') {
          // Never pretend an unapproved local template is a Meta-approved template
          sendType = 'TEXT';
        }
      }
    }

    const res = await sendMetaCloudMessage({
      cfg,
      toPhoneE164: row.recipient_phone,
      messageType: sendType,
      bodyText: row.body_text,
      templateName: row.template_name,
      templateLanguage: templateLang,
      mediaUrl: row.media_url,
      mediaMime: row.media_mime,
      mediaFilename: row.media_filename,
    });

    const ts = new Date().toISOString();
    if (res.ok) {
      await db
        .prepare(
          `UPDATE whatsapp_messages
           SET status = 'SENT', provider_message_id = ?, provider_response_json = ?,
               error_code = '', error_message = '', sent_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(res.providerMessageId, res.rawResponse, ts, ts, row.id);
      sent += 1;
    } else {
      const nextAttempt = row.attempts + 1;
      const isTransient = res.httpStatus === 0 || res.httpStatus === 429 || res.httpStatus >= 500;
      if (isTransient && nextAttempt < row.max_attempts) {
        const delayMs = cfg.retryIntervalSeconds * 1000 * nextAttempt;
        await db
          .prepare(
            `UPDATE whatsapp_messages
             SET status = 'QUEUED', next_attempt_at = ?, error_code = ?, error_message = ?,
                 provider_response_json = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(new Date(Date.now() + delayMs).toISOString(), res.errorCode, res.errorMessage, res.rawResponse, ts, row.id);
        requeued += 1;
      } else {
        await db
          .prepare(
            `UPDATE whatsapp_messages
             SET status = 'FAILED', error_code = ?, error_message = ?,
                 provider_response_json = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(res.errorCode, res.errorMessage, res.rawResponse, ts, row.id);
        failed += 1;
      }
    }
  }

  for (const cid of touchedCampaigns) {
    await refreshCampaignCounters(cid);
  }

  return { processed, sent, failed, requeued, skipped };
}

export function verifyMetaWebhookSignature(rawBody: Buffer | undefined, signatureHeader: string | undefined, appSecret: string): boolean {
  if (!appSecret) return false;
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const providedHex = signatureHeader.slice(7).trim();
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(providedHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function resolveContactByPhone(phoneE164: string): Promise<{
  schoolId: number | null;
  userId: number | null;
  name: string;
  role: string;
}> {
  const cleanDigits = phoneE164.replace(/^\+/, '');
  try {
    const user = (await db
      .prepare(
        `SELECT id, school_id, full_name, role FROM users
         WHERE is_active = 1 AND (phone = ? OR phone = ? OR REPLACE(REPLACE(phone, ' ', ''), '-', '') LIKE ?)
         ORDER BY id ASC LIMIT 1`
      )
      .get(phoneE164, cleanDigits, `%${cleanDigits.slice(-9)}`)) as
      | { id: number; school_id: number | null; full_name: string; role: string }
      | undefined;
    if (user) {
      return {
        schoolId: user.school_id,
        userId: user.id,
        name: user.full_name,
        role: user.role,
      };
    }

    const parent = (await db
      .prepare(
        `SELECT user_id, school_id, full_name FROM parents
         WHERE whatsapp_number = ? OR phone = ? OR whatsapp_number = ? OR phone = ?
         ORDER BY id ASC LIMIT 1`
      )
      .get(phoneE164, phoneE164, cleanDigits, cleanDigits)) as
      | { user_id: number | null; school_id: number | null; full_name: string }
      | undefined;
    if (parent) {
      return {
        schoolId: parent.school_id,
        userId: parent.user_id,
        name: parent.full_name,
        role: 'parent',
      };
    }
  } catch {
    // non-fatal
  }
  return { schoolId: null, userId: null, name: '', role: '' };
}

export async function getOrCreateConversation(params: {
  phoneE164: string;
  contactName?: string;
  language?: string;
}): Promise<{
  id: number;
  school_id: number | null;
  contact_phone: string;
  contact_name: string;
  contact_role: string;
  status: string;
  language: string;
  isNew: boolean;
}> {
  const existing = (await db
    .prepare(
      `SELECT id, school_id, contact_phone, contact_name, contact_role, status, language
       FROM whatsapp_conversations WHERE contact_phone = ? ORDER BY id DESC LIMIT 1`
    )
    .get(params.phoneE164)) as
    | {
        id: number;
        school_id: number | null;
        contact_phone: string;
        contact_name: string;
        contact_role: string;
        status: string;
        language: string;
      }
    | undefined;
  if (existing) {
    return { ...existing, isNew: false };
  }

  const matched = await resolveContactByPhone(params.phoneE164);
  const nowIso = new Date().toISOString();
  const ins = await db
    .prepare(
      `INSERT INTO whatsapp_conversations (
        school_id, contact_phone, contact_name, contact_user_id, contact_role,
        language, status, last_message_at, last_inbound_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'AI_ACTIVE', ?, ?, ?, ?)`
    )
    .run(
      matched.schoolId,
      params.phoneE164,
      params.contactName || matched.name || '',
      matched.userId,
      matched.role || '',
      params.language || 'en',
      nowIso,
      nowIso,
      nowIso,
      nowIso
    );
  return {
    id: Number(ins.lastInsertRowid),
    school_id: matched.schoolId,
    contact_phone: params.phoneE164,
    contact_name: params.contactName || matched.name || '',
    contact_role: matched.role || '',
    status: 'AI_ACTIVE',
    language: params.language || 'en',
    isNew: true,
  };
}

export async function handleMetaWebhookPayload(payload: Record<string, unknown>): Promise<{
  statusesProcessed: number;
  messagesProcessed: number;
  duplicatesSkipped: number;
  aiRepliesQueued: number;
}> {
  const entries = Array.isArray(payload.entry) ? (payload.entry as Array<Record<string, unknown>>) : [];
  const nowIso = new Date().toISOString();
  let statusesProcessed = 0;
  let messagesProcessed = 0;
  let duplicatesSkipped = 0;
  let aiRepliesQueued = 0;

  await db
    .prepare(`UPDATE whatsapp_platform_configs SET webhook_status = 'VERIFIED', last_webhook_at = ? WHERE id = 1`)
    .run(nowIso);

  const aiCfg = await getWhatsappAiConfig();

  for (const entry of entries) {
    const changes = Array.isArray(entry.changes) ? (entry.changes as Array<Record<string, unknown>>) : [];
    for (const change of changes) {
      const val = (change.value || {}) as Record<string, unknown>;
      const contacts = Array.isArray(val.contacts) ? (val.contacts as Array<Record<string, unknown>>) : [];
      const contactNames = new Map<string, string>();
      for (const c of contacts) {
        const waId = String(c.wa_id || '');
        const prof = (c.profile || {}) as Record<string, unknown>;
        if (waId && prof.name) contactNames.set(waId, String(prof.name));
      }

      // 1. Delivery / read / failed statuses
      const statuses = Array.isArray(val.statuses) ? (val.statuses as Array<Record<string, unknown>>) : [];
      for (const st of statuses) {
        const wamid = String(st.id || '').trim();
        const statusStr = String(st.status || '').toUpperCase();
        const tsStr = String(st.timestamp || '');
        const eventKey = `status:${wamid}:${statusStr}:${tsStr}`;
        if (!wamid || !statusStr) continue;

        const insEvt = await db
          .prepare(
            `INSERT INTO whatsapp_delivery_events (provider_event_key, provider_message_id, event_type, status, payload_json, received_at)
             VALUES (?, ?, 'STATUS', ?, ?, ?)
             ON CONFLICT (provider_event_key) DO NOTHING`
          )
          .run(eventKey, wamid, statusStr, JSON.stringify(st).slice(0, 4000), nowIso);
        if (!insEvt.changes) {
          duplicatesSkipped += 1;
          continue;
        }

        const msgRow = (await db
          .prepare(`SELECT id, campaign_id, school_id, status FROM whatsapp_messages WHERE provider_message_id = ?`)
          .get(wamid)) as { id: number; campaign_id: number | null; school_id: number | null; status: string } | undefined;

        if (msgRow) {
          await db
            .prepare(`UPDATE whatsapp_delivery_events SET school_id = ? WHERE provider_event_key = ?`)
            .run(msgRow.school_id, eventKey);

          const mapped = ['SENT', 'ACCEPTED', 'DELIVERED', 'READ', 'FAILED'].includes(statusStr) ? statusStr : msgRow.status;
          const errs = Array.isArray(st.errors) ? (st.errors as Array<Record<string, unknown>>) : [];
          const errCode = errs[0]?.code ? String(errs[0].code) : '';
          const errMsg = errs[0]?.title ? String(errs[0].title) : errs[0]?.message ? String(errs[0].message) : '';

          // Only advance status monotonically (never downgrade READ -> DELIVERED)
          const rank: Record<string, number> = { QUEUED: 0, SENT: 1, ACCEPTED: 1, DELIVERED: 2, READ: 3, FAILED: 4 };
          const nextStatus = (rank[mapped] ?? 0) >= (rank[msgRow.status] ?? 0) ? mapped : msgRow.status;

          const currentRow = (await db
            .prepare(`SELECT delivered_at, read_at, error_code, error_message FROM whatsapp_messages WHERE id = ?`)
            .get(msgRow.id)) as
            | { delivered_at: string | null; read_at: string | null; error_code: string; error_message: string }
            | undefined;

          const nextDeliveredAt =
            (nextStatus === 'DELIVERED' || nextStatus === 'READ') && !currentRow?.delivered_at
              ? nowIso
              : currentRow?.delivered_at ?? null;
          const nextReadAt =
            nextStatus === 'READ' && !currentRow?.read_at ? nowIso : currentRow?.read_at ?? null;
          const nextErrorCode = errCode || currentRow?.error_code || '';
          const nextErrorMessage = errMsg || currentRow?.error_message || '';

          await db
            .prepare(
              `UPDATE whatsapp_messages
               SET status = ?, delivered_at = ?, read_at = ?, error_code = ?, error_message = ?, updated_at = ?
               WHERE id = ?`
            )
            .run(nextStatus, nextDeliveredAt, nextReadAt, nextErrorCode, nextErrorMessage, nowIso, msgRow.id);

          if (msgRow.campaign_id) {
            await refreshCampaignCounters(msgRow.campaign_id);
          }
        }
        statusesProcessed += 1;
      }

      // 2. Inbound messages
      const messages = Array.isArray(val.messages) ? (val.messages as Array<Record<string, unknown>>) : [];
      for (const m of messages) {
        const wamid = String(m.id || '').trim();
        const fromRaw = String(m.from || '').trim();
        const phoneE164 = normalizePhoneE164(fromRaw.startsWith('+') ? fromRaw : `+${fromRaw}`);
        if (!wamid || !phoneE164) continue;

        const eventKey = `inbound:${wamid}`;
        const insEvt = await db
          .prepare(
            `INSERT INTO whatsapp_delivery_events (provider_event_key, provider_message_id, event_type, status, payload_json, received_at)
             VALUES (?, ?, 'INBOUND', 'RECEIVED', ?, ?)
             ON CONFLICT (provider_event_key) DO NOTHING`
          )
          .run(eventKey, wamid, JSON.stringify(m).slice(0, 4000), nowIso);
        if (!insEvt.changes) {
          duplicatesSkipped += 1;
          continue;
        }

        const msgType = String(m.type || 'text').toUpperCase();
        const textBody =
          msgType === 'TEXT'
            ? String(((m.text || {}) as Record<string, unknown>).body || '')
            : msgType === 'BUTTON'
              ? String(((m.button || {}) as Record<string, unknown>).text || '')
              : `[${msgType} message received]`;

        const detectedLang = detectLanguage(textBody, aiCfg.default_language);
        const conv = await getOrCreateConversation({
          phoneE164,
          contactName: contactNames.get(fromRaw) || '',
          language: detectedLang,
        });

        await db
          .prepare(`UPDATE whatsapp_delivery_events SET school_id = ? WHERE provider_event_key = ?`)
          .run(conv.school_id, eventKey);

        await db
          .prepare(
            `INSERT INTO whatsapp_messages (
              school_id, conversation_id, recipient_role, recipient_name, recipient_phone,
              direction, sender_kind, category, message_type, body_text,
              provider_message_id, idempotency_key, status, max_attempts, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'INBOUND', 'CONTACT', 'INBOUND', ?, ?, ?, ?, 'RECEIVED', 1, ?, ?)
            ON CONFLICT (idempotency_key) DO NOTHING`
          )
          .run(
            conv.school_id,
            conv.id,
            conv.contact_role,
            conv.contact_name,
            phoneE164,
            msgType,
            textBody,
            wamid,
            eventKey,
            nowIso,
            nowIso
          );

        await db
          .prepare(
            `UPDATE whatsapp_conversations SET last_message_at = ?, last_inbound_at = ?, language = ?, updated_at = ? WHERE id = ?`
          )
          .run(nowIso, nowIso, detectedLang, nowIso, conv.id);

        messagesProcessed += 1;

        // Opt-out / Opt-in keyword detection
        const tokenWord = textBody.trim().toUpperCase();
        if (OPT_OUT_KEYWORDS.has(tokenWord)) {
          await setWhatsappConsent({
            schoolId: conv.school_id,
            phone: phoneE164,
            optedIn: false,
            reason: `Opted out via WhatsApp keyword (${tokenWord})`,
            source: 'WHATSAPP_KEYWORD',
          });
          await enqueueSingleWhatsappMessage({
            schoolId: conv.school_id,
            conversationId: conv.id,
            toPhone: phoneE164,
            senderKind: 'SYSTEM',
            category: 'OPT_OUT_CONFIRMATION',
            bodyText:
              detectedLang === 'fr'
                ? 'Vous êtes désormais désinscrit des notifications WhatsApp automatisées. Répondez START pour vous réinscrire.'
                : 'You have been unsubscribed from automated WhatsApp notifications. Reply START anytime to opt back in.',
            idempotencyKey: `optout-ack:${wamid}`,
            skipConsentCheck: true,
          });
          aiRepliesQueued += 1;
          continue;
        }
        if (OPT_IN_KEYWORDS.has(tokenWord)) {
          await setWhatsappConsent({
            schoolId: conv.school_id,
            phone: phoneE164,
            optedIn: true,
            reason: '',
            source: 'WHATSAPP_KEYWORD',
          });
          await enqueueSingleWhatsappMessage({
            schoolId: conv.school_id,
            conversationId: conv.id,
            toPhone: phoneE164,
            senderKind: 'SYSTEM',
            category: 'OPT_IN_CONFIRMATION',
            bodyText:
              detectedLang === 'fr'
                ? 'Merci. Votre inscription aux notifications WhatsApp est réactivée.'
                : 'Thank you. Your WhatsApp notifications have been re-enabled.',
            idempotencyKey: `optin-ack:${wamid}`,
            skipConsentCheck: true,
          });
          aiRepliesQueued += 1;
          continue;
        }

        // Only auto-reply via Gemini AI if enabled AND conversation is in AI_ACTIVE (human takeover pauses AI!)
        if (Number(aiCfg.enabled) === 1 && conv.status === 'AI_ACTIVE' && msgType === 'TEXT' && textBody.trim()) {
          const aiRes = await generateWhatsappAiReply({
            userMessage: textBody,
            conversationId: conv.id,
            schoolId: conv.school_id,
            contactRole: conv.contact_role,
            contactName: conv.contact_name,
            languageHint: aiCfg.default_language,
          });

          if (aiRes.shouldEscalate) {
            await db
              .prepare(`UPDATE whatsapp_conversations SET status = 'PENDING_HUMAN', updated_at = ? WHERE id = ?`)
              .run(nowIso, conv.id);
            await createSupportTicketIfOpenMissing({
              conversationId: conv.id,
              schoolId: conv.school_id,
              contactPhone: phoneE164,
              contactName: conv.contact_name,
              subject: aiRes.escalationReason || 'WhatsApp Support Escalation',
              summary: textBody,
            });
          }

          await enqueueSingleWhatsappMessage({
            schoolId: conv.school_id,
            conversationId: conv.id,
            toPhone: phoneE164,
            senderKind: 'AI',
            category: 'AI_ASSISTANT',
            bodyText: aiRes.reply,
            idempotencyKey: `ai-reply:${wamid}`,
          });
          aiRepliesQueued += 1;
        }
      }
    }
  }

  return { statusesProcessed, messagesProcessed, duplicatesSkipped, aiRepliesQueued };
}
