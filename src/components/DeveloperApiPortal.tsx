import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AppWindow,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Play,
  RefreshCw,
  RotateCw,
  Send,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
  Upload,
  Webhook,
} from 'lucide-react';
import { resolveApiUrl } from '../api';
import { getDefaultDeveloperApiCatalog } from '../defaults/publicCatalogDefaults';
import { formatMoney, Lang } from '../i18n';
import { isPlaceholderMomoNumber } from '../utils/contactHelpers';
import type {
  DeveloperAccount,
  DeveloperApiCatalog,
  DeveloperApiKey,
  DeveloperApiOrder,
  DeveloperApiPlan,
  DeveloperApiProduct,
  DeveloperApiSubscription,
  DeveloperApiUsageLog,
  DeveloperApplication,
  DeveloperWebhook,
  DeveloperWebhookDelivery,
} from '../types';

interface DeveloperApiPortalProps {
  lang: Lang;
  platformName: string;
  onBackHome: () => void;
}

type DevPortalTab = 'plans' | 'docs' | 'console';
type CodeLang = 'curl' | 'typescript' | 'php';

interface DeveloperDashboardPayload {
  developer: DeveloperAccount;
  subscriptions: DeveloperApiSubscription[];
  orders: DeveloperApiOrder[];
  apps?: DeveloperApplication[];
  webhooks?: DeveloperWebhook[];
  webhookDeliveries?: DeveloperWebhookDelivery[];
  webhookEvents?: string[];
  products?: DeveloperApiProduct[];
  keys: DeveloperApiKey[];
  recentUsage: DeveloperApiUsageLog[];
}

export function DeveloperApiPortal({ lang, platformName, onBackHome }: DeveloperApiPortalProps) {
  const [tab, setTab] = useState<DevPortalTab>('plans');
  const [catalog, setCatalog] = useState<DeveloperApiCatalog>(() =>
    getDefaultDeveloperApiCatalog(typeof window !== 'undefined' ? window.location.origin : '')
  );
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState('');

  // Developer auth token kept strictly in memory (never persisted in browser storage)
  const [devToken, setDevToken] = useState<string>('');
  const [dashboard, setDashboard] = useState<DeveloperDashboardPayload | null>(null);
  const [loadingDash, setLoadingDash] = useState(false);

  // Auth forms
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regForm, setRegForm] = useState({
    fullName: '',
    companyName: '',
    email: '',
    phone: '',
    websiteUrl: '',
    intendedUseCase: '',
    password: '',
  });

  // Checkout / Order drawer
  const [selectedPlan, setSelectedPlan] = useState<DeveloperApiPlan | null>(null);
  const [orderForm, setOrderForm] = useState({
    paymentMethod: 'MTN_MOMO' as 'MTN_MOMO' | 'ORANGE_MONEY',
    transactionRef: '',
    senderNumber: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderMsg, setOrderMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // API key creation & one-time reveal
  const [newKeySubId, setNewKeySubId] = useState<number>(0);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyEnv, setNewKeyEnv] = useState<'live' | 'test'>('live');
  const [newKeyAppId, setNewKeyAppId] = useState('');
  const [newKeySchoolId, setNewKeySchoolId] = useState('');
  const [publicSchools, setPublicSchools] = useState<Array<{ id: number; name: string; slug: string }>>([]);
  const [newKeyExpiresAt, setNewKeyExpiresAt] = useState('');
  const [newKeyScopes, setNewKeyScopes] = useState<string[]>([]);
  const [newKeyAllowedIps, setNewKeyAllowedIps] = useState('');
  const [newKeyWebhookUrl, setNewKeyWebhookUrl] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyMsg, setKeyMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [revealedKey, setRevealedKey] = useState<{
    keyName: string;
    apiKey: string;
    webhookSecret?: string;
    notice: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string>('');

  // Developer Applications state
  const [appForm, setAppForm] = useState({
    name: '',
    description: '',
    websiteUrl: '',
    callbackUrl: '',
    environment: 'live' as 'live' | 'test',
  });
  const [appBusy, setAppBusy] = useState(false);
  const [appMsg, setAppMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Webhooks & Signed Deliveries state
  const [webhookForm, setWebhookForm] = useState({
    url: '',
    description: '',
    applicationId: '',
    events: ['*'] as string[],
  });
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [webhookMsg, setWebhookMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState<{
    url: string;
    signingSecret: string;
    notice: string;
  } | null>(null);
  const [selectedWebhookId, setSelectedWebhookId] = useState<number | null>(null);
  const [selectedDeliveries, setSelectedDeliveries] = useState<DeveloperWebhookDelivery[]>([]);
  const [loadingDeliveries, setLoadingDeliveries] = useState(false);

  // Interactive Docs & Playground
  const [selectedEndpointIdx, setSelectedEndpointIdx] = useState(0);
  const [playgroundApiKey, setPlaygroundApiKey] = useState('');
  const [playgroundSlug, setPlaygroundSlug] = useState('');
  const [playgroundCode, setPlaygroundCode] = useState('');
  const [playgroundBody, setPlaygroundBody] = useState(
    JSON.stringify(
      {
        schoolSlug: 'horizon-college',
        studentFullName: 'Amina Bello',
        gender: 'Female',
        parentFullName: 'Bello Musa',
        parentEmail: 'parent@example.org',
        parentPhone: '+237670000111',
      },
      null,
      2
    )
  );
  const [playgroundBusy, setPlaygroundBusy] = useState(false);
  const [playgroundResponse, setPlaygroundResponse] = useState<{
    status: number;
    headers: Record<string, string>;
    body: string;
  } | null>(null);
  const [codeLang, setCodeLang] = useState<CodeLang>('curl');

  const [catalogNotice, setCatalogNotice] = useState('');
  const [usageLogs, setUsageLogs] = useState<Array<{
    id: number;
    endpoint: string;
    method: string;
    status_code: number;
    latency_ms: number | null;
    ip_address: string | null;
    created_at: string;
    key_prefix: string | null;
    key_label: string | null;
  }>>([]);
  const [loadingUsageLogs, setLoadingUsageLogs] = useState(false);
  const [showUsageLogs, setShowUsageLogs] = useState(false);
  const [devPwForm, setDevPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [devPwBusy, setDevPwBusy] = useState(false);
  const [devPwMsg, setDevPwMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  async function parseJsonSafe(res: Response): Promise<{ ok: boolean; status: number; data: Record<string, unknown>; isHtml: boolean }> {
    const text = await res.text();
    const trimmed = text.trim();
    const isStaticFallback =
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<!DOCTYPE') ||
      trimmed.startsWith('<html') ||
      trimmed.startsWith('<') ||
      (res.status === 404 && (trimmed.startsWith('The page could not be found') || trimmed.includes('NOT_FOUND')));
    if (isStaticFallback) {
      return {
        ok: false,
        status: res.status,
        data: {
          error:
            'Backend API is not connected on this domain. Configure your Live Domain or API Base URL in the Super Admin dashboard (or set VITE_API_BASE_URL).',
        },
        isHtml: true,
      };
    }
    try {
      const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      return { ok: res.ok, status: res.status, data: parsed, isHtml: false };
    } catch {
      return { ok: false, status: res.status, data: { error: text || `Request failed (${res.status})` }, isHtml: false };
    }
  }

  async function loadCatalog() {
    setCatalogError('');
    setCatalogNotice('');
    try {
      const res = await fetch(resolveApiUrl('/api/public/developer-api/catalog'));
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) {
        throw new Error(String(parsed.data.error || 'Failed to load API catalog'));
      }
      const liveCatalog = parsed.data as unknown as DeveloperApiCatalog;
      setCatalog((prev) => ({
        ...prev,
        ...liveCatalog,
        plans: Array.isArray(liveCatalog.plans) && liveCatalog.plans.length > 0 ? liveCatalog.plans : prev.plans,
        endpoints:
          Array.isArray(liveCatalog.endpoints) && liveCatalog.endpoints.length > 0 ? liveCatalog.endpoints : prev.endpoints,
      }));
    } catch {
      // Static-only frontend host fallback (e.g. Vercel/Netlify before VITE_API_BASE_URL is connected)
      setCatalog(getDefaultDeveloperApiCatalog(window.location.origin));
      setCatalogNotice(
        'Showing published API tier plans and OpenAPI endpoint docs. Configure your Live Domain / API Base URL in the Super Admin dashboard (or set VITE_API_BASE_URL / enable /api/* rewrites) to activate live developer signup, key generation, and playground requests.'
      );
    } finally {
      setLoadingCatalog(false);
    }
  }

  async function loadDashboard(tokenOverride?: string) {
    const activeToken = tokenOverride ?? devToken;
    if (!activeToken) return;
    setLoadingDash(true);
    try {
      const res = await fetch(resolveApiUrl('/api/developer/dashboard'), {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) {
        if (parsed.status === 401) {
          setDevToken('');
          setDashboard(null);
        }
        throw new Error(String(parsed.data.error || 'Failed to load developer console'));
      }
      const dash = parsed.data as unknown as DeveloperDashboardPayload;
      setDashboard(dash);
      const firstActiveSub = dash.subscriptions.find((s) => s.status === 'ACTIVE');
      if (firstActiveSub && !newKeySubId) {
        setNewKeySubId(firstActiveSub.id);
        setNewKeyScopes(firstActiveSub.allowed_scopes);
      }
    } catch (err) {
      setKeyMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setLoadingDash(false);
    }
  }

  useEffect(() => {
    loadCatalog();
    fetch(resolveApiUrl('/api/public/schools'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.schools)) {
          setPublicSchools(data.schools as Array<{ id: number; name: string; slug: string }>);
        }
      })
      .catch(() => {
        // ignore offline catalog host
      });
  }, []);

  async function handleCopy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(label);
      setTimeout(() => setCopiedId((curr) => (curr === label ? '' : curr)), 2000);
    } catch {
      // clipboard blocked in sandbox
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError('');
    try {
      const res = await fetch(resolveApiUrl('/api/developer/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(regForm),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Registration failed'));
      const token = String(parsed.data.token || '');
      setDevToken(token);
      await loadDashboard(token);
      if (!selectedPlan) setTab('console');
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError('');
    try {
      const res = await fetch(resolveApiUrl('/api/developer/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Sign in failed'));
      const token = String(parsed.data.token || '');
      setDevToken(token);
      await loadDashboard(token);
      if (!selectedPlan) setTab('console');
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    if (devToken) {
      try {
        await fetch(resolveApiUrl('/api/developer/logout'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${devToken}` },
        });
      } catch {
        // best-effort logout
      }
    }
    setDevToken('');
    setDashboard(null);
    setRevealedKey(null);
  }

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlan || !devToken) return;
    setOrderBusy(true);
    setOrderMsg(null);
    try {
      const fd = new FormData();
      fd.append('planId', String(selectedPlan.id));
      fd.append('paymentMethod', orderForm.paymentMethod);
      fd.append('transactionRef', orderForm.transactionRef);
      fd.append('senderNumber', orderForm.senderNumber);
      fd.append('paymentDate', orderForm.paymentDate);
      fd.append('notes', orderForm.notes);
      if (proofFile) {
        fd.append('proofFile', proofFile);
      }

      const res = await fetch(resolveApiUrl('/api/developer/orders'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${devToken}` },
        body: fd,
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Order submission failed'));

      setOrderMsg({
        type: 'success',
        text: `Order ${String(parsed.data.orderNumber || '')} submitted for verification. Once approved by Platform Admin, your API license activates automatically.`,
      });
      setOrderForm({
        paymentMethod: orderForm.paymentMethod,
        transactionRef: '',
        senderNumber: '',
        paymentDate: new Date().toISOString().slice(0, 10),
        notes: '',
      });
      setProofFile(null);
      await loadDashboard();
    } catch (err) {
      setOrderMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setOrderBusy(false);
    }
  }

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!devToken || !newKeySubId) return;
    setKeyBusy(true);
    setKeyMsg(null);
    try {
      const res = await fetch(resolveApiUrl('/api/developer/keys'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${devToken}`,
        },
        body: JSON.stringify({
          subscriptionId: newKeySubId,
          keyName: newKeyName,
          environment: newKeyEnv,
          applicationId: newKeyAppId ? Number(newKeyAppId) : undefined,
          schoolId: newKeySchoolId ? Number(newKeySchoolId) : undefined,
          expiresAt: newKeyExpiresAt ? `${newKeyExpiresAt}T23:59:59.000Z` : undefined,
          scopes: newKeyScopes,
          allowedIps: newKeyAllowedIps,
          webhookUrl: newKeyWebhookUrl,
        }),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to create API key'));

      const rawApiKey = String(parsed.data.apiKey || '');
      setRevealedKey({
        keyName: String(parsed.data.keyName || newKeyName),
        apiKey: rawApiKey,
        webhookSecret: parsed.data.webhookSecret ? String(parsed.data.webhookSecret) : undefined,
        notice: String(parsed.data.notice || ''),
      });
      setPlaygroundApiKey(rawApiKey);
      setNewKeyName('');
      setNewKeySchoolId('');
      setNewKeyExpiresAt('');
      setNewKeyAllowedIps('');
      setNewKeyWebhookUrl('');
      setKeyMsg({ type: 'success', text: `New ${newKeyEnv === 'test' ? 'Sandbox (test)' : 'Live'} API key issued.` });
      await loadDashboard();
    } catch (err) {
      setKeyMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setKeyBusy(false);
    }
  }

  async function handleCreateApp(e: React.FormEvent) {
    e.preventDefault();
    if (!devToken) return;
    setAppBusy(true);
    setAppMsg(null);
    try {
      const res = await fetch(resolveApiUrl('/api/developer/apps'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
        body: JSON.stringify(appForm),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to create application'));
      setAppForm({ name: '', description: '', websiteUrl: '', callbackUrl: '', environment: 'live' });
      setAppMsg({ type: 'success', text: 'Developer application registered.' });
      await loadDashboard();
    } catch (err) {
      setAppMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setAppBusy(false);
    }
  }

  async function handleToggleAppStatus(app: DeveloperApplication) {
    if (!devToken) return;
    setAppMsg(null);
    const nextStatus = app.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    try {
      const res = await fetch(resolveApiUrl(`/api/developer/apps/${app.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
        body: JSON.stringify({ status: nextStatus }),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to update application'));
      setAppMsg({ type: 'success', text: `Application "${app.name}" marked ${nextStatus}.` });
      await loadDashboard();
    } catch (err) {
      setAppMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    if (!devToken) return;
    setWebhookBusy(true);
    setWebhookMsg(null);
    try {
      const res = await fetch(resolveApiUrl('/api/developer/webhooks'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
        body: JSON.stringify({
          url: webhookForm.url,
          description: webhookForm.description,
          applicationId: webhookForm.applicationId ? Number(webhookForm.applicationId) : undefined,
          events: webhookForm.events.length > 0 ? webhookForm.events : ['*'],
        }),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to create webhook'));
      setRevealedWebhookSecret({
        url: webhookForm.url,
        signingSecret: String(parsed.data.signingSecret || ''),
        notice: String(parsed.data.notice || ''),
      });
      setWebhookForm({ url: '', description: '', applicationId: '', events: ['*'] });
      setWebhookMsg({ type: 'success', text: 'Signed HMAC-SHA256 webhook endpoint registered.' });
      await loadDashboard();
    } catch (err) {
      setWebhookMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setWebhookBusy(false);
    }
  }

  async function handleToggleWebhook(wh: DeveloperWebhook) {
    if (!devToken) return;
    try {
      const res = await fetch(resolveApiUrl(`/api/developer/webhooks/${wh.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
        body: JSON.stringify({ isActive: !Boolean(wh.is_active) }),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to update webhook'));
      await loadDashboard();
    } catch (err) {
      setWebhookMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleDeleteApp(appId: number) {
    if (!devToken) return;
    try {
      const res = await fetch(resolveApiUrl(`/api/developer/apps/${appId}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${devToken}` },
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to delete app'));
      await loadDashboard();
    } catch (err) {
      setWebhookMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleRotateWebhookSecret(webhookId: number) {
    if (!devToken) return;
    setWebhookMsg(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/developer/webhooks/${webhookId}/rotate-secret`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${devToken}` },
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to rotate secret'));
      const newSec = String(parsed.data.signingSecret || '');
      const whRow = dashboard?.webhooks?.find((item) => item.id === webhookId);
      if (newSec) {
        setRevealedWebhookSecret({
          url: whRow?.url || `Webhook #${webhookId}`,
          signingSecret: newSec,
          notice: String(parsed.data.notice || 'Previous signing secret is now invalid. Save your new HMAC-SHA256 secret now.'),
        });
      }
      setWebhookMsg({ type: 'success', text: 'Webhook signing secret rotated. Save your new secret shown above.' });
      await loadDashboard();
    } catch (err) {
      setWebhookMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleLoadUsageLogs() {
    if (!devToken) return;
    setShowUsageLogs(true);
    setLoadingUsageLogs(true);
    try {
      const res = await fetch(resolveApiUrl('/api/developer/usage-logs?limit=100'), {
        headers: { Authorization: `Bearer ${devToken}` },
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to load usage logs'));
      setUsageLogs(Array.isArray(parsed.data.logs) ? (parsed.data.logs as typeof usageLogs) : []);
    } catch (err) {
      setWebhookMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setLoadingUsageLogs(false);
    }
  }

  async function handleDeveloperChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!devToken) return;
    setDevPwMsg(null);
    if (devPwForm.newPassword.length < 8) {
      setDevPwMsg({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (devPwForm.newPassword !== devPwForm.confirmPassword) {
      setDevPwMsg({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    setDevPwBusy(true);
    try {
      const res = await fetch(resolveApiUrl('/api/developer/change-password'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
        body: JSON.stringify({
          currentPassword: devPwForm.currentPassword,
          newPassword: devPwForm.newPassword,
        }),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to update password'));
      setDevPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setDevPwMsg({ type: 'success', text: 'Password updated and other sessions revoked.' });
    } catch (err) {
      setDevPwMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setDevPwBusy(false);
    }
  }

  async function handleDeleteWebhook(webhookId: number) {
    if (!devToken) return;
    try {
      const res = await fetch(resolveApiUrl(`/api/developer/webhooks/${webhookId}`), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${devToken}` },
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to delete webhook'));
      if (selectedWebhookId === webhookId) {
        setSelectedWebhookId(null);
        setSelectedDeliveries([]);
      }
      setWebhookMsg({ type: 'success', text: 'Webhook endpoint removed.' });
      await loadDashboard();
    } catch (err) {
      setWebhookMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleTestWebhook(webhookId: number) {
    if (!devToken) return;
    setWebhookMsg(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/developer/webhooks/${webhookId}/test`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${devToken}` },
        body: JSON.stringify({ eventType: 'webhook.test' }),
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Webhook test delivery failed'));
      const d = parsed.data.delivery as DeveloperWebhookDelivery | undefined;
      setWebhookMsg({
        type: d?.status === 'DELIVERED' ? 'success' : 'error',
        text: `Test event signed & dispatched: ${d?.status || 'SENT'}${d?.http_status ? ` (HTTP ${d.http_status})` : ''}${d?.error_message ? ` — ${d.error_message}` : ''}`,
      });
      await loadWebhookDeliveries(webhookId);
      await loadDashboard();
    } catch (err) {
      setWebhookMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function loadWebhookDeliveries(webhookId: number) {
    if (!devToken) return;
    setSelectedWebhookId(webhookId);
    setLoadingDeliveries(true);
    try {
      const res = await fetch(resolveApiUrl(`/api/developer/webhooks/${webhookId}/deliveries`), {
        headers: { Authorization: `Bearer ${devToken}` },
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to load deliveries'));
      setSelectedDeliveries((parsed.data.deliveries as DeveloperWebhookDelivery[]) || []);
    } catch (err) {
      setWebhookMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setLoadingDeliveries(false);
    }
  }

  async function handleRotateKey(keyId: number, label: string) {
    if (!devToken) return;
    setKeyMsg(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/developer/keys/${keyId}/rotate`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${devToken}` },
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to rotate API key'));
      const rawApiKey = String(parsed.data.apiKey || '');
      setRevealedKey({
        keyName: label,
        apiKey: rawApiKey,
        notice: String(parsed.data.notice || ''),
      });
      setPlaygroundApiKey(rawApiKey);
      await loadDashboard();
    } catch (err) {
      setKeyMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleRevokeKey(keyId: number) {
    if (!devToken) return;
    setKeyMsg(null);
    try {
      const res = await fetch(resolveApiUrl(`/api/developer/keys/${keyId}/revoke`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${devToken}` },
      });
      const parsed = await parseJsonSafe(res);
      if (!parsed.ok) throw new Error(String(parsed.data.error || 'Failed to revoke API key'));
      setKeyMsg({ type: 'success', text: 'API key permanently revoked.' });
      await loadDashboard();
    } catch (err) {
      setKeyMsg({ type: 'error', text: (err as Error).message });
    }
  }

  const activeEndpoint = catalog?.endpoints[selectedEndpointIdx] || null;

  function resolvePlaygroundPath(pathTemplate: string): string {
    return pathTemplate
      .replace('{slug}', encodeURIComponent(playgroundSlug.trim() || 'school-slug'))
      .replace('{code}', encodeURIComponent(playgroundCode.trim() || 'VERIFY-CODE'));
  }

  async function handleRunPlayground() {
    if (!activeEndpoint) return;
    setPlaygroundBusy(true);
    setPlaygroundResponse(null);
    const resolvedPath = resolvePlaygroundPath(activeEndpoint.path);
    try {
      const init: RequestInit = {
        method: activeEndpoint.method,
        headers: {
          ...(playgroundApiKey.trim() ? { 'X-API-Key': playgroundApiKey.trim() } : {}),
          ...(activeEndpoint.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(activeEndpoint.method === 'POST' ? { body: playgroundBody } : {}),
      };
      const res = await fetch(resolveApiUrl(resolvedPath), init);
      const text = await res.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave plain text
      }
      const headers: Record<string, string> = {};
      ['x-ratelimit-limit', 'x-ratelimit-remaining', 'x-quota-limit', 'x-quota-remaining', 'content-type'].forEach((h) => {
        const val = res.headers.get(h);
        if (val) headers[h] = val;
      });
      setPlaygroundResponse({ status: res.status, headers, body: formatted });
      if (devToken) {
        loadDashboard();
      }
    } catch (err) {
      setPlaygroundResponse({
        status: 0,
        headers: {},
        body: JSON.stringify({ error: (err as Error).message }, null, 2),
      });
    } finally {
      setPlaygroundBusy(false);
    }
  }

  function buildCodeSnippet(): string {
    const base = catalog?.baseUrl || window.location.origin;
    const ep = activeEndpoint || { method: 'GET', path: '/api/v1/schools' };
    const resolvedPath = resolvePlaygroundPath(ep.path);
    const fullUrl = `${base}${resolvedPath}`;
    const keyPlaceholder = playgroundApiKey.trim() || 'krr_live_xxxxxxxx_xxxxxxxxxxxxxxxxxxxx';

    if (codeLang === 'curl') {
      if (ep.method === 'POST') {
        return `curl -X POST "${fullUrl}" \\\n  -H "X-API-Key: ${keyPlaceholder}" \\\n  -H "Content-Type: application/json" \\\n  -d '${playgroundBody.replace(/\s+/g, ' ')}'`;
      }
      return `curl -X GET "${fullUrl}" \\\n  -H "X-API-Key: ${keyPlaceholder}"`;
    }

    if (codeLang === 'typescript') {
      if (ep.method === 'POST') {
        return `const res = await fetch("${fullUrl}", {\n  method: "POST",\n  headers: {\n    "X-API-Key": process.env.KRR_API_KEY ?? "${keyPlaceholder}",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify(${playgroundBody}),\n});\nconst data = await res.json();\nconsole.log(res.status, data);`;
      }
      return `const res = await fetch("${fullUrl}", {\n  headers: {\n    "X-API-Key": process.env.KRR_API_KEY ?? "${keyPlaceholder}",\n  },\n});\nconst data = await res.json();\nconsole.log(res.status, res.headers.get("X-Quota-Remaining"), data);`;
    }

    // PHP
    if (ep.method === 'POST') {
      return `<?php\n$ch = curl_init("${fullUrl}");\ncurl_setopt_array($ch, [\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_POST => true,\n  CURLOPT_HTTPHEADER => [\n    "X-API-Key: ${keyPlaceholder}",\n    "Content-Type: application/json",\n  ],\n  CURLOPT_POSTFIELDS => '${playgroundBody.replace(/'/g, "\\'")}',\n]);\n$response = curl_exec($ch);\n$data = json_decode($response, true);\n?>`;
    }
    return `<?php\n$ch = curl_init("${fullUrl}");\ncurl_setopt_array($ch, [\n  CURLOPT_RETURNTRANSFER => true,\n  CURLOPT_HTTPHEADER => ["X-API-Key: ${keyPlaceholder}"],\n]);\n$response = curl_exec($ch);\n$data = json_decode($response, true);\n?>`;
  }

  const activeSub = dashboard?.subscriptions.find((s) => s.status === 'ACTIVE') || null;
  const activeKeyCount = dashboard?.keys.filter((k) => k.status === 'ACTIVE').length || 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Top Header & Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div className="space-y-2 max-w-2xl">
          <button
            type="button"
            onClick={onBackHome}
            className="text-xs font-semibold text-[#0F2942] dark:text-amber-400 hover:underline"
          >
            ← Back to {platformName} Home
          </button>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            <Code2 className="w-4 h-4" />
            <span>Commercial REST API v1 · OpenAPI 3.1</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            {platformName} Developer API Marketplace
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Purchase metered API licenses to integrate bilingual school structures, technical trades, fee schedules, programmatic student admissions, and cryptographic receipt or report card verification into your own apps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {catalog?.openApiUrl && !catalogNotice && (
            <a
              href={resolveApiUrl('/api/v1/openapi.json')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              OpenAPI 3.1 Spec
            </a>
          )}
          <button
            type="button"
            onClick={() => setTab('plans')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'plans'
                ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            API Plans &amp; Checkout
          </button>
          <button
            type="button"
            onClick={() => setTab('docs')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'docs'
                ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Docs &amp; Live Playground
          </button>
          <button
            type="button"
            onClick={() => setTab('console')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'console'
                ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {dashboard ? `Console · ${dashboard.developer.full_name.split(' ')[0]}` : 'Developer Console'}
          </button>
        </div>
      </div>

      {catalogError && (
        <div className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between">
          <span>{catalogError}</span>
          <button type="button" onClick={loadCatalog} className="text-xs font-semibold underline">
            Retry
          </button>
        </div>
      )}
      {catalogNotice && (
        <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
          {catalogNotice}
        </div>
      )}

      {/* TAB 1: COMMERCIAL API PLANS & PURCHASE FLOW */}
      {tab === 'plans' && (
        <div className="space-y-8">
          {loadingCatalog ? (
            <div className="p-10 text-center text-sm text-slate-500 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
              Loading commercial API licensing tiers...
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-6">
              {(catalog?.plans || []).map((plan) => (
                <div
                  key={plan.id}
                  className={`rounded-2xl border p-6 flex flex-col justify-between bg-white dark:bg-slate-900 ${
                    plan.is_featured
                      ? 'border-[#0F2942] dark:border-amber-500 shadow-lg'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          {plan.code}
                        </span>
                        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                          {lang === 'fr' ? plan.name_fr || plan.name_en : plan.name_en}
                        </h2>
                      </div>
                      {plan.is_featured && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          Popular
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {lang === 'fr' ? plan.description_fr || plan.description_en : plan.description_en}
                    </p>

                    <div className="mt-5 pb-4 border-b border-slate-200 dark:border-slate-800">
                      <span className="font-mono text-3xl font-bold tabular-nums text-[#0F2942] dark:text-amber-400">
                        {formatMoney(plan.price, plan.currency, lang)}
                      </span>
                      <span className="text-xs text-slate-500 ml-1.5">
                        / {plan.billing_period.toLowerCase()} ({plan.duration_days}d)
                      </span>

                      <div className="mt-3 grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                        <div>
                          <span className="block text-[10px] uppercase text-slate-500">Monthly Quota</span>
                          <span className="font-mono font-bold tabular-nums">
                            {plan.monthly_request_quota.toLocaleString()}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase text-slate-500">Rate Limit</span>
                          <span className="font-mono font-bold tabular-nums">{plan.rate_limit_per_minute}/min</span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase text-slate-500">API Keys</span>
                          <span className="font-mono font-bold tabular-nums">{plan.max_api_keys} max</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        Included Scopes ({plan.allowed_scopes.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {plan.allowed_scopes.map((sc) => (
                          <code
                            key={sc}
                            className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                          >
                            {sc}
                          </code>
                        ))}
                      </div>
                    </div>

                    <ul className="mt-4 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                      {plan.features.map((feat, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlan(plan);
                      setOrderMsg(null);
                    }}
                    className={`mt-6 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors ${
                      plan.is_featured
                        ? 'bg-[#0F2942] text-white hover:bg-[#163A5C] dark:bg-amber-600 dark:hover:bg-amber-500'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    Buy {plan.name_en} License
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Published API Products Catalog */}
          {catalog?.products && catalog.products.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  API Product Suite
                </span>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                  Published KRR GLOBAL API Products
                </h2>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                {catalog.products.map((prod) => (
                  <div
                    key={prod.code}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'fr' ? prod.name_fr || prod.name_en : prod.name_en}
                      </h3>
                      <code className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                        {prod.required_scope}
                      </code>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {lang === 'fr' ? prod.description_fr || prod.description_en : prod.description_en}
                    </p>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {prod.endpoints.map((ep, i) => (
                        <code key={i} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {typeof ep === 'string' ? ep : `${ep.method} ${ep.path}`}
                        </code>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Published API Products Catalog */}
          {catalog?.products && catalog.products.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  API Product Suite
                </span>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                  Published KRR GLOBAL API Products
                </h2>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                {catalog.products.map((prod) => (
                  <div
                    key={prod.code}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'fr' ? prod.name_fr || prod.name_en : prod.name_en}
                      </h3>
                      <code className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                        {prod.required_scope}
                      </code>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      {lang === 'fr' ? prod.description_fr || prod.description_en : prod.description_en}
                    </p>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {prod.endpoints.map((ep, i) => (
                        <code key={i} className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {typeof ep === 'string' ? ep : `${ep.method} ${ep.path}`}
                        </code>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Purchase Checkout Panel */}
          {selectedPlan && (
            <div className="rounded-2xl border border-[#0F2942] dark:border-amber-500 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    Commercial API License Checkout
                  </span>
                  <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedPlan.name_en} — {formatMoney(selectedPlan.price, selectedPlan.currency, lang)} /{' '}
                    {selectedPlan.billing_period.toLowerCase()}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPlan(null)}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Close Checkout
                </button>
              </div>

              {!devToken ? (
                <div className="grid md:grid-cols-12 gap-6 items-start">
                  <div className="md:col-span-5 space-y-3 text-xs text-slate-600 dark:text-slate-300">
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">
                      Step 1: Developer Account Required
                    </p>
                    <p className="leading-relaxed">
                      Create or sign in to your developer account first so your purchased license and issued API keys remain tied to your organization.
                    </p>
                    <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1 font-mono">
                      <div>Quota: {selectedPlan.monthly_request_quota.toLocaleString()} req/mo</div>
                      <div>Throttle: {selectedPlan.rate_limit_per_minute} req/min</div>
                      <div>Keys: Up to {selectedPlan.max_api_keys} active keys</div>
                    </div>
                  </div>
                  <div className="md:col-span-7">
                    <DeveloperAuthBox
                      authMode={authMode}
                      setAuthMode={setAuthMode}
                      authBusy={authBusy}
                      authError={authError}
                      loginEmail={loginEmail}
                      setLoginEmail={setLoginEmail}
                      loginPassword={loginPassword}
                      setLoginPassword={setLoginPassword}
                      regForm={regForm}
                      setRegForm={setRegForm}
                      onLogin={handleLogin}
                      onRegister={handleRegister}
                    />
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitOrder} className="grid md:grid-cols-12 gap-6 text-sm">
                  <div className="md:col-span-5 space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Official Mobile Money Payment Accounts
                    </p>
                    {catalog?.paymentChannels.mtn_momo_enabled && (
                      <div className="p-4 rounded-xl border border-yellow-300 dark:border-yellow-700 bg-yellow-50/70 dark:bg-yellow-950/20 text-xs space-y-1">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5" />
                          MTN Mobile Money
                        </div>
                        {isPlaceholderMomoNumber(catalog.paymentChannels.mtn_momo_number) ? (
                          <div className="text-amber-800 dark:text-amber-300">
                            Contact {catalog.paymentChannels.support_email} for the live MTN MoMo account number.
                          </div>
                        ) : (
                          <div className="font-mono font-bold text-sm">{catalog.paymentChannels.mtn_momo_number}</div>
                        )}
                        <div className="text-slate-600 dark:text-slate-300">
                          {catalog.paymentChannels.mtn_momo_account_name}
                        </div>
                        {catalog.paymentChannels.mtn_momo_instructions && (
                          <div className="text-slate-500 pt-1">{catalog.paymentChannels.mtn_momo_instructions}</div>
                        )}
                      </div>
                    )}
                    {catalog?.paymentChannels.orange_money_enabled && (
                      <div className="p-4 rounded-xl border border-orange-300 dark:border-orange-700 bg-orange-50/70 dark:bg-orange-950/20 text-xs space-y-1">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5" />
                          Orange Money
                        </div>
                        {isPlaceholderMomoNumber(catalog.paymentChannels.orange_money_number) ? (
                          <div className="text-amber-800 dark:text-amber-300">
                            Contact {catalog.paymentChannels.support_email} for the live Orange Money account number.
                          </div>
                        ) : (
                          <div className="font-mono font-bold text-sm">{catalog.paymentChannels.orange_money_number}</div>
                        )}
                        <div className="text-slate-600 dark:text-slate-300">
                          {catalog.paymentChannels.orange_money_account_name}
                        </div>
                        {catalog.paymentChannels.orange_money_instructions && (
                          <div className="text-slate-500 pt-1">{catalog.paymentChannels.orange_money_instructions}</div>
                        )}
                      </div>
                    )}
                    <p className="text-xs text-slate-500">
                      Signed in as <strong className="text-slate-800 dark:text-slate-200">{dashboard?.developer.email}</strong>
                    </p>
                  </div>

                  <div className="md:col-span-7 space-y-3 text-xs">
                    {orderMsg && (
                      <div
                        className={`p-3 rounded-lg border font-medium ${
                          orderMsg.type === 'success'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                        }`}
                      >
                        {orderMsg.text}
                      </div>
                    )}

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold mb-1">Payment Channel *</label>
                        <select
                          value={orderForm.paymentMethod}
                          onChange={(e) =>
                            setOrderForm({ ...orderForm, paymentMethod: e.target.value as 'MTN_MOMO' | 'ORANGE_MONEY' })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="MTN_MOMO">MTN Mobile Money</option>
                          <option value="ORANGE_MONEY">Orange Money</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Transaction Reference ID *</label>
                        <input
                          required
                          placeholder="e.g. MP261212.1408.C91234"
                          value={orderForm.transactionRef}
                          onChange={(e) => setOrderForm({ ...orderForm, transactionRef: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold mb-1">Sender Mobile Number</label>
                        <input
                          placeholder="+237 6XX XXX XXX"
                          value={orderForm.senderNumber}
                          onChange={(e) => setOrderForm({ ...orderForm, senderNumber: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Payment Date</label>
                        <input
                          type="date"
                          value={orderForm.paymentDate}
                          onChange={(e) => setOrderForm({ ...orderForm, paymentDate: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold mb-1">Payment Confirmation Screenshot / PDF</label>
                      <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 cursor-pointer hover:border-slate-400">
                        <Upload className="w-4 h-4 text-slate-500" />
                        <span className="truncate">{proofFile ? proofFile.name : 'Choose JPG, PNG, WebP, or PDF proof...'}</span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.pdf"
                          className="hidden"
                          onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>

                    <div>
                      <label className="block font-semibold mb-1">Billing Notes (optional)</label>
                      <input
                        placeholder="Project name or target school integration note"
                        value={orderForm.notes}
                        onChange={(e) => setOrderForm({ ...orderForm, notes: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setTab('console')}
                        className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                      >
                        Go to Console
                      </button>
                      <button
                        type="submit"
                        disabled={orderBusy}
                        className="px-5 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold hover:bg-[#163A5C] disabled:opacity-50"
                      >
                        {orderBusy ? 'Submitting...' : `Submit Payment Proof (${formatMoney(selectedPlan.price, selectedPlan.currency, lang)})`}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INTERACTIVE API DOCS & LIVE PLAYGROUND */}
      {tab === 'docs' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Endpoint Directory */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            <div className="p-4 bg-slate-50 dark:bg-slate-950 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                REST v1 Endpoints
              </span>
              <span className="font-mono text-[11px] text-slate-500">X-API-Key Auth</span>
            </div>
            {(catalog?.endpoints || []).map((ep, idx) => {
              const active = selectedEndpointIdx === idx;
              return (
                <button
                  key={`${ep.method}-${ep.path}`}
                  type="button"
                  onClick={() => {
                    setSelectedEndpointIdx(idx);
                    setPlaygroundResponse(null);
                  }}
                  className={`w-full text-left p-3.5 transition-colors space-y-1 ${
                    active ? 'bg-slate-100 dark:bg-slate-800/80' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded ${
                        ep.method === 'POST'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                      }`}
                    >
                      {ep.method}
                    </span>
                    <code className="font-mono text-[11px] text-slate-500">{ep.scope}</code>
                  </div>
                  <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white break-all">{ep.path}</div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">{ep.summary}</p>
                </button>
              );
            })}
          </div>

          {/* Interactive Playground + Code Snippets */}
          <div className="lg:col-span-8 space-y-5">
            {activeEndpoint && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#0F2942] text-white dark:bg-amber-600">
                        {activeEndpoint.method}
                      </span>
                      <code className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {activeEndpoint.path}
                      </code>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{activeEndpoint.summary}</p>
                  </div>
                  <code className="text-xs font-mono px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                    Required scope: {activeEndpoint.scope}
                  </code>
                </div>

                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold mb-1">X-API-Key Header</label>
                    <input
                      placeholder="krr_live_xxxxxxxx_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                      value={playgroundApiKey}
                      onChange={(e) => setPlaygroundApiKey(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  {activeEndpoint.path.includes('{slug}') && (
                    <div>
                      <label className="block font-semibold mb-1">Path Parameter: slug</label>
                      <input
                        placeholder="e.g. horizon-bilingual-college"
                        value={playgroundSlug}
                        onChange={(e) => setPlaygroundSlug(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                  )}
                  {activeEndpoint.path.includes('{code}') && (
                    <div>
                      <label className="block font-semibold mb-1">Path Parameter: code</label>
                      <input
                        placeholder="e.g. RCP-1-2026-XXXXXX"
                        value={playgroundCode}
                        onChange={(e) => setPlaygroundCode(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                  )}
                </div>

                {activeEndpoint.method === 'POST' && (
                  <div className="text-xs">
                    <label className="block font-semibold mb-1">JSON Request Body</label>
                    <textarea
                      rows={7}
                      value={playgroundBody}
                      onChange={(e) => setPlaygroundBody(e.target.value)}
                      className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-950 text-slate-100 font-mono text-xs"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-[11px] text-slate-500 break-all">
                    Target: {resolvePlaygroundPath(activeEndpoint.path)}
                  </span>
                  <button
                    type="button"
                    disabled={playgroundBusy}
                    onClick={handleRunPlayground}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold hover:bg-[#163A5C] disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {playgroundBusy ? 'Sending...' : 'Send Live Request'}
                  </button>
                </div>

                {playgroundResponse && (
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-mono font-bold px-2 py-0.5 rounded ${
                          playgroundResponse.status >= 200 && playgroundResponse.status < 300
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                        }`}
                      >
                        HTTP {playgroundResponse.status}
                      </span>
                      <div className="flex flex-wrap gap-3 font-mono text-[11px] text-slate-500">
                        {playgroundResponse.headers['x-ratelimit-remaining'] !== undefined && (
                          <span>
                            Rate: {playgroundResponse.headers['x-ratelimit-remaining']}/
                            {playgroundResponse.headers['x-ratelimit-limit']}
                          </span>
                        )}
                        {playgroundResponse.headers['x-quota-remaining'] !== undefined && (
                          <span>
                            Quota: {playgroundResponse.headers['x-quota-remaining']}/
                            {playgroundResponse.headers['x-quota-limit']}
                          </span>
                        )}
                      </div>
                    </div>
                    <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto max-h-72">
                      {playgroundResponse.body}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {/* Ready-to-Paste SDK Examples */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                  <Terminal className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                  <span>Integration Code Example</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs">
                  {(['curl', 'typescript', 'php'] as CodeLang[]).map((cl) => (
                    <button
                      key={cl}
                      type="button"
                      onClick={() => setCodeLang(cl)}
                      className={`px-2.5 py-1 rounded font-mono font-semibold uppercase text-[11px] ${
                        codeLang === cl
                          ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                          : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {cl}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleCopy('snippet', buildCodeSnippet())}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                  >
                    {copiedId === 'snippet' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>
              </div>
              <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto">
                {buildCodeSnippet()}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DEVELOPER CONSOLE */}
      {tab === 'console' && (
        <div className="space-y-6">
          {!devToken || !dashboard ? (
            <div className="max-w-xl mx-auto">
              <DeveloperAuthBox
                authMode={authMode}
                setAuthMode={setAuthMode}
                authBusy={authBusy}
                authError={authError}
                loginEmail={loginEmail}
                setLoginEmail={setLoginEmail}
                loginPassword={loginPassword}
                setLoginPassword={setLoginPassword}
                regForm={regForm}
                setRegForm={setRegForm}
                onLogin={handleLogin}
                onRegister={handleRegister}
              />
            </div>
          ) : (
            <>
              {/* Console Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {dashboard.developer.full_name}
                    {dashboard.developer.company_name ? ` · ${dashboard.developer.company_name}` : ''}
                  </p>
                  <p className="font-mono text-xs text-slate-500">{dashboard.developer.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadDashboard()}
                    disabled={loadingDash}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingDash ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-xs text-slate-500">Active License</span>
                  <p className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {activeSub ? activeSub.plan_name : 'No Active Plan'}
                  </p>
                  <span className="font-mono text-[11px] text-slate-500">
                    {activeSub ? `Expires ${activeSub.expires_at.slice(0, 10)}` : 'Purchase a plan to issue keys'}
                  </span>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-xs text-slate-500">Monthly Quota Used</span>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums">
                    {activeSub
                      ? `${activeSub.requests_used_month.toLocaleString()} / ${activeSub.monthly_request_quota.toLocaleString()}`
                      : '0 / 0'}
                  </p>
                  <span className="text-[11px] text-slate-500">Resets every 30-day cycle</span>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-xs text-slate-500">Burst Rate Cap</span>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums">
                    {activeSub ? `${activeSub.rate_limit_per_minute} req/min` : '—'}
                  </p>
                  <span className="text-[11px] text-slate-500">Shared across subscription keys</span>
                </div>
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <span className="text-xs text-slate-500">Active API Keys</span>
                  <p className="mt-1 font-mono text-xl font-bold tabular-nums">
                    {activeKeyCount} / {activeSub ? activeSub.max_api_keys : 0}
                  </p>
                  <span className="text-[11px] text-slate-500">{dashboard.orders.length} total orders</span>
                </div>
              </div>

              {/* One-time Raw API Key Display Banner */}
              {revealedKey && (
                <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 p-5 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        Save Your New Secret Key ({revealedKey.keyName})
                      </p>
                      <p className="text-xs text-emerald-800 dark:text-emerald-200">{revealedKey.notice}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRevealedKey(null)}
                      className="text-xs font-semibold px-2.5 py-1 rounded border border-emerald-400 text-emerald-900 dark:text-emerald-200"
                    >
                      Dismiss
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 bg-slate-950 text-emerald-300 px-3 py-2.5 rounded-lg font-mono text-xs">
                    <span className="break-all flex-1">{revealedKey.apiKey}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('rawKey', revealedKey.apiKey)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white font-sans font-semibold shrink-0"
                    >
                      {copiedId === 'rawKey' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy Key
                    </button>
                  </div>
                  {revealedKey.webhookSecret && (
                    <div className="text-xs font-mono text-emerald-900 dark:text-emerald-200">
                      Webhook signing secret: <strong>{revealedKey.webhookSecret}</strong>
                    </div>
                  )}
                </div>
              )}

              {keyMsg && (
                <div
                  className={`p-3 rounded-lg border text-xs font-medium ${
                    keyMsg.type === 'success'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                  }`}
                >
                  {keyMsg.text}
                </div>
              )}

              {/* API Key Creation Form */}
              {activeSub ? (
                <form
                  onSubmit={handleCreateKey}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                      Issue New Commercial API Key
                    </h3>
                    <span className="font-mono text-[11px] text-slate-500">Plan: {activeSub.plan_name}</span>
                  </div>

                  <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Key Label *</label>
                      <input
                        required
                        placeholder="e.g. Production Admissions Sync"
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Environment</label>
                      <select
                        value={newKeyEnv}
                        onChange={(e) => setNewKeyEnv(e.target.value === 'test' ? 'test' : 'live')}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      >
                        <option value="live">Live (krr_live_...)</option>
                        <option value="test">Sandbox (krr_test_...)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Developer App (optional)</label>
                      <select
                        value={newKeyAppId}
                        onChange={(e) => setNewKeyAppId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="">Account-wide key</option>
                        {(dashboard.apps || []).map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.environment})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Key Expiration (optional)</label>
                      <input
                        type="date"
                        value={newKeyExpiresAt}
                        onChange={(e) => setNewKeyExpiresAt(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">
                        Allowed IPs {activeSub.allow_ip_allowlist ? '(optional)' : '(Pro/Enterprise)'}
                      </label>
                      <input
                        disabled={!activeSub.allow_ip_allowlist}
                        placeholder={
                          activeSub.allow_ip_allowlist
                            ? 'e.g. 41.202.1.5'
                            : 'Upgrade plan for IP allowlisting'
                        }
                        value={newKeyAllowedIps}
                        onChange={(e) => setNewKeyAllowedIps(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">
                        Target School {activeSub.allow_multi_school ? '(optional — Multi-school enabled)' : '* (Required on this plan)'}
                      </label>
                      <select
                        required={!activeSub.allow_multi_school && !activeSub.school_id}
                        value={newKeySchoolId}
                        onChange={(e) => setNewKeySchoolId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="">
                          {activeSub.allow_multi_school
                            ? 'All active partner schools (multi-school)'
                            : 'Select a school...'}
                        </option>
                        {publicSchools.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.name} ({sc.slug})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Key-Level Callback URL (optional)</label>
                      <input
                        type="url"
                        placeholder="https://api.yourapp.com/krr-webhook"
                        value={newKeyWebhookUrl}
                        onChange={(e) => setNewKeyWebhookUrl(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1.5">Authorized API Scopes</label>
                    <div className="flex flex-wrap gap-2">
                      {activeSub.allowed_scopes.map((sc) => {
                        const checked = newKeyScopes.includes(sc);
                        return (
                          <label
                            key={sc}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer font-mono ${
                              checked
                                ? 'border-[#0F2942] bg-slate-100 dark:border-amber-500 dark:bg-slate-800'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) setNewKeyScopes((prev) => [...prev, sc]);
                                else setNewKeyScopes((prev) => prev.filter((item) => item !== sc));
                              }}
                            />
                            <span>{sc}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={keyBusy}
                      className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold hover:bg-[#163A5C] disabled:opacity-50"
                    >
                      {keyBusy ? 'Generating Key...' : `Generate ${newKeyEnv === 'test' ? 'Sandbox' : 'Live'} API Key`}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-600" />
                      No Active Developer API License Yet
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Purchase an API plan and wait for Platform Admin payment verification to unlock API key generation.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('plans')}
                    className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold"
                  >
                    Browse API Plans
                  </button>
                </div>
              )}

              {/* Issued API Keys Table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="font-display text-base font-bold">Issued API Keys ({dashboard.keys.length})</h3>
                  <span className="text-[11px] text-slate-500">Full keys are SHA-256 hashed at rest</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="p-3">Label / Masked Key</th>
                        <th className="p-3">Env / App</th>
                        <th className="p-3">Scopes</th>
                        <th className="p-3">Requests / Expiry</th>
                        <th className="p-3">Status</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {dashboard.keys.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-4 text-center text-slate-500">
                            No API keys generated yet.
                          </td>
                        </tr>
                      ) : (
                        dashboard.keys.map((k) => (
                          <tr key={k.id}>
                            <td className="p-3">
                              <div className="font-semibold text-slate-900 dark:text-white">{k.key_name}</div>
                              <div className="font-mono text-[11px] text-slate-500">{k.masked_key || k.key_prefix}</div>
                            </td>
                            <td className="p-3">
                              <span
                                className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                                  k.environment === 'test'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                                    : 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300'
                                }`}
                              >
                                {k.environment === 'test' ? 'SANDBOX' : 'LIVE'}
                              </span>
                              {k.application_name && (
                                <div className="text-[11px] text-slate-500 mt-0.5">{k.application_name}</div>
                              )}
                            </td>
                            <td className="p-3">
                              <div className="flex flex-wrap gap-1">
                                {k.scopes.map((s) => (
                                  <code key={s} className="font-mono text-[10px] px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                                    {s}
                                  </code>
                                ))}
                              </div>
                            </td>
                            <td className="p-3 font-mono tabular-nums">
                              <div>{Number(k.total_requests || 0).toLocaleString()}</div>
                              <div className="text-[10px] text-slate-500">
                                {k.last_used_at ? `Last: ${k.last_used_at.slice(0, 16)}` : 'Never used'}
                              </div>
                              {k.expires_at && (
                                <div className="text-[10px] text-amber-700 dark:text-amber-400">
                                  Expires: {k.expires_at.slice(0, 10)}
                                </div>
                              )}
                            </td>
                            <td className="p-3">
                              <span
                                className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded ${
                                  k.status === 'ACTIVE'
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                                    : 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                                }`}
                              >
                                {k.status}
                              </span>
                            </td>
                            <td className="p-3 text-right space-x-2 whitespace-nowrap">
                              {k.status === 'ACTIVE' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleRotateKey(k.id, k.key_name)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    <RotateCw className="w-3 h-3" />
                                    Rotate
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeKey(k.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    Revoke
                                  </button>
                                </>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Developer Applications Section */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <AppWindow className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                    Registered Applications ({dashboard.apps?.length || 0})
                  </h3>
                  <span className="text-[11px] text-slate-500">Group API keys &amp; webhooks per client app</span>
                </div>

                {appMsg && (
                  <div
                    className={`p-3 rounded-lg border font-medium ${
                      appMsg.type === 'success'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    }`}
                  >
                    {appMsg.text}
                  </div>
                )}

                <form onSubmit={handleCreateApp} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  <input
                    required
                    placeholder="App Name * (e.g. Campus Sync)"
                    value={appForm.name}
                    onChange={(e) => setAppForm({ ...appForm, name: e.target.value })}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <select
                    value={appForm.environment}
                    onChange={(e) => setAppForm({ ...appForm, environment: e.target.value === 'test' ? 'test' : 'live' })}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    <option value="live">Live App</option>
                    <option value="test">Sandbox App</option>
                  </select>
                  <input
                    type="url"
                    placeholder="Website URL"
                    value={appForm.websiteUrl}
                    onChange={(e) => setAppForm({ ...appForm, websiteUrl: e.target.value })}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="url"
                    placeholder="Callback URL (https://...)"
                    value={appForm.callbackUrl}
                    onChange={(e) => setAppForm({ ...appForm, callbackUrl: e.target.value })}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <button
                    type="submit"
                    disabled={appBusy}
                    className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold disabled:opacity-50"
                  >
                    {appBusy ? 'Registering...' : 'Register App'}
                  </button>
                </form>

                {dashboard.apps && dashboard.apps.length > 0 && (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {dashboard.apps.map((app) => (
                      <div key={app.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{app.name}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 uppercase">
                              {app.environment}
                            </span>
                            <span
                              className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                app.status === 'ACTIVE'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                              }`}
                            >
                              {app.status}
                            </span>
                          </div>
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">Slug: {app.slug} · Active Keys: {app.active_keys_count ?? 0}</div>
                        {app.callback_url && <div className="font-mono text-[10px] text-slate-500 truncate">{app.callback_url}</div>}
                        <div className="pt-1 flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleAppStatus(app)}
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {app.status === 'ACTIVE' ? 'Pause App' : 'Activate App'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteApp(app.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Signed Webhooks & Delivery Logs Section */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Webhook className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                      HMAC-SHA256 Signed Webhooks ({dashboard.webhooks?.length || 0})
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Every delivery is signed with <code className="font-mono">X-KRR-Signature: t=&lt;ts&gt;,v1=&lt;hmac_sha256&gt;</code>.
                    </p>
                  </div>
                </div>

                {revealedWebhookSecret && (
                  <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-800 dark:text-emerald-300">
                        Signing Secret for {revealedWebhookSecret.url}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRevealedWebhookSecret(null)}
                        className="px-2 py-0.5 rounded border border-emerald-400 font-semibold"
                      >
                        Dismiss
                      </button>
                    </div>
                    <p className="text-emerald-800 dark:text-emerald-200">{revealedWebhookSecret.notice}</p>
                    <div className="flex items-center gap-2 bg-slate-950 text-emerald-300 px-3 py-2 rounded font-mono">
                      <span className="break-all flex-1">{revealedWebhookSecret.signingSecret}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy('whSecret', revealedWebhookSecret.signingSecret)}
                        className="px-2.5 py-1 rounded bg-emerald-700 text-white font-sans font-semibold shrink-0"
                      >
                        {copiedId === 'whSecret' ? 'Copied' : 'Copy Secret'}
                      </button>
                    </div>
                  </div>
                )}

                {webhookMsg && (
                  <div
                    className={`p-3 rounded-lg border font-medium ${
                      webhookMsg.type === 'success'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    }`}
                  >
                    {webhookMsg.text}
                  </div>
                )}

                <form onSubmit={handleCreateWebhook} className="space-y-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    <input
                      required
                      type="url"
                      placeholder="Webhook URL * (https://your-server.com/webhooks/krr)"
                      value={webhookForm.url}
                      onChange={(e) => setWebhookForm({ ...webhookForm, url: e.target.value })}
                      className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <select
                      value={webhookForm.applicationId}
                      onChange={(e) => setWebhookForm({ ...webhookForm, applicationId: e.target.value })}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">All developer apps</option>
                      {(dashboard.apps || []).map((a) => (
                        <option key={a.id} value={a.id}>
                          App: {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Subscribed Events:</span>
                    {['*', ...(dashboard.webhookEvents || catalog?.webhookEvents || [])].map((ev) => {
                      const checked = webhookForm.events.includes(ev);
                      return (
                        <label key={ev} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (ev === '*') {
                                setWebhookForm({ ...webhookForm, events: e.target.checked ? ['*'] : [] });
                              } else {
                                const withoutWild = webhookForm.events.filter((x) => x !== '*');
                                const next = e.target.checked
                                  ? [...withoutWild, ev]
                                  : withoutWild.filter((x) => x !== ev);
                                setWebhookForm({ ...webhookForm, events: next.length ? next : ['*'] });
                              }
                            }}
                          />
                          <span>{ev === '*' ? 'All Events (*)' : ev}</span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      placeholder="Short description (optional)"
                      value={webhookForm.description}
                      onChange={(e) => setWebhookForm({ ...webhookForm, description: e.target.value })}
                      className="flex-1 min-w-48 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      disabled={webhookBusy}
                      className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold disabled:opacity-50"
                    >
                      {webhookBusy ? 'Registering Webhook...' : 'Register Webhook Endpoint'}
                    </button>
                  </div>
                </form>

                {dashboard.webhooks && dashboard.webhooks.length > 0 && (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {dashboard.webhooks.map((wh) => (
                      <div key={wh.id} className="p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-900 dark:text-white break-all">{wh.url}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-2">
                              <span>Secret: {wh.secret_prefix}…</span>
                              <span>Events: {wh.events.join(', ')}</span>
                              {wh.last_status_code !== null && <span>Last HTTP: {wh.last_status_code}</span>}
                              {wh.failure_count > 0 && <span className="text-rose-600">Failures: {wh.failure_count}</span>}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTestWebhook(wh.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
                            >
                              <Send className="w-3 h-3" />
                              Send Test Event
                            </button>
                            <button
                              type="button"
                              onClick={() => loadWebhookDeliveries(wh.id)}
                              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                            >
                              Deliveries
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRotateWebhookSecret(wh.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-400/70 text-amber-800 dark:text-amber-300 font-semibold"
                            >
                              <RotateCw className="w-3 h-3" />
                              Rotate Secret
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleWebhook(wh)}
                              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                            >
                              {wh.is_active ? 'Pause' : 'Enable'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteWebhook(wh.id)}
                              className="px-2 py-1 rounded border border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300 font-semibold"
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        {selectedWebhookId === wh.id && (
                          <div className="mt-2 p-3 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                            <div className="flex items-center justify-between font-semibold">
                              <span>Recent Signed Deliveries ({selectedDeliveries.length})</span>
                              <button
                                type="button"
                                onClick={() => setSelectedWebhookId(null)}
                                className="text-[11px] underline"
                              >
                                Close
                              </button>
                            </div>
                            {loadingDeliveries ? (
                              <p className="text-slate-500">Loading delivery logs...</p>
                            ) : selectedDeliveries.length === 0 ? (
                              <p className="text-slate-500">No deliveries logged for this endpoint yet.</p>
                            ) : (
                              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-48 overflow-y-auto font-mono text-[11px]">
                                {selectedDeliveries.map((del) => (
                                  <div key={del.id} className="py-1.5 flex flex-wrap justify-between gap-2">
                                    <div>
                                      <span className="font-bold">{del.event_type}</span> ·{' '}
                                      <span className={del.status === 'DELIVERED' ? 'text-emerald-600' : 'text-rose-600'}>
                                        {del.status} {del.http_status ? `(HTTP ${del.http_status})` : ''}
                                      </span>
                                      {del.error_message && <div className="text-rose-600">{del.error_message}</div>}
                                    </div>
                                    <div className="text-slate-500">
                                      {del.duration_ms ? `${del.duration_ms}ms · ` : ''}
                                      {(del.delivered_at || del.created_at || '').slice(0, 19)}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Developer Security & Recent Request Logs */}
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-bold flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                      Recent API Request Logs
                    </h3>
                    <button
                      type="button"
                      onClick={handleLoadUsageLogs}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingUsageLogs ? 'animate-spin' : ''}`} />
                      {showUsageLogs ? 'Refresh Logs' : 'Load Logs'}
                    </button>
                  </div>
                  {!showUsageLogs ? (
                    <p className="text-slate-500">Click Load Logs to inspect your last 100 authenticated API requests.</p>
                  ) : loadingUsageLogs ? (
                    <p className="text-slate-500">Loading usage logs...</p>
                  ) : usageLogs.length === 0 ? (
                    <p className="text-slate-500">No API requests recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto font-mono text-[11px]">
                      {usageLogs.map((lg) => (
                        <div key={lg.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 truncate">
                            <span className="font-bold">{lg.method}</span> {lg.endpoint}
                            {lg.key_prefix && <span className="text-slate-400"> · {lg.key_prefix}</span>}
                          </div>
                          <div className="shrink-0 flex items-center gap-2">
                            <span className={lg.status_code >= 400 ? 'text-rose-600 font-bold' : 'text-emerald-600 font-bold'}>
                              {lg.status_code}
                            </span>
                            {lg.latency_ms !== null && <span className="text-slate-500">{lg.latency_ms}ms</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleDeveloperChangePassword}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
                >
                  <h3 className="font-display text-sm font-bold flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                    Change Developer Password
                  </h3>
                  {devPwMsg && (
                    <div
                      className={`p-2.5 rounded-lg border ${
                        devPwMsg.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-900 dark:text-emerald-200'
                          : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-900 dark:text-rose-200'
                      }`}
                    >
                      {devPwMsg.text}
                    </div>
                  )}
                  <input
                    required
                    type="password"
                    placeholder="Current Password"
                    value={devPwForm.currentPassword}
                    onChange={(e) => setDevPwForm({ ...devPwForm, currentPassword: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <input
                      required
                      type="password"
                      minLength={8}
                      placeholder="New Password (8+ chars)"
                      value={devPwForm.newPassword}
                      onChange={(e) => setDevPwForm({ ...devPwForm, newPassword: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                    <input
                      required
                      type="password"
                      minLength={8}
                      placeholder="Confirm New Password"
                      value={devPwForm.confirmPassword}
                      onChange={(e) => setDevPwForm({ ...devPwForm, confirmPassword: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={devPwBusy}
                    className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold disabled:opacity-50"
                  >
                    {devPwBusy ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              </div>

              {/* Orders & Telemetry Grid */}
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                      API Purchase Orders ({dashboard.orders.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {dashboard.orders.length === 0 ? (
                      <p className="p-4 text-slate-500">No orders submitted yet.</p>
                    ) : (
                      dashboard.orders.map((ord) => (
                        <div key={ord.id} className="p-3.5 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold">{ord.order_number}</span>
                            <span
                              className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded ${
                                ord.status === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                                  : ord.status === 'REJECTED'
                                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                              }`}
                            >
                              {ord.status}
                            </span>
                          </div>
                          <div className="flex justify-between text-slate-600 dark:text-slate-300">
                            <span>{ord.plan_name}</span>
                            <span className="font-mono font-semibold">{formatMoney(ord.amount, ord.currency, lang)}</span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {ord.payment_method} · Ref: {ord.transaction_ref}
                          </div>
                          {ord.review_note && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 pt-1">Note: {ord.review_note}</p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                      Recent API Request Telemetry
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-80 overflow-y-auto">
                    {dashboard.recentUsage.length === 0 ? (
                      <p className="p-4 text-slate-500">No live API calls recorded yet.</p>
                    ) : (
                      dashboard.recentUsage.map((log) => (
                        <div key={log.id} className="p-3 flex items-center justify-between gap-2 font-mono">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900 dark:text-white">{log.method}</span>
                              <span className="truncate text-slate-600 dark:text-slate-300">{log.endpoint}</span>
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {log.key_name} ({log.key_prefix}) · {log.created_at}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span
                              className={`font-bold ${
                                log.status_code < 400 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {log.status_code}
                            </span>
                            <div className="text-[10px] text-slate-500 tabular-nums">{log.latency_ms} ms</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

interface DeveloperAuthBoxProps {
  authMode: 'login' | 'register';
  setAuthMode: (m: 'login' | 'register') => void;
  authBusy: boolean;
  authError: string;
  loginEmail: string;
  setLoginEmail: (v: string) => void;
  loginPassword: string;
  setLoginPassword: (v: string) => void;
  regForm: {
    fullName: string;
    companyName: string;
    email: string;
    phone: string;
    websiteUrl: string;
    intendedUseCase: string;
    password: string;
  };
  setRegForm: (v: DeveloperAuthBoxProps['regForm']) => void;
  onLogin: (e: React.FormEvent) => void;
  onRegister: (e: React.FormEvent) => void;
}

function DeveloperAuthBox({
  authMode,
  setAuthMode,
  authBusy,
  authError,
  loginEmail,
  setLoginEmail,
  loginPassword,
  setLoginPassword,
  regForm,
  setRegForm,
  onLogin,
  onRegister,
}: DeveloperAuthBoxProps) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
      <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setAuthMode('register')}
          className={`flex-1 py-1.5 rounded-md ${
            authMode === 'register'
              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Register Developer Account
        </button>
        <button
          type="button"
          onClick={() => setAuthMode('login')}
          className={`flex-1 py-1.5 rounded-md ${
            authMode === 'login'
              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Developer Sign In
        </button>
      </div>

      {authError && (
        <div className="p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-700 dark:text-rose-300">
          {authError}
        </div>
      )}

      {authMode === 'login' ? (
        <form onSubmit={onLogin} className="space-y-3 text-xs">
          <input
            required
            type="email"
            placeholder="Developer Email Address"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            required
            type="password"
            placeholder="Password"
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={authBusy}
            className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold hover:bg-[#163A5C] disabled:opacity-50"
          >
            {authBusy ? 'Signing In...' : 'Access Developer Console'}
          </button>
        </form>
      ) : (
        <form onSubmit={onRegister} className="space-y-3 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Full Name *"
              value={regForm.fullName}
              onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Company / Organization"
              value={regForm.companyName}
              onChange={(e) => setRegForm({ ...regForm, companyName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              required
              type="email"
              placeholder="Work Email Address *"
              value={regForm.email}
              onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Phone / WhatsApp"
              value={regForm.phone}
              onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <input
            type="url"
            placeholder="App / Company Website URL (optional)"
            value={regForm.websiteUrl}
            onChange={(e) => setRegForm({ ...regForm, websiteUrl: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            placeholder="Intended Integration (e.g. Fee Verification Portal, Mobile App)"
            value={regForm.intendedUseCase}
            onChange={(e) => setRegForm({ ...regForm, intendedUseCase: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            required
            type="password"
            minLength={8}
            placeholder="Password (min 8 characters) *"
            value={regForm.password}
            onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={authBusy}
            className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold hover:bg-[#163A5C] disabled:opacity-50"
          >
            {authBusy ? 'Creating Account...' : 'Create Developer Account'}
          </button>
        </form>
      )}
    </div>
  );
}
