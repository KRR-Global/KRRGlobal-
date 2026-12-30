import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { db } from '../db.ts';
import { DEFAULT_WHATSAPP_AI_CONFIG } from '../defaults/whatsappDefaults.ts';
import { getResolvedGeminiConfig } from './storageService.ts';

export const ALLOWED_WHATSAPP_AI_MODELS = [
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
] as const;

export type AllowedWhatsappAiModel = (typeof ALLOWED_WHATSAPP_AI_MODELS)[number];

export const ALLOWED_THINKING_LEVELS = ['minimal', 'low', 'medium', 'high'] as const;
export type AllowedThinkingLevel = (typeof ALLOWED_THINKING_LEVELS)[number];

export interface WhatsappAiConfigRow {
  id: number;
  enabled: number;
  model_name: string;
  assistant_name: string;
  assistant_description: string;
  system_instructions: string;
  default_language: string;
  response_style: string;
  response_length: string;
  thinking_level: string;
  operating_hours_enabled: number;
  operating_hours_json: string;
  welcome_message_en: string;
  welcome_message_fr: string;
  fallback_message_en: string;
  fallback_message_fr: string;
  outside_hours_message_en: string;
  outside_hours_message_fr: string;
  updated_at: string;
}

export interface OperatingHoursConfig {
  timezone: string;
  days: number[]; // 0 = Sun ... 6 = Sat
  start: string; // HH:mm
  end: string; // HH:mm
}

export function isGeminiApiKeyConfigured(): boolean {
  return getResolvedGeminiConfig().configured;
}

export function normalizeAiModel(model: string | undefined): AllowedWhatsappAiModel {
  const clean = String(model || '').trim();
  if ((ALLOWED_WHATSAPP_AI_MODELS as readonly string[]).includes(clean)) {
    return clean as AllowedWhatsappAiModel;
  }
  return 'gemini-helium';
}

export function normalizeThinkingLevel(level: string | undefined): AllowedThinkingLevel {
  const clean = String(level || '').trim().toLowerCase();
  if ((ALLOWED_THINKING_LEVELS as readonly string[]).includes(clean)) {
    return clean as AllowedThinkingLevel;
  }
  return 'minimal';
}

export function parseOperatingHours(raw: string | undefined): OperatingHoursConfig {
  const fallback: OperatingHoursConfig = {
    timezone: 'Africa/Douala',
    days: [1, 2, 3, 4, 5, 6],
    start: '07:30',
    end: '19:00',
  };
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<OperatingHoursConfig>;
    const days = Array.isArray(parsed.days)
      ? parsed.days.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : fallback.days;
    const tz = typeof parsed.timezone === 'string' && parsed.timezone.trim() ? parsed.timezone.trim() : fallback.timezone;
    const start = typeof parsed.start === 'string' && /^\d{2}:\d{2}$/.test(parsed.start) ? parsed.start : fallback.start;
    const end = typeof parsed.end === 'string' && /^\d{2}:\d{2}$/.test(parsed.end) ? parsed.end : fallback.end;
    return { timezone: tz, days: days.length > 0 ? days : fallback.days, start, end };
  } catch {
    return fallback;
  }
}

export function isWithinOperatingHours(cfg: WhatsappAiConfigRow, now = new Date()): boolean {
  if (!cfg.operating_hours_enabled) return true;
  const oh = parseOperatingHours(cfg.operating_hours_json);
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: oh.timezone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(now);
    const weekday = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value || '0');
    const minute = Number(parts.find((p) => p.type === 'minute')?.value || '0');
    const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dayIdx = dayMap[weekday] ?? now.getUTCDay();
    if (!oh.days.includes(dayIdx)) return false;

    const currentMins = (hour === 24 ? 0 : hour) * 60 + minute;
    const [sh, sm] = oh.start.split(':').map(Number);
    const [eh, em] = oh.end.split(':').map(Number);
    const startMins = sh * 60 + sm;
    const endMins = eh * 60 + em;
    if (startMins <= endMins) {
      return currentMins >= startMins && currentMins <= endMins;
    }
    return currentMins >= startMins || currentMins <= endMins;
  } catch {
    return true;
  }
}

export function detectLanguage(text: string, defaultLang: string): 'en' | 'fr' {
  if (defaultLang === 'fr') return 'fr';
  if (defaultLang === 'en') return 'en';
  const lower = ` ${text.toLowerCase()} `;
  const frHints = [
    ' bonjour ',
    ' salut ',
    ' merci ',
    ' comment ',
    ' école ',
    ' ecole ',
    ' inscription ',
    ' abonnement ',
    ' paiement ',
    ' reçu ',
    ' recu ',
    ' bulletin ',
    ' parent ',
    ' élève ',
    ' eleve ',
    ' mot de passe ',
    ' frais ',
    ' aide ',
    ' s\'il ',
    ' svp ',
    ' pour ',
    ' avec ',
    ' mon ',
    ' ma ',
    ' mes ',
    ' je ',
    ' nous ',
    ' vous ',
    ' est ',
    ' les ',
    ' des ',
    ' une ',
    ' arrêt ',
    ' arret ',
  ];
  let frScore = 0;
  for (const h of frHints) {
    if (lower.includes(h)) frScore += 1;
  }
  return frScore >= 2 || /[éèêëàâùûôîïç]/.test(lower) ? 'fr' : 'en';
}

export function userRequestsHumanSupport(text: string): boolean {
  const lower = text.toLowerCase();
  return /\b(human|agent|representative|support team|escalate|speak to someone|call me|parler à un humain|parler a un humain|conseiller|administrateur humain|assistance humaine|agent humain|réclamation|reclamation)\b/i.test(
    lower
  );
}

export async function getWhatsappAiConfig(): Promise<WhatsappAiConfigRow> {
  await db.prepare(`INSERT OR IGNORE INTO whatsapp_ai_configs (id) VALUES (1)`).run();
  const row = (await db.prepare(`SELECT * FROM whatsapp_ai_configs WHERE id = 1`).get()) as
    | WhatsappAiConfigRow
    | undefined;
  return (
    row || {
      id: 1,
      enabled: 0,
      model_name: 'gemini-helium',
      ...DEFAULT_WHATSAPP_AI_CONFIG,
      updated_at: new Date().toISOString(),
    }
  );
}

async function buildGroundedContextPrompt(params: {
  schoolId?: number | null;
  contactRole?: string;
  contactName?: string;
  userMessage: string;
}): Promise<string> {
  const lines: string[] = [];

  // 1. Official platform info (public non-secret fields only)
  try {
    const plat = (await db
      .prepare(
        `SELECT platform_name, company_legal_name, support_email, support_phone, company_address,
                default_currency, mtn_momo_enabled, orange_money_enabled, registration_enabled
         FROM saas_platform_settings WHERE id = 1`
      )
      .get()) as Record<string, unknown> | undefined;
    if (plat) {
      lines.push('=== OFFICIAL PLATFORM INFORMATION ===');
      lines.push(`Platform Name: ${plat.platform_name || 'KRR GLOBAL'}`);
      if (plat.company_legal_name) lines.push(`Organization: ${plat.company_legal_name}`);
      if (plat.support_email) lines.push(`Official Support Email: ${plat.support_email}`);
      if (plat.support_phone) lines.push(`Official Support Phone: ${plat.support_phone}`);
      if (plat.company_address) lines.push(`Address: ${plat.company_address}`);
      lines.push(`School Registration Open: ${Number(plat.registration_enabled ?? 1) === 1 ? 'Yes' : 'No'}`);
      lines.push(
        `Configured Payment Channels: ${[
          Number(plat.mtn_momo_enabled ?? 0) === 1 ? 'MTN Mobile Money' : '',
          Number(plat.orange_money_enabled ?? 0) === 1 ? 'Orange Money' : '',
        ]
          .filter(Boolean)
          .join(', ') || 'Check portal payment instructions'}`
      );
      if (plat.default_currency) lines.push(`Default Currency: ${plat.default_currency}`);
    }
  } catch {
    // non-fatal
  }

  // 2. Active subscription packages (public pricing)
  try {
    const plans = (await db
      .prepare(
        `SELECT code, name_en, name_fr, price, currency, billing_period, duration_days,
                max_students, max_staff, trial_enabled, trial_days
         FROM saas_subscription_plans WHERE is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 12`
      )
      .all()) as Array<Record<string, unknown>>;
    if (plans.length > 0) {
      lines.push('');
      lines.push('=== ACTIVE SUBSCRIPTION PACKAGES ===');
      for (const p of plans) {
        lines.push(
          `- ${p.name_en} / ${p.name_fr} (${p.code}): ${p.price} ${p.currency} / ${p.billing_period} (${p.duration_days} days), up to ${p.max_students} students & ${p.max_staff} staff${
            Number(p.trial_enabled) === 1 ? `, ${p.trial_days}-day trial` : ''
          }`
        );
      }
    }
  } catch {
    // non-fatal
  }

  // 3. Verified tenant-scoped school contact info (non-confidential only)
  if (params.schoolId) {
    try {
      const school = (await db
        .prepare(`SELECT name, slug, city, country, email, phone, is_active FROM schools WHERE id = ?`)
        .get(params.schoolId)) as Record<string, unknown> | undefined;
      if (school) {
        lines.push('');
        lines.push('=== AUTHORIZED TENANT SCHOOL CONTEXT ===');
        lines.push(`School Name: ${school.name}`);
        if (school.city || school.country) lines.push(`Location: ${[school.city, school.country].filter(Boolean).join(', ')}`);
        if (school.email) lines.push(`School Office Email: ${school.email}`);
        if (school.phone) lines.push(`School Office Phone: ${school.phone}`);
        if (params.contactRole) lines.push(`Verified Sender Role: ${params.contactRole}`);
        if (params.contactName) lines.push(`Sender Name: ${params.contactName}`);
        lines.push(
          'Reminder: Do NOT disclose confidential student grades, individual balances, payment confirmations, or credentials over WhatsApp.'
        );
      }
    } catch {
      // non-fatal
    }
  }

  // 4. Published Knowledge Base articles (keyword-prioritized, capped safely)
  try {
    const articles = (await db
      .prepare(
        `SELECT category, title_en, title_fr, content_en, content_fr, keywords, escalation_contact
         FROM whatsapp_knowledge_base
         WHERE is_published = 1
         ORDER BY sort_order ASC, id ASC
         LIMIT 40`
      )
      .all()) as Array<{
      category: string;
      title_en: string;
      title_fr: string;
      content_en: string;
      content_fr: string;
      keywords: string;
      escalation_contact: string;
    }>;

    const terms = params.userMessage
      .toLowerCase()
      .split(/[^a-z0-9àâéèêëîïôùûüç]+/)
      .filter((t) => t.length >= 3);

    const scored = articles
      .map((a) => {
        const hay = `${a.category} ${a.title_en} ${a.title_fr} ${a.keywords} ${a.content_en} ${a.content_fr}`.toLowerCase();
        let score = 0;
        for (const t of terms) {
          if (hay.includes(t)) score += 1;
        }
        return { a, score };
      })
      .sort((x, y) => y.score - x.score)
      .slice(0, 8);

    if (scored.length > 0) {
      lines.push('');
      lines.push('=== PUBLISHED KNOWLEDGE BASE ===');
      for (const { a } of scored) {
        lines.push(`[${a.category}] ${a.title_en}${a.title_fr ? ` / ${a.title_fr}` : ''}`);
        lines.push(`EN: ${a.content_en}`);
        if (a.content_fr) lines.push(`FR: ${a.content_fr}`);
        if (a.escalation_contact) lines.push(`Escalation Contact: ${a.escalation_contact}`);
      }
    }
  } catch {
    // non-fatal
  }

  return lines.join('\n');
}

function getStyleAndLengthInstruction(cfg: WhatsappAiConfigRow, lang: 'en' | 'fr'): string {
  const lengthHint =
    cfg.response_length === 'brief'
      ? 'Keep replies very brief (2-3 short sentences).'
      : cfg.response_length === 'detailed'
        ? 'Provide thorough, well-structured step-by-step guidance.'
        : 'Keep replies concise and readable for WhatsApp (3-6 short lines).';
  const styleHint =
    cfg.response_style === 'warm'
      ? 'Use a warm, welcoming, helpful tone.'
      : cfg.response_style === 'formal'
        ? 'Use a formal institutional tone.'
        : 'Use a clear, respectful, professional tone.';
  const langHint =
    cfg.default_language === 'fr'
      ? 'Respond in French.'
      : cfg.default_language === 'en'
        ? 'Respond in English.'
        : `Preferred response language based on the message: ${lang === 'fr' ? 'French' : 'English'}.`;
  return `${langHint} ${styleHint} ${lengthHint}`;
}

export function extractEscalationMarker(rawText: string): {
  cleanedText: string;
  shouldEscalate: boolean;
  reason: string;
} {
  const match = rawText.match(/\[\[ESCALATE:\s*([^\]]*)\]\]/i);
  if (!match) {
    return { cleanedText: rawText.trim(), shouldEscalate: false, reason: '' };
  }
  const cleanedText = rawText.replace(/\[\[ESCALATE:[^\]]*\]\]/gi, '').trim();
  return {
    cleanedText,
    shouldEscalate: true,
    reason: String(match[1] || 'Needs human administrator review').trim(),
  };
}

export async function testGeminiAiConnection(modelOverride?: string): Promise<{
  ok: boolean;
  status: 'OPERATIONAL' | 'NOT_CONFIGURED' | 'CONNECTION_FAILED';
  model: string;
  detail: string;
  latencyMs: number;
}> {
  const started = Date.now();
  const cfg = await getWhatsappAiConfig();
  const model = normalizeAiModel(modelOverride || cfg.model_name);
  const apiKey = getResolvedGeminiConfig().apiKey;
  if (!apiKey) {
    return {
      ok: false,
      status: 'NOT_CONFIGURED',
      model,
      detail: 'GEMINI_API_KEY is not configured in server environment variables.',
      latencyMs: Date.now() - started,
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: 20_000,
      },
    });
    const interaction = await ai.interactions.create({
      model,
      input: 'Reply with exactly: OK',
      store: false,
      generation_config: { thinking_level: 'minimal' },
    });
    const output = (interaction.output_text || '').trim();
    if (!output) {
      return {
        ok: false,
        status: 'CONNECTION_FAILED',
        model,
        detail: 'Gemini API returned an empty response.',
        latencyMs: Date.now() - started,
      };
    }
    return {
      ok: true,
      status: 'OPERATIONAL',
      model,
      detail: `Connected to ${model} via Gemini Interactions API.`,
      latencyMs: Date.now() - started,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'CONNECTION_FAILED',
      model,
      detail: (err as Error).message || 'Gemini API request failed.',
      latencyMs: Date.now() - started,
    };
  }
}

export async function generateWhatsappAiReply(params: {
  userMessage: string;
  conversationId?: number | null;
  schoolId?: number | null;
  contactRole?: string;
  contactName?: string;
  languageHint?: string;
  isPreview?: boolean;
}): Promise<{
  ok: boolean;
  reply: string;
  language: 'en' | 'fr';
  shouldEscalate: boolean;
  escalationReason: string;
  model: string;
  outsideHours?: boolean;
  error?: string;
}> {
  const cfg = await getWhatsappAiConfig();
  const lang = detectLanguage(params.userMessage, params.languageHint || cfg.default_language);
  const model = normalizeAiModel(cfg.model_name);
  const thinkingLevel = normalizeThinkingLevel(cfg.thinking_level);

  if (!params.isPreview && !isWithinOperatingHours(cfg)) {
    const msg =
      lang === 'fr'
        ? cfg.outside_hours_message_fr || DEFAULT_WHATSAPP_AI_CONFIG.outside_hours_message_fr
        : cfg.outside_hours_message_en || DEFAULT_WHATSAPP_AI_CONFIG.outside_hours_message_en;
    return {
      ok: true,
      reply: msg,
      language: lang,
      shouldEscalate: true,
      escalationReason: 'Message received outside configured AI operating hours',
      model,
      outsideHours: true,
    };
  }

  if (userRequestsHumanSupport(params.userMessage) && !params.isPreview) {
    return {
      ok: true,
      reply:
        lang === 'fr'
          ? 'Votre demande a été transmise à notre équipe d’assistance humaine. Un administrateur vous répondra dès que possible dans cette conversation.'
          : 'Your request has been escalated to our human support team. An authorized administrator will reply to you here as soon as possible.',
      language: lang,
      shouldEscalate: true,
      escalationReason: 'User requested human support',
      model,
    };
  }

  const apiKey = getResolvedGeminiConfig().apiKey;
  if (!apiKey) {
    const fallback =
      lang === 'fr'
        ? cfg.fallback_message_fr || DEFAULT_WHATSAPP_AI_CONFIG.fallback_message_fr
        : cfg.fallback_message_en || DEFAULT_WHATSAPP_AI_CONFIG.fallback_message_en;
    return {
      ok: false,
      reply: fallback,
      language: lang,
      shouldEscalate: !params.isPreview,
      escalationReason: 'GEMINI_API_KEY not configured on server',
      model,
      error: 'GEMINI_API_KEY is not configured in the server environment.',
    };
  }

  // Pull brief recent history for continuity
  let historyText = '';
  if (params.conversationId) {
    try {
      const recent = (await db
        .prepare(
          `SELECT direction, sender_kind, body_text
           FROM whatsapp_messages
           WHERE conversation_id = ? AND body_text != ''
           ORDER BY id DESC LIMIT 8`
        )
        .all(params.conversationId)) as Array<{ direction: string; sender_kind: string; body_text: string }>;
      if (recent.length > 0) {
        historyText = recent
          .reverse()
          .map((m) => `${m.direction === 'INBOUND' ? 'User' : m.sender_kind === 'HUMAN' ? 'Admin' : 'Assistant'}: ${m.body_text.slice(0, 600)}`)
          .join('\n');
      }
    } catch {
      historyText = '';
    }
  }

  const groundedContext = await buildGroundedContextPrompt({
    schoolId: params.schoolId,
    contactRole: params.contactRole,
    contactName: params.contactName,
    userMessage: params.userMessage,
  });

  const systemInstruction = [
    cfg.system_instructions?.trim() || DEFAULT_WHATSAPP_AI_CONFIG.system_instructions,
    `Assistant Name: ${cfg.assistant_name || 'KRR GLOBAL Assistant'}.`,
    getStyleAndLengthInstruction(cfg, lang),
    '',
    groundedContext,
  ].join('\n');

  const inputText = historyText
    ? `Recent conversation:\n${historyText}\n\nLatest user message:\n${params.userMessage}`
    : params.userMessage;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
        timeout: 25_000,
      },
    });
    const interaction = await ai.interactions.create({
      model,
      input: inputText,
      system_instruction: systemInstruction,
      store: false,
      generation_config: { thinking_level: thinkingLevel },
    });

    const rawText = (interaction.output_text || '').trim();
    if (!rawText) {
      throw new Error('Gemini returned an empty response.');
    }
    const extracted = extractEscalationMarker(rawText);
    return {
      ok: true,
      reply:
        extracted.cleanedText ||
        (lang === 'fr' ? cfg.fallback_message_fr : cfg.fallback_message_en),
      language: lang,
      shouldEscalate: extracted.shouldEscalate,
      escalationReason: extracted.reason,
      model,
    };
  } catch (err) {
    const fallback =
      lang === 'fr'
        ? cfg.fallback_message_fr || DEFAULT_WHATSAPP_AI_CONFIG.fallback_message_fr
        : cfg.fallback_message_en || DEFAULT_WHATSAPP_AI_CONFIG.fallback_message_en;
    return {
      ok: false,
      reply: fallback,
      language: lang,
      shouldEscalate: !params.isPreview,
      escalationReason: `AI error: ${(err as Error).message.slice(0, 120)}`,
      model,
      error: (err as Error).message || 'AI generation failed.',
    };
  }
}

export async function createSupportTicketIfOpenMissing(params: {
  conversationId: number;
  schoolId: number | null;
  contactPhone: string;
  contactName: string;
  subject: string;
  summary: string;
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
}): Promise<string> {
  const existing = (await db
    .prepare(
      `SELECT ticket_ref FROM whatsapp_support_tickets
       WHERE conversation_id = ? AND status IN ('OPEN', 'PENDING', 'IN_PROGRESS')
       ORDER BY id DESC LIMIT 1`
    )
    .get(params.conversationId)) as { ticket_ref: string } | undefined;
  if (existing) return existing.ticket_ref;

  const ref = `WA-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${Date.now().toString().slice(-4)}`;
  await db
    .prepare(
      `INSERT INTO whatsapp_support_tickets (
        ticket_ref, conversation_id, school_id, contact_phone, contact_name,
        subject, summary, status, priority
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
    )
    .run(
      ref,
      params.conversationId,
      params.schoolId,
      params.contactPhone,
      params.contactName || '',
      params.subject.slice(0, 180),
      params.summary.slice(0, 1000),
      params.priority || 'NORMAL'
    );
  return ref;
}
