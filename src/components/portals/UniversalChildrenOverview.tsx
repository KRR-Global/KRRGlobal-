import { useEffect, useState } from 'react';
import { Baby, BookOpen, Download, GraduationCap, ShieldCheck } from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';

interface ChildSummary {
  id: number;
  full_name: string;
  student_reg_no: string;
  class_name: string;
  stream_label?: string;
  level_code: string;
  level_name_en?: string;
  academic_year_name?: string;
  attendance: { total: number; present: number; absent: number; late: number; ratePct: number };
  fees: { total: number; paid: number; outstanding: number };
}

export function UniversalChildrenOverview({ onError }: { onError?: (msg: string) => void }) {
  const [children, setChildren] = useState<ChildSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [details, setDetails] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await apiJson<{ children: ChildSummary[] }>('/api/portal/children/overview');
        if (!active) return;
        setChildren(res.children || []);
        if (res.children?.length > 0) {
          setSelectedId(res.children[0].id);
        }
      } catch (err) {
        if (active) onError?.((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setDetails(null);
      return;
    }
    let active = true;
    apiJson<Record<string, unknown>>(`/api/portal/children/${selectedId}/details`)
      .then((d) => {
        if (active) setDetails(d);
      })
      .catch((err) => {
        if (active) onError?.((err as Error).message);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  if (loading || children.length === 0) return null;

  const hasNurseryOrPrimary = children.some((c) => c.level_code === 'NURSERY' || c.level_code === 'PRIMARY');
  if (!hasNurseryOrPrimary) return null;

  const selectedChild = children.find((c) => c.id === selectedId) || children[0];
  const levelCode = String(details?.levelCode || selectedChild.level_code || 'SECONDARY');
  const assessments = (details?.assessments as Array<Record<string, unknown>>) || [];
  const reportCards = (details?.reportCards as Array<Record<string, unknown>>) || [];
  const collectionLogs = (details?.collectionLogs as Array<Record<string, unknown>>) || [];
  const homework = (details?.homework as Array<Record<string, unknown>>) || [];
  const primaryResults = (details?.results as Array<Record<string, unknown>>) || [];

  async function downloadNurseryPdf(rcId: number) {
    try {
      const fetched = await fetchAuthenticatedBlob(`/api/school/education/nursery/report-cards/${rcId}/pdf?lang=bilingual`);
      openBlobDocument(fetched.blobUrl, fetched.filename || `nursery-report-${rcId}.pdf`);
    } catch (err) {
      onError?.((err as Error).message);
    }
  }

  async function downloadPrimaryPdf(studentId: number) {
    try {
      const fetched = await fetchAuthenticatedBlob(`/api/portal/children/${studentId}/primary-report-pdf?termLabel=Term%201&lang=bilingual`);
      openBlobDocument(fetched.blobUrl, fetched.filename || `primary-report-${studentId}.pdf`);
    } catch (err) {
      onError?.((err as Error).message);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold">Unified Family View (Nursery, Primary & Secondary)</h3>
          <p className="text-xs text-slate-500">Switch between children to see level-specific progress reports, homework, and attendance.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {children.map((c) => {
            const Icon = c.level_code === 'NURSERY' ? Baby : c.level_code === 'PRIMARY' ? BookOpen : GraduationCap;
            const active = c.id === selectedChild.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  active
                    ? 'bg-[#0F2942] text-white border-[#0F2942]'
                    : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {c.full_name}
                <span className="opacity-75">({c.level_code})</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
          <div className="text-slate-500">Class & Level</div>
          <div className="font-bold mt-0.5">{selectedChild.class_name || '—'} · {selectedChild.level_code}</div>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
          <div className="text-slate-500">Attendance Rate</div>
          <div className="font-bold mt-0.5">{selectedChild.attendance.ratePct}% ({selectedChild.attendance.present} present)</div>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
          <div className="text-slate-500">Fee Balance</div>
          <div className="font-bold mt-0.5">{selectedChild.fees.outstanding.toLocaleString()} XAF</div>
        </div>
      </div>

      {levelCode === 'NURSERY' && (
        <div className="space-y-3 text-xs">
          <div className="font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
            <Baby className="w-4 h-4" /> Qualitative Early Childhood Progress
          </div>
          {assessments.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {assessments.slice(0, 8).map((a) => (
                <div key={String(a.id)} className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{String(a.area_name_en)}</div>
                    <div className="text-slate-500">{String(a.teacher_comment || a.term_label)}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded font-semibold text-white" style={{ backgroundColor: String(a.color_hex || '#2563EB') }}>
                    {String(a.indicator_label_en || a.indicator_code)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-slate-500">No qualitative assessments published yet.</p>
          )}
          {reportCards.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {reportCards.map((rc) => (
                <button
                  key={String(rc.id)}
                  type="button"
                  onClick={() => void downloadNurseryPdf(Number(rc.id))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Nursery Report PDF ({String(rc.term_label)})
                </button>
              ))}
            </div>
          )}
          {collectionLogs.length > 0 && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
              <div className="font-semibold mb-1 flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Latest Authorized Pick-Up</div>
              <div>{String(collectionLogs[0].attendance_date)} — Collected by {String(collectionLogs[0].collected_by_name || 'Pending')} ({String(collectionLogs[0].relationship || '')})</div>
            </div>
          )}
        </div>
      )}

      {levelCode === 'PRIMARY' && (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold flex items-center gap-1.5 text-sky-700 dark:text-sky-400">
              <BookOpen className="w-4 h-4" /> Primary Homework & Published Results
            </div>
            <button
              type="button"
              onClick={() => void downloadPrimaryPdf(selectedChild.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 text-white font-semibold"
            >
              <Download className="w-3.5 h-3.5" /> Primary A4 Report PDF
            </button>
          </div>
          {homework.length > 0 && (
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-600 dark:text-slate-300">Homework & Class Activities</div>
              {homework.slice(0, 5).map((hw) => (
                <div key={String(hw.id)} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                  <div className="font-semibold">{String(hw.title)} — {String(hw.subject_name || 'General')}</div>
                  <div className="text-slate-500">Due: {String(hw.due_date || '—')} · {String(hw.instructions || '')}</div>
                </div>
              ))}
            </div>
          )}
          {primaryResults.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {primaryResults.slice(0, 8).map((r) => (
                <div key={String(r.id)} className="p-2 rounded-lg border border-slate-100 dark:border-slate-800 flex justify-between">
                  <span className="font-semibold">{String(r.subject_name || r.subject_name_snapshot)}</span>
                  <span className="font-mono">{String(r.total_score)} / {String(r.max_score || 20)} ({String(r.grade_letter || '—')})</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
