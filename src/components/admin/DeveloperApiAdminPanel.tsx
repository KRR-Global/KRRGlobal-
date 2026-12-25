import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Eye,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob } from '../../api';
import { formatMoney, Lang } from '../../i18n';
import type {
  DeveloperAccount,
  DeveloperApiKey,
  DeveloperApiOrder,
  DeveloperApiPlan,
  DeveloperApiProduct,
} from '../../types';

interface DeveloperApiAdminPanelProps {
  lang: Lang;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

interface AdminApiOverviewPayload {
  metrics: {
    totalDevelopers: number;
    pendingOrders: number;
    activeKeys: number;
    totalApiCalls: number;
    totalApiRevenue: number;
    totalApps?: number;
    activeWebhooks?: number;
  };
  products?: DeveloperApiProduct[];
  plans: DeveloperApiPlan[];
  developers: DeveloperAccount[];
  orders: DeveloperApiOrder[];
  keys: DeveloperApiKey[];
}

const SCOPE_OPTIONS = [
  'usage:read',
  'schools:read',
  'academics:read',
  'fees:read',
  'verify:read',
  'admissions:write',
];

export function DeveloperApiAdminPanel({ lang, onNotify }: DeveloperApiAdminPanelProps) {
  const [data, setData] = useState<AdminApiOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string>('');
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [proofPreview, setProofPreview] = useState<{ url: string; mime: string; title: string } | null>(null);

  // Create / Edit API Plan form
  const [showNewPlan, setShowNewPlan] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);
  const emptyApiPlanForm = () => ({
    code: '',
    name_en: '',
    name_fr: '',
    description_en: '',
    description_fr: '',
    billing_period: 'MONTHLY' as 'MONTHLY' | 'ANNUAL' | 'LIFETIME',
    duration_days: '30',
    price: '25000',
    currency: 'XAF',
    monthly_request_quota: '25000',
    rate_limit_per_minute: '60',
    max_api_keys: '2',
    allowed_scopes: ['usage:read', 'schools:read', 'academics:read', 'verify:read'],
    allow_ip_allowlist: false,
    allow_openapi_access: false,
    allow_multi_school: false,
    priority_support: false,
    featuresText:
      '25,000 API requests / month\n60 requests / minute rate limit\nUp to 2 scoped live API keys',
    is_featured: false,
    is_active: true,
    syncActiveSubscriptions: true,
  });
  const [planForm, setPlanForm] = useState(emptyApiPlanForm);

  function openEditApiPlan(pl: DeveloperApiPlan) {
    setEditingPlanId(pl.id);
    setPlanForm({
      code: pl.code,
      name_en: pl.name_en,
      name_fr: pl.name_fr || pl.name_en,
      description_en: pl.description_en || '',
      description_fr: pl.description_fr || '',
      billing_period: pl.billing_period,
      duration_days: String(pl.duration_days),
      price: String(pl.price),
      currency: pl.currency || 'XAF',
      monthly_request_quota: String(pl.monthly_request_quota),
      rate_limit_per_minute: String(pl.rate_limit_per_minute),
      max_api_keys: String(pl.max_api_keys),
      allowed_scopes: Array.isArray(pl.allowed_scopes) ? [...pl.allowed_scopes] : [],
      allow_ip_allowlist: Boolean(pl.allow_ip_allowlist),
      allow_openapi_access: Boolean(pl.allow_openapi_access),
      allow_multi_school: Boolean(pl.allow_multi_school),
      priority_support: Boolean(pl.priority_support),
      featuresText: (pl.features || []).join('\n'),
      is_featured: Boolean(pl.is_featured),
      is_active: Boolean(pl.is_active),
      syncActiveSubscriptions: true,
    });
    setShowNewPlan(true);
  }

  async function loadOverview() {
    setLoading(true);
    try {
      const payload = await apiJson<AdminApiOverviewPayload>('/api/saas/developer-api/overview');
      setData(payload);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  async function handleViewProof(order: DeveloperApiOrder) {
    try {
      const { blobUrl, mimeType } = await fetchAuthenticatedBlob(`/api/saas/developer-api/orders/${order.id}/proof`);
      setProofPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url: blobUrl, mime: mimeType, title: `${order.order_number} · ${order.transaction_ref}` };
      });
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleReviewOrder(orderId: number, action: 'APPROVE' | 'REJECT') {
    const note = (reviewNotes[orderId] || '').trim();
    if (action === 'REJECT' && !note) {
      onNotify('error', 'Enter a clear rejection reason before rejecting an API payment order.');
      return;
    }
    setBusyId(`order-${orderId}`);
    try {
      await apiJson(`/api/saas/developer-api/orders/${orderId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          reviewNote: note || (action === 'APPROVE' ? 'Mobile Money payment verified.' : ''),
        }),
      });
      onNotify(
        'success',
        action === 'APPROVE' ? 'Developer API license approved and activated.' : 'Developer API order rejected.'
      );
      await loadOverview();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusyId('');
    }
  }

  async function handleRevokeKey(keyId: number) {
    setBusyId(`key-${keyId}`);
    try {
      await apiJson(`/api/saas/developer-api/keys/${keyId}/revoke`, { method: 'POST' });
      onNotify('success', 'Developer API key revoked.');
      await loadOverview();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusyId('');
    }
  }

  async function handleToggleDevStatus(dev: DeveloperAccount) {
    const next = dev.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBusyId(`dev-${dev.id}`);
    try {
      await apiJson(`/api/saas/developer-api/developers/${dev.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      onNotify('success', `Developer ${dev.email} marked ${next}.`);
      await loadOverview();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusyId('');
    }
  }

  async function handleTogglePlanActive(plan: DeveloperApiPlan) {
    setBusyId(`plan-${plan.id}`);
    try {
      await apiJson(`/api/saas/developer-api/plans/${plan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !plan.is_active }),
      });
      onNotify('success', `API plan ${plan.code} ${plan.is_active ? 'deactivated' : 'activated'}.`);
      await loadOverview();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusyId('');
    }
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    setBusyId(editingPlanId ? `edit-plan-${editingPlanId}` : 'new-plan');
    try {
      const payload = {
        code: planForm.code,
        name_en: planForm.name_en,
        name_fr: planForm.name_fr || planForm.name_en,
        description_en: planForm.description_en,
        description_fr: planForm.description_fr,
        billing_period: planForm.billing_period,
        duration_days: Number(planForm.duration_days),
        price: Number(planForm.price),
        currency: planForm.currency,
        monthly_request_quota: Number(planForm.monthly_request_quota),
        rate_limit_per_minute: Number(planForm.rate_limit_per_minute),
        max_api_keys: Number(planForm.max_api_keys),
        allowed_scopes: planForm.allowed_scopes,
        allow_ip_allowlist: planForm.allow_ip_allowlist,
        allow_openapi_access: planForm.allow_openapi_access,
        allow_multi_school: planForm.allow_multi_school,
        priority_support: planForm.priority_support,
        features: planForm.featuresText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        is_featured: planForm.is_featured,
        is_active: planForm.is_active,
        syncActiveSubscriptions: planForm.syncActiveSubscriptions,
      };
      if (editingPlanId) {
        const res = await apiJson<{ ok: boolean; syncedSubscriptions?: number }>(
          `/api/saas/developer-api/plans/${editingPlanId}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          }
        );
        const synced = Number(res.syncedSubscriptions ?? 0);
        onNotify(
          'success',
          synced > 0
            ? `API plan "${planForm.name_en}" updated and synced to ${synced} active subscription(s).`
            : `API plan "${planForm.name_en}" updated.`
        );
      } else {
        await apiJson('/api/saas/developer-api/plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'New commercial Developer API plan published.');
      }
      setShowNewPlan(false);
      setEditingPlanId(null);
      setPlanForm(emptyApiPlanForm());
      await loadOverview();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusyId('');
    }
  }

  if (loading && !data) {
    return (
      <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-500">
        Loading Developer API Marketplace overview...
      </div>
    );
  }

  const metrics = data?.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Code2 className="w-5 h-5 text-[#0F2942] dark:text-amber-400" />
            Commercial Developer API Marketplace
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Verify Mobile Money API license purchases, configure commercial API tiers, and govern issued developer keys.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (showNewPlan && !editingPlanId) {
                setShowNewPlan(false);
              } else {
                setEditingPlanId(null);
                setPlanForm(emptyApiPlanForm());
                setShowNewPlan(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            New API Plan
          </button>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      {metrics && (
        <div className="grid grid-cols-2 lg:grid-cols-7 gap-3">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Developers</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{metrics.totalDevelopers}</p>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Registered Apps</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{metrics.totalApps ?? 0}</p>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Active Webhooks</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{metrics.activeWebhooks ?? 0}</p>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Pending API Orders</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
              {metrics.pendingOrders}
            </p>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Active API Keys</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
              {metrics.activeKeys}
            </p>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Total API Requests</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
              {Number(metrics.totalApiCalls || 0).toLocaleString()}
            </p>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 col-span-2 lg:col-span-1">
            <span className="text-xs text-slate-500">API License Revenue</span>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatMoney(metrics.totalApiRevenue, 'XAF', lang)}
            </p>
          </div>
        </div>
      )}

      {/* Published API Products Catalog */}
      {data?.products && data.products.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold">Commercial API Products Catalog ({data.products.length})</h3>
            <span className="text-[11px] font-mono text-slate-500">OpenAPI 3.1 Scoped Modules</span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {data.products.map((prod) => (
              <div key={prod.code} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {lang === 'fr' ? prod.name_fr || prod.name_en : prod.name_en}
                  </span>
                  <code className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800">
                    {prod.required_scope}
                  </code>
                </div>
                <p className="text-slate-600 dark:text-slate-400 text-[11px]">
                  {lang === 'fr' ? prod.description_fr || prod.description_en : prod.description_en}
                </p>
                <div className="flex flex-wrap gap-1 pt-1">
                  {prod.endpoints.map((ep, idx) => (
                    <code key={idx} className="font-mono text-[10px] text-slate-500">
                      {typeof ep === 'string' ? ep : `${ep.method} ${ep.path}`}
                    </code>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Proof Preview */}
      {proofPreview && (
        <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Payment Proof Preview · {proofPreview.title}</span>
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(proofPreview.url);
                setProofPreview(null);
              }}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700"
            >
              Close Preview
            </button>
          </div>
          {proofPreview.mime.includes('pdf') ? (
            <iframe title={proofPreview.title} src={proofPreview.url} className="w-full h-96 rounded border" />
          ) : (
            <img src={proofPreview.url} alt={proofPreview.title} className="max-h-96 rounded border mx-auto" />
          )}
        </div>
      )}

      {/* New / Edit Plan Form */}
      {showNewPlan && (
        <form
          onSubmit={handleSavePlan}
          className="rounded-xl border border-[#0F2942] dark:border-amber-500 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
        >
          <h3 className="font-display text-sm font-bold">
            {editingPlanId ? `Edit API Plan (${planForm.code})` : 'Publish New Commercial Developer API Tier'}
          </h3>
          <div className="grid sm:grid-cols-4 gap-3">
            <input
              required
              disabled={Boolean(editingPlanId)}
              placeholder="Code (e.g. DEV_PARTNER)"
              value={planForm.code}
              onChange={(e) => setPlanForm({ ...planForm, code: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono disabled:opacity-60"
            />
            <input
              required
              placeholder="English Name *"
              value={planForm.name_en}
              onChange={(e) => setPlanForm({ ...planForm, name_en: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="French Name"
              value={planForm.name_fr}
              onChange={(e) => setPlanForm({ ...planForm, name_fr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={planForm.billing_period}
              onChange={(e) =>
                setPlanForm({ ...planForm, billing_period: e.target.value as 'MONTHLY' | 'ANNUAL' | 'LIFETIME' })
              }
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="MONTHLY">MONTHLY</option>
              <option value="ANNUAL">ANNUAL</option>
              <option value="LIFETIME">LIFETIME</option>
            </select>
          </div>
          <div className="grid sm:grid-cols-5 gap-3">
            <div>
              <label className="block font-semibold mb-1">Price ({planForm.currency})</label>
              <input
                type="number"
                min={0}
                value={planForm.price}
                onChange={(e) => setPlanForm({ ...planForm, price: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Duration (Days)</label>
              <input
                type="number"
                min={1}
                value={planForm.duration_days}
                onChange={(e) => setPlanForm({ ...planForm, duration_days: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Monthly Quota</label>
              <input
                type="number"
                min={100}
                value={planForm.monthly_request_quota}
                onChange={(e) => setPlanForm({ ...planForm, monthly_request_quota: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Rate / Min</label>
              <input
                type="number"
                min={1}
                value={planForm.rate_limit_per_minute}
                onChange={(e) => setPlanForm({ ...planForm, rate_limit_per_minute: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Max API Keys</label>
              <input
                type="number"
                min={1}
                value={planForm.max_api_keys}
                onChange={(e) => setPlanForm({ ...planForm, max_api_keys: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <input
              placeholder="Short commercial description (English)"
              value={planForm.description_en}
              onChange={(e) => setPlanForm({ ...planForm, description_en: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Description commerciale (Français)"
              value={planForm.description_fr}
              onChange={(e) => setPlanForm({ ...planForm, description_fr: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">Plan Feature Highlights (one per line)</label>
            <textarea
              rows={3}
              value={planForm.featuresText}
              onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">Enforced Plan Capabilities</label>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                <input
                  type="checkbox"
                  checked={planForm.allow_ip_allowlist}
                  onChange={(e) => setPlanForm({ ...planForm, allow_ip_allowlist: e.target.checked })}
                />
                <span>IP Allowlisting</span>
              </label>
              <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                <input
                  type="checkbox"
                  checked={planForm.allow_openapi_access}
                  onChange={(e) => setPlanForm({ ...planForm, allow_openapi_access: e.target.checked })}
                />
                <span>OpenAPI 3.1 Schema</span>
              </label>
              <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                <input
                  type="checkbox"
                  checked={planForm.allow_multi_school}
                  onChange={(e) => setPlanForm({ ...planForm, allow_multi_school: e.target.checked })}
                />
                <span>Multi-School Access</span>
              </label>
              <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700">
                <input
                  type="checkbox"
                  checked={planForm.priority_support}
                  onChange={(e) => setPlanForm({ ...planForm, priority_support: e.target.checked })}
                />
                <span>Priority Eng. Support</span>
              </label>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">Allowed API Scopes</label>
            <div className="flex flex-wrap gap-2">
              {SCOPE_OPTIONS.map((sc) => (
                <label
                  key={sc}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-mono"
                >
                  <input
                    type="checkbox"
                    checked={planForm.allowed_scopes.includes(sc)}
                    onChange={(e) => {
                      if (e.target.checked)
                        setPlanForm({ ...planForm, allowed_scopes: [...planForm.allowed_scopes, sc] });
                      else
                        setPlanForm({
                          ...planForm,
                          allowed_scopes: planForm.allowed_scopes.filter((x) => x !== sc),
                        });
                    }}
                  />
                  <span>{sc}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={planForm.is_featured}
                  onChange={(e) => setPlanForm({ ...planForm, is_featured: e.target.checked })}
                />
                Popular / Featured
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={planForm.is_active}
                  onChange={(e) => setPlanForm({ ...planForm, is_active: e.target.checked })}
                />
                Active
              </label>
              {editingPlanId && (
                <label className="inline-flex items-center gap-2 font-semibold text-[#0F2942] dark:text-amber-300">
                  <input
                    type="checkbox"
                    checked={planForm.syncActiveSubscriptions}
                    onChange={(e) => setPlanForm({ ...planForm, syncActiveSubscriptions: e.target.checked })}
                  />
                  Sync to active subscriptions now
                </label>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowNewPlan(false);
                  setEditingPlanId(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === 'new-plan' || busyId.startsWith('edit-plan-')}
                className="px-4 py-1.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
              >
                {busyId === 'new-plan' || busyId.startsWith('edit-plan-')
                  ? 'Saving...'
                  : editingPlanId
                    ? 'Update Plan'
                    : 'Publish Plan'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Purchase Orders Queue */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-bold">
            Developer API Payment Verification Queue ({data?.orders.length || 0})
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {!data || data.orders.length === 0 ? (
            <p className="p-4 text-slate-500">No developer API purchase orders submitted yet.</p>
          ) : (
            data.orders.map((ord) => (
              <div key={ord.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{ord.order_number}</span>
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
                    <span className="font-semibold">{ord.plan_name}</span>
                    <span className="font-mono font-bold text-[#0F2942] dark:text-amber-400">
                      {formatMoney(ord.amount, ord.currency, lang)}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">
                    Developer: <strong>{ord.developer_name}</strong> ({ord.developer_email})
                    {ord.company_name ? ` · ${ord.company_name}` : ''}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {ord.payment_method} · Ref: {ord.transaction_ref} · Sender: {ord.sender_number || '—'} · Date:{' '}
                    {ord.payment_date || '—'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {ord.proof_stored_filename && (
                    <button
                      type="button"
                      onClick={() => handleViewProof(ord)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Proof
                    </button>
                  )}
                  {ord.status === 'PAYMENT_UNDER_REVIEW' && (
                    <>
                      <input
                        placeholder="Verification / rejection note..."
                        value={reviewNotes[ord.id] || ''}
                        onChange={(e) => setReviewNotes({ ...reviewNotes, [ord.id]: e.target.value })}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-52"
                      />
                      <button
                        type="button"
                        disabled={busyId === `order-${ord.id}`}
                        onClick={() => handleReviewOrder(ord.id, 'APPROVE')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-600 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve &amp; Activate
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `order-${ord.id}`}
                        onClick={() => handleReviewOrder(ord.id, 'REJECT')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Configured Commercial API Plans */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-display text-sm font-bold">Configured API Plans ({data?.plans.length || 0})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="p-3">Plan</th>
                <th className="p-3">Price</th>
                <th className="p-3">Monthly Quota</th>
                <th className="p-3">Rate / Min</th>
                <th className="p-3">Keys</th>
                <th className="p-3">Enforced Duties</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(data?.plans || []).map((pl) => (
                <tr key={pl.id}>
                  <td className="p-3">
                    <div className="font-semibold">{pl.name_en}</div>
                    <div className="font-mono text-[11px] text-slate-500">{pl.code}</div>
                  </td>
                  <td className="p-3 font-mono font-semibold">
                    {formatMoney(pl.price, pl.currency, lang)} / {pl.billing_period.toLowerCase()}
                  </td>
                  <td className="p-3 font-mono tabular-nums">{pl.monthly_request_quota.toLocaleString()}</td>
                  <td className="p-3 font-mono tabular-nums">{pl.rate_limit_per_minute.toLocaleString()}/min</td>
                  <td className="p-3 font-mono tabular-nums">{pl.max_api_keys}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {pl.allow_ip_allowlist && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300 text-[10px] font-semibold">
                          IP Allowlist
                        </span>
                      )}
                      {pl.allow_openapi_access && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300 text-[10px] font-semibold">
                          OpenAPI 3.1
                        </span>
                      )}
                      {pl.allow_multi_school && (
                        <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 text-[10px] font-semibold">
                          Multi-School
                        </span>
                      )}
                      {pl.priority_support && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-semibold">
                          Priority Support
                        </span>
                      )}
                      {!pl.allow_ip_allowlist &&
                        !pl.allow_openapi_access &&
                        !pl.allow_multi_school &&
                        !pl.priority_support && (
                          <span className="text-[10px] text-slate-400">Single-school standard</span>
                        )}
                    </div>
                  </td>
                  <td className="p-3">
                    <span
                      className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded ${
                        pl.is_active
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {pl.is_active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditApiPlan(pl)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busyId === `plan-${pl.id}`}
                        onClick={() => handleTogglePlanActive(pl)}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                      >
                        {pl.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Issued API Keys & Registered Developers */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
            <h3 className="font-display text-sm font-bold">Issued API Keys ({data?.keys.length || 0})</h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-80 overflow-y-auto">
            {!data || data.keys.length === 0 ? (
              <p className="p-4 text-slate-500">No API keys generated yet.</p>
            ) : (
              data.keys.map((k) => (
                <div key={k.id} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold">
                      {k.key_name} <span className="font-mono text-slate-500">({k.key_prefix})</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {k.developer_email} · {k.plan_name} · {Number(k.total_requests || 0).toLocaleString()} calls
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        k.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                      }`}
                    >
                      {k.status}
                    </span>
                    {k.status === 'ACTIVE' && (
                      <button
                        type="button"
                        disabled={busyId === `key-${k.id}`}
                        onClick={() => handleRevokeKey(k.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold"
                      >
                        <Trash2 className="w-3 h-3" />
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
            <h3 className="font-display text-sm font-bold">Registered Developers ({data?.developers.length || 0})</h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-80 overflow-y-auto">
            {!data || data.developers.length === 0 ? (
              <p className="p-4 text-slate-500">No developer accounts registered yet.</p>
            ) : (
              data.developers.map((dev) => (
                <div key={dev.id} className="p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold">
                      {dev.full_name} {dev.company_name ? `· ${dev.company_name}` : ''}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">{dev.email}</div>
                    {dev.intended_use_case && (
                      <div className="text-[11px] text-slate-500 mt-0.5">{dev.intended_use_case}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busyId === `dev-${dev.id}`}
                    onClick={() => handleToggleDevStatus(dev)}
                    className={`px-2.5 py-1 rounded border font-semibold shrink-0 ${
                      dev.status === 'ACTIVE'
                        ? 'border-rose-300 text-rose-700 dark:border-rose-800 dark:text-rose-300'
                        : 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    {dev.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
