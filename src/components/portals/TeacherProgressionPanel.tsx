import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Download, Eye, FileSpreadsheet, Send } from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { Lang } from '../../i18n';

interface TeacherProgressionItem {
  id: number;
  sheet_id: number;
  title: string;
  description: string;
  term: string;
  source_type: string;
  deadline_date: string;
  original_filename: string;
  academic_year_name?: string;
  class_name?: string;
  subject_name?: string;
  department_name?: string;
  download_count: number;
  submission_status: string;
  lessons_completed: number;
  lessons_pending: number;
  teaching_challenges: string;
  teacher_remarks: string;
  teacher_signature_text: string;
  vp_remarks: string;
  submitted_at?: string;
  is_late: number;
}

export function TeacherProgressionPanel({ lang }: { lang: Lang }) {
  const isFr = lang === 'fr';
  const [items, setItems] = useState<TeacherProgressionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeItem, setActiveItem] = useState<TeacherProgressionItem | null>(null);
  const [form, setForm] = useState({
    lessonsCompleted: '0',
    lessonsPending: '0',
    teachingChallenges: '',
    teacherRemarks: '',
    teacherSignatureText: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiJson<{ assignments?: TeacherProgressionItem[] }>('/api/teacher/progression-sheets');
      setItems(Array.isArray(res.assignments) ? res.assignments : []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleOpen(item: TeacherProgressionItem, inline: boolean) {
    try {
      const res = await fetchAuthenticatedBlob(
        `/api/school/progression-sheets/${item.sheet_id}/download?assignmentId=${item.id}${inline ? '&inline=1' : ''}`
      );
      openBlobDocument(res.blobUrl, res.filename || `${item.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeItem) return;
    setSubmitting(true);
    setError('');
    try {
      await apiJson(`/api/teacher/progression-assignments/${activeItem.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          lessonsCompleted: Number(form.lessonsCompleted || 0),
          lessonsPending: Number(form.lessonsPending || 0),
          teachingChallenges: form.teachingChallenges,
          teacherRemarks: form.teacherRemarks,
          teacherSignatureText: form.teacherSignatureText,
        }),
      });
      setNotice('Progression sheet submitted to the Vice Principal for review.');
      setActiveItem(null);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4 text-xs">
      <div>
        <h2 className="font-display text-lg font-bold flex items-center gap-2 text-slate-900 dark:text-white">
          <FileSpreadsheet className="w-5 h-5 text-[#0F2942] dark:text-amber-400" />
          {isFr ? 'Mes fiches de progression pédagogique' : 'My Teaching Progression Sheets'}
        </h2>
        <p className="text-slate-600 dark:text-slate-400">
          {isFr
            ? 'Téléchargez les fiches publiées par le Censeur et soumettez votre avancement par matière.'
            : 'Preview, download, and submit your completed syllabus progression records per subject and class.'}
        </p>
      </div>

      {error && <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-800">{notice}</div>}

      {activeItem && (
        <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-sm">Submit Progress — {activeItem.title}</h3>
            <button type="button" onClick={() => setActiveItem(null)} className="text-slate-500 hover:underline">Close</button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold">Lessons Completed</span>
              <input
                type="number"
                min={0}
                value={form.lessonsCompleted}
                onChange={(e) => setForm({ ...form, lessonsCompleted: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Lessons Pending</span>
              <input
                type="number"
                min={0}
                value={form.lessonsPending}
                onChange={(e) => setForm({ ...form, lessonsPending: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
          </div>
          <textarea
            rows={2}
            placeholder="Teaching challenges encountered..."
            value={form.teachingChallenges}
            onChange={(e) => setForm({ ...form, teachingChallenges: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <textarea
            rows={2}
            placeholder="Teacher remarks / catch-up plan..."
            value={form.teacherRemarks}
            onChange={(e) => setForm({ ...form, teacherRemarks: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            required
            placeholder="Type your full name as digital sign-off"
            value={form.teacherSignatureText}
            onChange={(e) => setForm({ ...form, teacherSignatureText: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" /> {submitting ? 'Submitting...' : 'Submit Progression'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="py-8 text-center text-slate-500">Loading assigned progression sheets...</div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-slate-500">
          No progression sheets have been published to your account yet.
        </div>
      ) : (
        <div className="grid gap-3">
          {items.map((item) => (
            <div key={item.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap justify-between gap-3 items-start">
              <div className="space-y-1">
                <div className="font-bold text-sm text-slate-900 dark:text-white">{item.title}</div>
                <div className="text-[11px] text-slate-500">
                  {[item.term, item.academic_year_name, item.class_name, item.subject_name, item.department_name]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
                {item.description && <p className="text-slate-600 dark:text-slate-300 max-w-xl">{item.description}</p>}
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">
                    Due: {item.deadline_date || 'Not set'}
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold ${item.submission_status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : item.submission_status === 'RETURNED' ? 'bg-amber-100 text-amber-800' : item.submission_status === 'SUBMITTED' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-700'}`}>
                    {item.submission_status === 'APPROVED' ? <CheckCircle2 className="w-3 h-3" /> : item.is_late === 1 ? <Clock className="w-3 h-3 text-rose-600" /> : null}
                    {item.submission_status}
                  </span>
                  <span className="text-slate-500">Downloads: {item.download_count}</span>
                </div>
                {item.vp_remarks && (
                  <div className="text-[11px] text-amber-800 dark:text-amber-300 pt-1">
                    <strong>VP Remarks:</strong> {item.vp_remarks}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => handleOpen(item, true)} className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" /> Preview
                </button>
                <button type="button" onClick={() => handleOpen(item, false)} className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1">
                  <Download className="w-3.5 h-3.5" /> Download
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveItem(item);
                    setForm({
                      lessonsCompleted: String(item.lessons_completed || 0),
                      lessonsPending: String(item.lessons_pending || 0),
                      teachingChallenges: item.teaching_challenges || '',
                      teacherRemarks: item.teacher_remarks || '',
                      teacherSignatureText: item.teacher_signature_text || '',
                    });
                  }}
                  className="px-2.5 py-1.5 rounded bg-[#0F2942] text-white font-semibold inline-flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" /> Submit Update
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
