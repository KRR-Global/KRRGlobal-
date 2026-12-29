import { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  Copy,
  FileText,
  KeyRound,
  LifeBuoy,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { apiJson } from '../../api';
import type { Lang } from '../../i18n';

interface SuperAdminWhatsappPanelProps {
  lang: Lang;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type WaSubTab = 'api' | 'ai' | 'templates' | 'rules' | 'kb' | 'support' | 'analytics' | 'policies';

interface PlatformConfig {
  configured: boolean;
  enabled: boolean;
  source: string;
  phone_number_id: string;
  business_account_id: string;
  meta_app_id: string;
  api_version: string;
  access_token_configured: boolean;
  access_token_masked: string;
  app_secret_configured: boolean;
  app_secret_masked: string;
  verify_token_configured: boolean;
  verify_token_masked: string;
  sender_name: string;
  business_display_name: string;
  webhook_status: string;
  connection_status: string;
  last_tested_at: string | null;
  last_webhook_at: string | null;
  last_error: string;
  retry_max_attempts: number;
  retry_interval_seconds: number;
  rate_limit_per_minute: number;
  daily_school_limit: number;
}

interface AiConfig {
  enabled: boolean;
  model_name: string;
  assistant_name: string;
  assistant_description: string;
  system_instructions: string;
  default_language: string;
  response_style: string;
  response_length: string;
  thinking_level: string;
  operating_hours_enabled: boolean;
  operating_hours: { timezone: string; days: number[]; start: string; end: string };
  welcome_message_en: string;
  welcome_message_fr: string;
  fallback_message_en: string;
  fallback_message_fr: string;
  outside_hours_message_en: string;
  outside_hours_message_fr: string;
}

interface WaTemplate {
  id: number;
  school_id: number | null;
  school_name?: string;
  name: string;
  category: string;
  language: string;
  header_text: string;
  body_text: string;
  footer_text: string;
  variables: string[];
  event_key: string;
  meta_status: string;
  is_active: boolean;
  synced_at?: string | null;
}

interface WaRule {
  id: number;
  event_key: string;
  label_en: string;
  label_fr: string;
  description: string;
  enabled: boolean;
  recipient_roles: string[];
  template_id: number | null;
}

interface WaKbArticle {
  id: number;
  category: string;
  slug: string;
  title_en: string;
  title_fr: string;
  content_en: string;
  content_fr: string;
  keywords: string;
  escalation_contact: string;
  is_published: boolean;
  sort_order: number;
}

const inputCls =
  'w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[#0F2942]/30';
const labelCls = 'block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1';
const cardCls =
  'p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4';
const btnPrimary =
  'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#163a5c] disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50';

function StatusBadge({ value }: { value: string }) {
  const v = (value || '').toUpperCase();
  const cls =
    ['OPERATIONAL', 'VERIFIED', 'APPROVED', 'SENT', 'DELIVERED', 'READ', 'RESOLVED', 'AI_ACTIVE'].includes(v)
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
      : ['FAILED', 'CONNECTION_FAILED', 'REJECTED', 'OPEN', 'URGENT'].includes(v)
        ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
        : ['PENDING', 'PENDING_HUMAN', 'AWAITING_CREDENTIALS', 'QUEUED_NO_WHATSAPP', 'SCHEDULED'].includes(v)
          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  return <span className={`inline-block font-mono text-[10px] font-bold px-2 py-0.5 rounded ${cls}`}>{v || 'UNKNOWN'}</span>;
}

export function SuperAdminWhatsappPanel({ onNotify }: SuperAdminWhatsappPanelProps) {
  const [subTab, setSubTab] = useState<WaSubTab>('api');
  const [busy, setBusy] = useState(false);

  // API Config
  const [platformCfg, setPlatformCfg] = useState<PlatformConfig | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [tokenDraft, setTokenDraft] = useState('');
  const [secretDraft, setSecretDraft] = useState('');
  const [verifyDraft, setVerifyDraft] = useState('');
  const [testPhone, setTestPhone] = useState('');
  const [testMsgText, setTestMsgText] = useState('KRR GLOBAL WhatsApp Cloud API live verification message.');

  // AI Config
  const [aiCfg, setAiCfg] = useState<AiConfig | null>(null);
  const [allowedModels, setAllowedModels] = useState<string[]>(['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
  const [previewPrompt, setPreviewPrompt] = useState('How can a new school register on KRR GLOBAL and pay via Mobile Money?');
  const [previewResult, setPreviewResult] = useState<{ ok: boolean; reply: string; shouldEscalate?: boolean; model?: string; error?: string } | null>(null);

  // Templates
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [tplDraft, setTplDraft] = useState({ name: '', category: 'UTILITY', language: 'en', header_text: '', body_text: '', footer_text: '', event_key: '' });

  // Rules
  const [rules, setRules] = useState<WaRule[]>([]);
  const [availableRoles, setAvailableRoles] = useState<Array<{ code: string; name_en: string }>>([]);

  // KB
  const [articles, setArticles] = useState<WaKbArticle[]>([]);
  const [kbEditingId, setKbEditingId] = useState<number | null>(null);
  const [kbDraft, setKbDraft] = useState({ category: 'services', title_en: '', title_fr: '', content_en: '', content_fr: '', keywords: '', escalation_contact: '', is_published: true });

  // Support & Conversations
  const [conversations, setConversations] = useState<Array<Record<string, unknown>>>([]);
  const [selectedConvId, setSelectedConvId] = useState<number | null>(null);
  const [convMessages, setConvMessages] = useState<Array<Record<string, unknown>>>([]);
  const [humanReply, setHumanReply] = useState('');
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);

  // Analytics & Logs
  const [metrics, setMetrics] = useState<Record<string, number> | null>(null);
  const [recentFailures, setRecentFailures] = useState<Array<Record<string, unknown>>>([]);
  const [messagesLog, setMessagesLog] = useState<Array<Record<string, unknown>>>([]);
  const [msgFilters, setMsgFilters] = useState({ status: '', category: '', senderKind: '', dateFrom: '', dateTo: '' });

  // Policies & Schools
  const [schoolPerms, setSchoolPerms] = useState<Array<Record<string, unknown>>>([]);
  const [consents, setConsents] = useState<Array<Record<string, unknown>>>([]);
  const [consentDraft, setConsentDraft] = useState({ phone: '', opted_in: false, reason: '' });
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);

  async function loadApiAndAi() {
    const [cfgRes, aiRes] = await Promise.all([
      apiJson<{ config: PlatformConfig; webhookUrl: string; geminiConfigured: boolean }>('/api/super-admin/whatsapp/config'),
      apiJson<{ config: AiConfig; allowedModels: string[]; geminiKeyConfigured: boolean }>('/api/super-admin/whatsapp/ai-config'),
    ]);
    setPlatformCfg(cfgRes.config);
    setWebhookUrl(cfgRes.webhookUrl);
    setGeminiConfigured(cfgRes.geminiConfigured || aiRes.geminiKeyConfigured);
    setAiCfg(aiRes.config);
    if (aiRes.allowedModels?.length) setAllowedModels(aiRes.allowedModels);
  }

  async function loadTemplates() {
    const res = await apiJson<{ templates: WaTemplate[] }>('/api/super-admin/whatsapp/templates');
    setTemplates(res.templates);
  }

  async function loadRules() {
    const res = await apiJson<{ rules: WaRule[]; availableRoles: Array<{ code: string; name_en: string }> }>('/api/super-admin/whatsapp/notification-rules');
    setRules(res.rules);
    setAvailableRoles(res.availableRoles || []);
  }

  async function loadKb() {
    const res = await apiJson<{ articles: WaKbArticle[] }>('/api/super-admin/whatsapp/knowledge-base');
    setArticles(res.articles);
  }

  async function loadSupport() {
    const [cRes, tRes] = await Promise.all([
      apiJson<{ conversations: Array<Record<string, unknown>> }>('/api/super-admin/whatsapp/conversations'),
      apiJson<{ tickets: Array<Record<string, unknown>> }>('/api/super-admin/whatsapp/tickets'),
    ]);
    setConversations(cRes.conversations);
    setTickets(tRes.tickets);
  }

  async function loadAnalytics(filters = msgFilters) {
    const qs = new URLSearchParams();
    if (filters.status) qs.set('status', filters.status);
    if (filters.category) qs.set('category', filters.category);
    if (filters.senderKind) qs.set('senderKind', filters.senderKind);
    if (filters.dateFrom) qs.set('dateFrom', filters.dateFrom);
    if (filters.dateTo) qs.set('dateTo', filters.dateTo);
    const [aRes, mRes] = await Promise.all([
      apiJson<{ metrics: Record<string, number>; recentFailures: Array<Record<string, unknown>> }>('/api/super-admin/whatsapp/analytics'),
      apiJson<{ messages: Array<Record<string, unknown>> }>(`/api/super-admin/whatsapp/messages?${qs.toString()}`),
    ]);
    setMetrics(aRes.metrics);
    setRecentFailures(aRes.recentFailures || []);
    setMessagesLog(mRes.messages || []);
  }

  async function loadPolicies() {
    const [sRes, cRes, lRes] = await Promise.all([
      apiJson<{ schools: Array<Record<string, unknown>> }>('/api/super-admin/whatsapp/schools'),
      apiJson<{ consents: Array<Record<string, unknown>> }>('/api/super-admin/whatsapp/consents'),
      apiJson<{ logs: Array<Record<string, unknown>> }>('/api/super-admin/whatsapp/audit-logs'),
    ]);
    setSchoolPerms(sRes.schools || []);
    setConsents(cRes.consents || []);
    setAuditLogs(lRes.logs || []);
  }

  useEffect(() => {
    loadApiAndAi().catch((err) => onNotify('error', (err as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (subTab === 'templates') loadTemplates().catch((err) => onNotify('error', (err as Error).message));
    if (subTab === 'rules') {
      loadRules().catch((err) => onNotify('error', (err as Error).message));
      loadTemplates().catch(() => {});
    }
    if (subTab === 'kb') loadKb().catch((err) => onNotify('error', (err as Error).message));
    if (subTab === 'support') loadSupport().catch((err) => onNotify('error', (err as Error).message));
    if (subTab === 'analytics') loadAnalytics().catch((err) => onNotify('error', (err as Error).message));
    if (subTab === 'policies') loadPolicies().catch((err) => onNotify('error', (err as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab]);

  async function openConversation(id: number) {
    setSelectedConvId(id);
    const res = await apiJson<{ messages: Array<Record<string, unknown>> }>(`/api/super-admin/whatsapp/conversations/${id}/messages`);
    setConvMessages(res.messages || []);
  }

  async function handleSavePlatformConfig() {
    if (!platformCfg) return;
    setBusy(true);
    try {
      const res = await apiJson<{ config: PlatformConfig }>('/api/super-admin/whatsapp/config', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: platformCfg.enabled,
          phone_number_id: platformCfg.phone_number_id,
          business_account_id: platformCfg.business_account_id,
          meta_app_id: platformCfg.meta_app_id,
          api_version: platformCfg.api_version,
          sender_name: platformCfg.sender_name,
          business_display_name: platformCfg.business_display_name,
          retry_max_attempts: platformCfg.retry_max_attempts,
          retry_interval_seconds: platformCfg.retry_interval_seconds,
          rate_limit_per_minute: platformCfg.rate_limit_per_minute,
          daily_school_limit: platformCfg.daily_school_limit,
          ...(tokenDraft.trim() ? { access_token: tokenDraft.trim() } : {}),
          ...(secretDraft.trim() ? { app_secret: secretDraft.trim() } : {}),
          ...(verifyDraft.trim() ? { verify_token: verifyDraft.trim() } : {}),
        }),
      });
      setPlatformCfg(res.config);
      setTokenDraft('');
      setSecretDraft('');
      setVerifyDraft('');
      onNotify('success', 'WhatsApp Business Cloud API configuration saved securely.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleTestApi() {
    setBusy(true);
    try {
      const res = await apiJson<{ result: { status: string; detail: string }; config: PlatformConfig }>('/api/super-admin/whatsapp/config/test', { method: 'POST' });
      setPlatformCfg(res.config);
      onNotify(res.result.status === 'OPERATIONAL' ? 'success' : 'error', res.result.detail);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendTestMessage() {
    if (!testPhone.trim()) {
      onNotify('error', 'Enter a recipient E.164 WhatsApp phone number.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiJson<{ message: { status: string; error_message?: string } }>('/api/super-admin/whatsapp/config/send-test', {
        method: 'POST',
        body: JSON.stringify({ toPhone: testPhone.trim(), message: testMsgText }),
      });
      const ok = res.message?.status === 'SENT';
      onNotify(
        ok ? 'success' : 'error',
        ok ? 'Test message accepted by Meta WhatsApp Cloud API.' : `Test status: ${res.message?.status} — ${res.message?.error_message || 'Check credentials.'}`
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveAiConfig() {
    if (!aiCfg) return;
    setBusy(true);
    try {
      const res = await apiJson<{ config: AiConfig }>('/api/super-admin/whatsapp/ai-config', {
        method: 'PUT',
        body: JSON.stringify(aiCfg),
      });
      setAiCfg(res.config);
      onNotify('success', 'WhatsApp AI Assistant settings saved.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleTestAi() {
    if (!aiCfg) return;
    setBusy(true);
    try {
      const res = await apiJson<{ result: { ok: boolean; detail: string } }>('/api/super-admin/whatsapp/ai-config/test', {
        method: 'POST',
        body: JSON.stringify({ model_name: aiCfg.model_name }),
      });
      onNotify(res.result.ok ? 'success' : 'error', res.result.detail);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handlePreviewAi() {
    setBusy(true);
    setPreviewResult(null);
    try {
      const res = await apiJson<{ result: { ok: boolean; reply: string; shouldEscalate?: boolean; model?: string; error?: string } }>(
        '/api/super-admin/whatsapp/ai-config/preview',
        { method: 'POST', body: JSON.stringify({ message: previewPrompt }) }
      );
      setPreviewResult(res.result);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleResetAiInstructions() {
    if (!window.confirm('Reset AI assistant system instructions back to the official KRR GLOBAL default?')) return;
    setBusy(true);
    try {
      const res = await apiJson<{ system_instructions: string }>('/api/super-admin/whatsapp/ai-config/reset-instructions', { method: 'POST' });
      setAiCfg((prev) => (prev ? { ...prev, system_instructions: res.system_instructions } : prev));
      onNotify('success', 'System instructions restored to default.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTemplate() {
    setBusy(true);
    try {
      await apiJson('/api/super-admin/whatsapp/templates', { method: 'POST', body: JSON.stringify(tplDraft) });
      setTplDraft({ name: '', category: 'UTILITY', language: 'en', header_text: '', body_text: '', footer_text: '', event_key: '' });
      await loadTemplates();
      onNotify('success', 'Local WhatsApp template created (LOCAL_ONLY until approved on Meta Business).');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncMetaTemplates() {
    setBusy(true);
    try {
      const res = await apiJson<{ result: { ok: boolean; detail: string } }>('/api/super-admin/whatsapp/templates/sync-meta', { method: 'POST' });
      await loadTemplates();
      onNotify(res.result.ok ? 'success' : 'error', res.result.detail);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRule(rule: WaRule) {
    setBusy(true);
    try {
      await apiJson(`/api/super-admin/whatsapp/notification-rules/${encodeURIComponent(rule.event_key)}`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled: rule.enabled,
          recipient_roles: rule.recipient_roles,
          template_id: rule.template_id,
        }),
      });
      onNotify('success', `Notification rule ${rule.event_key} saved.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveKb() {
    setBusy(true);
    try {
      if (kbEditingId) {
        await apiJson(`/api/super-admin/whatsapp/knowledge-base/${kbEditingId}`, {
          method: 'PUT',
          body: JSON.stringify(kbDraft),
        });
      } else {
        await apiJson('/api/super-admin/whatsapp/knowledge-base', {
          method: 'POST',
          body: JSON.stringify(kbDraft),
        });
      }
      setKbEditingId(null);
      setKbDraft({ category: 'services', title_en: '', title_fr: '', content_en: '', content_fr: '', keywords: '', escalation_contact: '', is_published: true });
      await loadKb();
      onNotify('success', 'Knowledge base article saved.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteKb(id: number) {
    if (!window.confirm('Delete this knowledge base article permanently?')) return;
    setBusy(true);
    try {
      await apiJson(`/api/super-admin/whatsapp/knowledge-base/${id}`, { method: 'DELETE' });
      await loadKb();
      onNotify('success', 'Article deleted.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const nav: Array<{ id: WaSubTab; label: string; icon: typeof Settings }> = [
    { id: 'api', label: 'Meta API & Webhook', icon: KeyRound },
    { id: 'ai', label: 'Gemini AI Assistant', icon: Bot },
    { id: 'templates', label: 'Templates', icon: FileText },
    { id: 'rules', label: 'Notification Rules', icon: ShieldCheck },
    { id: 'kb', label: 'AI Knowledge Base', icon: BookOpen },
    { id: 'support', label: 'Support & Chats', icon: LifeBuoy },
    { id: 'analytics', label: 'Analytics & Logs', icon: BarChart3 },
    { id: 'policies', label: 'Permissions & Opt-Outs', icon: Settings },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-emerald-600" />
            WhatsApp Communication &amp; AI Assistant Control Center
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Configure official Meta WhatsApp Business Cloud API credentials, Gemini AI grounding, templates, notification routing, escalations, and real delivery logs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {platformCfg && <StatusBadge value={platformCfg.connection_status} />}
          {platformCfg && <StatusBadge value={`WEBHOOK: ${platformCfg.webhook_status}`} />}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        {nav.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                active
                  ? 'bg-[#0F2942] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'api' && platformCfg && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className={cardCls}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Meta WhatsApp Cloud API Credentials</h3>
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={platformCfg.enabled}
                  onChange={(e) => setPlatformCfg({ ...platformCfg, enabled: e.target.checked })}
                />
                Enable Integration
              </label>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Phone Number ID</label>
                <input className={inputCls} value={platformCfg.phone_number_id} onChange={(e) => setPlatformCfg({ ...platformCfg, phone_number_id: e.target.value })} placeholder="e.g. 123456789012345" />
              </div>
              <div>
                <label className={labelCls}>Business Account ID (WABA)</label>
                <input className={inputCls} value={platformCfg.business_account_id} onChange={(e) => setPlatformCfg({ ...platformCfg, business_account_id: e.target.value })} placeholder="e.g. 987654321098765" />
              </div>
              <div>
                <label className={labelCls}>Meta App ID</label>
                <input className={inputCls} value={platformCfg.meta_app_id} onChange={(e) => setPlatformCfg({ ...platformCfg, meta_app_id: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Graph API Version</label>
                <input className={inputCls} value={platformCfg.api_version} onChange={(e) => setPlatformCfg({ ...platformCfg, api_version: e.target.value })} placeholder="v22.0" />
              </div>
              <div>
                <label className={labelCls}>Default Sender Name</label>
                <input className={inputCls} value={platformCfg.sender_name} onChange={(e) => setPlatformCfg({ ...platformCfg, sender_name: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Business Display Name</label>
                <input className={inputCls} value={platformCfg.business_display_name} onChange={(e) => setPlatformCfg({ ...platformCfg, business_display_name: e.target.value })} />
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <label className={labelCls}>
                  Permanent Access Token {platformCfg.access_token_configured ? `(Saved: ${platformCfg.access_token_masked})` : '(Not configured)'}
                </label>
                <input type="password" className={inputCls} value={tokenDraft} onChange={(e) => setTokenDraft(e.target.value)} placeholder="Leave blank to keep stored encrypted token" />
              </div>
              <div>
                <label className={labelCls}>
                  Meta App Secret (HMAC Webhook Verification) {platformCfg.app_secret_configured ? `(Saved: ${platformCfg.app_secret_masked})` : '(Not configured)'}
                </label>
                <input type="password" className={inputCls} value={secretDraft} onChange={(e) => setSecretDraft(e.target.value)} placeholder="Leave blank to keep stored secret" />
              </div>
              <div>
                <label className={labelCls}>
                  Webhook Verification Token {platformCfg.verify_token_configured ? `(Saved: ${platformCfg.verify_token_masked})` : '(Not configured)'}
                </label>
                <input type="password" className={inputCls} value={verifyDraft} onChange={(e) => setVerifyDraft(e.target.value)} placeholder="Random token matching Meta Webhook setup" />
              </div>
            </div>

            {platformCfg.last_error && (
              <div className="text-[11px] p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300">
                Last provider error: {platformCfg.last_error}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={handleSavePlatformConfig} className={btnPrimary}>
                <Save className="w-3.5 h-3.5" /> Save Configuration
              </button>
              <button type="button" disabled={busy} onClick={handleTestApi} className={btnSecondary}>
                <CheckCircle2 className="w-3.5 h-3.5" /> Test API Connection
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <div className={cardCls}>
              <h3 className="text-sm font-bold">Meta Webhook Endpoint</h3>
              <p className="text-xs text-slate-500">
                Register this exact HTTPS callback URL in your Meta Developer App under WhatsApp → Configuration → Webhook, subscribed to <code>messages</code>.
              </p>
              <div className="flex gap-2">
                <input readOnly className={`${inputCls} font-mono`} value={webhookUrl} />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(webhookUrl);
                    onNotify('success', 'Webhook URL copied.');
                  }}
                  className={btnSecondary}
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                  <span className="text-slate-500 block">Credential Source</span>
                  <span className="font-mono font-bold">{platformCfg.source}</span>
                </div>
                <div className="p-2 rounded bg-slate-50 dark:bg-slate-950">
                  <span className="text-slate-500 block">Last Webhook Event</span>
                  <span className="font-mono font-bold">{platformCfg.last_webhook_at ? platformCfg.last_webhook_at.slice(0, 19) : 'None received yet'}</span>
                </div>
              </div>
            </div>

            <div className={cardCls}>
              <h3 className="text-sm font-bold">Send Real Test Message</h3>
              <p className="text-xs text-slate-500">Dispatches via the official Meta Graph API (never simulated).</p>
              <div>
                <label className={labelCls}>Recipient E.164 Number</label>
                <input className={inputCls} value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="+2376XXXXXXXX" />
              </div>
              <div>
                <label className={labelCls}>Message Body</label>
                <textarea rows={2} className={inputCls} value={testMsgText} onChange={(e) => setTestMsgText(e.target.value)} />
              </div>
              <button type="button" disabled={busy} onClick={handleSendTestMessage} className={btnPrimary}>
                <Send className="w-3.5 h-3.5" /> Send Test WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'ai' && aiCfg && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className={cardCls}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Gemini WhatsApp AI Assistant</h3>
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" checked={aiCfg.enabled} onChange={(e) => setAiCfg({ ...aiCfg, enabled: e.target.checked })} />
                Activate Auto-Replies
              </label>
            </div>

            <div className={`p-2.5 rounded-lg border text-xs ${geminiConfigured ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300' : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'}`}>
              <strong>Server GEMINI_API_KEY:</strong>{' '}
              {geminiConfigured
                ? 'Configured in server environment.'
                : 'Not configured. Set GEMINI_API_KEY in your server environment / Secrets panel (kept strictly server-side for security).'}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Assistant Name</label>
                <input className={inputCls} value={aiCfg.assistant_name} onChange={(e) => setAiCfg({ ...aiCfg, assistant_name: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>Gemini Model</label>
                <select className={inputCls} value={aiCfg.model_name} onChange={(e) => setAiCfg({ ...aiCfg, model_name: e.target.value })}>
                  {allowedModels.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Default Language</label>
                <select className={inputCls} value={aiCfg.default_language} onChange={(e) => setAiCfg({ ...aiCfg, default_language: e.target.value })}>
                  <option value="auto">Auto-detect (EN / FR)</option>
                  <option value="en">English</option>
                  <option value="fr">Français</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Reasoning Level</label>
                <select className={inputCls} value={aiCfg.thinking_level} onChange={(e) => setAiCfg({ ...aiCfg, thinking_level: e.target.value })}>
                  <option value="minimal">Minimal (fastest)</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Response Style</label>
                <select className={inputCls} value={aiCfg.response_style} onChange={(e) => setAiCfg({ ...aiCfg, response_style: e.target.value })}>
                  <option value="professional">Professional</option>
                  <option value="warm">Warm &amp; Welcoming</option>
                  <option value="formal">Formal Institutional</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Response Length</label>
                <select className={inputCls} value={aiCfg.response_length} onChange={(e) => setAiCfg({ ...aiCfg, response_length: e.target.value })}>
                  <option value="brief">Brief</option>
                  <option value="concise">Concise (WhatsApp default)</option>
                  <option value="detailed">Detailed</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">System Instructions</label>
                <button type="button" onClick={handleResetAiInstructions} className="text-[11px] text-amber-700 dark:text-amber-400 inline-flex items-center gap-1 hover:underline">
                  <RotateCcw className="w-3 h-3" /> Reset default
                </button>
              </div>
              <textarea rows={6} className={inputCls} value={aiCfg.system_instructions} onChange={(e) => setAiCfg({ ...aiCfg, system_instructions: e.target.value })} />
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={handleSaveAiConfig} className={btnPrimary}>
                <Save className="w-3.5 h-3.5" /> Save AI Settings
              </button>
              <button type="button" disabled={busy} onClick={handleTestAi} className={btnSecondary}>
                <CheckCircle2 className="w-3.5 h-3.5" /> Test AI Connection
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <div className={cardCls}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Operating Hours &amp; Automated Messages</h3>
                <label className="inline-flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={aiCfg.operating_hours_enabled}
                    onChange={(e) => setAiCfg({ ...aiCfg, operating_hours_enabled: e.target.checked })}
                  />
                  Enforce Hours
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={labelCls}>Timezone</label>
                  <input className={inputCls} value={aiCfg.operating_hours?.timezone || 'Africa/Douala'} onChange={(e) => setAiCfg({ ...aiCfg, operating_hours: { ...aiCfg.operating_hours, timezone: e.target.value } })} />
                </div>
                <div>
                  <label className={labelCls}>Start (HH:mm)</label>
                  <input className={inputCls} value={aiCfg.operating_hours?.start || '07:30'} onChange={(e) => setAiCfg({ ...aiCfg, operating_hours: { ...aiCfg.operating_hours, start: e.target.value } })} />
                </div>
                <div>
                  <label className={labelCls}>End (HH:mm)</label>
                  <input className={inputCls} value={aiCfg.operating_hours?.end || '19:00'} onChange={(e) => setAiCfg({ ...aiCfg, operating_hours: { ...aiCfg.operating_hours, end: e.target.value } })} />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Welcome (EN)</label>
                  <textarea rows={2} className={inputCls} value={aiCfg.welcome_message_en} onChange={(e) => setAiCfg({ ...aiCfg, welcome_message_en: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Welcome (FR)</label>
                  <textarea rows={2} className={inputCls} value={aiCfg.welcome_message_fr} onChange={(e) => setAiCfg({ ...aiCfg, welcome_message_fr: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Fallback (EN)</label>
                  <textarea rows={2} className={inputCls} value={aiCfg.fallback_message_en} onChange={(e) => setAiCfg({ ...aiCfg, fallback_message_en: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>Fallback (FR)</label>
                  <textarea rows={2} className={inputCls} value={aiCfg.fallback_message_fr} onChange={(e) => setAiCfg({ ...aiCfg, fallback_message_fr: e.target.value })} />
                </div>
              </div>
            </div>

            <div className={cardCls}>
              <h3 className="text-sm font-bold">Preview Grounded AI Response</h3>
              <textarea rows={2} className={inputCls} value={previewPrompt} onChange={(e) => setPreviewPrompt(e.target.value)} />
              <button type="button" disabled={busy} onClick={handlePreviewAi} className={btnSecondary}>
                <Play className="w-3.5 h-3.5" /> Generate Preview
              </button>
              {previewResult && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold">{previewResult.model || aiCfg.model_name}</span>
                    {previewResult.shouldEscalate && <StatusBadge value="WOULD_ESCALATE" />}
                  </div>
                  <p className="whitespace-pre-wrap">{previewResult.reply}</p>
                  {previewResult.error && <p className="text-rose-600 text-[11px]">{previewResult.error}</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'templates' && (
        <div className="space-y-4">
          <div className={cardCls}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">Message Templates</h3>
                <p className="text-xs text-slate-500">
                  Local templates are clearly marked <code>LOCAL_ONLY</code> and never spoofed as Meta-approved. Sync with Meta Business to pull official approval statuses.
                </p>
              </div>
              <button type="button" disabled={busy} onClick={handleSyncMetaTemplates} className={btnSecondary}>
                <RefreshCw className="w-3.5 h-3.5" /> Sync Meta Templates
              </button>
            </div>
            <div className="grid md:grid-cols-3 gap-2">
              <input className={inputCls} placeholder="template_name_snake_case" value={tplDraft.name} onChange={(e) => setTplDraft({ ...tplDraft, name: e.target.value })} />
              <select className={inputCls} value={tplDraft.language} onChange={(e) => setTplDraft({ ...tplDraft, language: e.target.value })}>
                <option value="en">English (en)</option>
                <option value="fr">Français (fr)</option>
              </select>
              <input className={inputCls} placeholder="Event key (e.g. FEE_REMINDER)" value={tplDraft.event_key} onChange={(e) => setTplDraft({ ...tplDraft, event_key: e.target.value })} />
            </div>
            <textarea rows={2} className={inputCls} placeholder="Body text with {{name}}, {{school_name}}, {{amount}}, {{due_date}}..." value={tplDraft.body_text} onChange={(e) => setTplDraft({ ...tplDraft, body_text: e.target.value })} />
            <button type="button" disabled={busy} onClick={handleCreateTemplate} className={btnPrimary}>
              <Plus className="w-3.5 h-3.5" /> Add Local Template
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="p-2.5">Name</th>
                  <th className="p-2.5">Lang</th>
                  <th className="p-2.5">Event</th>
                  <th className="p-2.5">Meta Status</th>
                  <th className="p-2.5">Body</th>
                  <th className="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {templates.map((t) => (
                  <tr key={t.id}>
                    <td className="p-2.5 font-mono font-semibold">{t.name}</td>
                    <td className="p-2.5 uppercase">{t.language}</td>
                    <td className="p-2.5 font-mono text-[11px]">{t.event_key || '—'}</td>
                    <td className="p-2.5"><StatusBadge value={t.meta_status} /></td>
                    <td className="p-2.5 max-w-md truncate">{t.body_text}</td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`Delete template ${t.name}?`)) return;
                          await apiJson(`/api/super-admin/whatsapp/templates/${t.id}`, { method: 'DELETE' });
                          await loadTemplates();
                        }}
                        className="text-rose-600 hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'rules' && (
        <div className="space-y-3">
          {rules.map((rule) => (
            <div key={rule.event_key} className={cardCls}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold">{rule.label_en} <span className="text-xs font-mono text-slate-400">({rule.event_key})</span></h4>
                  <p className="text-xs text-slate-500">{rule.description}</p>
                </div>
                <div className="flex items-center gap-3">
                  <label className="text-xs font-semibold inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) =>
                        setRules((prev) => prev.map((r) => (r.event_key === rule.event_key ? { ...r, enabled: e.target.checked } : r)))
                      }
                    />
                    Enabled
                  </label>
                  <button type="button" disabled={busy} onClick={() => handleSaveRule(rule)} className={btnPrimary}>
                    <Save className="w-3 h-3" /> Save
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {availableRoles.map((role) => {
                  const checked = rule.recipient_roles.includes(role.code);
                  return (
                    <label key={role.code} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setRules((prev) =>
                            prev.map((r) => {
                              if (r.event_key !== rule.event_key) return r;
                              const nextRoles = e.target.checked
                                ? Array.from(new Set([...r.recipient_roles, role.code]))
                                : r.recipient_roles.filter((c) => c !== role.code);
                              return { ...r, recipient_roles: nextRoles };
                            })
                          );
                        }}
                      />
                      {role.name_en}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'kb' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className={cardCls}>
            <h3 className="text-sm font-bold">{kbEditingId ? 'Edit Knowledge Base Article' : 'Add Knowledge Base Article'}</h3>
            <div className="grid sm:grid-cols-2 gap-2">
              <select className={inputCls} value={kbDraft.category} onChange={(e) => setKbDraft({ ...kbDraft, category: e.target.value })}>
                <option value="services">Platform Services</option>
                <option value="onboarding">School Registration</option>
                <option value="payments">Payment Instructions</option>
                <option value="access">Dashboard &amp; Passwords</option>
                <option value="parents">Parent Help</option>
                <option value="academics">Academics &amp; Report Cards</option>
                <option value="faq">FAQ</option>
                <option value="support">Escalation &amp; Support</option>
              </select>
              <label className="inline-flex items-center gap-2 text-xs font-semibold px-2">
                <input type="checkbox" checked={kbDraft.is_published} onChange={(e) => setKbDraft({ ...kbDraft, is_published: e.target.checked })} />
                Published to AI Assistant
              </label>
            </div>
            <input className={inputCls} placeholder="English title" value={kbDraft.title_en} onChange={(e) => setKbDraft({ ...kbDraft, title_en: e.target.value })} />
            <textarea rows={3} className={inputCls} placeholder="English verified answer..." value={kbDraft.content_en} onChange={(e) => setKbDraft({ ...kbDraft, content_en: e.target.value })} />
            <input className={inputCls} placeholder="French title (optional)" value={kbDraft.title_fr} onChange={(e) => setKbDraft({ ...kbDraft, title_fr: e.target.value })} />
            <textarea rows={3} className={inputCls} placeholder="French verified answer (optional)..." value={kbDraft.content_fr} onChange={(e) => setKbDraft({ ...kbDraft, content_fr: e.target.value })} />
            <input className={inputCls} placeholder="Keywords (comma separated)" value={kbDraft.keywords} onChange={(e) => setKbDraft({ ...kbDraft, keywords: e.target.value })} />
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={handleSaveKb} className={btnPrimary}>
                <Save className="w-3.5 h-3.5" /> {kbEditingId ? 'Update Article' : 'Publish Article'}
              </button>
              {kbEditingId && (
                <button
                  type="button"
                  onClick={() => {
                    setKbEditingId(null);
                    setKbDraft({ category: 'services', title_en: '', title_fr: '', content_en: '', content_fr: '', keywords: '', escalation_contact: '', is_published: true });
                  }}
                  className={btnSecondary}
                >
                  Cancel
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {articles.map((a) => (
              <div key={a.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] uppercase text-slate-400">{a.category}</span>
                    <h4 className="font-bold">{a.title_en}</h4>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <StatusBadge value={a.is_published ? 'PUBLISHED' : 'DRAFT'} />
                    <button
                      type="button"
                      onClick={() => {
                        setKbEditingId(a.id);
                        setKbDraft({
                          category: a.category,
                          title_en: a.title_en,
                          title_fr: a.title_fr,
                          content_en: a.content_en,
                          content_fr: a.content_fr,
                          keywords: a.keywords,
                          escalation_contact: a.escalation_contact,
                          is_published: a.is_published,
                        });
                      }}
                      className="text-sky-600 hover:underline font-semibold"
                    >
                      Edit
                    </button>
                    <button type="button" onClick={() => handleDeleteKb(a.id)} className="text-rose-600 hover:underline font-semibold">
                      Delete
                    </button>
                  </div>
                </div>
                <p className="text-slate-600 dark:text-slate-400 line-clamp-2">{a.content_en}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'support' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className={cardCls}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Conversations ({conversations.length})</h3>
              <button type="button" onClick={() => loadSupport()} className={btnSecondary}>
                <RefreshCw className="w-3 h-3" /> Refresh
              </button>
            </div>
            {conversations.length === 0 ? (
              <p className="text-xs text-slate-500">No inbound WhatsApp conversations yet. Conversations appear once Meta Webhook receives messages.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {conversations.map((c) => (
                  <button
                    key={String(c.id)}
                    type="button"
                    onClick={() => openConversation(Number(c.id))}
                    className={`w-full text-left p-2.5 rounded-lg border text-xs ${selectedConvId === Number(c.id) ? 'border-[#0F2942] bg-slate-50 dark:bg-slate-800' : 'border-slate-200 dark:border-slate-800'}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{String(c.contact_name || c.contact_phone)}</span>
                      <StatusBadge value={String(c.status)} />
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{String(c.last_message || c.contact_phone)}</p>
                  </button>
                ))}
              </div>
            )}

            {selectedConvId && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiJson(`/api/super-admin/whatsapp/conversations/${selectedConvId}/takeover`, { method: 'POST' });
                      await loadSupport();
                      onNotify('success', 'Human takeover active — AI auto-replies paused.');
                    }}
                    className={btnPrimary}
                  >
                    <UserCheck className="w-3.5 h-3.5" /> Take Over (Pause AI)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiJson(`/api/super-admin/whatsapp/conversations/${selectedConvId}/release`, { method: 'POST' });
                      await loadSupport();
                      onNotify('success', 'Released conversation back to AI Assistant.');
                    }}
                    className={btnSecondary}
                  >
                    Release to AI
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 p-2 rounded bg-slate-50 dark:bg-slate-950 text-xs">
                  {convMessages.map((m) => (
                    <div key={String(m.id)} className={`p-2 rounded ${m.direction === 'INBOUND' ? 'bg-white dark:bg-slate-900' : 'bg-emerald-50 dark:bg-emerald-950/30'}`}>
                      <span className="font-mono text-[10px] text-slate-400">{String(m.sender_kind)} · {String(m.status)}</span>
                      <p>{String(m.body_text)}</p>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input className={inputCls} value={humanReply} onChange={(e) => setHumanReply(e.target.value)} placeholder="Type human administrator reply..." />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!humanReply.trim()) return;
                      await apiJson(`/api/super-admin/whatsapp/conversations/${selectedConvId}/reply`, {
                        method: 'POST',
                        body: JSON.stringify({ message: humanReply.trim() }),
                      });
                      setHumanReply('');
                      await openConversation(selectedConvId);
                      await loadSupport();
                    }}
                    className={btnPrimary}
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className={cardCls}>
            <h3 className="text-sm font-bold">Escalated Support Tickets ({tickets.length})</h3>
            {tickets.length === 0 ? (
              <p className="text-xs text-slate-500">No escalated WhatsApp support tickets recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto">
                {tickets.map((tk) => (
                  <div key={String(tk.id)} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold">{String(tk.ticket_ref)}</span>
                      <StatusBadge value={String(tk.status)} />
                    </div>
                    <p className="font-semibold">{String(tk.subject)}</p>
                    <p className="text-slate-500">{String(tk.contact_name || tk.contact_phone)} — {String(tk.summary)}</p>
                    <div className="flex gap-2">
                      {['IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={async () => {
                            await apiJson(`/api/super-admin/whatsapp/tickets/${tk.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: st }),
                            });
                            await loadSupport();
                          }}
                          className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                        >
                          Mark {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'analytics' && (
        <div className="space-y-4">
          {metrics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
              {[
                ['Total Messages', metrics.total_messages],
                ['Sent / Accepted', metrics.sent_count],
                ['Delivered', metrics.delivered_count],
                ['Read', metrics.read_count],
                ['Failed / Uncfg', metrics.failed_count],
                ['Queued / Sched', metrics.queued_count],
                ['Inbound', metrics.inbound_total],
                ['AI Replies', metrics.ai_replies],
                ['Human Replies', metrics.human_replies],
                ['Open Tickets', metrics.open_tickets],
                ['Opt-Out Contacts', metrics.opted_out_contacts],
                ['Opt-Out Skipped', metrics.opted_out_skipped],
              ].map(([label, val]) => (
                <div key={String(label)} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <div className="text-[10px] font-semibold text-slate-500">{label}</div>
                  <div className="text-lg font-bold tabular-nums">{val ?? 0}</div>
                </div>
              ))}
            </div>
          )}

          <div className={cardCls}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Message Delivery &amp; Queue Ledger</h3>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await apiJson<{ result: { processed: number; sent: number; failed: number } }>('/api/super-admin/whatsapp/queue/process', { method: 'POST' });
                    onNotify('success', `Queue pass: ${res.result.processed} processed (${res.result.sent} sent, ${res.result.failed} failed/awaiting credentials).`);
                    await loadAnalytics();
                  } finally {
                    setBusy(false);
                  }
                }}
                className={btnSecondary}
              >
                <Play className="w-3.5 h-3.5" /> Process Queue Now
              </button>
            </div>
            <div className="grid sm:grid-cols-5 gap-2">
              <select className={inputCls} value={msgFilters.status} onChange={(e) => setMsgFilters({ ...msgFilters, status: e.target.value })}>
                <option value="">All statuses</option>
                {['QUEUED', 'SCHEDULED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'QUEUED_NO_WHATSAPP', 'SKIPPED_OPT_OUT', 'CANCELLED', 'RECEIVED'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select className={inputCls} value={msgFilters.senderKind} onChange={(e) => setMsgFilters({ ...msgFilters, senderKind: e.target.value })}>
                <option value="">All senders</option>
                <option value="CAMPAIGN">Campaign</option>
                <option value="AI">AI Assistant</option>
                <option value="HUMAN">Human Agent</option>
                <option value="TEST">Test</option>
                <option value="CONTACT">Inbound Contact</option>
              </select>
              <input type="date" className={inputCls} value={msgFilters.dateFrom} onChange={(e) => setMsgFilters({ ...msgFilters, dateFrom: e.target.value })} />
              <input type="date" className={inputCls} value={msgFilters.dateTo} onChange={(e) => setMsgFilters({ ...msgFilters, dateTo: e.target.value })} />
              <button type="button" onClick={() => loadAnalytics(msgFilters)} className={btnPrimary}>Apply Filters</button>
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">Time</th>
                    <th className="py-2 pr-2">School</th>
                    <th className="py-2 pr-2">Phone</th>
                    <th className="py-2 pr-2">Type</th>
                    <th className="py-2 pr-2">Status</th>
                    <th className="py-2">Detail / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {messagesLog.length === 0 ? (
                    <tr><td colSpan={6} className="py-4 text-slate-500">No WhatsApp messages recorded yet.</td></tr>
                  ) : (
                    messagesLog.map((m) => (
                      <tr key={String(m.id)}>
                        <td className="py-1.5 pr-2 font-mono text-[11px]">{String(m.created_at || '').slice(0, 16)}</td>
                        <td className="py-1.5 pr-2">{String(m.school_name || 'Platform')}</td>
                        <td className="py-1.5 pr-2 font-mono">{String(m.recipient_phone)}</td>
                        <td className="py-1.5 pr-2 font-mono text-[11px]">{String(m.sender_kind)}</td>
                        <td className="py-1.5 pr-2"><StatusBadge value={String(m.status)} /></td>
                        <td className="py-1.5 max-w-xs truncate text-slate-500">{String(m.error_message || m.body_text)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {recentFailures.length > 0 && (
            <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/20 text-xs space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-rose-800 dark:text-rose-300">
                <XCircle className="w-3.5 h-3.5" /> Recent Delivery Failures / Pending Configuration
              </div>
              {recentFailures.slice(0, 5).map((f) => (
                <div key={String(f.id)} className="text-[11px]">
                  <span className="font-mono">{String(f.recipient_phone)}</span> [{String(f.status)}]: {String(f.error_message)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'policies' && (
        <div className="space-y-4">
          {platformCfg && (
            <div className={cardCls}>
              <h3 className="text-sm font-bold">Retry, Rate-Limit &amp; Daily Quota Policies</h3>
              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelCls}>Max Retry Attempts</label>
                  <input type="number" min={1} max={10} className={inputCls} value={platformCfg.retry_max_attempts} onChange={(e) => setPlatformCfg({ ...platformCfg, retry_max_attempts: Number(e.target.value) })} />
                </div>
                <div>
                  <label className={labelCls}>Retry Interval (sec)</label>
                  <input type="number" min={15} max={3600} className={inputCls} value={platformCfg.retry_interval_seconds} onChange={(e) => setPlatformCfg({ ...platformCfg, retry_interval_seconds: Number(e.target.value) })} />
                </div>
                <div>
                  <label className={labelCls}>Rate Limit / Min</label>
                  <input type="number" min={1} max={600} className={inputCls} value={platformCfg.rate_limit_per_minute} onChange={(e) => setPlatformCfg({ ...platformCfg, rate_limit_per_minute: Number(e.target.value) })} />
                </div>
                <div>
                  <label className={labelCls}>Default Daily School Limit</label>
                  <input type="number" min={1} max={50000} className={inputCls} value={platformCfg.daily_school_limit} onChange={(e) => setPlatformCfg({ ...platformCfg, daily_school_limit: Number(e.target.value) })} />
                </div>
              </div>
              <button type="button" disabled={busy} onClick={handleSavePlatformConfig} className={btnPrimary}>
                <Save className="w-3.5 h-3.5" /> Save Queue Policies
              </button>
            </div>
          )}

          <div className={cardCls}>
            <h3 className="text-sm font-bold">School Messaging Permissions</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">School</th>
                    <th className="py-2 pr-2">Enabled</th>
                    <th className="py-2 pr-2">Bulk Allowed</th>
                    <th className="py-2 pr-2">Daily Limit</th>
                    <th className="py-2 pr-2">Sent</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {schoolPerms.map((s) => (
                    <tr key={String(s.school_id)}>
                      <td className="py-2 pr-2 font-semibold">{String(s.name)}</td>
                      <td className="py-2 pr-2">
                        <input
                          type="checkbox"
                          checked={Number(s.enabled) === 1}
                          onChange={(e) =>
                            setSchoolPerms((prev) =>
                              prev.map((x) => (x.school_id === s.school_id ? { ...x, enabled: e.target.checked ? 1 : 0 } : x))
                            )
                          }
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          type="checkbox"
                          checked={Number(s.allow_bulk) === 1}
                          onChange={(e) =>
                            setSchoolPerms((prev) =>
                              prev.map((x) => (x.school_id === s.school_id ? { ...x, allow_bulk: e.target.checked ? 1 : 0 } : x))
                            )
                          }
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <input
                          type="number"
                          className="w-24 px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-transparent"
                          value={Number(s.daily_limit)}
                          onChange={(e) =>
                            setSchoolPerms((prev) =>
                              prev.map((x) => (x.school_id === s.school_id ? { ...x, daily_limit: Number(e.target.value) } : x))
                            )
                          }
                        />
                      </td>
                      <td className="py-2 pr-2 font-mono">{Number(s.total_outbound ?? 0)}</td>
                      <td className="py-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiJson(`/api/super-admin/whatsapp/schools/${s.school_id}`, {
                              method: 'PUT',
                              body: JSON.stringify({
                                enabled: Number(s.enabled) === 1,
                                allow_bulk: Number(s.allow_bulk) === 1,
                                daily_limit: Number(s.daily_limit),
                                sender_label: String(s.sender_label || ''),
                              }),
                            });
                            onNotify('success', `Saved messaging policy for ${String(s.name)}.`);
                          }}
                          className="text-sky-700 dark:text-sky-400 font-semibold hover:underline"
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className={cardCls}>
              <h3 className="text-sm font-bold">Consent &amp; Opt-Out Registry</h3>
              <div className="grid sm:grid-cols-3 gap-2">
                <input className={inputCls} placeholder="+2376XXXXXXXX" value={consentDraft.phone} onChange={(e) => setConsentDraft({ ...consentDraft, phone: e.target.value })} />
                <select className={inputCls} value={consentDraft.opted_in ? '1' : '0'} onChange={(e) => setConsentDraft({ ...consentDraft, opted_in: e.target.value === '1' })}>
                  <option value="0">Opt Out (Block)</option>
                  <option value="1">Opt In (Allow)</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    await apiJson('/api/super-admin/whatsapp/consents', { method: 'PUT', body: JSON.stringify(consentDraft) });
                    setConsentDraft({ phone: '', opted_in: false, reason: '' });
                    await loadPolicies();
                    onNotify('success', 'Consent status updated.');
                  }}
                  className={btnPrimary}
                >
                  Update
                </button>
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1 text-xs">
                {consents.map((c) => (
                  <div key={String(c.id)} className="flex justify-between p-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-mono">{String(c.phone_e164)}</span>
                    <StatusBadge value={Number(c.opted_in) === 1 ? 'OPTED_IN' : 'OPTED_OUT'} />
                  </div>
                ))}
              </div>
            </div>

            <div className={cardCls}>
              <h3 className="text-sm font-bold">WhatsApp Audit Logs</h3>
              <div className="max-h-56 overflow-y-auto space-y-1 text-[11px]">
                {auditLogs.length === 0 ? (
                  <p className="text-slate-500">No WhatsApp audit records yet.</p>
                ) : (
                  auditLogs.map((l) => (
                    <div key={String(l.id)} className="p-1.5 border-b border-slate-100 dark:border-slate-800">
                      <span className="font-mono font-bold">{String(l.action)}</span> · {String(l.actor_email || 'system')} · {String(l.created_at || '').slice(0, 16)}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
