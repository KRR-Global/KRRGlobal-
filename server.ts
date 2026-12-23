import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { attachErrorHandler, createExpressApp, ensureAppInitialized } from './server/app.ts';
import { db } from './server/db.ts';
import { processDueReminders } from './server/services/notificationService.ts';

async function startServer() {
  const app = createExpressApp({ attachErrorHandlerImmediately: false });

  // Vite middleware in development, static dist in production
  const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  let reminderTimer: NodeJS.Timeout | null = null;

  // Warm database initialization & start reminder scheduler without blocking port binding
  ensureAppInitialized()
    .then(() => {
      console.log(`KRR GLOBAL database initialized (DB driver: ${db.driver})`);
      reminderTimer = setInterval(() => {
        processDueReminders().catch((err) => {
          console.error('Reminder scheduler error:', err);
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
