import { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  NotebookPen,
  Plus,
  RefreshCw,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { ReportCardPacket, TranslationCheckResult } from '../../types';
import { ReportCardDocument } from '../report-card/ReportCardDocument';

interface PrimaryManagementPanelProps {
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type PrimarySubTab = 'overview' | 'students' | 'subjects' | 'lessons_hw' | 'marks_reports';

export function PrimaryManagementPanel({ onNotify }: PrimaryManagementPanelProps) {
  const [subTab, setSubTab] = useState<PrimarySubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<Array<Record<string, unknown>>>([]);
  const [students, setStudents] = useState<Array<Record<string, unknown>>>([]);
  const [subjects, setSubjects] = useState<Array<Record<string, unknown>>>([]);
  const [lessonPlans, setLessonPlans] = useState<Array<Record<string, unknown>>>([]);
  const [homework, setHomework] = useState<Array<Record<string, unknown>>>([]);

  const [namingScheme, setNamingScheme] = useState('CLASS_1_6');
  const [presetStreams, setPresetStreams] = useState('A,B');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [termLabel, setTermLabel] = useState('Term 1');
  const [marksDraft, setMarksDraft] = useState<Record<number, { ca_score: string; exam_score: string; remarks: string }>>({});
  const [activePacket, setActivePacket] = useState<ReportCardPacket | null>(null);
  const [packetVersion, setPacketVersion] = useState<number | null>(null);
  const [packetTranslationCheck, setPacketTranslationCheck] = useState<TranslationCheckResult | null>(null);
  const [loadingPacketFor, setLoadingPacketFor] = useState<number | null>(null);

  const [newStudent, setNewStudent] = useState({
    full_name: '',
    date_of_birth: '',
    gender: 'Male',
    class_id: '',
    parent_name: '',
    parent_phone: '',
    parent_email: '',
    previous_school: '',
    medical_allergies: '',
  });
  const [bulkCsv, setBulkCsv] = useState('');
  const [newSubject, setNewSubject] = useState({ name_en: '', name_fr: '', code: '', coefficient: '1' });
  const [newLesson, setNewLesson] = useState({ class_id: '', subject_id: '', week_label: 'Week 1', title: '', objectives: '', lesson_notes: '' });
  const [newHw, setNewHw] = useState({ class_id: '', subject_id: '', title: '', instructions: '', due_date: new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10) });

  async function loadAll() {
    setLoading(true);
    try {
      const [clsRes, stuRes, subRes, lpRes, hwRes] = await Promise.all([
        apiJson<{ classes: Array<Record<string, unknown>> }>('/api/school/education/classes?levelCode=PRIMARY'),
        apiJson<{ students: Array<Record<string, unknown>> }>('/api/school/education/students?levelCode=PRIMARY'),
        apiJson<{ subjects: Array<Record<string, unknown>> }>('/api/school/education/primary/subjects'),
        apiJson<{ lessonPlans: Array<Record<string, unknown>> }>('/api/school/education/primary/lesson-plans'),
        apiJson<{ homework: Array<Record<string, unknown>> }>('/api/school/education/primary/homework'),
      ]);
      setClasses(clsRes.classes || []);
      setStudents(stuRes.students || []);
      setSubjects(subRes.subjects || []);
      setLessonPlans(lpRes.lessonPlans || []);
      setHomework(hwRes.homework || []);

      if (!selectedClassId && clsRes.classes?.length > 0) {
        const cid = String(clsRes.classes[0].id);
        setSelectedClassId(cid);
        setNewStudent((p) => ({ ...p, class_id: cid }));
        setNewLesson((p) => ({ ...p, class_id: cid }));
        setNewHw((p) => ({ ...p, class_id: cid }));
      }
      if (!selectedSubjectId && subRes.subjects?.length > 0) {
        const sid = String(subRes.subjects[0].id);
        setSelectedSubjectId(sid);
        setNewLesson((p) => ({ ...p, subject_id: sid }));
        setNewHw((p) => ({ ...p, subject_id: sid }));
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleApplyPreset() {
    try {
      const streams = presetStreams.split(',').map((s) => s.trim()).filter(Boolean);
      const res = await apiJson<{ classesCreated: number; subjectsCreated: number }>('/api/school/education/apply-preset', {
        method: 'POST',
        body: JSON.stringify({ levelCode: 'PRIMARY', namingScheme, streams }),
      });
      onNotify('success', `Primary preset applied: ${res.classesCreated} classes and ${res.subjectsCreated} subjects created.`);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleRegisterStudent(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiJson<{ student_reg_no: string }>('/api/school/education/students', {
        method: 'POST',
        body: JSON.stringify({ ...newStudent, levelCode: 'PRIMARY', class_id: Number(newStudent.class_id) }),
      });
      onNotify('success', `Primary pupil registered! Admission No: ${res.student_reg_no}`);
      setNewStudent({ ...newStudent, full_name: '', date_of_birth: '', parent_name: '', parent_phone: '', parent_email: '', medical_allergies: '' });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleBulkImport() {
    const lines = bulkCsv.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0 || !newStudent.class_id) {
      onNotify('error', 'Select a target class and paste CSV lines: Full Name, Gender, Parent Name, Parent Phone');
      return;
    }
    const payload = lines.map((line) => {
      const [full_name, gender, parent_name, parent_phone] = line.split(',').map((c) => c.trim());
      return { full_name, gender: gender || 'Male', parent_name: parent_name || 'Guardian', parent_phone: parent_phone || '', class_id: Number(newStudent.class_id) };
    });
    try {
      const res = await apiJson<{ importedCount: number; errorCount: number }>('/api/school/education/students/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ levelCode: 'PRIMARY', students: payload }),
      });
      onNotify('success', `Bulk import finished: ${res.importedCount} imported, ${res.errorCount} errors.`);
      setBulkCsv('');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleAddSubject(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/school/education/primary/subjects', {
        method: 'POST',
        body: JSON.stringify({ ...newSubject, coefficient: Number(newSubject.coefficient) }),
      });
      onNotify('success', `Primary subject "${newSubject.name_en}" created.`);
      setNewSubject({ name_en: '', name_fr: '', code: '', coefficient: '1' });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleAddLesson(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/school/education/primary/lesson-plans', {
        method: 'POST',
        body: JSON.stringify({
          ...newLesson,
          class_id: Number(newLesson.class_id),
          subject_id: newLesson.subject_id ? Number(newLesson.subject_id) : null,
        }),
      });
      onNotify('success', 'Lesson plan saved.');
      setNewLesson({ ...newLesson, title: '', objectives: '', lesson_notes: '' });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleAddHomework(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/school/education/primary/homework', {
        method: 'POST',
        body: JSON.stringify({
          ...newHw,
          class_id: Number(newHw.class_id),
          subject_id: newHw.subject_id ? Number(newHw.subject_id) : null,
        }),
      });
      onNotify('success', 'Homework published to parents.');
      setNewHw({ ...newHw, title: '', instructions: '' });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveMarks() {
    if (!selectedClassId || !selectedSubjectId) return;
    const classStudents = students.filter((s) => String(s.class_id) === selectedClassId);
    const entries = classStudents.map((s) => {
      const d = marksDraft[Number(s.id)] || { ca_score: '0', exam_score: '0', remarks: '' };
      return {
        student_id: Number(s.id),
        ca_score: Number(d.ca_score || 0),
        exam_score: Number(d.exam_score || 0),
        end_of_term: Number(d.exam_score || 0),
        remarks: d.remarks,
      };
    });
    try {
      await apiJson('/api/school/education/primary/results', {
        method: 'POST',
        body: JSON.stringify({
          class_id: Number(selectedClassId),
          subject_id: Number(selectedSubjectId),
          term_label: termLabel,
          entries,
          status: 'SUBMITTED',
        }),
      });
      onNotify('success', `Saved weighted Primary marks for ${entries.length} pupils.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleApproveResults() {
    if (!selectedClassId) return;
    try {
      await apiJson('/api/school/education/primary/results/approve', {
        method: 'POST',
        body: JSON.stringify({ class_id: Number(selectedClassId), term_label: termLabel }),
      });
      onNotify('success', `Approved and published ${termLabel} Primary results.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleDownloadPrimaryPdf(studentId: number) {
    try {
      const fetched = await fetchAuthenticatedBlob(
        `/api/school/education/primary/report-cards/${studentId}/pdf?termLabel=${encodeURIComponent(termLabel)}&lang=bilingual`
      );
      openBlobDocument(fetched.blobUrl, fetched.filename || `primary-report-${studentId}.pdf`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function openFullReportCardPacket(studentId: number, versionNumber?: number) {
    setLoadingPacketFor(studentId);
    try {
      const url = versionNumber
        ? `/api/students/${studentId}/report-card/versions/${versionNumber}?term=${encodeURIComponent(termLabel)}&format=json`
        : `/api/students/${studentId}/report-card?term=${encodeURIComponent(termLabel)}&format=json`;
      const res = await apiJson<{
        packet: ReportCardPacket;
        translationCheck?: TranslationCheckResult;
      }>(url);
      setActivePacket(res.packet);
      setPacketVersion(res.packet.versionNumber);
      setPacketTranslationCheck(res.translationCheck ?? null);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoadingPacketFor(null);
    }
  }

  const classPupils = students.filter((s) => !selectedClassId || String(s.class_id) === selectedClassId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <GraduationCap className="w-6 h-6 text-sky-600" />
            Primary School Management (Classes 1–6)
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Manage Primary classes and streams (A/B/C), bulk admission import, bilingual subjects, lesson plans, homework, weighted CA/exams, and printable A4 bilingual report cards.
          </p>
        </div>
        <button type="button" onClick={() => void loadAll()} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'overview' as const, label: 'Classes & Streams', icon: GraduationCap },
          { id: 'students' as const, label: 'Pupils & Bulk Import', icon: UserPlus },
          { id: 'subjects' as const, label: 'Bilingual Subjects', icon: BookOpen },
          { id: 'lessons_hw' as const, label: 'Lesson Plans & Homework', icon: NotebookPen },
          { id: 'marks_reports' as const, label: 'Exams & A4 Report Cards', icon: FileText },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg ${
                subTab === t.id
                  ? 'bg-[#0F2942] text-white dark:bg-sky-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading && <p className="text-sm text-slate-500">Loading Primary module...</p>}

      {!loading && subTab === 'overview' && (
        <div className="space-y-5">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-end gap-3 text-xs">
            <div>
              <label className="text-slate-500 block mb-1">Naming Convention</label>
              <select value={namingScheme} onChange={(e) => setNamingScheme(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <option value="CLASS_1_6">Class 1 – Class 6</option>
                <option value="PRIMARY_1_6">Primary 1 – Primary 6</option>
                <option value="STANDARD_1_6">Standard 1 – Standard 6</option>
              </select>
            </div>
            <div>
              <label className="text-slate-500 block mb-1">Streams (CSV)</label>
              <input value={presetStreams} onChange={(e) => setPresetStreams(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 w-28" />
            </div>
            <button type="button" onClick={() => void handleApplyPreset()} className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold rounded-lg bg-sky-700 text-white hover:bg-sky-800">
              <Sparkles className="w-3.5 h-3.5" /> Provision Primary Preset + 14 Subjects
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {classes.map((c) => (
              <div key={String(c.id)} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="font-bold text-sm">{String(c.name)} {c.stream_label ? `(${String(c.stream_label)})` : ''}</div>
                <div className="text-xs text-slate-500">{String(c.name_fr || '')}</div>
                <div className="mt-2 text-xs text-slate-600 dark:text-slate-400">{String(c.student_count ?? 0)} pupils enrolled</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && subTab === 'students' && (
        <div className="space-y-5">
          <form onSubmit={handleRegisterStudent} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
            <h3 className="text-sm font-bold flex items-center gap-2"><UserPlus className="w-4 h-4" /> Register Primary Pupil</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <input required placeholder="Full Name" value={newStudent.full_name} onChange={(e) => setNewStudent({ ...newStudent, full_name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input type="date" value={newStudent.date_of_birth} onChange={(e) => setNewStudent({ ...newStudent, date_of_birth: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <select required value={newStudent.class_id} onChange={(e) => setNewStudent({ ...newStudent, class_id: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <option value="">Select Class</option>
                {classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)} {String(c.stream_label || '')}</option>)}
              </select>
              <input required placeholder="Parent Name" value={newStudent.parent_name} onChange={(e) => setNewStudent({ ...newStudent, parent_name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input required placeholder="Parent Phone" value={newStudent.parent_phone} onChange={(e) => setNewStudent({ ...newStudent, parent_phone: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <button type="submit" className="px-4 py-2 font-semibold rounded-lg bg-emerald-600 text-white">Register Pupil</button>
            </div>
          </form>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 text-xs">
            <h3 className="text-sm font-bold flex items-center gap-2"><FileSpreadsheet className="w-4 h-4" /> Bulk CSV Admission Import</h3>
            <p className="text-slate-500">One pupil per line: Full Name, Gender, Parent Name, Parent Phone (imports into selected class above).</p>
            <textarea rows={3} value={bulkCsv} onChange={(e) => setBulkCsv(e.target.value)} placeholder="Amina Bello, Female, Bello Moussa, 677001122" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono" />
            <button type="button" onClick={() => void handleBulkImport()} className="px-4 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">Run Bulk Import</button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr><th className="p-3">Admission No</th><th className="p-3">Pupil Name</th><th className="p-3">Class</th><th className="p-3">Parent / Phone</th></tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={String(s.id)} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="p-3 font-mono">{String(s.student_reg_no)}</td>
                    <td className="p-3 font-semibold">{String(s.full_name)}</td>
                    <td className="p-3">{String(s.class_name || '')} {String(s.class_stream || '')}</td>
                    <td className="p-3">{String(s.parent_name || '')} · {String(s.parent_phone || '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && subTab === 'subjects' && (
        <div className="space-y-4">
          <form onSubmit={handleAddSubject} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 md:grid-cols-5 gap-2 text-xs">
            <input required placeholder="Subject Name (EN)" value={newSubject.name_en} onChange={(e) => setNewSubject({ ...newSubject, name_en: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input placeholder="Matière (FR)" value={newSubject.name_fr} onChange={(e) => setNewSubject({ ...newSubject, name_fr: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input placeholder="Code (e.g. PRI_NAT)" value={newSubject.code} onChange={(e) => setNewSubject({ ...newSubject, code: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input type="number" step="0.5" placeholder="Coeff" value={newSubject.coefficient} onChange={(e) => setNewSubject({ ...newSubject, coefficient: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <button type="submit" className="inline-flex items-center justify-center gap-1 px-3 py-2 font-semibold rounded-lg bg-[#0F2942] text-white"><Plus className="w-3.5 h-3.5" /> Add Subject</button>
          </form>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {subjects.map((sub) => (
              <div key={String(sub.id)} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
                <div className="flex justify-between font-bold">
                  <span>{String(sub.name_en || sub.name)}</span>
                  <span className="font-mono text-slate-500">Coef {String(sub.coefficient)}</span>
                </div>
                <div className="text-slate-500">{String(sub.name_fr || '')}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && subTab === 'lessons_hw' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
          <div className="space-y-3">
            <form onSubmit={handleAddLesson} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <h3 className="text-sm font-bold flex items-center gap-2"><NotebookPen className="w-4 h-4" /> Create Lesson Plan / Note</h3>
              <div className="grid grid-cols-2 gap-2">
                <select value={newLesson.class_id} onChange={(e) => setNewLesson({ ...newLesson, class_id: e.target.value })} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                  {classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}
                </select>
                <select value={newLesson.subject_id} onChange={(e) => setNewLesson({ ...newLesson, subject_id: e.target.value })} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                  {subjects.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.name_en || s.name)}</option>)}
                </select>
              </div>
              <input required placeholder="Lesson Title" value={newLesson.title} onChange={(e) => setNewLesson({ ...newLesson, title: e.target.value })} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <textarea rows={2} placeholder="Objectives & Notes" value={newLesson.lesson_notes} onChange={(e) => setNewLesson({ ...newLesson, lesson_notes: e.target.value })} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <button type="submit" className="px-3 py-1.5 font-semibold rounded bg-[#0F2942] text-white">Save Lesson Plan</button>
            </form>
            <div className="space-y-2">
              {lessonPlans.map((lp) => (
                <div key={String(lp.id)} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <div className="font-bold">{String(lp.title)}</div>
                  <div className="text-slate-500">{String(lp.class_name)} · {String(lp.subject_name || 'General')} · {String(lp.week_label)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <form onSubmit={handleAddHomework} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <h3 className="text-sm font-bold flex items-center gap-2"><ClipboardList className="w-4 h-4" /> Assign Homework / Class Activity</h3>
              <div className="grid grid-cols-2 gap-2">
                <select value={newHw.class_id} onChange={(e) => setNewHw({ ...newHw, class_id: e.target.value })} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                  {classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}
                </select>
                <select value={newHw.subject_id} onChange={(e) => setNewHw({ ...newHw, subject_id: e.target.value })} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                  {subjects.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.name_en || s.name)}</option>)}
                </select>
              </div>
              <input required placeholder="Homework Title" value={newHw.title} onChange={(e) => setNewHw({ ...newHw, title: e.target.value })} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <textarea rows={2} placeholder="Instructions for pupils & parents" value={newHw.instructions} onChange={(e) => setNewHw({ ...newHw, instructions: e.target.value })} className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input type="date" value={newHw.due_date} onChange={(e) => setNewHw({ ...newHw, due_date: e.target.value })} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <button type="submit" className="ml-2 px-3 py-1.5 font-semibold rounded bg-sky-700 text-white">Publish Homework</button>
            </form>
            <div className="space-y-2">
              {homework.map((hw) => (
                <div key={String(hw.id)} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <div className="font-bold">{String(hw.title)}</div>
                  <div className="text-slate-500">{String(hw.class_name)} · Due: {String(hw.due_date || '—')}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {!loading && subTab === 'marks_reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              {classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)} {String(c.stream_label || '')}</option>)}
            </select>
            <select value={selectedSubjectId} onChange={(e) => setSelectedSubjectId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              {subjects.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.name_en || s.name)}</option>)}
            </select>
            <select value={termLabel} onChange={(e) => setTermLabel(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option value="Term 1">Term 1</option>
              <option value="Term 2">Term 2</option>
              <option value="Term 3">Term 3</option>
            </select>
            <button type="button" onClick={() => void handleSaveMarks()} className="px-3 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">Save Weighted Marks</button>
            <button type="button" onClick={() => void handleApproveResults()} className="inline-flex items-center gap-1 px-3 py-2 font-semibold rounded-lg bg-emerald-600 text-white">
              <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Publish
            </button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="p-3">Pupil</th>
                  <th className="p-3">CA (/20)</th>
                  <th className="p-3">Exam (/20)</th>
                  <th className="p-3">Remark</th>
                  <th className="p-3 text-right">A4 Report Card</th>
                </tr>
              </thead>
              <tbody>
                {classPupils.map((s) => {
                  const sid = Number(s.id);
                  const d = marksDraft[sid] || { ca_score: '', exam_score: '', remarks: '' };
                  return (
                    <tr key={sid} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="p-3 font-semibold">{String(s.full_name)}</td>
                      <td className="p-3">
                        <input type="number" step="0.25" min="0" max="20" value={d.ca_score} onChange={(e) => setMarksDraft({ ...marksDraft, [sid]: { ...d, ca_score: e.target.value } })} className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      </td>
                      <td className="p-3">
                        <input type="number" step="0.25" min="0" max="20" value={d.exam_score} onChange={(e) => setMarksDraft({ ...marksDraft, [sid]: { ...d, exam_score: e.target.value } })} className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      </td>
                      <td className="p-3">
                        <input placeholder="Optional remark" value={d.remarks} onChange={(e) => setMarksDraft({ ...marksDraft, [sid]: { ...d, remarks: e.target.value } })} className="w-40 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      </td>
                      <td className="p-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={loadingPacketFor === sid}
                            onClick={() => void openFullReportCardPacket(sid)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0369A1] text-white font-semibold disabled:opacity-50"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            {loadingPacketFor === sid ? 'Loading...' : 'Full Report Card'}
                          </button>
                          <button type="button" onClick={() => void handleDownloadPrimaryPdf(sid)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-300 dark:border-sky-800 text-sky-800 dark:text-sky-200 font-semibold">
                            <Download className="w-3.5 h-3.5" /> Quick PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {classPupils.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-500">
                      No pupils enrolled in this class yet. Register pupils first to generate report cards.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {activePacket && (
            <div className="space-y-2 rounded-xl border border-sky-200 dark:border-sky-900/50 bg-sky-50/40 dark:bg-sky-950/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0369A1] dark:text-sky-300">
                  Primary Royal Sky Edition — Full Multi-Page Report Card Packet
                </span>
                <button
                  type="button"
                  onClick={() => setActivePacket(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5" /> Close Packet
                </button>
              </div>
              <ReportCardDocument
                packet={activePacket}
                selectedVersion={packetVersion}
                translationCheck={packetTranslationCheck}
                canEditDraft
                canOverrideGrades
                canApprovePublish
                canExportOfficial
                onSelectVersion={(v) => void openFullReportCardPacket(activePacket.student.id, v)}
                onPacketUpdated={(nextPacket, nextCheck) => {
                  setActivePacket(nextPacket);
                  setPacketVersion(nextPacket.versionNumber);
                  if (nextCheck) setPacketTranslationCheck(nextCheck);
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
