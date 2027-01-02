import React, { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { Lang } from '../../i18n';

interface ProgressionSheet {
  id: number;
  title: string;
  description: string;
  term: string;
  source_type: string;
  deadline_date: string;
  original_filename: string;
  status: string;
  is_published: number;
  department_name?: string;
  class_name?: string;
  subject_name?: string;
  academic_year_name?: string;
  assigned_count: number;
  downloaded_count: number;
  submitted_count: number;
  approved_count: number;
  late_count: number;
}

interface ProgressionAssignment {
  id: number;
  sheet_id: number;
  sheet_title: string;
  term: string;
  deadline_date: string;
  teacher_name: string;
  class_name?: string;
  subject_name?: string;
  department_name?: string;
  download_count: number;
  downloaded_at?: string;
  submission_status: string;
  lessons_completed: number;
  lessons_pending: number;
  teaching_challenges: string;
  teacher_remarks: string;
  teacher_signature_text: string;
  vp_remarks: string;
  is_late: number;
  submitted_at?: string;
}

interface TemplateRow {
  unit: string;
  topic: string;
  expectedContent: string;
  plannedDates: string;
  remarks: string;
}

export function ProgressionSheetsPanel({
  lang,
  classes,
  subjects,
  teachers,
  departments = [],
  academicYears = [],
  onNotify,
}: {
  lang: Lang;
  classes: Array<{ id: number; name: string }>;
  subjects: Array<{ id: number; name: string }>;
  teachers: Array<{ id: number; full_name: string; role?: string }>;
  departments?: Array<{ id: number; name_en?: string; name?: string }>;
  academicYears?: Array<{ id: number; name: string; is_current?: number }>;
  onNotify?: (type: 'success' | 'error', message: string) => void;
}) {
  const isFr = lang === 'fr';
  const currentYear = academicYears.find((y) => y.is_current === 1) || academicYears[0];
  const [sheets, setSheets] = useState<ProgressionSheet[]>([]);
  const [assignments, setAssignments] = useState<ProgressionAssignment[]>([]);
  const [monitoring, setMonitoring] = useState({
    totalAssigned: 0,
    downloaded: 0,
    submitted: 0,
    approved: 0,
    returned: 0,
    outstanding: 0,
    late: 0,
  });
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'sheets' | 'monitoring'>('sheets');
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<number[]>([]);
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [vpRemarks, setVpRemarks] = useState('');

  const [form, setForm] = useState({
    title: '',
    description: '',
    term: 'Term 1',
    academicYearId: currentYear ? String(currentYear.id) : '',
    departmentId: '',
    classId: '',
    subjectId: '',
    deadlineDate: '',
    autoAssignByScope: true,
    isPublished: true,
  });

  const [templateRows, setTemplateRows] = useState<TemplateRow[]>([
    { unit: 'Unit 1', topic: '', expectedContent: '', plannedDates: '', remarks: '' },
  ]);

  const notify = useCallback(
    (type: 'success' | 'error', msg: string) => {
      if (type === 'error') setLocalError(msg);
      else setLocalError('');
      onNotify?.(type, msg);
    },
    [onNotify]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiJson<{
        sheets?: ProgressionSheet[];
        assignments?: ProgressionAssignment[];
        monitoring?: typeof monitoring;
      }>('/api/school/progression-sheets');
      setSheets(Array.isArray(res.sheets) ? res.sheets : []);
      setAssignments(Array.isArray(res.assignments) ? res.assignments : []);
      if (res.monitoring) setMonitoring(res.monitoring);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title.trim());
      fd.append('description', form.description.trim());
      fd.append('term', form.term);
      if (form.academicYearId) fd.append('academicYearId', form.academicYearId);
      if (form.departmentId) fd.append('departmentId', form.departmentId);
      if (form.classId) fd.append('classId', form.classId);
      if (form.subjectId) fd.append('subjectId', form.subjectId);
      if (form.deadlineDate) fd.append('deadlineDate', form.deadlineDate);
      fd.append('autoAssignByScope', String(form.autoAssignByScope));
      fd.append('isPublished', String(form.isPublished));
      if (selectedTeacherIds.length > 0) {
        fd.append('teacherIds', JSON.stringify(selectedTeacherIds));
      }
      if (file) {
        fd.append('file', file);
      } else {
        fd.append('templateJson', JSON.stringify({ rows: templateRows.filter((r) => r.topic.trim() || r.expectedContent.trim()) }));
      }
      const res = await apiJson<{ assignedCount: number }>('/api/school/progression-sheets', {
        method: 'POST',
        body: fd,
      });
      notify('success', `Progression sheet saved (${res.assignedCount} teacher assignment(s)).`);
      setShowCreate(false);
      setFile(null);
      setSelectedTeacherIds([]);
      setForm((f) => ({ ...f, title: '', description: '' }));
      await loadData();
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(sheetId: number, inline = false) {
    try {
      const res = await fetchAuthenticatedBlob(
        `/api/school/progression-sheets/${sheetId}/download${inline ? '?inline=1' : ''}`
      );
      openBlobDocument(res.blobUrl, res.filename || `progression-sheet-${sheetId}.pdf`);
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function handleTogglePublish(sheet: ProgressionSheet) {
    try {
      await apiJson(`/api/school/progression-sheets/${sheet.id}/publish`, {
        method: 'PATCH',
        body: JSON.stringify({ publish: Number(sheet.is_published) !== 1 }),
      });
      notify('success', Number(sheet.is_published) === 1 ? 'Sheet unpublished.' : 'Sheet published to assigned teachers.');
      await loadData();
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function handleReplaceFile(sheetId: number, newFile: File) {
    try {
      const fd = new FormData();
      fd.append('file', newFile);
      await apiJson(`/api/school/progression-sheets/${sheetId}/file`, {
        method: 'PUT',
        body: fd,
      });
      notify('success', 'Progression sheet document replaced.');
      await loadData();
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function handleReview(assignmentId: number, status: 'APPROVED' | 'RETURNED') {
    try {
      await apiJson(`/api/school/progression-assignments/${assignmentId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ status, vpRemarks }),
      });
      setReviewingId(null);
      setVpRemarks('');
      notify('success', status === 'APPROVED' ? 'Submission approved.' : 'Submission returned for correction.');
      await loadData();
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  const teacherOptions = teachers.filter(
    (t) => !t.role || ['teacher', 'hod', 'academic_coordinator', 'vice_principal'].includes(t.role)
  );

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold flex items-center gap-2 text-slate-900 dark:text-white">
            <FileSpreadsheet className="w-5 h-5 text-[#0F2942] dark:text-amber-400" />
            {isFr ? 'Fiches de progression pédagogique' : 'Teacher Progression Sheets'}
          </h2>
          <p className="text-slate-600 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Créez, téléversez, distribuez et suivez les fiches de progression par enseignant, classe et matière.'
              : 'Create templates or upload PDF/Word progression sheets, assign them across teachers/classes/subjects, and monitor submissions.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163a5d]"
          >
            <Plus className="w-4 h-4" />
            {isFr ? 'Nouvelle fiche' : 'New Progression Sheet'}
          </button>
        </div>
      </div>

      {localError && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-3 py-2 text-rose-800 dark:text-rose-200">
          {localError}
        </div>
      )}

      {/* Monitoring KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Assigned', value: monitoring.totalAssigned, tone: 'text-slate-900 dark:text-white' },
          { label: 'Downloaded', value: monitoring.downloaded, tone: 'text-sky-700 dark:text-sky-300' },
          { label: 'Submitted', value: monitoring.submitted, tone: 'text-indigo-700 dark:text-indigo-300' },
          { label: 'Approved', value: monitoring.approved, tone: 'text-emerald-700 dark:text-emerald-300' },
          { label: 'Outstanding', value: monitoring.outstanding, tone: 'text-amber-700 dark:text-amber-300' },
          { label: 'Late', value: monitoring.late, tone: 'text-rose-700 dark:text-rose-300' },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">{k.label}</div>
            <div className={`text-xl font-bold mt-0.5 tabular-nums ${k.tone}`}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Create / Upload Form */}
      {showCreate && (
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="font-bold text-sm text-slate-900 dark:text-white">Create or Upload Progression Sheet</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              required
              placeholder="Sheet Title (e.g. Form 5 Maths Term 1 Progression)"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={form.term}
              onChange={(e) => setForm({ ...form, term: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Term 1">Term 1</option>
              <option value="Term 2">Term 2</option>
              <option value="Term 3">Term 3</option>
            </select>
            <input
              type="date"
              title="Submission deadline"
              value={form.deadlineDate}
              onChange={(e) => setForm({ ...form, deadlineDate: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={form.academicYearId}
              onChange={(e) => setForm({ ...form, academicYearId: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">All / Current Year</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
            <select
              value={form.departmentId}
              onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Department (Optional)</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name_en || d.name}</option>
              ))}
            </select>
            <select
              value={form.classId}
              onChange={(e) => setForm({ ...form, classId: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Class (Optional)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={form.subjectId}
              onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Subject (Optional)</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          <textarea
            rows={2}
            placeholder="Instructions or notes for assigned teachers..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />

          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-3 space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <Upload className="w-4 h-4" /> Upload PDF / Word Document (Optional)
              </div>
              <input
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-[11px]"
              />
              <p className="text-[11px] text-slate-500">
                Leave empty to generate a printable progression sheet from the editable syllabus template below.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2 max-h-40 overflow-y-auto">
              <div className="font-semibold">Assign Specific Teachers (Optional)</div>
              <div className="grid sm:grid-cols-2 gap-1.5">
                {teacherOptions.map((t) => (
                  <label key={t.id} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedTeacherIds.includes(t.id)}
                      onChange={(e) =>
                        setSelectedTeacherIds((prev) =>
                          e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)
                        )
                      }
                    />
                    <span className="truncate">{t.full_name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {!file && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Editable Syllabus Template Rows</span>
                <button
                  type="button"
                  onClick={() =>
                    setTemplateRows((prev) => [
                      ...prev,
                      { unit: `Unit ${prev.length + 1}`, topic: '', expectedContent: '', plannedDates: '', remarks: '' },
                    ])
                  }
                  className="text-sky-700 dark:text-sky-400 font-semibold hover:underline"
                >
                  + Add Row
                </button>
              </div>
              {templateRows.map((row, idx) => (
                <div key={idx} className="grid sm:grid-cols-5 gap-2">
                  <input
                    placeholder="Unit"
                    value={row.unit}
                    onChange={(e) =>
                      setTemplateRows((prev) => prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r)))
                    }
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    placeholder="Topic"
                    value={row.topic}
                    onChange={(e) =>
                      setTemplateRows((prev) => prev.map((r, i) => (i === idx ? { ...r, topic: e.target.value } : r)))
                    }
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    placeholder="Expected content"
                    value={row.expectedContent}
                    onChange={(e) =>
                      setTemplateRows((prev) => prev.map((r, i) => (i === idx ? { ...r, expectedContent: e.target.value } : r)))
                    }
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    placeholder="Planned dates"
                    value={row.plannedDates}
                    onChange={(e) =>
                      setTemplateRows((prev) => prev.map((r, i) => (i === idx ? { ...r, plannedDates: e.target.value } : r)))
                    }
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    placeholder="Remarks"
                    value={row.remarks}
                    onChange={(e) =>
                      setTemplateRows((prev) => prev.map((r, i) => (i === idx ? { ...r, remarks: e.target.value } : r)))
                    }
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.autoAssignByScope}
                onChange={(e) => setForm({ ...form, autoAssignByScope: e.target.checked })}
              />
              Auto-assign matching teachers by department / class / subject
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isPublished}
                onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
              />
              Publish immediately to teacher portals
            </label>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save & Distribute Sheet'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Sub-tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setSubTab('sheets')}
          className={`px-3 py-2 font-semibold border-b-2 ${subTab === 'sheets' ? 'border-[#0F2942] dark:border-amber-400 text-[#0F2942] dark:text-amber-300' : 'border-transparent text-slate-500'}`}
        >
          Issued Sheets ({sheets.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('monitoring')}
          className={`px-3 py-2 font-semibold border-b-2 ${subTab === 'monitoring' ? 'border-[#0F2942] dark:border-amber-400 text-[#0F2942] dark:text-amber-300' : 'border-transparent text-slate-500'}`}
        >
          Teacher Submissions &amp; Monitoring ({assignments.length})
        </button>
      </div>

      {loading ? (
        <div className="py-8 text-center text-slate-500">Loading progression sheets...</div>
      ) : subTab === 'sheets' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="p-3">Title &amp; Scope</th>
                <th className="p-3">Term / Deadline</th>
                <th className="p-3">Assigned / DL / Submitted</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sheets.length === 0 ? (
                <tr><td colSpan={5} className="p-6 text-center text-slate-500">No progression sheets created yet.</td></tr>
              ) : (
                sheets.map((s) => (
                  <tr key={s.id}>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{s.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {[s.department_name, s.class_name, s.subject_name, s.original_filename || 'System Template']
                          .filter(Boolean)
                          .join(' • ')}
                      </div>
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <div>{s.term}</div>
                      <div className="text-[11px] text-slate-500">Due: {s.deadline_date || '—'}</div>
                    </td>
                    <td className="p-3 tabular-nums">
                      {s.assigned_count} / {s.downloaded_count} / {s.submitted_count}
                      {s.late_count > 0 && <span className="ml-2 text-rose-600 font-semibold">({s.late_count} late)</span>}
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded font-semibold text-[11px] ${s.is_published ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                        {s.is_published ? 'Published' : 'Draft'}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex justify-end gap-1.5 flex-wrap">
                        <button type="button" onClick={() => handleDownload(s.id, true)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1" title="Preview">
                          <Eye className="w-3.5 h-3.5" /> Preview
                        </button>
                        <button type="button" onClick={() => handleDownload(s.id, false)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1" title="Download">
                          <Download className="w-3.5 h-3.5" /> PDF
                        </button>
                        <label className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1 cursor-pointer" title="Replace file">
                          <Upload className="w-3.5 h-3.5" /> Replace
                          <input
                            type="file"
                            accept=".pdf,.doc,.docx"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleReplaceFile(s.id, f);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => handleTogglePublish(s)}
                          className="px-2 py-1 rounded bg-[#0F2942] text-white inline-flex items-center gap-1"
                        >
                          {s.is_published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {s.is_published ? 'Unpublish' : 'Publish'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="p-3">Teacher</th>
                <th className="p-3">Sheet / Subject / Class</th>
                <th className="p-3">Downloads</th>
                <th className="p-3">Progress</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {assignments.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500">No teacher assignments yet.</td></tr>
              ) : (
                assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="p-3 font-semibold">{a.teacher_name}</td>
                    <td className="p-3">
                      <div className="font-semibold">{a.sheet_title}</div>
                      <div className="text-[11px] text-slate-500">
                        {[a.department_name, a.class_name, a.subject_name].filter(Boolean).join(' • ') || 'General'}
                      </div>
                    </td>
                    <td className="p-3 tabular-nums">
                      {a.download_count}× {a.downloaded_at ? `(${a.downloaded_at.slice(0, 10)})` : ''}
                    </td>
                    <td className="p-3">
                      {a.lessons_completed} done / {a.lessons_pending} pending
                      {a.teaching_challenges && <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{a.teaching_challenges}</div>}
                    </td>
                    <td className="p-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${a.submission_status === 'APPROVED' ? 'bg-emerald-100 text-emerald-800' : a.submission_status === 'RETURNED' ? 'bg-amber-100 text-amber-800' : a.submission_status === 'SUBMITTED' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-700'}`}>
                        {a.is_late === 1 && <Clock className="w-3 h-3 text-rose-600" />}
                        {a.submission_status}{a.is_late === 1 ? ' (LATE)' : ''}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      {reviewingId === a.id ? (
                        <div className="flex items-center justify-end gap-1">
                          <input
                            placeholder="VP remarks..."
                            value={vpRemarks}
                            onChange={(e) => setVpRemarks(e.target.value)}
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-36"
                          />
                          <button type="button" onClick={() => handleReview(a.id, 'APPROVED')} className="px-2 py-1 rounded bg-emerald-600 text-white" title="Approve">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => handleReview(a.id, 'RETURNED')} className="px-2 py-1 rounded bg-amber-600 text-white" title="Return">
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewingId(a.id);
                            setVpRemarks(a.vp_remarks || '');
                          }}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                        >
                          Review
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
