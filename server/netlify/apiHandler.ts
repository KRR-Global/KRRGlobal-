import serverless from 'serverless-http';
import { createExpressApp, ensureAppInitialized } from '../app.ts';

const app = createExpressApp({ attachErrorHandlerImmediately: true });

const serverlessHandler = serverless(app, {
  binary: [
    'application/pdf',
    'application/octet-stream',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
    'image/*',
  ],
  request(request: { url?: string }, event: { rawPath?: string; path?: string }) {
    const rawPath = String(event?.rawPath || event?.path || request.url || '/api/health');
    if (rawPath.startsWith('/.netlify/functions/api')) {
      const stripped = rawPath.slice('/.netlify/functions/api'.length) || '/api/health';
      if (stripped === '/sitemap.xml' || stripped === '/robots.txt' || stripped === '/ads.txt') {
        request.url = stripped;
      } else if (stripped.startsWith('/api')) {
        request.url = stripped;
      } else {
        request.url = `/api${stripped.startsWith('/') ? '' : '/'}${stripped}`;
      }
    }
  },
});

function redactConnectionSecrets(msg: string): string {
  return String(msg || 'Database initialization error')
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DATABASE_URL]')
    .slice(0, 400);
}

export async function handler(event: Record<string, unknown>, context: Record<string, unknown>) {
  try {
    await ensureAppInitialized();
  } catch (err) {
    const safeMsg = redactConnectionSecrets((err as Error)?.message || String(err));
    console.error('[KRR GLOBAL Netlify API Init Error]:', safeMsg);
    return {
      statusCode: 503,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        error: safeMsg,
        code: 'DATABASE_UNAVAILABLE',
      }),
    };
  }

  return serverlessHandler(event, context);
}
