import nodemailer from 'nodemailer';
import { db } from '../db.ts';
import { decryptInfraSecret, escapeHtml } from '../security.ts';

interface ResolvedSmtpConfig {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  senderName: string;
  source: 'ENV' | 'INFRA_SETTINGS' | 'UNCONFIGURED';
}

export async function getResolvedSmtpConfig(): Promise<ResolvedSmtpConfig> {
  const envHost = process.env.SMTP_HOST?.trim() || '';
  const envUser = process.env.SMTP_USER?.trim() || '';
  const envPass = process.env.SMTP_PASS?.trim() || '';
  const envPort = Number(process.env.SMTP_PORT || 587);
  const envSecure = process.env.SMTP_SECURE === 'true';
  const envFrom = process.env.SMTP_FROM?.trim() || '';

  let ov:
    | {
        smtp_host_override: string;
        smtp_port_override: number;
        smtp_secure_override: number;
        smtp_user_override: string;
        smtp_pass_encrypted: string;
        smtp_from_override: string;
        smtp_sender_name: string;
      }
    | undefined;

  try {
    ov = await db
      .prepare(
        `SELECT smtp_host_override, smtp_port_override, smtp_secure_override,
                smtp_user_override, smtp_pass_encrypted, smtp_from_override, smtp_sender_name
         FROM infrastructure_settings WHERE id = 1`
      )
      .get();
  } catch {
    ov = undefined;
  }

  const host = ov?.smtp_host_override?.trim() || envHost;
  const user = ov?.smtp_user_override?.trim() || envUser;
  const decryptedOvPass = ov?.smtp_pass_encrypted ? decryptInfraSecret(ov.smtp_pass_encrypted) : '';
  const pass = decryptedOvPass || envPass;
  const port = ov?.smtp_host_override?.trim() ? Number(ov.smtp_port_override || 587) : envPort;
  const secure = ov?.smtp_host_override?.trim() ? ov.smtp_secure_override === 1 : envSecure;
  const from = ov?.smtp_from_override?.trim() || envFrom || user;
  const senderName = ov?.smtp_sender_name?.trim() || 'KRR GLOBAL';

  const configured = Boolean(host && user && pass);
  const source: ResolvedSmtpConfig['source'] = !configured
    ? 'UNCONFIGURED'
    : ov?.smtp_host_override?.trim() || decryptedOvPass
      ? 'INFRA_SETTINGS'
      : 'ENV';

  return { configured, host, port, secure, user, pass, from, senderName, source };
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() && process.env.WHATSAPP_ACCESS_TOKEN?.trim());
}

function createTransporter(cfg: ResolvedSmtpConfig) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });
}

export async function testSmtpConnection(): Promise<{
  status: 'OPERATIONAL' | 'NOT_CONFIGURED' | 'CONNECTION_FAILED';
  detail: string;
  source?: string;
}> {
  const cfg = await getResolvedSmtpConfig();
  if (!cfg.configured) {
    return {
      status: 'NOT_CONFIGURED',
      detail: 'SMTP_HOST, SMTP_USER, or SMTP_PASS is not configured.',
      source: cfg.source,
    };
  }
  try {
    const transporter = createTransporter(cfg);
    await transporter.verify();
    return { status: 'OPERATIONAL', detail: `Connected to ${cfg.host}:${cfg.port}`, source: cfg.source };
  } catch (err) {
    return { status: 'CONNECTION_FAILED', detail: (err as Error).message, source: cfg.source };
  }
}

export async function testWhatsAppConnection(): Promise<{
  status: 'OPERATIONAL' | 'AWAITING_CREDENTIALS' | 'CONNECTION_FAILED';
  detail: string;
}> {
  if (!isWhatsAppConfigured()) {
    return {
      status: 'AWAITING_CREDENTIALS',
      detail: 'WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_ACCESS_TOKEN is awaiting configuration.',
    };
  }
  try {
    const ver = process.env.WHATSAPP_API_VERSION || 'v20.0';
    const resp = await fetch(
      `https://graph.facebook.com/${ver}/${process.env.WHATSAPP_PHONE_NUMBER_ID}`,
      {
        headers: { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` },
      }
    );
    if (!resp.ok) {
      const txt = await resp.text();
      return { status: 'CONNECTION_FAILED', detail: `HTTP ${resp.status}: ${txt.slice(0, 160)}` };
    }
    return { status: 'OPERATIONAL', detail: 'WhatsApp Business Cloud API phone number verified.' };
  } catch (err) {
    return { status: 'CONNECTION_FAILED', detail: (err as Error).message };
  }
}

export async function sendEmailNotification(params: {
  schoolId: number | null;
  to: string;
  subject: string;
  html: string;
  category: string;
  replyTo?: string;
}): Promise<{ sent: boolean; status: string; detail: string; emailLogId: number | null }> {
  const cfg = await getResolvedSmtpConfig();
  if (!cfg.configured) {
    const ins = await db
      .prepare(
        `INSERT INTO email_logs (school_id, recipient_email, subject, category, status, provider_response)
         VALUES (?, ?, ?, ?, 'QUEUED_NO_SMTP', 'SMTP credentials not configured in server environment.')`
      )
      .run(params.schoolId, params.to, params.subject, params.category);

    return {
      sent: false,
      status: 'QUEUED_NO_SMTP',
      detail: 'SMTP credentials not configured.',
      emailLogId: Number(ins.lastInsertRowid) || null,
    };
  }

  try {
    const safeSenderName = cfg.senderName.replace(/[\r\n"]/g, '').trim() || 'KRR GLOBAL';
    const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
    const safeReplyTo = params.replyTo
      ? params.replyTo.replace(/[\r\n]+/g, '').trim()
      : undefined;
    const transporter = createTransporter(cfg);
    const info = await transporter.sendMail({
      from: cfg.from.includes('<') ? cfg.from.replace(/[\r\n]+/g, '') : `"${safeSenderName}" <${cfg.from.replace(/[\r\n]+/g, '')}>`,
      to: params.to.replace(/[\r\n]+/g, '').trim(),
      ...(safeReplyTo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeReplyTo) ? { replyTo: safeReplyTo } : {}),
      subject: safeSubject,
      html: params.html,
    });
    const ins = await db
      .prepare(
        `INSERT INTO email_logs (school_id, recipient_email, subject, category, status, provider_response)
         VALUES (?, ?, ?, ?, 'SENT', ?)`
      )
      .run(params.schoolId, params.to, params.subject, params.category, info.messageId || 'Accepted');
    return {
      sent: true,
      status: 'SENT',
      detail: info.messageId || 'Sent',
      emailLogId: Number(ins.lastInsertRowid) || null,
    };
  } catch (err) {
    const msg = (err as Error).message;
    const ins = await db
      .prepare(
        `INSERT INTO email_logs (school_id, recipient_email, subject, category, status, provider_response)
         VALUES (?, ?, ?, ?, 'FAILED', ?)`
      )
      .run(params.schoolId, params.to, params.subject, params.category, msg);
    return {
      sent: false,
      status: 'FAILED',
      detail: msg,
      emailLogId: Number(ins.lastInsertRowid) || null,
    };
  }
}

export async function sendWhatsAppNotification(params: {
  schoolId: number | null;
  toPhone: string;
  templateName: string;
  bodyText: string;
  category: string;
}): Promise<{ sent: boolean; status: string; detail: string }> {
  const cleanPhone = params.toPhone.replace(/[^\d+]/g, '');
  if (!cleanPhone) {
    return { sent: false, status: 'FAILED', detail: 'No valid WhatsApp telephone number.' };
  }
  if (!isWhatsAppConfigured()) {
    await db
      .prepare(
        `INSERT INTO whatsapp_logs (school_id, recipient_phone, template_name, category, status, provider_response)
         VALUES (?, ?, ?, ?, 'QUEUED_NO_WHATSAPP', 'WhatsApp Cloud API credentials awaiting configuration.')`
      )
      .run(params.schoolId, cleanPhone, params.templateName, params.category);

    return {
      sent: false,
      status: 'QUEUED_NO_WHATSAPP',
      detail: 'WhatsApp credentials awaiting configuration.',
    };
  }

  try {
    const ver = process.env.WHATSAPP_API_VERSION || 'v20.0';
    const resp = await fetch(
      `https://graph.facebook.com/${ver}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: cleanPhone.replace(/^\+/, ''),
          type: 'text',
          text: { body: params.bodyText },
        }),
      }
    );
    const jsonText = await resp.text();
    if (!resp.ok) {
      await db
        .prepare(
          `INSERT INTO whatsapp_logs (school_id, recipient_phone, template_name, category, status, provider_response)
           VALUES (?, ?, ?, ?, 'FAILED', ?)`
        )
        .run(params.schoolId, cleanPhone, params.templateName, params.category, jsonText.slice(0, 400));
      return { sent: false, status: 'FAILED', detail: jsonText.slice(0, 160) };
    }
    await db
      .prepare(
        `INSERT INTO whatsapp_logs (school_id, recipient_phone, template_name, category, status, provider_response)
         VALUES (?, ?, ?, ?, 'SENT', ?)`
      )
      .run(params.schoolId, cleanPhone, params.templateName, params.category, jsonText.slice(0, 400));
    return { sent: true, status: 'SENT', detail: 'Delivered to WhatsApp Cloud API' };
  } catch (err) {
    const msg = (err as Error).message;
    await db
      .prepare(
        `INSERT INTO whatsapp_logs (school_id, recipient_phone, template_name, category, status, provider_response)
         VALUES (?, ?, ?, ?, 'FAILED', ?)`
      )
      .run(params.schoolId, cleanPhone, params.templateName, params.category, msg);
    return { sent: false, status: 'FAILED', detail: msg };
  }
}

export async function scheduleInstallmentReminders(params: {
  schoolId: number;
  planId: number;
  studentId: number;
  parentId: number;
  reminderOffsetsDays?: number[];
}): Promise<void> {
  const offsets = params.reminderOffsetsDays ?? [30, 14, 7, 3, 1, 0, -1, -7];
  const schedules = (await db
    .prepare(`SELECT id, due_date, status FROM installment_schedules WHERE plan_id = ? AND school_id = ?`)
    .all(params.planId, params.schoolId)) as Array<{ id: number; due_date: string; status: string }>;

  const insertStmt = db.prepare(
    `INSERT OR IGNORE INTO scheduled_reminders (
      school_id, installment_schedule_id, student_id, parent_id, channel, trigger_type, scheduled_for, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')`
  );

  for (const sched of schedules) {
    if (sched.status === 'PAID' || sched.status === 'WAIVED') continue;
    const dueMs = new Date(`${sched.due_date}T08:00:00Z`).getTime();
    if (Number.isNaN(dueMs)) continue;

    for (const daysBefore of offsets) {
      const targetIso = new Date(dueMs - daysBefore * 24 * 60 * 60 * 1000).toISOString();
      const triggerType =
        daysBefore > 0
          ? `BEFORE_${daysBefore}_DAYS`
          : daysBefore === 0
            ? 'DUE_TODAY'
            : `OVERDUE_${Math.abs(daysBefore)}_DAYS`;

      await insertStmt.run(
        params.schoolId,
        sched.id,
        params.studentId,
        params.parentId,
        'EMAIL',
        triggerType,
        targetIso
      );
      await insertStmt.run(
        params.schoolId,
        sched.id,
        params.studentId,
        params.parentId,
        'WHATSAPP',
        triggerType,
        targetIso
      );
    }
  }
}

export async function cancelRemindersForSchedule(installmentScheduleId: number): Promise<void> {
  await db
    .prepare(
      `UPDATE scheduled_reminders
       SET status = 'CANCELLED'
       WHERE installment_schedule_id = ? AND status IN ('SCHEDULED', 'AWAITING_CREDENTIALS')`
    )
    .run(installmentScheduleId);
}

export async function processDueReminders(): Promise<{ processed: number; sent: number; cancelled: number }> {
  const dueRows = (await db
    .prepare(
      `SELECT sr.*,
              isc.amount_due, isc.amount_paid, isc.due_date, isc.status AS sched_status,
              st.full_name AS student_name, st.student_reg_no,
              p.full_name AS parent_name, p.email AS parent_email, p.phone AS parent_phone,
              p.whatsapp_number, p.email_opt_in, p.whatsapp_opt_in,
              sc.name AS school_name, sc.currency, sc.email AS school_email, sc.phone AS school_phone
       FROM scheduled_reminders sr
       JOIN installment_schedules isc ON isc.id = sr.installment_schedule_id
       JOIN students st ON st.id = sr.student_id
       JOIN parents p ON p.id = sr.parent_id
       JOIN schools sc ON sc.id = sr.school_id
       WHERE sr.status = 'SCHEDULED' AND sr.scheduled_for <= datetime('now') AND sr.attempts < 3
       LIMIT 50`
    )
    .all()) as Array<{
    id: number;
    school_id: number;
    installment_schedule_id: number;
    channel: 'EMAIL' | 'WHATSAPP';
    trigger_type: string;
    attempts: number;
    amount_due: number;
    amount_paid: number;
    due_date: string;
    sched_status: string;
    student_name: string;
    student_reg_no: string;
    parent_name: string;
    parent_email: string;
    parent_phone: string;
    whatsapp_number: string;
    email_opt_in: number;
    whatsapp_opt_in: number;
    school_name: string;
    currency: string;
    school_email: string;
    school_phone: string;
  }>;

  let processed = 0;
  let sent = 0;
  let cancelled = 0;

  for (const row of dueRows) {
    processed++;
    const remaining = Math.max(0, row.amount_due - row.amount_paid);
    if (row.sched_status === 'PAID' || row.sched_status === 'WAIVED' || remaining <= 0) {
      await db.prepare(`UPDATE scheduled_reminders SET status = 'CANCELLED' WHERE id = ?`).run(row.id);
      cancelled++;
      continue;
    }

    const portalLink = process.env.APP_URL || '';

    if (row.channel === 'EMAIL') {
      if (!row.email_opt_in) {
        await db
          .prepare(`UPDATE scheduled_reminders SET status = 'CANCELLED', last_error = 'Parent opted out of email reminders' WHERE id = ?`)
          .run(row.id);
        cancelled++;
        continue;
      }
      const res = await sendEmailNotification({
        schoolId: row.school_id,
        to: row.parent_email,
        subject: `[${row.school_name}] School Fee Installment Reminder – ${row.student_name}`,
        category: `INSTALLMENT_${row.trigger_type}`,
        html: `
          <p>Dear ${escapeHtml(row.parent_name)},</p>
          <p>This is a scheduled reminder from <strong>${escapeHtml(row.school_name)}</strong> regarding upcoming tuition for <strong>${escapeHtml(row.student_name)}</strong> (${escapeHtml(row.student_reg_no)}).</p>
          <ul>
            <li><strong>Installment Amount Due:</strong> ${escapeHtml(remaining.toLocaleString())} ${escapeHtml(row.currency)}</li>
            <li><strong>Payment Deadline:</strong> ${escapeHtml(row.due_date)}</li>
            <li><strong>Accepted Local Methods:</strong> MTN Mobile Money / Orange Money (configured in your school portal)</li>
          </ul>
          <p>Please sign in to your KRR GLOBAL parent portal ${portalLink ? `(${escapeHtml(portalLink)}) ` : ''}to view payment instructions and upload your Mobile Money proof.</p>
          <p>School Contact: ${escapeHtml(row.school_phone)} · ${escapeHtml(row.school_email)}</p>
        `,
      });
      if (res.sent) {
        await db
          .prepare(`UPDATE scheduled_reminders SET status = 'SENT', sent_at = datetime('now'), attempts = attempts + 1 WHERE id = ?`)
          .run(row.id);
        sent++;
      } else {
        const nextStatus = res.status === 'QUEUED_NO_SMTP' ? 'AWAITING_CREDENTIALS' : row.attempts + 1 >= 3 ? 'FAILED' : 'SCHEDULED';
        await db
          .prepare(`UPDATE scheduled_reminders SET status = ?, attempts = attempts + 1, last_error = ? WHERE id = ?`)
          .run(nextStatus, res.detail, row.id);
      }
    } else {
      if (!row.whatsapp_opt_in) {
        await db
          .prepare(`UPDATE scheduled_reminders SET status = 'CANCELLED', last_error = 'Parent opted out of WhatsApp reminders' WHERE id = ?`)
          .run(row.id);
        cancelled++;
        continue;
      }
      const targetPhone = row.whatsapp_number || row.parent_phone;
      const res = await sendWhatsAppNotification({
        schoolId: row.school_id,
        toPhone: targetPhone,
        templateName: 'installment_payment_reminder',
        category: `INSTALLMENT_${row.trigger_type}`,
        bodyText: `${row.school_name}: Reminder for ${row.student_name}. Installment of ${remaining.toLocaleString()} ${row.currency} is due on ${row.due_date}. Pay via school MTN MoMo or Orange Money and upload proof in KRR GLOBAL. Contact: ${row.school_phone}.`,
      });
      if (res.sent) {
        await db
          .prepare(`UPDATE scheduled_reminders SET status = 'SENT', sent_at = datetime('now'), attempts = attempts + 1 WHERE id = ?`)
          .run(row.id);
        sent++;
      } else {
        const nextStatus = res.status === 'QUEUED_NO_WHATSAPP' ? 'AWAITING_CREDENTIALS' : row.attempts + 1 >= 3 ? 'FAILED' : 'SCHEDULED';
        await db
          .prepare(`UPDATE scheduled_reminders SET status = ?, attempts = attempts + 1, last_error = ? WHERE id = ?`)
          .run(nextStatus, res.detail, row.id);
      }
    }
  }

  return { processed, sent, cancelled };
}

function renderSubscriptionReminderTemplate(tpl: string, vars: Record<string, string>): string {
  let out = tpl || '';
  for (const [k, v] of Object.entries(vars)) {
    out = out.split(`{${k}}`).join(v);
  }
  return out;
}

export async function processSubscriptionExpiryNotifications(): Promise<{
  evaluated: number;
  sent: number;
  queued: number;
  retried: number;
  skipped: number;
}> {
  const settings = (await db
    .prepare(
      `SELECT expiry_reminder_days_json, expiry_email_subject_en, expiry_email_subject_fr,
              expiry_email_tpl_en, expiry_email_tpl_fr
       FROM saas_platform_settings WHERE id = 1`
    )
    .get()) as
    | {
        expiry_reminder_days_json?: string;
        expiry_email_subject_en?: string;
        expiry_email_subject_fr?: string;
        expiry_email_tpl_en?: string;
        expiry_email_tpl_fr?: string;
      }
    | undefined;

  let offsets = [14, 7, 3, 1, 0, -3];
  if (settings?.expiry_reminder_days_json) {
    try {
      const parsed = JSON.parse(settings.expiry_reminder_days_json);
      if (Array.isArray(parsed)) {
        const clean = parsed.map((n) => Number(n)).filter((n) => Number.isFinite(n));
        if (clean.length > 0) offsets = Array.from(new Set(clean)).sort((a, b) => b - a);
      }
    } catch {
      // use defaults
    }
  }

  const subjectEnTpl =
    settings?.expiry_email_subject_en?.trim() ||
    'Action Required: KRR GLOBAL School Subscription Notice ({schoolName})';
  const subjectFrTpl =
    settings?.expiry_email_subject_fr?.trim() ||
    "Action requise : Avis d'abonnement KRR GLOBAL ({schoolName})";
  const bodyEnTpl =
    settings?.expiry_email_tpl_en?.trim() ||
    'Hello {schoolName}, your {planName} subscription expires on {endsAt} ({statusLabel}). Submit Mobile Money renewal proof in your school portal to avoid service interruption.';
  const bodyFrTpl =
    settings?.expiry_email_tpl_fr?.trim() ||
    'Bonjour {schoolName}, votre abonnement {planName} expire le {endsAt} ({statusLabel}). Soumettez votre preuve de renouvellement Mobile Money dans votre portail établissement.';

  const subs = (await db
    .prepare(
      `SELECT ss.id AS subscription_id, ss.school_id, ss.plan_name, ss.status, ss.ends_at, ss.grace_ends_at,
              sc.name AS school_name, sc.email AS school_email, sc.default_language, sc.is_active,
              p.name_en AS plan_name_en, p.name_fr AS plan_name_fr
       FROM school_subscriptions ss
       JOIN schools sc ON sc.id = ss.school_id
       LEFT JOIN saas_subscription_plans p ON p.id = ss.plan_id
       WHERE sc.is_active = 1
         AND ss.ends_at IS NOT NULL
         AND ss.status IN ('ACTIVE', 'TRIAL', 'GRACE_PERIOD', 'EXPIRED')`
    )
    .all()) as Array<{
    subscription_id: number;
    school_id: number;
    plan_name: string;
    status: string;
    ends_at: string;
    grace_ends_at: string | null;
    school_name: string;
    school_email: string;
    default_language: string;
    is_active: number;
    plan_name_en: string | null;
    plan_name_fr: string | null;
  }>;

  let evaluated = 0;
  let sent = 0;
  let queued = 0;
  let retried = 0;
  let skipped = 0;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  for (const sub of subs) {
    evaluated += 1;
    const endsMs = Date.parse(sub.ends_at);
    if (!Number.isFinite(endsMs)) {
      skipped += 1;
      continue;
    }

    const diffDays = Math.ceil((endsMs - nowMs) / 86_400_000);
    // Match nearest offset that applies: if diffDays <= D, find the smallest offset D >= diffDays?
    // Actually trigger exact offset match OR overdue escalation (-3 triggers once when diffDays <= -3).
    const matchedOffsets = offsets.filter((d) => (d >= 0 ? diffDays <= d && diffDays >= d - 1 : diffDays <= d));
    if (matchedOffsets.length === 0) {
      continue;
    }

    const ownerUser = (await db
      .prepare(
        `SELECT email, language FROM users
         WHERE school_id = ? AND is_active = 1 AND role IN ('school_owner', 'principal', 'school_administrator')
         ORDER BY CASE role WHEN 'school_owner' THEN 0 WHEN 'principal' THEN 1 ELSE 2 END, id ASC
         LIMIT 1`
      )
      .get(sub.school_id)) as { email: string; language: string } | undefined;

    const recipientEmail = (ownerUser?.email || sub.school_email || '').trim().toLowerCase();
    if (!recipientEmail) {
      skipped += 1;
      continue;
    }

    const locale = (ownerUser?.language || sub.default_language || 'en') === 'fr' ? 'fr' : 'en';

    for (const offset of matchedOffsets) {
      const intervalKey = offset > 0 ? `EXPIRY_MINUS_${offset}D` : offset === 0 ? 'EXPIRY_DAY_0' : `EXPIRY_OVERDUE_${Math.abs(offset)}D`;
      const existing = (await db
        .prepare(
          `SELECT id, status, attempts, max_attempts, next_retry_at
           FROM subscription_notifications
           WHERE subscription_id = ? AND interval_key = ? AND channel = 'EMAIL'`
        )
        .get(sub.subscription_id, intervalKey)) as
        | { id: number; status: string; attempts: number; max_attempts: number; next_retry_at: string | null }
        | undefined;

      if (existing && existing.status === 'SENT') {
        continue;
      }
      if (existing && existing.attempts >= existing.max_attempts) {
        continue;
      }
      if (existing && existing.next_retry_at && existing.next_retry_at > nowIso) {
        continue;
      }

      const statusLabel =
        locale === 'fr'
          ? diffDays > 0
            ? `expire dans ${diffDays} jour(s)`
            : diffDays === 0
              ? "expire aujourd'hui"
              : `expiré depuis ${Math.abs(diffDays)} jour(s)`
          : diffDays > 0
            ? `expires in ${diffDays} day(s)`
            : diffDays === 0
              ? 'expires today'
              : `overdue by ${Math.abs(diffDays)} day(s)`;

      const vars = {
        schoolName: sub.school_name,
        planName:
          locale === 'fr'
            ? sub.plan_name_fr || sub.plan_name_en || sub.plan_name
            : sub.plan_name_en || sub.plan_name,
        endsAt: sub.ends_at.slice(0, 10),
        graceEndsAt: sub.grace_ends_at ? sub.grace_ends_at.slice(0, 10) : sub.ends_at.slice(0, 10),
        daysRemaining: String(diffDays),
        statusLabel,
      };

      const subject = renderSubscriptionReminderTemplate(locale === 'fr' ? subjectFrTpl : subjectEnTpl, vars);
      const bodyText = renderSubscriptionReminderTemplate(locale === 'fr' ? bodyFrTpl : bodyEnTpl, vars);

      const res = await sendEmailNotification({
        schoolId: sub.school_id,
        to: recipientEmail,
        subject,
        category: `SUBSCRIPTION_${intervalKey}`,
        html: `<p>${escapeHtml(bodyText)}</p><p style="color:#64748b;font-size:12px;">KRR GLOBAL SaaS Billing &amp; School Continuity</p>`,
      });

      const nextAttempts = (existing?.attempts ?? 0) + 1;
      const nextRetryAt =
        !res.sent && nextAttempts < 3
          ? new Date(Date.now() + nextAttempts * 6 * 60 * 60 * 1000).toISOString()
          : null;
      const nextStatus = res.sent
        ? 'SENT'
        : res.status === 'QUEUED_NO_SMTP'
          ? 'QUEUED_NO_SMTP'
          : 'FAILED';

      if (existing) {
        retried += 1;
        await db
          .prepare(
            `UPDATE subscription_notifications
             SET recipient_email = ?, locale = ?, status = ?, attempts = ?, next_retry_at = ?,
                 last_error = ?, email_log_id = ?, sent_at = CASE WHEN ? = 'SENT' THEN ? ELSE sent_at END
             WHERE id = ?`
          )
          .run(
            recipientEmail,
            locale,
            nextStatus,
            nextAttempts,
            nextRetryAt,
            res.sent ? '' : res.detail,
            res.emailLogId,
            nextStatus,
            nowIso,
            existing.id
          );
      } else {
        await db
          .prepare(
            `INSERT INTO subscription_notifications (
              subscription_id, school_id, recipient_email, interval_key, channel, locale,
              status, attempts, max_attempts, next_retry_at, last_error, email_log_id, sent_at
            ) VALUES (?, ?, ?, ?, 'EMAIL', ?, ?, 1, 3, ?, ?, ?, ?)`
          )
          .run(
            sub.subscription_id,
            sub.school_id,
            recipientEmail,
            intervalKey,
            locale,
            nextStatus,
            nextRetryAt,
            res.sent ? '' : res.detail,
            res.emailLogId,
            res.sent ? nowIso : null
          );
      }

      if (res.sent) {
        sent += 1;
      } else {
        queued += 1;
      }
    }
  }

  return { evaluated, sent, queued, retried, skipped };
}
