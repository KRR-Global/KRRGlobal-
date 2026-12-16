import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { attachErrorHandler, createExpressApp, ensureAppInitialized } from './server/app.ts';
import { db } from './server/db.ts';
import { processDueReminders } from './server/services/notificationService.ts';

async function startServer() {
  await ensureAppInitialized();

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
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production build not found.');
      }
    });
  }

  attachErrorHandler(app);

  // Automated Reminder Scheduler Interval (60s)
  const reminderTimer = setInterval(() => {
    processDueReminders().catch((err) => {
      console.error('Reminder scheduler error:', err);
    });
  }, 60_000);

  const PORT = Number(process.env.PORT || 3000);
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`KRR GLOBAL server listening on http://0.0.0.0:${PORT} (DB driver: ${db.driver})`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}; shutting down KRR GLOBAL cleanly...`);
    clearInterval(reminderTimer);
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
