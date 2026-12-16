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
    const errMsg = (data as { error?: string })?.error || `Request failed (${resp.status})`;
    throw new Error(errMsg);
  }
  if (!parsedJson) {
    throw new Error(isUnconnectedStaticResponse(resp.status, text) ? API_HTML_FALLBACK_MSG : 'Unexpected non-JSON API response received.');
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
  let data: { error?: string } = {};
  let parsedJson = true;
  try {
    data = text ? (JSON.parse(text) as { error?: string }) : {};
  } catch {
    parsedJson = false;
  }
  if (!resp.ok) {
    throw new Error(data?.error || (isUnconnectedStaticResponse(resp.status, text) ? API_HTML_FALLBACK_MSG : `Upload failed (${resp.status})`));
  }
  if (!parsedJson) {
    throw new Error(isUnconnectedStaticResponse(resp.status, text) ? API_HTML_FALLBACK_MSG : 'Unexpected non-JSON upload response received.');
  }
  return data as T;
}

export async function fetchAuthenticatedBlob(url: string): Promise<{ blobUrl: string; mimeType: string }> {
  const resp = await fetch(resolveApiUrl(url), { headers: buildHeaders() });
  if (!resp.ok) {
    let errText = `Download failed (${resp.status})`;
    try {
      const j = await resp.json();
      if (j?.error) errText = j.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(errText);
  }
  const blob = await resp.blob();
  return { blobUrl: URL.createObjectURL(blob), mimeType: blob.type };
}

export function openBlobDocument(blobUrl: string, downloadFilename?: string): void {
  const link = document.createElement('a');
  link.href = blobUrl;
  link.rel = 'noopener noreferrer';
  if (downloadFilename) {
    link.download = downloadFilename;
  } else {
    link.target = '_blank';
  }
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
