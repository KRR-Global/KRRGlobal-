import crypto from 'crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import path from 'path';
import { db } from './db.ts';

import { resolveUserRbacContext, type ResolvedRbacContext } from './services/rbacService.ts';

export type BuiltInUserRole =
  | 'platform_super_admin'
  | 'school_owner'
  | 'principal'
  | 'school_administrator'
  | 'vice_principal'
  | 'bursar'
  | 'accountant'
  | 'school_secretary'
  | 'admissions_officer'
  | 'discipline_master'
  | 'hod'
  | 'exam_officer'
  | 'academic_coordinator'
  | 'hr_officer'
  | 'inventory_officer'
  | 'librarian'
  | 'welfare_officer'
  | 'security_supervisor'
  | 'security_personnel'
  | 'head_teacher'
  | 'nursery_coordinator'
  | 'primary_coordinator'
  | 'nursery_teacher'
  | 'primary_teacher'
  | 'school_nurse'
  | 'teacher'
  | 'parent'
  | 'student';

export type UserRole = BuiltInUserRole | (string & {});

export const DEFAULT_SUPER_ADMIN_ALLOWLIST_ENTRIES: ReadonlyArray<{ email: string; fullName: string }> = [
  { email: 'madeccco@gmail.com', fullName: 'MADECC Co' },
  { email: 'archinova360@gmail.com', fullName: 'ArchiNova' },
  { email: 'reboyakasah59@gmail.com', fullName: 'Kasah Reboya' },
  { email: 'infomadeccconstruction@gmail.com', fullName: 'Info MADECC-Construction' },
  { email: 'madeccconstruction@gmail.com', fullName: 'Madecc-construction' },
  { email: 'kreboya603@gmail.com', fullName: 'Kasah Reboya' },
  { email: 'archinova075@gmail.com', fullName: 'ArchiNova 360' },
  { email: 'madecccons@gmail.com', fullName: 'MADECC Construction' },
  { email: 'aiinternationalnewschannels@gmail.com', fullName: 'AI International News Channels' },
];

export const DEFAULT_SUPER_ADMIN_ALLOWLIST = DEFAULT_SUPER_ADMIN_ALLOWLIST_ENTRIES.map((e) => e.email);

let dbAllowlistEmailsCache: string[] | null = null;

export function resetSuperAdminAllowlistCache(): void {
  dbAllowlistEmailsCache = null;
}

export async function refreshSuperAdminAllowlistCache(): Promise<string[]> {
  try {
    const rows = (await db
      .prepare(
        `SELECT LOWER(email) AS email
         FROM super_admin_allowlist
         WHERE is_active = 1 AND email_verified = 1
         ORDER BY id ASC`
      )
      .all()) as Array<{ email: string }>;
    const dbEmails = rows.map((r) => String(r.email || '').trim().toLowerCase()).filter(Boolean);
    const totalCountRow = (await db.prepare(`SELECT COUNT(*) AS cnt FROM super_admin_allowlist`).get()) as { cnt: number } | undefined;
    if (Number(totalCountRow?.cnt ?? 0) > 0) {
      dbAllowlistEmailsCache = dbEmails;
      return dbEmails;
    }
  } catch {
    // Table may not exist yet before first migration
  }
  dbAllowlistEmailsCache = null;
  return getAllowedSuperAdminEmails();
}

export function getAllowedSuperAdminEmails(): string[] {
  if (dbAllowlistEmailsCache !== null) {
    return dbAllowlistEmailsCache;
  }
  const raw = process.env.SUPER_ADMIN_ALLOWLIST_EMAILS?.trim();
  if (!raw) return DEFAULT_SUPER_ADMIN_ALLOWLIST;
  const parsed = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : DEFAULT_SUPER_ADMIN_ALLOWLIST;
}

export function isAllowedSuperAdminEmail(email: string): boolean {
  return getAllowedSuperAdminEmails().includes(email.trim().toLowerCase());
}

export async function isAllowedSuperAdminEmailAsync(email: string): Promise<boolean> {
  const clean = email.trim().toLowerCase();
  if (!clean) return false;
  try {
    const row = (await db
      .prepare(
        `SELECT id, is_active, email_verified
         FROM super_admin_allowlist
         WHERE LOWER(email) = ?
         LIMIT 1`
      )
      .get(clean)) as { id: number; is_active: number; email_verified: number } | undefined;
    if (row) {
      return Number(row.is_active) === 1 && Number(row.email_verified) === 1;
    }
    const countRow = (await db.prepare(`SELECT COUNT(*) AS cnt FROM super_admin_allowlist`).get()) as { cnt: number } | undefined;
    if (Number(countRow?.cnt ?? 0) > 0) {
      return false;
    }
  } catch {
    // fall back when table isn't created yet
  }
  return isAllowedSuperAdminEmail(clean);
}

export interface AuthUser {
  id: number;
  school_id: number | null;
  full_name: string;
  email: string;
  username?: string;
  phone: string;
  role: UserRole;
  language: 'en' | 'fr';
  mfa_enabled: number;
  email_verified?: number;
  duty_post_id: number | null;
  department_id: number | null;
  portal_key: string;
  must_change_password: number;
  last_login_at?: string | null;
  permissions: string[];
  assignedRoles: ResolvedRbacContext['assignedRoles'];
  dutyPost: ResolvedRbacContext['dutyPost'];
  assignedPortal: string;
  portalRouteSlug?: string;
  portalIsActive?: boolean;
  authorizedPortals?: string[];
  portalNeedsConfig: boolean;
  superAdminAllowlistVerified?: boolean;
}

export interface AuthPolicySettings {
  auth_require_email_verification: number;
  auth_min_password_length: number;
  auth_reset_expiry_minutes: number;
  auth_session_expiry_hours: number;
  auth_max_failed_attempts: number;
  auth_lockout_minutes: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      effectiveSchoolId?: number | null;
    }
  }
}

export function wrapRouterAsync<T extends Router>(router: T): T {
  const methods = ['get', 'post', 'put', 'patch', 'delete'] as const;
  for (const method of methods) {
    const orig = (router[method] as (...args: unknown[]) => unknown).bind(router);
    (router as unknown as Record<string, (...args: unknown[]) => unknown>)[method] = (
      ...args: unknown[]
    ) => {
      const wrapped = args.map((arg) => {
        if (typeof arg === 'function' && arg.length <= 3) {
          const fn = arg as (req: Request, res: Response, next: NextFunction) => unknown;
          return (req: Request, res: Response, next: NextFunction) => {
            try {
              const out = fn(req, res, next);
              if (out && typeof (out as Promise<unknown>).then === 'function') {
                (out as Promise<unknown>).catch(next);
              }
            } catch (err) {
              next(err);
            }
          };
        }
        return arg;
      });
      return orig(...wrapped);
    };
  }
  return router;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getSecretEncryptionKey(): Buffer {
  const seed =
    process.env.INFRA_SECRET_KEY?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    'krr-global-local-dev-ephemeral-secret-key';
  return crypto.createHash('sha256').update(seed).digest();
}

export function encryptInfraSecret(plaintext: string): string {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getSecretEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptInfraSecret(encoded: string): string {
  if (!encoded) return '';
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return '';
  try {
    const iv = Buffer.from(parts[1], 'hex');
    const tag = Buffer.from(parts[2], 'hex');
    const data = Buffer.from(parts[3], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getSecretEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export async function getAuthPolicySettings(): Promise<AuthPolicySettings> {
  try {
    const row = await db
      .prepare(
        `SELECT auth_require_email_verification, auth_min_password_length,
                auth_reset_expiry_minutes, auth_session_expiry_hours,
                auth_max_failed_attempts, auth_lockout_minutes
         FROM infrastructure_settings WHERE id = 1`
      )
      .get<AuthPolicySettings>();
    if (row) {
      return {
        auth_require_email_verification: Number(row.auth_require_email_verification ?? 0),
        auth_min_password_length: Math.max(6, Math.min(64, Number(row.auth_min_password_length ?? 8))),
        auth_reset_expiry_minutes: Math.max(5, Math.min(1440, Number(row.auth_reset_expiry_minutes ?? 60))),
        auth_session_expiry_hours: Math.max(1, Math.min(720, Number(row.auth_session_expiry_hours ?? 168))),
        auth_max_failed_attempts: Math.max(3, Math.min(50, Number(row.auth_max_failed_attempts ?? 8))),
        auth_lockout_minutes: Math.max(1, Math.min(1440, Number(row.auth_lockout_minutes ?? 15))),
      };
    }
  } catch {
    // fallback if infrastructure_settings hasn't been initialized yet
  }
  return {
    auth_require_email_verification: 0,
    auth_min_password_length: 8,
    auth_reset_expiry_minutes: 60,
    auth_session_expiry_hours: 168,
    auth_max_failed_attempts: 8,
    auth_lockout_minutes: 15,
  };
}

export const SESSION_COOKIE_NAME = 'krr_session';

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function extractSessionToken(req: Request): string {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const bearer = header.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  return String(cookies[SESSION_COOKIE_NAME] || '').trim();
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || proto === 'https' || process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
}

export function setSessionCookie(req: Request, res: Response, token: string, expiresAtIso: string): void {
  const expiresMs = Date.parse(expiresAtIso);
  const maxAgeSec = Number.isFinite(expiresMs) ? Math.max(60, Math.floor((expiresMs - Date.now()) / 1000)) : 7 * 86400;
  const secure = isHttpsRequest(req);
  const sameSite = secure ? 'None' : 'Lax';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    `SameSite=${sameSite}`,
  ];
  if (secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const sameSite = secure ? 'None' : 'Lax';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    `SameSite=${sameSite}`,
  ];
  if (secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export async function createSession(
  userId: number,
  ip: string,
  userAgent: string
): Promise<{ token: string; expiresAt: string }> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const policy = await getAuthPolicySettings();
  const expiresAt = new Date(
    Date.now() + policy.auth_session_expiry_hours * 60 * 60 * 1000
  ).toISOString();

  await db
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, expires_at, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(tokenHash, userId, expiresAt, ip, userAgent.slice(0, 250));

  return { token, expiresAt };
}

export async function deleteSessionByToken(token: string): Promise<void> {
  await db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(token));
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractSessionToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const row = (await db
      .prepare(
        `SELECT u.id, u.school_id, u.full_name, u.email, u.username, u.phone, u.role, u.language, u.mfa_enabled,
                u.email_verified, u.duty_post_id, u.department_id, u.portal_key, u.must_change_password,
                u.last_login_at, u.is_active, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(hashToken(token))) as
      | {
          id: number;
          school_id: number | null;
          full_name: string;
          email: string;
          username?: string | null;
          phone: string;
          role: UserRole;
          language: 'en' | 'fr';
          mfa_enabled: number;
          email_verified?: number;
          duty_post_id: number | null;
          department_id: number | null;
          portal_key: string | null;
          must_change_password: number;
          last_login_at?: string | null;
          is_active: number;
          expires_at: string;
        }
      | undefined;

    if (!row || !row.is_active) {
      res.status(401).json({ error: 'Session expired or inactive.' });
      return;
    }

    if (new Date(row.expires_at).getTime() < Date.now()) {
      await db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(hashToken(token));
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }

    const isSuperAdminAllowed =
      row.role === 'platform_super_admin' ? await isAllowedSuperAdminEmailAsync(row.email) : false;
    if (row.role === 'platform_super_admin' && !isSuperAdminAllowed) {
      res.status(403).json({ error: 'This account is not authorized for Platform Super Admin access.' });
      return;
    }

    const rbac = await resolveUserRbacContext({
      id: row.id,
      school_id: row.school_id,
      role: row.role,
      duty_post_id: row.duty_post_id,
      portal_key: row.portal_key,
    });

    req.user = {
      id: row.id,
      school_id: row.school_id,
      full_name: row.full_name,
      email: row.email,
      username: row.username ?? '',
      phone: row.phone,
      role: row.role,
      language: row.language,
      mfa_enabled: row.mfa_enabled,
      email_verified: Number(row.email_verified ?? 0),
      duty_post_id: row.duty_post_id ?? null,
      department_id: row.department_id ?? null,
      portal_key: row.portal_key ?? '',
      must_change_password: Number(row.must_change_password ?? 0),
      last_login_at: row.last_login_at ?? null,
      permissions: rbac.permissions,
      assignedRoles: rbac.assignedRoles,
      dutyPost: rbac.dutyPost,
      assignedPortal: rbac.assignedPortal,
      portalRouteSlug: rbac.portalRouteSlug,
      portalIsActive: rbac.portalIsActive,
      authorizedPortals: rbac.authorizedPortals,
      portalNeedsConfig: rbac.portalNeedsConfig,
      superAdminAllowlistVerified: isSuperAdminAllowed,
    };

    if (row.role === 'platform_super_admin') {
      const requestedSchoolId = req.headers['x-school-id'] ?? req.query.schoolId;
      req.effectiveSchoolId = requestedSchoolId ? Number(requestedSchoolId) : row.school_id;
    } else {
      req.effectiveSchoolId = row.school_id;
    }

    next();
  } catch (err) {
    next(err);
  }
}

export function hasUserRole(user: AuthUser, ...roles: UserRole[]): boolean {
  if (roles.includes(user.role)) return true;
  return user.assignedRoles.some((r) => roles.includes(r.code));
}

function isSuperAdminVerifiedForRequest(user: AuthUser): boolean {
  return user.superAdminAllowlistVerified ?? isAllowedSuperAdminEmail(user.email);
}

export function hasPermission(user: AuthUser, permissionKey: string): boolean {
  if (user.role === 'platform_super_admin' && isSuperAdminVerifiedForRequest(user)) return true;
  return user.permissions.includes('*') || user.permissions.includes(permissionKey);
}

export function requireRoles(...allowed: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role === 'platform_super_admin' && !isSuperAdminVerifiedForRequest(req.user)) {
      res.status(403).json({ error: 'This account is not authorized for Platform Super Admin access.' });
      return;
    }
    if (!hasUserRole(req.user, ...allowed)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    next();
  };
}

export function requirePermission(permissionKey: string, ...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role === 'platform_super_admin' && !isSuperAdminVerifiedForRequest(req.user)) {
      res.status(403).json({ error: 'This account is not authorized for Platform Super Admin access.' });
      return;
    }
    if (hasPermission(req.user, permissionKey) || (allowedRoles.length > 0 && hasUserRole(req.user, ...allowedRoles))) {
      next();
      return;
    }
    res.status(403).json({ error: `Permission "${permissionKey}" is required for this action.` });
  };
}

export function requireAnyPermission(permissionKeys: string[], ...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.role === 'platform_super_admin' && !isSuperAdminVerifiedForRequest(req.user)) {
      res.status(403).json({ error: 'This account is not authorized for Platform Super Admin access.' });
      return;
    }
    if (
      permissionKeys.some((pk) => hasPermission(req.user!, pk)) ||
      (allowedRoles.length > 0 && hasUserRole(req.user, ...allowedRoles))
    ) {
      next();
      return;
    }
    res.status(403).json({ error: 'Insufficient permissions for this action.' });
  };
}

export function requireSchoolContext(req: Request, res: Response, next: NextFunction): void {
  if (!req.effectiveSchoolId || Number.isNaN(req.effectiveSchoolId)) {
    res.status(400).json({ error: 'Active school tenant context is required.' });
    return;
  }
  next();
}

export function validateUploadedFile(buffer: Buffer, originalName: string, mimeType: string): {
  valid: boolean;
  ext: string;
  detectedMime: string;
  error?: string;
} {
  const ext = path.extname(originalName).toLowerCase();
  const allowedExts = ['.jpg', '.jpeg', '.png', '.pdf'];
  if (!allowedExts.includes(ext)) {
    return { valid: false, ext, detectedMime: mimeType, error: 'Only JPG, JPEG, PNG, and PDF files are permitted.' };
  }
  if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
    return { valid: false, ext, detectedMime: mimeType, error: 'File must be between 1 byte and 10 MB.' };
  }

  const isPdf = buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;

  if (ext === '.pdf' && isPdf) {
    return { valid: true, ext: '.pdf', detectedMime: 'application/pdf' };
  }
  if ((ext === '.jpg' || ext === '.jpeg') && isJpeg) {
    return { valid: true, ext: '.jpg', detectedMime: 'image/jpeg' };
  }
  if (ext === '.png' && isPng) {
    return { valid: true, ext: '.png', detectedMime: 'image/png' };
  }

  return {
    valid: false,
    ext,
    detectedMime: mimeType,
    error: 'File contents do not match the declared file extension.',
  };
}

function containsDangerousExecutableSignature(buffer: Buffer): boolean {
  if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) return true; // PE/MZ Windows EXE/DLL
  if (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) return true; // ELF
  if (
    buffer.length >= 4 &&
    ((buffer[0] === 0xfe && buffer[1] === 0xed && buffer[2] === 0xfa && (buffer[3] === 0xce || buffer[3] === 0xcf)) ||
      (buffer[0] === 0xca && buffer[1] === 0xfe && buffer[2] === 0xba && buffer[3] === 0xbe))
  ) {
    return true; // Mach-O
  }
  const head = buffer.subarray(0, Math.min(256, buffer.length)).toString('utf8').trimStart();
  if (/^#!\/|^<\?php/i.test(head)) return true;
  return false;
}

export function validateCloudDocumentFile(
  buffer: Buffer,
  originalName: string,
  mimeType: string,
  options?: { maxSizeMb?: number; allowedExtensions?: string[] }
): {
  valid: boolean;
  ext: string;
  detectedMime: string;
  isImage: boolean;
  error?: string;
} {
  const ext = path.extname(originalName).toLowerCase();
  const defaultAllowed = [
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
  ];
  const allowed = options?.allowedExtensions?.length ? options.allowedExtensions : defaultAllowed;
  const maxBytes = (options?.maxSizeMb || 15) * 1024 * 1024;

  if (!allowed.includes(ext)) {
    return {
      valid: false,
      ext,
      detectedMime: mimeType,
      isImage: false,
      error: `Unsupported file extension "${ext}".`,
    };
  }
  if (buffer.length === 0 || buffer.length > maxBytes) {
    return {
      valid: false,
      ext,
      detectedMime: mimeType,
      isImage: false,
      error: `File size must be between 1 byte and ${options?.maxSizeMb || 15} MB.`,
    };
  }
  if (containsDangerousExecutableSignature(buffer)) {
    return {
      valid: false,
      ext,
      detectedMime: mimeType,
      isImage: false,
      error: 'Executable or script payload detected and rejected.',
    };
  }

  const isPdf = buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isOle2 =
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 &&
    buffer[5] === 0xb1 &&
    buffer[6] === 0x1a &&
    buffer[7] === 0xe1;
  const isZipPk =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) || (buffer[2] === 0x05 && buffer[3] === 0x06));
  const isRtf = buffer.subarray(0, 5).toString('ascii') === '{\\rtf';

  if (ext === '.pdf' && isPdf) return { valid: true, ext: '.pdf', detectedMime: 'application/pdf', isImage: false };
  if ((ext === '.jpg' || ext === '.jpeg') && isJpeg) return { valid: true, ext: '.jpg', detectedMime: 'image/jpeg', isImage: true };
  if (ext === '.png' && isPng) return { valid: true, ext: '.png', detectedMime: 'image/png', isImage: true };
  if (ext === '.webp' && isWebp) return { valid: true, ext: '.webp', detectedMime: 'image/webp', isImage: true };
  if (ext === '.doc' && isOle2) return { valid: true, ext: '.doc', detectedMime: 'application/msword', isImage: false };
  if (ext === '.xls' && isOle2) return { valid: true, ext: '.xls', detectedMime: 'application/vnd.ms-excel', isImage: false };
  if (ext === '.ppt' && isOle2) return { valid: true, ext: '.ppt', detectedMime: 'application/vnd.ms-powerpoint', isImage: false };
  if (ext === '.zip' && isZipPk) return { valid: true, ext: '.zip', detectedMime: 'application/zip', isImage: false };
  if (ext === '.rtf' && isRtf) return { valid: true, ext: '.rtf', detectedMime: 'application/rtf', isImage: false };

  if ((ext === '.docx' || ext === '.xlsx' || ext === '.pptx') && isZipPk) {
    const rawLatin = buffer.toString('latin1');
    const hasOoxmlMarker =
      rawLatin.includes('[Content_Types].xml') ||
      rawLatin.includes('word/') ||
      rawLatin.includes('xl/') ||
      rawLatin.includes('ppt/');
    if (hasOoxmlMarker) {
      const mimeMap: Record<string, string> = {
        '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      };
      return { valid: true, ext, detectedMime: mimeMap[ext], isImage: false };
    }
  }

  if (ext === '.csv' || ext === '.txt') {
    const hasNullBytes = buffer.includes(0x00);
    const headLower = buffer.subarray(0, Math.min(512, buffer.length)).toString('utf8').toLowerCase();
    if (!hasNullBytes && !/<script|<html|<!doctype html/i.test(headLower)) {
      return {
        valid: true,
        ext,
        detectedMime: ext === '.csv' ? 'text/csv' : 'text/plain',
        isImage: false,
      };
    }
  }

  return {
    valid: false,
    ext,
    detectedMime: mimeType,
    isImage: false,
    error: `File contents do not match the declared "${ext}" document format.`,
  };
}

export function sanitizeSvgContent(rawSvg: string): string | null {
  const trimmed = rawSvg.trim();
  if (!/<svg[\s>]/i.test(trimmed)) return null;
  const cleaned = trimmed
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|applet|meta|link)[\s\S]*?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '$1=""')
    .replace(/(href|xlink:href)\s*=\s*("\s*https?:[^"]*"|'\s*https?:[^']*')/gi, '$1=""');
  if (!/<svg[\s>]/i.test(cleaned)) return null;
  return cleaned;
}

export function validateBrandingAssetFile(buffer: Buffer, originalName: string, mimeType: string): {
  valid: boolean;
  ext: string;
  detectedMime: string;
  sanitizedBuffer?: Buffer;
  error?: string;
} {
  const ext = path.extname(originalName).toLowerCase();
  const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.svg'];
  if (!allowedExts.includes(ext)) {
    return { valid: false, ext, detectedMime: mimeType, error: 'Only PNG, JPG, JPEG, WebP, and sanitized SVG files are permitted.' };
  }
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    return { valid: false, ext, detectedMime: mimeType, error: 'Branding image must be between 1 byte and 5 MB.' };
  }

  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if ((ext === '.jpg' || ext === '.jpeg') && isJpeg) {
    return { valid: true, ext: '.jpg', detectedMime: 'image/jpeg', sanitizedBuffer: buffer };
  }
  if (ext === '.png' && isPng) {
    return { valid: true, ext: '.png', detectedMime: 'image/png', sanitizedBuffer: buffer };
  }
  if (ext === '.webp' && isWebp) {
    return { valid: true, ext: '.webp', detectedMime: 'image/webp', sanitizedBuffer: buffer };
  }
  if (ext === '.svg') {
    const sanitized = sanitizeSvgContent(buffer.toString('utf8'));
    if (!sanitized) {
      return { valid: false, ext, detectedMime: mimeType, error: 'Invalid or unsafe SVG content.' };
    }
    return {
      valid: true,
      ext: '.svg',
      detectedMime: 'image/svg+xml',
      sanitizedBuffer: Buffer.from(sanitized, 'utf8'),
    };
  }

  return {
    valid: false,
    ext,
    detectedMime: mimeType,
    error: 'Uploaded image file signature does not match its declared extension.',
  };
}

export function resolveSafePrivatePath(baseDir: string, storedFilename: string): string {
  const safeBase = path.resolve(baseDir);
  const resolved = path.resolve(safeBase, path.basename(storedFilename));
  if (!resolved.startsWith(safeBase + path.sep)) {
    throw new Error('Invalid file path traversal attempt.');
  }
  return resolved;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
