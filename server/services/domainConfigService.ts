import type express from 'express';
import { db } from '../db.ts';

export interface ResolvedDomainConfig {
  primaryDomainUrl: string;
  apiBaseUrl: string;
  allowedOrigins: string[];
  contactRecipientEmail: string;
  hasExplicitPrimaryDomain: boolean;
  hasExplicitApiBaseUrl: boolean;
}

let cachedConfig: ResolvedDomainConfig | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 15_000;

export function normalizeOriginUrl(raw: string | undefined | null): string | null {
  const input = String(raw || '').trim();
  if (!input) return null;
  const withScheme = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || /\s/.test(parsed.hostname)) return null;
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return null;
  }
}

export function normalizeBaseUrlWithPath(raw: string | undefined | null): string | null {
  const input = String(raw || '').trim();
  if (!input) return null;
  const withScheme = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || /\s/.test(parsed.hostname)) return null;
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host}${cleanPath}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function parseAllowedOriginsInput(input: unknown): string[] {
  const rawItems: string[] = [];
  if (Array.isArray(input)) {
    for (const item of input) rawItems.push(String(item || ''));
  } else if (typeof input === 'string') {
    for (const part of input.split(/[\n,;]+/)) {
      rawItems.push(part);
    }
  }
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const item of rawItems) {
    const normalized = normalizeOriginUrl(item);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      valid.push(normalized);
    }
  }
  return valid;
}

function buildFallbackConfig(): ResolvedDomainConfig {
  const envOrigin = normalizeOriginUrl(process.env.APP_URL) || 'https://krrglobal.online';
  const envOrigins = parseAllowedOriginsInput(process.env.CORS_ALLOWED_ORIGINS || '');
  return {
    primaryDomainUrl: envOrigin,
    apiBaseUrl: `${envOrigin}/api`,
    allowedOrigins: Array.from(new Set([envOrigin, ...envOrigins])),
    contactRecipientEmail: '',
    hasExplicitPrimaryDomain: false,
    hasExplicitApiBaseUrl: false,
  };
}

export async function refreshDomainConfigCache(): Promise<ResolvedDomainConfig> {
  const fallback = buildFallbackConfig();
  try {
    const row = (await db
      .prepare(
        `SELECT primary_domain_url, allowed_origins_json, api_base_url_override, contact_recipient_email
         FROM infrastructure_settings WHERE id = 1`
      )
      .get()) as
      | {
          primary_domain_url?: string;
          allowed_origins_json?: string;
          api_base_url_override?: string;
          contact_recipient_email?: string;
        }
      | undefined;

    if (!row) {
      cachedConfig = fallback;
      cacheTimestamp = Date.now();
      return fallback;
    }

    const dbPrimary = normalizeOriginUrl(row.primary_domain_url);
    const primaryDomainUrl = dbPrimary || fallback.primaryDomainUrl;

    let parsedDbOrigins: string[] = [];
    if (row.allowed_origins_json) {
      try {
        const parsed = JSON.parse(row.allowed_origins_json);
        parsedDbOrigins = parseAllowedOriginsInput(parsed);
      } catch {
        parsedDbOrigins = [];
      }
    }

    const dbApiBase = normalizeBaseUrlWithPath(row.api_base_url_override);
    const apiBaseUrl = dbApiBase || `${primaryDomainUrl}/api`;
    const contactRecipientEmail = String(row.contact_recipient_email || '').trim().toLowerCase();

    const mergedOrigins = Array.from(
      new Set([
        primaryDomainUrl,
        ...parsedDbOrigins,
        ...fallback.allowedOrigins,
      ])
    );

    cachedConfig = {
      primaryDomainUrl,
      apiBaseUrl,
      allowedOrigins: mergedOrigins,
      contactRecipientEmail,
      hasExplicitPrimaryDomain: Boolean(dbPrimary),
      hasExplicitApiBaseUrl: Boolean(dbApiBase),
    };
    cacheTimestamp = Date.now();
    return cachedConfig;
  } catch {
    cachedConfig = fallback;
    cacheTimestamp = Date.now();
    return fallback;
  }
}

export async function getResolvedDomainConfig(): Promise<ResolvedDomainConfig> {
  if (cachedConfig && Date.now() - cacheTimestamp < CACHE_TTL_MS) {
    return cachedConfig;
  }
  return refreshDomainConfigCache();
}

export function getCachedDomainConfig(): ResolvedDomainConfig {
  return cachedConfig || buildFallbackConfig();
}

export function getResolvedAllowedOriginsSet(): Set<string> {
  const cfg = getCachedDomainConfig();
  return new Set([
    cfg.primaryDomainUrl,
    ...cfg.allowedOrigins,
    'https://krrglobal.online',
    'https://www.krrglobal.online',
    ...(normalizeOriginUrl(process.env.APP_URL) ? [normalizeOriginUrl(process.env.APP_URL)!] : []),
    ...parseAllowedOriginsInput(process.env.CORS_ALLOWED_ORIGINS || ''),
  ]);
}

export function isAllowedCorsOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  const normalized = normalizeOriginUrl(origin);
  if (!normalized) return false;
  if (getResolvedAllowedOriginsSet().has(normalized)) return true;
  return /^https:\/\/[a-z0-9-]+\.(netlify\.app|vercel\.app)$/i.test(normalized);
}

export async function getPublicBaseUrl(req: express.Request, saasCanonicalUrl?: string | null): Promise<string> {
  const cfg = await getResolvedDomainConfig();
  const dbPrimary = normalizeOriginUrl(cfg.primaryDomainUrl);
  if (cfg.primaryDomainUrl && dbPrimary && dbPrimary !== 'https://krrglobal.online') {
    return dbPrimary;
  }
  const canonical = normalizeOriginUrl(saasCanonicalUrl);
  if (canonical) return canonical;
  if (dbPrimary) return dbPrimary;
  const envAppUrl = normalizeOriginUrl(process.env.APP_URL);
  if (envAppUrl) return envAppUrl;
  return `${req.protocol}://${req.get('host')}`;
}
