import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  PenTool,
  RefreshCw,
  Save,
  ShieldCheck,
  Video,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';

const TEMPLATE_GROUP_OPTIONS = [
  { key: 'GENERAL', label: 'General & Lines', labelFr: 'Général & Lignes' },
  { key: 'MATH_SCIENCE', label: 'Math & Science', labelFr: 'Maths & Sciences' },
  { key: 'TECHNICAL_CONSTRUCTION', label: 'Technical / Construction', labelFr: 'Technique / Construction' },
  { key: 'NURSERY_PRIMARY', label: 'Nursery & Primary', labelFr: 'Maternelle & Primaire' },
] as const;

function parseTemplateGroups(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v));
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v));
    } catch {
      return TEMPLATE_GROUP_OPTIONS.map((t) => t.key);
    }
  }
  return TEMPLATE_GROUP_OPTIONS.map((t) => t.key);
}

interface VirtualClassroomAdminPanelProps {
  scope: 'super_admin' | 'school_admin';
  language: 'en' | 'fr';
}

export const VirtualClassroomAdminPanel: React.FC<VirtualClassroomAdminPanelProps> = ({
  scope,
  language,
}) => {
  const isFr = language === 'fr';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Super Admin state
  const [platConfig, setPlatConfig] = useState<Record<string, unknown>>({});
  const [livekitSecretInput, setLivekitSecretInput] = useState('');
  const [turnCredInput, setTurnCredInput] = useState('');
  const [schools, setSchools] = useState<Array<Record<string, unknown>>>([]);

  // School Admin state
  const [schoolConfig, setSchoolConfig] = useState<Record<string, unknown>>({});
  const [analytics, setAnalytics] = useState<Record<string, unknown>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      if (scope === 'super_admin') {
        const [cfgRes, anRes, schRes] = await Promise.all([
          apiJson<{ config: Record<string, unknown> }>('/api/super-admin/virtual-classroom/config'),
          apiJson<{ analytics: Record<string, unknown> }>('/api/super-admin/virtual-classroom/analytics'),
          apiJson<{ schools: Array<Record<string, unknown>> }>('/api/super-admin/virtual-classroom/schools'),
        ]);
        setPlatConfig(cfgRes.config || {});
        setAnalytics(anRes.analytics || {});
        setSchools(schRes.schools || []);
      } else {
        const [cfgRes, anRes] = await Promise.all([
          apiJson<{ config: Record<string, unknown>; platform: Record<string, unknown> }>('/api/school/virtual-classroom/config'),
          apiJson<{ analytics: Record<string, unknown> }>('/api/school/virtual-classroom/analytics'),
        ]);
        setSchoolConfig(cfgRes.config || {});
        setPlatConfig(cfgRes.platform || {});
        setAnalytics(anRes.analytics || {});
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSavePlatform = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiJson<{ config: Record<string, unknown> }>('/api/super-admin/virtual-classroom/config', {
        method: 'PUT',
        body: JSON.stringify({
          ...platConfig,
          ...(livekitSecretInput.trim() ? { livekit_api_secret: livekitSecretInput.trim() } : {}),
          ...(turnCredInput.trim() ? { turn_credential: turnCredInput.trim() } : {}),
        }),
      });
      setPlatConfig(res.config || {});
      setLivekitSecretInput('');
      setTurnCredInput('');
      setMsg(isFr ? 'Configuration sauvegardée de façon permanente.' : 'Virtual Classroom settings saved permanently to database.');
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncEnv = async () => {
    setTesting(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiJson<{ synced: boolean; message: string; config: Record<string, unknown> }>(
        '/api/super-admin/virtual-classroom/config/sync-env',
        { method: 'POST' }
      );
      setPlatConfig(res.config || {});
      if (res.synced || res.config?.livekit_configured) setMsg(res.message);
      else setErr(res.message);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const handleTestLiveKit = async () => {
    setTesting(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiJson<{ ok: boolean; status: string; message: string }>(
        '/api/super-admin/virtual-classroom/config/test',
        { method: 'POST' }
      );
      if (res.ok) setMsg(res.message);
      else setErr(res.message);
      void loadData();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiJson<{ config: Record<string, unknown> }>('/api/school/virtual-classroom/config', {
        method: 'PUT',
        body: JSON.stringify(schoolConfig),
      });
      setSchoolConfig(res.config || {});
      setMsg(isFr ? 'Paramètres de l’école enregistrés.' : 'School Virtual Classroom settings saved.');
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        {isFr ? 'Chargement...' : 'Loading Virtual Classroom configuration...'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Video className="w-5 h-5 text-emerald-700" />
            {scope === 'super_admin'
              ? (isFr ? 'Configuration Globale — Classe Virtuelle' : 'Virtual Classroom Global Configuration')
              : (isFr ? 'Supervision & Paramètres — Classe Virtuelle' : 'Virtual Classroom Oversight & Settings')}
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            {isFr
              ? 'Paramètres enregistrés de façon permanente dans PostgreSQL.'
              : 'All settings and encrypted credentials persist permanently in PostgreSQL.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {scope === 'school_admin' && (
            <button
              type="button"
              onClick={async () => {
                const blob = await fetchAuthenticatedBlob('/api/school/virtual-classroom/report.csv');
                openBlobDocument(blob.blobUrl, 'virtual-classroom-report.csv');
              }}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> CSV Report
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadData()}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" /> {isFr ? 'Actualiser' : 'Refresh'}
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800">
          {err}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: isFr ? 'Total des cours' : 'Total Classes', val: analytics.totalClasses ?? 0 },
          { label: isFr ? 'Cours en direct' : 'Live Now', val: analytics.activeClasses ?? 0 },
          { label: isFr ? 'Taux présence' : 'Attendance Rate', val: `${analytics.attendanceRate ?? 0}%` },
          { label: isFr ? 'Enregistrements' : 'Recordings', val: analytics.totalRecordings ?? 0 },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k.label}</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{String(k.val)}</p>
          </div>
        ))}
      </div>

      {scope === 'super_admin' ? (
        <>
          <form onSubmit={handleSavePlatform} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-700" />
                <span className="font-bold text-sm text-slate-900">Media Provider & Encrypted Credentials</span>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                Active: {String(platConfig.effective_provider || 'WEBRTC_DIRECT')}
                {platConfig.livekit_source && String(platConfig.livekit_source) !== 'NONE'
                  ? ` · Source: ${String(platConfig.livekit_source)}`
                  : ''}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Provider Mode</label>
                <select
                  value={String(platConfig.provider || 'WEBRTC_DIRECT')}
                  onChange={(e) => setPlatConfig((p) => ({ ...p, provider: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="WEBRTC_DIRECT">Built-in Direct WebRTC (No external keys needed)</option>
                  <option value="LIVEKIT">LiveKit SFU (Recommended for large schools)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">LiveKit WebSocket URL</label>
                <input
                  value={String(platConfig.livekit_url || '')}
                  onChange={(e) => setPlatConfig((p) => ({ ...p, livekit_url: e.target.value }))}
                  placeholder="wss://your-project.livekit.cloud"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">LiveKit API Key</label>
                <input
                  value={String(platConfig.livekit_api_key || '')}
                  onChange={(e) => setPlatConfig((p) => ({ ...p, livekit_api_key: e.target.value }))}
                  placeholder="APIxxxxxxxx"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  LiveKit API Secret {platConfig.livekit_api_secret_masked ? `(${String(platConfig.livekit_api_secret_masked)})` : ''}
                </label>
                <input
                  type="password"
                  value={livekitSecretInput}
                  onChange={(e) => setLivekitSecretInput(e.target.value)}
                  placeholder="Leave blank to keep stored secret"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">TURN Server URL (optional)</label>
                <input
                  value={String(platConfig.turn_url || '')}
                  onChange={(e) => setPlatConfig((p) => ({ ...p, turn_url: e.target.value }))}
                  placeholder="turns:turn.yourdomain.com:5349"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  TURN Credential {platConfig.turn_credential_masked ? `(${String(platConfig.turn_credential_masked)})` : ''}
                </label>
                <input
                  type="password"
                  value={turnCredInput}
                  onChange={(e) => setTurnCredInput(e.target.value)}
                  placeholder="Leave blank to keep stored"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs pt-2 border-t border-slate-100">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max Participants</label>
                <input type="number" value={Number(platConfig.default_max_participants ?? 60)} onChange={(e) => setPlatConfig((p) => ({ ...p, default_max_participants: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max Concurrent Rooms/School</label>
                <input type="number" value={Number(platConfig.max_concurrent_rooms_per_school ?? 10)} onChange={(e) => setPlatConfig((p) => ({ ...p, max_concurrent_rooms_per_school: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Max Lesson Minutes</label>
                <input type="number" value={Number(platConfig.max_lesson_duration_minutes ?? 120)} onChange={(e) => setPlatConfig((p) => ({ ...p, max_lesson_duration_minutes: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Recording Retention (Days)</label>
                <input type="number" value={Number(platConfig.recording_retention_days ?? 90)} onChange={(e) => setPlatConfig((p) => ({ ...p, recording_retention_days: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-xs pt-2">
              {[
                { key: 'enabled_globally', label: 'Enabled Globally' },
                { key: 'allow_recording_global', label: 'Allow Recordings' },
                { key: 'require_guardian_consent', label: 'Require Guardian Consent' },
                { key: 'nursery_enabled', label: 'Nursery Enabled' },
                { key: 'primary_enabled', label: 'Primary Enabled' },
                { key: 'secondary_enabled', label: 'Secondary Enabled' },
              ].map((t) => (
                <label key={t.key} className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(Number(platConfig[t.key] ?? 0))}
                    onChange={(e) => setPlatConfig((p) => ({ ...p, [t.key]: e.target.checked ? 1 : 0 }))}
                    className="accent-emerald-700"
                  />
                  {t.label}
                </label>
              ))}
            </div>

            {/* Global Whiteboard Settings */}
            <div className="pt-4 border-t border-slate-100 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <PenTool className="w-4 h-4 text-emerald-700" />
                {isFr ? 'Paramètres globaux du tableau blanc interactif' : 'Interactive Whiteboard Global Settings'}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{isFr ? 'Pages max / tableau' : 'Max Pages / Board'}</label>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    value={Number(platConfig.whiteboard_max_pages ?? 40)}
                    onChange={(e) => setPlatConfig((p) => ({ ...p, whiteboard_max_pages: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{isFr ? 'Taille max fichier (Mo)' : 'Max Asset Size (MB)'}</label>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={Number(platConfig.whiteboard_max_asset_mb ?? 25)}
                    onChange={(e) => setPlatConfig((p) => ({ ...p, whiteboard_max_asset_mb: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{isFr ? 'Quota stockage (Mo)' : 'Storage Quota (MB)'}</label>
                  <input
                    type="number"
                    min={100}
                    max={50000}
                    value={Number(platConfig.whiteboard_storage_quota_mb ?? 2048)}
                    onChange={(e) => setPlatConfig((p) => ({ ...p, whiteboard_storage_quota_mb: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{isFr ? 'Mode par défaut' : 'Default Mode'}</label>
                  <select
                    value={String(platConfig.whiteboard_default_mode || 'TEACHER_ONLY')}
                    onChange={(e) => setPlatConfig((p) => ({ ...p, whiteboard_default_mode: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                  >
                    <option value="TEACHER_ONLY">{isFr ? 'Enseignant uniquement' : 'Teacher Only'}</option>
                    <option value="COLLABORATIVE">{isFr ? 'Collaboratif' : 'Collaborative'}</option>
                    <option value="READ_ONLY">{isFr ? 'Lecture seule' : 'Read Only'}</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-5 text-xs">
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(Number(platConfig.whiteboard_enabled_global ?? 1))}
                    onChange={(e) => setPlatConfig((p) => ({ ...p, whiteboard_enabled_global: e.target.checked ? 1 : 0 }))}
                    className="accent-emerald-700"
                  />
                  {isFr ? 'Tableau blanc activé globalement' : 'Whiteboard Enabled Globally'}
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(Number(platConfig.whiteboard_pdf_import_enabled ?? 1))}
                    onChange={(e) => setPlatConfig((p) => ({ ...p, whiteboard_pdf_import_enabled: e.target.checked ? 1 : 0 }))}
                    className="accent-emerald-700"
                  />
                  {isFr ? 'Import PDF activé' : 'PDF Import Enabled'}
                </label>
              </div>
              <div className="text-xs">
                <p className="font-semibold text-slate-700 mb-1.5">{isFr ? 'Groupes de modèles autorisés' : 'Allowed Template Groups'}</p>
                <div className="flex flex-wrap gap-4">
                  {TEMPLATE_GROUP_OPTIONS.map((opt) => {
                    const current = parseTemplateGroups(platConfig.whiteboard_allowed_templates);
                    const checked = current.includes(opt.key);
                    return (
                      <label key={opt.key} className="flex items-center gap-2 text-slate-700 font-medium">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? Array.from(new Set([...current, opt.key]))
                              : current.filter((g) => g !== opt.key);
                            if (next.length === 0) return;
                            setPlatConfig((p) => ({ ...p, whiteboard_allowed_templates: next }));
                          }}
                          className="accent-emerald-700"
                        />
                        {isFr ? opt.labelFr : opt.label}
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSyncEnv()}
                  disabled={testing}
                  className="flex items-center gap-1.5 rounded-lg border border-blue-700 text-blue-800 hover:bg-blue-50 px-4 py-2 text-xs font-bold"
                >
                  <RefreshCw className="w-4 h-4" /> Sync Env to DB
                </button>
                <button
                  type="button"
                  onClick={() => void handleTestLiveKit()}
                  disabled={testing}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-700 text-emerald-800 hover:bg-emerald-50 px-4 py-2 text-xs font-bold"
                >
                  <Activity className="w-4 h-4" /> {testing ? 'Testing...' : 'Test Connection'}
                </button>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2 text-xs font-bold"
              >
                <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Global Settings'}
              </button>
            </div>
          </form>

          {/* Per-School Access Table */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50 font-bold text-sm text-slate-900">
              School Tenant Access Control
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 text-left">
                  <tr>
                    <th className="px-4 py-2.5">School</th>
                    <th className="px-4 py-2.5">Subscription</th>
                    <th className="px-4 py-2.5">Classes</th>
                    <th className="px-4 py-2.5">Live</th>
                    <th className="px-4 py-2.5">Virtual Classroom</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schools.map((s) => (
                    <tr key={String(s.id)}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{String(s.name)}</td>
                      <td className="px-4 py-2.5">{String(s.subscription_status || 'ACTIVE')}</td>
                      <td className="px-4 py-2.5">{String(s.total_classes || 0)}</td>
                      <td className="px-4 py-2.5">{String(s.live_classes || 0)}</td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={async () => {
                            setErr('');
                            setMsg('');
                            try {
                              await apiJson(`/api/super-admin/virtual-classroom/schools/${s.id}`, {
                                method: 'PUT',
                                body: JSON.stringify({ enabled: Number(s.vc_enabled) ? 0 : 1 }),
                              });
                              setMsg(`Updated Virtual Classroom access for ${String(s.name)}.`);
                              await loadData();
                            } catch (e2) {
                              setErr((e2 as Error).message);
                            }
                          }}
                          className={`px-3 py-1 rounded-md font-bold ${
                            Number(s.vc_enabled)
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {Number(s.vc_enabled) ? 'Enabled' : 'Disabled'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <form onSubmit={handleSaveSchool} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Max Participants</label>
              <input type="number" value={Number(schoolConfig.max_participants ?? 60)} onChange={(e) => setSchoolConfig((p) => ({ ...p, max_participants: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Min Attendance Minutes</label>
              <input type="number" value={Number(schoolConfig.min_attendance_minutes ?? 15)} onChange={(e) => setSchoolConfig((p) => ({ ...p, min_attendance_minutes: Number(e.target.value) }))} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Default Bandwidth Mode</label>
              <select
                value={String(schoolConfig.default_video_quality || 'AUTO')}
                onChange={(e) => setSchoolConfig((p) => ({ ...p, default_video_quality: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="AUTO">Auto</option>
                <option value="LOW">Low Data (Cameroon 3G)</option>
                <option value="AUDIO_ONLY">Audio Only</option>
                <option value="HD">HD</option>
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-5">
            {[
              { key: 'enabled', label: isFr ? 'Activer pour l’école' : 'Enable for School' },
              { key: 'allow_recording', label: isFr ? 'Autoriser enregistrement' : 'Allow Recording' },
              { key: 'waiting_room_default', label: isFr ? 'Salle d’attente par défaut' : 'Waiting Room Default' },
              { key: 'teacher_can_create', label: isFr ? 'Enseignants peuvent créer' : 'Teachers Can Create' },
              { key: 'teacher_can_record', label: isFr ? 'Enseignants peuvent enregistrer' : 'Teachers Can Record' },
            ].map((t) => (
              <label key={t.key} className="flex items-center gap-2 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(Number(schoolConfig[t.key] ?? 0))}
                  onChange={(e) => setSchoolConfig((p) => ({ ...p, [t.key]: e.target.checked ? 1 : 0 }))}
                  className="accent-emerald-700"
                />
                {t.label}
              </label>
            ))}
          </div>

          {/* School Whiteboard Settings */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <PenTool className="w-4 h-4 text-emerald-700" />
                {isFr ? 'Paramètres du tableau blanc interactif' : 'Interactive Whiteboard Settings'}
              </div>
              <span className="text-[11px] text-slate-500">
                {isFr ? 'Limites plateforme' : 'Platform max'}: {Number(platConfig.whiteboard_max_pages ?? 40)} pages · {Number(platConfig.whiteboard_max_asset_mb ?? 25)} MB · {Number(platConfig.whiteboard_storage_quota_mb ?? 2048)} MB
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{isFr ? 'Pages max / tableau' : 'Max Pages / Board'}</label>
                <input
                  type="number"
                  min={5}
                  max={Number(platConfig.whiteboard_max_pages ?? 40)}
                  value={Number(schoolConfig.whiteboard_max_pages ?? 40)}
                  onChange={(e) => setSchoolConfig((p) => ({ ...p, whiteboard_max_pages: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{isFr ? 'Taille max fichier (Mo)' : 'Max Asset Size (MB)'}</label>
                <input
                  type="number"
                  min={2}
                  max={Number(platConfig.whiteboard_max_asset_mb ?? 25)}
                  value={Number(schoolConfig.whiteboard_max_asset_mb ?? 25)}
                  onChange={(e) => setSchoolConfig((p) => ({ ...p, whiteboard_max_asset_mb: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{isFr ? 'Quota stockage (Mo)' : 'Storage Quota (MB)'}</label>
                <input
                  type="number"
                  min={100}
                  max={Number(platConfig.whiteboard_storage_quota_mb ?? 2048)}
                  value={Number(schoolConfig.whiteboard_storage_quota_mb ?? 2048)}
                  onChange={(e) => setSchoolConfig((p) => ({ ...p, whiteboard_storage_quota_mb: Number(e.target.value) }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{isFr ? 'Mode par défaut' : 'Default Board Mode'}</label>
                <select
                  value={String(schoolConfig.whiteboard_default_mode || 'TEACHER_ONLY')}
                  onChange={(e) => setSchoolConfig((p) => ({ ...p, whiteboard_default_mode: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="TEACHER_ONLY">{isFr ? 'Enseignant uniquement' : 'Teacher Only'}</option>
                  <option value="COLLABORATIVE">{isFr ? 'Collaboratif' : 'Collaborative'}</option>
                  <option value="READ_ONLY">{isFr ? 'Lecture seule' : 'Read Only'}</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-5">
              <label className="flex items-center gap-2 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  disabled={!Number(platConfig.whiteboard_enabled_global ?? 1)}
                  checked={Boolean(Number(schoolConfig.whiteboard_enabled ?? 1))}
                  onChange={(e) => setSchoolConfig((p) => ({ ...p, whiteboard_enabled: e.target.checked ? 1 : 0 }))}
                  className="accent-emerald-700"
                />
                {isFr ? 'Activer le tableau blanc' : 'Enable Whiteboard'}
              </label>
              <label className="flex items-center gap-2 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  disabled={!Number(platConfig.whiteboard_pdf_import_enabled ?? 1)}
                  checked={Boolean(Number(schoolConfig.whiteboard_pdf_import_enabled ?? 1))}
                  onChange={(e) => setSchoolConfig((p) => ({ ...p, whiteboard_pdf_import_enabled: e.target.checked ? 1 : 0 }))}
                  className="accent-emerald-700"
                />
                {isFr ? 'Autoriser import PDF' : 'Allow PDF Import'}
              </label>
            </div>
            <div>
              <p className="font-semibold text-slate-700 mb-1.5">{isFr ? 'Groupes de modèles autorisés' : 'Allowed Template Groups'}</p>
              <div className="flex flex-wrap gap-4">
                {TEMPLATE_GROUP_OPTIONS.filter((opt) =>
                  parseTemplateGroups(platConfig.whiteboard_allowed_templates).includes(opt.key)
                ).map((opt) => {
                  const current = parseTemplateGroups(schoolConfig.whiteboard_allowed_templates);
                  const checked = current.includes(opt.key);
                  return (
                    <label key={opt.key} className="flex items-center gap-2 text-slate-700 font-medium">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? Array.from(new Set([...current, opt.key]))
                            : current.filter((g) => g !== opt.key);
                          if (next.length === 0) return;
                          setSchoolConfig((p) => ({ ...p, whiteboard_allowed_templates: next }));
                        }}
                        className="accent-emerald-700"
                      />
                      {isFr ? opt.labelFr : opt.label}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button type="submit" disabled={saving} className="flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2 font-bold">
              <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save School Settings'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
