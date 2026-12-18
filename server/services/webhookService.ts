import crypto from 'crypto';
import { db } from '../db.ts';
import { decryptInfraSecret, encryptInfraSecret } from '../security.ts';

export const SUPPORTED_WEBHOOK_EVENTS = [
  'admission.submitted',
  'api_key.revoked',
  'api_subscription.activated',
  'api_quota.threshold_80',
  'api_quota.exceeded',
  'webhook.test',
] as const;

export type SupportedWebhookEvent = (typeof SUPPORTED_WEBHOOK_EVENTS)[number] | '*';

export function assertSafeWebhookUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Webhook URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid webhook URL format.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Webhook URL must use HTTP or HTTPS.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '127.0.0.1' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80:')
  ) {
    throw new Error('Webhook URL cannot target localhost or private/link-local network addresses.');
  }
  return parsed.toString();
}

export function isSafeOptionalWebhookUrl(rawUrl: string): boolean {
  if (!rawUrl.trim()) return true;
  try {
    assertSafeWebhookUrl(rawUrl);
    return true;
  } catch {
    return false;
  }
}

export function encryptWebhookSecret(rawSecret: string): string {
  return encryptInfraSecret(rawSecret);
}

export function decryptWebhookSecret(encodedSecret: string): string {
  return decryptInfraSecret(encodedSecret);
}

export function signWebhookPayload(secret: string, timestampSec: number, bodyString: string): {
  hmacHex: string;
  header: string;
} {
  const signedContent = `${timestampSec}.${bodyString}`;
  const hmacHex = crypto.createHmac('sha256', secret).update(signedContent, 'utf8').digest('hex');
  return {
    hmacHex,
    header: `t=${timestampSec},v1=${hmacHex}`,
  };
}

function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return ['*'];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : ['*'];
  } catch {
    return ['*'];
  }
}

interface WebhookRow {
  id: number;
  developer_id: number;
  application_id: number | null;
  api_key_id: number | null;
  url: string;
  signing_secret_encrypted: string;
  secret_prefix: string;
  events_json: string;
  description: string;
  is_active: number;
  failure_count: number;
}

async function deliverToSingleWebhook(params: {
  webhook: WebhookRow;
  eventType: string;
  eventId: string;
  payload: Record<string, unknown>;
  deliveryRowId?: number;
  previousAttempts?: number;
}): Promise<{
  deliveryId: number;
  status: 'DELIVERED' | 'RETRY_SCHEDULED' | 'FAILED';
  httpStatus: number | null;
  signatureHeader: string;
  durationMs: number;
  errorMessage: string;
}> {
  const { webhook, eventType, eventId, payload } = params;
  const envelope = JSON.stringify({
    id: eventId,
    type: eventType,
    createdAt: new Date().toISOString(),
    data: payload,
  });

  const secret = decryptWebhookSecret(webhook.signing_secret_encrypted) || webhook.secret_prefix || 'whsec_unconfigured';
  const tsSec = Math.floor(Date.now() / 1000);
  const sig = signWebhookPayload(secret, tsSec, envelope);
  const attemptCount = (params.previousAttempts ?? 0) + 1;

  let deliveryId = params.deliveryRowId;
  if (!deliveryId) {
    const ins = await db
      .prepare(
        `INSERT INTO developer_webhook_deliveries (
          webhook_id, developer_id, event_id, event_type, payload_json, signature_header,
          status, attempt_count, max_attempts
        ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, 3)`
      )
      .run(webhook.id, webhook.developer_id, eventId, eventType, envelope, sig.header, attemptCount);
    deliveryId = Number(ins.lastInsertRowid);
  }

  // Re-validate SSRF safety right before outbound HTTP dispatch
  try {
    assertSafeWebhookUrl(webhook.url);
  } catch (err) {
    const errMsg = (err as Error).message;
    await db
      .prepare(
        `UPDATE developer_webhook_deliveries
         SET status = 'FAILED', attempt_count = ?, error_message = ?, duration_ms = 0
         WHERE id = ?`
      )
      .run(attemptCount, errMsg, deliveryId);
    return {
      deliveryId,
      status: 'FAILED',
      httpStatus: null,
      signatureHeader: sig.header,
      durationMs: 0,
      errorMessage: errMsg,
    };
  }

  const startedAt = Date.now();
  let httpStatus: number | null = null;
  let responseBody = '';
  let errorMessage = '';
  let delivered = false;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(webhook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'KRR-GLOBAL-Webhook/1.0',
        'X-KRR-Event': eventType,
        'X-KRR-Delivery': eventId,
        'X-KRR-Signature': sig.header,
      },
      body: envelope,
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    httpStatus = resp.status;
    responseBody = (await resp.text()).slice(0, 1000);
    delivered = resp.ok;
    if (!delivered) {
      errorMessage = `Endpoint returned HTTP ${resp.status}`;
    }
  } catch (err) {
    errorMessage = (err as Error).message || 'Webhook delivery request failed';
  }

  const durationMs = Math.max(1, Date.now() - startedAt);
  const nowIso = new Date().toISOString();

  if (delivered) {
    await db
      .prepare(
        `UPDATE developer_webhook_deliveries
         SET status = 'DELIVERED', http_status = ?, response_body = ?, signature_header = ?,
             attempt_count = ?, duration_ms = ?, error_message = '', delivered_at = ?, next_retry_at = NULL
         WHERE id = ?`
      )
      .run(httpStatus, responseBody, sig.header, attemptCount, durationMs, nowIso, deliveryId);

    await db
      .prepare(
        `UPDATE developer_webhooks
         SET last_status_code = ?, last_delivery_at = ?, failure_count = 0, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(httpStatus, nowIso, webhook.id);

    return {
      deliveryId,
      status: 'DELIVERED',
      httpStatus,
      signatureHeader: sig.header,
      durationMs,
      errorMessage: '',
    };
  }

  const canRetry = attemptCount < 3;
  const nextRetryIso = canRetry
    ? new Date(Date.now() + attemptCount * 5 * 60_000).toISOString()
    : null;
  const finalStatus: 'RETRY_SCHEDULED' | 'FAILED' = canRetry ? 'RETRY_SCHEDULED' : 'FAILED';

  await db
    .prepare(
      `UPDATE developer_webhook_deliveries
       SET status = ?, http_status = ?, response_body = ?, signature_header = ?,
           attempt_count = ?, duration_ms = ?, error_message = ?, next_retry_at = ?
       WHERE id = ?`
    )
    .run(finalStatus, httpStatus, responseBody, sig.header, attemptCount, durationMs, errorMessage, nextRetryIso, deliveryId);

  await db
    .prepare(
      `UPDATE developer_webhooks
       SET last_status_code = ?, last_delivery_at = ?, failure_count = failure_count + 1, updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(httpStatus, nowIso, webhook.id);

  return {
    deliveryId,
    status: finalStatus,
    httpStatus,
    signatureHeader: sig.header,
    durationMs,
    errorMessage,
  };
}

export async function dispatchWebhookEvent(
  developerId: number,
  eventType: string,
  payload: Record<string, unknown>,
  options?: { applicationId?: number | null }
): Promise<{ dispatched: number; delivered: number }> {
  const hooks = (await db
    .prepare(
      `SELECT id, developer_id, application_id, api_key_id, url, signing_secret_encrypted,
              secret_prefix, events_json, description, is_active, failure_count
       FROM developer_webhooks
       WHERE developer_id = ? AND is_active = 1`
    )
    .all(developerId)) as WebhookRow[];

  let dispatched = 0;
  let delivered = 0;

  for (const hook of hooks) {
    if (options?.applicationId && hook.application_id && hook.application_id !== options.applicationId) {
      continue;
    }
    const events = parseJsonArray(hook.events_json);
    if (!events.includes('*') && !events.includes(eventType)) {
      continue;
    }
    dispatched += 1;
    const eventId = `evt_${crypto.randomBytes(8).toString('hex')}`;
    const res = await deliverToSingleWebhook({
      webhook: hook,
      eventType,
      eventId,
      payload,
    });
    if (res.status === 'DELIVERED') {
      delivered += 1;
    }
  }

  return { dispatched, delivered };
}

export async function sendTestWebhook(
  webhookId: number,
  developerId: number,
  customEventType = 'webhook.test'
) {
  const hook = (await db
    .prepare(
      `SELECT id, developer_id, application_id, api_key_id, url, signing_secret_encrypted,
              secret_prefix, events_json, description, is_active, failure_count
       FROM developer_webhooks
       WHERE id = ? AND developer_id = ?`
    )
    .get(webhookId, developerId)) as WebhookRow | undefined;

  if (!hook) {
    throw new Error('Webhook endpoint not found.');
  }

  const eventId = `evt_test_${crypto.randomBytes(6).toString('hex')}`;
  return deliverToSingleWebhook({
    webhook: hook,
    eventType: customEventType,
    eventId,
    payload: {
      test: true,
      webhookId: hook.id,
      message: 'Signed KRR GLOBAL webhook verification payload',
      timestamp: new Date().toISOString(),
    },
  });
}

export async function processDueWebhookRetries(): Promise<{ retried: number; delivered: number }> {
  const nowIso = new Date().toISOString();
  const rows = (await db
    .prepare(
      `SELECT d.id AS delivery_id, d.event_id, d.event_type, d.payload_json, d.attempt_count,
              w.id, w.developer_id, w.application_id, w.api_key_id, w.url, w.signing_secret_encrypted,
              w.secret_prefix, w.events_json, w.description, w.is_active, w.failure_count
       FROM developer_webhook_deliveries d
       JOIN developer_webhooks w ON w.id = d.webhook_id
       WHERE d.status = 'RETRY_SCHEDULED'
         AND d.attempt_count < d.max_attempts
         AND (d.next_retry_at IS NULL OR d.next_retry_at <= ?)
         AND w.is_active = 1
       ORDER BY d.id ASC
       LIMIT 30`
    )
    .all(nowIso)) as Array<
    WebhookRow & {
      delivery_id: number;
      event_id: string;
      event_type: string;
      payload_json: string;
      attempt_count: number;
    }
  >;

  let retried = 0;
  let delivered = 0;
  for (const row of rows) {
    retried += 1;
    let data: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(row.payload_json) as { data?: Record<string, unknown> };
      data = parsed?.data || {};
    } catch {
      data = {};
    }
    const res = await deliverToSingleWebhook({
      webhook: row,
      eventType: row.event_type,
      eventId: row.event_id,
      payload: data,
      deliveryRowId: row.delivery_id,
      previousAttempts: row.attempt_count,
    });
    if (res.status === 'DELIVERED') {
      delivered += 1;
    }
  }
  return { retried, delivered };
}
