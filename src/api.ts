// In-memory Bearer token client (never persists auth tokens in localStorage or sessionStorage)
let authToken: string | null = null;
let activeSchoolOverride: number | null = null;

const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function resolveApiUrl(url: string): string {
  if (!API_BASE_URL || /^https?:\/\//i.test(url)) {
    return url;
  }
  const normalizedUrl = url.startsWith('/') ? url : `/${url}`;
  if (API_BASE_URL.endsWith('/api') && (normalizedUrl === '/api' || normalizedUrl.startsWith('/api/'))) {
    const suffix = normalizedUrl.slice(4);
    return `${API_BASE_URL}${suffix}`;
  }
  return `${API_BASE_URL}${normalizedUrl}`;
}

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setActiveSchoolOverride(schoolId: number | null): void {
  activeSchoolOverride = schoolId;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  if (activeSchoolOverride !== null) {
    headers['X-School-Id'] = String(activeSchoolOverride);
  }
  return headers;
}

const API_HTML_FALLBACK_MSG =
  'Backend API is not connected on this domain. Configure VITE_API_BASE_URL to point to your live KRR GLOBAL backend server (or enable the /api/* rewrite in vercel.json).';

function isUnconnectedStaticResponse(status: number, text: string): boolean {
  const trimmed = text.trim();
  if (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<')
  ) {
    return true;
  }
  return status === 404 && (trimmed.startsWith('The page could not be found') || trimmed.includes('NOT_FOUND'));
}

export class ApiError extends Error {
  status?: number;
  code?: string;
  details?: Record<string, unknown>;

  constructor(message: string, status?: number, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isSubscriptionBlockedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; code?: string };
  return e.status === 402 || e.code === 'SUBSCRIPTION_EXPIRED' || e.code === 'SUBSCRIPTION_SUSPENDED';
}

export async function apiJson<T = unknown>(url: string, options?: RequestInit): Promise<T> {
  const resp = await fetch(resolveApiUrl(url), {
    ...options,
    headers: buildHeaders({
      'Content-Type': 'application/json',
      ...((options?.headers as Record<string, string>) ?? {}),
    }),
  });
  const text = await resp.text();
  let data: unknown = {};
  let parsedJson = true;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    parsedJson = false;
    data = { error: isUnconnectedStaticResponse(resp.status, text) ? API_HTML_FALLBACK_MSG : text };
  }
  if (!resp.ok) {
    const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    const errMsg = typeof obj.error === 'string' && obj.error ? obj.error : `Request failed (${resp.status})`;
    const code = typeof obj.code === 'string' ? obj.code : undefined;
    throw new ApiError(errMsg, resp.status, code, obj);
  }
  if (!parsedJson) {
    throw new ApiError(
      isUnconnectedStaticResponse(resp.status, text) ? API_HTML_FALLBACK_MSG : 'Unexpected non-JSON API response received.',
      resp.status
    );
  }
  return data as T;
}

export async function apiFormData<T = unknown>(url: string, formData: FormData): Promise<T> {
  const resp = await fetch(resolveApiUrl(url), {
    method: 'POST',
    headers: buildHeaders(),
    body: formData,
  });
  const text = await resp.text();
  let data: Record<string, unknown> = {};
  let parsedJson = true;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsedJson = false;
  }
  if (!resp.ok) {
    const errMsg =
      (typeof data?.error === 'string' ? data.error : '') ||
      (isUnconnectedStaticResponse(resp.status, text) ? API_HTML_FALLBACK_MSG : `Upload failed (${resp.status})`);
    const code = typeof data?.code === 'string' ? data.code : undefined;
    throw new ApiError(errMsg, resp.status, code, data);
  }
  if (!parsedJson) {
    throw new ApiError(
      isUnconnectedStaticResponse(resp.status, text) ? API_HTML_FALLBACK_MSG : 'Unexpected non-JSON upload response received.',
      resp.status
    );
  }
  return data as T;
}

export async function fetchAuthenticatedBlob(
  url: string
): Promise<{ blobUrl: string; mimeType: string; filename?: string }> {
  const resp = await fetch(resolveApiUrl(url), { headers: buildHeaders() });
  if (!resp.ok) {
    let errText = `Download failed (${resp.status})`;
    let errCode: string | undefined;
    let errObj: Record<string, unknown> | undefined;
    try {
      const j = (await resp.json()) as Record<string, unknown>;
      errObj = j;
      if (typeof j?.error === 'string' && j.error) errText = j.error;
      if (typeof j?.code === 'string') errCode = j.code;
    } catch {
      // ignore parse failure
    }
    throw new ApiError(errText, resp.status, errCode, errObj);
  }
  const blob = await resp.blob();
  const disp = resp.headers.get('Content-Disposition') || '';
  const match = disp.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  const filename = match?.[1] ? decodeURIComponent(match[1]) : undefined;
  return { blobUrl: URL.createObjectURL(blob), mimeType: blob.type, filename };
}

export function openBlobDocument(blobUrl: string, downloadFilename?: string): void {
  const link = document.createElement('a');
  link.href = blobUrl;
  link.rel = 'noopener noreferrer';
  link.download = downloadFilename || 'krr-document';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {
      // ignore
    }
  }, 60_000);
}
