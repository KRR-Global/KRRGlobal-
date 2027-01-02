import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';
import multer from 'multer';
import { db, DEV_PROOFS_DIR, logAudit } from '../db.ts';
import {
  authenticate,
  escapeHtml,
  getAuthPolicySettings,
  hashPassword,
  hashToken,
  rateLimit,
  requireRoles,
  validateUploadedFile,
  verifyPassword,
  wrapRouterAsync,
} from '../security.ts';
import { sendEmailNotification } from '../services/notificationService.ts';
import { getPlatformSettings, parseJsonSafe } from '../services/saasService.ts';
import { readLegacyOrCloudBuffer, uploadCloudObject } from '../services/storageService.ts';
import {
  assertSafeWebhookUrl,
  dispatchWebhookEvent,
  encryptWebhookSecret,
  isSafeOptionalWebhookUrl,
  sendTestWebhook,
  SUPPORTED_WEBHOOK_EVENTS,
} from '../services/webhookService.ts';

export const developerApiRouter = wrapRouterAsync(Router());

const uploadDevProof = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

export const DEVELOPER_API_SCOPES = [
  { key: 'usage:read', label: 'Account Quota & Usage Telemetry' },
  { key: 'schools:read', label: 'Partner Schools Directory' },
  { key: 'academics:read', label: 'Classes, Trades, Streams & Subjects' },
  { key: 'fees:read', label: 'Published Fee Schedules & Mobile Money Accounts' },
  { key: 'verify:read', label: 'Official Receipt & Report Card Verification' },
  { key: 'admissions:write', label: 'Programmatic Student Admissions Submission' },
] as const;

type DeveloperScope = (typeof DEVELOPER_API_SCOPES)[number]['key'];

interface DeveloperAccountRow {
  id: number;
  full_name: string;
  company_name: string;
  email: string;
  phone: string;
  website_url: string;
  intended_use_case: string;
  status: 'ACTIVE' | 'SUSPENDED';
  created_at: string;
}

interface DeveloperApiContext {
  keyId: number;
  developerId: number;
  subscriptionId: number;
  schoolId: number | null;
  scopes: string[];
  rateLimitPerMinute: number;
  monthlyQuota: number;
  requestsUsedMonth: number;
  allowIpAllowlist: boolean;
  allowOpenApiAccess: boolean;
  allowMultiSchool: boolean;
  prioritySupport: boolean;
}

declare global {
  namespace Express {
    interface Request {
      developer?: DeveloperAccountRow;
      apiKeyCtx?: DeveloperApiContext;
    }
  }
}

function generateRawApiKey(environment: 'live' | 'test' = 'live'): {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
  environment: 'live' | 'test';
} {
  const env: 'live' | 'test' = environment === 'test' ? 'test' : 'live';
  const prefixHex = crypto.randomBytes(4).toString('hex');
  const secretHex = crypto.randomBytes(20).toString('hex');
  const tag = env === 'test' ? 'krr_test_' : 'krr_live_';
  const rawKey = `${tag}${prefixHex}_${secretHex}`;
  const keyPrefix = `${tag}${prefixHex}`;
  return { rawKey, keyPrefix, keyHash: hashToken(rawKey), environment: env };
}

function generateDevOrderNumber(): string {
  return `DEV-ORD-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function createDeveloperSession(developerId: number, ip: string, userAgent: string): Promise<{ token: string; expiresAt: string }> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const policy = await getAuthPolicySettings();
  const expiresAt = new Date(Date.now() + policy.auth_session_expiry_hours * 60 * 60 * 1000).toISOString();
  await db
    .prepare(
      `INSERT INTO developer_sessions (token_hash, developer_id, expires_at, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(tokenHash, developerId, expiresAt, ip, userAgent.slice(0, 250));
  return { token, expiresAt };
}

async function authenticateDeveloper(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Developer authentication required.' });
      return;
    }
    const token = header.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Invalid developer session token.' });
      return;
    }

    const row = await db
      .prepare(
        `SELECT da.id, da.full_name, da.company_name, da.email, da.phone, da.website_url,
                da.intended_use_case, da.status, da.created_at, ds.expires_at
         FROM developer_sessions ds
         JOIN developer_accounts da ON da.id = ds.developer_id
         WHERE ds.token_hash = ?`
      )
      .get<DeveloperAccountRow & { expires_at: string }>(hashToken(token));

    if (!row || row.status !== 'ACTIVE') {
      res.status(401).json({ error: 'Developer session expired or account suspended.' });
      return;
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      await db.prepare(`DELETE FROM developer_sessions WHERE token_hash = ?`).run(hashToken(token));
      res.status(401).json({ error: 'Developer session expired. Please sign in again.' });
      return;
    }

    req.developer = {
      id: row.id,
      full_name: row.full_name,
      company_name: row.company_name,
      email: row.email,
      phone: row.phone,
      website_url: row.website_url,
      intended_use_case: row.intended_use_case,
      status: row.status,
      created_at: row.created_at,
    };
    next();
  } catch (err) {
    next(err);
  }
}

function isSafeWebhookUrl(rawUrl: string): boolean {
  return isSafeOptionalWebhookUrl(rawUrl);
}

// Per-subscription in-memory sliding minute rate limiter (keys sharing a subscription share its plan burst limit)
const subscriptionMinuteBuckets = new Map<number, { count: number; resetAt: number }>();

function extractRawApiKey(req: Request): string {
  const xApiKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'].trim() : '';
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearerKey =
    authHeader.startsWith('Bearer krr_live_') || authHeader.startsWith('Bearer krr_test_')
      ? authHeader.slice(7).trim()
      : '';
  return xApiKey || bearerKey;
}

function authenticateDeveloperApiKey(requiredScope: DeveloperScope) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const startedAt = Date.now();
      const rawKey = extractRawApiKey(req);

      if (!rawKey || (!rawKey.startsWith('krr_live_') && !rawKey.startsWith('krr_test_'))) {
        res.status(401).json({
          error: 'Valid API key required via X-API-Key header or Authorization: Bearer krr_live_.../krr_test_... header.',
        });
        return;
      }

      const row = await db
        .prepare(
          `SELECT k.id AS key_id, k.developer_id, k.subscription_id, k.school_id, k.scopes_json,
                  k.allowed_ips, k.status AS key_status, k.expires_at AS key_expires_at, k.environment,
                  s.status AS sub_status, s.expires_at, s.monthly_request_quota, s.rate_limit_per_minute,
                  s.requests_used_month, s.quota_reset_at,
                  s.allow_ip_allowlist, s.allow_openapi_access, s.allow_multi_school, s.priority_support,
                  d.status AS dev_status
           FROM developer_api_keys k
           JOIN developer_api_subscriptions s ON s.id = k.subscription_id
           JOIN developer_accounts d ON d.id = k.developer_id
           WHERE k.key_hash = ?`
        )
        .get<{
          key_id: number;
          developer_id: number;
          subscription_id: number;
          school_id: number | null;
          scopes_json: string;
          allowed_ips: string;
          key_status: string;
          key_expires_at: string | null;
          environment: string | null;
          sub_status: string;
          expires_at: string;
          monthly_request_quota: number;
          rate_limit_per_minute: number;
          requests_used_month: number;
          quota_reset_at: string;
          allow_ip_allowlist: number;
          allow_openapi_access: number;
          allow_multi_school: number;
          priority_support: number;
          dev_status: string;
        }>(hashToken(rawKey));

      if (!row || row.key_status !== 'ACTIVE' || row.dev_status !== 'ACTIVE') {
        res.status(401).json({ error: 'API key is invalid, revoked, or account suspended.' });
        return;
      }

      if (row.key_expires_at && Date.parse(row.key_expires_at) < Date.now()) {
        res.status(401).json({ error: 'This API key has reached its configured expiration timestamp.' });
        return;
      }

      if (row.sub_status !== 'ACTIVE' || new Date(row.expires_at).getTime() < Date.now()) {
        res.status(402).json({ error: 'API subscription has expired or is inactive. Please renew your developer plan.' });
        return;
      }

      const allowIpAllowlist = Number(row.allow_ip_allowlist ?? 0) === 1;
      const allowOpenApiAccess = Number(row.allow_openapi_access ?? 0) === 1;
      const allowMultiSchool = Number(row.allow_multi_school ?? 0) === 1;
      const prioritySupport = Number(row.priority_support ?? 0) === 1;

      if (!allowMultiSchool && !row.school_id) {
        res.status(403).json({
          code: 'MULTI_SCHOOL_NOT_INCLUDED_IN_PLAN',
          error:
            'Your current API plan only permits single-school tenant keys. Pin this key to a school or upgrade to a multi-school plan.',
        });
        return;
      }

      if (row.allowed_ips.trim() && allowIpAllowlist) {
        const allowedList = row.allowed_ips
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const reqIp = (req.ip || '').replace(/^::ffff:/, '');
        if (allowedList.length > 0 && !allowedList.includes(reqIp) && !allowedList.includes(req.ip || '')) {
          res.status(403).json({ error: 'Client IP address is not in this API key allowlist.' });
          return;
        }
      }

      // Reset monthly counter automatically if billing window rolled over
      let usedMonth = Number(row.requests_used_month || 0);
      if (new Date(row.quota_reset_at).getTime() <= Date.now()) {
        const nextReset = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        await db
          .prepare(`UPDATE developer_api_subscriptions SET requests_used_month = 0, quota_reset_at = ? WHERE id = ?`)
          .run(nextReset, row.subscription_id);
        usedMonth = 0;
      }

      const monthlyQuota = Math.max(1, Number(row.monthly_request_quota || 25000));
      if (usedMonth >= monthlyQuota) {
        res.setHeader('X-Quota-Limit', String(monthlyQuota));
        res.setHeader('X-Quota-Remaining', '0');
        void dispatchWebhookEvent(row.developer_id, 'api_quota.exceeded', {
          subscriptionId: row.subscription_id,
          monthlyQuota,
          requestsUsedMonth: usedMonth,
        });
        res.status(429).json({
          code: 'MONTHLY_QUOTA_EXCEEDED',
          error: `Monthly API request quota exceeded (${usedMonth.toLocaleString()}/${monthlyQuota.toLocaleString()}). Upgrade your plan or wait for quota reset.`,
        });
        return;
      }

      // Per-minute rate check shared across all keys on this subscription
      const rateCap = Math.max(1, Number(row.rate_limit_per_minute || 60));
      const now = Date.now();
      const bucket = subscriptionMinuteBuckets.get(row.subscription_id);
      let currentMinCount = 1;
      let resetAtMs = now + 60_000;
      if (!bucket || bucket.resetAt <= now) {
        subscriptionMinuteBuckets.set(row.subscription_id, { count: 1, resetAt: resetAtMs });
      } else if (bucket.count >= rateCap) {
        res.setHeader('X-RateLimit-Limit', String(rateCap));
        res.setHeader('X-RateLimit-Remaining', '0');
        res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));
        res.status(429).json({
          code: 'RATE_LIMIT_EXCEEDED',
          error: `Per-minute API rate limit exceeded (${rateCap} requests/min on your plan). Slow down requests or upgrade plan.`,
        });
        return;
      } else {
        bucket.count += 1;
        currentMinCount = bucket.count;
        resetAtMs = bucket.resetAt;
      }

      const scopes = parseJsonSafe<string[]>(row.scopes_json, []);
      if (!scopes.includes(requiredScope)) {
        res.status(403).json({
          error: `Missing required API scope '${requiredScope}'. Authorized scopes: ${scopes.join(', ')}`,
        });
        return;
      }

      // Reserve one monthly request unit atomically in PostgreSQL so concurrent requests cannot overshoot quota
      const reserve = await db
        .prepare(
          `UPDATE developer_api_subscriptions
           SET requests_used_month = requests_used_month + 1
           WHERE id = ? AND requests_used_month < ?`
        )
        .run(row.subscription_id, monthlyQuota);
      if (reserve.changes === 0) {
        res.setHeader('X-Quota-Limit', String(monthlyQuota));
        res.setHeader('X-Quota-Remaining', '0');
        void dispatchWebhookEvent(row.developer_id, 'api_quota.exceeded', {
          subscriptionId: row.subscription_id,
          monthlyQuota,
          requestsUsedMonth: monthlyQuota,
        });
        res.status(429).json({
          code: 'MONTHLY_QUOTA_EXCEEDED',
          error: `Monthly API request quota exceeded (${monthlyQuota.toLocaleString()} limit on your plan).`,
        });
        return;
      }

      res.setHeader('X-RateLimit-Limit', String(rateCap));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, rateCap - currentMinCount)));
      res.setHeader('X-RateLimit-Reset', String(Math.ceil(resetAtMs / 1000)));
      res.setHeader('X-Quota-Limit', String(monthlyQuota));
      res.setHeader('X-Quota-Remaining', String(Math.max(0, monthlyQuota - (usedMonth + 1))));

      req.apiKeyCtx = {
        keyId: row.key_id,
        developerId: row.developer_id,
        subscriptionId: row.subscription_id,
        schoolId: row.school_id,
        scopes,
        rateLimitPerMinute: rateCap,
        monthlyQuota,
        requestsUsedMonth: usedMonth + 1,
        allowIpAllowlist,
        allowOpenApiAccess,
        allowMultiSchool,
        prioritySupport,
      };

      res.on('finish', () => {
        void (async () => {
          try {
            const latency = Math.max(1, Date.now() - startedAt);
            await db
              .prepare(`UPDATE developer_api_keys SET total_requests = total_requests + 1, last_used_at = datetime('now') WHERE id = ?`)
              .run(row.key_id);
            await db
              .prepare(
                `INSERT INTO developer_api_usage_logs (api_key_id, developer_id, endpoint, method, status_code, latency_ms, ip_address)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`
              )
              .run(
                row.key_id,
                row.developer_id,
                req.originalUrl.split('?')[0].slice(0, 250),
                req.method,
                res.statusCode,
                latency,
                (req.ip || '').slice(0, 60)
              );
          } catch {
            // telemetry write failure should never crash response lifecycle
          }
        })();
      });

      next();
    } catch (err) {
      next(err);
    }
  };
}

// ===========================================================================
// 1. PUBLIC DEVELOPER API CATALOG & OPENAPI 3.1 SPECIFICATION
// ===========================================================================

developerApiRouter.get('/public/developer-api/catalog', async (req, res) => {
  const settings = await getPlatformSettings();
  const plans = (await db
    .prepare(`SELECT * FROM developer_api_plans WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`)
    .all()) as Array<Record<string, unknown>>;
  const products = (await db
    .prepare(`SELECT * FROM developer_api_products WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`)
    .all()) as Array<Record<string, unknown>>;

  const baseUrl =
    settings.canonical_base_url?.replace(/\/$/, '') ||
    process.env.APP_URL?.replace(/\/$/, '') ||
    `${req.protocol}://${req.get('host')}`;

  res.json({
    baseUrl,
    openApiUrl: `${baseUrl}/api/v1/openapi.json`,
    scopes: DEVELOPER_API_SCOPES,
    webhookEvents: SUPPORTED_WEBHOOK_EVENTS,
    paymentChannels: {
      mtn_momo_enabled: Boolean(settings.mtn_momo_enabled),
      mtn_momo_number: settings.mtn_momo_enabled ? settings.mtn_momo_number : '',
      mtn_momo_account_name: settings.mtn_momo_enabled ? settings.mtn_momo_account_name : '',
      mtn_momo_instructions: settings.mtn_momo_enabled ? settings.mtn_momo_instructions : '',
      orange_money_enabled: Boolean(settings.orange_money_enabled),
      orange_money_number: settings.orange_money_enabled ? settings.orange_money_number : '',
      orange_money_account_name: settings.orange_money_enabled ? settings.orange_money_account_name : '',
      orange_money_instructions: settings.orange_money_enabled ? settings.orange_money_instructions : '',
      support_email: settings.support_email,
    },
    products: products.map((prod) => ({
      ...prod,
      endpoints: parseJsonSafe<string[]>(String(prod.endpoints_json || '[]'), []),
      is_active: Boolean(prod.is_active),
    })),
    plans: plans.map((p) => ({
      ...p,
      allowed_scopes: parseJsonSafe<string[]>(String(p.allowed_scopes_json || '[]'), []),
      features: parseJsonSafe<string[]>(String(p.features_json || '[]'), []),
      allow_ip_allowlist: Boolean(p.allow_ip_allowlist),
      allow_openapi_access: Boolean(p.allow_openapi_access),
      allow_multi_school: Boolean(p.allow_multi_school),
      priority_support: Boolean(p.priority_support),
      is_featured: Boolean(p.is_featured),
      is_active: Boolean(p.is_active),
    })),
    endpoints: [
      {
        method: 'GET',
        path: '/api/v1/account/usage',
        scope: 'usage:read',
        summary: 'Check active API subscription limits, remaining monthly quota, and key scopes.',
      },
      {
        method: 'GET',
        path: '/api/v1/schools',
        scope: 'schools:read',
        summary: 'List active KRR GLOBAL schools accessible to your API key.',
      },
      {
        method: 'GET',
        path: '/api/v1/schools/{slug}/structure',
        scope: 'academics:read',
        summary: 'Retrieve education systems, classes (Year 1–7, Form 1–Upper Sixth, Francophone), technical trades, streams, and subjects.',
      },
      {
        method: 'GET',
        path: '/api/v1/schools/{slug}/grading-scales',
        scope: 'academics:read',
        summary: 'Retrieve bilingual school grading scales, mark thresholds, competency descriptors, and report-card performance bands.',
      },
      {
        method: 'GET',
        path: '/api/v1/schools/{slug}/fee-schedule',
        scope: 'fees:read',
        summary: 'Retrieve published class fee structures and active Mobile Money receiving instructions.',
      },
      {
        method: 'GET',
        path: '/api/v1/verify/receipt/{code}',
        scope: 'verify:read',
        summary: 'Verify authenticity of an official KRR GLOBAL tuition receipt code.',
      },
      {
        method: 'GET',
        path: '/api/v1/verify/report-card/{code}',
        scope: 'verify:read',
        summary: 'Verify authenticity and cryptographic snapshot hash of an official digital report card.',
      },
      {
        method: 'POST',
        path: '/api/v1/admissions',
        scope: 'admissions:write',
        summary: 'Submit an online admission application for a student into a partner school.',
      },
    ],
  });
});

developerApiRouter.get('/v1/openapi.json', async (req, res) => {
  // Enforce plan-level OpenAPI 3.1 schema access whenever an API key is supplied
  const rawKey = extractRawApiKey(req);
  if (rawKey) {
    if (!rawKey.startsWith('krr_live_') && !rawKey.startsWith('krr_test_')) {
      res.status(401).json({ error: 'Invalid API key format.' });
      return;
    }
    const keyRow = await db
      .prepare(
        `SELECT k.status AS key_status, s.status AS sub_status, s.expires_at, s.allow_openapi_access, d.status AS dev_status
         FROM developer_api_keys k
         JOIN developer_api_subscriptions s ON s.id = k.subscription_id
         JOIN developer_accounts d ON d.id = k.developer_id
         WHERE k.key_hash = ?`
      )
      .get<{
        key_status: string;
        sub_status: string;
        expires_at: string;
        allow_openapi_access: number;
        dev_status: string;
      }>(hashToken(rawKey));
    if (!keyRow || keyRow.key_status !== 'ACTIVE' || keyRow.dev_status !== 'ACTIVE') {
      res.status(401).json({ error: 'API key is invalid, revoked, or account suspended.' });
      return;
    }
    if (keyRow.sub_status !== 'ACTIVE' || new Date(keyRow.expires_at).getTime() < Date.now()) {
      res.status(402).json({ error: 'API subscription has expired or is inactive.' });
      return;
    }
    if (Number(keyRow.allow_openapi_access ?? 0) !== 1) {
      res.status(403).json({
        code: 'OPENAPI_NOT_INCLUDED_IN_PLAN',
        error:
          'OpenAPI 3.1 authenticated schema access is not included in your current API plan. Upgrade to Enterprise Partner Suite.',
      });
      return;
    }
  }

  const settings = await getPlatformSettings();
  const baseUrl =
    settings.canonical_base_url?.replace(/\/$/, '') ||
    process.env.APP_URL?.replace(/\/$/, '') ||
    `${req.protocol}://${req.get('host')}`;

  res.json({
    openapi: '3.1.0',
    info: {
      title: `${settings.platform_name || 'KRR GLOBAL'} Commercial Developer API`,
      version: '1.0.0',
      description:
        'Commercial multi-tenant REST API for school registration, Anglophone & Francophone academic structures, fee schedules, and QR receipt/report-card anti-fraud verification.',
      contact: {
        email: settings.support_email || 'support@krrglobal.com',
      },
    },
    servers: [{ url: baseUrl }],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Commercial API key formatted as krr_live_<prefix>_<secret>. Also accepted via Authorization: Bearer.',
        },
      },
    },
    security: [{ ApiKeyAuth: [] }],
    paths: {
      '/api/v1/account/usage': {
        get: {
          summary: 'Inspect API key quota & usage',
          responses: { '200': { description: 'Current quota and subscription metadata' } },
        },
      },
      '/api/v1/schools': {
        get: {
          summary: 'List active schools',
          responses: { '200': { description: 'Array of active schools' } },
        },
      },
      '/api/v1/schools/{slug}/structure': {
        get: {
          summary: 'Get academic structure, classes, trades & subjects',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'School classes, pathways, trades, streams, subjects' } },
        },
      },
      '/api/v1/schools/{slug}/grading-scales': {
        get: {
          summary: 'Get bilingual school grading scales, thresholds & performance bands',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Active grading scales and grade boundaries' } },
        },
      },
      '/api/v1/schools/{slug}/fee-schedule': {
        get: {
          summary: 'Get published fee schedule & Mobile Money instructions',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Published fee schedule snapshot' } },
        },
      },
      '/api/v1/schools/{slug}/announcements': {
        get: {
          summary: 'Get active public school announcements',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Array of published public announcements' } },
        },
      },
      '/api/v1/schools/{slug}/past-questions': {
        get: {
          summary: 'List published past exam question metadata for a school',
          parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Array of past exam paper metadata records' } },
        },
      },
      '/api/v1/verify/receipt/{code}': {
        get: {
          summary: 'Verify official tuition receipt',
          parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Receipt verification outcome' } },
        },
      },
      '/api/v1/verify/report-card/{code}': {
        get: {
          summary: 'Verify official digital report card',
          parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Report card verification outcome' } },
        },
      },
      '/api/v1/admissions': {
        post: {
          summary: 'Submit student admission application programmatically',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['schoolSlug', 'studentFullName', 'parentFullName', 'parentEmail', 'parentPhone'],
                  properties: {
                    schoolSlug: { type: 'string' },
                    studentFullName: { type: 'string' },
                    dateOfBirth: { type: 'string' },
                    gender: { type: 'string' },
                    requestedClassId: { type: 'integer' },
                    parentFullName: { type: 'string' },
                    parentEmail: { type: 'string' },
                    parentPhone: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Admission application submitted' } },
        },
      },
    },
  });
});

// ===========================================================================
// 2. DEVELOPER ACCOUNT AUTHENTICATION, BILLING ORDERS & API KEY LIFECYCLE
// ===========================================================================

developerApiRouter.post('/developer/register', rateLimit(15, 60_000), async (req, res) => {
  const policy = await getAuthPolicySettings();
  const minLen = policy.auth_min_password_length;
  const { fullName, companyName, email, phone, password, websiteUrl, intendedUseCase } = req.body ?? {};
  if (!fullName || !email || !password || String(password).length < minLen) {
    res.status(400).json({ error: `Full name, valid email, and password (minimum ${minLen} characters) are required.` });
    return;
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const exists = await db.prepare(`SELECT id FROM developer_accounts WHERE email = ?`).get(cleanEmail);
  if (exists) {
    res.status(409).json({ error: 'A developer account with this email already exists.' });
    return;
  }

  const insert = await db
    .prepare(
      `INSERT INTO developer_accounts (full_name, company_name, email, phone, password_hash, website_url, intended_use_case, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
    )
    .run(
      String(fullName).trim(),
      String(companyName || '').trim(),
      cleanEmail,
      String(phone || '').trim(),
      hashPassword(String(password)),
      String(websiteUrl || '').trim(),
      String(intendedUseCase || '').trim()
    );

  const developerId = Number(insert.lastInsertRowid);
  const { token, expiresAt } = await createDeveloperSession(developerId, req.ip || '', req.get('user-agent') || '');
  const developer = await db
    .prepare(
      `SELECT id, full_name, company_name, email, phone, website_url, intended_use_case, status, created_at
       FROM developer_accounts WHERE id = ?`
    )
    .get(developerId);

  await logAudit({
    schoolId: null,
    actorUserId: null,
    entityType: 'developer_account',
    entityId: developerId,
    action: 'DEVELOPER_REGISTERED',
    details: { email: cleanEmail },
    ipAddress: req.ip,
  });

  res.status(201).json({ token, expiresAt, developer });
});

developerApiRouter.post('/developer/login', rateLimit(20, 60_000), async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    res.status(400).json({ error: 'Developer email and password are required.' });
    return;
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const row = await db
    .prepare(`SELECT * FROM developer_accounts WHERE email = ?`)
    .get<DeveloperAccountRow & { password_hash: string }>(cleanEmail);

  if (!row || !verifyPassword(String(password), row.password_hash)) {
    res.status(401).json({ error: 'Invalid developer email or password.' });
    return;
  }
  if (row.status !== 'ACTIVE') {
    res.status(403).json({ error: 'Developer account is currently suspended.' });
    return;
  }

  const { token, expiresAt } = await createDeveloperSession(row.id, req.ip || '', req.get('user-agent') || '');
  res.json({
    token,
    expiresAt,
    developer: {
      id: row.id,
      full_name: row.full_name,
      company_name: row.company_name,
      email: row.email,
      phone: row.phone,
      website_url: row.website_url,
      intended_use_case: row.intended_use_case,
      status: row.status,
      created_at: row.created_at,
    },
  });
});

developerApiRouter.post('/developer/logout', authenticateDeveloper, async (req, res) => {
  const token = req.headers.authorization?.slice(7).trim();
  if (token) {
    await db.prepare(`DELETE FROM developer_sessions WHERE token_hash = ?`).run(hashToken(token));
  }
  res.json({ ok: true });
});

developerApiRouter.post('/developer/change-password', authenticateDeveloper, async (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  const nextPass = String(newPassword || '');
  if (!currentPassword || nextPass.length < 8) {
    res.status(400).json({ error: 'Current password and a new password of at least 8 characters are required.' });
    return;
  }
  if (nextPass === String(currentPassword)) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }
  const row = await db
    .prepare(`SELECT id, password_hash FROM developer_accounts WHERE id = ?`)
    .get<{ id: number; password_hash: string }>(req.developer!.id);
  if (!row || !verifyPassword(String(currentPassword), row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  await db
    .prepare(`UPDATE developer_accounts SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(hashPassword(nextPass), req.developer!.id);

  const activeToken = req.headers.authorization?.slice(7).trim();
  if (activeToken) {
    await db
      .prepare(`DELETE FROM developer_sessions WHERE developer_id = ? AND token_hash != ?`)
      .run(req.developer!.id, hashToken(activeToken));
  } else {
    await db.prepare(`DELETE FROM developer_sessions WHERE developer_id = ?`).run(req.developer!.id);
  }
  res.json({ ok: true, message: 'Password updated successfully.' });
});

developerApiRouter.get('/developer/usage-logs', authenticateDeveloper, async (req, res) => {
  const limit = Math.min(200, Math.max(10, Number(req.query.limit || 100)));
  const logs = await db
    .prepare(
      `SELECT l.id, l.endpoint, l.method, l.status_code, l.latency_ms, l.ip_address, l.created_at,
              k.key_prefix, k.key_name AS key_label
       FROM developer_api_usage_logs l
       LEFT JOIN developer_api_keys k ON k.id = l.api_key_id
       WHERE l.developer_id = ?
       ORDER BY l.id DESC
       LIMIT ?`
    )
    .all(req.developer!.id, limit);
  res.json({ logs });
});

developerApiRouter.get('/developer/dashboard', authenticateDeveloper, async (req, res) => {
  const devId = req.developer!.id;
  const subscriptions = (await db
    .prepare(
      `SELECT s.*, p.code AS plan_code, p.name_en AS plan_name, p.billing_period, p.price, p.currency
       FROM developer_api_subscriptions s
       JOIN developer_api_plans p ON p.id = s.plan_id
       WHERE s.developer_id = ?
       ORDER BY s.created_at DESC`
    )
    .all(devId)) as Array<Record<string, unknown>>;

  const orders = await db
    .prepare(
      `SELECT o.*, p.name_en AS plan_name, p.code AS plan_code
       FROM developer_api_orders o
       JOIN developer_api_plans p ON p.id = o.plan_id
       WHERE o.developer_id = ?
       ORDER BY o.created_at DESC`
    )
    .all(devId);

  const keys = (await db
    .prepare(
      `SELECT k.id, k.subscription_id, k.application_id, k.school_id, k.key_name, k.key_prefix, k.environment,
              k.expires_at, k.scopes_json, k.allowed_ips, k.webhook_url, k.status, k.last_used_at,
              k.total_requests, k.created_at, k.revoked_at,
              p.name_en AS plan_name, da.name AS application_name
       FROM developer_api_keys k
       JOIN developer_api_subscriptions s ON s.id = k.subscription_id
       JOIN developer_api_plans p ON p.id = s.plan_id
       LEFT JOIN developer_applications da ON da.id = k.application_id
       WHERE k.developer_id = ?
       ORDER BY k.created_at DESC`
    )
    .all(devId)) as Array<Record<string, unknown>>;

  const apps = await db
    .prepare(
      `SELECT a.*,
              (SELECT COUNT(*) FROM developer_api_keys k WHERE k.application_id = a.id AND k.status = 'ACTIVE') AS active_keys_count
       FROM developer_applications a
       WHERE a.developer_id = ?
       ORDER BY a.id DESC`
    )
    .all(devId);

  const webhooks = (await db
    .prepare(
      `SELECT id, developer_id, application_id, api_key_id, url, secret_prefix, events_json,
              description, is_active, last_status_code, last_delivery_at, failure_count, created_at, updated_at
       FROM developer_webhooks
       WHERE developer_id = ?
       ORDER BY id DESC`
    )
    .all(devId)) as Array<Record<string, unknown>>;

  const webhookDeliveries = await db
    .prepare(
      `SELECT d.id, d.webhook_id, d.event_id, d.event_type, d.signature_header, d.status, d.http_status,
              d.attempt_count, d.duration_ms, d.error_message, d.delivered_at, d.created_at, w.url AS webhook_url
       FROM developer_webhook_deliveries d
       JOIN developer_webhooks w ON w.id = d.webhook_id
       WHERE d.developer_id = ?
       ORDER BY d.id DESC
       LIMIT 40`
    )
    .all(devId);

  const products = (await db
    .prepare(`SELECT * FROM developer_api_products WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`)
    .all()) as Array<Record<string, unknown>>;

  const recentUsage = await db
    .prepare(
      `SELECT l.*, k.key_prefix, k.key_name
       FROM developer_api_usage_logs l
       JOIN developer_api_keys k ON k.id = l.api_key_id
       WHERE l.developer_id = ?
       ORDER BY l.id DESC
       LIMIT 30`
    )
    .all(devId);

  res.json({
    developer: req.developer,
    subscriptions: subscriptions.map((s) => ({
      ...s,
      allowed_scopes: parseJsonSafe<string[]>(String(s.allowed_scopes_json || '[]'), []),
    })),
    orders,
    apps,
    webhooks: webhooks.map((w) => ({
      ...w,
      events: parseJsonSafe<string[]>(String(w.events_json || '["*"]'), ['*']),
      is_active: Boolean(w.is_active),
    })),
    webhookDeliveries,
    webhookEvents: SUPPORTED_WEBHOOK_EVENTS,
    products: products.map((prod) => ({
      ...prod,
      endpoints: parseJsonSafe<string[]>(String(prod.endpoints_json || '[]'), []),
      is_active: Boolean(prod.is_active),
    })),
    keys: keys.map((k) => ({
      ...k,
      scopes: parseJsonSafe<string[]>(String(k.scopes_json || '[]'), []),
      masked_key: `${String(k.key_prefix)}_••••••••••••••••`,
    })),
    recentUsage,
  });
});

// Developer Applications CRUD
developerApiRouter.post('/developer/apps', authenticateDeveloper, async (req, res) => {
  const { name, description, websiteUrl, callbackUrl, environment } = req.body ?? {};
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Application name (minimum 2 characters) is required.' });
    return;
  }
  const cleanCallback = String(callbackUrl || '').trim();
  if (cleanCallback && !isSafeWebhookUrl(cleanCallback)) {
    res.status(400).json({ error: 'Callback URL must be a valid public HTTP/HTTPS URL.' });
    return;
  }
  const baseSlug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'app';
  const slug = `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;
  const env = environment === 'test' ? 'test' : 'live';

  const ins = await db
    .prepare(
      `INSERT INTO developer_applications (
        developer_id, name, slug, description, website_url, callback_url, environment, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
    )
    .run(
      req.developer!.id,
      cleanName.slice(0, 120),
      slug,
      String(description || '').trim().slice(0, 500),
      String(websiteUrl || '').trim().slice(0, 250),
      cleanCallback.slice(0, 250),
      env
    );
  const created = await db.prepare(`SELECT * FROM developer_applications WHERE id = ?`).get(ins.lastInsertRowid);
  res.status(201).json({ application: created });
});

developerApiRouter.patch('/developer/apps/:id', authenticateDeveloper, async (req, res) => {
  const appId = Number(req.params.id);
  const existing = (await db
    .prepare(`SELECT * FROM developer_applications WHERE id = ? AND developer_id = ?`)
    .get(appId, req.developer!.id)) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Developer application not found.' });
    return;
  }
  const b = req.body ?? {};
  const nextEnv = b.environment === 'test' ? 'test' : b.environment === 'live' ? 'live' : String(existing.environment || 'live');
  const nextStatus = b.status === 'PAUSED' ? 'PAUSED' : b.status === 'ACTIVE' ? 'ACTIVE' : String(existing.status || 'ACTIVE');
  const cleanCallback = b.callbackUrl !== undefined ? String(b.callbackUrl).trim() : String(existing.callback_url || '');
  if (cleanCallback && !isSafeWebhookUrl(cleanCallback)) {
    res.status(400).json({ error: 'Callback URL must be a valid public HTTP/HTTPS URL.' });
    return;
  }
  await db
    .prepare(
      `UPDATE developer_applications
       SET name = ?, description = ?, website_url = ?, callback_url = ?, environment = ?, status = ?, updated_at = datetime('now')
       WHERE id = ? AND developer_id = ?`
    )
    .run(
      b.name !== undefined ? String(b.name).trim().slice(0, 120) : String(existing.name),
      b.description !== undefined ? String(b.description).trim().slice(0, 500) : String(existing.description || ''),
      b.websiteUrl !== undefined ? String(b.websiteUrl).trim().slice(0, 250) : String(existing.website_url || ''),
      cleanCallback.slice(0, 250),
      nextEnv,
      nextStatus,
      appId,
      req.developer!.id
    );
  res.json({ application: await db.prepare(`SELECT * FROM developer_applications WHERE id = ?`).get(appId) });
});

developerApiRouter.delete('/developer/apps/:id', authenticateDeveloper, async (req, res) => {
  const appId = Number(req.params.id);
  const existing = await db
    .prepare(`SELECT id FROM developer_applications WHERE id = ? AND developer_id = ?`)
    .get(appId, req.developer!.id);
  if (!existing) {
    res.status(404).json({ error: 'Developer application not found.' });
    return;
  }
  await db
    .prepare(`UPDATE developer_webhooks SET application_id = NULL WHERE application_id = ? AND developer_id = ?`)
    .run(appId, req.developer!.id);
  await db
    .prepare(`DELETE FROM developer_applications WHERE id = ? AND developer_id = ?`)
    .run(appId, req.developer!.id);
  res.json({ ok: true });
});

// Developer Webhooks CRUD & Signed Delivery Tests
developerApiRouter.post('/developer/webhooks', authenticateDeveloper, async (req, res) => {
  const { url, events, description, applicationId, apiKeyId } = req.body ?? {};
  let validUrl: string;
  try {
    validUrl = assertSafeWebhookUrl(String(url || ''));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
    return;
  }

  const eventList = Array.isArray(events) && events.length > 0 ? events.map(String) : ['*'];
  const rawSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
  const secretPrefix = rawSecret.slice(0, 12);
  const encrypted = encryptWebhookSecret(rawSecret);

  const ins = await db
    .prepare(
      `INSERT INTO developer_webhooks (
        developer_id, application_id, api_key_id, url, signing_secret_encrypted,
        secret_prefix, events_json, description, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      req.developer!.id,
      applicationId ? Number(applicationId) : null,
      apiKeyId ? Number(apiKeyId) : null,
      validUrl,
      encrypted,
      secretPrefix,
      JSON.stringify(eventList),
      String(description || '').trim().slice(0, 240)
    );

  const created = (await db
    .prepare(
      `SELECT id, developer_id, application_id, api_key_id, url, secret_prefix, events_json,
              description, is_active, last_status_code, last_delivery_at, failure_count, created_at
       FROM developer_webhooks WHERE id = ?`
    )
    .get(ins.lastInsertRowid)) as Record<string, unknown>;

  res.status(201).json({
    webhook: {
      ...created,
      events: eventList,
      is_active: Boolean(created.is_active),
    },
    signingSecret: rawSecret,
    notice: 'Save your HMAC-SHA256 signing secret now. Verify incoming X-KRR-Signature headers (t=<ts>,v1=<hmac>).',
  });
});

developerApiRouter.patch('/developer/webhooks/:id', authenticateDeveloper, async (req, res) => {
  const webhookId = Number(req.params.id);
  const existing = (await db
    .prepare(`SELECT * FROM developer_webhooks WHERE id = ? AND developer_id = ?`)
    .get(webhookId, req.developer!.id)) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Webhook endpoint not found.' });
    return;
  }
  const b = req.body ?? {};
  let nextUrl = String(existing.url);
  if (b.url !== undefined) {
    try {
      nextUrl = assertSafeWebhookUrl(String(b.url));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }
  }
  const nextEvents = Array.isArray(b.events) ? JSON.stringify(b.events.map(String)) : String(existing.events_json);
  const nextActive = b.isActive !== undefined ? (b.isActive ? 1 : 0) : Number(existing.is_active ?? 1);
  const nextDesc = b.description !== undefined ? String(b.description).trim().slice(0, 240) : String(existing.description || '');

  await db
    .prepare(
      `UPDATE developer_webhooks
       SET url = ?, events_json = ?, description = ?, is_active = ?, updated_at = datetime('now')
       WHERE id = ? AND developer_id = ?`
    )
    .run(nextUrl, nextEvents, nextDesc, nextActive, webhookId, req.developer!.id);

  res.json({ ok: true });
});

developerApiRouter.delete('/developer/webhooks/:id', authenticateDeveloper, async (req, res) => {
  const webhookId = Number(req.params.id);
  const existing = await db
    .prepare(`SELECT id FROM developer_webhooks WHERE id = ? AND developer_id = ?`)
    .get(webhookId, req.developer!.id);
  if (!existing) {
    res.status(404).json({ error: 'Webhook endpoint not found.' });
    return;
  }
  await db.prepare(`DELETE FROM developer_webhooks WHERE id = ? AND developer_id = ?`).run(webhookId, req.developer!.id);
  res.json({ ok: true });
});

developerApiRouter.post('/developer/webhooks/:id/rotate-secret', authenticateDeveloper, async (req, res) => {
  const webhookId = Number(req.params.id);
  const existing = await db
    .prepare(`SELECT id FROM developer_webhooks WHERE id = ? AND developer_id = ?`)
    .get(webhookId, req.developer!.id);
  if (!existing) {
    res.status(404).json({ error: 'Webhook endpoint not found.' });
    return;
  }
  const rawSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
  const secretPrefix = rawSecret.slice(0, 12);
  const encrypted = encryptWebhookSecret(rawSecret);
  await db
    .prepare(
      `UPDATE developer_webhooks
       SET signing_secret_encrypted = ?, secret_prefix = ?, updated_at = datetime('now')
       WHERE id = ? AND developer_id = ?`
    )
    .run(encrypted, secretPrefix, webhookId, req.developer!.id);
  res.json({
    ok: true,
    secretPrefix,
    signingSecret: rawSecret,
    notice: 'Previous signing secret is now invalid. Save your new HMAC-SHA256 secret now.',
  });
});

developerApiRouter.post('/developer/webhooks/:id/test', authenticateDeveloper, async (req, res) => {
  const webhookId = Number(req.params.id);
  try {
    const result = await sendTestWebhook(webhookId, req.developer!.id, String(req.body?.eventType || 'webhook.test'));
    res.json({ ok: true, delivery: result });
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

developerApiRouter.get('/developer/webhooks/:id/deliveries', authenticateDeveloper, async (req, res) => {
  const webhookId = Number(req.params.id);
  const existing = await db
    .prepare(`SELECT id FROM developer_webhooks WHERE id = ? AND developer_id = ?`)
    .get(webhookId, req.developer!.id);
  if (!existing) {
    res.status(404).json({ error: 'Webhook endpoint not found.' });
    return;
  }
  const deliveries = await db
    .prepare(
      `SELECT id, webhook_id, event_id, event_type, signature_header, status, http_status,
              response_body, attempt_count, duration_ms, error_message, delivered_at, created_at
       FROM developer_webhook_deliveries
       WHERE webhook_id = ? AND developer_id = ?
       ORDER BY id DESC
       LIMIT 50`
    )
    .all(webhookId, req.developer!.id);
  res.json({ deliveries });
});

developerApiRouter.post(
  '/developer/orders',
  authenticateDeveloper,
  rateLimit(15, 60_000),
  uploadDevProof.single('proofFile'),
  async (req, res) => {
    const { planId, paymentMethod, transactionRef, senderNumber, paymentDate, notes, schoolId } = req.body ?? {};
    const plan = await db
      .prepare(`SELECT * FROM developer_api_plans WHERE id = ? AND is_active = 1`)
      .get<Record<string, unknown>>(Number(planId));

    if (!plan) {
      res.status(404).json({ error: 'Selected developer API plan not found or inactive.' });
      return;
    }

    const method = paymentMethod === 'ORANGE_MONEY' ? 'ORANGE_MONEY' : 'MTN_MOMO';
    const cleanTxRef = String(transactionRef || '').trim();
    if (!cleanTxRef) {
      res.status(400).json({ error: 'Mobile Money transaction reference is required.' });
      return;
    }

    const dup = await db
      .prepare(
        `SELECT id FROM developer_api_orders
         WHERE payment_method = ? AND transaction_ref = ? AND status IN ('PAYMENT_UNDER_REVIEW', 'APPROVED')`
      )
      .get(method, cleanTxRef);
    if (dup) {
      res.status(409).json({ error: 'This Mobile Money transaction reference has already been submitted.' });
      return;
    }

    const orderNumber = generateDevOrderNumber();
    let proofStored = '';
    let proofOriginal = '';
    let proofMime = '';
    let proofSize = 0;
    let proofSha = '';

    if (req.file) {
      const check = validateUploadedFile(req.file.buffer, req.file.originalname, req.file.mimetype);
      if (!check.valid) {
        res.status(400).json({ error: check.error || 'Invalid payment proof file.' });
        return;
      }
      proofStored = `dev_proof_${req.developer!.id}_${crypto.randomBytes(10).toString('hex')}${check.ext}`;
      proofOriginal = req.file.originalname;
      proofMime = check.detectedMime;
      proofSize = req.file.buffer.length;
      const cloudObj = await uploadCloudObject({
        schoolId: schoolId ? Number(schoolId) : null,
        ownerUserId: null,
        bucket: 'financial-documents',
        entityType: 'developer_api_order',
        entityId: orderNumber,
        originalFilename: req.file.originalname,
        buffer: req.file.buffer,
        mimeType: check.detectedMime,
        ext: check.ext,
        isImageMedia: check.ext !== '.pdf',
        accessLevel: 'PRIVATE',
        legacyMirrorDir: DEV_PROOFS_DIR,
        legacyStoredFilename: proofStored,
      });
      proofSha = cloudObj.sha256;
    }

    const targetSchoolId = schoolId ? Number(schoolId) : null;
    const result = await db
      .prepare(
        `INSERT INTO developer_api_orders (
          order_number, developer_id, plan_id, school_id, billing_period, amount, currency,
          payment_method, transaction_ref, sender_number, payment_date,
          proof_stored_filename, proof_original_filename, proof_mime_type, proof_size_bytes, proof_sha256,
          notes, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAYMENT_UNDER_REVIEW')`
      )
      .run(
        orderNumber,
        req.developer!.id,
        Number(plan.id),
        targetSchoolId,
        String(plan.billing_period),
        Number(plan.price),
        String(plan.currency),
        method,
        cleanTxRef,
        String(senderNumber || '').trim(),
        String(paymentDate || new Date().toISOString().slice(0, 10)).trim(),
        proofStored,
        proofOriginal,
        proofMime,
        proofSize,
        proofSha,
        String(notes || '').trim()
      );

    const orderId = Number(result.lastInsertRowid);
    await logAudit({
      schoolId: null,
      actorUserId: null,
      entityType: 'developer_api_order',
      entityId: orderId,
      action: 'DEVELOPER_API_ORDER_SUBMITTED',
      details: { orderNumber, developerId: req.developer!.id, planCode: plan.code, method },
      ipAddress: req.ip,
    });

    const settings = await getPlatformSettings();
    const alertEmail = settings.payment_alert_email || settings.support_email;
    if (alertEmail) {
      await sendEmailNotification({
        schoolId: null,
        to: alertEmail,
        subject: `[${settings.platform_name}] New Developer API Purchase Order – ${orderNumber}`,
        category: 'DEV_API_ORDER_SUBMITTED',
        html: `<p>Developer <strong>${escapeHtml(req.developer!.full_name)}</strong> (${escapeHtml(req.developer!.email)}) submitted order <strong>${escapeHtml(orderNumber)}</strong> for plan <strong>${escapeHtml(plan.name_en)}</strong> (${escapeHtml(plan.price)} ${escapeHtml(plan.currency)} via ${escapeHtml(method)}, Tx Ref: ${escapeHtml(cleanTxRef)}).</p>`,
      });
    }

    res.status(201).json({
      id: orderId,
      orderNumber,
      status: 'PAYMENT_UNDER_REVIEW',
    });
  }
);

developerApiRouter.post('/developer/keys', authenticateDeveloper, async (req, res) => {
  const { subscriptionId, keyName, scopes, allowedIps, webhookUrl, schoolId, applicationId, environment, expiresAt } =
    req.body ?? {};
  if (!subscriptionId || !keyName || !String(keyName).trim()) {
    res.status(400).json({ error: 'Active subscription ID and API key label are required.' });
    return;
  }

  const sub = await db
    .prepare(
      `SELECT * FROM developer_api_subscriptions
       WHERE id = ? AND developer_id = ? AND status = 'ACTIVE'`
    )
    .get<Record<string, unknown>>(Number(subscriptionId), req.developer!.id);

  if (!sub || new Date(String(sub.expires_at)).getTime() < Date.now()) {
    res.status(403).json({ error: 'Active non-expired API subscription required to create API keys.' });
    return;
  }

  let validAppId: number | null = null;
  if (applicationId) {
    const appRow = await db
      .prepare(`SELECT id FROM developer_applications WHERE id = ? AND developer_id = ?`)
      .get<{ id: number }>(Number(applicationId), req.developer!.id);
    if (!appRow) {
      res.status(404).json({ error: 'Selected developer application not found.' });
      return;
    }
    validAppId = appRow.id;
  }

  let cleanExpiresAt: string | null = null;
  if (expiresAt) {
    const parsedMs = Date.parse(String(expiresAt));
    if (!Number.isFinite(parsedMs) || parsedMs <= Date.now()) {
      res.status(400).json({ error: 'Key expiration date must be a valid future ISO timestamp.' });
      return;
    }
    cleanExpiresAt = new Date(parsedMs).toISOString();
  }

  const activeKeyCount =
    (
      await db
        .prepare(`SELECT COUNT(*) AS cnt FROM developer_api_keys WHERE subscription_id = ? AND status = 'ACTIVE'`)
        .get<{ cnt: number }>(Number(sub.id))
    )?.cnt ?? 0;

  if (activeKeyCount >= Number(sub.max_api_keys || 2)) {
    res.status(403).json({
      error: `API key quota reached (${sub.max_api_keys} active keys max on this plan). Revoke an existing key or upgrade.`,
    });
    return;
  }

  const cleanWebhook = String(webhookUrl || '').trim();
  if (!isSafeWebhookUrl(cleanWebhook)) {
    res.status(400).json({ error: 'Webhook URL must be a valid public HTTP/HTTPS URL.' });
    return;
  }

  const allowedSubScopes = parseJsonSafe<string[]>(String(sub.allowed_scopes_json || '[]'), []);
  const requestedScopes = Array.isArray(scopes) && scopes.length > 0 ? scopes.map(String) : allowedSubScopes;
  const grantedScopes = requestedScopes.filter((s) => allowedSubScopes.includes(s));
  if (grantedScopes.length === 0) {
    res.status(400).json({ error: 'Select at least one scope permitted by your API subscription.' });
    return;
  }

  const cleanAllowedIps = String(allowedIps || '').trim();
  if (cleanAllowedIps && Number(sub.allow_ip_allowlist ?? 0) !== 1) {
    res.status(403).json({
      code: 'IP_ALLOWLIST_NOT_INCLUDED_IN_PLAN',
      error:
        'IP allowlisting is not included in your current API plan. Upgrade to Growth EdTech API or Enterprise Partner Suite.',
    });
    return;
  }

  const allowMultiSchool = Number(sub.allow_multi_school ?? 0) === 1;
  let pinnedSchoolId: number | null = sub.school_id ? Number(sub.school_id) : null;
  if (!pinnedSchoolId && schoolId !== undefined && schoolId !== null && String(schoolId).trim() !== '') {
    const parsedSchoolId = Number(schoolId);
    if (!Number.isInteger(parsedSchoolId) || parsedSchoolId <= 0) {
      res.status(400).json({ error: 'Selected schoolId must be a valid positive integer.' });
      return;
    }
    const targetSchool = await db
      .prepare(`SELECT id FROM schools WHERE id = ? AND is_active = 1`)
      .get<{ id: number }>(parsedSchoolId);
    if (!targetSchool) {
      res.status(404).json({ error: 'Selected school not found or inactive.' });
      return;
    }
    pinnedSchoolId = targetSchool.id;
  }
  if (!allowMultiSchool && !pinnedSchoolId) {
    res.status(403).json({
      code: 'MULTI_SCHOOL_NOT_INCLUDED_IN_PLAN',
      error:
        'Multi-school tenant access is not included in your current API plan. Select a single schoolId for this key or upgrade to Enterprise Partner Suite.',
    });
    return;
  }

  const keyEnv: 'live' | 'test' = environment === 'test' ? 'test' : 'live';
  const { rawKey, keyPrefix, keyHash } = generateRawApiKey(keyEnv);
  const webhookSecret = cleanWebhook ? `whsec_${crypto.randomBytes(16).toString('hex')}` : '';

  const ins = await db
    .prepare(
      `INSERT INTO developer_api_keys (
        developer_id, subscription_id, application_id, school_id, key_name, key_prefix, key_hash,
        environment, expires_at, scopes_json, allowed_ips, webhook_url, webhook_secret_hash, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
    )
    .run(
      req.developer!.id,
      Number(sub.id),
      validAppId,
      pinnedSchoolId,
      String(keyName).trim().slice(0, 120),
      keyPrefix,
      keyHash,
      keyEnv,
      cleanExpiresAt,
      JSON.stringify(grantedScopes),
      cleanAllowedIps,
      cleanWebhook,
      webhookSecret ? hashToken(webhookSecret) : ''
    );

  res.status(201).json({
    id: Number(ins.lastInsertRowid),
    keyName: String(keyName).trim(),
    keyPrefix,
    environment: keyEnv,
    expiresAt: cleanExpiresAt,
    applicationId: validAppId,
    apiKey: rawKey,
    webhookSecret: webhookSecret || undefined,
    scopes: grantedScopes,
    notice: 'Store this API key securely now. For security, the full key cannot be shown again.',
  });
});

developerApiRouter.post('/developer/keys/:id/rotate', authenticateDeveloper, async (req, res) => {
  const keyId = Number(req.params.id);
  const existing = await db
    .prepare(
      `SELECT k.*, s.status AS sub_status, s.expires_at
       FROM developer_api_keys k
       JOIN developer_api_subscriptions s ON s.id = k.subscription_id
       WHERE k.id = ? AND k.developer_id = ?`
    )
    .get<Record<string, unknown>>(keyId, req.developer!.id);

  if (!existing || existing.status !== 'ACTIVE' || existing.sub_status !== 'ACTIVE') {
    res.status(404).json({ error: 'Active API key not found for rotation.' });
    return;
  }

  const keyEnv: 'live' | 'test' = existing.environment === 'test' ? 'test' : 'live';
  const { rawKey, keyPrefix, keyHash } = generateRawApiKey(keyEnv);
  await db.prepare(`UPDATE developer_api_keys SET key_prefix = ?, key_hash = ? WHERE id = ?`).run(keyPrefix, keyHash, keyId);

  res.json({
    id: keyId,
    keyPrefix,
    environment: keyEnv,
    apiKey: rawKey,
    notice: 'Previous API key secret is now invalidated. Save your rotated key securely.',
  });
});

developerApiRouter.post('/developer/keys/:id/revoke', authenticateDeveloper, async (req, res) => {
  const keyId = Number(req.params.id);
  const existing = await db
    .prepare(`SELECT id, key_prefix, key_name, application_id FROM developer_api_keys WHERE id = ? AND developer_id = ?`)
    .get<{ id: number; key_prefix: string; key_name: string; application_id: number | null }>(keyId, req.developer!.id);
  if (!existing) {
    res.status(404).json({ error: 'API key not found.' });
    return;
  }
  await db.prepare(`UPDATE developer_api_keys SET status = 'REVOKED', revoked_at = datetime('now') WHERE id = ?`).run(keyId);
  void dispatchWebhookEvent(
    req.developer!.id,
    'api_key.revoked',
    {
      keyId,
      keyPrefix: existing.key_prefix,
      keyName: existing.key_name,
      revokedBy: 'developer',
    },
    { applicationId: existing.application_id }
  );
  res.json({ ok: true });
});

// ===========================================================================
// 3. SUPER ADMIN COMMERCIAL API MARKETPLACE MANAGEMENT
// ===========================================================================

developerApiRouter.get(
  '/saas/developer-api/overview',
  authenticate,
  requireRoles('platform_super_admin'),
  async (_req, res) => {
    const plans = (await db.prepare(`SELECT * FROM developer_api_plans ORDER BY sort_order ASC, id ASC`).all()) as Array<
      Record<string, unknown>
    >;
    const developers = await db
      .prepare(
        `SELECT id, full_name, company_name, email, phone, website_url, intended_use_case, status, created_at
         FROM developer_accounts ORDER BY created_at DESC`
      )
      .all();
    const orders = await db
      .prepare(
        `SELECT o.*, d.full_name AS developer_name, d.email AS developer_email, d.company_name,
                p.name_en AS plan_name, p.code AS plan_code
         FROM developer_api_orders o
         JOIN developer_accounts d ON d.id = o.developer_id
         JOIN developer_api_plans p ON p.id = o.plan_id
         ORDER BY o.created_at DESC`
      )
      .all();
    const keys = (await db
      .prepare(
        `SELECT k.id, k.developer_id, k.subscription_id, k.school_id, k.key_name, k.key_prefix, k.scopes_json,
                k.status, k.last_used_at, k.total_requests, k.created_at,
                d.full_name AS developer_name, d.email AS developer_email,
                p.name_en AS plan_name, s.expires_at, s.requests_used_month, s.monthly_request_quota
         FROM developer_api_keys k
         JOIN developer_accounts d ON d.id = k.developer_id
         JOIN developer_api_subscriptions s ON s.id = k.subscription_id
         JOIN developer_api_plans p ON p.id = s.plan_id
         ORDER BY k.created_at DESC`
      )
      .all()) as Array<Record<string, unknown>>;

    const products = (await db.prepare(`SELECT * FROM developer_api_products ORDER BY sort_order ASC, id ASC`).all()) as Array<
      Record<string, unknown>
    >;

    const metrics = await db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM developer_accounts) AS totalDevelopers,
          (SELECT COUNT(*) FROM developer_api_orders WHERE status = 'PAYMENT_UNDER_REVIEW') AS pendingOrders,
          (SELECT COUNT(*) FROM developer_api_keys WHERE status = 'ACTIVE') AS activeKeys,
          (SELECT COALESCE(SUM(total_requests), 0) FROM developer_api_keys) AS totalApiCalls,
          (SELECT COALESCE(SUM(amount), 0) FROM developer_api_orders WHERE status = 'APPROVED') AS totalApiRevenue,
          (SELECT COUNT(*) FROM developer_applications) AS totalApps,
          (SELECT COUNT(*) FROM developer_webhooks WHERE is_active = 1) AS activeWebhooks`
      )
      .get();

    res.json({
      metrics,
      products: products.map((prod) => ({
        ...prod,
        endpoints: parseJsonSafe<string[]>(String(prod.endpoints_json || '[]'), []),
        is_active: Boolean(prod.is_active),
      })),
      plans: plans.map((p) => ({
        ...p,
        allowed_scopes: parseJsonSafe<string[]>(String(p.allowed_scopes_json || '[]'), []),
        features: parseJsonSafe<string[]>(String(p.features_json || '[]'), []),
        allow_ip_allowlist: Boolean(p.allow_ip_allowlist),
        allow_openapi_access: Boolean(p.allow_openapi_access),
        allow_multi_school: Boolean(p.allow_multi_school),
        priority_support: Boolean(p.priority_support),
        is_featured: Boolean(p.is_featured),
        is_active: Boolean(p.is_active),
      })),
      developers,
      orders,
      keys: keys.map((k) => ({
        ...k,
        scopes: parseJsonSafe<string[]>(String(k.scopes_json || '[]'), []),
      })),
    });
  }
);

developerApiRouter.post(
  '/saas/developer-api/plans',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const {
      code,
      name_en,
      name_fr,
      description_en,
      description_fr,
      billing_period,
      duration_days,
      price,
      currency,
      monthly_request_quota,
      rate_limit_per_minute,
      max_api_keys,
      allowed_scopes,
      allow_ip_allowlist,
      allow_openapi_access,
      allow_multi_school,
      priority_support,
      features,
      is_featured,
      is_active,
      sort_order,
    } = req.body ?? {};

    if (!code || !name_en) {
      res.status(400).json({ error: 'Plan code and English name are required.' });
      return;
    }

    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    try {
      const ins = await db
        .prepare(
          `INSERT INTO developer_api_plans (
            code, name_en, name_fr, description_en, description_fr, billing_period, duration_days,
            price, currency, monthly_request_quota, rate_limit_per_minute, max_api_keys,
            allowed_scopes_json, allow_ip_allowlist, allow_openapi_access, allow_multi_school, priority_support,
            features_json, is_featured, is_active, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          cleanCode,
          String(name_en).trim(),
          String(name_fr || name_en).trim(),
          String(description_en || '').trim(),
          String(description_fr || '').trim(),
          ['MONTHLY', 'ANNUAL', 'LIFETIME'].includes(String(billing_period)) ? String(billing_period) : 'MONTHLY',
          Math.max(1, Number.isFinite(Number(duration_days)) ? Math.round(Number(duration_days)) : 30),
          Math.max(0, Number.isFinite(Number(price)) ? Number(price) : 0),
          String(currency || 'XAF').toUpperCase(),
          Math.max(100, Number.isFinite(Number(monthly_request_quota)) ? Math.round(Number(monthly_request_quota)) : 25000),
          Math.max(1, Number.isFinite(Number(rate_limit_per_minute)) ? Math.round(Number(rate_limit_per_minute)) : 60),
          Math.max(1, Number.isFinite(Number(max_api_keys)) ? Math.round(Number(max_api_keys)) : 2),
          JSON.stringify(Array.isArray(allowed_scopes) && allowed_scopes.length ? allowed_scopes : ['usage:read', 'schools:read', 'verify:read']),
          allow_ip_allowlist ? 1 : 0,
          allow_openapi_access ? 1 : 0,
          allow_multi_school ? 1 : 0,
          priority_support ? 1 : 0,
          JSON.stringify(Array.isArray(features) ? features : []),
          is_featured ? 1 : 0,
          is_active === false ? 0 : 1,
          Number.isFinite(Number(sort_order)) ? Math.round(Number(sort_order)) : 10
        );

      res.status(201).json({ id: Number(ins.lastInsertRowid), code: cleanCode });
    } catch (err) {
      const e = err as { code?: string; message?: string };
      if (e?.code === '23505' || /unique|duplicate key/i.test(String(e?.message || ''))) {
        res.status(409).json({ error: `A Developer API plan with code "${cleanCode}" already exists.` });
        return;
      }
      throw err;
    }
  }
);

developerApiRouter.patch(
  '/saas/developer-api/plans/:id',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const planId = Number(req.params.id);
    const existing = (await db.prepare(`SELECT * FROM developer_api_plans WHERE id = ?`).get(planId)) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Developer API plan not found.' });
      return;
    }
    const body = req.body ?? {};
    const nextBillingPeriod =
      body.billing_period && ['MONTHLY', 'ANNUAL', 'LIFETIME'].includes(String(body.billing_period))
        ? String(body.billing_period)
        : null;
    await db
      .prepare(
        `UPDATE developer_api_plans SET
          name_en = COALESCE(?, name_en),
          name_fr = COALESCE(?, name_fr),
          description_en = COALESCE(?, description_en),
          description_fr = COALESCE(?, description_fr),
          billing_period = COALESCE(?, billing_period),
          price = COALESCE(?, price),
          currency = COALESCE(?, currency),
          duration_days = COALESCE(?, duration_days),
          monthly_request_quota = COALESCE(?, monthly_request_quota),
          rate_limit_per_minute = COALESCE(?, rate_limit_per_minute),
          max_api_keys = COALESCE(?, max_api_keys),
          allowed_scopes_json = COALESCE(?, allowed_scopes_json),
          allow_ip_allowlist = COALESCE(?, allow_ip_allowlist),
          allow_openapi_access = COALESCE(?, allow_openapi_access),
          allow_multi_school = COALESCE(?, allow_multi_school),
          priority_support = COALESCE(?, priority_support),
          features_json = COALESCE(?, features_json),
          is_featured = COALESCE(?, is_featured),
          is_active = COALESCE(?, is_active),
          sort_order = COALESCE(?, sort_order),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        body.name_en !== undefined ? String(body.name_en).trim() : null,
        body.name_fr !== undefined ? String(body.name_fr).trim() : null,
        body.description_en !== undefined ? String(body.description_en).trim() : null,
        body.description_fr !== undefined ? String(body.description_fr).trim() : null,
        nextBillingPeriod,
        body.price !== undefined && body.price !== '' && Number.isFinite(Number(body.price))
          ? Math.max(0, Number(body.price))
          : null,
        body.currency !== undefined ? String(body.currency).trim().toUpperCase().slice(0, 6) : null,
        body.duration_days !== undefined && body.duration_days !== '' && Number.isFinite(Number(body.duration_days))
          ? Math.max(1, Math.round(Number(body.duration_days)))
          : null,
        body.monthly_request_quota !== undefined && body.monthly_request_quota !== '' && Number.isFinite(Number(body.monthly_request_quota))
          ? Math.max(100, Math.round(Number(body.monthly_request_quota)))
          : null,
        body.rate_limit_per_minute !== undefined && body.rate_limit_per_minute !== '' && Number.isFinite(Number(body.rate_limit_per_minute))
          ? Math.max(1, Math.round(Number(body.rate_limit_per_minute)))
          : null,
        body.max_api_keys !== undefined && body.max_api_keys !== '' && Number.isFinite(Number(body.max_api_keys))
          ? Math.max(1, Math.round(Number(body.max_api_keys)))
          : null,
        Array.isArray(body.allowed_scopes) ? JSON.stringify(body.allowed_scopes) : null,
        body.allow_ip_allowlist !== undefined ? (body.allow_ip_allowlist ? 1 : 0) : null,
        body.allow_openapi_access !== undefined ? (body.allow_openapi_access ? 1 : 0) : null,
        body.allow_multi_school !== undefined ? (body.allow_multi_school ? 1 : 0) : null,
        body.priority_support !== undefined ? (body.priority_support ? 1 : 0) : null,
        Array.isArray(body.features) ? JSON.stringify(body.features) : null,
        body.is_featured !== undefined ? (body.is_featured ? 1 : 0) : null,
        body.is_active !== undefined ? (body.is_active ? 1 : 0) : null,
        body.sort_order !== undefined && body.sort_order !== '' && Number.isFinite(Number(body.sort_order))
          ? Math.round(Number(body.sort_order))
          : null,
        planId
      );

    const updatedPlan = (await db.prepare(`SELECT * FROM developer_api_plans WHERE id = ?`).get(planId)) as Record<string, unknown>;
    let syncedSubscriptions = 0;
    if (body.syncActiveSubscriptions !== false) {
      const syncRes = await db
        .prepare(
          `UPDATE developer_api_subscriptions
           SET monthly_request_quota = ?,
               rate_limit_per_minute = ?,
               max_api_keys = ?,
               allowed_scopes_json = ?,
               allow_ip_allowlist = ?,
               allow_openapi_access = ?,
               allow_multi_school = ?,
               priority_support = ?
           WHERE plan_id = ? AND status = 'ACTIVE'`
        )
        .run(
          Number(updatedPlan.monthly_request_quota),
          Number(updatedPlan.rate_limit_per_minute),
          Number(updatedPlan.max_api_keys),
          String(updatedPlan.allowed_scopes_json),
          Number(updatedPlan.allow_ip_allowlist ?? 0),
          Number(updatedPlan.allow_openapi_access ?? 0),
          Number(updatedPlan.allow_multi_school ?? 0),
          Number(updatedPlan.priority_support ?? 0),
          planId
        );
      syncedSubscriptions = syncRes.changes;
    }

    res.json({
      ok: true,
      syncedSubscriptions,
      plan: {
        ...updatedPlan,
        allowed_scopes: parseJsonSafe<string[]>(String(updatedPlan.allowed_scopes_json || '[]'), []),
        features: parseJsonSafe<string[]>(String(updatedPlan.features_json || '[]'), []),
        allow_ip_allowlist: Boolean(updatedPlan.allow_ip_allowlist),
        allow_openapi_access: Boolean(updatedPlan.allow_openapi_access),
        allow_multi_school: Boolean(updatedPlan.allow_multi_school),
        priority_support: Boolean(updatedPlan.priority_support),
        is_featured: Boolean(updatedPlan.is_featured),
        is_active: Boolean(updatedPlan.is_active),
      },
    });
  }
);

developerApiRouter.get(
  '/saas/developer-api/orders/:id/proof',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const order = await db
      .prepare(`SELECT school_id, proof_stored_filename, proof_original_filename, proof_mime_type FROM developer_api_orders WHERE id = ?`)
      .get<{ school_id: number | null; proof_stored_filename: string; proof_original_filename: string; proof_mime_type: string }>(
        Number(req.params.id)
      );

    if (!order || !order.proof_stored_filename) {
      res.status(404).json({ error: 'Payment proof file not found for this order.' });
      return;
    }

    try {
      const loaded = await readLegacyOrCloudBuffer({
        storedFilename: order.proof_stored_filename,
        schoolId: order.school_id,
        legacyDir: DEV_PROOFS_DIR,
      });
      res.setHeader('Content-Type', order.proof_mime_type || loaded.mimeType || 'application/octet-stream');
      if (order.proof_original_filename) {
        res.setHeader('Content-Disposition', `inline; filename="${order.proof_original_filename.replace(/"/g, '')}"`);
      }
      res.send(loaded.buffer);
    } catch {
      res.status(404).json({ error: 'Payment proof file missing from storage.' });
    }
  }
);

developerApiRouter.post(
  '/saas/developer-api/orders/:id/review',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const orderId = Number(req.params.id);
    const { action, reviewNote } = req.body ?? {};
    if (!['APPROVE', 'REJECT'].includes(String(action))) {
      res.status(400).json({ error: 'Review action must be APPROVE or REJECT.' });
      return;
    }

    const order = await db
      .prepare(
        `SELECT o.*, d.full_name AS dev_name, d.email AS dev_email,
                p.name_en AS plan_name, p.duration_days, p.monthly_request_quota,
                p.rate_limit_per_minute, p.max_api_keys, p.allowed_scopes_json,
                p.allow_ip_allowlist, p.allow_openapi_access, p.allow_multi_school, p.priority_support
         FROM developer_api_orders o
         JOIN developer_accounts d ON d.id = o.developer_id
         JOIN developer_api_plans p ON p.id = o.plan_id
         WHERE o.id = ?`
      )
      .get<Record<string, unknown>>(orderId);

    if (!order) {
      res.status(404).json({ error: 'Developer API order not found.' });
      return;
    }
    if (order.status === 'APPROVED') {
      res.status(409).json({ error: 'Order has already been approved.' });
      return;
    }

    const note = String(reviewNote || '').trim();
    if (action === 'REJECT') {
      if (!note) {
        res.status(400).json({ error: 'Provide a clear rejection reason for the developer.' });
        return;
      }
      await db
        .prepare(
          `UPDATE developer_api_orders
           SET status = 'REJECTED', reviewed_by = ?, reviewed_at = datetime('now'), review_note = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(req.user!.id, note, orderId);

      await sendEmailNotification({
        schoolId: null,
        to: String(order.dev_email),
        subject: `KRR GLOBAL Developer API Order Update – ${String(order.order_number)}`,
        category: 'DEV_API_ORDER_REJECTED',
        html: `<p>Dear ${escapeHtml(order.dev_name)},</p><p>Your API plan order <strong>${escapeHtml(order.order_number)}</strong> could not be approved. Reason: ${escapeHtml(note)}</p>`,
      });

      res.json({ ok: true, status: 'REJECTED' });
      return;
    }

    const durationDays = Math.max(1, Number(order.duration_days || 30));
    const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();
    const quotaResetAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const subscriptionId = await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE developer_api_orders
           SET status = 'APPROVED', reviewed_by = ?, reviewed_at = datetime('now'), review_note = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(req.user!.id, note, orderId);

      const subRes = await db
        .prepare(
          `INSERT INTO developer_api_subscriptions (
            developer_id, plan_id, order_id, school_id, status, starts_at, expires_at,
            monthly_request_quota, rate_limit_per_minute, max_api_keys, allowed_scopes_json,
            allow_ip_allowlist, allow_openapi_access, allow_multi_school, priority_support,
            requests_used_month, quota_reset_at
          ) VALUES (?, ?, ?, ?, 'ACTIVE', datetime('now'), ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        )
        .run(
          Number(order.developer_id),
          Number(order.plan_id),
          orderId,
          order.school_id ? Number(order.school_id) : null,
          expiresAt,
          Number(order.monthly_request_quota || 25000),
          Number(order.rate_limit_per_minute || 60),
          Number(order.max_api_keys || 2),
          String(order.allowed_scopes_json || '["usage:read","schools:read","verify:read"]'),
          Number(order.allow_ip_allowlist ?? 0),
          Number(order.allow_openapi_access ?? 0),
          Number(order.allow_multi_school ?? 0),
          Number(order.priority_support ?? 0),
          quotaResetAt
        );

      const subId = Number(subRes.lastInsertRowid);
      await logAudit({
        schoolId: null,
        actorUserId: req.user!.id,
        entityType: 'developer_api_order',
        entityId: orderId,
        action: 'DEVELOPER_API_ORDER_APPROVED',
        details: { subscriptionId: subId, developerId: order.developer_id },
        ipAddress: req.ip,
      });
      return subId;
    });

    await sendEmailNotification({
      schoolId: null,
      to: String(order.dev_email),
      subject: `KRR GLOBAL Developer API Activated – ${String(order.plan_name)}`,
      category: 'DEV_API_ORDER_APPROVED',
      html: `<p>Dear ${escapeHtml(order.dev_name)},</p><p>Your API license for <strong>${escapeHtml(order.plan_name)}</strong> (Order ${escapeHtml(order.order_number)}) is now <strong>ACTIVE</strong> until ${escapeHtml(expiresAt.slice(0, 10))}. Sign in to the Developer API Portal to generate your live API keys.</p>`,
    });

    void dispatchWebhookEvent(Number(order.developer_id), 'api_subscription.activated', {
      orderNumber: order.order_number,
      subscriptionId,
      planName: order.plan_name,
      expiresAt,
    });

    res.json({ ok: true, status: 'APPROVED', subscriptionId, expiresAt });
  }
);

developerApiRouter.post(
  '/saas/developer-api/keys/:id/revoke',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const keyId = Number(req.params.id);
    const keyRow = await db
      .prepare(`SELECT developer_id, key_prefix, key_name, application_id FROM developer_api_keys WHERE id = ?`)
      .get<{ developer_id: number; key_prefix: string; key_name: string; application_id: number | null }>(keyId);
    await db.prepare(`UPDATE developer_api_keys SET status = 'REVOKED', revoked_at = datetime('now') WHERE id = ?`).run(keyId);
    await logAudit({
      schoolId: null,
      actorUserId: req.user!.id,
      entityType: 'developer_api_key',
      entityId: keyId,
      action: 'ADMIN_REVOKED_API_KEY',
      ipAddress: req.ip,
    });
    if (keyRow) {
      void dispatchWebhookEvent(
        keyRow.developer_id,
        'api_key.revoked',
        {
          keyId,
          keyPrefix: keyRow.key_prefix,
          keyName: keyRow.key_name,
          revokedBy: 'platform_super_admin',
        },
        { applicationId: keyRow.application_id }
      );
    }
    res.json({ ok: true });
  }
);

developerApiRouter.patch(
  '/saas/developer-api/developers/:id/status',
  authenticate,
  requireRoles('platform_super_admin'),
  async (req, res) => {
    const devId = Number(req.params.id);
    const nextStatus = req.body?.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
    await db
      .prepare(`UPDATE developer_accounts SET status = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(nextStatus, devId);
    if (nextStatus === 'SUSPENDED') {
      await db.prepare(`DELETE FROM developer_sessions WHERE developer_id = ?`).run(devId);
    }
    res.json({ ok: true, status: nextStatus });
  }
);

// ===========================================================================
// 4. COMMERCIAL VERSIONED DEVELOPER API CONSUMPTION ROUTES (/api/v1/*)
// ===========================================================================

developerApiRouter.get('/v1/account/usage', authenticateDeveloperApiKey('usage:read'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  const sub = await db
    .prepare(
      `SELECT s.id, s.status, s.starts_at, s.expires_at, s.monthly_request_quota,
              s.rate_limit_per_minute, s.max_api_keys, s.requests_used_month, s.quota_reset_at,
              s.allow_ip_allowlist, s.allow_openapi_access, s.allow_multi_school, s.priority_support,
              p.code AS plan_code, p.name_en AS plan_name
       FROM developer_api_subscriptions s
       JOIN developer_api_plans p ON p.id = s.plan_id
       WHERE s.id = ?`
    )
    .get(ctx.subscriptionId);

  res.json({
    keyId: ctx.keyId,
    scopes: ctx.scopes,
    pinnedSchoolId: ctx.schoolId,
    entitlements: {
      allowIpAllowlist: ctx.allowIpAllowlist,
      allowOpenApiAccess: ctx.allowOpenApiAccess,
      allowMultiSchool: ctx.allowMultiSchool,
      prioritySupport: ctx.prioritySupport,
    },
    subscription: sub,
    quotaRemaining: Math.max(0, ctx.monthlyQuota - ctx.requestsUsedMonth),
  });
});

developerApiRouter.get('/v1/schools', authenticateDeveloperApiKey('schools:read'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  if (ctx.schoolId) {
    const schools = await db
      .prepare(
        `SELECT id, slug, name, slogan, country, currency, city, region, default_language, public_description
         FROM schools WHERE id = ? AND is_active = 1`
      )
      .all(ctx.schoolId);
    res.json({ schools, total: schools.length });
    return;
  }
  const schools = await db
    .prepare(
      `SELECT id, slug, name, slogan, country, currency, city, region, default_language, public_description
       FROM schools WHERE is_active = 1 ORDER BY id ASC LIMIT 100`
    )
    .all();
  res.json({ schools, total: schools.length });
});

developerApiRouter.get('/v1/schools/:slug/structure', authenticateDeveloperApiKey('academics:read'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  const school = await db
    .prepare(`SELECT id, slug, name, country, currency, default_language FROM schools WHERE slug = ? AND is_active = 1`)
    .get<{ id: number; slug: string; name: string; country: string; currency: string; default_language: string }>(
      req.params.slug
    );

  if (!school) {
    res.status(404).json({ error: 'Active school not found.' });
    return;
  }
  if (ctx.schoolId && ctx.schoolId !== school.id) {
    res.status(403).json({ error: 'API key is restricted to a different school tenant.' });
    return;
  }

  const academicYears = await db
    .prepare(`SELECT id, name, start_date, end_date, is_current FROM academic_years WHERE school_id = ? ORDER BY id DESC`)
    .all(school.id);
  const systems = await db
    .prepare(`SELECT id, code, name_en, name_fr, is_active FROM education_systems WHERE school_id = ? AND is_active = 1`)
    .all(school.id);
  const pathways = await db
    .prepare(
      `SELECT id, system_code, pathway_type, code, name_en, name_fr
       FROM education_pathways WHERE school_id = ? AND is_active = 1`
    )
    .all(school.id);
  const classes = await db
    .prepare(
      `SELECT id, name, section, education_system, pathway_type, level_order
       FROM classes WHERE school_id = ? ORDER BY level_order ASC, id ASC`
    )
    .all(school.id);
  const trades = await db
    .prepare(
      `SELECT id, system_code, code, name_en, name_fr, exam_board
       FROM technical_trades WHERE school_id = ? AND is_active = 1`
    )
    .all(school.id);
  const streams = await db
    .prepare(
      `SELECT id, system_code, pathway_type, stream_category, code, name_en, name_fr
       FROM education_streams WHERE school_id = ? AND is_active = 1`
    )
    .all(school.id);
  const subjects = await db
    .prepare(
      `SELECT id, code, name, name_en, name_fr, coefficient, subject_type, department, default_has_practical
       FROM subjects WHERE school_id = ? AND is_active = 1`
    )
    .all(school.id);

  res.json({
    school,
    academicYears,
    systems,
    pathways,
    classes,
    trades,
    streams,
    subjects,
  });
});

developerApiRouter.get('/v1/schools/:slug/grading-scales', authenticateDeveloperApiKey('academics:read'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  const school = await db
    .prepare(`SELECT id, slug, name, default_language FROM schools WHERE slug = ? AND is_active = 1`)
    .get<{ id: number; slug: string; name: string; default_language: string }>(req.params.slug);

  if (!school) {
    res.status(404).json({ error: 'Active school not found.' });
    return;
  }
  if (ctx.schoolId && ctx.schoolId !== school.id) {
    res.status(403).json({ error: 'API key is restricted to a different school tenant.' });
    return;
  }

  const scales = (await db
    .prepare(
      `SELECT id, name_en, name_fr, education_system, pathway_type, max_score, passing_score, is_default, is_active
       FROM grading_scales WHERE school_id = ? AND is_active = 1 ORDER BY is_default DESC, id ASC`
    )
    .all(school.id)) as Array<Record<string, unknown>>;

  const bands = (await db
    .prepare(
      `SELECT id, scale_id, min_score, max_score, min_inclusive, max_inclusive, grade_letter,
              gpa_points, remark_en, remark_fr, description_en, description_fr, is_passing, color_hex, sort_order
       FROM grading_scale_bands WHERE school_id = ? ORDER BY sort_order ASC, min_score DESC`
    )
    .all(school.id)) as Array<Record<string, unknown>>;

  res.json({
    school,
    scales: scales.map((sc) => ({
      ...sc,
      name: String(sc.name_en || ''),
      bands: bands.filter((b) => Number(b.scale_id) === Number(sc.id)),
      is_default: Boolean(sc.is_default),
    })),
  });
});

developerApiRouter.get('/v1/schools/:slug/fee-schedule', authenticateDeveloperApiKey('fees:read'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  const school = await db
    .prepare(`SELECT id, slug, name, currency FROM schools WHERE slug = ? AND is_active = 1`)
    .get<{ id: number; slug: string; name: string; currency: string }>(req.params.slug);

  if (!school) {
    res.status(404).json({ error: 'Active school not found.' });
    return;
  }
  if (ctx.schoolId && ctx.schoolId !== school.id) {
    res.status(403).json({ error: 'API key is restricted to a different school tenant.' });
    return;
  }

  const publishedSchedule = await db
    .prepare(
      `SELECT sfs.id, sfs.title, sfs.version, sfs.snapshot_json, sfs.published_at, ay.name AS academic_year_name
       FROM school_fee_schedules sfs
       LEFT JOIN academic_years ay ON ay.id = sfs.academic_year_id
       WHERE sfs.school_id = ? AND sfs.status = 'PUBLISHED'
       ORDER BY sfs.version DESC LIMIT 1`
    )
    .get<Record<string, unknown>>(school.id);

  const paymentAccounts = await db
    .prepare(
      `SELECT method, account_holder_name, phone_number, instructions
       FROM school_payment_accounts WHERE school_id = ? AND is_active = 1`
    )
    .all(school.id);

  res.json({
    school,
    publishedSchedule: publishedSchedule
      ? {
          id: publishedSchedule.id,
          title: publishedSchedule.title,
          version: publishedSchedule.version,
          academicYearName: publishedSchedule.academic_year_name,
          publishedAt: publishedSchedule.published_at,
          entries: parseJsonSafe<unknown[]>(String(publishedSchedule.snapshot_json || '[]'), []),
        }
      : null,
    activeMobileMoneyAccounts: paymentAccounts,
  });
});

developerApiRouter.get('/v1/schools/:slug/announcements', authenticateDeveloperApiKey('schools:read'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  const slug = String(req.params.slug || '').trim();
  const school = await db
    .prepare(`SELECT id, slug, name FROM schools WHERE slug = ? AND is_active = 1`)
    .get<{ id: number; slug: string; name: string }>(slug);
  if (!school) {
    res.status(404).json({ error: 'School not found.' });
    return;
  }
  if (ctx.schoolId && ctx.schoolId !== school.id) {
    res.status(403).json({ error: 'API key is restricted to a different school tenant.' });
    return;
  }
  const announcements = await db
    .prepare(
      `SELECT id, title, body, created_at
       FROM announcements
       WHERE school_id = ? AND is_public = 1
       ORDER BY created_at DESC
       LIMIT 25`
    )
    .all(school.id);
  res.json({ school, announcements });
});

developerApiRouter.get('/v1/schools/:slug/past-questions', authenticateDeveloperApiKey('academics:read'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  const slug = String(req.params.slug || '').trim();
  const school = await db
    .prepare(`SELECT id, slug, name FROM schools WHERE slug = ? AND is_active = 1`)
    .get<{ id: number; slug: string; name: string }>(slug);
  if (!school) {
    res.status(404).json({ error: 'School not found.' });
    return;
  }
  if (ctx.schoolId && ctx.schoolId !== school.id) {
    res.status(403).json({ error: 'API key is restricted to a different school tenant.' });
    return;
  }
  const papers = await db
    .prepare(
      `SELECT pq.id, pq.title, pq.description, pq.exam_year, pq.exam_body, pq.paper_type,
              pq.education_level_code, pq.original_filename, pq.mime_type, pq.created_at,
              c.name AS class_name, sub.name AS subject_name, sub.code AS subject_code
       FROM past_exam_questions pq
       LEFT JOIN classes c ON c.id = pq.class_id
       LEFT JOIN subjects sub ON sub.id = pq.subject_id
       WHERE pq.school_id = ? AND pq.is_published = 1
       ORDER BY pq.exam_year DESC, pq.created_at DESC
       LIMIT 100`
    )
    .all(school.id);
  res.json({ school, pastQuestions: papers });
});

developerApiRouter.get('/v1/verify/receipt/:code', authenticateDeveloperApiKey('verify:read'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  const code = String(req.params.code || '').trim().toUpperCase();
  const row = await db
    .prepare(
      `SELECT r.school_id, r.receipt_number, r.verification_code, r.amount, r.currency, r.status, r.issued_at,
              sc.name AS school_name, sc.slug AS school_slug,
              st.full_name AS student_name, st.student_reg_no
       FROM official_receipts r
       JOIN schools sc ON sc.id = r.school_id
       JOIN students st ON st.id = r.student_id
       WHERE r.verification_code = ? OR r.receipt_number = ?
       LIMIT 1`
    )
    .get<Record<string, unknown>>(code, code);

  if (!row) {
    res.status(404).json({ verified: false, error: 'Official receipt verification code not found.' });
    return;
  }
  if (ctx.schoolId && ctx.schoolId !== Number(row.school_id)) {
    res.status(403).json({ verified: false, error: 'Receipt belongs to a different school tenant.' });
    return;
  }

  res.json({
    verified: row.status === 'ISSUED',
    receipt: {
      receipt_number: row.receipt_number,
      verification_code: row.verification_code,
      amount: row.amount,
      currency: row.currency,
      status: row.status,
      issued_at: row.issued_at,
      school_name: row.school_name,
      school_slug: row.school_slug,
      student_name: row.student_name,
      student_reg_no: row.student_reg_no,
    },
  });
});

developerApiRouter.get('/v1/verify/report-card/:code', authenticateDeveloperApiKey('verify:read'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  const code = String(req.params.code || '').trim().toUpperCase();
  const row = await db
    .prepare(
      `SELECT rcr.school_id, rcr.verification_code, rcr.term, rcr.weighted_average, rcr.total_coefficient,
              rcr.subject_count, rcr.snapshot_hash, rcr.status, rcr.revoked_reason, rcr.issued_at,
              sc.name AS school_name, sc.slug AS school_slug,
              st.full_name AS student_name, st.student_reg_no
       FROM report_card_records rcr
       JOIN schools sc ON sc.id = rcr.school_id
       JOIN students st ON st.id = rcr.student_id
       WHERE rcr.verification_code = ?
       LIMIT 1`
    )
    .get<Record<string, unknown>>(code);

  if (!row) {
    res.status(404).json({ verified: false, error: 'Report card verification code not found in official ledger.' });
    return;
  }
  if (ctx.schoolId && ctx.schoolId !== Number(row.school_id)) {
    res.status(403).json({ verified: false, error: 'Report card belongs to a different school tenant.' });
    return;
  }

  res.json({
    verified: row.status === 'VALID',
    reportCard: {
      verification_code: row.verification_code,
      term: row.term,
      weighted_average: row.weighted_average,
      total_coefficient: row.total_coefficient,
      subject_count: row.subject_count,
      snapshot_hash: row.snapshot_hash,
      status: row.status,
      revoked_reason: row.revoked_reason,
      issued_at: row.issued_at,
      school_name: row.school_name,
      school_slug: row.school_slug,
      student_name: row.student_name,
      student_reg_no: row.student_reg_no,
    },
  });
});

developerApiRouter.post('/v1/admissions', authenticateDeveloperApiKey('admissions:write'), async (req, res) => {
  const ctx = req.apiKeyCtx!;
  const {
    schoolSlug,
    studentFullName,
    dateOfBirth,
    gender,
    nationality,
    previousSchool,
    requestedClassId,
    parentFullName,
    parentEmail,
    parentPhone,
    parentPassword,
  } = req.body ?? {};

  if (!schoolSlug || !studentFullName || !parentFullName || !parentEmail || !parentPhone) {
    res.status(400).json({
      error: 'schoolSlug, studentFullName, parentFullName, parentEmail, and parentPhone are required.',
    });
    return;
  }

  const school = await db
    .prepare(`SELECT id, slug, name FROM schools WHERE slug = ? AND is_active = 1`)
    .get<{ id: number; slug: string; name: string }>(String(schoolSlug).trim());

  if (!school) {
    res.status(404).json({ error: 'Target active school not found.' });
    return;
  }
  if (ctx.schoolId && ctx.schoolId !== school.id) {
    res.status(403).json({ error: 'API key is restricted to a different school tenant.' });
    return;
  }

  const cleanParentEmail = String(parentEmail).trim().toLowerCase();
  const appNumber = `APP-${school.id}-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  let out: { admissionId: number; parentId: number };
  try {
    out = await db.transaction(async () => {
    const userRow = await db
      .prepare(`SELECT id, school_id, role FROM users WHERE email = ?`)
      .get<{ id: number; school_id: number | null; role: string }>(cleanParentEmail);

    if (userRow && (userRow.school_id !== school.id || userRow.role !== 'parent')) {
      throw new Error('CONFLICT_EMAIL');
    }

    let userId: number;
    if (!userRow) {
      const initialPass =
        parentPassword && String(parentPassword).length >= 8
          ? String(parentPassword)
          : crypto.randomBytes(12).toString('hex');
      const uRes = await db
        .prepare(
          `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language)
           VALUES (?, ?, ?, ?, ?, 'parent', 'en')`
        )
        .run(
          school.id,
          String(parentFullName).trim(),
          cleanParentEmail,
          String(parentPhone).trim(),
          hashPassword(initialPass)
        );
      userId = Number(uRes.lastInsertRowid);
    } else {
      userId = userRow.id;
    }

    let parentRow = await db
      .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ?`)
      .get<{ id: number }>(school.id, userId);
    if (!parentRow) {
      const pRes = await db
        .prepare(
          `INSERT INTO parents (school_id, user_id, full_name, email, phone)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(school.id, userId, String(parentFullName).trim(), cleanParentEmail, String(parentPhone).trim());
      parentRow = { id: Number(pRes.lastInsertRowid) };
    }

    let validClassId: number | null = null;
    if (requestedClassId) {
      const cls = await db
        .prepare(`SELECT id FROM classes WHERE id = ? AND school_id = ?`)
        .get<{ id: number }>(Number(requestedClassId), school.id);
      if (cls) validClassId = cls.id;
    }

    const admRes = await db
      .prepare(
        `INSERT INTO admissions (
          school_id, parent_id, application_number, status, student_full_name,
          date_of_birth, gender, nationality, previous_school, requested_class_id,
          parent_full_name, telephone, email, history_json
        ) VALUES (?, ?, ?, 'SUBMITTED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        school.id,
        parentRow.id,
        appNumber,
        String(studentFullName).trim(),
        String(dateOfBirth || '').trim(),
        String(gender || '').trim(),
        String(nationality || '').trim(),
        String(previousSchool || '').trim(),
        validClassId,
        String(parentFullName).trim(),
        String(parentPhone).trim(),
        cleanParentEmail,
        JSON.stringify([{ at: new Date().toISOString(), status: 'SUBMITTED', source: 'DEVELOPER_API', apiKeyId: ctx.keyId }])
      );

    return { admissionId: Number(admRes.lastInsertRowid), parentId: parentRow.id };
    });
    void dispatchWebhookEvent(ctx.developerId, 'admission.submitted', {
      admissionId: out.admissionId,
      applicationNumber: appNumber,
      schoolSlug: school.slug,
      studentFullName: String(studentFullName).trim(),
      status: 'SUBMITTED',
    });
    res.status(201).json({
      ok: true,
      admissionId: out.admissionId,
      applicationNumber: appNumber,
      schoolSlug: school.slug,
      status: 'SUBMITTED',
    });
  } catch (err) {
    if ((err as Error).message === 'CONFLICT_EMAIL') {
      res.status(409).json({ error: 'Parent email belongs to an incompatible account.' });
      return;
    }
    throw err;
  }
});
