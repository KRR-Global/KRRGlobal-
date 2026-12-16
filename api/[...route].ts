import type express from 'express';
import type { IncomingMessage, ServerResponse } from 'http';
import { createExpressApp, ensureAppInitialized } from '../server/app.ts';

const app = createExpressApp({ attachErrorHandlerImmediately: true });

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await ensureAppInitialized();

  const rawUrl = req.url || '/api/health';
  if (rawUrl === '/api/sitemap.xml' || rawUrl === '/api/robots.txt' || rawUrl === '/api/ads.txt') {
    req.url = rawUrl.slice(4);
  } else if (
    !rawUrl.startsWith('/api') &&
    !rawUrl.startsWith('/sitemap.xml') &&
    !rawUrl.startsWith('/robots.txt') &&
    !rawUrl.startsWith('/ads.txt')
  ) {
    req.url = `/api${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
  }

  return new Promise<void>((resolve) => {
    res.on('finish', () => resolve());
    res.on('close', () => resolve());
    app(req as unknown as express.Request, res as unknown as express.Response);
  });
}
