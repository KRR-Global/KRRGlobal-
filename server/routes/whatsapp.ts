import crypto from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'path';
import { db, logAudit } from '../db.ts';
import { DEFAULT_WHATSAPP_AI_CONFIG } from '../defaults/whatsappDefaults.ts';
import {
  authenticate,
  rateLimit,
  requireRoles,
  requireSchoolContext,
  validateCloudDocumentFile,
  wrapRouterAsync,
} from '../security.ts';
import { getPublicBaseUrl } from '../services/domainConfigService.ts';
import { createSignedDownloadUrl, getStorageConfig, uploadCloudObject } from '../services/storageService.ts';
import {
  ALLOWED_THINKING_LEVELS,
  ALLOWED_WHATSAPP_AI_MODELS,
  generateWhatsappAiReply,
  getWhatsappAiConfig,
  isGeminiApiKeyConfigured,
  normalizeAiModel,
  normalizeThinkingLevel,
  testGeminiAiConnection,
} from '../services/whatsappAiService.ts';
import {
  cancelWhatsappCampaign,
  enqueueSingleWhatsappMessage,
  enqueueWhatsappCampaign,
  getPublicSafeWhatsappPlatformConfig,
  getResolvedWhatsappConfig,
  getSchoolWhatsappConfig,
  handleMetaWebhookPayload,
  normalizePhoneE164,
  processWhatsappQueueBatch,
  resolveCampaignRecipients,
  saveWhatsappPlatformConfig,
  setWhatsappConsent,
  syncMetaTemplates,
  testWhatsappCloudConnection,
  verifyMetaWebhookSignature,
  type WhatsappTargetSpec,
} from '../services/whatsappService.ts';

export const whatsappRouter = wrapRouterAsync(Router());

const uploadWaMedia = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 16 * 1024 * 1024 },
});

const SCHOOL_WA_ALLOWED_ROLES = new Set([
  'platform_super_admin',
  'school_owner',
  'principal',
  'school_administrator',
  'vice_principal',
  'bursar',
  'accountant',
  'school_secretary',
  'admissions_officer',
  'discipline_master',
  'exam_officer',
  'academic_coordinator',
  'hod',
  'hr_officer',
]);

function requireSchoolWhatsappAccess(req: Request, res: Response, next: NextFunction): void {
  const user = req.user;
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const allowed =
    SCHOOL_WA_ALLOWED_ROLES.has(user.role) ||
    user.permissions?.includes('*') ||
    user.permissions?.includes('messaging:use');
  if (!allowed || user.role === 'parent' || user.role === 'student') {
    res.status(403).json({ error: 'You do not have permission to access school WhatsApp communications.' });
    return;
  }
  next();
}

function canManageSchoolWhatsappConfig(req: Request): boolean {
  const role = req.user?.role || '';
  return (
    ['platform_super_admin', 'school_owner', 'principal', 'school_administrator'].includes(role) ||
    Boolean(req.user?.permissions?.includes('*') || req.user?.permissions?.includes('settings:manage'))
  );
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  try {
    return typeof raw === 'string' && raw.trim() ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function parsePositiveId(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// ============================================================================
// 1. OFFICIAL META WHATSAPP CLOUD API WEBHOOK (Public, Signature-Verified)
// ============================================================================

whatsappRouter.get('/webhooks/whatsapp', async (req, res) => {
  const mode = String(req.query['hub.mode'] || '');
  const token = String(req.query['hub.verify_token'] || '');
  const challenge = String(req.query['hub.challenge'] || '');

  const cfg = await getResolvedWhatsappConfig();
  if (!cfg.verifyToken) {
    res.status(503).send('Webhook verify token not configured.');
    return;
  }

  if (mode === 'subscribe' && token && timingSafeStringEqual(token, cfg.verifyToken)) {
    await db
      .prepare(`UPDATE whatsapp_platform_configs SET webhook_status = 'VERIFIED', last_webhook_at = ? WHERE id = 1`)
      .run(new Date().toISOString());
    res.status(200).setHeader('Content-Type', 'text/plain; charset=utf-8').send(challenge);
    return;
  }

  res.status(403).send('Webhook verification failed.');
});

whatsappRouter.post('/webhooks/whatsapp', async (req, res) => {
  const cfg = await getResolvedWhatsappConfig();
  if (!cfg.appSecret) {
    res.status(503).json({
      error: 'WHATSAPP_APP_SECRET is not configured. Refusing unverified Meta webhook payload.',
    });
    return;
  }

  const signature = String(req.headers['x-hub-signature-256'] || '');
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!verifyMetaWebhookSignature(rawBody, signature, cfg.appSecret)) {
    res.status(403).json({ error: 'Invalid X-Hub-Signature-256 webhook signature.' });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  if (body.object !== 'whatsapp_business_account') {
    res.status(200).json({ ok: true, ignored: true });
    return;
  }

  const summary = await handleMetaWebhookPayload(body);
  // Best-effort flush any queued AI/opt-out replies immediately when configured
  if (summary.aiRepliesQueued > 0 && cfg.configured && cfg.enabled) {
    await processWhatsappQueueBatch(10).catch(() => {});
  }
  res.status(200).json({ ok: true, ...summary });
});

// ============================================================================
// 2. SUPER ADMIN WHATSAPP & AI ASSISTANT MANAGEMENT (/api/super-admin/whatsapp/*)
// ============================================================================

const superWa = [authenticate, requireRoles('platform_super_admin')] as const;

whatsappRouter.get('/super-admin/whatsapp/config', ...superWa, async (req, res) => {
  const config = await getPublicSafeWhatsappPlatformConfig();
  const baseUrl = await getPublicBaseUrl(req);
  res.json({
    config,
    webhookUrl: `${baseUrl}/api/webhooks/whatsapp`,
    geminiConfigured: isGeminiApiKeyConfigured(),
  });
});

whatsappRouter.put('/super-admin/whatsapp/config', ...superWa, async (req, res) => {
  const prev = await getPublicSafeWhatsappPlatformConfig();
  const next = await saveWhatsappPlatformConfig((req.body || {}) as Record<string, unknown>, req.user!.id);
  await logAudit({
    schoolId: null,
    actorUserId: req.user!.id,
    entityType: 'whatsapp_platform_config',
    entityId: 1,
    action: 'WHATSAPP_CONFIG_UPDATED',
    details: {
      enabled: next.enabled,
      api_version: next.api_version,
      phone_number_id: next.phone_number_id,
      connection_status: next.connection_status,
      prev_enabled: prev.enabled,
    },
    ipAddress: req.ip,
  });
  res.json({ config: next });
});

whatsappRouter.post('/super-admin/whatsapp/config/test', ...superWa, async (req, res) => {
  const result = await testWhatsappCloudConnection();
  await logAudit({
    schoolId: null,
    actorUserId: req.user!.id,
    entityType: 'whatsapp_platform_config',
    entityId: 1,
    action: 'WHATSAPP_CONNECTION_TESTED',
    details: { status: result.status, detail: result.detail },
    ipAddress: req.ip,
  });
  res.json({ result, config: await getPublicSafeWhatsappPlatformConfig() });
});

whatsappRouter.post(
  '/super-admin/whatsapp/config/send-test',
  ...superWa,
  rateLimit(10, 60_000),
  async (req, res) => {
    const phone = normalizePhoneE164(String(req.body?.toPhone || ''));
    const bodyText = String(
      req.body?.message ||
        'KRR GLOBAL WhatsApp Business Cloud API connection test message. No action required.'
    ).trim();
    if (!phone) {
      res.status(400).json({ error: 'Provide a valid E.164 recipient WhatsApp phone number (e.g. +2376XXXXXXXX).' });
      return;
    }

    const queued = await enqueueSingleWhatsappMessage({
      schoolId: null,
      toPhone: phone,
      senderKind: 'TEST',
      category: 'CONNECTION_TEST',
      bodyText: bodyText.slice(0, 1000),
      skipConsentCheck: true,
    });
    const batch = await processWhatsappQueueBatch(5);
    const msgRow = (await db
      .prepare(`SELECT id, status, error_code, error_message, provider_message_id, sent_at FROM whatsapp_messages WHERE id = ?`)
      .get(queued.id)) as Record<string, unknown> | undefined;

    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'whatsapp_message',
      entityId: queued.id,
      action: 'WHATSAPP_TEST_MESSAGE',
      details: { phone, status: msgRow?.status, error: msgRow?.error_message || '' },
      ipAddress: req.ip,
    });

    res.json({ message: msgRow, batch });
  }
);

// --- AI Assistant Configuration ---

whatsappRouter.get('/super-admin/whatsapp/ai-config', ...superWa, async (_req, res) => {
  const config = await getWhatsappAiConfig();
  res.json({
    config: {
      ...config,
      enabled: Number(config.enabled) === 1,
      operating_hours_enabled: Number(config.operating_hours_enabled) === 1,
      operating_hours: safeParseJson(config.operating_hours_json, {
        timezone: 'Africa/Douala',
        days: [1, 2, 3, 4, 5, 6],
        start: '07:30',
        end: '19:00',
      }),
    },
    allowedModels: ALLOWED_WHATSAPP_AI_MODELS,
    allowedThinkingLevels: ALLOWED_THINKING_LEVELS,
    geminiKeyConfigured: isGeminiApiKeyConfigured(),
  });
});

whatsappRouter.put('/super-admin/whatsapp/ai-config', ...superWa, async (req, res) => {
  const prev = await getWhatsappAiConfig();
  const body = (req.body || {}) as Record<string, unknown>;
  const modelName = normalizeAiModel(body.model_name ? String(body.model_name) : prev.model_name);
  const thinkingLevel = normalizeThinkingLevel(body.thinking_level ? String(body.thinking_level) : prev.thinking_level);
  const defaultLang = ['auto', 'en', 'fr'].includes(String(body.default_language || ''))
    ? String(body.default_language)
    : prev.default_language;
  const style = ['professional', 'warm', 'formal'].includes(String(body.response_style || ''))
    ? String(body.response_style)
    : prev.response_style;
  const length = ['brief', 'concise', 'detailed'].includes(String(body.response_length || ''))
    ? String(body.response_length)
    : prev.response_length;
  const ohJson =
    body.operating_hours && typeof body.operating_hours === 'object'
      ? JSON.stringify(body.operating_hours)
      : prev.operating_hours_json;

  await db
    .prepare(
      `UPDATE whatsapp_ai_configs SET
        enabled = ?, model_name = ?, assistant_name = ?, assistant_description = ?,
        system_instructions = ?, default_language = ?, response_style = ?, response_length = ?,
        thinking_level = ?, operating_hours_enabled = ?, operating_hours_json = ?,
        welcome_message_en = ?, welcome_message_fr = ?, fallback_message_en = ?,
        fallback_message_fr = ?, outside_hours_message_en = ?, outside_hours_message_fr = ?,
        updated_by = ?, updated_at = ?
       WHERE id = 1`
    )
    .run(
      body.enabled !== undefined ? (body.enabled ? 1 : 0) : Number(prev.enabled),
      modelName,
      String(body.assistant_name ?? prev.assistant_name).trim().slice(0, 120) || 'KRR GLOBAL Assistant',
      String(body.assistant_description ?? prev.assistant_description).trim().slice(0, 400),
      String(body.system_instructions ?? prev.system_instructions).slice(0, 8000),
      defaultLang,
      style,
      length,
      thinkingLevel,
      body.operating_hours_enabled !== undefined
        ? body.operating_hours_enabled
          ? 1
          : 0
        : Number(prev.operating_hours_enabled),
      ohJson,
      String(body.welcome_message_en ?? prev.welcome_message_en).slice(0, 1500),
      String(body.welcome_message_fr ?? prev.welcome_message_fr).slice(0, 1500),
      String(body.fallback_message_en ?? prev.fallback_message_en).slice(0, 1500),
      String(body.fallback_message_fr ?? prev.fallback_message_fr).slice(0, 1500),
      String(body.outside_hours_message_en ?? prev.outside_hours_message_en).slice(0, 1500),
      String(body.outside_hours_message_fr ?? prev.outside_hours_message_fr).slice(0, 1500),
      req.user!.id,
      new Date().toISOString()
    );

  const updated = await getWhatsappAiConfig();
  await logAudit({
    schoolId: null,
    actorUserId: req.user!.id,
    entityType: 'whatsapp_ai_config',
    entityId: 1,
    action: 'WHATSAPP_AI_CONFIG_UPDATED',
    details: { enabled: Number(updated.enabled) === 1, model: updated.model_name, thinking_level: updated.thinking_level },
    ipAddress: req.ip,
  });

  res.json({
    config: {
      ...updated,
      enabled: Number(updated.enabled) === 1,
      operating_hours_enabled: Number(updated.operating_hours_enabled) === 1,
      operating_hours: safeParseJson(updated.operating_hours_json, {}),
    },
  });
});

whatsappRouter.post('/super-admin/whatsapp/ai-config/reset-instructions', ...superWa, async (req, res) => {
  await db
    .prepare(`UPDATE whatsapp_ai_configs SET system_instructions = ?, updated_by = ?, updated_at = ? WHERE id = 1`)
    .run(DEFAULT_WHATSAPP_AI_CONFIG.system_instructions, req.user!.id, new Date().toISOString());
  await logAudit({
    schoolId: null,
    actorUserId: req.user!.id,
    entityType: 'whatsapp_ai_config',
    entityId: 1,
    action: 'WHATSAPP_AI_INSTRUCTIONS_RESET',
    ipAddress: req.ip,
  });
  res.json({ system_instructions: DEFAULT_WHATSAPP_AI_CONFIG.system_instructions });
});

whatsappRouter.post('/super-admin/whatsapp/ai-config/test', ...superWa, async (req, res) => {
  const model = req.body?.model_name ? String(req.body.model_name) : undefined;
  const result = await testGeminiAiConnection(model);
  res.json({ result });
});

whatsappRouter.post(
  '/super-admin/whatsapp/ai-config/preview',
  ...superWa,
  rateLimit(20, 60_000),
  async (req, res) => {
    const prompt = String(req.body?.message || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Enter a sample question to preview the AI assistant response.' });
      return;
    }
    const result = await generateWhatsappAiReply({
      userMessage: prompt.slice(0, 1500),
      schoolId: req.body?.schoolId ? parsePositiveId(req.body.schoolId) : null,
      languageHint: req.body?.language ? String(req.body.language) : undefined,
      isPreview: true,
    });
    res.json({ result });
  }
);

// --- Templates CRUD & Meta Sync ---

whatsappRouter.get('/super-admin/whatsapp/templates', ...superWa, async (req, res) => {
  const schoolId = req.query.schoolId ? parsePositiveId(req.query.schoolId) : null;
  const rows = schoolId
    ? await db
        .prepare(`SELECT * FROM whatsapp_templates WHERE school_id = ? ORDER BY id DESC`)
        .all(schoolId)
    : await db
        .prepare(
          `SELECT t.*, sc.name AS school_name
           FROM whatsapp_templates t
           LEFT JOIN schools sc ON sc.id = t.school_id
           ORDER BY t.school_id NULLS FIRST, t.id DESC`
        )
        .all();
  res.json({
    templates: (rows as Array<Record<string, unknown>>).map((r) => ({
      ...r,
      variables: safeParseJson<string[]>(r.variables_json, []),
      is_active: Number(r.is_active) === 1,
    })),
  });
});

whatsappRouter.post('/super-admin/whatsapp/templates', ...superWa, async (req, res) => {
  const b = (req.body || {}) as Record<string, unknown>;
  const name = String(b.name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');
  const bodyText = String(b.body_text || '').trim();
  if (!name || !bodyText) {
    res.status(400).json({ error: 'Template name (lowercase snake_case) and body text are required.' });
    return;
  }
  const nowIso = new Date().toISOString();
  const vars = Array.isArray(b.variables)
    ? b.variables.map((v) => String(v).trim()).filter(Boolean)
    : Array.from(new Set(Array.from(bodyText.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)).map((m) => m[1])));
  const schoolId = b.school_id ? parsePositiveId(b.school_id) : null;
  // Local templates ALWAYS start as LOCAL_ONLY — never spoof Meta APPROVED status
  const ins = await db
    .prepare(
      `INSERT INTO whatsapp_templates (
        school_id, name, category, language, header_text, body_text, footer_text,
        variables_json, event_key, meta_status, is_active, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'LOCAL_ONLY', ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      name,
      String(b.category || 'UTILITY').toUpperCase(),
      ['en', 'fr'].includes(String(b.language || 'en')) ? String(b.language || 'en') : 'en',
      String(b.header_text || '').slice(0, 200),
      bodyText.slice(0, 4096),
      String(b.footer_text || '').slice(0, 120),
      JSON.stringify(vars),
      String(b.event_key || '').trim(),
      b.is_active === false ? 0 : 1,
      req.user!.id,
      nowIso,
      nowIso
    );
  const created = await db.prepare(`SELECT * FROM whatsapp_templates WHERE id = ?`).get(ins.lastInsertRowid);
  res.status(201).json({ template: created });
});

whatsappRouter.put('/super-admin/whatsapp/templates/:id', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid template id.' });
    return;
  }
  const prev = (await db.prepare(`SELECT * FROM whatsapp_templates WHERE id = ?`).get(id)) as
    | Record<string, unknown>
    | undefined;
  if (!prev) {
    res.status(404).json({ error: 'Template not found.' });
    return;
  }
  const b = (req.body || {}) as Record<string, unknown>;
  const bodyText = b.body_text !== undefined ? String(b.body_text).trim() : String(prev.body_text);
  const vars = Array.isArray(b.variables)
    ? b.variables.map((v) => String(v).trim()).filter(Boolean)
    : Array.from(new Set(Array.from(bodyText.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)).map((m) => m[1])));

  await db
    .prepare(
      `UPDATE whatsapp_templates
       SET category = ?, language = ?, header_text = ?, body_text = ?, footer_text = ?,
           variables_json = ?, event_key = ?, is_active = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(
      String(b.category ?? prev.category).toUpperCase(),
      String(b.language ?? prev.language),
      String(b.header_text ?? prev.header_text).slice(0, 200),
      bodyText.slice(0, 4096),
      String(b.footer_text ?? prev.footer_text).slice(0, 120),
      JSON.stringify(vars),
      String(b.event_key ?? prev.event_key).trim(),
      b.is_active !== undefined ? (b.is_active ? 1 : 0) : Number(prev.is_active),
      new Date().toISOString(),
      id
    );
  const updated = await db.prepare(`SELECT * FROM whatsapp_templates WHERE id = ?`).get(id);
  res.json({ template: updated });
});

whatsappRouter.delete('/super-admin/whatsapp/templates/:id', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid template id.' });
    return;
  }
  await db.prepare(`DELETE FROM whatsapp_templates WHERE id = ?`).run(id);
  res.json({ ok: true });
});

whatsappRouter.post('/super-admin/whatsapp/templates/sync-meta', ...superWa, async (req, res) => {
  const result = await syncMetaTemplates();
  await logAudit({
    schoolId: null,
    actorUserId: req.user!.id,
    entityType: 'whatsapp_templates',
    entityId: 'meta_sync',
    action: 'WHATSAPP_TEMPLATES_SYNCED',
    details: result,
    ipAddress: req.ip,
  });
  res.json({ result });
});

// --- Notification Rules Matrix ---

whatsappRouter.get('/super-admin/whatsapp/notification-rules', ...superWa, async (_req, res) => {
  const rules = (await db.prepare(`SELECT * FROM whatsapp_notification_rules ORDER BY id ASC`).all()) as Array<
    Record<string, unknown>
  >;
  const roles = (await db
    .prepare(`SELECT code, name_en, name_fr, is_system FROM rbac_roles ORDER BY hierarchy_level DESC, name_en ASC`)
    .all()) as Array<{ code: string; name_en: string; name_fr: string; is_system: number }>;
  res.json({
    rules: rules.map((r) => ({
      ...r,
      enabled: Number(r.enabled) === 1,
      recipient_roles: safeParseJson<string[]>(r.recipient_roles_json, []),
    })),
    availableRoles: roles,
  });
});

whatsappRouter.put('/super-admin/whatsapp/notification-rules/:eventKey', ...superWa, async (req, res) => {
  const eventKey = String(req.params.eventKey || '').trim().toUpperCase();
  const prev = (await db
    .prepare(`SELECT * FROM whatsapp_notification_rules WHERE event_key = ?`)
    .get(eventKey)) as Record<string, unknown> | undefined;
  if (!prev) {
    res.status(404).json({ error: 'Notification rule not found.' });
    return;
  }
  const b = (req.body || {}) as Record<string, unknown>;
  const roles = Array.isArray(b.recipient_roles)
    ? Array.from(new Set(b.recipient_roles.map((r) => String(r).trim()).filter(Boolean)))
    : safeParseJson<string[]>(prev.recipient_roles_json, []);
  await db
    .prepare(
      `UPDATE whatsapp_notification_rules
       SET enabled = ?, recipient_roles_json = ?, template_id = ?, updated_by = ?, updated_at = ?
       WHERE event_key = ?`
    )
    .run(
      b.enabled !== undefined ? (b.enabled ? 1 : 0) : Number(prev.enabled),
      JSON.stringify(roles),
      b.template_id !== undefined ? (b.template_id ? parsePositiveId(b.template_id) : null) : prev.template_id,
      req.user!.id,
      new Date().toISOString(),
      eventKey
    );
  const updated = await db
    .prepare(`SELECT * FROM whatsapp_notification_rules WHERE event_key = ?`)
    .get(eventKey);
  res.json({ rule: updated });
});

// --- AI Knowledge Base CRUD ---

whatsappRouter.get('/super-admin/whatsapp/knowledge-base', ...superWa, async (_req, res) => {
  const articles = (await db
    .prepare(`SELECT * FROM whatsapp_knowledge_base ORDER BY sort_order ASC, id ASC`)
    .all()) as Array<Record<string, unknown>>;
  res.json({
    articles: articles.map((a) => ({ ...a, is_published: Number(a.is_published) === 1 })),
  });
});

whatsappRouter.post('/super-admin/whatsapp/knowledge-base', ...superWa, async (req, res) => {
  const b = (req.body || {}) as Record<string, unknown>;
  const titleEn = String(b.title_en || '').trim();
  const contentEn = String(b.content_en || '').trim();
  if (!titleEn || !contentEn) {
    res.status(400).json({ error: 'English title and content are required.' });
    return;
  }
  const baseSlug = String(b.slug || titleEn)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  const slug = `${baseSlug || 'article'}-${Date.now().toString(36).slice(-4)}`;
  const nowIso = new Date().toISOString();
  const ins = await db
    .prepare(
      `INSERT INTO whatsapp_knowledge_base (
        category, slug, title_en, title_fr, content_en, content_fr,
        keywords, escalation_contact, is_published, sort_order, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.category || 'general').trim().toLowerCase(),
      slug,
      titleEn.slice(0, 200),
      String(b.title_fr || '').trim().slice(0, 200),
      contentEn.slice(0, 8000),
      String(b.content_fr || '').trim().slice(0, 8000),
      String(b.keywords || '').trim().slice(0, 400),
      String(b.escalation_contact || '').trim().slice(0, 200),
      b.is_published === false ? 0 : 1,
      Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : 10,
      req.user!.id,
      nowIso,
      nowIso
    );
  const created = await db.prepare(`SELECT * FROM whatsapp_knowledge_base WHERE id = ?`).get(ins.lastInsertRowid);
  res.status(201).json({ article: created });
});

whatsappRouter.put('/super-admin/whatsapp/knowledge-base/:id', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid article id.' });
    return;
  }
  const prev = (await db.prepare(`SELECT * FROM whatsapp_knowledge_base WHERE id = ?`).get(id)) as
    | Record<string, unknown>
    | undefined;
  if (!prev) {
    res.status(404).json({ error: 'Knowledge base article not found.' });
    return;
  }
  const b = (req.body || {}) as Record<string, unknown>;
  await db
    .prepare(
      `UPDATE whatsapp_knowledge_base
       SET category = ?, title_en = ?, title_fr = ?, content_en = ?, content_fr = ?,
           keywords = ?, escalation_contact = ?, is_published = ?, sort_order = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(
      String(b.category ?? prev.category).trim().toLowerCase(),
      String(b.title_en ?? prev.title_en).trim().slice(0, 200),
      String(b.title_fr ?? prev.title_fr).trim().slice(0, 200),
      String(b.content_en ?? prev.content_en).trim().slice(0, 8000),
      String(b.content_fr ?? prev.content_fr).trim().slice(0, 8000),
      String(b.keywords ?? prev.keywords).trim().slice(0, 400),
      String(b.escalation_contact ?? prev.escalation_contact).trim().slice(0, 200),
      b.is_published !== undefined ? (b.is_published ? 1 : 0) : Number(prev.is_published),
      b.sort_order !== undefined && Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : Number(prev.sort_order),
      req.user!.id,
      new Date().toISOString(),
      id
    );
  const updated = await db.prepare(`SELECT * FROM whatsapp_knowledge_base WHERE id = ?`).get(id);
  res.json({ article: updated });
});

whatsappRouter.delete('/super-admin/whatsapp/knowledge-base/:id', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid article id.' });
    return;
  }
  await db.prepare(`DELETE FROM whatsapp_knowledge_base WHERE id = ?`).run(id);
  res.json({ ok: true });
});

// --- School Messaging Permissions ---

whatsappRouter.get('/super-admin/whatsapp/schools', ...superWa, async (_req, res) => {
  const rows = await db
    .prepare(
      `SELECT s.id AS school_id, s.name, s.slug, s.is_active,
              COALESCE(wc.enabled, 1) AS enabled,
              COALESCE(wc.allow_bulk, 1) AS allow_bulk,
              COALESCE(wc.daily_limit, 250) AS daily_limit,
              COALESCE(wc.sender_label, '') AS sender_label,
              wc.updated_at,
              (SELECT COUNT(*) FROM whatsapp_messages m WHERE m.school_id = s.id AND m.direction = 'OUTBOUND') AS total_outbound
       FROM schools s
       LEFT JOIN whatsapp_school_configs wc ON wc.school_id = s.id
       ORDER BY s.name ASC`
    )
    .all();
  res.json({ schools: rows });
});

whatsappRouter.put('/super-admin/whatsapp/schools/:schoolId', ...superWa, async (req, res) => {
  const schoolId = parsePositiveId(req.params.schoolId);
  if (!schoolId) {
    res.status(400).json({ error: 'Invalid school id.' });
    return;
  }
  const b = (req.body || {}) as Record<string, unknown>;
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO whatsapp_school_configs (school_id, enabled, allow_bulk, daily_limit, sender_label, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (school_id) DO UPDATE SET
         enabled = excluded.enabled,
         allow_bulk = excluded.allow_bulk,
         daily_limit = excluded.daily_limit,
         sender_label = excluded.sender_label,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`
    )
    .run(
      schoolId,
      b.enabled === false ? 0 : 1,
      b.allow_bulk === false ? 0 : 1,
      Math.max(1, Math.min(50000, Number(b.daily_limit ?? 250))),
      String(b.sender_label || '').trim().slice(0, 80),
      req.user!.id,
      nowIso
    );
  res.json({ config: await getSchoolWhatsappConfig(schoolId) });
});

// --- Conversations & Human Support Tickets ---

whatsappRouter.get('/super-admin/whatsapp/conversations', ...superWa, async (req, res) => {
  const status = String(req.query.status || '').trim().toUpperCase();
  const conds: string[] = [];
  const params: unknown[] = [];
  if (status) {
    conds.push(`c.status = ?`);
    params.push(status);
  }
  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const conversations = await db
    .prepare(
      `SELECT c.*, sc.name AS school_name, u.full_name AS assigned_name,
              (SELECT body_text FROM whatsapp_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message
       FROM whatsapp_conversations c
       LEFT JOIN schools sc ON sc.id = c.school_id
       LEFT JOIN users u ON u.id = c.assigned_to_user_id
       ${where}
       ORDER BY COALESCE(c.last_message_at, c.updated_at) DESC
       LIMIT 100`
    )
    .all(...params);
  res.json({ conversations });
});

whatsappRouter.get('/super-admin/whatsapp/conversations/:id/messages', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid conversation id.' });
    return;
  }
  const messages = await db
    .prepare(`SELECT * FROM whatsapp_messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 200`)
    .all(id);
  res.json({ messages });
});

whatsappRouter.post('/super-admin/whatsapp/conversations/:id/takeover', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid conversation id.' });
    return;
  }
  await db
    .prepare(`UPDATE whatsapp_conversations SET status = 'HUMAN_ACTIVE', assigned_to_user_id = ?, updated_at = ? WHERE id = ?`)
    .run(req.user!.id, new Date().toISOString(), id);
  res.json({ ok: true, status: 'HUMAN_ACTIVE' });
});

whatsappRouter.post('/super-admin/whatsapp/conversations/:id/release', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid conversation id.' });
    return;
  }
  await db
    .prepare(`UPDATE whatsapp_conversations SET status = 'AI_ACTIVE', assigned_to_user_id = NULL, updated_at = ? WHERE id = ?`)
    .run(new Date().toISOString(), id);
  res.json({ ok: true, status: 'AI_ACTIVE' });
});

whatsappRouter.post('/super-admin/whatsapp/conversations/:id/reply', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  const bodyText = String(req.body?.message || '').trim();
  if (!id || !bodyText) {
    res.status(400).json({ error: 'Conversation id and reply message are required.' });
    return;
  }
  const conv = (await db
    .prepare(`SELECT id, school_id, contact_phone, contact_name, contact_role FROM whatsapp_conversations WHERE id = ?`)
    .get(id)) as
    | { id: number; school_id: number | null; contact_phone: string; contact_name: string; contact_role: string }
    | undefined;
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const nowIso = new Date().toISOString();
  // Human reply automatically places conversation under HUMAN_ACTIVE so AI pauses
  await db
    .prepare(`UPDATE whatsapp_conversations SET status = 'HUMAN_ACTIVE', assigned_to_user_id = ?, last_message_at = ?, updated_at = ? WHERE id = ?`)
    .run(req.user!.id, nowIso, nowIso, conv.id);

  const queued = await enqueueSingleWhatsappMessage({
    schoolId: conv.school_id,
    conversationId: conv.id,
    recipientRole: conv.contact_role,
    recipientName: conv.contact_name,
    toPhone: conv.contact_phone,
    senderKind: 'HUMAN',
    category: 'HUMAN_SUPPORT',
    bodyText: bodyText.slice(0, 4096),
  });
  await processWhatsappQueueBatch(5).catch(() => {});
  const msg = await db.prepare(`SELECT * FROM whatsapp_messages WHERE id = ?`).get(queued.id);
  res.status(201).json({ message: msg });
});

whatsappRouter.patch('/super-admin/whatsapp/conversations/:id/status', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  const status = String(req.body?.status || '').trim().toUpperCase();
  if (!id || !['AI_ACTIVE', 'PENDING_HUMAN', 'HUMAN_ACTIVE', 'RESOLVED', 'CLOSED'].includes(status)) {
    res.status(400).json({ error: 'Valid conversation id and status required.' });
    return;
  }
  await db
    .prepare(`UPDATE whatsapp_conversations SET status = ?, updated_at = ? WHERE id = ?`)
    .run(status, new Date().toISOString(), id);
  res.json({ ok: true, status });
});

whatsappRouter.get('/super-admin/whatsapp/tickets', ...superWa, async (req, res) => {
  const status = String(req.query.status || '').trim().toUpperCase();
  const conds: string[] = [];
  const params: unknown[] = [];
  if (status) {
    conds.push(`t.status = ?`);
    params.push(status);
  }
  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const tickets = await db
    .prepare(
      `SELECT t.*, sc.name AS school_name, u.full_name AS assigned_name
       FROM whatsapp_support_tickets t
       LEFT JOIN schools sc ON sc.id = t.school_id
       LEFT JOIN users u ON u.id = t.assigned_to_user_id
       ${where}
       ORDER BY t.id DESC LIMIT 100`
    )
    .all(...params);
  res.json({ tickets });
});

whatsappRouter.patch('/super-admin/whatsapp/tickets/:id', ...superWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid ticket id.' });
    return;
  }
  const b = (req.body || {}) as Record<string, unknown>;
  const prev = (await db.prepare(`SELECT * FROM whatsapp_support_tickets WHERE id = ?`).get(id)) as
    | Record<string, unknown>
    | undefined;
  if (!prev) {
    res.status(404).json({ error: 'Support ticket not found.' });
    return;
  }
  const nextStatus = b.status && ['OPEN', 'PENDING', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].includes(String(b.status))
    ? String(b.status)
    : String(prev.status);
  await db
    .prepare(
      `UPDATE whatsapp_support_tickets
       SET status = ?, priority = ?, assigned_to_user_id = ?, resolution_note = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(
      nextStatus,
      b.priority && ['LOW', 'NORMAL', 'HIGH', 'URGENT'].includes(String(b.priority)) ? String(b.priority) : String(prev.priority),
      b.assigned_to_user_id !== undefined ? (b.assigned_to_user_id ? parsePositiveId(b.assigned_to_user_id) : null) : prev.assigned_to_user_id,
      b.resolution_note !== undefined ? String(b.resolution_note).slice(0, 1500) : String(prev.resolution_note || ''),
      new Date().toISOString(),
      id
    );
  const updated = await db.prepare(`SELECT * FROM whatsapp_support_tickets WHERE id = ?`).get(id);
  res.json({ ticket: updated });
});

// --- Analytics, Message Logs, Consents & Audit ---

whatsappRouter.get('/super-admin/whatsapp/analytics', ...superWa, async (_req, res) => {
  const summary = (await db
    .prepare(
      `SELECT COUNT(*) AS total_messages,
              SUM(CASE WHEN direction = 'OUTBOUND' THEN 1 ELSE 0 END) AS outbound_total,
              SUM(CASE WHEN direction = 'INBOUND' THEN 1 ELSE 0 END) AS inbound_total,
              SUM(CASE WHEN status IN ('SENT', 'ACCEPTED', 'DELIVERED', 'READ') THEN 1 ELSE 0 END) AS sent_count,
              SUM(CASE WHEN status IN ('DELIVERED', 'READ') THEN 1 ELSE 0 END) AS delivered_count,
              SUM(CASE WHEN status = 'READ' THEN 1 ELSE 0 END) AS read_count,
              SUM(CASE WHEN status IN ('FAILED', 'QUEUED_NO_WHATSAPP') THEN 1 ELSE 0 END) AS failed_count,
              SUM(CASE WHEN status IN ('QUEUED', 'SCHEDULED', 'PROCESSING') THEN 1 ELSE 0 END) AS queued_count,
              SUM(CASE WHEN status = 'SKIPPED_OPT_OUT' THEN 1 ELSE 0 END) AS opted_out_skipped,
              SUM(CASE WHEN sender_kind = 'AI' THEN 1 ELSE 0 END) AS ai_replies,
              SUM(CASE WHEN sender_kind = 'HUMAN' THEN 1 ELSE 0 END) AS human_replies
       FROM whatsapp_messages`
    )
    .get()) as Record<string, unknown>;

  const ticketsSummary = (await db
    .prepare(
      `SELECT COUNT(*) AS total_tickets,
              SUM(CASE WHEN status IN ('OPEN', 'PENDING', 'IN_PROGRESS') THEN 1 ELSE 0 END) AS open_tickets,
              SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END) AS resolved_tickets
       FROM whatsapp_support_tickets`
    )
    .get()) as Record<string, unknown>;

  const optOutCount = (await db
    .prepare(`SELECT COUNT(*) AS cnt FROM whatsapp_consents WHERE opted_in = 0`)
    .get()) as { cnt: number };

  const activeSchoolsCount = (await db
    .prepare(`SELECT COUNT(*) AS cnt FROM whatsapp_school_configs WHERE enabled = 1`)
    .get()) as { cnt: number };

  const recentFailures = await db
    .prepare(
      `SELECT id, school_id, recipient_phone, category, status, error_code, error_message, updated_at
       FROM whatsapp_messages
       WHERE status IN ('FAILED', 'QUEUED_NO_WHATSAPP')
       ORDER BY id DESC LIMIT 10`
    )
    .all();

  res.json({
    metrics: {
      total_messages: Number(summary?.total_messages ?? 0),
      outbound_total: Number(summary?.outbound_total ?? 0),
      inbound_total: Number(summary?.inbound_total ?? 0),
      sent_count: Number(summary?.sent_count ?? 0),
      delivered_count: Number(summary?.delivered_count ?? 0),
      read_count: Number(summary?.read_count ?? 0),
      failed_count: Number(summary?.failed_count ?? 0),
      queued_count: Number(summary?.queued_count ?? 0),
      opted_out_skipped: Number(summary?.opted_out_skipped ?? 0),
      ai_replies: Number(summary?.ai_replies ?? 0),
      human_replies: Number(summary?.human_replies ?? 0),
      total_tickets: Number(ticketsSummary?.total_tickets ?? 0),
      open_tickets: Number(ticketsSummary?.open_tickets ?? 0),
      resolved_tickets: Number(ticketsSummary?.resolved_tickets ?? 0),
      opted_out_contacts: Number(optOutCount?.cnt ?? 0),
      schools_configured: Number(activeSchoolsCount?.cnt ?? 0),
    },
    recentFailures,
  });
});

whatsappRouter.get('/super-admin/whatsapp/messages', ...superWa, async (req, res) => {
  const conds: string[] = [];
  const params: unknown[] = [];
  if (req.query.schoolId) {
    const sid = parsePositiveId(req.query.schoolId);
    if (sid) {
      conds.push(`m.school_id = ?`);
      params.push(sid);
    }
  }
  if (req.query.status) {
    conds.push(`m.status = ?`);
    params.push(String(req.query.status).toUpperCase());
  }
  if (req.query.role) {
    conds.push(`m.recipient_role = ?`);
    params.push(String(req.query.role));
  }
  if (req.query.category) {
    conds.push(`m.category = ?`);
    params.push(String(req.query.category));
  }
  if (req.query.senderKind) {
    conds.push(`m.sender_kind = ?`);
    params.push(String(req.query.senderKind).toUpperCase());
  }
  if (req.query.dateFrom) {
    conds.push(`m.created_at >= ?`);
    params.push(String(req.query.dateFrom).slice(0, 10));
  }
  if (req.query.dateTo) {
    conds.push(`m.created_at <= ?`);
    params.push(`${String(req.query.dateTo).slice(0, 10)}T23:59:59Z`);
  }
  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const messages = await db
    .prepare(
      `SELECT m.*, sc.name AS school_name
       FROM whatsapp_messages m
       LEFT JOIN schools sc ON sc.id = m.school_id
       ${where}
       ORDER BY m.id DESC LIMIT 200`
    )
    .all(...params);
  res.json({ messages });
});

whatsappRouter.post('/super-admin/whatsapp/queue/process', ...superWa, async (_req, res) => {
  const result = await processWhatsappQueueBatch(30);
  res.json({ result });
});

whatsappRouter.get('/super-admin/whatsapp/consents', ...superWa, async (_req, res) => {
  const consents = await db
    .prepare(
      `SELECT c.*, sc.name AS school_name
       FROM whatsapp_consents c
       LEFT JOIN schools sc ON sc.id = c.school_id
       ORDER BY c.updated_at DESC LIMIT 200`
    )
    .all();
  res.json({ consents });
});

whatsappRouter.put('/super-admin/whatsapp/consents', ...superWa, async (req, res) => {
  const b = (req.body || {}) as Record<string, unknown>;
  const phone = await setWhatsappConsent({
    schoolId: b.school_id ? parsePositiveId(b.school_id) : null,
    phone: String(b.phone || ''),
    optedIn: Boolean(b.opted_in),
    reason: String(b.reason || '').slice(0, 300),
    source: 'SUPER_ADMIN',
  });
  res.json({ ok: true, phone });
});

whatsappRouter.get('/super-admin/whatsapp/audit-logs', ...superWa, async (_req, res) => {
  const logs = await db
    .prepare(
      `SELECT l.*, u.email AS actor_email
       FROM payment_audit_logs l
       LEFT JOIN users u ON u.id = l.actor_user_id
       WHERE l.entity_type LIKE 'whatsapp%'
       ORDER BY l.id DESC LIMIT 100`
    )
    .all();
  res.json({ logs });
});

// ============================================================================
// 3. SCHOOL-LEVEL WHATSAPP COMMUNICATION DASHBOARD (/api/school/whatsapp/*)
// ============================================================================

const schoolWa = [authenticate, requireSchoolContext, requireSchoolWhatsappAccess] as const;

whatsappRouter.get('/school/whatsapp/overview', ...schoolWa, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const [platformCfg, schoolCfg, counts] = await Promise.all([
    getPublicSafeWhatsappPlatformConfig(),
    getSchoolWhatsappConfig(schoolId),
    db
      .prepare(
        `SELECT COUNT(*) AS total_sent_or_queued,
                SUM(CASE WHEN status IN ('SENT', 'ACCEPTED', 'DELIVERED', 'READ') THEN 1 ELSE 0 END) AS sent_count,
                SUM(CASE WHEN status IN ('DELIVERED', 'READ') THEN 1 ELSE 0 END) AS delivered_count,
                SUM(CASE WHEN status = 'READ' THEN 1 ELSE 0 END) AS read_count,
                SUM(CASE WHEN status IN ('FAILED', 'QUEUED_NO_WHATSAPP') THEN 1 ELSE 0 END) AS failed_count,
                SUM(CASE WHEN status IN ('QUEUED', 'SCHEDULED') THEN 1 ELSE 0 END) AS scheduled_or_queued
         FROM whatsapp_messages WHERE school_id = ? AND direction = 'OUTBOUND'`
      )
      .get(schoolId) as Promise<Record<string, unknown>>,
  ]);

  res.json({
    platformStatus: {
      configured: platformCfg.configured,
      enabled: platformCfg.enabled,
      connection_status: platformCfg.connection_status,
      sender_name: platformCfg.sender_name,
    },
    schoolConfig: schoolCfg,
    canManageConfig: canManageSchoolWhatsappConfig(req),
    stats: {
      total: Number(counts?.total_sent_or_queued ?? 0),
      sent: Number(counts?.sent_count ?? 0),
      delivered: Number(counts?.delivered_count ?? 0),
      read: Number(counts?.read_count ?? 0),
      failed: Number(counts?.failed_count ?? 0),
      queued: Number(counts?.scheduled_or_queued ?? 0),
    },
  });
});

whatsappRouter.put('/school/whatsapp/config', ...schoolWa, async (req, res) => {
  if (!canManageSchoolWhatsappConfig(req)) {
    res.status(403).json({ error: 'Only school leadership may update school WhatsApp settings.' });
    return;
  }
  const schoolId = req.effectiveSchoolId!;
  const prev = await getSchoolWhatsappConfig(schoolId);
  const b = (req.body || {}) as Record<string, unknown>;
  const rulesJson =
    b.notification_rules && typeof b.notification_rules === 'object'
      ? JSON.stringify(b.notification_rules)
      : JSON.stringify(prev.notification_rules || {});
  await db
    .prepare(
      `INSERT INTO whatsapp_school_configs (school_id, enabled, allow_bulk, daily_limit, sender_label, notification_rules_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (school_id) DO UPDATE SET
         sender_label = excluded.sender_label,
         notification_rules_json = excluded.notification_rules_json,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`
    )
    .run(
      schoolId,
      prev.enabled ? 1 : 0,
      prev.allow_bulk ? 1 : 0,
      prev.daily_limit,
      String(b.sender_label ?? prev.sender_label).trim().slice(0, 80),
      rulesJson,
      req.user!.id,
      new Date().toISOString()
    );
  res.json({ config: await getSchoolWhatsappConfig(schoolId) });
});

whatsappRouter.get('/school/whatsapp/options', ...schoolWa, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const [classes, departments, users, groups, templates, rules] = await Promise.all([
    db.prepare(`SELECT id, name FROM classes WHERE school_id = ? ORDER BY name ASC`).all(schoolId),
    db.prepare(`SELECT id, name_en AS name, name_fr, code FROM departments WHERE school_id = ? ORDER BY name_en ASC`).all(schoolId),
    db
      .prepare(
        `SELECT id, full_name, role, phone FROM users
         WHERE school_id = ? AND is_active = 1 AND COALESCE(phone, '') != ''
         ORDER BY full_name ASC LIMIT 300`
      )
      .all(schoolId),
    db
      .prepare(`SELECT * FROM whatsapp_recipient_groups WHERE school_id = ? ORDER BY name ASC`)
      .all(schoolId),
    db
      .prepare(
        `SELECT * FROM whatsapp_templates
         WHERE is_active = 1 AND (school_id IS NULL OR school_id = ?)
         ORDER BY school_id DESC NULLS LAST, name ASC`
      )
      .all(schoolId),
    db.prepare(`SELECT event_key, label_en, label_fr, enabled FROM whatsapp_notification_rules ORDER BY id ASC`).all(),
  ]);

  const roleSet = await db
    .prepare(`SELECT code, name_en, name_fr FROM rbac_roles ORDER BY hierarchy_level DESC, name_en ASC`)
    .all();

  res.json({ classes, departments, users, groups, templates, rules, roles: roleSet });
});

whatsappRouter.post('/school/whatsapp/groups', ...schoolWa, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const b = (req.body || {}) as Record<string, unknown>;
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Group name is required.' });
    return;
  }
  const nowIso = new Date().toISOString();
  const ins = await db
    .prepare(
      `INSERT INTO whatsapp_recipient_groups (
        school_id, name, description, member_filter_json, manual_recipients_json, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      schoolId,
      name.slice(0, 120),
      String(b.description || '').slice(0, 300),
      JSON.stringify(b.member_filter && typeof b.member_filter === 'object' ? b.member_filter : {}),
      JSON.stringify(Array.isArray(b.manual_recipients) ? b.manual_recipients : []),
      req.user!.id,
      nowIso,
      nowIso
    );
  const created = await db.prepare(`SELECT * FROM whatsapp_recipient_groups WHERE id = ?`).get(ins.lastInsertRowid);
  res.status(201).json({ group: created });
});

whatsappRouter.delete('/school/whatsapp/groups/:id', ...schoolWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid group id.' });
    return;
  }
  await db
    .prepare(`DELETE FROM whatsapp_recipient_groups WHERE id = ? AND school_id = ?`)
    .run(id, req.effectiveSchoolId!);
  res.json({ ok: true });
});

whatsappRouter.post('/school/whatsapp/recipients/preview', ...schoolWa, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const target = (req.body?.target || {}) as WhatsappTargetSpec;
  const recipients = await resolveCampaignRecipients({ schoolId, target });
  res.json({
    total: recipients.length,
    eligible: recipients.filter((r) => r.optedIn).length,
    optedOut: recipients.filter((r) => !r.optedIn).length,
    recipients: recipients.slice(0, 200),
  });
});

whatsappRouter.post('/school/whatsapp/attachments/upload', ...schoolWa, uploadWaMedia.single('file'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Attachment file is required.' });
    return;
  }
  const schoolId = req.effectiveSchoolId!;
  const storageCfg = await getStorageConfig();
  const check = validateCloudDocumentFile(req.file.buffer, req.file.originalname, req.file.mimetype, {
    maxSizeMb: Math.min(16, storageCfg.max_upload_size_mb),
    allowedExtensions: ['.pdf', '.jpg', '.jpeg', '.png', '.webp'],
  });
  if (!check.valid) {
    res.status(400).json({ error: check.error || 'Only PDF, JPG, PNG, and WEBP attachments up to 16MB are allowed.' });
    return;
  }
  const saved = await uploadCloudObject({
    schoolId,
    ownerUserId: req.user!.id,
    bucket: 'general-attachments',
    entityType: 'whatsapp_attachment',
    entityId: String(Date.now()),
    originalFilename: path.basename(req.file.originalname).slice(0, 180),
    buffer: req.file.buffer,
    mimeType: check.detectedMime,
    ext: check.ext,
    isImageMedia: check.isImage,
    accessLevel: 'PRIVATE',
  });
  const signed = await createSignedDownloadUrl(saved, 86400);
  res.status(201).json({
    fileUuid: saved.file_uuid,
    filename: saved.original_filename,
    mimeType: saved.mime_type,
    mediaUrl: signed.signedUrl,
  });
});

whatsappRouter.post(
  '/school/whatsapp/campaigns',
  ...schoolWa,
  rateLimit(20, 60_000),
  async (req, res) => {
    const schoolId = req.effectiveSchoolId!;
    const b = (req.body || {}) as Record<string, unknown>;
    const title = String(b.title || 'School Announcement').trim();
    const messageBody = String(b.messageBody || '').trim();
    if (!messageBody) {
      res.status(400).json({ error: 'Message body is required.' });
      return;
    }

    const result = await enqueueWhatsappCampaign({
      schoolId,
      createdBy: req.user!.id,
      title,
      category: String(b.category || 'ANNOUNCEMENT').toUpperCase(),
      messageBody,
      target: (b.target || {}) as WhatsappTargetSpec,
      templateId: b.templateId ? parsePositiveId(b.templateId) : null,
      mediaFileUuid: b.mediaFileUuid ? String(b.mediaFileUuid) : '',
      mediaUrl: b.mediaUrl ? String(b.mediaUrl) : '',
      mediaFilename: b.mediaFilename ? String(b.mediaFilename) : '',
      mediaMime: b.mediaMime ? String(b.mediaMime) : '',
      scheduledAt: b.scheduledAt ? String(b.scheduledAt) : null,
      portalUrl: await getPublicBaseUrl(req),
    });

    if (result.status !== 'SCHEDULED') {
      await processWhatsappQueueBatch(15).catch(() => {});
    }

    await logAudit({
      schoolId,
      actorUserId: req.user!.id,
      entityType: 'whatsapp_campaign',
      entityId: result.campaignId,
      action: result.status === 'SCHEDULED' ? 'WHATSAPP_CAMPAIGN_SCHEDULED' : 'WHATSAPP_CAMPAIGN_ENQUEUED',
      details: { title, total: result.total, queued: result.queued, skippedOptOut: result.skippedOptOut },
      ipAddress: req.ip,
    });

    res.status(201).json({ campaign: result });
  }
);

whatsappRouter.get('/school/whatsapp/campaigns', ...schoolWa, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const campaigns = await db
    .prepare(
      `SELECT c.*, u.full_name AS created_by_name
       FROM whatsapp_campaigns c
       LEFT JOIN users u ON u.id = c.created_by
       WHERE c.school_id = ?
       ORDER BY c.id DESC LIMIT 100`
    )
    .all(schoolId);
  res.json({ campaigns });
});

whatsappRouter.post('/school/whatsapp/campaigns/:id/cancel', ...schoolWa, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid campaign id.' });
    return;
  }
  const result = await cancelWhatsappCampaign(id, req.effectiveSchoolId!);
  res.json({ ok: true, ...result });
});

whatsappRouter.get('/school/whatsapp/messages', ...schoolWa, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const conds: string[] = [`school_id = ?`];
  const params: unknown[] = [schoolId];
  if (req.query.status) {
    conds.push(`status = ?`);
    params.push(String(req.query.status).toUpperCase());
  }
  if (req.query.campaignId) {
    const cid = parsePositiveId(req.query.campaignId);
    if (cid) {
      conds.push(`campaign_id = ?`);
      params.push(cid);
    }
  }
  const messages = await db
    .prepare(
      `SELECT id, campaign_id, recipient_name, recipient_role, recipient_phone, direction,
              sender_kind, category, status, error_code, error_message, body_text,
              scheduled_at, sent_at, delivered_at, read_at, created_at
       FROM whatsapp_messages
       WHERE ${conds.join(' AND ')}
       ORDER BY id DESC LIMIT 150`
    )
    .all(...params);
  res.json({ messages });
});

whatsappRouter.get('/school/whatsapp/consents', ...schoolWa, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const consents = await db
    .prepare(`SELECT * FROM whatsapp_consents WHERE school_id = ? ORDER BY updated_at DESC LIMIT 150`)
    .all(schoolId);
  res.json({ consents });
});

whatsappRouter.put('/school/whatsapp/consents', ...schoolWa, async (req, res) => {
  const schoolId = req.effectiveSchoolId!;
  const b = (req.body || {}) as Record<string, unknown>;
  const phone = await setWhatsappConsent({
    schoolId,
    phone: String(b.phone || ''),
    optedIn: Boolean(b.opted_in),
    reason: String(b.reason || '').slice(0, 300),
    source: 'SCHOOL_ADMIN',
  });
  res.json({ ok: true, phone });
});
