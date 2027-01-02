import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { db, logAudit, SAAS_PROOFS_DIR } from '../db.ts';
import {
  authenticate,
  escapeHtml,
  getAllowedSuperAdminEmails,
  getAuthPolicySettings,
  hashPassword,
  hashToken,
  isAllowedSuperAdminEmailAsync,
  rateLimit,
  refreshSuperAdminAllowlistCache,
  requireRoles,
  requireSchoolContext,
  validateUploadedFile,
  verifyPassword,
  wrapRouterAsync,
} from '../security.ts';
import { getResolvedDomainConfig } from '../services/domainConfigService.ts';
import {
  getResolvedSmtpConfig,
  processSubscriptionExpiryNotifications,
  sendEmailNotification,
} from '../services/notificationService.ts';
import {
  activateSchoolFromApplication,
  computeEndDates,
  generateSaasAppNumber,
  generateSaasSubmissionRef,
  getAuthPortalSettingsFromRow,
  getEditorialGuidesFromRow,
  getEffectiveSchoolSubscription,
  getPlatformSettings,
  getPwaSettingsFromRow,
  getRegistrationPolicyFromRow,
  parseJsonSafe,
  SaasLimitError,
  SaasPlanRow,
  SaasPlatformSettings,
  syncModuleSettingsFromPlan,
} from '../services/saasService.ts';
import { readLegacyOrCloudBuffer, uploadCloudObject } from '../services/storageService.ts';
import { getGuideStatus, getOrGenerateVerifiedGuide } from '../services/guideRegistryService.ts';

function csvEscape(value: unknown): string {
  let s = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export const saasControlRouter = wrapRouterAsync(Router());

const SAAS_SETTINGS_MISSING_COL_DDL: Record<string, string> = {
  pwa_settings_json: `text NOT NULL DEFAULT '{}'`,
  editorial_guides_json: `text NOT NULL DEFAULT '[]'`,
  auth_portal_settings_json: `text NOT NULL DEFAULT '{}'`,
  registration_settings_json: `text NOT NULL DEFAULT '{}'`,
  email_templates_json: `text NOT NULL DEFAULT '{}'`,
  platform_initialized: `integer NOT NULL DEFAULT 0`,
  platform_initialized_at: `text`,
  platform_initialized_by: `integer`,
  expiry_reminder_days_json: `text NOT NULL DEFAULT '[14,7,3,1,0,-3]'`,
  expiry_email_subject_en: `text NOT NULL DEFAULT ''`,
  expiry_email_subject_fr: `text NOT NULL DEFAULT ''`,
  expiry_email_tpl_en: `text NOT NULL DEFAULT ''`,
  expiry_email_tpl_fr: `text NOT NULL DEFAULT ''`,
};

const SAAS_BOOL_COLUMNS = new Set([
  'registration_enabled',
  'auto_expire_enabled',
  'mtn_momo_enabled',
  'orange_money_enabled',
  'require_proof_upload',
  'require_transaction_ref',
  'require_admin_approval',
  'cookie_consent_enabled',
  'sitemap_enabled',
  'adsense_enabled',
  'platform_initialized',
]);

function coercePgParam(
  value: unknown,
  dataType: string,
  udtName: string
): { expr: string; param: unknown } {
  const dt = (dataType || '').toLowerCase();
  const udt = (udtName || '').toLowerCase();

  if (dt === 'boolean' || udt === 'bool') {
    const b = value === true || value === 1 || value === '1' || String(value).toLowerCase() === 'true';
    return { expr: '?::boolean', param: b };
  }
  if (dt === 'integer' || dt === 'smallint' || udt === 'int4' || udt === 'int2') {
    if (value === null || value === undefined || value === '') return { expr: '?::integer', param: null };
    if (typeof value === 'boolean') return { expr: '?::integer', param: value ? 1 : 0 };
    const n = Number(value);
    return { expr: '?::integer', param: Number.isFinite(n) ? Math.round(n) : null };
  }
  if (dt === 'bigint' || udt === 'int8') {
    if (value === null || value === undefined || value === '') return { expr: '?::bigint', param: null };
    if (typeof value === 'boolean') return { expr: '?::bigint', param: value ? 1 : 0 };
    const n = Number(value);
    return { expr: '?::bigint', param: Number.isFinite(n) ? Math.round(n) : null };
  }
  if (dt === 'timestamp with time zone' || udt === 'timestamptz') {
    if (value === null || value === undefined || value === '') return { expr: '?::timestamptz', param: null };
    const d = value instanceof Date ? value : new Date(String(value));
    return { expr: '?::timestamptz', param: Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString() };
  }
  if (dt === 'timestamp without time zone' || udt === 'timestamp') {
    if (value === null || value === undefined || value === '') return { expr: '?::timestamp', param: null };
    const d = value instanceof Date ? value : new Date(String(value));
    const iso = Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
    return { expr: '?::timestamp', param: iso.slice(0, 19).replace('T', ' ') };
  }
  if (dt === 'jsonb' || udt === 'jsonb') {
    const rawStr =
      typeof value === 'string'
        ? value
        : value === null || value === undefined
          ? '{}'
          : JSON.stringify(value);
    try {
      JSON.parse(rawStr);
      return { expr: '?::jsonb', param: rawStr };
    } catch {
      return { expr: '?::jsonb', param: JSON.stringify(rawStr) };
    }
  }
  if (dt === 'json' || udt === 'json') {
    const rawStr =
      typeof value === 'string'
        ? value
        : value === null || value === undefined
          ? '{}'
          : JSON.stringify(value);
    try {
      JSON.parse(rawStr);
      return { expr: '?::json', param: rawStr };
    } catch {
      return { expr: '?::json', param: JSON.stringify(rawStr) };
    }
  }
  if (value === null || value === undefined) return { expr: '?::text', param: null };
  if (value instanceof Date) return { expr: '?::text', param: value.toISOString() };
  if (typeof value === 'boolean') return { expr: '?::text', param: value ? '1' : '0' };
  return { expr: '?::text', param: String(value) };
}

async function updateSaasPlatformSettingsRow(updates: Record<string, unknown>): Promise<{ changes: number }> {
  const entries = Object.entries(updates).filter(([col]) => /^[a-z_][a-z0-9_]*$/.test(col));
  if (entries.length === 0) return { changes: 0 };

  const runDirect = async () => {
    const setSql = entries.map(([col]) => `"${col}" = ?`).join(', ');
    const params = entries.map(([, val]) => val);
    return db.prepare(`UPDATE saas_platform_settings SET ${setSql} WHERE id = 1`).run(...params);
  };

  try {
    const res = await runDirect();
    if (res.changes > 0) return res;
    await db.prepare(`INSERT OR IGNORE INTO saas_platform_settings (id) VALUES (1)`).run();
    return runDirect();
  } catch (err) {
    const code = String((err as { code?: string })?.code || '');
    if (code !== '42804' && code !== '42703' && code !== '22P02' && code !== '22007') {
      throw err;
    }

    console.warn(
      `[KRR GLOBAL] Retrying saas_platform_settings update with live PostgreSQL column coercion (code=${code}): ${(err as Error)?.message}`
    );

    if (code === '42703') {
      for (const [col] of entries) {
        const ddl = SAAS_SETTINGS_MISSING_COL_DDL[col];
        if (!ddl) continue;
        try {
          await db.exec(`ALTER TABLE "saas_platform_settings" ADD COLUMN IF NOT EXISTS "${col}" ${ddl};`);
        } catch {
          // ignore if column already exists or DB restricts DDL
        }
      }
    }

    const colRows = (await db
      .prepare(
        `SELECT column_name, data_type, udt_name
         FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = 'saas_platform_settings'`
      )
      .all()) as Array<{ column_name: string; data_type: string; udt_name: string }>;

    const metaMap = new Map(colRows.map((r) => [String(r.column_name), { dataType: r.data_type, udtName: r.udt_name }]));
    const setClauses: string[] = [];
    const params: unknown[] = [];

    for (const [col, val] of entries) {
      const meta = metaMap.get(col);
      if (!meta) continue;
      const coerced = coercePgParam(val, meta.dataType, meta.udtName);
      setClauses.push(`"${col}" = ${coerced.expr}`);
      params.push(coerced.param);
    }

    if (setClauses.length === 0) throw err;

    const runCoerced = async () =>
      db.prepare(`UPDATE saas_platform_settings SET ${setClauses.join(', ')} WHERE id = 1`).run(...params);

    const res = await runCoerced();
    if (res.changes > 0) return res;
    await db.prepare(`INSERT OR IGNORE INTO saas_platform_settings (id) VALUES (1)`).run();
    return runCoerced();
  }
}

const uploadProof = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function sanitizePublicSettings(raw: SaasPlatformSettings) {
  return {
    platform_name: raw.platform_name,
    platform_tagline_en: raw.platform_tagline_en,
    platform_tagline_fr: raw.platform_tagline_fr,
    company_legal_name: raw.company_legal_name,
    support_email: raw.support_email,
    support_phone: raw.support_phone,
    company_address: raw.company_address,
    registration_enabled: Boolean(raw.registration_enabled),
    default_currency: raw.default_currency,
    default_duration_days: raw.default_duration_days,
    default_grace_days: raw.default_grace_days,
    trial_policy_note: raw.trial_policy_note,
    upgrade_policy_note: raw.upgrade_policy_note,
    mtn_momo_enabled: Boolean(raw.mtn_momo_enabled),
    mtn_momo_number: raw.mtn_momo_enabled ? raw.mtn_momo_number : '',
    mtn_momo_account_name: raw.mtn_momo_enabled ? raw.mtn_momo_account_name : '',
    mtn_momo_instructions: raw.mtn_momo_enabled ? raw.mtn_momo_instructions : '',
    orange_money_enabled: Boolean(raw.orange_money_enabled),
    orange_money_number: raw.orange_money_enabled ? raw.orange_money_number : '',
    orange_money_account_name: raw.orange_money_enabled ? raw.orange_money_account_name : '',
    orange_money_instructions: raw.orange_money_enabled ? raw.orange_money_instructions : '',
    accepted_currencies: parseJsonSafe<string[]>(raw.accepted_currencies_json, ['XAF']),
    require_proof_upload: Boolean(raw.require_proof_upload),
    require_transaction_ref: Boolean(raw.require_transaction_ref),
    required_fields: parseJsonSafe<string[]>(raw.required_fields_json, []),
    required_docs: parseJsonSafe<string[]>(raw.required_docs_json, []),
    hero_headline_en: raw.hero_headline_en,
    hero_headline_fr: raw.hero_headline_fr,
    hero_subheadline_en: raw.hero_subheadline_en,
    hero_subheadline_fr: raw.hero_subheadline_fr,
    overview_title_en: raw.overview_title_en,
    overview_title_fr: raw.overview_title_fr,
    overview_body_en: raw.overview_body_en,
    overview_body_fr: raw.overview_body_fr,
    features: parseJsonSafe<Array<Record<string, string>>>(raw.features_json, []),
    benefits: parseJsonSafe<Array<{ role_en: string; role_fr: string; points_en: string[]; points_fr: string[] }>>(
      raw.benefits_json,
      []
    ),
    onboarding_steps: parseJsonSafe<Array<{ step: string; title_en: string; title_fr: string; desc_en: string; desc_fr: string }>>(
      raw.onboarding_steps_json,
      []
    ),
    payment_explanation_en: raw.payment_explanation_en,
    payment_explanation_fr: raw.payment_explanation_fr,
    faqs: parseJsonSafe<Array<{ q_en: string; q_fr: string; a_en: string; a_fr: string }>>(raw.faqs_json, []),
    visible_sections: parseJsonSafe<Record<string, boolean>>(raw.visible_sections_json, {
      overview: true,
      features: true,
      benefits: true,
      pricing: true,
      onboarding: true,
      payment_guide: true,
      faq: true,
      contact: true,
      verify: true,
      schools_directory: false,
    }),
    about_content_en: raw.about_content_en,
    about_content_fr: raw.about_content_fr,
    privacy_policy_en: raw.privacy_policy_en,
    privacy_policy_fr: raw.privacy_policy_fr,
    terms_content_en: raw.terms_content_en,
    terms_content_fr: raw.terms_content_fr,
    payment_policy_en: raw.payment_policy_en,
    payment_policy_fr: raw.payment_policy_fr,
    cookie_notice_en: raw.cookie_notice_en,
    cookie_notice_fr: raw.cookie_notice_fr,
    cookie_consent_enabled: Boolean(raw.cookie_consent_enabled),
    seo_title: raw.seo_title,
    seo_meta_description: raw.seo_meta_description,
    seo_keywords: raw.seo_keywords,
    canonical_base_url: raw.canonical_base_url,
    og_title: raw.og_title,
    og_description: raw.og_description,
    og_image_url: raw.og_image_url,
    robots_directive: raw.robots_directive,
    sitemap_enabled: Boolean(raw.sitemap_enabled),
    adsense_publisher_id: raw.adsense_enabled ? raw.adsense_publisher_id : '',
    adsense_enabled: Boolean(raw.adsense_enabled),
    footer_copyright: raw.footer_copyright,
    platform_initialized: Boolean(raw.platform_initialized),
    auth_portal_settings: getAuthPortalSettingsFromRow(raw),
    registration_settings: getRegistrationPolicyFromRow(raw),
    pwa_settings: getPwaSettingsFromRow(raw),
    editorial_guides: getEditorialGuidesFromRow(raw, true),
  };
}

function renderTemplate(tpl: string, vars: Record<string, string>): string {
  let out = tpl || '';
  for (const [k, v] of Object.entries(vars)) {
    out = out.split(`{${k}}`).join(v);
  }
  return out;
}

// ===========================================================================
// 1. PUBLIC COMMERCIAL SAAS PORTAL & 7-STEP ONBOARDING ENDPOINTS
// ===========================================================================

saasControlRouter.get('/public/saas-portal', async (_req, res) => {
  const [settings, smtpCfg] = await Promise.all([
    getPlatformSettings(),
    getResolvedSmtpConfig(),
  ]);
  const plans = (await db
    .prepare(`SELECT * FROM saas_subscription_plans WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`)
    .all()) as SaasPlanRow[];

  res.json({
    settings: {
      ...sanitizePublicSettings(settings),
      contact_smtp_configured: Boolean(smtpCfg.configured),
    },
    plans: plans.map((p) => ({
      ...p,
      allowed_modules: parseJsonSafe<Record<string, boolean>>(p.allowed_modules_json, {}),
      features: parseJsonSafe<string[]>(p.features_json, []),
    })),
  });
});

// Step 2 & 3: Submit school onboarding application -> PENDING_PAYMENT (never activates immediately!)
saasControlRouter.post('/public/school-applications', rateLimit(15, 60_000), async (req, res) => {
  const settings = await getPlatformSettings();
  if (!settings.registration_enabled) {
    res.status(403).json({
      error: 'New school registrations are currently paused by platform administration. Contact support for assistance.',
    });
    return;
  }

  const {
    planId,
    schoolName,
    schoolType,
    registrationNumber,
    country,
    city,
    address,
    schoolPhone,
    schoolEmail,
    currency,
    adminFullName,
    adminEmail,
    adminPhone,
    password,
    language,
    extraFields,
    saveDraft,
  } = req.body ?? {};

  const plan = (await db
    .prepare(`SELECT * FROM saas_subscription_plans WHERE id = ? AND is_active = 1`)
    .get(Number(planId))) as SaasPlanRow | undefined;
  if (!plan) {
    res.status(400).json({ error: 'Please select an active subscription plan.' });
    return;
  }

  const authPolicy = await getAuthPolicySettings();
  const minPwLen = Math.max(8, authPolicy.auth_min_password_length);

  if (!schoolName || !adminFullName || !adminEmail || !password || String(password).length < minPwLen) {
    res.status(400).json({
      error: `School name, administrator full name, email, and password (min ${minPwLen} chars) are required.`,
    });
    return;
  }

  const cleanEmail = String(adminEmail).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Please provide a valid administrator email address.' });
    return;
  }

  // Enforce configurable required fields from Super Admin settings
  const reqFields = parseJsonSafe<string[]>(settings.required_fields_json, []);
  const fieldValues: Record<string, unknown> = {
    schoolName,
    schoolType,
    country,
    city,
    schoolPhone,
    adminFullName,
    adminEmail: cleanEmail,
    adminPhone,
    password,
  };
  for (const rf of reqFields) {
    if (!fieldValues[rf] || String(fieldValues[rf]).trim() === '') {
      res.status(400).json({ error: `Required field missing: ${rf}` });
      return;
    }
  }

  if (await db.prepare(`SELECT id FROM users WHERE email = ?`).get(cleanEmail)) {
    res.status(409).json({ error: 'An account with this administrator email already exists. Please sign in instead.' });
    return;
  }

  const existingPending = (await db
    .prepare(
      `SELECT id, application_number, status FROM saas_school_applications
       WHERE admin_email = ? AND status NOT IN ('PAYMENT_REJECTED', 'EXPIRED', 'SUSPENDED')
       ORDER BY id DESC LIMIT 1`
    )
    .get(cleanEmail)) as { id: number; application_number: string; status: string } | undefined;

  if (existingPending) {
    res.status(409).json({
      error: `An application (${existingPending.application_number}, status: ${existingPending.status}) already exists for ${cleanEmail}. Use the Application Tracker to upload payment proof or check status.`,
      applicationNumber: existingPending.application_number,
    });
    return;
  }

  const appNumber = generateSaasAppNumber();
  const initialStatus = saveDraft ? 'DRAFT' : 'PENDING_PAYMENT';
  const cleanCurrency = String(currency || plan.currency || settings.default_currency || 'XAF')
    .toUpperCase()
    .slice(0, 6);

  const insert = await db
    .prepare(
      `INSERT INTO saas_school_applications (
        application_number, plan_id, billing_period, school_name, school_type, registration_number,
        country, city, address, school_phone, school_email, currency, admin_full_name, admin_email,
        admin_phone, admin_password_hash, language, extra_fields_json, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      appNumber,
      plan.id,
      plan.billing_period,
      String(schoolName).trim(),
      String(schoolType || 'BILINGUAL_SECONDARY').trim(),
      String(registrationNumber || '').trim(),
      String(country || 'CM').trim(),
      String(city || '').trim(),
      String(address || '').trim(),
      String(schoolPhone || adminPhone || '').trim(),
      String(schoolEmail || cleanEmail).trim(),
      cleanCurrency,
      String(adminFullName).trim(),
      cleanEmail,
      String(adminPhone || '').trim(),
      hashPassword(String(password)),
      language === 'fr' ? 'fr' : 'en',
      JSON.stringify(extraFields ?? {}),
      initialStatus
    );

  const appId = Number(insert.lastInsertRowid);
  await logAudit({
    schoolId: null,
    actorUserId: null,
    entityType: 'saas_application',
    entityId: appId,
    action: 'SAAS_APPLICATION_CREATED',
    details: { applicationNumber: appNumber, planCode: plan.code, status: initialStatus },
    ipAddress: req.ip,
  });

  if (!saveDraft) {
    const bodyText = renderTemplate(settings.email_app_submitted_tpl, {
      applicationNumber: appNumber,
      schoolName: String(schoolName).trim(),
      planName: plan.name_en,
    });
    await sendEmailNotification({
      schoolId: null,
      to: cleanEmail,
      subject: `[${settings.platform_name}] School Application Received – ${appNumber}`,
      category: 'SAAS_APPLICATION_SUBMITTED',
      html: `<p>Dear ${escapeHtml(String(adminFullName).trim())},</p><p>${escapeHtml(bodyText)}</p><p>Plan: <strong>${escapeHtml(plan.name_en)}</strong> (${escapeHtml(plan.price)} ${escapeHtml(plan.currency)})</p>`,
    });
  }

  res.status(201).json({
    id: appId,
    applicationNumber: appNumber,
    status: initialStatus,
    plan: {
      id: plan.id,
      code: plan.code,
      name_en: plan.name_en,
      name_fr: plan.name_fr,
      billing_period: plan.billing_period,
      duration_days: plan.duration_days,
      price: plan.price,
      currency: plan.currency,
    },
    paymentChannels: {
      mtnMomo: settings.mtn_momo_enabled
        ? {
            enabled: true,
            accountName: settings.mtn_momo_account_name,
            phoneNumber: settings.mtn_momo_number,
            instructions: settings.mtn_momo_instructions,
          }
        : { enabled: false },
      orangeMoney: settings.orange_money_enabled
        ? {
            enabled: true,
            accountName: settings.orange_money_account_name,
            phoneNumber: settings.orange_money_number,
            instructions: settings.orange_money_instructions,
          }
        : { enabled: false },
    },
  });
});

// Optional supporting school accreditation/authorization document upload
saasControlRouter.post(
  '/public/school-applications/:appNumber/documents',
  rateLimit(15, 60_000),
  uploadProof.single('file'),
  async (req, res) => {
    const cleanEmail = String(req.body?.adminEmail || '').trim().toLowerCase();
    const app = (await db
      .prepare(`SELECT id, admin_email, status FROM saas_school_applications WHERE application_number = ?`)
      .get(req.params.appNumber)) as { id: number; admin_email: string; status: string } | undefined;

    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (!cleanEmail || app.admin_email !== cleanEmail) {
      res.status(403).json({ error: 'Administrator email verification failed for this application.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Document file is required.' });
      return;
    }

    const check = validateUploadedFile(req.file.buffer, req.file.originalname, req.file.mimetype);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const storedName = `saas_doc_${crypto.randomUUID()}${check.ext}`;
    const sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

    await uploadCloudObject({
      schoolId: null,
      ownerUserId: null,
      bucket: 'school-documents',
      entityType: 'saas_application_document',
      entityId: app.id,
      originalFilename: path.basename(req.file.originalname).slice(0, 180),
      buffer: req.file.buffer,
      mimeType: check.detectedMime,
      ext: check.ext,
      isImageMedia: check.detectedMime.startsWith('image/'),
      accessLevel: 'PRIVATE',
      legacyMirrorDir: SAAS_PROOFS_DIR,
      legacyStoredFilename: storedName,
    });

    const docType = String(req.body?.docType || 'AUTHORIZATION_LETTER').toUpperCase().slice(0, 40);
    const ins = await db
      .prepare(
        `INSERT INTO saas_application_documents (application_id, doc_type, original_filename, stored_filename, mime_type, size_bytes, sha256)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(app.id, docType, path.basename(req.file.originalname).slice(0, 180), storedName, check.detectedMime, req.file.buffer.length, sha256);

    res.status(201).json({ documentId: Number(ins.lastInsertRowid), docType });
  }
);

// Step 4: Upload Mobile Money payment proof screenshot & transaction ref -> PAYMENT_UNDER_REVIEW
saasControlRouter.post(
  '/public/school-applications/:appNumber/payment-proof',
  rateLimit(20, 60_000),
  uploadProof.single('proof'),
  async (req, res) => {
    const settings = await getPlatformSettings();
    const { adminEmail, paymentMethod, amountSubmitted, transactionRef, paymentDate, senderNumber, notes } = req.body ?? {};
    const cleanEmail = String(adminEmail || '').trim().toLowerCase();

    const app = (await db
      .prepare(`SELECT * FROM saas_school_applications WHERE application_number = ?`)
      .get(req.params.appNumber)) as Record<string, unknown> | undefined;

    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (!cleanEmail || String(app.admin_email).toLowerCase() !== cleanEmail) {
      res.status(403).json({ error: 'Administrator email verification failed for this application.' });
      return;
    }
    if (['ACTIVE', 'APPROVED'].includes(String(app.status))) {
      res.status(409).json({ error: 'This school application is already approved and active.' });
      return;
    }

    if (!['MTN_MOMO', 'ORANGE_MONEY'].includes(String(paymentMethod))) {
      res.status(400).json({ error: 'Select a valid payment method (MTN_MOMO or ORANGE_MONEY).' });
      return;
    }
    if (paymentMethod === 'MTN_MOMO' && !settings.mtn_momo_enabled) {
      res.status(400).json({ error: 'MTN Mobile Money is currently disabled for SaaS subscriptions.' });
      return;
    }
    if (paymentMethod === 'ORANGE_MONEY' && !settings.orange_money_enabled) {
      res.status(400).json({ error: 'Orange Money is currently disabled for SaaS subscriptions.' });
      return;
    }

    const amount = Number(amountSubmitted);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Valid positive payment amount is required.' });
      return;
    }

    const cleanTxRef = String(transactionRef || '').trim();
    if (settings.require_transaction_ref && !cleanTxRef) {
      res.status(400).json({ error: 'Transaction reference ID is required.' });
      return;
    }

    if (cleanTxRef) {
      const dupTx = (await db
        .prepare(
          `SELECT id, submission_ref FROM saas_payment_submissions
           WHERE LOWER(transaction_ref) = LOWER(?) AND status != 'REJECTED'`
        )
        .get(cleanTxRef)) as { id: number; submission_ref: string } | undefined;
      if (dupTx) {
        res.status(409).json({ error: `Transaction reference "${cleanTxRef}" has already been submitted.` });
        return;
      }
    }

    if (settings.require_proof_upload && !req.file) {
      res.status(400).json({ error: 'Please attach a payment confirmation screenshot or PDF proof.' });
      return;
    }

    const submissionRef = generateSaasSubmissionRef();
    let storedFilename = '';
    let origFilename = '';
    let mimeType = '';
    let sizeBytes = 0;
    let sha256 = '';

    if (req.file) {
      const check = validateUploadedFile(req.file.buffer, req.file.originalname, req.file.mimetype);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      storedFilename = `saas_proof_${crypto.randomUUID()}${check.ext}`;
      origFilename = path.basename(req.file.originalname).slice(0, 180);
      mimeType = check.detectedMime;
      sizeBytes = req.file.buffer.length;
      sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

      await uploadCloudObject({
        schoolId: null,
        ownerUserId: null,
        bucket: 'financial-documents',
        entityType: 'saas_payment_proof',
        entityId: submissionRef,
        originalFilename: origFilename,
        buffer: req.file.buffer,
        mimeType,
        ext: check.ext,
        isImageMedia: mimeType.startsWith('image/'),
        accessLevel: 'PRIVATE',
        legacyMirrorDir: SAAS_PROOFS_DIR,
        legacyStoredFilename: storedFilename,
      });
    }

    const plan = (await db
      .prepare(`SELECT id, name_en, currency FROM saas_subscription_plans WHERE id = ?`)
      .get(app.plan_id)) as { id: number; name_en: string; currency: string };

    await db.transaction(async () => {
      await db.prepare(
        `INSERT INTO saas_payment_submissions (
          submission_ref, application_id, plan_id, purpose, payment_method, amount_submitted, currency,
          transaction_ref, payment_date, sender_number, notes,
          proof_stored_filename, proof_original_filename, proof_mime_type, proof_size_bytes, proof_sha256, status
        ) VALUES (?, ?, ?, 'NEW_SCHOOL', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW')`
      ).run(
        submissionRef,
        app.id,
        plan.id,
        paymentMethod,
        amount,
        String(app.currency || plan.currency || 'XAF'),
        cleanTxRef,
        String(paymentDate || new Date().toISOString().slice(0, 10)).trim(),
        String(senderNumber || '').trim(),
        String(notes || '').trim(),
        storedFilename,
        origFilename,
        mimeType,
        sizeBytes,
        sha256
      );

      await db.prepare(
        `UPDATE saas_school_applications SET status = 'PAYMENT_UNDER_REVIEW', updated_at = datetime('now') WHERE id = ?`
      ).run(app.id);

      await logAudit({
        schoolId: null,
        actorUserId: null,
        entityType: 'saas_payment',
        entityId: submissionRef,
        action: 'SAAS_PAYMENT_PROOF_SUBMITTED',
        details: {
          applicationNumber: app.application_number,
          paymentMethod,
          amount,
          transactionRef: cleanTxRef,
        },
        ipAddress: req.ip,
      });
    });

    const alertEmail = settings.payment_alert_email || settings.support_email;
    if (alertEmail) {
      await sendEmailNotification({
        schoolId: null,
        to: alertEmail,
        subject: `[${settings.platform_name}] New Subscription Payment Proof – ${String(app.application_number)}`,
        category: 'SAAS_ADMIN_PAYMENT_ALERT',
        html: `<p>School <strong>${escapeHtml(String(app.school_name))}</strong> (${escapeHtml(String(app.application_number))}) submitted a <strong>${escapeHtml(paymentMethod)}</strong> proof of <strong>${escapeHtml(amount)} ${escapeHtml(String(app.currency))}</strong> (Tx Ref: ${escapeHtml(cleanTxRef)}).</p><p>Review and verify manually in the Super Admin SaaS Control Center before activation.</p>`,
      });
    }

    res.status(201).json({
      submissionRef,
      applicationNumber: app.application_number,
      status: 'PAYMENT_UNDER_REVIEW',
    });
  }
);

// Public Application Status Tracker (requires BOTH applicationNumber AND adminEmail)
saasControlRouter.post('/public/school-applications/track', rateLimit(25, 60_000), async (req, res) => {
  const appNumber = String(req.body?.applicationNumber || '').trim().toUpperCase();
  const cleanEmail = String(req.body?.adminEmail || '').trim().toLowerCase();

  if (!appNumber || !cleanEmail) {
    res.status(400).json({ error: 'Both application number and administrator email are required.' });
    return;
  }

  const app = (await db
    .prepare(
      `SELECT a.id, a.application_number, a.plan_id, a.billing_period, a.school_name, a.school_type,
              a.city, a.country, a.currency, a.admin_full_name, a.admin_email, a.status,
              a.assigned_school_id, a.info_request_message, a.rejection_reason, a.reviewed_at, a.activated_at, a.created_at,
              p.code AS plan_code, p.name_en AS plan_name_en, p.name_fr AS plan_name_fr, p.price AS plan_price, p.currency AS plan_currency, p.duration_days
       FROM saas_school_applications a
       JOIN saas_subscription_plans p ON p.id = a.plan_id
       WHERE UPPER(a.application_number) = ? AND LOWER(a.admin_email) = ?`
    )
    .get(appNumber, cleanEmail)) as Record<string, unknown> | undefined;

  if (!app) {
    res.status(404).json({ error: 'No matching school application found for that number and administrator email.' });
    return;
  }

  const submissions = await db
    .prepare(
      `SELECT id, submission_ref, payment_method, amount_submitted, currency, transaction_ref, payment_date,
              sender_number, proof_original_filename, status, confirmed_amount, reviewer_notes, created_at, verified_at
       FROM saas_payment_submissions
       WHERE application_id = ?
       ORDER BY created_at DESC`
    )
    .all(app.id);

  const settings = await getPlatformSettings();
  res.json({
    application: app,
    submissions,
    paymentChannels: sanitizePublicSettings(settings),
  });
});

// ===========================================================================
// 2. AUTHENTICATED TENANT SUBSCRIPTION STATUS & SELF-RENEWAL / UPGRADE PROOF
// ===========================================================================

saasControlRouter.get('/school/subscription', authenticate, requireSchoolContext, async (req, res) => {
  const sid = req.effectiveSchoolId!;
  const effective = await getEffectiveSchoolSubscription(sid);
  const history = await db
    .prepare(
      `SELECT h.*, p.name_en AS plan_name_en, p.code AS plan_code
       FROM saas_subscription_history h
       LEFT JOIN saas_subscription_plans p ON p.id = h.plan_id
       WHERE h.school_id = ?
       ORDER BY h.created_at DESC`
    )
    .all(sid);
  const payments = await db
    .prepare(
      `SELECT s.*, p.name_en AS plan_name_en
       FROM saas_payment_submissions s
       JOIN saas_subscription_plans p ON p.id = s.plan_id
       WHERE s.school_id = ?
       ORDER BY s.created_at DESC`
    )
    .all(sid);
  const availablePlans = (await db
    .prepare(`SELECT * FROM saas_subscription_plans WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`)
    .all()) as SaasPlanRow[];
  const settings = sanitizePublicSettings(await getPlatformSettings());

  res.json({
    ...effective,
    history,
    payments,
    availablePlans,
    paymentChannels: {
      mtnMomo: settings.mtn_momo_enabled
        ? {
            enabled: true,
            accountName: settings.mtn_momo_account_name,
            phoneNumber: settings.mtn_momo_number,
            instructions: settings.mtn_momo_instructions,
          }
        : { enabled: false },
      orangeMoney: settings.orange_money_enabled
        ? {
            enabled: true,
            accountName: settings.orange_money_account_name,
            phoneNumber: settings.orange_money_number,
            instructions: settings.orange_money_instructions,
          }
        : { enabled: false },
    },
  });
});

saasControlRouter.post(
  '/school/subscription/renewal-proof',
  authenticate,
  requireSchoolContext,
  requireRoles('platform_super_admin', 'school_owner', 'principal', 'bursar'),
  uploadProof.single('proof'),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const settings = await getPlatformSettings();
    const { planId, purpose, paymentMethod, amountSubmitted, transactionRef, paymentDate, senderNumber, notes } = req.body ?? {};

    const targetPlan = (await db
      .prepare(`SELECT * FROM saas_subscription_plans WHERE id = ? AND is_active = 1`)
      .get(Number(planId))) as SaasPlanRow | undefined;
    if (!targetPlan) {
      res.status(400).json({ error: 'Selected active subscription plan not found.' });
      return;
    }

    const cleanPurpose = ['RENEWAL', 'UPGRADE', 'DOWNGRADE'].includes(String(purpose || '').toUpperCase())
      ? (String(purpose).toUpperCase() as 'RENEWAL' | 'UPGRADE' | 'DOWNGRADE')
      : 'RENEWAL';

    if (cleanPurpose === 'UPGRADE' && !targetPlan.allow_upgrade) {
      res.status(403).json({ error: 'Upgrading to this plan is disabled by platform policy.' });
      return;
    }
    if (cleanPurpose === 'DOWNGRADE' && !targetPlan.allow_downgrade) {
      res.status(403).json({ error: 'Downgrading to this plan is disabled by platform policy.' });
      return;
    }

    if (!['MTN_MOMO', 'ORANGE_MONEY'].includes(String(paymentMethod))) {
      res.status(400).json({ error: 'Valid paymentMethod (MTN_MOMO or ORANGE_MONEY) is required.' });
      return;
    }

    const amount = Number(amountSubmitted);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Valid positive amountSubmitted is required.' });
      return;
    }
    const cleanTxRef = String(transactionRef || '').trim();
    if (!cleanTxRef) {
      res.status(400).json({ error: 'Transaction reference is required.' });
      return;
    }

    const dup = await db
      .prepare(`SELECT id FROM saas_payment_submissions WHERE LOWER(transaction_ref) = LOWER(?) AND status != 'REJECTED'`)
      .get(cleanTxRef);
    if (dup) {
      res.status(409).json({ error: 'This transaction reference has already been submitted.' });
      return;
    }

    if (settings.require_proof_upload && !req.file) {
      res.status(400).json({ error: 'Payment confirmation screenshot or PDF is required.' });
      return;
    }

    const submissionRef = generateSaasSubmissionRef();
    let storedFilename = '';
    let origFilename = '';
    let mimeType = '';
    let sizeBytes = 0;
    let sha256 = '';
    if (req.file) {
      const check = validateUploadedFile(req.file.buffer, req.file.originalname, req.file.mimetype);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      storedFilename = `saas_renew_${crypto.randomUUID()}${check.ext}`;
      origFilename = path.basename(req.file.originalname).slice(0, 180);
      mimeType = check.detectedMime;
      sizeBytes = req.file.buffer.length;
      sha256 = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

      await uploadCloudObject({
        schoolId: sid,
        ownerUserId: req.user!.id,
        bucket: 'financial-documents',
        entityType: 'saas_renewal_proof',
        entityId: submissionRef,
        originalFilename: origFilename,
        buffer: req.file.buffer,
        mimeType,
        ext: check.ext,
        isImageMedia: mimeType.startsWith('image/'),
        accessLevel: 'PRIVATE',
        legacyMirrorDir: SAAS_PROOFS_DIR,
        legacyStoredFilename: storedFilename,
      });
    }

    await db.prepare(
      `INSERT INTO saas_payment_submissions (
        submission_ref, school_id, plan_id, purpose, payment_method, amount_submitted, currency,
        transaction_ref, payment_date, sender_number, notes,
        proof_stored_filename, proof_original_filename, proof_mime_type, proof_size_bytes, proof_sha256, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW')`
    ).run(
      submissionRef,
      sid,
      targetPlan.id,
      cleanPurpose,
      paymentMethod,
      amount,
      targetPlan.currency,
      cleanTxRef,
      String(paymentDate || new Date().toISOString().slice(0, 10)).trim(),
      String(senderNumber || '').trim(),
      String(notes || '').trim(),
      storedFilename,
      origFilename,
      mimeType,
      sizeBytes,
      sha256
    );

    await logAudit({
      schoolId: sid,
      actorUserId: req.user!.id,
      entityType: 'saas_renewal',
      entityId: submissionRef,
      action: `SAAS_${cleanPurpose}_PROOF_SUBMITTED`,
      details: { planCode: targetPlan.code, amount, paymentMethod, transactionRef: cleanTxRef },
      ipAddress: req.ip,
    });

    res.status(201).json({ submissionRef, status: 'PENDING_REVIEW' });
  }
);

// ===========================================================================
// 3. PLATFORM SUPER ADMIN CONTROL CENTER ENDPOINTS
// ===========================================================================

saasControlRouter.get('/saas/overview', authenticate, requireRoles('platform_super_admin'), async (_req, res) => {
  const schoolsTotal = Number(((await db.prepare(`SELECT COUNT(*) AS cnt FROM schools`).get()) as { cnt: number }).cnt);
  const activeSchools = Number(
    ((await db.prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE is_active = 1 AND subscription_status IN ('ACTIVE', 'TRIAL', 'GRACE_PERIOD')`).get()) as { cnt: number }).cnt
  );
  const expiredSchools = Number(((await db.prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE subscription_status = 'EXPIRED'`).get()) as { cnt: number }).cnt);
  const suspendedSchools = Number(((await db.prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE subscription_status = 'SUSPENDED' OR is_active = 0`).get()) as { cnt: number }).cnt);
  const pendingApps = Number(
    ((await db.prepare(`SELECT COUNT(*) AS cnt FROM saas_school_applications WHERE status IN ('PENDING_PAYMENT', 'PAYMENT_UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED')`).get()) as { cnt: number }).cnt
  );
  const pendingProofs = Number(
    ((await db.prepare(`SELECT COUNT(*) AS cnt FROM saas_payment_submissions WHERE status = 'PENDING_REVIEW'`).get()) as { cnt: number }).cnt
  );
  const totalSaasRevenue = Number(
    ((await db.prepare(`SELECT COALESCE(SUM(COALESCE(confirmed_amount, amount_submitted)), 0) AS total FROM saas_payment_submissions WHERE status = 'APPROVED'`).get()) as { total: number }).total
  );

  res.json({
    schoolsTotal,
    activeSchools,
    expiredSchools,
    suspendedSchools,
    pendingApps,
    pendingProofs,
    totalSaasRevenue,
  });
});

function formatSaasSettingsResponse(raw: SaasPlatformSettings) {
  const normalizedFlags: Record<string, number> = {};
  const rawRec = raw as unknown as Record<string, unknown>;
  for (const col of SAAS_BOOL_COLUMNS) {
    const v = rawRec[col];
    normalizedFlags[col] = v === true || Number(v) === 1 || String(v).toLowerCase() === 'true' ? 1 : 0;
  }
  return {
    ...raw,
    ...normalizedFlags,
    accepted_currencies: parseJsonSafe<string[]>(raw.accepted_currencies_json, ['XAF']),
    required_fields: parseJsonSafe<string[]>(raw.required_fields_json, []),
    required_docs: parseJsonSafe<string[]>(raw.required_docs_json, []),
    features: parseJsonSafe(raw.features_json, []),
    benefits: parseJsonSafe(raw.benefits_json, []),
    onboarding_steps: parseJsonSafe(raw.onboarding_steps_json, []),
    faqs: parseJsonSafe(raw.faqs_json, []),
    visible_sections: parseJsonSafe(raw.visible_sections_json, {}),
    expiry_reminder_days: parseJsonSafe<number[]>(raw.expiry_reminder_days_json, [14, 7, 3, 1, 0, -3]),
    platform_initialized: normalizedFlags.platform_initialized === 1,
    auth_portal_settings: getAuthPortalSettingsFromRow(raw),
    registration_settings: getRegistrationPolicyFromRow(raw),
    pwa_settings: getPwaSettingsFromRow(raw),
    editorial_guides: getEditorialGuidesFromRow(raw, false),
  };
}

saasControlRouter.get('/saas/settings', authenticate, requireRoles('platform_super_admin'), async (_req, res) => {
  const raw = await getPlatformSettings();
  res.json({ settings: formatSaasSettingsResponse(raw) });
});

saasControlRouter.put('/saas/settings', authenticate, requireRoles('platform_super_admin'), async (req, res) => {
  const b = req.body ?? {};
  const rawPubId =
    b.adsense_publisher_id !== undefined && b.adsense_publisher_id !== null
      ? String(b.adsense_publisher_id).trim()
      : undefined;
  const cleanPubId =
    rawPubId && /^pub-\d{10,20}$/i.test(rawPubId)
      ? `ca-${rawPubId.toLowerCase()}`
      : rawPubId;
  if (cleanPubId && !/^ca-pub-\d{10,20}$/i.test(cleanPubId)) {
    res.status(400).json({ error: 'AdSense Publisher ID must follow the format ca-pub-XXXXXXXXXXXXXXXX.' });
    return;
  }

  const current = await getPlatformSettings();
  const str = (key: keyof typeof current, fallback?: string) =>
    b[key] !== undefined && b[key] !== null
      ? String(b[key])
      : fallback !== undefined
        ? fallback
        : String(current[key] ?? '');
  const boolInt = (key: keyof typeof current) => {
    const raw = b[key] !== undefined && b[key] !== null ? b[key] : current[key];
    return raw === true || Number(raw) === 1 || String(raw).toLowerCase() === 'true' ? 1 : 0;
  };
  const intNum = (key: keyof typeof current, min = 0) => {
    const raw = b[key];
    const val = raw !== undefined && raw !== null && raw !== '' ? Number(raw) : Number(current[key] ?? 0);
    return Math.max(min, Number.isFinite(val) ? Math.round(val) : min);
  };
  const jsonStr = (bodyKey: string, colKey: keyof typeof current) => {
    const parseOrStringify = (value: unknown, fallback: string) => {
      if (typeof value === 'string') {
        try {
          JSON.parse(value);
          return value;
        } catch {
          return fallback;
        }
      }
      return JSON.stringify(value);
    };
    if (b[bodyKey] !== undefined && b[bodyKey] !== null) {
      return parseOrStringify(b[bodyKey], String(current[colKey] ?? '[]'));
    }
    if (b[colKey] !== undefined && b[colKey] !== null) {
      return parseOrStringify(b[colKey], String(current[colKey] ?? '[]'));
    }
    return String(current[colKey] ?? '[]');
  };

  const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const nextInitialized = boolInt('platform_initialized');
  const currentInitFlag =
    (current as unknown as Record<string, unknown>).platform_initialized === true ||
    Number(current.platform_initialized ?? 0) === 1;
  const rawInitAt = current.platform_initialized_at as unknown;
  const existingInitAt =
    rawInitAt === null || rawInitAt === undefined || rawInitAt === ''
      ? null
      : rawInitAt instanceof Date
        ? rawInitAt.toISOString()
        : String(rawInitAt);
  const rawInitBy = Number(current.platform_initialized_by);
  const existingInitBy = Number.isInteger(rawInitBy) && rawInitBy > 0 ? rawInitBy : null;
  const actorUserId = Number.isInteger(Number(req.user?.id)) && Number(req.user?.id) > 0 ? Number(req.user!.id) : null;

  const upd = await updateSaasPlatformSettingsRow({
    platform_name: str('platform_name'),
    platform_tagline_en: str('platform_tagline_en'),
    platform_tagline_fr: str('platform_tagline_fr'),
    company_legal_name: str('company_legal_name'),
    support_email: str('support_email'),
    support_phone: str('support_phone'),
    company_address: str('company_address'),
    registration_enabled: boolInt('registration_enabled'),
    default_currency: str('default_currency').toUpperCase().slice(0, 6),
    default_duration_days: intNum('default_duration_days', 1),
    auto_expire_enabled: boolInt('auto_expire_enabled'),
    default_grace_days: intNum('default_grace_days', 0),
    trial_policy_note: str('trial_policy_note'),
    upgrade_policy_note: str('upgrade_policy_note'),
    mtn_momo_enabled: boolInt('mtn_momo_enabled'),
    mtn_momo_number: str('mtn_momo_number'),
    mtn_momo_account_name: str('mtn_momo_account_name'),
    mtn_momo_instructions: str('mtn_momo_instructions'),
    orange_money_enabled: boolInt('orange_money_enabled'),
    orange_money_number: str('orange_money_number'),
    orange_money_account_name: str('orange_money_account_name'),
    orange_money_instructions: str('orange_money_instructions'),
    accepted_currencies_json: jsonStr('accepted_currencies', 'accepted_currencies_json'),
    require_proof_upload: boolInt('require_proof_upload'),
    require_transaction_ref: boolInt('require_transaction_ref'),
    payment_alert_email: str('payment_alert_email'),
    required_fields_json: jsonStr('required_fields', 'required_fields_json'),
    required_docs_json: jsonStr('required_docs', 'required_docs_json'),
    require_admin_approval: boolInt('require_admin_approval'),
    email_app_submitted_tpl: str('email_app_submitted_tpl'),
    email_more_info_tpl: str('email_more_info_tpl'),
    email_rejected_tpl: str('email_rejected_tpl'),
    email_activated_tpl: str('email_activated_tpl'),
    hero_headline_en: str('hero_headline_en'),
    hero_headline_fr: str('hero_headline_fr'),
    hero_subheadline_en: str('hero_subheadline_en'),
    hero_subheadline_fr: str('hero_subheadline_fr'),
    overview_title_en: str('overview_title_en'),
    overview_title_fr: str('overview_title_fr'),
    overview_body_en: str('overview_body_en'),
    overview_body_fr: str('overview_body_fr'),
    features_json: jsonStr('features', 'features_json'),
    benefits_json: jsonStr('benefits', 'benefits_json'),
    onboarding_steps_json: jsonStr('onboarding_steps', 'onboarding_steps_json'),
    payment_explanation_en: str('payment_explanation_en'),
    payment_explanation_fr: str('payment_explanation_fr'),
    faqs_json: jsonStr('faqs', 'faqs_json'),
    visible_sections_json: jsonStr('visible_sections', 'visible_sections_json'),
    about_content_en: str('about_content_en'),
    about_content_fr: str('about_content_fr'),
    privacy_policy_en: str('privacy_policy_en'),
    privacy_policy_fr: str('privacy_policy_fr'),
    terms_content_en: str('terms_content_en'),
    terms_content_fr: str('terms_content_fr'),
    payment_policy_en: str('payment_policy_en'),
    payment_policy_fr: str('payment_policy_fr'),
    cookie_notice_en: str('cookie_notice_en'),
    cookie_notice_fr: str('cookie_notice_fr'),
    cookie_consent_enabled: boolInt('cookie_consent_enabled'),
    seo_title: str('seo_title'),
    seo_meta_description: str('seo_meta_description'),
    seo_keywords: str('seo_keywords'),
    canonical_base_url: str('canonical_base_url'),
    og_title: str('og_title'),
    og_description: str('og_description'),
    og_image_url: str('og_image_url'),
    robots_directive: str('robots_directive'),
    sitemap_enabled: boolInt('sitemap_enabled'),
    adsense_publisher_id: cleanPubId !== undefined ? cleanPubId : current.adsense_publisher_id,
    adsense_enabled: boolInt('adsense_enabled'),
    footer_copyright: str('footer_copyright'),
    expiry_reminder_days_json: jsonStr('expiry_reminder_days', 'expiry_reminder_days_json'),
    expiry_email_subject_en: str('expiry_email_subject_en'),
    expiry_email_subject_fr: str('expiry_email_subject_fr'),
    expiry_email_tpl_en: str('expiry_email_tpl_en'),
    expiry_email_tpl_fr: str('expiry_email_tpl_fr'),
    auth_portal_settings_json: jsonStr('auth_portal_settings', 'auth_portal_settings_json'),
    registration_settings_json: jsonStr('registration_settings', 'registration_settings_json'),
    email_templates_json: jsonStr('email_templates', 'email_templates_json'),
    pwa_settings_json: jsonStr('pwa_settings', 'pwa_settings_json'),
    editorial_guides_json: jsonStr('editorial_guides', 'editorial_guides_json'),
    platform_initialized: nextInitialized,
    platform_initialized_at: nextInitialized === 1 && !currentInitFlag ? nowUtc : existingInitAt,
    platform_initialized_by: nextInitialized === 1 && !currentInitFlag ? actorUserId : existingInitBy,
    updated_at: nowUtc,
  });

  if (upd.changes === 0) {
    throw new Error('Failed to persist platform SaaS settings to PostgreSQL (row id=1 was not updated).');
  }

  await logAudit({
    schoolId: null,
    actorUserId: req.user!.id,
    entityType: 'saas_platform_settings',
    entityId: 1,
    action: 'SAAS_PLATFORM_SETTINGS_UPDATED',
    details: { updatedKeys: Object.keys(b) },
    ipAddress: req.ip,
  });

  res.json({ settings: formatSaasSettingsResponse(await getPlatformSettings()) });
});

// Subscription Plan CRUD
saasControlRouter.get('/saas/plans', authenticate, requireRoles('platform_super_admin'), async (_req, res) => {
  const plans = await db
    .prepare(
      `SELECT p.*,
              (SELECT COUNT(*) FROM school_subscriptions ss WHERE ss.plan_id = p.id) AS assigned_count,
              (SELECT COUNT(*) FROM saas_school_applications sa WHERE sa.plan_id = p.id) AS application_count
       FROM saas_subscription_plans p
       ORDER BY p.sort_order ASC, p.id ASC`
    )
    .all();
  res.json({ plans });
});

saasControlRouter.post('/saas/plans', authenticate, requireRoles('platform_super_admin'), async (req, res) => {
  const b = req.body ?? {};
  const code = String(b.code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_');
  const nameEn = String(b.name_en || b.nameEn || '').trim();
  if (!code || !nameEn) {
    res.status(400).json({ error: 'Plan code and English name are required.' });
    return;
  }

  const period = ['MONTHLY', 'TERMLY', 'ANNUAL', 'CUSTOM'].includes(String(b.billing_period || 'ANNUAL').toUpperCase())
    ? String(b.billing_period || 'ANNUAL').toUpperCase()
    : 'ANNUAL';
  const safeInt = (raw: unknown, fallback: number, min: number) => {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(min, Math.round(n)) : fallback;
  };
  const safeNum = (raw: unknown, fallback: number, min: number) => {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(min, n) : fallback;
  };
  const durationDays = safeInt(b.duration_days, period === 'MONTHLY' ? 30 : period === 'TERMLY' ? 120 : 365, 1);
  const allowedModulesJson =
    b.allowed_modules && typeof b.allowed_modules === 'object' && !Array.isArray(b.allowed_modules)
      ? JSON.stringify(b.allowed_modules)
      : typeof b.allowed_modules_json === 'string' && b.allowed_modules_json.trim()
        ? b.allowed_modules_json
        : '{}';

  try {
    const ins = await db
      .prepare(
        `INSERT INTO saas_subscription_plans (
          code, name_en, name_fr, description_en, description_fr, billing_period, duration_days,
          price, currency, max_students, max_staff, storage_limit_mb, allowed_modules_json, features_json,
          trial_enabled, trial_days, grace_period_days, expired_mode, allow_upgrade, allow_downgrade,
          is_featured, is_active, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        nameEn,
        String(b.name_fr || b.nameFr || nameEn).trim(),
        String(b.description_en || b.descriptionEn || '').trim(),
        String(b.description_fr || b.descriptionFr || '').trim(),
        period,
        durationDays,
        safeNum(b.price, 0, 0),
        String(b.currency || 'XAF').toUpperCase().slice(0, 6),
        safeInt(b.max_students, 500, 1),
        safeInt(b.max_staff, 50, 1),
        safeInt(b.storage_limit_mb, 2048, 64),
        allowedModulesJson,
        Array.isArray(b.features) ? JSON.stringify(b.features) : typeof b.features_json === 'string' && b.features_json.trim() ? b.features_json : '[]',
        b.trial_enabled ? 1 : 0,
        safeInt(b.trial_days, 0, 0),
        safeInt(b.grace_period_days, 7, 0),
        b.expired_mode === 'SUSPENDED' ? 'SUSPENDED' : 'READ_ONLY',
        b.allow_upgrade === false || b.allow_upgrade === 0 ? 0 : 1,
        b.allow_downgrade === false || b.allow_downgrade === 0 ? 0 : 1,
        b.is_featured ? 1 : 0,
        b.is_active === false || b.is_active === 0 ? 0 : 1,
        safeInt(b.sort_order, 10, 0)
      );
    const created = await db.prepare(`SELECT * FROM saas_subscription_plans WHERE id = ?`).get(ins.lastInsertRowid);
    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'saas_plan',
      entityId: Number(ins.lastInsertRowid),
      action: 'SAAS_PLAN_CREATED',
      details: { code, price: b.price },
      ipAddress: req.ip,
    });
    res.status(201).json({ plan: created });
  } catch (err) {
    const e = err as { code?: string; message?: string };
    const isUnique =
      e?.code === '23505' || /unique|duplicate key/i.test(String(e?.message || ''));
    if (isUnique) {
      res.status(409).json({ error: `A subscription plan with code "${code}" already exists.` });
      return;
    }
    throw err;
  }
});

saasControlRouter.patch('/saas/plans/:id', authenticate, requireRoles('platform_super_admin'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = (await db.prepare(`SELECT * FROM saas_subscription_plans WHERE id = ?`).get(id)) as SaasPlanRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Subscription plan not found.' });
    return;
  }

  const b = req.body ?? {};
  const period =
    b.billing_period && ['MONTHLY', 'TERMLY', 'ANNUAL', 'CUSTOM'].includes(String(b.billing_period).toUpperCase())
      ? String(b.billing_period).toUpperCase()
      : existing.billing_period;

  const safeInt = (raw: unknown, fallback: number, min: number) => {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(min, Math.round(n)) : fallback;
  };
  const safeNum = (raw: unknown, fallback: number, min: number) => {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(min, n) : fallback;
  };

  await db.prepare(
    `UPDATE saas_subscription_plans SET
      name_en = ?, name_fr = ?, description_en = ?, description_fr = ?,
      billing_period = ?, duration_days = ?, price = ?, currency = ?,
      max_students = ?, max_staff = ?, storage_limit_mb = ?,
      allowed_modules_json = ?, features_json = ?,
      trial_enabled = ?, trial_days = ?, grace_period_days = ?, expired_mode = ?,
      allow_upgrade = ?, allow_downgrade = ?, is_featured = ?, is_active = ?, sort_order = ?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    b.name_en !== undefined ? String(b.name_en).trim() : existing.name_en,
    b.name_fr !== undefined ? String(b.name_fr).trim() : existing.name_fr,
    b.description_en !== undefined ? String(b.description_en).trim() : existing.description_en,
    b.description_fr !== undefined ? String(b.description_fr).trim() : existing.description_fr,
    period,
    safeInt(b.duration_days, existing.duration_days, 1),
    safeNum(b.price, existing.price, 0),
    b.currency !== undefined ? String(b.currency).toUpperCase().slice(0, 6) : existing.currency,
    safeInt(b.max_students, existing.max_students, 1),
    safeInt(b.max_staff, existing.max_staff, 1),
    safeInt(b.storage_limit_mb, existing.storage_limit_mb, 64),
    b.allowed_modules && typeof b.allowed_modules === 'object' && !Array.isArray(b.allowed_modules)
      ? JSON.stringify(b.allowed_modules)
      : typeof b.allowed_modules_json === 'string' && b.allowed_modules_json.trim()
        ? b.allowed_modules_json
        : existing.allowed_modules_json,
    Array.isArray(b.features)
      ? JSON.stringify(b.features)
      : typeof b.features_json === 'string' && b.features_json.trim()
        ? b.features_json
        : existing.features_json,
    b.trial_enabled !== undefined ? (b.trial_enabled ? 1 : 0) : existing.trial_enabled,
    safeInt(b.trial_days, existing.trial_days, 0),
    safeInt(b.grace_period_days, existing.grace_period_days, 0),
    b.expired_mode !== undefined ? (b.expired_mode === 'SUSPENDED' ? 'SUSPENDED' : 'READ_ONLY') : existing.expired_mode,
    b.allow_upgrade !== undefined ? (b.allow_upgrade ? 1 : 0) : existing.allow_upgrade,
    b.allow_downgrade !== undefined ? (b.allow_downgrade ? 1 : 0) : existing.allow_downgrade,
    b.is_featured !== undefined ? (b.is_featured ? 1 : 0) : existing.is_featured,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    safeInt(b.sort_order, existing.sort_order, 0),
    id
  );

  const updatedPlan = (await db.prepare(`SELECT * FROM saas_subscription_plans WHERE id = ?`).get(id)) as SaasPlanRow;
  let syncedSubscriptions = 0;
  if (b.syncActiveSubscriptions !== false) {
    const syncRes = await db
      .prepare(
        `UPDATE school_subscriptions
         SET max_students = ?, max_staff = ?, storage_limit_mb = ?,
             allowed_modules_json = ?, expired_mode = ?, updated_at = datetime('now')
         WHERE plan_id = ? AND status IN ('ACTIVE', 'TRIAL', 'GRACE_PERIOD')`
      )
      .run(
        updatedPlan.max_students,
        updatedPlan.max_staff,
        updatedPlan.storage_limit_mb,
        updatedPlan.allowed_modules_json,
        updatedPlan.expired_mode,
        id
      );
    syncedSubscriptions = syncRes.changes;
    if (syncedSubscriptions > 0) {
      const affectedSchools = (await db
        .prepare(
          `SELECT DISTINCT school_id FROM school_subscriptions
           WHERE plan_id = ? AND status IN ('ACTIVE', 'TRIAL', 'GRACE_PERIOD')`
        )
        .all(id)) as Array<{ school_id: number }>;
      for (const s of affectedSchools) {
        await syncModuleSettingsFromPlan(Number(s.school_id), updatedPlan.allowed_modules_json);
      }
    }
  }

  await logAudit({
    schoolId: null,
    actorUserId: req.user!.id,
    entityType: 'saas_plan',
    entityId: id,
    action: 'SAAS_PLAN_UPDATED',
    details: { code: existing.code, syncedSubscriptions },
    ipAddress: req.ip,
  });

  res.json({ plan: updatedPlan, syncedSubscriptions });
});

saasControlRouter.delete('/saas/plans/:id', authenticate, requireRoles('platform_super_admin'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = (await db.prepare(`SELECT * FROM saas_subscription_plans WHERE id = ?`).get(id)) as SaasPlanRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Subscription plan not found.' });
    return;
  }

  const subCount = Number(((await db.prepare(`SELECT COUNT(*) AS cnt FROM school_subscriptions WHERE plan_id = ?`).get(id)) as { cnt: number }).cnt);
  const appCount = Number(((await db.prepare(`SELECT COUNT(*) AS cnt FROM saas_school_applications WHERE plan_id = ?`).get(id)) as { cnt: number }).cnt);

  if (subCount > 0 || appCount > 0) {
    await db.prepare(`UPDATE saas_subscription_plans SET is_active = 0, updated_at = datetime('now') WHERE id = ?`).run(id);
    res.json({
      ok: true,
      archived: true,
      message: 'Plan is linked to existing schools or applications and was safely archived (deactivated) instead of deleted.',
    });
    return;
  }

  await db.prepare(`DELETE FROM saas_subscription_plans WHERE id = ?`).run(id);
  res.json({ ok: true, deleted: true });
});

// Applications & Payment Verification Queue
saasControlRouter.get('/saas/applications', authenticate, requireRoles('platform_super_admin'), async (req, res) => {
  const status = String(req.query.status || '').trim();
  const sql = status
    ? `SELECT a.*, p.code AS plan_code, p.name_en AS plan_name_en, p.price AS plan_price, p.currency AS plan_currency, p.duration_days,
              s.slug AS assigned_school_slug
       FROM saas_school_applications a
       JOIN saas_subscription_plans p ON p.id = a.plan_id
       LEFT JOIN schools s ON s.id = a.assigned_school_id
       WHERE a.status = ?
       ORDER BY a.updated_at DESC`
    : `SELECT a.*, p.code AS plan_code, p.name_en AS plan_name_en, p.price AS plan_price, p.currency AS plan_currency, p.duration_days,
              s.slug AS assigned_school_slug
       FROM saas_school_applications a
       JOIN saas_subscription_plans p ON p.id = a.plan_id
       LEFT JOIN schools s ON s.id = a.assigned_school_id
       ORDER BY a.updated_at DESC`;

  const apps = (status ? await db.prepare(sql).all(status) : await db.prepare(sql).all()) as Array<Record<string, unknown>>;
  const enriched = [];
  for (const a of apps) {
    const submissions = await db
      .prepare(`SELECT * FROM saas_payment_submissions WHERE application_id = ? ORDER BY created_at DESC`)
      .all(a.id);
    const documents = await db
      .prepare(`SELECT id, doc_type, original_filename, mime_type, size_bytes, created_at FROM saas_application_documents WHERE application_id = ?`)
      .all(a.id);
    const ownerEmail = String(a.admin_email || '').trim().toLowerCase();
    const ownerUser = ownerEmail
      ? ((await db
          .prepare(
            `SELECT id, is_active, must_change_password, (CASE WHEN password_hash IS NOT NULL AND password_hash <> '' THEN 1 ELSE 0 END) AS has_pw
             FROM users WHERE LOWER(email) = ? LIMIT 1`
          )
          .get(ownerEmail)) as { id: number; is_active: number; must_change_password: number; has_pw: number } | undefined)
      : undefined;
    enriched.push({
      ...a,
      admin_password_hash: undefined,
      admin_user_id: ownerUser?.id ?? null,
      admin_has_password: ownerUser ? Number(ownerUser.has_pw) === 1 : Boolean(a.admin_password_hash),
      admin_must_change_password: ownerUser ? Number(ownerUser.must_change_password) === 1 : false,
      admin_is_active: ownerUser ? Number(ownerUser.is_active) === 1 : false,
      paymentSubmissions: submissions,
      documents,
    });
  }

  const renewalPayments = await db
    .prepare(
      `SELECT sp.*, sc.name AS school_name, sc.slug AS school_slug, p.code AS plan_code, p.name_en AS plan_name_en, p.price AS plan_price
       FROM saas_payment_submissions sp
       JOIN schools sc ON sc.id = sp.school_id
       JOIN saas_subscription_plans p ON p.id = sp.plan_id
       WHERE sp.application_id IS NULL AND sp.school_id IS NOT NULL
       ORDER BY sp.created_at DESC`
    )
    .all();

  res.json({ applications: enriched, renewalPayments });
});

function generateTemporaryPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$!%*?';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[crypto.randomInt(0, pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

saasControlRouter.post(
  '/saas/applications/:id/set-temp-password',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const appId = Number(req.params.id);
    const app = (await db
      .prepare(`SELECT id, application_number, school_name, admin_full_name, admin_email, admin_phone, language, assigned_school_id, status FROM saas_school_applications WHERE id = ?`)
      .get(appId)) as
      | {
          id: number;
          application_number: string;
          school_name: string;
          admin_full_name: string;
          admin_email: string;
          admin_phone: string;
          language: string;
          assigned_school_id: number | null;
          status: string;
        }
      | undefined;
    if (!app) {
      res.status(404).json({ error: 'School application not found.' });
      return;
    }

    const policy = await getAuthPolicySettings();
    const minLen = Math.max(8, Number(policy.auth_min_password_length || 8));
    const provided = req.body?.tempPassword ? String(req.body.tempPassword).trim() : '';
    if (provided && provided.length < minLen) {
      res.status(400).json({ error: `Temporary password must be at least ${minLen} characters.` });
      return;
    }
    const tempPassword = provided || generateTemporaryPassword(Math.max(12, minLen));
    const cleanEmail = String(app.admin_email || '').trim().toLowerCase();
    const hashed = hashPassword(tempPassword);

    const existingUser = (await db
      .prepare(`SELECT id, school_id, full_name, email, role FROM users WHERE LOWER(email) = ? LIMIT 1`)
      .get(cleanEmail)) as
      | { id: number; school_id: number | null; full_name: string; email: string; role: string }
      | undefined;

    if (existingUser?.role === 'platform_super_admin') {
      res.status(403).json({ error: 'Cannot issue a temporary password for a Platform Super Admin here.' });
      return;
    }

    let targetUserId: number | null = existingUser?.id ?? null;
    let targetRole = existingUser?.role || 'school_owner';
    let targetSchoolId: number | null = existingUser?.school_id ?? app.assigned_school_id ?? null;
    let sessionsRevoked = 0;
    let pendingActivation = false;

    await db.transaction(async () => {
      if (existingUser) {
        await db
          .prepare(
            `UPDATE users
             SET password_hash = ?,
                 must_change_password = 1,
                 email_verified = 1,
                 is_active = 1,
                 suspended_reason = '',
                 last_password_changed_at = datetime('now')
             WHERE id = ?`
          )
          .run(hashed, existingUser.id);
        await db
          .prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`)
          .run(existingUser.id);
        await db
          .prepare(`UPDATE account_verification_tokens SET verified_at = datetime('now') WHERE user_id = ? AND verified_at IS NULL`)
          .run(existingUser.id);
        const del = await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(existingUser.id);
        sessionsRevoked = Number(del.changes || 0);
      } else if (app.assigned_school_id) {
        const ins = await db
          .prepare(
            `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, is_active, email_verified, must_change_password, last_password_changed_at)
             VALUES (?, ?, ?, ?, ?, 'school_owner', ?, 1, 1, 1, datetime('now'))`
          )
          .run(
            app.assigned_school_id,
            String(app.admin_full_name || app.school_name).trim(),
            cleanEmail,
            String(app.admin_phone || '').trim(),
            hashed,
            app.language === 'fr' ? 'fr' : 'en'
          );
        targetUserId = Number(ins.lastInsertRowid);
        targetRole = 'school_owner';
        targetSchoolId = app.assigned_school_id;
      } else {
        pendingActivation = true;
      }

      await db
        .prepare(`UPDATE saas_school_applications SET admin_password_hash = ?, updated_at = datetime('now') WHERE id = ?`)
        .run(hashed, appId);

      await logAudit({
        schoolId: targetSchoolId,
        actorUserId: req.user!.id,
        entityType: 'saas_application',
        entityId: appId,
        action: 'SAAS_TEMP_PASSWORD_ISSUED',
        details: {
          applicationNumber: app.application_number,
          targetEmail: cleanEmail,
          targetUserId,
          targetRole,
          mustChangePassword: true,
          sessionsRevoked,
          pendingActivation,
        },
        ipAddress: req.ip,
      });
    });

    res.json({
      ok: true,
      email: cleanEmail,
      fullName: existingUser?.full_name || app.admin_full_name,
      role: targetRole,
      userId: targetUserId,
      tempPassword,
      mustChangePassword: true,
      sessionsRevoked,
      pendingActivation,
    });
  }
);

saasControlRouter.get(
  '/saas/schools/:schoolId/accounts',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.schoolId);
    const school = (await db.prepare(`SELECT id, name, slug, email FROM schools WHERE id = ?`).get(schoolId)) as
      | { id: number; name: string; slug: string; email: string }
      | undefined;
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    const roleFilter = String(req.query.role || '').trim().toLowerCase();
    const q = String(req.query.q || '').trim().toLowerCase();

    const params: unknown[] = [schoolId];
    const where: string[] = [`u.school_id = ?`, `u.role <> 'platform_super_admin'`];
    if (roleFilter === 'parent') {
      where.push(`u.role = 'parent'`);
    } else if (roleFilter === 'admins') {
      where.push(`u.role IN ('school_owner', 'principal', 'vice_principal', 'school_admin', 'admin', 'bursar')`);
    } else if (roleFilter === 'staff') {
      where.push(`u.role NOT IN ('parent', 'student')`);
    } else if (roleFilter && roleFilter !== 'all') {
      where.push(`u.role = ?`);
      params.push(roleFilter);
    }
    if (q) {
      where.push(`(LOWER(u.full_name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(COALESCE(u.username, '')) LIKE ? OR LOWER(COALESCE(u.phone, '')) LIKE ?)`);
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    const accounts = await db
      .prepare(
        `SELECT u.id, u.full_name, u.email, u.username, u.phone, u.role, u.portal_key,
                u.is_active, u.email_verified, u.must_change_password, u.last_login_at, u.created_at
         FROM users u
         WHERE ${where.join(' AND ')}
         ORDER BY
           CASE u.role
             WHEN 'school_owner' THEN 1
             WHEN 'principal' THEN 2
             WHEN 'school_admin' THEN 3
             WHEN 'parent' THEN 4
             ELSE 5
           END,
           u.full_name ASC
         LIMIT 250`
      )
      .all(...params);

    res.json({ school, accounts });
  }
);

saasControlRouter.post(
  '/saas/schools/:schoolId/users/:userId/set-temp-password',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.schoolId);
    const userId = Number(req.params.userId);
    const target = (await db
      .prepare(`SELECT id, school_id, full_name, email, role FROM users WHERE id = ? AND school_id = ? LIMIT 1`)
      .get(userId, schoolId)) as
      | { id: number; school_id: number; full_name: string; email: string; role: string }
      | undefined;

    if (!target) {
      res.status(404).json({ error: 'User account not found in this school.' });
      return;
    }
    if (target.role === 'platform_super_admin') {
      res.status(403).json({ error: 'Cannot issue a temporary password for a Platform Super Admin here.' });
      return;
    }

    const policy = await getAuthPolicySettings();
    const minLen = Math.max(8, Number(policy.auth_min_password_length || 8));
    const provided = req.body?.tempPassword ? String(req.body.tempPassword).trim() : '';
    if (provided && provided.length < minLen) {
      res.status(400).json({ error: `Temporary password must be at least ${minLen} characters.` });
      return;
    }
    const tempPassword = provided || generateTemporaryPassword(Math.max(12, minLen));
    const hashed = hashPassword(tempPassword);
    let sessionsRevoked = 0;

    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE users
           SET password_hash = ?,
               must_change_password = 1,
               email_verified = 1,
               is_active = 1,
               suspended_reason = '',
               last_password_changed_at = datetime('now')
           WHERE id = ? AND school_id = ?`
        )
        .run(hashed, userId, schoolId);
      await db
        .prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL`)
        .run(userId);
      await db
        .prepare(`UPDATE account_verification_tokens SET verified_at = datetime('now') WHERE user_id = ? AND verified_at IS NULL`)
        .run(userId);
      const del = await db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
      sessionsRevoked = Number(del.changes || 0);

      await logAudit({
        schoolId,
        actorUserId: req.user!.id,
        entityType: 'user',
        entityId: userId,
        action: 'SAAS_USER_TEMP_PASSWORD_ISSUED',
        details: {
          targetEmail: target.email,
          targetRole: target.role,
          mustChangePassword: true,
          sessionsRevoked,
        },
        ipAddress: req.ip,
      });
    });

    res.json({
      ok: true,
      userId: target.id,
      email: target.email,
      fullName: target.full_name,
      role: target.role,
      tempPassword,
      mustChangePassword: true,
      sessionsRevoked,
    });
  }
);

saasControlRouter.get(
  '/saas/payments/:submissionId/proof',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const sub = (await db
      .prepare(`SELECT * FROM saas_payment_submissions WHERE id = ?`)
      .get(Number(req.params.submissionId))) as
      | { school_id: number | null; proof_stored_filename: string; proof_original_filename: string; proof_mime_type: string }
      | undefined;

    if (!sub || !sub.proof_stored_filename) {
      res.status(404).json({ error: 'Payment proof file not found.' });
      return;
    }

    try {
      const { buffer } = await readLegacyOrCloudBuffer({
        storedFilename: sub.proof_stored_filename,
        schoolId: sub.school_id ?? null,
        legacyDir: SAAS_PROOFS_DIR,
      });
      res.setHeader('Content-Type', sub.proof_mime_type || 'application/octet-stream');
      res.setHeader('Content-Disposition', `inline; filename="${sub.proof_original_filename.replace(/"/g, '')}"`);
      res.send(buffer);
    } catch {
      res.status(404).json({ error: 'Proof file missing from storage.' });
    }
  }
);

saasControlRouter.get(
  '/saas/applications/:appId/documents/:docId/download',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const doc = (await db
      .prepare(`SELECT * FROM saas_application_documents WHERE id = ? AND application_id = ?`)
      .get(Number(req.params.docId), Number(req.params.appId))) as
      | { stored_filename: string; original_filename: string; mime_type: string }
      | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    try {
      const { buffer } = await readLegacyOrCloudBuffer({
        storedFilename: doc.stored_filename,
        schoolId: null,
        legacyDir: SAAS_PROOFS_DIR,
      });
      res.setHeader('Content-Type', doc.mime_type);
      res.setHeader('Content-Disposition', `inline; filename="${doc.original_filename.replace(/"/g, '')}"`);
      res.send(buffer);
    } catch {
      res.status(404).json({ error: 'File missing from storage.' });
    }
  }
);

// Step 5 & 6: Manual Super Admin verification & atomic activation
saasControlRouter.post(
  '/saas/applications/:id/verify',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const appId = Number(req.params.id);
    const { action, paymentSubmissionId, confirmedAmount, reasonOrNote, tempPassword } = req.body ?? {};
    if (!['CONFIRM_ACTIVATE', 'REJECT', 'REQUEST_INFO'].includes(String(action))) {
      res.status(400).json({ error: 'Action must be CONFIRM_ACTIVATE, REJECT, or REQUEST_INFO.' });
      return;
    }

    const app = (await db
      .prepare(`SELECT * FROM saas_school_applications WHERE id = ?`)
      .get(appId)) as Record<string, unknown> | undefined;
    if (!app) {
      res.status(404).json({ error: 'School application not found.' });
      return;
    }

    const settings = await getPlatformSettings();
    const note = String(reasonOrNote || '').trim();

    if (action === 'CONFIRM_ACTIVATE') {
      const cleanTempPassword = tempPassword ? String(tempPassword).trim() : '';
      if (cleanTempPassword && cleanTempPassword.length < 8) {
        res.status(400).json({ error: 'Temporary password must be at least 8 characters.' });
        return;
      }
      const sub = paymentSubmissionId
        ? ((await db
            .prepare(`SELECT * FROM saas_payment_submissions WHERE id = ? AND application_id = ?`)
            .get(Number(paymentSubmissionId), appId)) as { id: number; amount_submitted: number } | undefined)
        : ((await db
            .prepare(
              `SELECT * FROM saas_payment_submissions WHERE application_id = ? ORDER BY created_at DESC LIMIT 1`
            )
            .get(appId)) as { id: number; amount_submitted: number } | undefined);

      if (!sub && settings.require_proof_upload) {
        res.status(400).json({ error: 'Cannot activate school without a submitted payment proof record.' });
        return;
      }

      try {
        const result = await activateSchoolFromApplication({
          applicationId: appId,
          paymentSubmissionId: sub?.id ?? null,
          confirmedAmount: confirmedAmount !== undefined ? Number(confirmedAmount) : sub?.amount_submitted,
          reviewerId: req.user!.id,
          adminNotes: note,
          ipAddress: req.ip || '',
        });

        let issuedTempPassword: string | undefined;
        if (cleanTempPassword) {
          await db
            .prepare(
              `UPDATE users
               SET password_hash = ?,
                   must_change_password = 1,
                   email_verified = 1,
                   is_active = 1,
                   last_password_changed_at = datetime('now')
               WHERE id = ?`
            )
            .run(hashPassword(cleanTempPassword), result.ownerUserId);
          issuedTempPassword = cleanTempPassword;
        }

        const domainCfg = await getResolvedDomainConfig();
        const baseUrl = settings.canonical_base_url || domainCfg.primaryDomainUrl || process.env.APP_URL || '';
        const msgBody = renderTemplate(settings.email_activated_tpl, {
          schoolName: String(app.school_name),
          applicationNumber: String(app.application_number),
          loginUrl: baseUrl || 'the KRR GLOBAL Sign In portal',
        });
        await sendEmailNotification({
          schoolId: result.schoolId,
          to: String(app.admin_email),
          subject: `[${settings.platform_name}] School Activated – ${String(app.school_name)}`,
          category: 'SAAS_SCHOOL_ACTIVATED',
          html: `<p>Dear ${escapeHtml(String(app.admin_full_name))},</p><p>${escapeHtml(msgBody)}</p>`,
        });

        res.json({
          ok: true,
          status: 'ACTIVE',
          ...result,
          ...(issuedTempPassword ? { tempPassword: issuedTempPassword, mustChangePassword: true } : {}),
        });
      } catch (err) {
        if (err instanceof SaasLimitError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        throw err;
      }
      return;
    }

    if (!note) {
      res.status(400).json({ error: 'Please provide a clear reason or instructions note for the applicant.' });
      return;
    }

    const nextAppStatus = action === 'REJECT' ? 'PAYMENT_REJECTED' : 'ADDITIONAL_INFO_REQUIRED';
    const nextSubStatus = action === 'REJECT' ? 'REJECTED' : 'ADDITIONAL_INFO_REQUIRED';

    await db.transaction(async () => {
      await db.prepare(
        `UPDATE saas_school_applications SET
          status = ?,
          rejection_reason = CASE WHEN ? = 'PAYMENT_REJECTED' THEN ? ELSE rejection_reason END,
          info_request_message = CASE WHEN ? = 'ADDITIONAL_INFO_REQUIRED' THEN ? ELSE info_request_message END,
          admin_notes = ?,
          reviewed_by = ?,
          reviewed_at = datetime('now'),
          updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextAppStatus, nextAppStatus, note, nextAppStatus, note, note, req.user!.id, appId);

      const targetSubId = paymentSubmissionId
        ? Number(paymentSubmissionId)
        : (
            (await db
              .prepare(`SELECT id FROM saas_payment_submissions WHERE application_id = ? ORDER BY created_at DESC LIMIT 1`)
              .get(appId)) as { id: number } | undefined
          )?.id;

      if (targetSubId) {
        await db.prepare(
          `UPDATE saas_payment_submissions SET
            status = ?, reviewer_notes = ?, verified_by = ?, verified_at = datetime('now')
           WHERE id = ?`
        ).run(nextSubStatus, note, req.user!.id, targetSubId);
      }

      await logAudit({
        schoolId: null,
        actorUserId: req.user!.id,
        entityType: 'saas_application',
        entityId: appId,
        action: `SAAS_APPLICATION_${nextAppStatus}`,
        details: { note },
        ipAddress: req.ip,
      });
    });

    const tpl = action === 'REJECT' ? settings.email_rejected_tpl : settings.email_more_info_tpl;
    const msg = renderTemplate(tpl, {
      applicationNumber: String(app.application_number),
      schoolName: String(app.school_name),
      note,
    });
    await sendEmailNotification({
      schoolId: null,
      to: String(app.admin_email),
      subject: `[${settings.platform_name}] Application Update – ${String(app.application_number)}`,
      category: `SAAS_${nextAppStatus}`,
      html: `<p>Dear ${escapeHtml(String(app.admin_full_name))},</p><p>${escapeHtml(msg)}</p>`,
    });

    res.json({ ok: true, status: nextAppStatus });
  }
);

// Super Admin subscription actions on existing schools (renew, extend, suspend, activate, change plan, verify renewal proof)
saasControlRouter.post(
  '/saas/schools/:id/subscription-action',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.id);
    const school = (await db.prepare(`SELECT * FROM schools WHERE id = ?`).get(schoolId)) as Record<string, unknown> | undefined;
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }

    const { action, planId, extendDays, paymentSubmissionId, confirmedAmount, notes } = req.body ?? {};
    const validActions = ['ACTIVATE', 'SUSPEND', 'RENEW', 'EXTEND', 'CHANGE_PLAN', 'EXPIRE', 'REJECT_RENEWAL'];
    if (!validActions.includes(String(action))) {
      res.status(400).json({ error: 'Invalid subscription action.' });
      return;
    }

    const currentSub = (await db
      .prepare(`SELECT * FROM school_subscriptions WHERE school_id = ? ORDER BY id DESC LIMIT 1`)
      .get(schoolId)) as
      | {
          id: number;
          plan_id: number | null;
          plan_name: string;
          ends_at: string | null;
          max_students: number;
          max_staff: number;
          storage_limit_mb: number;
          allowed_modules_json: string;
          expired_mode: string;
        }
      | undefined;

    if (action === 'REJECT_RENEWAL' && paymentSubmissionId) {
      const reason = String(notes || 'Payment proof could not be verified.');
      await db.prepare(
        `UPDATE saas_payment_submissions SET status = 'REJECTED', reviewer_notes = ?, verified_by = ?, verified_at = datetime('now')
         WHERE id = ? AND school_id = ?`
      ).run(reason, req.user!.id, Number(paymentSubmissionId), schoolId);
      res.json({ ok: true, status: 'REJECTED' });
      return;
    }

    if (action === 'SUSPEND' || action === 'EXPIRE') {
      const targetStatus = action === 'SUSPEND' ? 'SUSPENDED' : 'EXPIRED';
      await db.transaction(async () => {
        if (currentSub) {
          await db.prepare(`UPDATE school_subscriptions SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
            targetStatus,
            currentSub.id
          );
        }
        await db.prepare(
          `UPDATE schools SET subscription_status = ?, is_active = CASE WHEN ? = 'SUSPENDED' THEN 0 ELSE is_active END WHERE id = ?`
        ).run(targetStatus, targetStatus, schoolId);
        await db.prepare(
          `INSERT INTO saas_subscription_history (school_id, plan_id, action, ends_at, notes, actor_user_id)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(schoolId, currentSub?.plan_id ?? null, action === 'SUSPEND' ? 'SUSPENDED' : 'EXPIRED', currentSub?.ends_at ?? null, String(notes || ''), req.user!.id);
        await logAudit({
          schoolId,
          actorUserId: req.user!.id,
          entityType: 'school_subscription',
          entityId: schoolId,
          action: `SAAS_SCHOOL_${targetStatus}`,
          details: { notes },
          ipAddress: req.ip,
        });
      });
      res.json({ ok: true, status: targetStatus });
      return;
    }

    // ACTIVATE / RENEW / EXTEND / CHANGE_PLAN
    const targetPlan = planId
      ? ((await db.prepare(`SELECT * FROM saas_subscription_plans WHERE id = ?`).get(Number(planId))) as SaasPlanRow | undefined)
      : currentSub?.plan_id
        ? ((await db.prepare(`SELECT * FROM saas_subscription_plans WHERE id = ?`).get(currentSub.plan_id)) as SaasPlanRow | undefined)
        : ((await db.prepare(`SELECT * FROM saas_subscription_plans WHERE is_active = 1 ORDER BY sort_order ASC LIMIT 1`).get()) as SaasPlanRow | undefined);

    if (!targetPlan) {
      res.status(400).json({ error: 'No subscription plan found to apply.' });
      return;
    }

    const parsedExtend = Number(extendDays);
    const daysToAdd =
      extendDays !== undefined && extendDays !== null && extendDays !== '' && Number.isFinite(parsedExtend)
        ? Math.max(1, Math.round(parsedExtend))
        : targetPlan.duration_days;
    const baseDate =
      action === 'EXTEND' && currentSub?.ends_at && Date.parse(currentSub.ends_at) > Date.now()
        ? new Date(currentSub.ends_at)
        : new Date();
    const { startsAt, endsAt, graceEndsAt } = computeEndDates(daysToAdd, targetPlan.grace_period_days, baseDate);

    const historyAction =
      action === 'CHANGE_PLAN'
        ? 'UPGRADED'
        : action === 'EXTEND'
          ? 'EXTENDED'
          : action === 'ACTIVATE'
            ? 'REACTIVATED'
            : 'RENEWED';

    await db.transaction(async () => {
      if (currentSub) {
        await db.prepare(
          `UPDATE school_subscriptions SET
            plan_id = ?, plan_name = ?, billing_cycle = ?, status = 'ACTIVE',
            starts_at = ?, ends_at = ?, grace_ends_at = ?,
            max_students = ?, max_staff = ?, storage_limit_mb = ?,
            allowed_modules_json = ?, expired_mode = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          targetPlan.id,
          targetPlan.code,
          targetPlan.billing_period,
          startsAt,
          endsAt,
          graceEndsAt,
          targetPlan.max_students,
          targetPlan.max_staff,
          targetPlan.storage_limit_mb,
          targetPlan.allowed_modules_json,
          targetPlan.expired_mode,
          currentSub.id
        );
      } else {
        await db.prepare(
          `INSERT INTO school_subscriptions (
            school_id, plan_id, plan_name, billing_cycle, status, starts_at, ends_at, grace_ends_at,
            max_students, max_staff, storage_limit_mb, allowed_modules_json, expired_mode, white_label_enabled, updated_at
          ) VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))`
        ).run(
          schoolId,
          targetPlan.id,
          targetPlan.code,
          targetPlan.billing_period,
          startsAt,
          endsAt,
          graceEndsAt,
          targetPlan.max_students,
          targetPlan.max_staff,
          targetPlan.storage_limit_mb,
          targetPlan.allowed_modules_json,
          targetPlan.expired_mode
        );
      }

      await db.prepare(`UPDATE schools SET subscription_plan = ?, subscription_status = 'ACTIVE', is_active = 1 WHERE id = ?`).run(
        targetPlan.code,
        schoolId
      );
      await syncModuleSettingsFromPlan(schoolId, targetPlan.allowed_modules_json);

      if (paymentSubmissionId) {
        const pSub = (await db
          .prepare(`SELECT id, amount_submitted FROM saas_payment_submissions WHERE id = ? AND school_id = ?`)
          .get(Number(paymentSubmissionId), schoolId)) as { id: number; amount_submitted: number } | undefined;
        if (pSub) {
          await db.prepare(
            `UPDATE saas_payment_submissions SET
              status = 'APPROVED', confirmed_amount = ?, reviewer_notes = ?, verified_by = ?, verified_at = datetime('now')
             WHERE id = ?`
          ).run(
            confirmedAmount !== undefined ? Number(confirmedAmount) : pSub.amount_submitted,
            String(notes || ''),
            req.user!.id,
            pSub.id
          );
        }
      }

      await db.prepare(
        `INSERT INTO saas_subscription_history (
          school_id, plan_id, previous_plan_id, action, starts_at, ends_at, notes, actor_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        schoolId,
        targetPlan.id,
        currentSub?.plan_id ?? null,
        historyAction,
        startsAt,
        endsAt,
        String(notes || `${historyAction} (${targetPlan.code})`),
        req.user!.id
      );

      await logAudit({
        schoolId,
        actorUserId: req.user!.id,
        entityType: 'school_subscription',
        entityId: schoolId,
        action: `SAAS_SCHOOL_${historyAction}`,
        details: { planCode: targetPlan.code, endsAt, extendDays },
        ipAddress: req.ip,
      });
    });

    res.json({ ok: true, status: 'ACTIVE', planCode: targetPlan.code, endsAt });
  }
);

saasControlRouter.get(
  '/saas/schools/:id/subscription-history',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.id);
    const effective = await getEffectiveSchoolSubscription(schoolId);
    const history = await db
      .prepare(
        `SELECT h.*, p.code AS plan_code, p.name_en AS plan_name_en, u.full_name AS actor_name
         FROM saas_subscription_history h
         LEFT JOIN saas_subscription_plans p ON p.id = h.plan_id
         LEFT JOIN users u ON u.id = h.actor_user_id
         WHERE h.school_id = ?
         ORDER BY h.created_at DESC`
      )
      .all(schoolId);
    res.json({ ...effective, history });
  }
);

saasControlRouter.get(
  '/saas/subscription-notifications',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const notifications = await db
      .prepare(
        `SELECT sn.*, sc.name AS school_name, sc.slug AS school_slug, ss.plan_name, ss.ends_at, ss.status AS subscription_status
         FROM subscription_notifications sn
         JOIN schools sc ON sc.id = sn.school_id
         JOIN school_subscriptions ss ON ss.id = sn.subscription_id
         ORDER BY sn.created_at DESC
         LIMIT 200`
      )
      .all();
    res.json({ notifications });
  }
);

saasControlRouter.post(
  '/saas/subscription-notifications/run',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const summary = await processSubscriptionExpiryNotifications();
    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'subscription_notifications',
      entityId: 'MANUAL_RUN',
      action: 'SAAS_EXPIRY_REMINDERS_TRIGGERED',
      details: summary,
      ipAddress: req.ip,
    });
    res.json({ ok: true, summary });
  }
);

async function assertReauthPassword(userId: number, currentPassword: unknown): Promise<boolean> {
  if (!currentPassword || typeof currentPassword !== 'string') return false;
  const row = (await db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(userId)) as
    | { password_hash: string }
    | undefined;
  if (!row) return false;
  return verifyPassword(currentPassword, row.password_hash);
}

async function countActiveVerifiedAllowlist(excludeId?: number): Promise<number> {
  const row = excludeId
    ? ((await db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM super_admin_allowlist
           WHERE is_active = 1 AND email_verified = 1 AND id != ?`
        )
        .get(excludeId)) as { cnt: number })
    : ((await db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM super_admin_allowlist
           WHERE is_active = 1 AND email_verified = 1`
        )
        .get()) as { cnt: number });
  return Number(row?.cnt ?? 0);
}

// Platform & Institution Initialization Governance
saasControlRouter.post(
  '/saas/initialize-platform',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const { schoolId, initialized, initializeAllSchools } = req.body ?? {};
    const nextInitialized = initialized === false ? 0 : 1;
    const rawSchoolId = schoolId !== undefined && schoolId !== null && schoolId !== '' ? Number(schoolId) : null;
    const validSchoolId =
      rawSchoolId !== null && Number.isInteger(rawSchoolId) && rawSchoolId > 0 ? rawSchoolId : null;
    const actorUserId = Number.isInteger(Number(req.user?.id)) && Number(req.user?.id) > 0 ? Number(req.user!.id) : null;
    const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const upd = await updateSaasPlatformSettingsRow(
      nextInitialized === 1
        ? {
            platform_initialized: 1,
            platform_initialized_at: nowUtc,
            platform_initialized_by: actorUserId,
            updated_at: nowUtc,
          }
        : {
            platform_initialized: 0,
            updated_at: nowUtc,
          }
    );

    if (upd.changes === 0) {
      throw new Error('Failed to persist platform initialization state to PostgreSQL.');
    }

    const runSchoolUpdate = async () => {
      if (nextInitialized === 1 && initializeAllSchools) {
        await db.prepare(`UPDATE schools SET institution_initialized = 1 WHERE is_active = 1`).run();
      } else if (validSchoolId !== null) {
        await db
          .prepare(`UPDATE schools SET institution_initialized = ? WHERE id = ?`)
          .run(nextInitialized, validSchoolId);
      }
    };

    try {
      await runSchoolUpdate();
    } catch (err) {
      const code = String((err as { code?: string })?.code || '');
      if (code === '42703') {
        await db.exec(`ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "institution_initialized" integer NOT NULL DEFAULT 1;`);
        await runSchoolUpdate();
      } else {
        throw err;
      }
    }

    try {
      await logAudit({
        schoolId: validSchoolId,
        actorUserId,
        entityType: 'saas_platform_settings',
        entityId: 1,
        action: nextInitialized === 1 ? 'PLATFORM_INITIALIZED' : 'PLATFORM_LOCKED_MAINTENANCE',
        details: {
          schoolId: validSchoolId,
          initializeAllSchools: Boolean(initializeAllSchools),
        },
        ipAddress: req.ip,
      });
    } catch (auditErr) {
      console.warn('[SaaS Initialize] Non-fatal audit log error:', auditErr);
    }

    res.json({
      ok: true,
      platformInitialized: nextInitialized === 1,
      initializedAt: nextInitialized === 1 ? nowUtc : null,
    });
  }
);

saasControlRouter.patch(
  '/saas/schools/:id/initialization',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const schoolId = Number(req.params.id);
    if (!Number.isInteger(schoolId) || schoolId <= 0) {
      res.status(400).json({ error: 'Invalid school ID.' });
      return;
    }
    const nextVal = req.body?.institutionInitialized ? 1 : 0;
    let upd;
    try {
      upd = await db
        .prepare(`UPDATE schools SET institution_initialized = ? WHERE id = ?`)
        .run(nextVal, schoolId);
    } catch (err) {
      const code = String((err as { code?: string })?.code || '');
      if (code === '42703') {
        await db.exec(`ALTER TABLE "schools" ADD COLUMN IF NOT EXISTS "institution_initialized" integer NOT NULL DEFAULT 1;`);
        upd = await db
          .prepare(`UPDATE schools SET institution_initialized = ? WHERE id = ?`)
          .run(nextVal, schoolId);
      } else {
        throw err;
      }
    }
    if (upd.changes === 0) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    try {
      await logAudit({
        schoolId,
        actorUserId: req.user!.id,
        entityType: 'school',
        entityId: schoolId,
        action: nextVal === 1 ? 'INSTITUTION_INITIALIZED' : 'INSTITUTION_LOCKED',
        ipAddress: req.ip,
      });
    } catch (auditErr) {
      console.warn('[School Initialize] Non-fatal audit log error:', auditErr);
    }
    res.json({ ok: true, institutionInitialized: Boolean(nextVal) });
  }
);

// Public verification endpoint for newly added Super Admin allowlist emails
saasControlRouter.post('/saas/verify-super-admin-email', rateLimit(15, 60_000), async (req, res) => {
  const rawToken = String(req.body?.token || '').trim();
  if (!rawToken) {
    res.status(400).json({ error: 'Verification token is required.' });
    return;
  }
  const row = (await db
    .prepare(
      `SELECT id, email, verification_expires_at, email_verified
       FROM super_admin_allowlist
       WHERE verification_token_hash = ?
       LIMIT 1`
    )
    .get(hashToken(rawToken))) as
    | { id: number; email: string; verification_expires_at: string | null; email_verified: number }
    | undefined;

  if (!row || (row.verification_expires_at && new Date(row.verification_expires_at).getTime() < Date.now())) {
    res.status(400).json({ error: 'Verification token is invalid or has expired.' });
    return;
  }

  await db
    .prepare(
      `UPDATE super_admin_allowlist
       SET email_verified = 1, verification_token_hash = '', verification_expires_at = NULL, updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(row.id);
  await refreshSuperAdminAllowlistCache();

  await logAudit({
    schoolId: null,
    actorUserId: null,
    entityType: 'super_admin_allowlist',
    entityId: row.id,
    action: 'SUPER_ADMIN_EMAIL_VERIFIED',
    details: { email: row.email },
    ipAddress: req.ip,
  });

  res.json({ ok: true, email: row.email });
});

saasControlRouter.get(
  '/saas/super-admin-allowlist',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    await refreshSuperAdminAllowlistCache();
    const allowlist = await db
      .prepare(
        `SELECT a.id, a.email, a.full_name, a.is_active, a.email_verified, a.last_login_at,
                a.created_at, a.updated_at,
                u.id AS user_id, u.full_name AS account_name, u.is_active AS account_active,
                u.last_login_at AS account_last_login_at
         FROM super_admin_allowlist a
         LEFT JOIN users u ON LOWER(u.email) = LOWER(a.email) AND u.role = 'platform_super_admin'
         ORDER BY a.id ASC`
      )
      .all();

    const auditEvents = await db
      .prepare(
        `SELECT id, actor_user_id, action, entity_id, details_json, ip_address, created_at
         FROM payment_audit_logs
         WHERE entity_type = 'super_admin_allowlist'
            OR action LIKE '%SUPER_ADMIN%'
         ORDER BY id DESC
         LIMIT 50`
      )
      .all();

    res.json({ allowlist, auditEvents });
  }
);

saasControlRouter.post(
  '/saas/super-admin-allowlist',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const { email, fullName, currentPassword, skipVerification } = req.body ?? {};
    if (!(await assertReauthPassword(req.user!.id, currentPassword))) {
      res.status(401).json({ error: 'Re-authentication required: please enter your current Super Admin password.' });
      return;
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'A valid email address is required.' });
      return;
    }

    const existing = await db
      .prepare(`SELECT id FROM super_admin_allowlist WHERE LOWER(email) = ?`)
      .get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'This email address is already in the Super Admin allowlist.' });
      return;
    }

    const verifiedNow = Boolean(skipVerification) ? 1 : 0;
    const rawToken = verifiedNow === 1 ? '' : crypto.randomBytes(24).toString('hex');
    const expiresAt = verifiedNow === 1 ? null : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const ins = await db
      .prepare(
        `INSERT INTO super_admin_allowlist (
           email, full_name, is_active, email_verified, verification_token_hash, verification_expires_at, created_by
         ) VALUES (?, ?, 1, ?, ?, ?, ?)`
      )
      .run(
        cleanEmail,
        String(fullName || 'Authorized Platform Super Administrator').trim().slice(0, 160),
        verifiedNow,
        rawToken ? hashToken(rawToken) : '',
        expiresAt,
        req.user!.id
      );

    if (rawToken) {
      const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
      const verifyUrl = `${baseUrl}/super-admin?verify_super_admin=${encodeURIComponent(rawToken)}`;
      await sendEmailNotification({
        schoolId: null,
        to: cleanEmail,
        subject: 'KRR GLOBAL — Verify Super Admin Email Authorization',
        category: 'SECURITY_ALERT',
        html: `<p>Your email address has been added to the KRR GLOBAL Platform Super Admin allowlist.</p>
               <p>Please verify ownership using the single-use link below (expires in 24 hours):</p>
               <p><a href="${escapeHtml(verifyUrl)}">${escapeHtml(verifyUrl)}</a></p>`,
      });
    }

    await refreshSuperAdminAllowlistCache();
    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'super_admin_allowlist',
      entityId: Number(ins.lastInsertRowid),
      action: 'SUPER_ADMIN_ALLOWLIST_ADDED',
      details: { email: cleanEmail, emailVerified: Boolean(verifiedNow) },
      ipAddress: req.ip,
    });

    res.status(201).json({
      id: Number(ins.lastInsertRowid),
      email: cleanEmail,
      emailVerified: Boolean(verifiedNow),
      verificationSent: Boolean(rawToken),
    });
  }
);

saasControlRouter.patch(
  '/saas/super-admin-allowlist/:id',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    const { fullName, email, isActive, emailVerified, currentPassword } = req.body ?? {};
    if (!(await assertReauthPassword(req.user!.id, currentPassword))) {
      res.status(401).json({ error: 'Re-authentication required: please enter your current Super Admin password.' });
      return;
    }

    const row = (await db
      .prepare(`SELECT * FROM super_admin_allowlist WHERE id = ?`)
      .get(id)) as
      | { id: number; email: string; full_name: string; is_active: number; email_verified: number }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Allowlist entry not found.' });
      return;
    }

    const nextEmail = email !== undefined ? String(email).trim().toLowerCase() : row.email.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      res.status(400).json({ error: 'Invalid email address.' });
      return;
    }
    if (nextEmail !== row.email.toLowerCase()) {
      const clash = await db
        .prepare(`SELECT id FROM super_admin_allowlist WHERE LOWER(email) = ? AND id != ?`)
        .get(nextEmail, id);
      if (clash) {
        res.status(409).json({ error: 'Another allowlist entry already uses that email.' });
        return;
      }
    }

    const nextActive = isActive !== undefined ? (isActive ? 1 : 0) : Number(row.is_active);
    const nextVerified = emailVerified !== undefined ? (emailVerified ? 1 : 0) : Number(row.email_verified);

    // Block deactivating or unverifying the final active, verified Super Admin entry
    const willBeActiveVerified = nextActive === 1 && nextVerified === 1;
    if (!willBeActiveVerified && Number(row.is_active) === 1 && Number(row.email_verified) === 1) {
      const remaining = await countActiveVerifiedAllowlist(id);
      if (remaining === 0) {
        res.status(400).json({
          error: 'Cannot deactivate or unverify the final active verified Super Admin email.',
        });
        return;
      }
    }

    await db
      .prepare(
        `UPDATE super_admin_allowlist
         SET email = ?, full_name = ?, is_active = ?, email_verified = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(nextEmail, String(fullName ?? row.full_name).trim(), nextActive, nextVerified, id);

    // Revoke active sessions immediately when an allowlisted Super Admin email is deactivated
    if (nextActive === 0) {
      await db
        .prepare(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) = ? AND role = 'platform_super_admin')`)
        .run(row.email.toLowerCase());
    }

    await refreshSuperAdminAllowlistCache();
    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'super_admin_allowlist',
      entityId: id,
      action: 'SUPER_ADMIN_ALLOWLIST_UPDATED',
      details: { previousEmail: row.email, nextEmail, nextActive: Boolean(nextActive), nextVerified: Boolean(nextVerified) },
      ipAddress: req.ip,
    });

    res.json({ ok: true, id, email: nextEmail, isActive: Boolean(nextActive), emailVerified: Boolean(nextVerified) });
  }
);

saasControlRouter.delete(
  '/saas/super-admin-allowlist/:id',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    const currentPassword = req.body?.currentPassword ?? req.headers['x-reauth-password'];
    if (!(await assertReauthPassword(req.user!.id, currentPassword))) {
      res.status(401).json({ error: 'Re-authentication required: please enter your current Super Admin password.' });
      return;
    }

    const row = (await db
      .prepare(`SELECT * FROM super_admin_allowlist WHERE id = ?`)
      .get(id)) as { id: number; email: string; is_active: number; email_verified: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Allowlist entry not found.' });
      return;
    }

    if (Number(row.is_active) === 1 && Number(row.email_verified) === 1) {
      const remaining = await countActiveVerifiedAllowlist(id);
      if (remaining === 0) {
        res.status(400).json({
          error: 'Cannot remove the final active verified Super Admin email.',
        });
        return;
      }
    }

    await db.prepare(`DELETE FROM super_admin_allowlist WHERE id = ?`).run(id);
    await db
      .prepare(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE LOWER(email) = ? AND role = 'platform_super_admin')`)
      .run(row.email.toLowerCase());

    await refreshSuperAdminAllowlistCache();
    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'super_admin_allowlist',
      entityId: id,
      action: 'SUPER_ADMIN_ALLOWLIST_REMOVED',
      details: { email: row.email },
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

saasControlRouter.get(
  '/saas/super-admins',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    await refreshSuperAdminAllowlistCache();
    const allowedEmails = getAllowedSuperAdminEmails();
    const superAdmins = (await db
      .prepare(
        `SELECT id, full_name, email, phone, is_active, last_login_at, created_at
         FROM users
         WHERE role = 'platform_super_admin'
         ORDER BY id ASC`
      )
      .all()) as Array<{
      id: number;
      full_name: string;
      email: string;
      phone: string;
      is_active: number;
      last_login_at: string | null;
      created_at: string;
    }>;
    res.json({ allowedEmails, superAdmins });
  }
);

saasControlRouter.post(
  '/saas/super-admins',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const { fullName, email, phone, password, language } = req.body ?? {};
    const authPolicy = await getAuthPolicySettings();
    const minPwLen = Math.max(8, authPolicy.auth_min_password_length);
    if (!fullName || !email || !password || String(password).length < minPwLen) {
      res.status(400).json({ error: `Full name, email, and password (min ${minPwLen} chars) are required.` });
      return;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    if (!(await isAllowedSuperAdminEmailAsync(cleanEmail))) {
      await logAudit({
        schoolId: null,
        actorUserId: req.user!.id,
        entityType: 'user',
        entityId: cleanEmail,
        action: 'UNAUTHORIZED_SUPER_ADMIN_GRANT_ATTEMPT',
        details: { targetEmail: cleanEmail },
        ipAddress: req.ip,
      });
      res.status(403).json({
        error: 'Only authorized and verified Super Admin allowlist emails may be granted Super Admin access.',
      });
      return;
    }

    const exists = await db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(cleanEmail);
    if (exists) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const ins = await db
      .prepare(
        `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, email_verified)
         VALUES (NULL, ?, ?, ?, ?, 'platform_super_admin', ?, 1)`
      )
      .run(
        String(fullName).trim(),
        cleanEmail,
        String(phone || '').trim(),
        hashPassword(String(password)),
        language === 'fr' ? 'fr' : 'en'
      );

    const newId = Number(ins.lastInsertRowid);
    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'user',
      entityId: newId,
      action: 'AUTHORIZED_SUPER_ADMIN_PROVISIONED',
      details: { email: cleanEmail },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: newId, email: cleanEmail, role: 'platform_super_admin' });
  }
);

// ===========================================================================
// 5. PUBLIC CONTACT & SUPPORT INQUIRY SUBMISSION + SUPER ADMIN INBOX
// ===========================================================================

const INQUIRY_TYPES = [
  'GENERAL_SUPPORT',
  'SCHOOL_ONBOARDING',
  'BILLING_MOMO',
  'PARENT_HELP',
  'DEVELOPER_PARTNERSHIP',
] as const;

saasControlRouter.post('/public/contact', rateLimit(10, 60_000), async (req, res) => {
  const { fullName, email, phone, schoolName, inquiryType, subject, message } = req.body ?? {};
  const cleanName = String(fullName || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanSubject = String(subject || '').trim();
  const cleanMessage = String(message || '').trim();

  if (cleanName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanSubject.length < 3 || cleanMessage.length < 10) {
    res.status(400).json({
      error: 'Please provide your full name, valid email address, subject, and a message of at least 10 characters.',
    });
    return;
  }

  const smtpCfg = await getResolvedSmtpConfig();
  if (!smtpCfg.configured) {
    res.status(503).json({
      error:
        'Contact form delivery requires SMTP to be configured. Please ask the platform administrator to set up SMTP in the Super Admin dashboard or email support directly.',
      code: 'SMTP_NOT_CONFIGURED',
    });
    return;
  }

  const settings = await getPlatformSettings();
  const domainCfg = await getResolvedDomainConfig();
  const recipientEmail = String(
    domainCfg.contactRecipientEmail || settings.support_email || smtpCfg.from || ''
  ).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
    res.status(503).json({
      error:
        'No valid support recipient email is configured for SMTP delivery. Please set the Contact Form Recipient Email or Support Email in the Super Admin dashboard.',
      code: 'SMTP_RECIPIENT_MISSING',
    });
    return;
  }

  const rawType = String(inquiryType || 'GENERAL_SUPPORT').toUpperCase();
  const validType = (INQUIRY_TYPES as readonly string[]).includes(rawType) ? rawType : 'GENERAL_SUPPORT';
  const refCode = `INQ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  // Strict SMTP-only dispatch: fail closed if SMTP delivery fails so no message is silently faked as sent
  const emailResult = await sendEmailNotification({
    schoolId: null,
    to: recipientEmail,
    replyTo: cleanEmail,
    subject: `[${refCode}] New Contact Inquiry: ${cleanSubject.slice(0, 120)}`,
    category: 'CONTACT_INQUIRY',
    html: `<p><strong>Reference:</strong> ${escapeHtml(refCode)}</p>
           <p><strong>Category:</strong> ${escapeHtml(validType)}</p>
           <p><strong>From:</strong> ${escapeHtml(cleanName)} (${escapeHtml(cleanEmail)}${phone ? `, ${escapeHtml(String(phone).trim())}` : ''})</p>
           <p><strong>School / Organization:</strong> ${escapeHtml(String(schoolName || 'N/A').trim() || 'N/A')}</p>
           <p><strong>Message:</strong><br/>${escapeHtml(cleanMessage).replace(/\n/g, '<br/>')}</p>`,
  });

  if (!emailResult.sent) {
    res.status(502).json({
      error:
        'We could not deliver your message through the configured SMTP server right now. Please try again later or check SMTP settings in the Super Admin dashboard.',
      code: 'SMTP_DELIVERY_FAILED',
    });
    return;
  }

  const ins = await db
    .prepare(
      `INSERT INTO contact_inquiries (
        reference_code, inquiry_type, full_name, email, phone, school_name, subject, message, ip_address
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      refCode,
      validType,
      cleanName.slice(0, 160),
      cleanEmail.slice(0, 180),
      String(phone || '').trim().slice(0, 60),
      String(schoolName || '').trim().slice(0, 180),
      cleanSubject.slice(0, 200),
      cleanMessage.slice(0, 4000),
      req.ip || ''
    );

  await logAudit({
    schoolId: null,
    actorUserId: null,
    entityType: 'contact_inquiry',
    entityId: Number(ins.lastInsertRowid),
    action: 'PUBLIC_CONTACT_INQUIRY_SENT_SMTP',
    details: { referenceCode: refCode, inquiryType: validType, email: cleanEmail, emailLogId: emailResult.emailLogId },
    ipAddress: req.ip,
  });

  res.status(201).json({
    ok: true,
    id: Number(ins.lastInsertRowid),
    referenceCode: refCode,
    deliveryMethod: 'SMTP',
    smtpStatus: emailResult.status,
    message: 'Your message has been sent via SMTP email to our support desk.',
  });
});

saasControlRouter.get(
  '/saas/inquiries',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const status = String(req.query.status || '').toUpperCase();
    const inquiries = status
      ? await db
          .prepare(`SELECT * FROM contact_inquiries WHERE status = ? ORDER BY created_at DESC LIMIT 200`)
          .all(status)
      : await db.prepare(`SELECT * FROM contact_inquiries ORDER BY created_at DESC LIMIT 200`).all();
    res.json({ inquiries });
  }
);

saasControlRouter.patch(
  '/saas/inquiries/:id',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    const { status, adminNotes } = req.body ?? {};
    const allowedStatuses = ['NEW', 'IN_PROGRESS', 'RESOLVED', 'ARCHIVED'];
    const row = await db.prepare(`SELECT id FROM contact_inquiries WHERE id = ?`).get(id);
    if (!row) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }

    const cleanStatus = status ? String(status).toUpperCase() : undefined;
    if (cleanStatus && !allowedStatuses.includes(cleanStatus)) {
      res.status(400).json({ error: 'Invalid inquiry status.' });
      return;
    }

    await db.prepare(
      `UPDATE contact_inquiries SET
        status = COALESCE(?, status),
        admin_notes = COALESCE(?, admin_notes),
        handled_by = ?,
        handled_at = datetime('now'),
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(cleanStatus ?? null, adminNotes !== undefined ? String(adminNotes) : null, req.user!.id, id);

    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'contact_inquiry',
      entityId: id,
      action: 'CONTACT_INQUIRY_UPDATED',
      details: { status: cleanStatus ?? null },
      ipAddress: req.ip,
    });

    const updated = await db.prepare(`SELECT * FROM contact_inquiries WHERE id = ?`).get(id);
    res.json({ inquiry: updated });
  }
);

saasControlRouter.post(
  '/saas/inquiries/:id/reply',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    const { message, subject, markResolved } = req.body ?? {};
    const replyBody = String(message || '').trim();
    if (!replyBody || replyBody.length < 3) {
      res.status(400).json({ error: 'Reply message is required.' });
      return;
    }

    const inquiry = (await db
      .prepare(`SELECT * FROM contact_inquiries WHERE id = ?`)
      .get(id)) as Record<string, unknown> | undefined;
    if (!inquiry) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }

    const recipient = String(inquiry.email || '').trim();
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      res.status(400).json({ error: 'Inquiry does not contain a valid recipient email address.' });
      return;
    }

    const settings = await getPlatformSettings();
    const safeName = escapeHtml(String(inquiry.full_name || 'Valued School'));
    const safeRef = escapeHtml(String(inquiry.reference_code || `#${id}`));
    const safeReplyHtml = escapeHtml(replyBody).replace(/\n/g, '<br/>');
    const mailSubject =
      String(subject || '').trim() ||
      `Re: ${String(inquiry.subject || 'Your KRR GLOBAL Inquiry')} [${String(inquiry.reference_code || `#${id}`)}]`;

    const mailRes = await sendEmailNotification({
      schoolId: null,
      to: recipient,
      subject: mailSubject.slice(0, 180),
      category: 'CONTACT_INQUIRY_REPLY',
      replyTo: settings.support_email || undefined,
      html: `<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <div style="background:#0f172a;color:#fff;padding:18px 24px;">
          <h2 style="margin:0;font-size:18px;">${escapeHtml(settings.platform_name || 'KRR GLOBAL')}</h2>
          <p style="margin:4px 0 0;font-size:12px;color:#cbd5e1;">Support Reference: ${safeRef}</p>
        </div>
        <div style="padding:24px;color:#1e293b;font-size:14px;line-height:1.6;">
          <p>Hello ${safeName},</p>
          <p>${safeReplyHtml}</p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="font-size:12px;color:#64748b;margin:0;">Best regards,<br/>${escapeHtml(settings.platform_name || 'KRR GLOBAL')} Support Team</p>
        </div>
      </div>`,
    });

    const prevNotes = String(inquiry.admin_notes || '').trim();
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const newNote = `${prevNotes ? `${prevNotes}\n\n` : ''}[Reply sent ${stamp} UTC · ${mailRes.status}]: ${replyBody}`;
    const nextStatus = markResolved !== false ? 'RESOLVED' : 'IN_PROGRESS';

    await db
      .prepare(
        `UPDATE contact_inquiries
         SET status = ?, admin_notes = ?, handled_by = ?, handled_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(nextStatus, newNote, req.user!.id, id);

    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'contact_inquiry',
      entityId: id,
      action: 'CONTACT_INQUIRY_REPLIED',
      details: { status: nextStatus, emailStatus: mailRes.status },
      ipAddress: req.ip,
    });

    const updated = await db.prepare(`SELECT * FROM contact_inquiries WHERE id = ?`).get(id);
    res.json({
      ok: true,
      emailSent: mailRes.sent,
      smtpStatus: mailRes.status,
      detail: mailRes.detail,
      inquiry: updated,
    });
  }
);

saasControlRouter.delete(
  '/saas/inquiries/:id',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.prepare(`SELECT id FROM contact_inquiries WHERE id = ?`).get(id);
    if (!existing) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    await db.prepare(`DELETE FROM contact_inquiries WHERE id = ?`).run(id);
    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'contact_inquiry',
      entityId: id,
      action: 'CONTACT_INQUIRY_DELETED',
      details: { id },
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  }
);

// ===========================================================================
// PUBLIC OFFICIAL 8-PAGE NAVIGATION GUIDE & CONFIDENTIAL 10-PAGE ADMIN GUIDE
// ===========================================================================

saasControlRouter.get('/public/platform-guide/status', rateLimit(60, 60_000), async (req, res) => {
  const lang = String(req.query.lang || 'en').toLowerCase() === 'fr' ? 'fr' : 'en';
  const status = await getGuideStatus('public_navigation_guide', lang);
  res.json({ guide: status });
});

saasControlRouter.get('/public/platform-guide.pdf', rateLimit(30, 60_000), async (req, res) => {
  const lang = String(req.query.lang || 'en').toLowerCase() === 'fr' ? 'fr' : 'en';
  const asDownload = String(req.query.download || '1') !== '0';
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
  const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${proto}://${req.get('host')}`;

  const { buffer: pdfBuffer, meta, regenerated } = await getOrGenerateVerifiedGuide({
    guideKey: 'public_navigation_guide',
    lang,
    baseUrl,
  });
  const filename =
    lang === 'fr'
      ? 'KRR-GLOBAL-Guide-Navigation-8-Pages-FR.pdf'
      : 'KRR-GLOBAL-Navigation-Guide-8-Pages-EN.pdf';

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${asDownload ? 'attachment' : 'inline'}; filename="${filename}"`);
  res.setHeader('Cache-Control', 'public, max-age=120');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Guide-Version', String(meta.version));
  res.setHeader('X-Guide-Pages', String(meta.pageCount));
  res.setHeader('X-Guide-Revision', meta.sourceRevision);
  res.setHeader('X-Guide-Regenerated', regenerated ? '1' : '0');
  res.setHeader('Content-Length', String(pdfBuffer.length));
  res.send(pdfBuffer);
});

saasControlRouter.get(
  '/saas/presentation-guide/status',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const lang = String(req.query.lang || 'en').toLowerCase() === 'fr' ? 'fr' : 'en';
    const status = await getGuideStatus('super_admin_presentation_guide', lang);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.json({ guide: status });
  }
);

saasControlRouter.get(
  '/saas/presentation-guide.pdf',
  authenticate,
  requireRoles('platform_super_admin'),
  rateLimit(20, 60_000),
  async (req, res) => {
    const lang = String(req.query.lang || 'en').toLowerCase() === 'fr' ? 'fr' : 'en';
    const asDownload = String(req.query.download || '1') !== '0';
    const forceRegenerate = String(req.query.regenerate || '0') === '1';
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
    const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${proto}://${req.get('host')}`;

    const { buffer: pdfBuffer, meta, regenerated } = await getOrGenerateVerifiedGuide({
      guideKey: 'super_admin_presentation_guide',
      lang,
      baseUrl,
      actorUserId: req.user!.id,
      forceRegenerate,
    });
    const filename =
      lang === 'fr'
        ? 'KRR-GLOBAL-Guide-Confidentiel-Super-Admin-10-Pages-FR.pdf'
        : 'KRR-GLOBAL-Confidential-Super-Admin-Presentation-10-Pages-EN.pdf';

    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'generated_platform_guide',
      entityId: `super_admin_presentation_guide:${lang}`,
      action: 'CONFIDENTIAL_GUIDE_DOWNLOADED',
      details: { version: meta.version, pageCount: meta.pageCount, regenerated, asDownload },
      ipAddress: req.ip,
    }).catch(() => {});

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${asDownload ? 'attachment' : 'inline'}; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('X-Guide-Version', String(meta.version));
    res.setHeader('X-Guide-Pages', String(meta.pageCount));
    res.setHeader('X-Guide-Revision', meta.sourceRevision);
    res.setHeader('X-Guide-Regenerated', regenerated ? '1' : '0');
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.send(pdfBuffer);
  }
);

// ===========================================================================
// FORMULA-SAFE CSV EXPORTS (SUPER ADMIN & TENANT BACKUPS)
// ===========================================================================

saasControlRouter.get(
  '/saas/export/schools.csv',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const rows = (await db
      .prepare(
        `SELECT s.id, s.slug, s.name, s.email, s.phone, s.country, s.currency,
                s.subscription_plan, s.subscription_status,
                (SELECT sub.ends_at FROM school_subscriptions sub WHERE sub.school_id = s.id ORDER BY sub.id DESC LIMIT 1) AS subscription_end_date,
                s.is_active, s.created_at,
                (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id AND st.status = 'ACTIVE') AS active_students,
                (SELECT COUNT(*) FROM users u WHERE u.school_id = s.id AND u.role NOT IN ('student', 'parent') AND u.is_active = 1) AS active_staff
         FROM schools s
         ORDER BY s.id DESC`
      )
      .all()) as Array<Record<string, unknown>>;

    const headers = [
      'ID', 'Slug', 'School Name', 'Email', 'Phone', 'Country', 'Currency',
      'Plan', 'Status', 'Expires At', 'Active', 'Active Students', 'Active Staff', 'Created At',
    ];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.id, r.slug, r.name, r.email, r.phone, r.country, r.currency,
          r.subscription_plan, r.subscription_status, r.subscription_end_date,
          Number(r.is_active) === 1 ? 'YES' : 'NO', r.active_students, r.active_staff, r.created_at,
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="krr-schools-export.csv"');
    res.send(`\uFEFF${lines.join('\r\n')}`);
  }
);

saasControlRouter.get(
  '/saas/export/applications.csv',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const rows = (await db
      .prepare(
        `SELECT a.id, a.application_number, a.school_name, a.admin_full_name, a.admin_email, a.admin_phone,
                a.billing_period, a.country, a.currency, a.status, a.assigned_school_id, a.created_at,
                p.name_en AS plan_name
         FROM saas_school_applications a
         LEFT JOIN saas_subscription_plans p ON p.id = a.plan_id
         ORDER BY a.id DESC`
      )
      .all()) as Array<Record<string, unknown>>;

    const headers = [
      'ID', 'Application No', 'School Name', 'Owner Name', 'Owner Email', 'Owner Phone',
      'Plan', 'Billing Period', 'Country', 'Currency', 'Status', 'Assigned School ID', 'Created At',
    ];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.id, r.application_number, r.school_name, r.admin_full_name, r.admin_email, r.admin_phone,
          r.plan_name, r.billing_period, r.country, r.currency, r.status, r.assigned_school_id, r.created_at,
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="krr-applications-export.csv"');
    res.send(`\uFEFF${lines.join('\r\n')}`);
  }
);

saasControlRouter.get(
  '/school/export/students.csv',
  authenticate,
  requireSchoolContext,
  requireRoles('platform_super_admin', 'school_owner', 'principal', 'vice_principal', 'bursar', 'admin'),
  async (req, res) => {
    const schoolId = req.effectiveSchoolId!;
    const rows = (await db
      .prepare(
        `SELECT st.student_reg_no, st.full_name, st.gender, st.date_of_birth, st.status,
                st.guardian_phone, c.name AS class_name, el.name_en AS level_name,
                p.full_name AS parent_name, p.phone AS parent_phone, p.email AS parent_email,
                st.created_at
         FROM students st
         LEFT JOIN classes c ON c.id = st.class_id
         LEFT JOIN education_levels el ON el.id = st.education_level_id
         LEFT JOIN parents p ON p.id = st.parent_id
         WHERE st.school_id = ?
         ORDER BY c.name ASC, st.full_name ASC`
      )
      .all(schoolId)) as Array<Record<string, unknown>>;

    const headers = [
      'Registration No', 'Full Name', 'Gender', 'Date of Birth', 'Status',
      'Education Level', 'Class', 'Guardian Name', 'Guardian Phone', 'Guardian Email', 'Enrolled At',
    ];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.student_reg_no, r.full_name, r.gender, r.date_of_birth, r.status,
          r.level_name, r.class_name, r.parent_name, r.parent_phone || r.guardian_phone, r.parent_email, r.created_at,
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="school-${schoolId}-students.csv"`);
    res.send(`\uFEFF${lines.join('\r\n')}`);
  }
);

