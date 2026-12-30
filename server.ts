import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { attachErrorHandler, createExpressApp, ensureAppInitialized } from './server/app.ts';
import { db } from './server/db.ts';
import { processDueReminders } from './server/services/notificationService.ts';
import { processWhatsappQueueBatch } from './server/services/whatsappService.ts';
import { attachVirtualClassroomWebSocket } from './server/services/virtualClassroomWs.ts';

async function startServer() {
  const app = createExpressApp({ attachErrorHandlerImmediately: false });

  // Vite middleware in development, static dist in production
  const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
  if (!isProd) {
    const disableHmr = process.env.DISABLE_HMR === 'true' || Boolean(process.env.K_SERVICE);
    if (disableHmr) {
      process.env.DISABLE_HMR = 'true';
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.send(`
const sheetsMap = new Map();
let lastInsertedStyle;
export class ErrorOverlay extends HTMLElement {}
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
  const search = url.includes('?') ? url.slice(url.indexOf('?') + 1).replace(/#.*$/, '') : '';
  return pathname + '?' + queryToInject + (search ? '&' + search : '') + hash;
}
export function createHotContext() {
  const data = {};
  return {
    get data() { return data; },
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
`);
      });
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, watch: null, ws: false } : {}),
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    const applyNoCacheHeaders = (res: express.Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    };
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (
            /\/(index\.html|sw\.js|registerSW\.js|workbox-[^/]+\.js|manifest\.webmanifest|site\.webmanifest)$/i.test(
              normalized
            )
          ) {
            applyNoCacheHeaders(res);
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        applyNoCacheHeaders(res);
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found.');
      }
    });
  }

  attachErrorHandler(app);

  // Bind port immediately so Cloud Run / container TCP startup probes pass right away
  const PORT = Number(process.env.PORT || 3000);
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`KRR GLOBAL server listening on http://0.0.0.0:${PORT}`);
  });
  attachVirtualClassroomWebSocket(server);

  let reminderTimer: NodeJS.Timeout | null = null;

  // Warm database initialization & start reminder scheduler without blocking port binding
  ensureAppInitialized()
    .then(() => {
      console.log(`KRR GLOBAL database initialized (DB driver: ${db.driver})`);
      reminderTimer = setInterval(() => {
        processDueReminders().catch((err) => {
          console.error('Reminder scheduler error:', err);
        });
        processWhatsappQueueBatch(20).catch((err) => {
          console.error('WhatsApp queue scheduler error:', err);
        });
      }, 60_000);
    })
    .catch((err) => {
      console.error('KRR GLOBAL database initialization error:', err);
    });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}; shutting down KRR GLOBAL cleanly...`);
    if (reminderTimer) {
      clearInterval(reminderTimer);
    }
    server.close(async () => {
      try {
        await db.close();
      } catch (err) {
        console.error('Database clean shutdown error:', err);
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start KRR GLOBAL server:', err);
  process.exit(1);
});
