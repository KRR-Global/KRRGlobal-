import crypto from 'crypto';
import { Router } from 'express';
import { db, logAudit } from '../db.ts';
import {
  authenticate,
  clearSessionCookie,
  createSession,
  deleteSessionByToken,
  escapeHtml,
  extractSessionToken,
  getAllowedSuperAdminEmails,
  getAuthPolicySettings,
  hashPassword,
  hashToken,
  isAllowedSuperAdminEmailAsync,
  rateLimit,
  requireAnyPermission,
  requirePermission,
  requireRoles,
  requireSchoolContext,
  setSessionCookie,
  verifyPassword,
  wrapRouterAsync,
} from '../security.ts';
import { getResolvedDomainConfig } from '../services/domainConfigService.ts';
import { FEE_CATEGORIES } from '../services/feeSnapshotService.ts';
import { getCurrencyCatalogEntry } from '../services/currencyAndI18nService.ts';
import { sendEmailNotification } from '../services/notificationService.ts';
import { DEFAULT_PORTAL_ROUTE_SLUGS, resolveUserRbacContext, writeEnterpriseAuditLog } from '../services/rbacService.ts';
import {
  assertTenantQuota,
  getAuthPortalSettingsFromRow,
  getEffectiveSchoolSubscription,
  getPlatformSettings,
  getRegistrationPolicyFromRow,
  SaasLimitError,
  seedStandardSchoolStructure,
  slugify,
} from '../services/saasService.ts';
import { getDefaultPublicPagesForSchool } from './academicAndConfig.ts';

export const authAndSchoolsRouter = wrapRouterAsync(Router());

async function buildAuthUserResponse(userRow: {
  id: number;
  school_id: number | null;
  full_name: string;
  email: string;
  username?: string | null;
  phone: string;
  role: string;
  language: 'en' | 'fr';
  mfa_enabled?: number;
  email_verified?: number;
  duty_post_id?: number | null;
  department_id?: number | null;
  portal_key?: string | null;
  must_change_password?: number;
  last_login_at?: string | null;
}) {
  const rbac = await resolveUserRbacContext({
    id: userRow.id,
    school_id: userRow.school_id,
    role: userRow.role,
    duty_post_id: userRow.duty_post_id ?? null,
    portal_key: userRow.portal_key ?? '',
  });
  return {
    id: userRow.id,
    school_id: userRow.school_id,
    full_name: userRow.full_name,
    email: userRow.email,
    username: userRow.username ?? '',
    phone: userRow.phone,
    role: userRow.role,
    language: userRow.language,
    mfa_enabled: Number(userRow.mfa_enabled ?? 0),
    email_verified: Number(userRow.email_verified ?? 0),
    duty_post_id: userRow.duty_post_id ?? null,
    department_id: userRow.department_id ?? null,
    portal_key: userRow.portal_key ?? '',
    must_change_password: Number(userRow.must_change_password ?? 0),
    last_login_at: userRow.last_login_at ?? null,
    permissions: rbac.permissions,
    assignedRoles: rbac.assignedRoles,
    dutyPost: rbac.dutyPost,
    assignedPortal: rbac.assignedPortal,
    portalRouteSlug: rbac.portalRouteSlug,
    portalIsActive: rbac.portalIsActive,
    authorizedPortals: rbac.authorizedPortals,
    portalNeedsConfig: rbac.portalNeedsConfig,
  };
}

async function getSafePortalDirectory() {
  const rows = (await db
    .prepare(
      `SELECT portal_key, title_en, title_fr, description, route_slug, is_active
       FROM portal_configurations
       WHERE school_id IS NULL
       ORDER BY id ASC`
    )
    .all()) as Array<{
    portal_key: string;
    title_en: string;
    title_fr: string;
    description: string;
    route_slug: string;
    is_active: number;
  }>;
  return rows.map((p) => ({
    portal_key: p.portal_key,
    title_en: p.title_en,
    title_fr: p.title_fr || p.title_en,
    description: p.description || '',
    route_slug: p.route_slug?.trim() || DEFAULT_PORTAL_ROUTE_SLUGS[p.portal_key] || `/${p.portal_key.replace(/_/g, '-')}`,
    is_active: Number(p.is_active) === 1,
  }));
}

async function countClaimedAllowedSuperAdmins(): Promise<number> {
  const allowlistCount = (await db
    .prepare(`SELECT COUNT(*) AS cnt FROM super_admin_allowlist`)
    .get()) as { cnt: number } | undefined;
  if (Number(allowlistCount?.cnt ?? 0) > 0) {
    const row = (await db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM users u
         INNER JOIN super_admin_allowlist a
           ON LOWER(a.email) = LOWER(u.email)
         WHERE u.role = 'platform_super_admin'
           AND u.is_active = 1
           AND a.is_active = 1
           AND a.email_verified = 1`
      )
      .get()) as { cnt: number } | undefined;
    return Number(row?.cnt || 0);
  }
  const allowed = getAllowedSuperAdminEmails();
  if (allowed.length === 0) return 0;
  const placeholders = allowed.map(() => '?').join(', ');
  const row = (await db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM users
       WHERE role = 'platform_super_admin' AND is_active = 1 AND LOWER(email) IN (${placeholders})`
    )
    .get(...allowed)) as { cnt: number };
  return Number(row?.cnt || 0);
}

async function recordLoginHistory(params: {
  userId?: number | null;
  schoolId?: number | null;
  email: string;
  status: 'SUCCESS' | 'FAILED' | 'LOCKED' | 'BLOCKED';
  failureReason?: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO user_login_history (user_id, school_id, email, outcome, reason, ip_address, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.userId ?? null,
        params.schoolId ?? null,
        params.email.slice(0, 180),
        params.status,
        String(params.failureReason || '').slice(0, 200),
        String(params.ipAddress || '').slice(0, 64),
        String(params.userAgent || '').slice(0, 250)
      );
  } catch {
    // non-fatal login telemetry
  }
}

authAndSchoolsRouter.get('/auth/bootstrap-status', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const allowedClaimedCount = await countClaimedAllowedSuperAdmins();
  const schoolCount = Number(
    ((await db.prepare(`SELECT COUNT(*) AS cnt FROM schools WHERE is_active = 1`).get()) as { cnt: number })?.cnt || 0
  );
  const platformCfg = await getPlatformSettings();
  const portalDirectory = await getSafePortalDirectory();
  const domainCfg = await getResolvedDomainConfig();
  res.json({
    needsSetup: allowedClaimedCount === 0,
    hasBootstrapPasscodeEnv: Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim()),
    publicSchoolCount: schoolCount,
    platformInitialized: Number(platformCfg.platform_initialized ?? 0) === 1,
    authPortalSettings: getAuthPortalSettingsFromRow(platformCfg),
    registrationPolicy: getRegistrationPolicyFromRow(platformCfg),
    portalDirectory: portalDirectory.filter((p) => p.is_active),
    domainConfig: {
      primaryDomainUrl: domainCfg.primaryDomainUrl,
      apiBaseUrl: domainCfg.apiBaseUrl,
      hasExplicitPrimaryDomain: domainCfg.hasExplicitPrimaryDomain,
      hasExplicitApiBaseUrl: domainCfg.hasExplicitApiBaseUrl,
    },
  });
});

authAndSchoolsRouter.get('/public/portal-entry', async (_req, res) => {
  const platformCfg = await getPlatformSettings();
  const portals = await getSafePortalDirectory();
  res.json({
    platformName: platformCfg.platform_name || 'KRR GLOBAL',
    supportEmail: platformCfg.support_email || '',
    supportPhone: platformCfg.support_phone || '',
    platformInitialized: Number(platformCfg.platform_initialized ?? 0) === 1,
    authPortalSettings: getAuthPortalSettingsFromRow(platformCfg),
    registrationPolicy: getRegistrationPolicyFromRow(platformCfg),
    portals,
  });
});

authAndSchoolsRouter.post('/auth/setup', rateLimit(10, 60_000), async (req, res) => {
  const { fullName, email, phone, password, bootstrapPasscode, language } = req.body ?? {};
  const policy = await getAuthPolicySettings();

  if (!fullName || !email || !password || String(password).length < policy.auth_min_password_length) {
    res.status(400).json({
      error: `Full name, valid email, and password (min ${policy.auth_min_password_length} chars) are required.`,
    });
    return;
  }

  const cleanEmail = String(email).trim().toLowerCase();
  if (!(await isAllowedSuperAdminEmailAsync(cleanEmail))) {
    await logAudit({
      schoolId: null,
      actorUserId: null,
      entityType: 'user',
      entityId: cleanEmail,
      action: 'UNAUTHORIZED_SUPER_ADMIN_CLAIM_ATTEMPT',
      details: { email: cleanEmail },
      ipAddress: req.ip,
    });
    res.status(403).json({
      error: 'This email address is not authorized to claim Platform Super Admin access.',
    });
    return;
  }

  const configuredPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
  if (configuredPasscode && bootstrapPasscode !== configuredPasscode) {
    res.status(403).json({ error: 'Invalid bootstrap passcode.' });
    return;
  }

  const existingEmail = await db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(cleanEmail);
  if (existingEmail) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    return;
  }

  const alreadyClaimed = (await countClaimedAllowedSuperAdmins()) > 0;
  const passcodeVerified = Boolean(configuredPasscode && bootstrapPasscode === configuredPasscode);
  if (alreadyClaimed && !passcodeVerified) {
    res.status(403).json({ error: 'Platform administrator is already configured. Please sign in.' });
    return;
  }

  const lang = language === 'fr' ? 'fr' : 'en';

  const result = await db.transaction(async () => {
    const again = await countClaimedAllowedSuperAdmins();
    if (again > 0 && !passcodeVerified) {
      throw new Error('ALREADY_CLAIMED');
    }

    const userRes = await db
      .prepare(
        `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, email_verified, last_login_at)
         VALUES (NULL, ?, ?, ?, ?, 'platform_super_admin', ?, 1, datetime('now'))`
      )
      .run(String(fullName).trim(), cleanEmail, String(phone ?? '').trim(), hashPassword(String(password)), lang);

    const userId = Number(userRes.lastInsertRowid);
    await db
      .prepare(`UPDATE super_admin_allowlist SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE LOWER(email) = ?`)
      .run(cleanEmail);
    await logAudit({
      schoolId: null,
      actorUserId: userId,
      entityType: 'user',
      entityId: userId,
      action: 'PLATFORM_SUPER_ADMIN_CLAIMED',
      details: { email: cleanEmail },
      ipAddress: req.ip,
    });
    return userId;
  });

  const { token, expiresAt } = await createSession(result, req.ip || '', req.get('user-agent') || '');
  const rawUser = (await db
    .prepare(
      `SELECT id, school_id, full_name, email, username, phone, role, language, mfa_enabled, email_verified,
              duty_post_id, department_id, portal_key, must_change_password, last_login_at
       FROM users WHERE id = ?`
    )
    .get(result)) as Parameters<typeof buildAuthUserResponse>[0];
  const user = await buildAuthUserResponse(rawUser);
  setSessionCookie(req, res, token, expiresAt);
  res.status(201).json({ token, expiresAt, user });
});

authAndSchoolsRouter.post(
  '/auth/register-school',
  rateLimit(10, 60_000),
  (req, res, next) => {
    if (!req.headers.authorization) {
      res.status(403).json({
        error:
          'Direct public school registration is disabled. Please choose a subscription plan and submit a school onboarding application with Mobile Money payment verification.',
      });
      return;
    }
    void authenticate(req, res, () => {
      if (req.user?.role !== 'platform_super_admin') {
        res.status(403).json({
          error:
            'Only a Platform Super Administrator can provision a school directly. Public schools must complete subscription onboarding and payment verification.',
        });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    const {
      schoolName,
      country,
      currency,
      city,
      schoolPhone,
      schoolEmail,
      ownerName,
      ownerEmail,
      ownerPhone,
      password,
      language,
      initializeStructure,
    } = req.body ?? {};

    const policy = await getAuthPolicySettings();
    if (!schoolName || !ownerName || !ownerEmail || !password || String(password).length < policy.auth_min_password_length) {
      res.status(400).json({
        error: `School name, administrator name, email, and password (min ${policy.auth_min_password_length} chars) are required.`,
      });
      return;
    }

    const cleanEmail = String(ownerEmail).trim().toLowerCase();
    const existingEmail = await db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(cleanEmail);
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const baseSlug = slugify(String(schoolName)) || 'school';
    let slug = baseSlug;
    let counter = 1;
    while (await db.prepare(`SELECT id FROM schools WHERE slug = ?`).get(slug)) {
      counter += 1;
      slug = `${baseSlug}-${counter}`;
    }

    const countryCode = String(country || 'CM').trim().toUpperCase();
    const rawCurrency = String(currency || '').trim().toUpperCase();
    const cleanCurrency = (rawCurrency || (countryCode === 'CM' ? 'XAF' : 'XAF')).slice(0, 6);
    const currencyMeta = await getCurrencyCatalogEntry(cleanCurrency);
    const lang = language === 'fr' ? 'fr' : 'en';

    const { userId, schoolId } = await db.transaction(async () => {
      const sRes = await db
        .prepare(
          `INSERT INTO schools (
            slug, name, country, currency, currency_symbol, currency_precision, currency_locale,
            allowed_currencies_json, default_language, allowed_languages_json, available_languages_json, bilingual_enabled,
            city, phone, email, seo_title, seo_description, public_description
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '["en","fr"]', '["en","fr"]', 1, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          slug,
          String(schoolName).trim(),
          countryCode,
          currencyMeta.code,
          currencyMeta.symbol,
          currencyMeta.decimal_precision,
          currencyMeta.locale,
          JSON.stringify([currencyMeta.code]),
          lang,
          String(city || '').trim(),
          String(schoolPhone || ownerPhone || '').trim(),
          String(schoolEmail || cleanEmail).trim(),
          `${String(schoolName).trim()} – Admissions & Fees | KRR GLOBAL`,
          `Official online admissions, academic verification, and school fee payment portal for ${String(schoolName).trim()}.`,
          `${String(schoolName).trim()} manages online student registration, academic results, installment plans, and verified MTN MoMo / Orange Money fee payments via KRR GLOBAL.`
        );
      const createdSchoolId = Number(sRes.lastInsertRowid);

      await db
        .prepare(
          `INSERT INTO school_subscriptions (school_id, plan_name, billing_cycle, status, max_students, white_label_enabled)
           VALUES (?, 'PRO_MULTI_MOMO', 'ANNUAL', 'ACTIVE', 2000, 1)`
        )
        .run(createdSchoolId);

      const uRes = await db
        .prepare(
          `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language)
           VALUES (?, ?, ?, ?, ?, 'school_owner', ?)`
        )
        .run(
          createdSchoolId,
          String(ownerName).trim(),
          cleanEmail,
          String(ownerPhone || '').trim(),
          hashPassword(String(password)),
          lang
        );
      const createdUserId = Number(uRes.lastInsertRowid);

      if (initializeStructure !== false) {
        await seedStandardSchoolStructure(createdSchoolId, cleanCurrency);
      }

      await logAudit({
        schoolId: createdSchoolId,
        actorUserId: createdUserId,
        entityType: 'school',
        entityId: createdSchoolId,
        action: 'SCHOOL_REGISTERED',
        details: { slug, currency: cleanCurrency },
        ipAddress: req.ip,
      });

      return { userId: createdUserId, schoolId: createdSchoolId };
    });

    const { token, expiresAt } = await createSession(userId, req.ip || '', req.get('user-agent') || '');
    const rawUser = (await db
      .prepare(
        `SELECT id, school_id, full_name, email, phone, role, language, mfa_enabled, duty_post_id, department_id, portal_key, must_change_password
         FROM users WHERE id = ?`
      )
      .get(userId)) as Parameters<typeof buildAuthUserResponse>[0];
    const user = await buildAuthUserResponse(rawUser);
    const school = await db.prepare(`SELECT * FROM schools WHERE id = ?`).get(schoolId);
    setSessionCookie(req, res, token, expiresAt);
    res.status(201).json({ token, expiresAt, user, school });
  }
);

authAndSchoolsRouter.post('/auth/register-parent', rateLimit(15, 60_000), async (req, res) => {
  const {
    schoolId,
    fullName,
    email,
    phone,
    whatsappNumber,
    address,
    emergencyContact,
    password,
    language,
    studentRegNo,
    studentName,
    relationship,
  } = req.body ?? {};
  const policy = await getAuthPolicySettings();
  const platformCfg = await getPlatformSettings();
  const regPolicy = getRegistrationPolicyFromRow(platformCfg);

  if (!regPolicy.parent_registration_enabled) {
    res.status(403).json({
      error: 'Public parent/guardian self-registration is currently disabled. Please contact your school registry.',
    });
    return;
  }

  if (Number(platformCfg.platform_initialized ?? 0) !== 1) {
    res.status(403).json({
      code: 'PORTAL_NOT_INITIALIZED',
      error: 'The institutional portal has not yet been initialized by the Platform Super Administrator.',
    });
    return;
  }

  if (!schoolId || !fullName || !email || !phone || !password || String(password).length < policy.auth_min_password_length) {
    res.status(400).json({
      error: `School, full name, email, telephone, and password (min ${policy.auth_min_password_length} chars) are required.`,
    });
    return;
  }

  const school = (await db
    .prepare(`SELECT * FROM schools WHERE id = ? AND is_active = 1`)
    .get(Number(schoolId))) as Record<string, unknown> | undefined;
  if (!school) {
    res.status(404).json({ error: 'Selected school was not found or is inactive.' });
    return;
  }
  if (Number(school.institution_initialized ?? 1) !== 1) {
    res.status(403).json({
      code: 'PORTAL_NOT_INITIALIZED',
      error: 'Selected institution is pending initialization by the Platform Super Administrator.',
    });
    return;
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const exists = await db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(cleanEmail);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const requireEmailVerif =
    policy.auth_require_email_verification === 1 || regPolicy.parent_require_email_verification;
  const requireApproval = regPolicy.parent_require_approval;
  const lang = language === 'fr' ? 'fr' : 'en';
  let rawVerificationToken = '';
  let linkRequestCreated = false;

  const { userId, parentId } = await db.transaction(async () => {
    const uRes = await db
      .prepare(
        `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, is_active, email_verified)
         VALUES (?, ?, ?, ?, ?, 'parent', ?, ?, ?)`
      )
      .run(
        Number(schoolId),
        String(fullName).trim(),
        cleanEmail,
        String(phone).trim(),
        hashPassword(String(password)),
        lang,
        requireApproval ? 0 : 1,
        requireEmailVerif ? 0 : 1
      );
    const uid = Number(uRes.lastInsertRowid);

    const pRes = await db
      .prepare(
        `INSERT INTO parents (
           school_id, user_id, full_name, email, phone, whatsapp_number, address, emergency_contact, verification_status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        Number(schoolId),
        uid,
        String(fullName).trim(),
        cleanEmail,
        String(phone).trim(),
        String(whatsappNumber || phone).trim(),
        String(address || '').trim(),
        String(emergencyContact || '').trim(),
        requireApproval ? 'PENDING' : 'UNLINKED'
      );
    const pid = Number(pRes.lastInsertRowid);

    await db
      .prepare(
        `INSERT INTO notification_preferences (school_id, user_id, email_reminders, whatsapp_reminders, payment_alerts, academic_alerts)
         VALUES (?, ?, 1, 1, 1, 1)`
      )
      .run(Number(schoolId), uid);

    // Optional parent-submitted student link request — NEVER auto-links student records without staff verification
    const cleanRegNo = String(studentRegNo || '').trim();
    const cleanStudentName = String(studentName || '').trim();
    if (cleanRegNo || cleanStudentName) {
      await db
        .prepare(
          `INSERT INTO parent_student_link_requests (
             school_id, parent_id, student_reg_no, student_name_hint, relationship, status
           ) VALUES (?, ?, ?, ?, ?, 'PENDING')`
        )
        .run(
          Number(schoolId),
          pid,
          cleanRegNo.slice(0, 60),
          cleanStudentName.slice(0, 160),
          String(relationship || 'PARENT').trim().toUpperCase().slice(0, 40)
        );
      linkRequestCreated = true;
    }

    if (requireEmailVerif) {
      rawVerificationToken = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      await db
        .prepare(
          `INSERT INTO account_verification_tokens (user_id, token_hash, expires_at)
           VALUES (?, ?, ?)`
        )
        .run(uid, hashToken(rawVerificationToken), expiresAt);
    }

    await logAudit({
      schoolId: Number(schoolId),
      actorUserId: uid,
      entityType: 'parent',
      entityId: uid,
      action: 'PARENT_REGISTERED',
      details: { requireEmailVerif, requireApproval, linkRequestCreated },
      ipAddress: req.ip,
    });

    return { userId: uid, parentId: pid };
  });

  if (requireEmailVerif && rawVerificationToken) {
    const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
    const verifyUrl = `${baseUrl}/activate?verify_token=${encodeURIComponent(rawVerificationToken)}`;
    await sendEmailNotification({
      schoolId: Number(schoolId),
      to: cleanEmail,
      subject: 'KRR GLOBAL — Verify Your Email Address',
      category: 'EMAIL_VERIFICATION',
      html: `<p>Dear ${escapeHtml(String(fullName).trim())},</p>
             <p>Please verify your email address to activate your Parent Portal login:</p>
             <p><a href="${escapeHtml(verifyUrl)}">${escapeHtml(verifyUrl)}</a></p>`,
    });
  }

  const rawUser = (await db
    .prepare(
      `SELECT id, school_id, full_name, email, username, phone, role, language, mfa_enabled, email_verified,
              duty_post_id, department_id, portal_key, must_change_password, last_login_at
       FROM users WHERE id = ?`
    )
    .get(userId)) as Parameters<typeof buildAuthUserResponse>[0];
  const user = await buildAuthUserResponse(rawUser);

  if (requireEmailVerif || requireApproval) {
    res.status(201).json({
      requiresEmailVerification: requireEmailVerif,
      requiresApproval: requireApproval,
      linkRequestCreated,
      parentId,
      user,
      school,
      message: requireApproval
        ? 'Parent account created and queued for school verification approval before sign-in.'
        : 'Parent account created. Please verify your email address before signing in.',
    });
    return;
  }

  const { token, expiresAt } = await createSession(userId, req.ip || '', req.get('user-agent') || '');
  setSessionCookie(req, res, token, expiresAt);
  res.status(201).json({ token, expiresAt, user, school, linkRequestCreated });
});

authAndSchoolsRouter.post('/auth/verify-account', rateLimit(15, 60_000), async (req, res) => {
  const rawToken = String(req.body?.token || '').trim();
  if (!rawToken) {
    res.status(400).json({ error: 'Verification token is required.' });
    return;
  }
  const row = (await db
    .prepare(
      `SELECT avt.*, u.school_id, u.full_name, u.email, u.phone, u.role, u.language, u.is_active
       FROM account_verification_tokens avt
       JOIN users u ON u.id = avt.user_id
       WHERE avt.token_hash = ?`
    )
    .get(hashToken(rawToken))) as
    | {
        id: number;
        user_id: number;
        school_id: number | null;
        full_name: string;
        email: string;
        phone: string;
        role: string;
        language: string;
        is_active: number;
        expires_at: string;
        verified_at: string | null;
      }
    | undefined;

  if (!row || !row.is_active || row.verified_at || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Verification token is invalid or has expired.' });
    return;
  }

  await db
    .prepare(`UPDATE account_verification_tokens SET verified_at = datetime('now') WHERE id = ?`)
    .run(row.id);
  await db
    .prepare(`UPDATE users SET email_verified = 1 WHERE id = ?`)
    .run(row.user_id);

  await logAudit({
    schoolId: row.school_id,
    actorUserId: row.user_id,
    entityType: 'user_security',
    entityId: row.user_id,
    action: 'ACCOUNT_EMAIL_VERIFIED',
    ipAddress: req.ip,
  });

  res.json({ ok: true, email: row.email });
});

authAndSchoolsRouter.post('/auth/resend-verification', rateLimit(10, 60_000), async (req, res) => {
  const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
  if (!cleanEmail) {
    res.status(400).json({ error: 'Account email address is required.' });
    return;
  }
  const userRow = (await db
    .prepare(`SELECT id, school_id, full_name, email, is_active FROM users WHERE LOWER(email) = ?`)
    .get(cleanEmail)) as
    | { id: number; school_id: number | null; full_name: string; email: string; is_active: number }
    | undefined;

  if (userRow && userRow.is_active) {
    const unverified = await db
      .prepare(`SELECT id FROM account_verification_tokens WHERE user_id = ? AND verified_at IS NULL LIMIT 1`)
      .get(userRow.id);
    if (unverified) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      await db
        .prepare(
          `INSERT INTO account_verification_tokens (user_id, token_hash, expires_at)
           VALUES (?, ?, ?)`
        )
        .run(userRow.id, hashToken(rawToken), expiresAt);
      const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
      const verifyUrl = `${baseUrl}/?verify_token=${encodeURIComponent(rawToken)}`;
      await sendEmailNotification({
        schoolId: userRow.school_id,
        to: userRow.email,
        subject: 'KRR GLOBAL — Verify Your Email Address',
        category: 'EMAIL_VERIFICATION',
        html: `<p>Dear ${escapeHtml(userRow.full_name)},</p>
               <p>Use the link below to verify your email address:</p>
               <p><a href="${escapeHtml(verifyUrl)}">${escapeHtml(verifyUrl)}</a></p>`,
      });
    }
  }

  res.json({
    ok: true,
    message: 'If your account requires email verification, a fresh verification link has been sent.',
  });
});

authAndSchoolsRouter.post('/auth/login', rateLimit(30, 60_000), async (req, res) => {
  const { email, identifier, password, targetPortalSlug, portalKey } = req.body ?? {};
  const rawLogin = String(identifier ?? email ?? '').trim();
  if (!rawLogin || !password) {
    res.status(400).json({ error: 'Email or username and password are required.' });
    return;
  }

  const cleanIdentifier = rawLogin.toLowerCase();
  const policy = await getAuthPolicySettings();
  const windowStartIso = new Date(Date.now() - policy.auth_lockout_minutes * 60 * 1000).toISOString();
  const recentAttempts = (await db
    .prepare(
      `SELECT outcome FROM user_login_history
       WHERE LOWER(email) = ? AND created_at >= ?
       ORDER BY id DESC LIMIT ?`
    )
    .all(cleanIdentifier, windowStartIso, policy.auth_max_failed_attempts + 2)) as Array<{ outcome: string }>;

  let consecutiveFailures = 0;
  for (const attempt of recentAttempts) {
    if (attempt.outcome === 'SUCCESS') break;
    if (attempt.outcome === 'FAILED' || attempt.outcome === 'LOCKED') consecutiveFailures += 1;
  }

  const userRow = (await db
    .prepare(
      `SELECT * FROM users
       WHERE LOWER(email) = ? OR (username IS NOT NULL AND username != '' AND LOWER(username) = ?)
       LIMIT 1`
    )
    .get(cleanIdentifier, cleanIdentifier)) as
    | {
        id: number;
        school_id: number | null;
        full_name: string;
        email: string;
        username?: string | null;
        phone: string;
        password_hash: string;
        role: string;
        language: 'en' | 'fr';
        mfa_enabled: number;
        email_verified?: number;
        duty_post_id: number | null;
        department_id: number | null;
        portal_key: string | null;
        must_change_password: number;
        last_login_at?: string | null;
        is_active: number;
      }
    | undefined;

  if (consecutiveFailures >= policy.auth_max_failed_attempts) {
    await recordLoginHistory({
      userId: userRow?.id ?? null,
      schoolId: userRow?.school_id ?? null,
      email: cleanIdentifier,
      status: 'LOCKED',
      failureReason: `LOCKOUT_${policy.auth_lockout_minutes}M`,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(429).json({
      error: `Account temporarily locked after repeated failed login attempts. Try again in ${policy.auth_lockout_minutes} minute(s).`,
    });
    return;
  }

  if (!userRow || !verifyPassword(String(password), userRow.password_hash)) {
    await recordLoginHistory({
      userId: userRow?.id ?? null,
      schoolId: userRow?.school_id ?? null,
      email: cleanIdentifier,
      status: 'FAILED',
      failureReason: userRow ? 'INVALID_PASSWORD' : 'UNKNOWN_EMAIL',
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  if (!userRow.is_active) {
    await recordLoginHistory({
      userId: userRow.id,
      schoolId: userRow.school_id,
      email: userRow.email.toLowerCase(),
      status: 'BLOCKED',
      failureReason: 'ACCOUNT_DEACTIVATED',
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(403).json({ error: 'This user account has been deactivated or suspended.' });
    return;
  }

  const isSuperAdminRole = userRow.role === 'platform_super_admin';
  if (isSuperAdminRole && !(await isAllowedSuperAdminEmailAsync(userRow.email))) {
    await recordLoginHistory({
      userId: userRow.id,
      schoolId: userRow.school_id,
      email: userRow.email.toLowerCase(),
      status: 'BLOCKED',
      failureReason: 'SUPER_ADMIN_ALLOWLIST_BLOCK',
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    await logAudit({
      schoolId: null,
      actorUserId: userRow.id,
      entityType: 'user',
      entityId: userRow.id,
      action: 'UNAUTHORIZED_SUPER_ADMIN_LOGIN_BLOCKED',
      details: { email: userRow.email },
      ipAddress: req.ip,
    });
    res.status(403).json({ error: 'This email address is not authorized for Platform Super Admin access.' });
    return;
  }

  // Enforce mandatory platform & institution initialization gate for non-Super-Admin accounts
  if (!isSuperAdminRole) {
    const platformCfg = (await db
      .prepare(`SELECT platform_initialized FROM saas_platform_settings WHERE id = 1`)
      .get()) as { platform_initialized?: number } | undefined;
    if (Number(platformCfg?.platform_initialized ?? 0) !== 1) {
      await recordLoginHistory({
        userId: userRow.id,
        schoolId: userRow.school_id,
        email: userRow.email.toLowerCase(),
        status: 'BLOCKED',
        failureReason: 'PORTAL_NOT_INITIALIZED',
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(403).json({
        code: 'PORTAL_NOT_INITIALIZED',
        error:
          'The institutional portal has not yet been initialized by the Platform Super Administrator. Please sign in with an authorized Super Admin account and click "Open Institutional Portals" under Super Admin → Platform, MoMo & Rules.',
      });
      return;
    }

    if (userRow.school_id) {
      const schRow = (await db
        .prepare(`SELECT institution_initialized FROM schools WHERE id = ?`)
        .get(userRow.school_id)) as { institution_initialized?: number } | undefined;
      if (schRow && Number(schRow.institution_initialized ?? 1) !== 1) {
        res.status(403).json({
          code: 'PORTAL_NOT_INITIALIZED',
          error: 'Your institution portal is awaiting initialization by the Platform Super Administrator.',
        });
        return;
      }
    }
  }

  if (policy.auth_require_email_verification === 1) {
    const pendingToken = await db
      .prepare(`SELECT id FROM account_verification_tokens WHERE user_id = ? AND verified_at IS NULL LIMIT 1`)
      .get(userRow.id);
    const verifiedToken = await db
      .prepare(`SELECT id FROM account_verification_tokens WHERE user_id = ? AND verified_at IS NOT NULL LIMIT 1`)
      .get(userRow.id);
    if (pendingToken && !verifiedToken && Number(userRow.email_verified ?? 0) !== 1) {
      await recordLoginHistory({
        userId: userRow.id,
        schoolId: userRow.school_id,
        email: userRow.email.toLowerCase(),
        status: 'BLOCKED',
        failureReason: 'EMAIL_NOT_VERIFIED',
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(403).json({ error: 'Please verify your email address before signing in.' });
      return;
    }
  }

  const resolvedUser = await buildAuthUserResponse(userRow);

  // Enforce portal active/disabled state for non-Super-Admin users
  if (!isSuperAdminRole && resolvedUser.portalIsActive === false) {
    await recordLoginHistory({
      userId: userRow.id,
      schoolId: userRow.school_id,
      email: userRow.email.toLowerCase(),
      status: 'BLOCKED',
      failureReason: 'PORTAL_DISABLED',
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.status(403).json({
      code: 'PORTAL_DISABLED',
      error: 'Your assigned institutional portal is currently disabled by administration.',
    });
    return;
  }

  // Enforce target portal authorization when signing in through a dedicated portal URL (e.g. /principal)
  const reqPortalKey = String(portalKey || '').trim();
  const reqPortalSlug = String(targetPortalSlug || '').trim().toLowerCase();
  if (!isSuperAdminRole && (reqPortalKey || reqPortalSlug)) {
    let matchedKey = reqPortalKey;
    if (!matchedKey && reqPortalSlug) {
      const normalizedSlug = reqPortalSlug.startsWith('/') ? reqPortalSlug : `/${reqPortalSlug}`;
      const foundSchoolPortal = userRow.school_id
        ? ((await db
            .prepare(
              `SELECT portal_key, is_active FROM portal_configurations
               WHERE LOWER(route_slug) = ? AND school_id = ? LIMIT 1`
            )
            .get(normalizedSlug, userRow.school_id)) as { portal_key: string; is_active: number } | undefined)
        : undefined;
      const foundGlobalPortal = (await db
        .prepare(
          `SELECT portal_key, is_active FROM portal_configurations
           WHERE LOWER(route_slug) = ? AND school_id IS NULL LIMIT 1`
        )
        .get(normalizedSlug)) as { portal_key: string; is_active: number } | undefined;
      const effectivePortal = foundSchoolPortal || foundGlobalPortal;
      if (effectivePortal) {
        const globalKill = foundGlobalPortal && Number(foundGlobalPortal.is_active) === 0;
        const schoolKill = foundSchoolPortal && Number(foundSchoolPortal.is_active) === 0;
        if (globalKill || schoolKill) {
          res.status(403).json({
            code: 'PORTAL_DISABLED',
            error: 'This institutional portal has been disabled by administration.',
          });
          return;
        }
        matchedKey = effectivePortal.portal_key;
      } else {
        const entry = Object.entries(DEFAULT_PORTAL_ROUTE_SLUGS).find(([, s]) => s.toLowerCase() === normalizedSlug);
        if (entry) matchedKey = entry[0];
      }
    }
    if (
      matchedKey === 'super_admin' ||
      (matchedKey &&
        Array.isArray(resolvedUser.authorizedPortals) &&
        !resolvedUser.authorizedPortals.includes(matchedKey))
    ) {
      await recordLoginHistory({
        userId: userRow.id,
        schoolId: userRow.school_id,
        email: userRow.email.toLowerCase(),
        status: 'BLOCKED',
        failureReason: `PORTAL_ROLE_MISMATCH:${matchedKey}`,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(403).json({
        code: 'PORTAL_ROLE_MISMATCH',
        error: 'Your account is not authorized to access this portal. Please sign in through your assigned portal.',
        authorizedPortalRoute: resolvedUser.portalRouteSlug,
      });
      return;
    }
  }

  await db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(userRow.id);
  if (isSuperAdminRole) {
    await db
      .prepare(`UPDATE super_admin_allowlist SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE LOWER(email) = ?`)
      .run(userRow.email.toLowerCase());
  }

  await recordLoginHistory({
    userId: userRow.id,
    schoolId: userRow.school_id,
    email: userRow.email.toLowerCase(),
    status: 'SUCCESS',
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  });

  const { token, expiresAt } = await createSession(userRow.id, req.ip || '', req.get('user-agent') || '');
  const school = userRow.school_id
    ? await db.prepare(`SELECT * FROM schools WHERE id = ?`).get(userRow.school_id)
    : null;
  const modules = userRow.school_id
    ? await db.prepare(`SELECT * FROM school_module_settings WHERE school_id = ?`).get(userRow.school_id)
    : null;

  setSessionCookie(req, res, token, expiresAt);
  res.json({
    token,
    expiresAt,
    user: { ...resolvedUser, last_login_at: new Date().toISOString() },
    school,
    modules,
  });
});

// Parent-Student Link Requests (keeps self-registered parents strictly isolated until school approval)
authAndSchoolsRouter.get('/parent/link-requests', authenticate, requireRoles('parent'), requireSchoolContext, async (req, res) => {
  const parent = await db
    .prepare(`SELECT id, verification_status FROM parents WHERE school_id = ? AND user_id = ?`)
    .get<{ id: number; verification_status: string }>(req.effectiveSchoolId!, req.user!.id);
  if (!parent) {
    res.json({ verificationStatus: 'UNLINKED', requests: [] });
    return;
  }
  const requests = await db
    .prepare(
      `SELECT r.*, st.full_name AS matched_student_name, st.student_reg_no AS matched_student_reg_no
       FROM parent_student_link_requests r
       LEFT JOIN students st ON st.id = r.student_id
       WHERE r.school_id = ? AND r.parent_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(req.effectiveSchoolId!, parent.id);
  res.json({ verificationStatus: parent.verification_status, requests });
});

authAndSchoolsRouter.post('/parent/link-requests', authenticate, requireRoles('parent'), requireSchoolContext, async (req, res) => {
  const parent = await db
    .prepare(`SELECT id FROM parents WHERE school_id = ? AND user_id = ?`)
    .get<{ id: number }>(req.effectiveSchoolId!, req.user!.id);
  if (!parent) {
    res.status(404).json({ error: 'Parent profile not found.' });
    return;
  }
  const { studentRegNo, studentName, relationship } = req.body ?? {};
  const cleanReg = String(studentRegNo || '').trim();
  const cleanName = String(studentName || '').trim();
  if (!cleanReg && !cleanName) {
    res.status(400).json({ error: 'Provide the student registration number or full name.' });
    return;
  }
  const ins = await db
    .prepare(
      `INSERT INTO parent_student_link_requests (
         school_id, parent_id, student_reg_no, student_name_hint, relationship, status
       ) VALUES (?, ?, ?, ?, ?, 'PENDING')`
    )
    .run(
      req.effectiveSchoolId!,
      parent.id,
      cleanReg.slice(0, 60),
      cleanName.slice(0, 160),
      String(relationship || 'PARENT').trim().toUpperCase().slice(0, 40)
    );
  res.status(201).json({ id: Number(ins.lastInsertRowid), status: 'PENDING' });
});

authAndSchoolsRouter.get(
  '/school/parent-link-requests',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['users:view', 'users:provision', 'students:manage', 'admissions:manage']),
  async (req, res) => {
    const requests = await db
      .prepare(
        `SELECT r.*, p.full_name AS parent_name, p.email AS parent_email, p.phone AS parent_phone,
                p.verification_status AS parent_verification_status,
                st.full_name AS matched_student_name, st.student_reg_no AS matched_student_reg_no,
                c.name AS matched_class_name
         FROM parent_student_link_requests r
         JOIN parents p ON p.id = r.parent_id
         LEFT JOIN students st ON st.id = r.student_id
         LEFT JOIN classes c ON c.id = st.class_id
         WHERE r.school_id = ?
         ORDER BY CASE WHEN r.status = 'PENDING' THEN 0 ELSE 1 END, r.created_at DESC`
      )
      .all(req.effectiveSchoolId!);
    res.json({ requests });
  }
);

authAndSchoolsRouter.patch(
  '/school/parent-link-requests/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['users:provision', 'students:manage', 'admissions:manage']),
  async (req, res) => {
    const sid = req.effectiveSchoolId!;
    const reqId = Number(req.params.id);
    const { decision, studentId, reviewNote } = req.body ?? {};
    const status = String(decision || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(status)) {
      res.status(400).json({ error: 'decision must be APPROVED or REJECTED.' });
      return;
    }

    const row = (await db
      .prepare(`SELECT * FROM parent_student_link_requests WHERE id = ? AND school_id = ?`)
      .get(reqId, sid)) as
      | { id: number; parent_id: number; student_id: number | null; student_reg_no: string; status: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Link request not found.' });
      return;
    }
    if (row.status !== 'PENDING') {
      res.status(400).json({ error: 'This request has already been reviewed.' });
      return;
    }

    let resolvedStudentId: number | null = studentId ? Number(studentId) : row.student_id;
    if (status === 'APPROVED') {
      if (!resolvedStudentId && row.student_reg_no) {
        const stByReg = await db
          .prepare(`SELECT id FROM students WHERE school_id = ? AND UPPER(student_reg_no) = ? LIMIT 1`)
          .get<{ id: number }>(sid, row.student_reg_no.trim().toUpperCase());
        resolvedStudentId = stByReg?.id ?? null;
      }
      if (!resolvedStudentId) {
        res.status(400).json({ error: 'Select a matching student record to approve this link request.' });
        return;
      }
      const validStudent = await db
        .prepare(`SELECT id FROM students WHERE id = ? AND school_id = ?`)
        .get<{ id: number }>(resolvedStudentId, sid);
      if (!validStudent) {
        res.status(404).json({ error: 'Target student not found in this school.' });
        return;
      }
    }

    await db.transaction(async () => {
      await db
        .prepare(
          `UPDATE parent_student_link_requests
           SET status = ?, student_id = ?, review_note = ?, reviewed_by = ?, reviewed_at = datetime('now')
           WHERE id = ? AND school_id = ?`
        )
        .run(status, resolvedStudentId, String(reviewNote || '').trim(), req.user!.id, reqId, sid);

      if (status === 'APPROVED' && resolvedStudentId) {
        await db
          .prepare(`UPDATE students SET parent_id = ? WHERE id = ? AND school_id = ?`)
          .run(row.parent_id, resolvedStudentId, sid);
        await db
          .prepare(
            `UPDATE parents SET verification_status = 'VERIFIED', verified_by = ?, verified_at = datetime('now')
             WHERE id = ? AND school_id = ?`
          )
          .run(req.user!.id, row.parent_id, sid);
      }
    });

    await writeEnterpriseAuditLog({
      schoolId: sid,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'users',
      action: `PARENT_STUDENT_LINK_${status}`,
      entityType: 'parent_student_link_request',
      entityId: reqId,
      after: { parentId: row.parent_id, studentId: resolvedStudentId, reviewNote: reviewNote || '' },
      ipAddress: req.ip,
    });

    res.json({ ok: true, status, studentId: resolvedStudentId });
  }
);

authAndSchoolsRouter.post('/auth/logout', async (req, res) => {
  const token = extractSessionToken(req);
  if (token) await deleteSessionByToken(token);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

authAndSchoolsRouter.get('/auth/me', authenticate, async (req, res) => {
  const school = req.effectiveSchoolId
    ? await db.prepare(`SELECT * FROM schools WHERE id = ?`).get(req.effectiveSchoolId)
    : null;
  const prefs =
    req.effectiveSchoolId && req.user
      ? await db
          .prepare(`SELECT * FROM notification_preferences WHERE school_id = ? AND user_id = ?`)
          .get(req.effectiveSchoolId, req.user.id)
      : null;
  const modules = req.effectiveSchoolId
    ? await db.prepare(`SELECT * FROM school_module_settings WHERE school_id = ?`).get(req.effectiveSchoolId)
    : null;
  res.json({ user: req.user, school, preferences: prefs, modules });
});

authAndSchoolsRouter.post('/auth/request-duty-post-assignment', authenticate, rateLimit(5, 60_000), async (req, res) => {
  const user = req.user!;
  const schoolId = req.effectiveSchoolId || user.school_id || null;
  await logAudit({
    schoolId: schoolId || 0,
    actorUserId: user.id,
    entityType: 'user_duty_post_request',
    entityId: user.id,
    action: 'DUTY_POST_ASSIGNMENT_REQUESTED',
    details: { email: user.email, fullName: user.full_name, role: user.role },
    ipAddress: req.ip,
  });
  if (schoolId) {
    const admins = (await db
      .prepare(
        `SELECT email, full_name FROM users
         WHERE school_id = ? AND is_active = 1 AND role IN ('school_owner', 'principal', 'school_administrator')
         LIMIT 5`
      )
      .all(schoolId)) as Array<{ email: string; full_name: string }>;
    for (const admin of admins) {
      if (!admin.email) continue;
      await sendEmailNotification({
        schoolId,
        to: admin.email,
        subject: `Duty Post Assignment Request — ${user.full_name}`,
        category: 'DUTY_POST_REQUEST',
        html: `<p>Hello ${escapeHtml(admin.full_name)},</p><p>Staff member <strong>${escapeHtml(user.full_name)}</strong> (${escapeHtml(user.email)}) signed in without an active duty-post assignment and requested access review.</p>`,
      }).catch(() => {});
    }
  }
  res.json({ ok: true, message: 'Your school administrator has been notified.' });
});

authAndSchoolsRouter.get('/auth/sessions', authenticate, async (req, res) => {
  const currentHash = hashToken(extractSessionToken(req) || '');
  const sessions = (await db
    .prepare(
      `SELECT id, ip_address, user_agent, expires_at, created_at, token_hash
       FROM sessions WHERE user_id = ? ORDER BY id DESC LIMIT 30`
    )
    .all(req.user!.id)) as Array<{
    id: number;
    ip_address: string;
    user_agent: string;
    expires_at: string;
    created_at: string;
    token_hash: string;
  }>;

  res.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      ip_address: s.ip_address,
      user_agent: s.user_agent,
      expires_at: s.expires_at,
      created_at: s.created_at,
      is_current: s.token_hash === currentHash,
    })),
  });
});

authAndSchoolsRouter.delete('/auth/sessions/:id', authenticate, async (req, res) => {
  const del = await db
    .prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`)
    .run(Number(req.params.id), req.user!.id);
  if (del.changes === 0) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  res.json({ ok: true });
});

authAndSchoolsRouter.patch('/auth/preferences', authenticate, async (req, res) => {
  const { language, emailReminders, whatsappReminders, paymentAlerts, academicAlerts } = req.body ?? {};
  if (language === 'en' || language === 'fr') {
    await db.prepare(`UPDATE users SET language = ? WHERE id = ?`).run(language, req.user!.id);
  }
  if (req.effectiveSchoolId) {
    await db
      .prepare(
        `INSERT INTO notification_preferences (school_id, user_id, email_reminders, whatsapp_reminders, payment_alerts, academic_alerts)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(school_id, user_id) DO UPDATE SET
           email_reminders = excluded.email_reminders,
           whatsapp_reminders = excluded.whatsapp_reminders,
           payment_alerts = excluded.payment_alerts,
           academic_alerts = excluded.academic_alerts`
      )
      .run(
        req.effectiveSchoolId,
        req.user!.id,
        emailReminders === false ? 0 : 1,
        whatsappReminders === false ? 0 : 1,
        paymentAlerts === false ? 0 : 1,
        academicAlerts === false ? 0 : 1
      );

    if (req.user!.role === 'parent') {
      await db
        .prepare(`UPDATE parents SET email_opt_in = ?, whatsapp_opt_in = ? WHERE user_id = ? AND school_id = ?`)
        .run(
          emailReminders === false ? 0 : 1,
          whatsappReminders === false ? 0 : 1,
          req.user!.id,
          req.effectiveSchoolId
        );
    }
  }
  res.json({ ok: true });
});

// Public SEO directory & school profile pages (never expose private student/financial data)
authAndSchoolsRouter.get('/public/schools', async (_req, res) => {
  const schools = (await db
    .prepare(
      `SELECT id, slug, name, short_name, slogan, school_type, country, currency, city, region, phone, email, website,
              seo_title, seo_description, public_description, academic_programmes, facilities, favicon_url
       FROM schools WHERE is_active = 1 ORDER BY name ASC`
    )
    .all()) as Array<Record<string, unknown>>;

  const enriched = await Promise.all(
    schools.map(async (s) => {
      const logo = (await db
        .prepare(`SELECT id FROM school_branding_assets WHERE school_id = ? AND asset_type = 'MAIN_LOGO' AND is_active = 1 LIMIT 1`)
        .get(s.id)) as { id: number } | undefined;
      return { ...s, main_logo_url: logo ? `/api/public/branding-assets/${logo.id}` : '' };
    })
  );

  res.json({ schools: enriched });
});

authAndSchoolsRouter.get('/public/schools/:slug', async (req, res) => {
  const school = (await db
    .prepare(
      `SELECT id, slug, name, short_name, legal_name, school_type, slogan, country, currency, city, region, division,
              address, postal_address, gps_location, phone, secondary_phone, whatsapp_contact, email,
              admissions_email, finance_email, admin_email, website, registration_number, authorization_ref, tax_id,
              social_links_json, opening_hours, default_language, available_languages_json,
              education_systems_json, education_pathways_json, copyright_text, copyright_year_auto,
              footer_description, quick_links_json, main_nav_json, footer_nav_json, emergency_contact_info,
              seo_title, seo_description, seo_keywords, public_description, academic_programmes, facilities, faqs_json,
              favicon_url, white_label_footer
       FROM schools WHERE slug = ? AND is_active = 1`
    )
    .get(req.params.slug)) as Record<string, unknown> | undefined;

  if (!school) {
    res.status(404).json({ error: 'School profile not found.' });
    return;
  }

  const announcements = await db
    .prepare(
      `SELECT id, title, body, created_at FROM announcements
       WHERE school_id = ? AND is_public = 1 ORDER BY created_at DESC LIMIT 8`
    )
    .all(school.id);

  const events = await db
    .prepare(
      `SELECT id, title_en, title_fr, event_type, start_date, end_date, location, description, is_public
       FROM school_events
       WHERE school_id = ? AND is_public = 1
       ORDER BY start_date ASC LIMIT 8`
    )
    .all(school.id);

  const classes = await db
    .prepare(
      `SELECT c.id, c.name, c.name_en, c.name_fr, c.section, c.stream, c.level_code, c.education_system,
              c.pathway_type, c.trade_id, c.stream_id, c.exam_category, c.admission_eligible,
              tt.code AS trade_code, tt.name_en AS trade_name_en, tt.name_fr AS trade_name_fr,
              es.code AS stream_code, es.name_en AS stream_name_en, es.name_fr AS stream_name_fr
       FROM classes c
       JOIN academic_years ay ON ay.id = c.academic_year_id
       LEFT JOIN technical_trades tt ON tt.id = c.trade_id
       LEFT JOIN education_streams es ON es.id = c.stream_id
       WHERE c.school_id = ? AND ay.is_current = 1 AND COALESCE(c.is_active, 1) = 1
       ORDER BY c.level_order ASC, c.name ASC`
    )
    .all(school.id);

  const pathways = await db
    .prepare(`SELECT id, system_code, pathway_type, code, name_en, name_fr, description_en, description_fr FROM education_pathways WHERE school_id = ? AND is_active = 1 ORDER BY system_code ASC, id ASC`)
    .all(school.id);

  const trades = await db
    .prepare(`SELECT id, system_code, code, name_en, name_fr, description_en, description_fr FROM technical_trades WHERE school_id = ? AND is_active = 1 ORDER BY system_code ASC, name_en ASC`)
    .all(school.id);

  const streams = await db
    .prepare(`SELECT id, system_code, pathway_type, stream_category, code, name_en, name_fr, description_en, description_fr FROM education_streams WHERE school_id = ? AND is_active = 1 ORDER BY system_code ASC, name_en ASC`)
    .all(school.id);

  const activeAssets = (await db
    .prepare(`SELECT id, asset_type, mime_type FROM school_branding_assets WHERE school_id = ? AND is_active = 1`)
    .all(school.id)) as Array<{ id: number; asset_type: string; mime_type: string }>;

  const branding: Record<string, string> = {};
  for (const a of activeAssets) {
    branding[a.asset_type] = `/api/public/branding-assets/${a.id}`;
  }

  const savedPages = (await db
    .prepare(`SELECT * FROM school_public_pages WHERE school_id = ? ORDER BY sort_order ASC`)
    .all(school.id)) as Array<Record<string, unknown>>;
  const defaultPages = getDefaultPublicPagesForSchool(school);
  const bySlug = new Map(savedPages.map((p) => [String(p.slug), p]));
  const pages = [
    ...defaultPages.map((d) => {
      const ov = bySlug.get(d.slug);
      return ov ? { ...d, ...ov } : { ...d, status: 'PUBLISHED' };
    }),
    ...savedPages.filter((p) => !defaultPages.some((d) => d.slug === p.slug)),
  ].filter((p) => (p as { status?: string }).status === 'PUBLISHED');

  const publishedFeeSchedule =
    (await db
      .prepare(
        `SELECT sfs.id, sfs.title, sfs.version, sfs.snapshot_json, sfs.published_at, ay.name AS academic_year_name
         FROM school_fee_schedules sfs
         JOIN academic_years ay ON ay.id = sfs.academic_year_id
         WHERE sfs.school_id = ? AND sfs.status = 'PUBLISHED'
         ORDER BY sfs.published_at DESC LIMIT 1`
      )
      .get(school.id)) ?? null;

  const adSettings = (await db
    .prepare(
      `SELECT adsense_publisher_id, auto_ads_enabled, ads_enabled, ad_units_json, placements_json,
              show_desktop, show_mobile, cookie_consent_enabled
       FROM website_advertising_settings WHERE school_id = ?`
    )
    .get(school.id)) ?? {
    adsense_publisher_id: '',
    auto_ads_enabled: 0,
    ads_enabled: 0,
    ad_units_json: '{}',
    placements_json: '{"header":false,"sidebar":true,"in_content":false,"footer":false}',
    show_desktop: 1,
    show_mobile: 1,
    cookie_consent_enabled: 1,
  };

  res.json({
    school,
    announcements,
    events,
    classes,
    pathways,
    trades,
    streams,
    branding,
    pages,
    publishedFeeSchedule,
    advertising: adSettings,
  });
});

// Platform Super Admin multi-school management
authAndSchoolsRouter.get('/schools', authenticate, requireRoles('platform_super_admin'), async (_req, res) => {
  const schools = await db
    .prepare(
      `SELECT s.*,
              (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id AND st.status = 'ACTIVE') AS student_count,
              (SELECT COUNT(*) FROM users u WHERE u.school_id = s.id AND u.is_active = 1 AND u.role NOT IN ('parent', 'student')) AS staff_count,
              (SELECT COUNT(*) FROM admissions ad WHERE ad.school_id = s.id) AS admission_count,
              (SELECT COALESCE(SUM(pt.amount_confirmed), 0) FROM payment_transactions pt WHERE pt.school_id = s.id AND pt.status = 'CONFIRMED') AS confirmed_revenue,
              (SELECT ss.plan_id FROM school_subscriptions ss WHERE ss.school_id = s.id ORDER BY ss.id DESC LIMIT 1) AS sub_plan_id,
              (SELECT ss.plan_name FROM school_subscriptions ss WHERE ss.school_id = s.id ORDER BY ss.id DESC LIMIT 1) AS sub_plan_name,
              (SELECT ss.ends_at FROM school_subscriptions ss WHERE ss.school_id = s.id ORDER BY ss.id DESC LIMIT 1) AS sub_ends_at,
              (SELECT ss.max_students FROM school_subscriptions ss WHERE ss.school_id = s.id ORDER BY ss.id DESC LIMIT 1) AS sub_max_students,
              (SELECT ss.max_staff FROM school_subscriptions ss WHERE ss.school_id = s.id ORDER BY ss.id DESC LIMIT 1) AS sub_max_staff
       FROM schools s ORDER BY s.created_at DESC`
    )
    .all();
  res.json({ schools });
});

authAndSchoolsRouter.get('/school/settings', authenticate, requireSchoolContext, async (req, res) => {
  const school = await db.prepare(`SELECT * FROM schools WHERE id = ?`).get(req.effectiveSchoolId);
  const effective = await getEffectiveSchoolSubscription(req.effectiveSchoolId!);
  res.json({ school, subscription: effective.subscription, subscriptionSummary: effective });
});

authAndSchoolsRouter.patch(
  '/school/settings',
  authenticate,
  requireSchoolContext,
  requirePermission('settings:manage'),
  async (req, res) => {
    const allowedFields = [
      'name',
      'short_name',
      'legal_name',
      'school_type',
      'education_systems_json',
      'education_pathways_json',
      'slogan',
      'country',
      'currency',
      'timezone',
      'address',
      'postal_address',
      'city',
      'region',
      'division',
      'gps_location',
      'phone',
      'secondary_phone',
      'whatsapp_contact',
      'email',
      'admissions_email',
      'finance_email',
      'admin_email',
      'website',
      'social_links_json',
      'opening_hours',
      'default_language',
      'available_languages_json',
      'registration_number',
      'authorization_ref',
      'tax_id',
      'receipt_declaration',
      'authorized_signatory_name',
      'authorized_signatory_title',
      'white_label_footer',
      'copyright_text',
      'copyright_year_auto',
      'footer_description',
      'quick_links_json',
      'main_nav_json',
      'footer_nav_json',
      'emergency_contact_info',
      'seo_title',
      'seo_description',
      'seo_keywords',
      'public_description',
      'academic_programmes',
      'facilities',
      'faqs_json',
    ] as const;

    const updates: string[] = [];
    const values: unknown[] = [];

    if (req.body?.currency !== undefined) {
      const requestedCurrency = String(req.body.currency).trim().toUpperCase();
      const existingSchool = (await db
        .prepare(`SELECT currency, allowed_currencies_json, multi_currency_enabled FROM schools WHERE id = ?`)
        .get(req.effectiveSchoolId)) as
        | { currency: string; allowed_currencies_json?: string; multi_currency_enabled?: number }
        | undefined;
      if (existingSchool && requestedCurrency !== String(existingSchool.currency || 'XAF').toUpperCase()) {
        let allowed: string[] = [];
        try {
          allowed = JSON.parse(existingSchool.allowed_currencies_json || '["XAF"]');
        } catch {
          allowed = ['XAF'];
        }
        const isSuperAdmin = req.user!.role === 'platform_super_admin';
        if (!isSuperAdmin && !allowed.map((c) => String(c).toUpperCase()).includes(requestedCurrency)) {
          res.status(403).json({
            error: `Currency "${requestedCurrency}" is not authorized for this school. Allowed currencies: ${allowed.join(', ')}.`,
          });
          return;
        }
        const meta = await getCurrencyCatalogEntry(requestedCurrency);
        updates.push('currency = ?', 'currency_symbol = ?', 'currency_precision = ?', 'currency_locale = ?');
        values.push(meta.code, meta.symbol, meta.decimal_precision, meta.locale);
      }
    }

    for (const field of allowedFields) {
      if (field === 'currency') continue;
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(req.body[field]);
      }
    }

    if (updates.length === 0) {
      res.status(400).json({ error: 'No valid settings fields provided.' });
      return;
    }

    values.push(req.effectiveSchoolId);
    await db.prepare(`UPDATE schools SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    await logAudit({
      schoolId: req.effectiveSchoolId!,
      actorUserId: req.user!.id,
      entityType: 'school_settings',
      entityId: req.effectiveSchoolId!,
      action: 'SCHOOL_SETTINGS_UPDATED',
      details: { fields: Object.keys(req.body ?? {}) },
      ipAddress: req.ip,
    });

    const school = await db.prepare(`SELECT * FROM schools WHERE id = ?`).get(req.effectiveSchoolId);
    res.json({ school });
  }
);

authAndSchoolsRouter.get(
  '/school/staff',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:view', 'staff:manage', 'users:view']),
  async (req, res) => {
    const canViewSalary = req.user!.role === 'platform_super_admin' || req.user!.permissions.includes('payroll:view') || req.user!.permissions.includes('*');
    const staffRows = (await db
      .prepare(
        `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.language, u.is_active, u.created_at,
                u.duty_post_id, u.department_id AS user_department_id, u.portal_key, u.must_change_password,
                dp.title_en AS duty_post_title, dp.code AS duty_post_code,
                COALESCE(sp.department_id, u.department_id) AS department_id,
                d.name_en AS department_name, sp.staff_code, sp.job_title,
                sp.staff_category, sp.contract_type, sp.employment_type, sp.employment_status, sp.hire_date,
                sp.qualifications, sp.specialization, sp.emergency_contact, sp.residential_address,
                sp.base_salary, sp.salary_currency, sp.bank_or_momo_account, sp.appraisal_notes
         FROM users u
         LEFT JOIN duty_posts dp ON dp.id = u.duty_post_id
         LEFT JOIN staff_profiles sp ON sp.user_id = u.id
         LEFT JOIN departments d ON d.id = COALESCE(sp.department_id, u.department_id)
         WHERE u.school_id = ? AND u.role NOT IN ('parent', 'student')
         ORDER BY u.created_at DESC`
      )
      .all(req.effectiveSchoolId)) as Array<Record<string, unknown>>;

    const staff = staffRows.map((row) => {
      if (canViewSalary) return row;
      const { base_salary: _bs, bank_or_momo_account: _bm, ...rest } = row;
      return rest;
    });

    const assignments = await db
      .prepare(
        `SELECT ta.*, u.full_name AS teacher_name, c.name AS class_name, s.name AS subject_name, ay.name AS year_name
         FROM teacher_assignments ta
         JOIN users u ON u.id = ta.teacher_user_id
         JOIN classes c ON c.id = ta.class_id
         JOIN subjects s ON s.id = ta.subject_id
         JOIN academic_years ay ON ay.id = ta.academic_year_id
         WHERE ta.school_id = ?`
      )
      .all(req.effectiveSchoolId);
    res.json({ staff, assignments });
  }
);

authAndSchoolsRouter.post(
  '/school/staff',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'users:provision']),
  async (req, res) => {
    const {
      fullName,
      email,
      phone,
      role,
      password,
      language,
      dutyPostId,
      departmentId,
      portalKey,
      mustChangePassword,
      staffCategory,
      contractType,
      jobTitle,
      baseSalary,
      qualifications,
      specialization,
    } = req.body ?? {};
    const policy = await getAuthPolicySettings();
    const roleCode = String(role || '').trim();
    if (!fullName || !email || !password || !roleCode || ['parent', 'student', 'platform_super_admin'].includes(roleCode) || String(password).length < policy.auth_min_password_length) {
      res.status(400).json({
        error: `Valid staff name, email, role, and password (min ${policy.auth_min_password_length} chars) required.`,
      });
      return;
    }

    const roleDef = await db
      .prepare(
        `SELECT id, code, portal_key FROM rbac_roles
         WHERE code = ? AND is_active = 1 AND (school_id = ? OR school_id IS NULL)
         ORDER BY CASE WHEN school_id IS NOT NULL THEN 0 ELSE 1 END LIMIT 1`
      )
      .get<{ id: number; code: string; portal_key: string }>(roleCode, req.effectiveSchoolId);
    if (!roleDef) {
      res.status(400).json({ error: `Role "${roleCode}" does not exist or is inactive.` });
      return;
    }

    try {
      await assertTenantQuota(req.effectiveSchoolId!, { kind: 'staff' });
    } catch (err) {
      if (err instanceof SaasLimitError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      throw err;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    if (await db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(cleanEmail)) {
      res.status(409).json({ error: 'Email already registered.' });
      return;
    }

    const resolvedDeptId = departmentId ? Number(departmentId) : null;
    const resolvedDutyPostId = dutyPostId ? Number(dutyPostId) : null;
    const resolvedPortalKey = String(portalKey || '').trim();

    const newUserId = await db.transaction(async () => {
      const insert = await db
        .prepare(
          `INSERT INTO users (school_id, full_name, email, phone, password_hash, role, language, duty_post_id, department_id, portal_key, must_change_password)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.effectiveSchoolId,
          String(fullName).trim(),
          cleanEmail,
          String(phone || '').trim(),
          hashPassword(String(password)),
          roleDef.code,
          language === 'fr' ? 'fr' : 'en',
          resolvedDutyPostId,
          resolvedDeptId,
          resolvedPortalKey,
          mustChangePassword ? 1 : 0
        );
      const uid = Number(insert.lastInsertRowid);

      await db
        .prepare(
          `INSERT OR IGNORE INTO user_role_assignments (school_id, user_id, role_id, is_primary, assigned_by)
           VALUES (?, ?, ?, 1, ?)`
        )
        .run(req.effectiveSchoolId, uid, roleDef.id, req.user!.id);

      await db
        .prepare(
          `INSERT INTO staff_profiles (
            school_id, user_id, department_id, duty_post_id, staff_category, contract_type,
            job_title, qualifications, specialization, base_salary
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.effectiveSchoolId,
          uid,
          resolvedDeptId,
          resolvedDutyPostId,
          String(staffCategory || (roleDef.code === 'teacher' ? 'TEACHING' : 'ADMINISTRATIVE')).toUpperCase(),
          String(contractType || 'PERMANENT').toUpperCase(),
          String(jobTitle || '').trim(),
          String(qualifications || '').trim(),
          String(specialization || '').trim(),
          Number(baseSalary || 0)
        );

      return uid;
    });

    await logAudit({
      schoolId: req.effectiveSchoolId!,
      actorUserId: req.user!.id,
      entityType: 'staff_user',
      entityId: newUserId,
      action: 'STAFF_CREATED',
      details: { role: roleDef.code, email: cleanEmail, dutyPostId: resolvedDutyPostId },
      ipAddress: req.ip,
    });
    await writeEnterpriseAuditLog({
      schoolId: req.effectiveSchoolId!,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      moduleKey: 'STAFF',
      action: 'STAFF_CREATED',
      entityType: 'user',
      entityId: newUserId,
      after: { role: roleDef.code, email: cleanEmail, dutyPostId: resolvedDutyPostId },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: newUserId });
  }
);

authAndSchoolsRouter.post(
  '/school/teacher-assignments',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'academics:manage']),
  async (req, res) => {
    const { teacherUserId, classId, subjectId, academicYearId, tradeId, streamId } = req.body ?? {};
    const teacher = await db
      .prepare(`SELECT id FROM users WHERE id = ? AND school_id = ? AND role NOT IN ('parent', 'student')`)
      .get(Number(teacherUserId), req.effectiveSchoolId);
    if (!teacher) {
      res.status(404).json({ error: 'Staff member not found in this school.' });
      return;
    }
    const insert = await db
      .prepare(
        `INSERT OR IGNORE INTO teacher_assignments (school_id, teacher_user_id, class_id, subject_id, academic_year_id, trade_id, stream_id, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        req.effectiveSchoolId,
        Number(teacherUserId),
        Number(classId),
        Number(subjectId),
        Number(academicYearId),
        tradeId ? Number(tradeId) : null,
        streamId ? Number(streamId) : null
      );
    res.status(201).json({ id: Number(insert.lastInsertRowid) });
  }
);

authAndSchoolsRouter.delete(
  '/school/teacher-assignments/:id',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['staff:manage', 'academics:manage']),
  async (req, res) => {
    await db
      .prepare(`DELETE FROM teacher_assignments WHERE id = ? AND school_id = ?`)
      .run(Number(req.params.id), req.effectiveSchoolId);
    res.json({ ok: true });
  }
);

authAndSchoolsRouter.get('/school/academics-config', authenticate, requireSchoolContext, async (req, res) => {
  const academicYears = await db
    .prepare(`SELECT * FROM academic_years WHERE school_id = ? ORDER BY start_date DESC`)
    .all(req.effectiveSchoolId);
  const classes = await db
    .prepare(
      `SELECT c.*, ay.name AS academic_year_name,
              tt.code AS trade_code, tt.name_en AS trade_name_en, tt.name_fr AS trade_name_fr,
              es.code AS stream_code, es.name_en AS stream_name_en, es.name_fr AS stream_name_fr
       FROM classes c
       JOIN academic_years ay ON ay.id = c.academic_year_id
       LEFT JOIN technical_trades tt ON tt.id = c.trade_id
       LEFT JOIN education_streams es ON es.id = c.stream_id
       WHERE c.school_id = ? ORDER BY c.level_order ASC`
    )
    .all(req.effectiveSchoolId);
  const subjects = await db
    .prepare(`SELECT * FROM subjects WHERE school_id = ? ORDER BY name ASC`)
    .all(req.effectiveSchoolId);
  const trades = await db
    .prepare(`SELECT * FROM technical_trades WHERE school_id = ? ORDER BY system_code ASC, name_en ASC`)
    .all(req.effectiveSchoolId);
  const streams = await db
    .prepare(`SELECT * FROM education_streams WHERE school_id = ? ORDER BY system_code ASC, name_en ASC`)
    .all(req.effectiveSchoolId);
  const feeStructures = await db
    .prepare(
      `SELECT fs.*, c.name AS class_name, ay.name AS academic_year_name,
              tt.name_en AS trade_name, es.name_en AS stream_name
       FROM fee_structures fs
       LEFT JOIN classes c ON c.id = fs.class_id
       JOIN academic_years ay ON ay.id = fs.academic_year_id
       LEFT JOIN technical_trades tt ON tt.id = fs.trade_id
       LEFT JOIN education_streams es ON es.id = fs.stream_id
       WHERE fs.school_id = ? ORDER BY fs.due_date ASC`
    )
    .all(req.effectiveSchoolId);
  const announcements = await db
    .prepare(`SELECT * FROM announcements WHERE school_id = ? ORDER BY created_at DESC LIMIT 20`)
    .all(req.effectiveSchoolId);

  res.json({ academicYears, classes, subjects, trades, streams, feeStructures, announcements });
});

authAndSchoolsRouter.post(
  '/school/academic-years',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const { name, startDate, endDate, isCurrent } = req.body ?? {};
    if (!name || !startDate || !endDate) {
      res.status(400).json({ error: 'Name, start date, and end date are required.' });
      return;
    }
    const id = await db.transaction(async () => {
      if (isCurrent) {
        await db.prepare(`UPDATE academic_years SET is_current = 0 WHERE school_id = ?`).run(req.effectiveSchoolId);
      }
      const r = await db
        .prepare(`INSERT INTO academic_years (school_id, name, start_date, end_date, is_current) VALUES (?, ?, ?, ?, ?)`)
        .run(req.effectiveSchoolId, String(name).trim(), startDate, endDate, isCurrent ? 1 : 0);
      return Number(r.lastInsertRowid);
    });
    res.status(201).json({ id });
  }
);

authAndSchoolsRouter.post(
  '/school/classes',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const {
      academicYearId,
      name,
      nameEn,
      nameFr,
      levelCode,
      section,
      stream,
      capacity,
      department,
      classTeacherUserId,
      examCategory,
      nextClassId,
      admissionEligible,
      levelOrder,
      minPromotionAverage,
      educationSystem,
      pathwayType,
      pathwayId,
      tradeId,
      streamId,
    } = req.body ?? {};
    if (!academicYearId || (!name && !nameEn)) {
      res.status(400).json({ error: 'Academic year and class name are required.' });
      return;
    }
    const cleanName = String(name || nameEn).trim();
    const r = await db
      .prepare(
        `INSERT INTO classes (
          school_id, academic_year_id, name, name_en, name_fr, level_code, section, stream,
          capacity, department, class_teacher_user_id, exam_category, next_class_id,
          admission_eligible, level_order, min_promotion_average, education_system, pathway_type, pathway_id,
          trade_id, stream_id, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        req.effectiveSchoolId,
        Number(academicYearId),
        cleanName,
        String(nameEn || cleanName).trim(),
        String(nameFr || cleanName).trim(),
        String(levelCode || '').trim(),
        String(section || 'General').trim(),
        String(stream || '').trim(),
        Number(capacity ?? 60),
        String(department || '').trim(),
        classTeacherUserId ? Number(classTeacherUserId) : null,
        String(examCategory || '').trim(),
        nextClassId ? Number(nextClassId) : null,
        admissionEligible === false ? 0 : 1,
        Number(levelOrder || 1),
        Number(minPromotionAverage ?? 10.0),
        String(educationSystem || 'ANGLOPHONE').toUpperCase(),
        String(pathwayType || (tradeId ? 'TECHNICAL' : 'GENERAL')).toUpperCase(),
        pathwayId ? Number(pathwayId) : null,
        tradeId ? Number(tradeId) : null,
        streamId ? Number(streamId) : null
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  }
);

authAndSchoolsRouter.post(
  '/school/subjects',
  authenticate,
  requireSchoolContext,
  requirePermission('academics:manage'),
  async (req, res) => {
    const { name, nameEn, nameFr, code, coefficient, descriptionEn, descriptionFr, subjectType, department, defaultHasPractical } =
      req.body ?? {};
    const cleanName = String(name || nameEn || '').trim();
    if (!cleanName || !code) {
      res.status(400).json({ error: 'Subject name and code are required.' });
      return;
    }
    try {
      const r = await db
        .prepare(
          `INSERT INTO subjects (
            school_id, name, name_en, name_fr, code, coefficient, description_en, description_fr,
            subject_type, department, default_has_practical, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          req.effectiveSchoolId,
          cleanName,
          String(nameEn || cleanName).trim(),
          String(nameFr || cleanName).trim(),
          String(code).trim().toUpperCase(),
          Number(coefficient ?? 1),
          String(descriptionEn || '').trim(),
          String(descriptionFr || '').trim(),
          String(subjectType || 'CORE').toUpperCase(),
          String(department || '').trim(),
          defaultHasPractical ? 1 : 0
        );
      res.status(201).json({ id: Number(r.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: `Subject code "${String(code).trim().toUpperCase()}" already exists in this school.` });
    }
  }
);

authAndSchoolsRouter.post(
  '/school/fee-structures',
  authenticate,
  requireSchoolContext,
  requirePermission('finance:configure'),
  async (req, res) => {
    const {
      academicYearId,
      classId,
      classIds,
      educationSystem,
      pathwayType,
      pathwayId,
      tradeId,
      streamId,
      category,
      title,
      description,
      amount,
      dueDate,
      isMandatory,
      studentCategory,
      effectiveStartDate,
      expiryDate,
      isActive,
    } = req.body ?? {};

    if (!academicYearId || !title || amount === undefined || Number(amount) < 0 || !dueDate) {
      res.status(400).json({ error: 'Academic year, title, non-negative amount, and due date are required.' });
      return;
    }

    const cat = String(category || 'TUITION').toUpperCase();
    if (!FEE_CATEGORIES.includes(cat as (typeof FEE_CATEGORIES)[number])) {
      res.status(400).json({ error: `Unsupported fee category "${cat}".` });
      return;
    }

    const multiIds = Array.isArray(classIds) ? classIds.map(Number).filter((n) => !Number.isNaN(n)) : [];
    const school = (await db.prepare(`SELECT currency FROM schools WHERE id = ?`).get(req.effectiveSchoolId)) as {
      currency: string;
    };
    const r = await db
      .prepare(
        `INSERT INTO fee_structures (
          school_id, academic_year_id, class_id, class_ids_json, education_system, pathway_type, pathway_id,
          trade_id, stream_id, category, title, description, amount, currency, due_date, is_mandatory,
          student_category, effective_start_date, expiry_date, is_active, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.effectiveSchoolId,
        Number(academicYearId),
        classId ? Number(classId) : multiIds.length === 1 ? multiIds[0] : null,
        JSON.stringify(multiIds),
        String(educationSystem || '').toUpperCase(),
        String(pathwayType || '').toUpperCase(),
        pathwayId ? Number(pathwayId) : null,
        tradeId ? Number(tradeId) : null,
        streamId ? Number(streamId) : null,
        cat,
        String(title).trim(),
        String(description || '').trim(),
        Number(amount),
        school.currency,
        dueDate,
        isMandatory === false ? 0 : 1,
        String(studentCategory || 'ALL').toUpperCase(),
        String(effectiveStartDate || '').trim(),
        String(expiryDate || '').trim(),
        isActive === false ? 0 : 1,
        req.user!.id
      );
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  }
);

authAndSchoolsRouter.post(
  '/school/announcements',
  authenticate,
  requireSchoolContext,
  requireAnyPermission(['secretary:manage', 'admissions:manage', 'settings:manage']),
  async (req, res) => {
    const { title, body, isPublic, audienceType, targetIds, status } = req.body ?? {};
    if (!title || !body) {
      res.status(400).json({ error: 'Title and body are required.' });
      return;
    }
    const allowedAudiences = new Set(['ALL', 'PARENTS', 'STUDENTS', 'TEACHERS', 'DEPARTMENT', 'CLASS', 'CUSTOM_GROUP']);
    const cleanAudience = allowedAudiences.has(String(audienceType || 'ALL').toUpperCase())
      ? String(audienceType || 'ALL').toUpperCase()
      : 'ALL';
    const cleanStatus = String(status || 'PUBLISHED').toUpperCase() === 'DRAFT' ? 'DRAFT' : 'PUBLISHED';
    const cleanTargets = JSON.stringify(Array.isArray(targetIds) ? targetIds : []);
    const publishedAt = cleanStatus === 'PUBLISHED' ? new Date().toISOString() : '';

    const r = await db
      .prepare(
        `INSERT INTO announcements (school_id, title, body, is_public, audience_type, target_ids_json, status, published_at, created_by, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      )
      .run(
        req.effectiveSchoolId,
        String(title).trim(),
        String(body).trim(),
        isPublic === false ? 0 : 1,
        cleanAudience,
        cleanTargets,
        cleanStatus,
        publishedAt,
        req.user!.id,
        req.user!.id
      );
    res.status(201).json({
      id: Number(r.lastInsertRowid),
      audienceType: cleanAudience,
      status: cleanStatus,
    });
  }
);
