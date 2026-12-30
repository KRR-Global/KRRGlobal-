import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { ensureAppInitialized } from '../app.ts';
import {
  processDueReminders,
  processSubscriptionExpiryNotifications,
} from '../services/notificationService.ts';
import { processDueWebhookRetries } from '../services/webhookService.ts';
import { processWhatsappQueueBatch } from '../services/whatsappService.ts';
import { getResolvedCronConfig } from '../services/storageService.ts';

function isAuthorizedCronRequest(req: IncomingMessage): boolean {
  const secret = getResolvedCronConfig().secret;
  if (!secret) return false;
  const auth = String(req.headers['authorization'] || '');
  if (!auth.startsWith('Bearer ')) return false;
  const provided = Buffer.from(auth.slice(7).trim(), 'utf8');
  const expected = Buffer.from(secret, 'utf8');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    await ensureAppInitialized();
    if (!isAuthorizedCronRequest(req)) {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: 'Unauthorized cron invocation. CRON_SECRET Bearer token required.' }));
      return;
    }
    const summary = await processDueReminders();
    const subscriptionReminders = await processSubscriptionExpiryNotifications();
    const webhookRetries = await processDueWebhookRetries();
    const whatsappQueue = await processWhatsappQueueBatch(25);
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ok: true,
        ...summary,
        subscriptionReminders,
        webhookRetries,
        whatsappQueue,
        executedAt: new Date().toISOString(),
      })
    );
  } catch (err) {
    res.statusCode = 500;
    res.end(JSON.stringify({ ok: false, error: (err as Error).message }));
  }
}
