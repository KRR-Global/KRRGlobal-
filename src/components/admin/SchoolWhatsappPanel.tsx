import { useEffect, useState } from 'react';
import {
  Clock,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Save,
  Send,
  Settings,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFormData, apiJson } from '../../api';
import type { Lang } from '../../i18n';

interface SchoolWhatsappPanelProps {
  lang: Lang;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const inputCls =
  'w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[#0F2942]/30';
const labelCls = 'block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1';
const cardCls =
  'p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3';
const btnPrimary =
  'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#163a5c] disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50';

export function SchoolWhatsappPanel({ onNotify }: SchoolWhatsappPanelProps) {
  const [view, setView] = useState<'compose' | 'history' | 'groups'>('compose');
  const [busy, setBusy] = useState(false);

  const [overview, setOverview] = useState<{
    platformStatus: { configured: boolean; enabled: boolean; connection_status: string; sender_name: string };
    schoolConfig: { enabled: boolean; allow_bulk: boolean; daily_limit: number; sender_label: string; notification_rules: Record<string, boolean> };
    canManageConfig: boolean;
    stats: { total: number; sent: number; delivered: number; read: number; failed: number; queued: number };
  } | null>(null);

  const [options, setOptions] = useState<{
    classes: Array<{ id: number; name: string }>;
    departments: Array<{ id: number; name: string }>;
    users: Array<{ id: number; full_name: string; role: string; phone: string }>;
    groups: Array<{ id: number; name: string; description: string }>;
    templates: Array<{ id: number; name: string; language: string; body_text: string; meta_status: string }>;
    roles: Array<{ code: string; name_en: string }>;
  }>({ classes: [], departments: [], users: [], groups: [], templates: [], roles: [] });

  // Compose state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('ANNOUNCEMENT');
  const [templateId, setTemplateId] = useState<string>('');
  const [messageBody, setMessageBody] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [target, setTarget] = useState<{
    all_parents: boolean;
    all_students: boolean;
    all_staff: boolean;
    all_eligible: boolean;
    roles: string[];
    department_ids: number[];
    class_ids: number[];
    group_ids: number[];
    user_ids: number[];
  }>({
    all_parents: false,
    all_students: false,
    all_staff: false,
    all_eligible: false,
    roles: [],
    department_ids: [],
    class_ids: [],
    group_ids: [],
    user_ids: [],
  });
  const [manualText, setManualText] = useState('');
  const [attachment, setAttachment] = useState<{ fileUuid: string; filename: string; mimeType: string; mediaUrl: string } | null>(null);
  const [preview, setPreview] = useState<{ total: number; eligible: number; optedOut: number; recipients: Array<{ phone: string; name: string; role: string; optedIn: boolean }> } | null>(null);

  // History
  const [campaigns, setCampaigns] = useState<Array<Record<string, unknown>>>([]);
  const [messages, setMessages] = useState<Array<Record<string, unknown>>>([]);

  // Groups
  const [groupDraft, setGroupDraft] = useState({ name: '', description: '', roles: [] as string[], class_ids: [] as number[] });

  // Settings
  const [senderLabel, setSenderLabel] = useState('');

  async function loadAll() {
    const [ov, opt] = await Promise.all([
      apiJson<NonNullable<typeof overview>>('/api/school/whatsapp/overview'),
      apiJson<typeof options>('/api/school/whatsapp/options'),
    ]);
    setOverview(ov);
    setSenderLabel(ov.schoolConfig.sender_label || '');
    setOptions(opt);
  }

  async function loadHistory() {
    const [cRes, mRes] = await Promise.all([
      apiJson<{ campaigns: Array<Record<string, unknown>> }>('/api/school/whatsapp/campaigns'),
      apiJson<{ messages: Array<Record<string, unknown>> }>('/api/school/whatsapp/messages'),
    ]);
    setCampaigns(cRes.campaigns || []);
    setMessages(mRes.messages || []);
  }

  useEffect(() => {
    loadAll().catch((err) => onNotify('error', (err as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (view === 'history') loadHistory().catch((err) => onNotify('error', (err as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  function buildTargetPayload() {
    const manual_phones = manualText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((phone) => ({ phone }));
    return { ...target, manual_phones };
  }

  async function handlePreview() {
    setBusy(true);
    try {
      const res = await apiJson<NonNullable<typeof preview>>('/api/school/whatsapp/recipients/preview', {
        method: 'POST',
        body: JSON.stringify({ target: buildTargetPayload() }),
      });
      setPreview(res);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadAttachment(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFormData<{ fileUuid: string; filename: string; mimeType: string; mediaUrl: string }>(
        '/api/school/whatsapp/attachments/upload',
        fd
      );
      setAttachment(res);
      onNotify('success', `Attached ${res.filename}.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSendCampaign() {
    if (!messageBody.trim()) {
      onNotify('error', 'Enter a WhatsApp message before dispatching.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiJson<{ campaign: { campaignId: number; total: number; queued: number; skippedOptOut: number; status: string } }>(
        '/api/school/whatsapp/campaigns',
        {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim() || `${category} Broadcast`,
            category,
            templateId: templateId ? Number(templateId) : null,
            messageBody: messageBody.trim(),
            scheduledAt: scheduledAt || null,
            target: buildTargetPayload(),
            ...(attachment ? {
              mediaFileUuid: attachment.fileUuid,
              mediaUrl: attachment.mediaUrl,
              mediaFilename: attachment.filename,
              mediaMime: attachment.mimeType,
            } : {}),
          }),
        }
      );
      onNotify(
        'success',
        `Campaign #${res.campaign.campaignId} (${res.campaign.status}): ${res.campaign.queued} queued, ${res.campaign.skippedOptOut} skipped (opt-out).`
      );
      setTitle('');
      setMessageBody('');
      setScheduledAt('');
      setAttachment(null);
      setPreview(null);
      await loadAll();
      setView('history');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function toggleNum(arr: number[], id: number) {
    return arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
  }
  function toggleStr(arr: string[], s: string) {
    return arr.includes(s) ? arr.filter((x) => x !== s) : [...arr, s];
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-emerald-600" />
            WhatsApp School Communications
          </h3>
          <p className="text-xs text-slate-500">
            Reach parents, students, teachers, departments, classes, and custom groups via verified WhatsApp Cloud API.
          </p>
        </div>
        <div className="flex gap-1.5">
          {([
            ['compose', 'Compose & Send'],
            ['history', 'Campaigns & Delivery'],
            ['groups', 'Groups & Settings'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${view === id ? 'bg-[#0F2942] text-white' : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {overview && (!overview.platformStatus.configured || !overview.platformStatus.enabled) && (
        <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
          {!overview.platformStatus.configured
            ? 'WhatsApp Business Cloud API credentials are awaiting configuration by the Platform Super Administrator. Messages you compose will be recorded safely in the durable queue as QUEUED_NO_WHATSAPP until live Meta credentials are configured.'
            : 'Platform WhatsApp dispatching is currently paused by the Super Administrator.'}
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
          {[
            ['Total', overview.stats.total],
            ['Sent', overview.stats.sent],
            ['Delivered', overview.stats.delivered],
            ['Read', overview.stats.read],
            ['Queued/Sched', overview.stats.queued],
            ['Failed/Pending', overview.stats.failed],
          ].map(([l, v]) => (
            <div key={String(l)} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-[10px] font-semibold text-slate-500">{l}</div>
              <div className="text-base font-bold tabular-nums">{v}</div>
            </div>
          ))}
        </div>
      )}

      {view === 'compose' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className={cardCls}>
            <h4 className="text-sm font-bold flex items-center gap-1.5">
              <Users className="w-4 h-4" /> Select Recipients
            </h4>
            <div className="flex flex-wrap gap-2 text-xs">
              {([
                ['all_parents', 'All Parents'],
                ['all_students', 'All Students'],
                ['all_staff', 'All Staff'],
                ['all_eligible', 'All Eligible Members'],
              ] as const).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={target[key]}
                    onChange={(e) => setTarget({ ...target, [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
            </div>

            {options.roles.length > 0 && (
              <div>
                <label className={labelCls}>Specific Roles</label>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {options.roles.map((r) => (
                    <label key={r.code} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] cursor-pointer">
                      <input type="checkbox" checked={target.roles.includes(r.code)} onChange={() => setTarget({ ...target, roles: toggleStr(target.roles, r.code) })} />
                      {r.name_en}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {options.classes.length > 0 && (
              <div>
                <label className={labelCls}>Selected Classes (parents &amp; students)</label>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {options.classes.map((c) => (
                    <label key={c.id} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] cursor-pointer">
                      <input type="checkbox" checked={target.class_ids.includes(c.id)} onChange={() => setTarget({ ...target, class_ids: toggleNum(target.class_ids, c.id) })} />
                      {c.name}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {options.departments.length > 0 && (
              <div>
                <label className={labelCls}>Selected Departments</label>
                <div className="flex flex-wrap gap-1.5">
                  {options.departments.map((d) => (
                    <label key={d.id} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] cursor-pointer">
                      <input type="checkbox" checked={target.department_ids.includes(d.id)} onChange={() => setTarget({ ...target, department_ids: toggleNum(target.department_ids, d.id) })} />
                      {d.name}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {options.groups.length > 0 && (
              <div>
                <label className={labelCls}>Custom Saved Groups</label>
                <div className="flex flex-wrap gap-1.5">
                  {options.groups.map((g) => (
                    <label key={g.id} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] cursor-pointer">
                      <input type="checkbox" checked={target.group_ids.includes(g.id)} onChange={() => setTarget({ ...target, group_ids: toggleNum(target.group_ids, g.id) })} />
                      {g.name}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className={labelCls}>Individual / Additional Numbers (comma or newline separated)</label>
              <textarea rows={2} className={inputCls} value={manualText} onChange={(e) => setManualText(e.target.value)} placeholder="+2376XXXXXXXX, +2376YYYYYYYY" />
            </div>

            <button type="button" disabled={busy} onClick={handlePreview} className={btnSecondary}>
              Preview Recipient List
            </button>

            {preview && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="font-semibold">
                  Matched: {preview.total} · Eligible (opted in): {preview.eligible} · Skipped (opt-out): {preview.optedOut}
                </div>
                <div className="max-h-28 overflow-y-auto text-[11px] text-slate-600 dark:text-slate-400">
                  {preview.recipients.slice(0, 20).map((r) => (
                    <div key={r.phone}>{r.name} ({r.role}) — {r.phone} {!r.optedIn ? '[OPTED OUT]' : ''}</div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className={cardCls}>
            <h4 className="text-sm font-bold">Compose Message</h4>
            <div className="grid sm:grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>Campaign Title</label>
                <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Term 2 Exam Notice" />
              </div>
              <div>
                <label className={labelCls}>Category</label>
                <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="ANNOUNCEMENT">Academic Announcement</option>
                  <option value="EXAM_ANNOUNCEMENT">Examination Notice</option>
                  <option value="MEETING_REMINDER">Meeting Reminder</option>
                  <option value="FEE_REMINDER">School Fee Reminder</option>
                  <option value="PAYMENT_RECEIPT">Payment Receipt Notice</option>
                  <option value="EMERGENCY_ANNOUNCEMENT">Emergency Announcement</option>
                  <option value="REGISTRATION_CONFIRMATION">Registration Confirmation</option>
                </select>
              </div>
            </div>

            <div>
              <label className={labelCls}>Template (Optional)</label>
              <select
                className={inputCls}
                value={templateId}
                onChange={(e) => {
                  const id = e.target.value;
                  setTemplateId(id);
                  const tpl = options.templates.find((t) => String(t.id) === id);
                  if (tpl) setMessageBody(tpl.body_text);
                }}
              >
                <option value="">Custom message</option>
                {options.templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.language}) [{t.meta_status}]
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelCls}>Message Body (supports {'{{name}}'}, {'{{school_name}}'}, {'{{portal_url}}'})</label>
              <textarea rows={5} className={inputCls} value={messageBody} onChange={(e) => setMessageBody(e.target.value)} />
            </div>

            <div className="grid sm:grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>Schedule For (Optional — leave blank to send now)</label>
                <input type="datetime-local" className={inputCls} value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
              </div>
              <div>
                <label className={labelCls}>Attach PDF / Image (Optional)</label>
                <label className={`${btnSecondary} w-full justify-center cursor-pointer`}>
                  <Paperclip className="w-3.5 h-3.5" />
                  {attachment ? attachment.filename : 'Upload Attachment'}
                  <input type="file" accept=".pdf,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => handleUploadAttachment(e.target.files?.[0])} />
                </label>
              </div>
            </div>

            <button type="button" disabled={busy || !overview?.schoolConfig.enabled} onClick={handleSendCampaign} className={btnPrimary}>
              {scheduledAt ? <Clock className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
              {scheduledAt ? 'Schedule WhatsApp Dispatch' : 'Send WhatsApp Campaign'}
            </button>
          </div>
        </div>
      )}

      {view === 'history' && (
        <div className="space-y-4">
          <div className={cardCls}>
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold">School Campaigns ({campaigns.length})</h4>
              <button type="button" onClick={() => loadHistory()} className={btnSecondary}>
                <RefreshCw className="w-3 h-3" /> Refresh
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">Title</th>
                    <th className="py-2 pr-2">Status</th>
                    <th className="py-2 pr-2">Recipients</th>
                    <th className="py-2 pr-2">Sent/Deliv/Read</th>
                    <th className="py-2 pr-2">Failed/Skipped</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {campaigns.length === 0 ? (
                    <tr><td colSpan={6} className="py-3 text-slate-500">No WhatsApp campaigns created yet.</td></tr>
                  ) : (
                    campaigns.map((c) => (
                      <tr key={String(c.id)}>
                        <td className="py-2 pr-2 font-semibold">{String(c.title)}</td>
                        <td className="py-2 pr-2 font-mono text-[11px]">{String(c.status)}</td>
                        <td className="py-2 pr-2">{Number(c.total_recipients ?? 0)}</td>
                        <td className="py-2 pr-2 font-mono">{Number(c.sent_count ?? 0)}/{Number(c.delivered_count ?? 0)}/{Number(c.read_count ?? 0)}</td>
                        <td className="py-2 pr-2 font-mono">{Number(c.failed_count ?? 0)}/{Number(c.skipped_count ?? 0)}</td>
                        <td className="py-2">
                          {['SCHEDULED', 'PROCESSING'].includes(String(c.status)) && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiJson(`/api/school/whatsapp/campaigns/${c.id}/cancel`, { method: 'POST' });
                                await loadHistory();
                                onNotify('success', 'Pending messages cancelled.');
                              }}
                              className="text-rose-600 inline-flex items-center gap-1 hover:underline font-semibold"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Cancel
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className={cardCls}>
            <h4 className="text-sm font-bold">Recent Delivery Ledger ({messages.length})</h4>
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-2">Recipient</th>
                    <th className="py-1.5 pr-2">Role</th>
                    <th className="py-1.5 pr-2">Status</th>
                    <th className="py-1.5">Detail / Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {messages.map((m) => (
                    <tr key={String(m.id)}>
                      <td className="py-1.5 pr-2">{String(m.recipient_name)} <span className="font-mono text-[11px] text-slate-400">{String(m.recipient_phone)}</span></td>
                      <td className="py-1.5 pr-2">{String(m.recipient_role)}</td>
                      <td className="py-1.5 pr-2 font-mono text-[11px]">{String(m.status)}</td>
                      <td className="py-1.5 text-slate-500 max-w-xs truncate">{String(m.error_message || m.body_text)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {view === 'groups' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className={cardCls}>
            <h4 className="text-sm font-bold">Custom Recipient Groups</h4>
            <input className={inputCls} placeholder="Group name (e.g. Form 5 Exam Committee)" value={groupDraft.name} onChange={(e) => setGroupDraft({ ...groupDraft, name: e.target.value })} />
            <input className={inputCls} placeholder="Description" value={groupDraft.description} onChange={(e) => setGroupDraft({ ...groupDraft, description: e.target.value })} />
            <div className="flex flex-wrap gap-1.5">
              {options.roles.slice(0, 12).map((r) => (
                <label key={r.code} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px]">
                  <input type="checkbox" checked={groupDraft.roles.includes(r.code)} onChange={() => setGroupDraft({ ...groupDraft, roles: toggleStr(groupDraft.roles, r.code) })} />
                  {r.name_en}
                </label>
              ))}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!groupDraft.name.trim()) return;
                await apiJson('/api/school/whatsapp/groups', {
                  method: 'POST',
                  body: JSON.stringify({
                    name: groupDraft.name.trim(),
                    description: groupDraft.description.trim(),
                    member_filter: { roles: groupDraft.roles, class_ids: groupDraft.class_ids },
                  }),
                });
                setGroupDraft({ name: '', description: '', roles: [], class_ids: [] });
                await loadAll();
                onNotify('success', 'Custom recipient group created.');
              }}
              className={btnPrimary}
            >
              <Save className="w-3.5 h-3.5" /> Create Group
            </button>
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              {options.groups.map((g) => (
                <div key={g.id} className="flex items-center justify-between text-xs p-2 rounded bg-slate-50 dark:bg-slate-950">
                  <div>
                    <div className="font-semibold">{g.name}</div>
                    <div className="text-[11px] text-slate-500">{g.description}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiJson(`/api/school/whatsapp/groups/${g.id}`, { method: 'DELETE' });
                      await loadAll();
                    }}
                    className="text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {overview?.canManageConfig && (
            <div className={cardCls}>
              <h4 className="text-sm font-bold flex items-center gap-1.5">
                <Settings className="w-4 h-4" /> School WhatsApp Settings
              </h4>
              <div className="text-xs text-slate-500">
                Daily limit assigned by Platform Super Admin: <strong>{overview.schoolConfig.daily_limit}</strong> messages/day · Bulk messaging: <strong>{overview.schoolConfig.allow_bulk ? 'Allowed' : 'Restricted'}</strong>
              </div>
              <div>
                <label className={labelCls}>School Sender Label</label>
                <input className={inputCls} value={senderLabel} onChange={(e) => setSenderLabel(e.target.value)} placeholder="e.g. St. Joseph College Office" />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await apiJson('/api/school/whatsapp/config', {
                    method: 'PUT',
                    body: JSON.stringify({ sender_label: senderLabel }),
                  });
                  await loadAll();
                  onNotify('success', 'School WhatsApp settings saved.');
                }}
                className={btnPrimary}
              >
                <Save className="w-3.5 h-3.5" /> Save Settings
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
