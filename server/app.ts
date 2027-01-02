import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  db,
  getDatabaseDiagnosticsSummary,
  initializeDatabase,
  logSystemError,
  STORAGE_BASE_DIR,
  testDatabaseConnection,
} from './db.ts';
import { academicAndConfigRouter, getDefaultPublicPagesForSchool } from './routes/academicAndConfig.ts';
import { admissionsAndAcademicsRouter } from './routes/admissionsAndAcademics.ts';
import { authAndSchoolsRouter } from './routes/authAndSchools.ts';
import { currencyI18nAndReportCardConfigRouter } from './routes/currencyI18nAndReportCardConfig.ts';
import { curriculumAndTradesRouter } from './routes/curriculumAndTrades.ts';
import { departmentalOperationsRouter } from './routes/departmentalOperations.ts';
import { developerApiRouter } from './routes/developerApi.ts';
import { infrastructureAndFilesRouter } from './routes/infrastructureAndFiles.ts';
import { operationsAndPortalRouter } from './routes/operationsAndPortal.ts';
import { paymentsAndReceiptsRouter } from './routes/paymentsAndReceipts.ts';
import { rbacAndProvisioningRouter } from './routes/rbacAndProvisioning.ts';
import { reportCardScannerRouter } from './routes/reportCardScanner.ts';
import { saasControlRouter } from './routes/saasControl.ts';
import { teacherPortalRouter } from './routes/teacherPortal.ts';
import { whatsappRouter } from './routes/whatsapp.ts';
import { educationLevelsRouter } from './routes/educationLevels.ts';
import { virtualClassroomRouter } from './routes/virtualClassroom.ts';
import { aiAndPastQuestionsRouter } from './routes/aiAndPastQuestions.ts';
import { progressionAndHonourRollsRouter } from './routes/progressionAndHonourRolls.ts';
import { wordpressBridgeRouter } from './routes/wordpressBridge.ts';
import { extractSessionToken, hashToken, isAllowedSuperAdminEmailAsync } from './security.ts';
import {
  getPublicBaseUrl,
  isAllowedCorsOrigin,
  refreshDomainConfigCache,
} from './services/domainConfigService.ts';
import { resolveUserRbacContext } from './services/rbacService.ts';
import {
  getEditorialGuidesFromRow,
  getEffectiveSchoolSubscription,
  getPlatformSettings,
  getPwaSettingsFromRow,
} from './services/saasService.ts';
import {
  isCloudinaryConfigured,
  isStrictCloudStorageRequired,
  isSupabaseConfigured,
} from './services/storageService.ts';

dotenv.config();

let initPromise: Promise<void> | null = null;

export async function ensureAppInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await initializeDatabase();
      try {
        const { syncLiveKitEnvToDatabase } = await import('./services/virtualClassroomService.ts');
        await syncLiveKitEnvToDatabase(false);
      } catch {
        // Non-fatal: env sync also runs lazily when virtual classroom config is accessed
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

const MAINTENANCE_BYPASS_PREFIXES = [
  '/health',
  '/system/health',
  '/auth/login',
  '/auth/logout',
  '/auth/me',
  '/auth/bootstrap-status',
  '/auth/setup',
  '/infrastructure',
  '/webhooks',
];

const SUBSCRIPTION_BYPASS_PREFIXES = [
  '/health',
  '/system/health',
  '/auth',
  '/public',
  '/developer',
  '/v1',
  '/cron',
  '/infrastructure',
  '/saas',
  '/platform',
  '/deployment',
  '/school/subscription',
  '/schools/slug',
  '/verify',
  '/webhooks',
];

function isSubscriptionBypassPath(method: string, reqPath: string): boolean {
  const p = reqPath || '/';
  if (p === '/schools' && method.toUpperCase() === 'GET') return true;
  return SUBSCRIPTION_BYPASS_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));
}

async function isActiveSuperAdminBearer(req: express.Request): Promise<boolean> {
  const token = extractSessionToken(req);
  if (!token) return false;
  try {
    const row = (await db
      .prepare(
        `SELECT u.email, u.role, u.is_active, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(hashToken(token))) as
      | { email: string; role: string; is_active: number; expires_at: string }
      | undefined;

    if (!row || !row.is_active || row.role !== 'platform_super_admin') return false;
    if (new Date(row.expires_at).getTime() < Date.now()) return false;
    return await isAllowedSuperAdminEmailAsync(row.email);
  } catch {
    return false;
  }
}

export function createExpressApp(options?: { attachErrorHandlerImmediately?: boolean }): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        if ((req as express.Request).originalUrl?.startsWith('/api/webhooks/whatsapp')) {
          (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
        }
      },
    })
  );

  // Ensure DB & Drizzle baseline are initialized on API/SEO routes without blocking static assets
  app.use((req, _res, next) => {
    const p = req.path || '/';
    if (
      p === '/api' ||
      p.startsWith('/api/') ||
      p === '/sitemap.xml' ||
      p === '/robots.txt' ||
      p === '/ads.txt' ||
      p === '/manifest.webmanifest' ||
      p === '/site.webmanifest'
    ) {
      ensureAppInitialized().then(() => next()).catch(next);
      return;
    }
    next();
  });

  // Security headers (compatible with AI Studio iframe preview & Vercel custom domain)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self)');
    next();
  });

  // Dynamic DB-backed origin allowlist configurable by Super Admin in Infrastructure Control Centre
  app.use('/api', (req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const origin = req.headers.origin;
    const isAllowed = isAllowedCorsOrigin(origin);
    if (isAllowed && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-School-Id, X-API-Key, X-Requested-With, Accept');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'Content-Disposition, Content-Length, X-RateLimit-Limit, X-RateLimit-Remaining, X-Quota-Limit, X-Quota-Remaining, X-Subscription-Status'
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Platform Maintenance Mode gate controlled by Platform Super Admin in Infrastructure Control Centre
  app.use('/api', async (req, res, next) => {
    try {
      const p = req.path || '/';
      if (MAINTENANCE_BYPASS_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`))) {
        next();
        return;
      }
      const cfg = (await db
        .prepare(`SELECT maintenance_mode, maintenance_message FROM infrastructure_settings WHERE id = 1`)
        .get()) as { maintenance_mode?: number; maintenance_message?: string } | undefined;

      if (Number(cfg?.maintenance_mode ?? 0) === 1) {
        const isSuper = await isActiveSuperAdminBearer(req);
        if (!isSuper) {
          res.status(503).json({
            maintenanceMode: true,
            error:
              cfg?.maintenance_message?.trim() ||
              'KRR GLOBAL is temporarily undergoing scheduled maintenance. Please try again shortly.',
          });
          return;
        }
      }
      next();
    } catch {
      next();
    }
  });

  // Dynamic XML Sitemap (ONLY public SaaS pages, published school pages & active school profiles)
  app.get('/sitemap.xml', async (req, res, next) => {
    try {
      const saasCfg = await getPlatformSettings();
      if (!saasCfg.sitemap_enabled) {
        res.status(404).send('Sitemap disabled by platform administrator.');
        return;
      }

      const baseUrl = await getPublicBaseUrl(req, saasCfg.canonical_base_url);
      const schools = (await db
        .prepare(`SELECT * FROM schools WHERE is_active = 1`)
        .all()) as Array<Record<string, unknown> & { id: number; slug: string; created_at: string }>;

      const pageUrls: string[] = [];
      for (const s of schools) {
        pageUrls.push(
          `<url><loc>${baseUrl}/?school=${encodeURIComponent(s.slug)}</loc><lastmod>${String(s.created_at).slice(0, 10)}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`
        );
        const savedPages = (await db
          .prepare(`SELECT slug, status, updated_at FROM school_public_pages WHERE school_id = ?`)
          .all(s.id)) as Array<{ slug: string; status: string; updated_at: string }>;
        const bySlug = new Map(savedPages.map((p) => [p.slug, p]));
        const defaults = getDefaultPublicPagesForSchool(s);
        const seenSlugs = new Set<string>();

        for (const def of defaults) {
          const override = bySlug.get(def.slug);
          if (override && override.status !== 'PUBLISHED') continue;
          seenSlugs.add(def.slug);
          const lastMod = String(override?.updated_at || s.created_at).slice(0, 10);
          pageUrls.push(
            `<url><loc>${baseUrl}/?school=${encodeURIComponent(s.slug)}&amp;page=${encodeURIComponent(def.slug)}</loc><lastmod>${lastMod}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>`
          );
        }

        for (const p of savedPages) {
          if (p.status !== 'PUBLISHED' || seenSlugs.has(p.slug)) continue;
          pageUrls.push(
            `<url><loc>${baseUrl}/?school=${encodeURIComponent(s.slug)}&amp;page=${encodeURIComponent(p.slug)}</loc><lastmod>${String(p.updated_at || s.created_at).slice(0, 10)}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>`
          );
        }
      }

      const platformViews = ['about', 'features', 'academics', 'guides', 'schools', 'pricing', 'faq', 'contact', 'privacy', 'terms', 'payment-policy', 'verify', 'developers'];
      const guides = getEditorialGuidesFromRow(saasCfg, true);
      const guideUrls = guides.map(
        (g) =>
          `<url><loc>${baseUrl}/?view=guides&amp;guide=${encodeURIComponent(g.slug)}</loc><lastmod>${String(g.updated_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10)}</lastmod><changefreq>monthly</changefreq><priority>0.75</priority></url>`
      );
      const urls = [
        `<url><loc>${baseUrl}/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
        ...platformViews.map(
          (v) => `<url><loc>${baseUrl}/?view=${v}</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>`
        ),
        ...guideUrls,
        ...pageUrls,
      ];

      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60, must-revalidate');
      res.send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
      );
    } catch (err) {
      next(err);
    }
  });

  // Robots.txt
  app.get('/robots.txt', async (req, res, next) => {
    try {
      const saasCfg = await getPlatformSettings();
      const baseUrl = await getPublicBaseUrl(req, saasCfg.canonical_base_url);
      const noindex = String(saasCfg.robots_directive || '').toLowerCase().includes('noindex');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60, must-revalidate');
      res.send(
        noindex
          ? `User-agent: *\nDisallow: /\n`
          : `User-agent: Mediapartners-Google\nAllow: /\n\nUser-agent: Googlebot\nAllow: /\n\nUser-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /private_storage/\n${saasCfg.sitemap_enabled ? `Sitemap: ${baseUrl}/sitemap.xml\n` : ''}`
      );
    } catch (err) {
      next(err);
    }
  });

  // Dynamic Web App Manifest (configured by Super Admin in Admin Dashboard)
  const serveDynamicManifest = async (_req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
      const saasCfg = await getPlatformSettings();
      const pwa = getPwaSettingsFromRow(saasCfg);
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.json({
        id: '/',
        name: pwa.app_name,
        short_name: pwa.short_name,
        description: pwa.description,
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: pwa.theme_color,
        background_color: pwa.background_color,
        lang: 'en',
        categories: ['education', 'business', 'productivity'],
        icons: [
          { src: '/icon-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Admissions & Portal', short_name: 'Portal', url: '/?view=overview', icons: [{ src: '/icon-192x192.png', sizes: '192x192' }] },
          { name: 'Verify Receipt / Card', short_name: 'Verify', url: '/?view=verify', icons: [{ src: '/icon-192x192.png', sizes: '192x192' }] },
          { name: 'Education Guides', short_name: 'Guides', url: '/?view=guides', icons: [{ src: '/icon-192x192.png', sizes: '192x192' }] },
        ],
      });
    } catch (err) {
      next(err);
    }
  };
  app.get('/manifest.webmanifest', serveDynamicManifest);
  app.get('/site.webmanifest', serveDynamicManifest);
  app.get('/api/public/manifest.webmanifest', serveDynamicManifest);

  // Dynamic ads.txt
  app.get('/ads.txt', async (_req, res, next) => {
    try {
      const saasCfg = await getPlatformSettings();
      const rows = (await db
        .prepare(
          `SELECT DISTINCT adsense_publisher_id, ads_txt_content
           FROM website_advertising_settings
           WHERE ads_enabled = 1 AND adsense_publisher_id != ''`
        )
        .all()) as Array<{ adsense_publisher_id: string; ads_txt_content: string }>;

      const lines = new Set<string>();
      if (saasCfg.adsense_enabled && saasCfg.adsense_publisher_id) {
        const pubId = saasCfg.adsense_publisher_id.replace(/^ca-/, '');
        lines.add(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0`);
      }
      for (const r of rows) {
        if (r.ads_txt_content?.trim()) {
          for (const l of r.ads_txt_content.split('\n')) {
            const t = l.trim();
            if (t) lines.add(t);
          }
        } else if (r.adsense_publisher_id) {
          const pubId = r.adsense_publisher_id.replace(/^ca-/, '');
          lines.add(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0`);
        }
      }
      if (lines.size === 0) {
        lines.add('google.com, pub-7227721489757915, DIRECT, f08c47fec0942fa0');
      }

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60, must-revalidate');
      res.send(Array.from(lines).join('\n') + '\n');
    } catch (err) {
      next(err);
    }
  });

  // Lightweight readiness & DB connectivity probe
  app.get('/api/health', async (_req, res) => {
    try {
      const summary = getDatabaseDiagnosticsSummary();
      const conn = await testDatabaseConnection();
      if (!conn.ok) {
        res.status(503).json({
          ok: false,
          database: 'CONNECTION_FAILED',
          driver: summary.driver,
          error: conn.error || summary.error || 'Database probe failed.',
        });
        return;
      }

      const migRow = (await db
        .prepare('SELECT COUNT(*) AS cnt FROM schema_migrations')
        .get()) as { cnt: number };

      let storageWritable = false;
      try {
        fs.accessSync(STORAGE_BASE_DIR, fs.constants.W_OK);
        storageWritable = true;
      } catch {
        storageWritable = false;
      }

      res.json({
        ok: true,
        database: 'OPERATIONAL',
        driver: summary.driver,
        isPostgres: summary.isPostgres,
        isNeon: summary.isNeon,
        latencyMs: conn.latencyMs,
        appliedMigrations: Number(migRow?.cnt ?? 0),
        privateStorage: storageWritable ? 'OPERATIONAL' : 'NOT_WRITABLE',
        buildId:
          process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ||
          process.env.COMMIT_REF?.slice(0, 12) ||
          process.env.GITHUB_SHA?.slice(0, 12) ||
          process.env.KRR_SERVER_BUILD_ID ||
          'dev',
        builtAt: process.env.KRR_SERVER_BUILT_AT || null,
        cloudStorage: {
          strictCloudEnforced: isStrictCloudStorageRequired(),
          supabaseConfigured: isSupabaseConfigured(),
          cloudinaryConfigured: isCloudinaryConfigured(),
        },
      });
    } catch (err) {
      res.status(503).json({ ok: false, database: 'CONNECTION_FAILED', error: (err as Error).message });
    }
  });

  // Public runtime API domain config (no secrets) so frontends adopt Super Admin configured live domains dynamically
  app.get('/api/public/domain-config', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    try {
      const cfg = await refreshDomainConfigCache();
      res.json({
        primaryDomainUrl: cfg.primaryDomainUrl,
        apiBaseUrl: cfg.apiBaseUrl,
        hasExplicitPrimaryDomain: cfg.hasExplicitPrimaryDomain,
        hasExplicitApiBaseUrl: cfg.hasExplicitApiBaseUrl,
      });
    } catch {
      res.json({
        primaryDomainUrl: '',
        apiBaseUrl: '',
        hasExplicitPrimaryDomain: false,
        hasExplicitApiBaseUrl: false,
      });
    }
  });

  // Centralized Multi-Portal Security Gate: first-login password change, platform/institution initialization, and portal active status
  const PORTAL_GATE_BYPASS_PREFIXES = [
    '/health',
    '/system/health',
    '/public',
    '/verify',
    '/developer',
    '/v1',
    '/cron',
    '/schools/slug',
    '/saas/verify-super-admin-email',
    '/auth/login',
    '/auth/logout',
    '/auth/me',
    '/auth/bootstrap-status',
    '/auth/setup',
    '/auth/register-parent',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/auth/activate-account',
    '/auth/verify-account',
    '/auth/resend-verification',
    '/auth/change-password',
  ];

  app.use('/api', async (req, res, next) => {
    try {
      if (req.method === 'OPTIONS') {
        next();
        return;
      }
      const p = req.path || '/';
      if (PORTAL_GATE_BYPASS_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`))) {
        next();
        return;
      }
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        next();
        return;
      }
      const token = authHeader.slice(7).trim();
      if (!token || token.startsWith('krr_live_') || token.startsWith('krr_test_')) {
        next();
        return;
      }

      const sessionUser = (await db
        .prepare(
          `SELECT u.id, u.school_id, u.email, u.role, u.is_active, u.must_change_password,
                  u.duty_post_id, u.portal_key, s.expires_at
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ?`
        )
        .get(hashToken(token))) as
        | {
            id: number;
            school_id: number | null;
            email: string;
            role: string;
            is_active: number;
            must_change_password: number;
            duty_post_id: number | null;
            portal_key: string | null;
            expires_at: string;
          }
        | undefined;

      if (!sessionUser || !sessionUser.is_active || new Date(sessionUser.expires_at).getTime() < Date.now()) {
        next();
        return;
      }

      if (Number(sessionUser.must_change_password ?? 0) === 1) {
        res.status(403).json({
          code: 'PASSWORD_CHANGE_REQUIRED',
          error: 'You must change your temporary password before accessing any protected portal resource.',
        });
        return;
      }

      const isSuperAdmin =
        sessionUser.role === 'platform_super_admin' && (await isAllowedSuperAdminEmailAsync(sessionUser.email));
      if (isSuperAdmin) {
        next();
        return;
      }

      const platformCfg = (await db
        .prepare(`SELECT platform_initialized FROM saas_platform_settings WHERE id = 1`)
        .get()) as { platform_initialized?: number } | undefined;
      if (Number(platformCfg?.platform_initialized ?? 0) !== 1) {
        res.status(403).json({
          code: 'PORTAL_NOT_INITIALIZED',
          error:
            'The institutional portal has not yet been initialized by the Platform Super Administrator. Please ask an authorized Super Admin to sign in and click "Initialize Platform" in Super Admin → Platform, MoMo & Rules.',
        });
        return;
      }

      if (sessionUser.school_id) {
        const sch = (await db
          .prepare(`SELECT institution_initialized FROM schools WHERE id = ?`)
          .get(sessionUser.school_id)) as { institution_initialized?: number } | undefined;
        if (sch && Number(sch.institution_initialized ?? 1) !== 1) {
          res.status(403).json({
            code: 'PORTAL_NOT_INITIALIZED',
            error: 'Your institution portal is pending initialization by the Platform Super Administrator.',
          });
          return;
        }
      }

      const rbac = await resolveUserRbacContext({
        id: sessionUser.id,
        school_id: sessionUser.school_id,
        role: sessionUser.role,
        duty_post_id: sessionUser.duty_post_id,
        portal_key: sessionUser.portal_key ?? '',
      });
      if (rbac.portalIsActive === false) {
        res.status(403).json({
          code: 'PORTAL_DISABLED',
          error: 'Your assigned institutional portal has been temporarily disabled by administration.',
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  });

  // Centralized Tenant Subscription Expiration Enforcement Middleware
  app.use('/api', async (req, res, next) => {
    try {
      if (req.method === 'OPTIONS' || isSubscriptionBypassPath(req.method, req.path)) {
        next();
        return;
      }

      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        next();
        return;
      }
      const token = authHeader.slice(7).trim();
      if (!token || token.startsWith('krr_live_') || token.startsWith('krr_test_')) {
        next();
        return;
      }

      const sessionUser = (await db
        .prepare(
          `SELECT u.id, u.role, u.school_id, u.email, u.is_active, s.expires_at
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ?`
        )
        .get(hashToken(token))) as
        | {
            id: number;
            role: string;
            school_id: number | null;
            email: string;
            is_active: number;
            expires_at: string;
          }
        | undefined;

      if (!sessionUser || !sessionUser.is_active) {
        next();
        return;
      }
      if (new Date(sessionUser.expires_at).getTime() < Date.now()) {
        next();
        return;
      }

      if (sessionUser.role === 'platform_super_admin' && (await isAllowedSuperAdminEmailAsync(sessionUser.email))) {
        res.setHeader('X-Subscription-Status', 'SUPER_ADMIN_BYPASS');
        next();
        return;
      }

      const headerSchoolId =
        typeof req.headers['x-school-id'] === 'string' && req.headers['x-school-id'].trim()
          ? Number(req.headers['x-school-id'])
          : null;
      const effectiveSchoolId = sessionUser.school_id ?? (headerSchoolId && Number.isFinite(headerSchoolId) ? headerSchoolId : null);

      if (!effectiveSchoolId) {
        next();
        return;
      }

      const subStatus = await getEffectiveSchoolSubscription(effectiveSchoolId);
      res.setHeader('X-Subscription-Status', subStatus.effectiveStatus);

      if (subStatus.isSuspendedBlocked || subStatus.isExpiredBlocked) {
        res.status(402).json({
          error: subStatus.isSuspendedBlocked
            ? 'This school subscription is suspended. Tenant data remains intact; contact KRR GLOBAL billing or submit renewal payment proof.'
            : 'Your school subscription and grace period have expired. Tenant data remains preserved. Submit verified Mobile Money renewal proof under School Subscription to restore full access.',
          code: subStatus.isSuspendedBlocked ? 'SUBSCRIPTION_SUSPENDED' : 'SUBSCRIPTION_EXPIRED',
          subscriptionStatus: subStatus.effectiveStatus,
          renewalRequired: true,
          schoolId: effectiveSchoolId,
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  });

  // API routes (All 14 routers)
  app.use('/api', authAndSchoolsRouter);
  app.use('/api', rbacAndProvisioningRouter);
  app.use('/api', departmentalOperationsRouter);
  app.use('/api', saasControlRouter);
  app.use('/api', admissionsAndAcademicsRouter);
  app.use('/api', paymentsAndReceiptsRouter);
  app.use('/api', academicAndConfigRouter);
  app.use('/api', curriculumAndTradesRouter);
  app.use('/api', currencyI18nAndReportCardConfigRouter);
  app.use('/api', reportCardScannerRouter);
  app.use('/api', operationsAndPortalRouter);
  app.use('/api', teacherPortalRouter);
  app.use('/api', developerApiRouter);
  app.use('/api', wordpressBridgeRouter);
  app.use('/api', infrastructureAndFilesRouter);
  app.use('/api', whatsappRouter);
  app.use('/api', educationLevelsRouter);
  app.use('/api', virtualClassroomRouter);
  app.use('/api', aiAndPastQuestionsRouter);
  app.use('/api', progressionAndHonourRollsRouter);

  // Deployment deliverables inventory endpoint
  app.get('/api/deployment/deliverables', (_req, res) => {
    const targets = [
      {
        id: 'vercel-neon-supabase',
        name: 'Vercel Full-Stack Serverless + Neon PostgreSQL + Supabase Storage',
        path: 'api/index.mjs · vercel.json',
        notes: 'Official krrglobal.online production topology: Vercel Vite SPA + pre-bundled Serverless Node Express API (api/index.mjs + api/cron/reminders.mjs), Neon PostgreSQL via Drizzle ORM, Supabase Storage (13 private/public buckets), and Cloudinary media optimization.',
      },
      {
        id: 'drizzle-migrations',
        name: 'Drizzle ORM PostgreSQL Schema & SQLite-to-Neon Migrator',
        path: 'server/db/schema.ts · scripts/migrate_sqlite_to_neon.ts',
        notes: 'Versioned PostgreSQL baseline DDL, sequence synchronization, and transactional SQLite-to-Neon migration with verified pre-upgrade backups.',
      },
      {
        id: 'php-core',
        name: 'Core PHP 8.2+ Modular Backend & ApiRouter (Migrations 001–007)',
        path: 'php-core/',
        notes: 'PDO MySQL/PostgreSQL (Migrations 001–007), portable ApiRouter for auth/onboarding/contact/admissions/Mobile Money, Authorization Bearer passthrough, Tenant Isolation, and Cron Scheduler.',
      },
      {
        id: 'install-wizard',
        name: 'PHP Installation & Compatibility Wizard',
        path: 'php-core/public/install.php',
        notes: 'Verifies live PHP 8.2+, PDO extensions, DB tables (001–007), private_storage permissions, SSL, CSRF-protected DB probe, and one-click installer lock.',
      },
      {
        id: 'wordpress',
        name: 'KRR GLOBAL WordPress Theme, Core Plugin & Virtual Builder Suite (v2.0.1)',
        path: 'KRR-GLOBAL-WORDPRESS/',
        notes: 'Installable ZIPs: krr-global-theme.zip, krr-global-school-management.zip (Migrations 001–008), krr-global-virtual-builder.zip, krr-global-virtual-campus-suite.zip, krr-global-report-card-scanner.zip, and krr-global-bridge.zip.',
      },
      {
        id: 'cpanel',
        name: 'All Registrars cPanel Hosting Package (PHP & Node.js)',
        path: 'deploy/cpanel/',
        notes: 'GoDaddy, Namecheap, Bluehost, Hostinger, SiteGround, DirectAdmin, Plesk: FastCGI Authorization passthrough, proxy-safe SSL, private storage deny rules, and cron.',
      },
      {
        id: 'infinityfree',
        name: 'InfinityFree Self-Contained htdocs Package',
        path: 'deploy/infinityfree/',
        notes: 'open_basedir-safe htdocs/krr_core layout, MySQL 001–007 import guide, and Bearer-secured HTTP external cron endpoint (/api/cron/reminders).',
      },
      {
        id: 'netlify',
        name: 'Netlify Static Frontend + External API',
        path: 'netlify.toml',
        notes: 'Root netlify.toml + deploy/netlify/netlify.toml with Node 22 build, immutable asset caching, security headers, and clean SPA routing.',
      },
      {
        id: 'vps',
        name: 'Linux VPS (Nginx + PHP-FPM / Node.js)',
        path: 'deploy/vps/',
        notes: 'Nginx server block blocking /private_storage, PHP-FPM pool config, graceful DB shutdown, and cron reminders.',
      },
      {
        id: 'github-ci',
        name: 'GitHub CI/CD & Multi-Host Packager',
        path: '.github/workflows/ci.yml',
        notes: 'Automated TypeScript lint, Vite build, PostgreSQL & SQLite acceptance tests, PHP 8.2 syntax lint, and npm run package:deployments bundler.',
      },
    ];
    res.json({ targets, packagerCommand: 'npm run package:deployments' });
  });

  // Never allow unmatched /api/* routes to fall through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (options?.attachErrorHandlerImmediately !== false) {
    attachErrorHandler(app);
  }

  return app;
}

export function attachErrorHandler(app: express.Express): void {
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const e = err as { name?: string; code?: string; status?: number; message?: string };
    if (e?.name === 'MulterError') {
      const msg =
        e.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the maximum allowed size.'
          : e.message || 'Invalid file upload request.';
      res.status(400).json({ error: msg });
      return;
    }
    const pgCode = String(e?.code || '');
    let status = typeof e?.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
    let clientMessage =
      status >= 500 ? 'An unexpected server error occurred. Please try again.' : e?.message || 'Request failed.';

    if (status === 500 && pgCode === '23505') {
      status = 409;
      clientMessage = 'A record with the same unique value already exists.';
    } else if (status === 500 && pgCode === '22P02') {
      status = 400;
      clientMessage = 'One or more submitted fields have an invalid format or number. Please check your inputs and try again.';
    } else if (status === 500 && pgCode === '22003') {
      status = 400;
      clientMessage = 'A submitted numeric value is out of the supported range.';
    } else if (status === 500 && pgCode === '23502') {
      status = 400;
      clientMessage = 'A required field is missing. Please fill out all required fields and try again.';
    } else if (status === 500 && pgCode === '23503') {
      status = 400;
      clientMessage = 'The selected related record does not exist. Please refresh and try again.';
    } else if (status === 500 && (pgCode === '42703' || pgCode === '42P01')) {
      clientMessage = `Database schema update required (${pgCode}). Redeploy or run database bootstrap and retry.`;
    } else if (status === 500 && (pgCode === '42P18' || pgCode === '42804' || pgCode === '22007')) {
      const colHintMatch = String(e?.message || '').match(/column "([a-zA-Z0-9_]+)"/i);
      const colHint = colHintMatch ? ` on "${colHintMatch[1]}"` : '';
      clientMessage = `Database parameter/type mismatch (${pgCode}${colHint}). Please refresh and retry.`;
    }

    console.error(`[API Error] ${req.method} ${req.path}:`, err);

    if (status >= 500) {
      void logSystemError({
        severity: 'CRITICAL',
        source: 'EXPRESS_API',
        method: req.method,
        path: req.path,
        statusCode: status,
        message: e?.message || 'Unexpected server error',
        schoolId: req.effectiveSchoolId ?? null,
        userId: req.user?.id ?? null,
      });
    }

    const errCode = status < 500 && typeof e?.code === 'string' && /^[A-Z][A-Z0-9_]+$/.test(e.code) ? e.code : undefined;
    res.status(status).json(errCode ? { code: errCode, error: clientMessage } : { error: clientMessage });
  });
}
