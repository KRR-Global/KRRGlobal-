import type express from 'express';
import type { IncomingMessage, ServerResponse } from 'http';
import { createExpressApp, ensureAppInitialized } from '../app.ts';

const app = createExpressApp({ attachErrorHandlerImmediately: true });

function redactConnectionSecrets(msg: string): string {
  return String(msg || 'Database initialization error')
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DATABASE_URL]')
    .slice(0, 400);
}

function isAllowedRewrittenPath(candidate: string): boolean {
  if (!candidate.startsWith('/') || candidate.startsWith('//')) return false;
  if (candidate.includes('..') || candidate.includes('\r') || candidate.includes('\n')) return false;
  return (
    candidate.startsWith('/api/') ||
    candidate === '/api' ||
    candidate === '/sitemap.xml' ||
    candidate === '/robots.txt' ||
    candidate === '/ads.txt'
  );
}

function resolveExpressUrl(rawUrl: string, headers: IncomingMessage['headers']): string {
  const parsed = new URL(rawUrl || '/api/health', 'http://localhost');
  const rewrittenPath = parsed.searchParams.get('__krr_path');

  if (rewrittenPath && isAllowedRewrittenPath(rewrittenPath)) {
    parsed.searchParams.delete('__krr_path');
    const remaining = parsed.searchParams.toString();
    const targetPath =
      rewrittenPath === '/api/sitemap.xml' ||
      rewrittenPath === '/api/robots.txt' ||
      rewrittenPath === '/api/ads.txt'
        ? rewrittenPath.slice(4)
        : rewrittenPath;
    return `${targetPath}${remaining ? `?${remaining}` : ''}`;
  }

  let pathname = parsed.pathname;
  if (pathname === '/api/index' || pathname === '/api/index.mjs') {
    const matched = String(headers['x-matched-path'] || '').trim();
    if (matched && matched !== pathname && isAllowedRewrittenPath(matched)) {
      pathname = matched;
    }
  }

  if (pathname === '/api/sitemap.xml' || pathname === '/api/robots.txt' || pathname === '/api/ads.txt') {
    pathname = pathname.slice(4);
  } else if (
    !pathname.startsWith('/api') &&
    pathname !== '/sitemap.xml' &&
    pathname !== '/robots.txt' &&
    pathname !== '/ads.txt'
  ) {
    pathname = `/api${pathname.startsWith('/') ? '' : '/'}${pathname}`;
  }

  const query = parsed.searchParams.toString();
  return `${pathname}${query ? `?${query}` : ''}`;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    await ensureAppInitialized();
  } catch (err) {
    const safeMsg = redactConnectionSecrets((err as Error)?.message || String(err));
    console.error('[KRR GLOBAL Vercel API Init Error]:', safeMsg);
    if (!res.headersSent) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: safeMsg,
          code: 'DATABASE_UNAVAILABLE',
        })
      );
    }
    return;
  }

  req.url = resolveExpressUrl(req.url || '/api/health', req.headers);

  const reqWithBody = req as unknown as { body?: unknown; _body?: boolean };
  if (reqWithBody.body !== undefined && reqWithBody.body !== null && reqWithBody._body !== true) {
    reqWithBody._body = true;
  }

  return new Promise<void>((resolve) => {
    res.on('finish', () => resolve());
    res.on('close', () => resolve());
    app(req as unknown as express.Request, res as unknown as express.Response);
  });
}
