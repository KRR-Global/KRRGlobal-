import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { apiJson } from '../../api';

interface PromotionAndProgressionPanelProps {
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function PromotionAndProgressionPanel({ onNotify }: PromotionAndProgressionPanelProps) {
  const [levels, setLevels] = useState<Array<{ level_code: string; name_en: string }>>([]);
  const [levelCode, setLevelCode] = useState('NURSERY');
  const [classes, setClasses] = useState<Array<Record<string, unknown>>>([]);
  const [candidates, setCandidates] = useState<Array<Record<string, unknown>>>([]);
  const [promotions, setPromotions] = useState<Array<Record<string, unknown>>>([]);
  const [targetClassByStudent, setTargetClassByStudent] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);

  async function loadAll(code?: string) {
    setLoading(true);
    try {
      const lvlsRes = await apiJson<{ levels: Array<{ level_code: string; name_en: string }> }>('/api/school/education/levels');
      const avail = lvlsRes.levels || [];
      setLevels(avail);
      const activeCode = code || (avail.some((l) => l.level_code === levelCode) ? levelCode : avail[0]?.level_code || 'SECONDARY');
      if (activeCode !== levelCode) setLevelCode(activeCode);

      const [clsRes, candRes, promoRes] = await Promise.all([
        apiJson<{ classes: Array<Record<string, unknown>> }>('/api/school/education/classes'),
        apiJson<{ candidates: Array<Record<string, unknown>> }>(`/api/school/education/promotions/candidates?levelCode=${encodeURIComponent(activeCode)}`),
        apiJson<{ promotions: Array<Record<string, unknown>> }>(`/api/school/education/promotions?levelCode=${encodeURIComponent(activeCode)}`),
      ]);
      setClasses(clsRes.classes || []);
      setCandidates(candRes.candidates || []);
      setPromotions(promoRes.promotions || []);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleRequestProgression(student: Record<string, unknown>, decision: 'PROMOTED' | 'REPEATED' | 'TRANSFERRED') {
    const sid = Number(student.id);
    const toClassId = targetClassByStudent[sid] ? Number(targetClassByStudent[sid]) : null;
    try {
      await apiJson('/api/school/education/promotions/request', {
        method: 'POST',
        body: JSON.stringify({
          levelCode,
          student_id: sid,
          to_class_id: toClassId,
          decision,
          average_score: student.average_score,
          attendance_rate: student.attendance_rate,
          teacher_recommendation: `Recommended ${decision} (${levelCode} policy)`,
        }),
      });
      onNotify('success', `Progression request submitted for ${String(student.full_name)} (PENDING approval).`);
      await loadAll(levelCode);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleApprove(promotionId: number, action: 'APPROVE' | 'REJECT') {
    try {
      await apiJson('/api/school/education/promotions/approve', {
        method: 'POST',
        body: JSON.stringify({ promotion_id: promotionId, action }),
      });
      onNotify('success', `Promotion request ${action === 'APPROVE' ? 'approved and recorded in academic history' : 'rejected'}.`);
      await loadAll(levelCode);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <ArrowUpRight className="w-6 h-6 text-emerald-600" />
            Universal Promotion & Progression Center
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Level-specific progression rules with mandatory approval workflow. Students are never silently auto-promoted without authorized sign-off.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={levelCode}
            onChange={(e) => {
              const next = e.target.value;
              setLevelCode(next);
              void loadAll(next);
            }}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            {levels.map((l) => (
              <option key={l.level_code} value={l.level_code}>
                {l.name_en} ({l.level_code})
              </option>
            ))}
          </select>
          <button type="button" onClick={() => void loadAll(levelCode)} className="p-2 rounded-lg border border-slate-300 dark:border-slate-700">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {loading && <p className="text-sm text-slate-500">Loading progression candidates...</p>}

      {!loading && (
        <>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 font-bold text-sm">
              Eligibility & Recommendations ({candidates.length})
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="p-3">Student</th>
                  <th className="p-3">Current Class</th>
                  <th className="p-3">{levelCode === 'NURSERY' ? 'Approved Assessments' : 'Average'}</th>
                  <th className="p-3">Attendance</th>
                  <th className="p-3">Suggested</th>
                  <th className="p-3">Target Class</th>
                  <th className="p-3 text-right">Submit Decision</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((c) => {
                  const sid = Number(c.id);
                  return (
                    <tr key={sid} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="p-3 font-semibold">{String(c.full_name)}</td>
                      <td className="p-3">{String(c.class_name)}</td>
                      <td className="p-3 font-mono">
                        {levelCode === 'NURSERY' ? `${String(c.approved_assessments ?? 0)} approved` : c.average_score !== null ? `${String(c.average_score)} / 20` : '—'}
                      </td>
                      <td className="p-3">{String(c.attendance_rate ?? 100)}%</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">{String(c.recommended_decision)}</span>
                      </td>
                      <td className="p-3">
                        <select
                          value={targetClassByStudent[sid] || ''}
                          onChange={(e) => setTargetClassByStudent({ ...targetClassByStudent, [sid]: e.target.value })}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                        >
                          <option value="">Select next class</option>
                          {classes.map((cl) => (
                            <option key={String(cl.id)} value={String(cl.id)}>
                              {String(cl.name)} {String(cl.level_code ? `(${cl.level_code})` : '')}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3 text-right space-x-1">
                        <button type="button" onClick={() => void handleRequestProgression(c, 'PROMOTED')} className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold">Promote</button>
                        <button type="button" onClick={() => void handleRequestProgression(c, 'REPEATED')} className="px-2 py-1 rounded bg-amber-600 text-white font-semibold">Repeat</button>
                      </td>
                    </tr>
                  );
                })}
                {candidates.length === 0 && (
                  <tr><td colSpan={7} className="p-6 text-center text-slate-500">No active students found for {levelCode}.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 font-bold text-sm">
              Approval Queue & Audit Trail ({promotions.length})
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="p-3">Student</th>
                  <th className="p-3">Transition</th>
                  <th className="p-3">Decision</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Approved By</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {promotions.map((p) => (
                  <tr key={String(p.id)} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="p-3 font-semibold">{String(p.student_name)}</td>
                    <td className="p-3">{String(p.from_class_name || '—')} → {String(p.to_class_name || '—')}</td>
                    <td className="p-3 font-semibold">{String(p.decision)}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded font-semibold ${
                        p.approval_status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' :
                        p.approval_status === 'REJECTED' ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' :
                        'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                      }`}>
                        {String(p.approval_status)}
                      </span>
                    </td>
                    <td className="p-3">{String(p.approved_by_name || '—')}</td>
                    <td className="p-3 text-right space-x-1">
                      {p.approval_status === 'PENDING' && (
                        <>
                          <button type="button" onClick={() => void handleApprove(Number(p.id), 'APPROVE')} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Approve
                          </button>
                          <button type="button" onClick={() => void handleApprove(Number(p.id), 'REJECT')} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-600 text-white font-semibold">
                            <XCircle className="w-3 h-3" /> Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {promotions.length === 0 && (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">No progression requests submitted yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
