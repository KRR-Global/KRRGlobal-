import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  NotebookPen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { ReportCardPacket, TranslationCheckResult } from '../../types';
import { ReportCardDocument } from '../report-card/ReportCardDocument';

interface PrimaryManagementPanelProps {
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type PrimarySubTab = 'overview' | 'students' | 'attendance' | 'subjects' | 'lessons_hw' | 'marks_reports' | 'promotions';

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
  const [newClass, setNewClass] = useState({ name: '', name_fr: '', stream_label: 'A', capacity: '40' });
  const [editingClassId, setEditingClassId] = useState<number | null>(null);
  const [editClassForm, setEditClassForm] = useState({ name: '', name_fr: '', stream_label: '', capacity: '40' });
  const [pupilSearch, setPupilSearch] = useState('');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attDraft, setAttDraft] = useState<Record<number, { status: string; note: string }>>({});
  const [editingSubjectId, setEditingSubjectId] = useState<number | null>(null);
  const [editSubjectForm, setEditSubjectForm] = useState({ name_en: '', name_fr: '', code: '', coefficient: '1' });
  const [savedMarksMeta, setSavedMarksMeta] = useState<Record<number, { total: number; grade: string; status: string; published: number }>>({});
  const [weightsForm, setWeightsForm] = useState({ exercises_pct: 10, assignments_pct: 10, ca_pct: 10, tests_pct: 10, midterm_pct: 20, end_of_term_pct: 40, end_of_year_pct: 0, max_score: 20, passing_score: 10 });
  const [promoCandidates, setPromoCandidates] = useState<Array<Record<string, unknown>>>([]);
  const [promoTargetClassId, setPromoTargetClassId] = useState('');
  const [promotionsList, setPromotionsList] = useState<Array<Record<string, unknown>>>([]);
  const [allSchoolClasses, setAllSchoolClasses] = useState<Array<Record<string, unknown>>>([]);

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

  async function loadPrimaryAttendance(classId: string, date: string) {
    if (!classId) return;
    try {
      const res = await apiJson<{ records: Array<Record<string, unknown>> }>(
        `/api/school/education/primary/attendance?classId=${encodeURIComponent(classId)}&date=${encodeURIComponent(date)}`
      );
      const next: Record<number, { status: string; note: string }> = {};
      for (const r of res.records || []) {
        next[Number(r.student_id)] = { status: String(r.status || 'PRESENT'), note: String(r.note || '') };
      }
      setAttDraft(next);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function loadPrimaryMarks(classId: string, subjectId: string, term: string) {
    if (!classId || !subjectId) return;
    try {
      const res = await apiJson<{ results: Array<Record<string, unknown>> }>(
        `/api/school/education/primary/results?classId=${encodeURIComponent(classId)}&subjectId=${encodeURIComponent(subjectId)}&termLabel=${encodeURIComponent(term)}`
      );
      const nextDraft: Record<number, { ca_score: string; exam_score: string; remarks: string }> = {};
      const nextMeta: Record<number, { total: number; grade: string; status: string; published: number }> = {};
      for (const r of res.results || []) {
        const sid = Number(r.student_id);
        nextDraft[sid] = {
          ca_score: r.ca_score !== null && r.ca_score !== undefined ? String(r.ca_score) : '',
          exam_score: r.exam_score !== null && r.exam_score !== undefined ? String(r.exam_score) : '',
          remarks: String(r.remarks || ''),
        };
        nextMeta[sid] = {
          total: Number(r.total_score ?? 0),
          grade: String(r.grade_letter || ''),
          status: String(r.submission_status || 'DRAFT'),
          published: Number(r.is_published ?? 0),
        };
      }
      setMarksDraft(nextDraft);
      setSavedMarksMeta(nextMeta);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function loadWeights() {
    try {
      const res = await apiJson<{ weights: Record<string, unknown> }>(
        `/api/school/education/primary/weights?termLabel=${encodeURIComponent(termLabel)}`
      );
      const w = res.weights || {};
      setWeightsForm({
        exercises_pct: Number(w.exercises_pct ?? 10),
        assignments_pct: Number(w.assignments_pct ?? 10),
        ca_pct: Number(w.ca_pct ?? 10),
        tests_pct: Number(w.tests_pct ?? 10),
        midterm_pct: Number(w.midterm_pct ?? 20),
        end_of_term_pct: Number(w.end_of_term_pct ?? 40),
        end_of_year_pct: Number(w.end_of_year_pct ?? 0),
        max_score: Number(w.max_score ?? 20),
        passing_score: Number(w.passing_score ?? 10),
      });
    } catch {
      // ignore if weights table empty
    }
  }

  async function loadPromotions() {
    try {
      const [candRes, promoRes, clsAllRes] = await Promise.all([
        apiJson<{ candidates: Array<Record<string, unknown>> }>(
          `/api/school/education/promotions/candidates?levelCode=PRIMARY${selectedClassId ? `&classId=${encodeURIComponent(selectedClassId)}` : ''}`
        ),
        apiJson<{ promotions: Array<Record<string, unknown>> }>('/api/school/education/promotions'),
        apiJson<{ classes: Array<Record<string, unknown>> }>('/api/school/education/classes'),
      ]);
      setPromoCandidates(candRes.candidates || []);
      setPromotionsList(promoRes.promotions || []);
      setAllSchoolClasses(clsAllRes.classes || []);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  useEffect(() => {
    if (subTab === 'attendance' && selectedClassId) void loadPrimaryAttendance(selectedClassId, attDate);
    if (subTab === 'marks_reports' && selectedClassId && selectedSubjectId) {
      void loadPrimaryMarks(selectedClassId, selectedSubjectId, termLabel);
      void loadWeights();
    }
    if (subTab === 'promotions') void loadPromotions();
  }, [subTab, selectedClassId, selectedSubjectId, termLabel, attDate]);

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

  async function handleSaveMarks(status: 'DRAFT' | 'SUBMITTED' = 'SUBMITTED') {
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
          status,
        }),
      });
      onNotify('success', `Saved weighted Primary marks (${status}) for ${entries.length} pupils.`);
      await loadPrimaryMarks(selectedClassId, selectedSubjectId, termLabel);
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
      if (selectedSubjectId) await loadPrimaryMarks(selectedClassId, selectedSubjectId, termLabel);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/school/education/classes', {
        method: 'POST',
        body: JSON.stringify({
          levelCode: 'PRIMARY',
          name: newClass.name,
          name_fr: newClass.name_fr,
          stream_label: newClass.stream_label,
          capacity: Number(newClass.capacity || 40),
        }),
      });
      onNotify('success', `Primary class "${newClass.name}" created.`);
      setNewClass({ name: '', name_fr: '', stream_label: 'A', capacity: '40' });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleUpdateClass(id: number) {
    try {
      await apiJson(`/api/school/education/classes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editClassForm.name,
          name_fr: editClassForm.name_fr,
          stream_label: editClassForm.stream_label,
          capacity: Number(editClassForm.capacity || 40),
        }),
      });
      onNotify('success', 'Primary class updated.');
      setEditingClassId(null);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleDeleteClass(id: number) {
    try {
      const res = await apiJson<{ archived?: boolean; message?: string }>(`/api/school/education/classes/${id}`, {
        method: 'DELETE',
      });
      onNotify('success', res.archived ? res.message || 'Class archived.' : 'Primary class deleted.');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveAttendance() {
    if (!selectedClassId) return;
    const entries = classPupils.map((s) => ({
      student_id: Number(s.id),
      status: attDraft[Number(s.id)]?.status || 'PRESENT',
      note: attDraft[Number(s.id)]?.note || '',
    }));
    try {
      await apiJson('/api/school/education/primary/attendance', {
        method: 'POST',
        body: JSON.stringify({ class_id: Number(selectedClassId), attendance_date: attDate, entries }),
      });
      onNotify('success', `Saved daily Primary attendance for ${entries.length} pupils.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleUpdateSubject(id: number) {
    try {
      await apiJson(`/api/school/education/primary/subjects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...editSubjectForm, coefficient: Number(editSubjectForm.coefficient || 1) }),
      });
      onNotify('success', 'Primary subject updated.');
      setEditingSubjectId(null);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleDeleteSubject(id: number) {
    try {
      const res = await apiJson<{ archived?: boolean }>(`/api/school/education/primary/subjects/${id}`, {
        method: 'DELETE',
      });
      onNotify('success', res.archived ? 'Subject archived (linked to recorded marks).' : 'Primary subject deleted.');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleDeleteLessonPlan(id: number) {
    try {
      await apiJson(`/api/school/education/primary/lesson-plans/${id}`, { method: 'DELETE' });
      onNotify('success', 'Lesson plan deleted.');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleDeleteHomework(id: number) {
    try {
      await apiJson(`/api/school/education/primary/homework/${id}`, { method: 'DELETE' });
      onNotify('success', 'Homework deleted.');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveWeights() {
    try {
      await apiJson('/api/school/education/primary/weights', {
        method: 'PUT',
        body: JSON.stringify({ term_label: termLabel, ...weightsForm }),
      });
      onNotify('success', `Saved Primary assessment weights for ${termLabel}.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleRequestPromotion(studentId: number, decision: string, avg: unknown, att: unknown) {
    try {
      await apiJson('/api/school/education/promotions/request', {
        method: 'POST',
        body: JSON.stringify({
          levelCode: 'PRIMARY',
          student_id: studentId,
          to_class_id: promoTargetClassId ? Number(promoTargetClassId) : null,
          decision,
          average_score: avg !== null && avg !== undefined ? Number(avg) : null,
          attendance_rate: Number(att || 0),
        }),
      });
      onNotify('success', `Promotion request (${decision}) submitted for Head Teacher approval.`);
      await loadPromotions();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleApprovePromotion(promoId: number, action: 'APPROVE' | 'REJECT') {
    try {
      await apiJson('/api/school/education/promotions/approve', {
        method: 'POST',
        body: JSON.stringify({ promotion_id: promoId, action }),
      });
      onNotify('success', action === 'APPROVE' ? 'Pupil promotion approved.' : 'Promotion request rejected.');
      await loadPromotions();
      await loadAll();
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
  const filteredPupils = students.filter((s) => {
    const q = pupilSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      String(s.full_name || '').toLowerCase().includes(q) ||
      String(s.student_reg_no || '').toLowerCase().includes(q) ||
      String(s.parent_name || '').toLowerCase().includes(q) ||
      String(s.class_name || '').toLowerCase().includes(q)
    );
  });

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
          { id: 'attendance' as const, label: 'Daily Attendance', icon: CalendarCheck },
          { id: 'subjects' as const, label: 'Bilingual Subjects', icon: BookOpen },
          { id: 'lessons_hw' as const, label: 'Lesson Plans & Homework', icon: NotebookPen },
          { id: 'marks_reports' as const, label: 'Exams & A4 Report Cards', icon: FileText },
          { id: 'promotions' as const, label: 'Promotions', icon: ArrowRightLeft },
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
          <form onSubmit={handleCreateClass} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
            <h3 className="text-sm font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Add Primary Class / Stream</h3>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
              <input required placeholder="Class name (e.g. Class 1)" value={newClass.name} onChange={(e) => setNewClass({ ...newClass, name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input placeholder="French name (e.g. SIL)" value={newClass.name_fr} onChange={(e) => setNewClass({ ...newClass, name_fr: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input placeholder="Stream (A/B)" value={newClass.stream_label} onChange={(e) => setNewClass({ ...newClass, stream_label: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input type="number" placeholder="Capacity" value={newClass.capacity} onChange={(e) => setNewClass({ ...newClass, capacity: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <button type="submit" className="px-3 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">Create Class</button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {classes.map((c) => {
              const cid = Number(c.id);
              const isEditing = editingClassId === cid;
              return (
                <div key={cid} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                  {isEditing ? (
                    <div className="space-y-1.5 text-xs">
                      <input value={editClassForm.name} onChange={(e) => setEditClassForm({ ...editClassForm, name: e.target.value })} className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      <input value={editClassForm.name_fr} onChange={(e) => setEditClassForm({ ...editClassForm, name_fr: e.target.value })} placeholder="French name" className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      <div className="grid grid-cols-2 gap-1">
                        <input value={editClassForm.stream_label} onChange={(e) => setEditClassForm({ ...editClassForm, stream_label: e.target.value })} placeholder="Stream" className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                        <input type="number" value={editClassForm.capacity} onChange={(e) => setEditClassForm({ ...editClassForm, capacity: e.target.value })} placeholder="Cap" className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => void handleUpdateClass(cid)} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold">Save</button>
                        <button type="button" onClick={() => setEditingClassId(null)} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-sm">{String(c.name)} {c.stream_label ? `(${String(c.stream_label)})` : ''}</div>
                          <div className="text-xs text-slate-500">{String(c.name_fr || '')}</div>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            aria-label="Edit class"
                            onClick={() => {
                              setEditingClassId(cid);
                              setEditClassForm({
                                name: String(c.name || ''),
                                name_fr: String(c.name_fr || ''),
                                stream_label: String(c.stream_label || ''),
                                capacity: String(c.capacity ?? 40),
                              });
                            }}
                            className="p-1 rounded border border-slate-200 dark:border-slate-700"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button type="button" aria-label="Delete class" onClick={() => void handleDeleteClass(cid)} className="p-1 rounded border border-rose-200 text-rose-600 dark:border-rose-900">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 text-xs text-slate-600 dark:text-slate-400">{String(c.student_count ?? 0)} pupils enrolled</div>
                    </>
                  )}
                </div>
              );
            })}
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

          <div className="flex items-center gap-2 text-xs">
            <div className="relative max-w-xs w-full">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input value={pupilSearch} onChange={(e) => setPupilSearch(e.target.value)} placeholder="Search pupil, admission no, parent..." className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            </div>
            <span className="text-slate-500">{filteredPupils.length} of {students.length} pupil(s)</span>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr><th className="p-3">Admission No</th><th className="p-3">Pupil Name</th><th className="p-3">Class</th><th className="p-3">Parent / Phone</th></tr>
              </thead>
              <tbody>
                {filteredPupils.map((s) => (
                  <tr key={String(s.id)} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="p-3 font-mono">{String(s.student_reg_no)}</td>
                    <td className="p-3 font-semibold">{String(s.full_name)}</td>
                    <td className="p-3">{String(s.class_name || '')} {String(s.class_stream || '')}</td>
                    <td className="p-3">{String(s.parent_name || '')} · {String(s.parent_phone || '')}</td>
                  </tr>
                ))}
                {filteredPupils.length === 0 && (
                  <tr><td colSpan={4} className="p-6 text-center text-slate-500">No matching Primary pupils found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && subTab === 'attendance' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              {classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)} {String(c.stream_label || '')}</option>)}
            </select>
            <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            <button type="button" onClick={() => void handleSaveAttendance()} className="px-4 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">Save Daily Attendance</button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {classPupils.map((s) => {
              const sid = Number(s.id);
              const cur = attDraft[sid] || { status: 'PRESENT', note: '' };
              return (
                <div key={sid} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold">{String(s.full_name)}</span>
                    <span className="ml-2 font-mono text-slate-500">{String(s.student_reg_no)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select value={cur.status} onChange={(e) => setAttDraft({ ...attDraft, [sid]: { ...cur, status: e.target.value } })} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                      <option value="PRESENT">Present</option>
                      <option value="ABSENT">Absent</option>
                      <option value="LATE">Late</option>
                      <option value="EXCUSED">Excused</option>
                    </select>
                    <input placeholder="Note" value={cur.note} onChange={(e) => setAttDraft({ ...attDraft, [sid]: { ...cur, note: e.target.value } })} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 w-40" />
                  </div>
                </div>
              );
            })}
            {classPupils.length === 0 && <p className="p-6 text-center text-xs text-slate-500">No pupils in selected class.</p>}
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
            {subjects.map((sub) => {
              const sid = Number(sub.id);
              const isEditing = editingSubjectId === sid;
              return (
                <div key={sid} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs space-y-2">
                  {isEditing ? (
                    <div className="space-y-1.5">
                      <input value={editSubjectForm.name_en} onChange={(e) => setEditSubjectForm({ ...editSubjectForm, name_en: e.target.value })} className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      <input value={editSubjectForm.name_fr} onChange={(e) => setEditSubjectForm({ ...editSubjectForm, name_fr: e.target.value })} className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      <div className="grid grid-cols-2 gap-1">
                        <input value={editSubjectForm.code} onChange={(e) => setEditSubjectForm({ ...editSubjectForm, code: e.target.value })} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                        <input type="number" step="0.5" value={editSubjectForm.coefficient} onChange={(e) => setEditSubjectForm({ ...editSubjectForm, coefficient: e.target.value })} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => void handleUpdateSubject(sid)} className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold">Save</button>
                        <button type="button" onClick={() => setEditingSubjectId(null)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold">{String(sub.name_en || sub.name)} <span className="font-mono text-slate-500">Coef {String(sub.coefficient)}</span></div>
                        <div className="text-slate-500">{String(sub.name_fr || '')}</div>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          aria-label="Edit subject"
                          onClick={() => {
                            setEditingSubjectId(sid);
                            setEditSubjectForm({
                              name_en: String(sub.name_en || sub.name || ''),
                              name_fr: String(sub.name_fr || ''),
                              code: String(sub.code || ''),
                              coefficient: String(sub.coefficient ?? 1),
                            });
                          }}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button type="button" aria-label="Delete subject" onClick={() => void handleDeleteSubject(sid)} className="p-1 rounded border border-rose-200 text-rose-600 dark:border-rose-900">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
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
                <div key={String(lp.id)} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold">{String(lp.title)}</div>
                    <div className="text-slate-500">{String(lp.class_name)} · {String(lp.subject_name || 'General')} · {String(lp.week_label)}</div>
                  </div>
                  <button type="button" aria-label="Delete lesson plan" onClick={() => void handleDeleteLessonPlan(Number(lp.id))} className="p-1 rounded border border-rose-200 text-rose-600 dark:border-rose-900">
                    <Trash2 className="w-3 h-3" />
                  </button>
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
                <div key={String(hw.id)} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold">{String(hw.title)}</div>
                    <div className="text-slate-500">{String(hw.class_name)} · Due: {String(hw.due_date || '—')}</div>
                  </div>
                  <button type="button" aria-label="Delete homework" onClick={() => void handleDeleteHomework(Number(hw.id))} className="p-1 rounded border border-rose-200 text-rose-600 dark:border-rose-900">
                    <Trash2 className="w-3 h-3" />
                  </button>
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
            <button type="button" onClick={() => void handleSaveMarks('DRAFT')} className="px-3 py-2 font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">Save Draft</button>
            <button type="button" onClick={() => void handleSaveMarks('SUBMITTED')} className="px-3 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">Submit Marks</button>
            <button type="button" onClick={() => void handleApproveResults()} className="inline-flex items-center gap-1 px-3 py-2 font-semibold rounded-lg bg-emerald-600 text-white">
              <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Publish
            </button>
          </div>
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-bold text-slate-600 dark:text-slate-300">Assessment Weights (%):</span>
            <label className="flex items-center gap-1">CA <input type="number" className="w-12 px-1 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" value={weightsForm.ca_pct} onChange={(e) => setWeightsForm({ ...weightsForm, ca_pct: Number(e.target.value) })} /></label>
            <label className="flex items-center gap-1">Mid <input type="number" className="w-12 px-1 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" value={weightsForm.midterm_pct} onChange={(e) => setWeightsForm({ ...weightsForm, midterm_pct: Number(e.target.value) })} /></label>
            <label className="flex items-center gap-1">Term Exam <input type="number" className="w-12 px-1 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" value={weightsForm.end_of_term_pct} onChange={(e) => setWeightsForm({ ...weightsForm, end_of_term_pct: Number(e.target.value) })} /></label>
            <label className="flex items-center gap-1">Pass / <input type="number" className="w-12 px-1 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" value={weightsForm.max_score} onChange={(e) => setWeightsForm({ ...weightsForm, max_score: Number(e.target.value) })} /></label>
            <button type="button" onClick={() => void handleSaveWeights()} className="px-2.5 py-1 rounded bg-sky-700 text-white font-semibold">Save Weights</button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="p-3">Pupil</th>
                  <th className="p-3">CA (/20)</th>
                  <th className="p-3">Exam (/20)</th>
                  <th className="p-3">Saved Total / Grade</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Remark</th>
                  <th className="p-3 text-right">A4 Report Card</th>
                </tr>
              </thead>
              <tbody>
                {classPupils.map((s) => {
                  const sid = Number(s.id);
                  const d = marksDraft[sid] || { ca_score: '', exam_score: '', remarks: '' };
                  const meta = savedMarksMeta[sid];
                  return (
                    <tr key={sid} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="p-3 font-semibold">{String(s.full_name)}</td>
                      <td className="p-3">
                        <input type="number" step="0.25" min="0" max="20" value={d.ca_score} onChange={(e) => setMarksDraft({ ...marksDraft, [sid]: { ...d, ca_score: e.target.value } })} className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      </td>
                      <td className="p-3">
                        <input type="number" step="0.25" min="0" max="20" value={d.exam_score} onChange={(e) => setMarksDraft({ ...marksDraft, [sid]: { ...d, exam_score: e.target.value } })} className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      </td>
                      <td className="p-3 font-mono">{meta ? `${meta.total} (${meta.grade})` : '—'}</td>
                      <td className="p-3">
                        {meta ? (
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            meta.published ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                          }`}>{meta.published ? 'PUBLISHED' : meta.status}</span>
                        ) : '—'}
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
                    <td colSpan={7} className="p-6 text-center text-slate-500">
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
      {!loading && subTab === 'promotions' && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option value="">All Primary Classes</option>
              {classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)} {String(c.stream_label || '')}</option>)}
            </select>
            <select value={promoTargetClassId} onChange={(e) => setPromoTargetClassId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option value="">Target Class (Next Level)</option>
              {allSchoolClasses.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)} ({String(c.level_code || '')})</option>)}
            </select>
            <button type="button" onClick={() => void loadPromotions()} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold">Refresh Candidates</button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="p-3">Pupil</th>
                  <th className="p-3">Current Class</th>
                  <th className="p-3">Average</th>
                  <th className="p-3">Attendance</th>
                  <th className="p-3">Recommendation</th>
                  <th className="p-3 text-right">Submit Request</th>
                </tr>
              </thead>
              <tbody>
                {promoCandidates.map((cand) => (
                  <tr key={String(cand.id)} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="p-3 font-semibold">{String(cand.full_name)}</td>
                    <td className="p-3">{String(cand.class_name)}</td>
                    <td className="p-3 font-mono">{cand.average_score !== null && cand.average_score !== undefined ? `${String(cand.average_score)}/20` : '—'}</td>
                    <td className="p-3 font-mono">{String(cand.attendance_rate ?? 0)}%</td>
                    <td className="p-3 font-semibold">{String(cand.recommended_decision)}</td>
                    <td className="p-3 text-right space-x-1">
                      <button type="button" onClick={() => void handleRequestPromotion(Number(cand.id), 'PROMOTED', cand.average_score, cand.attendance_rate)} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold">Promote</button>
                      <button type="button" onClick={() => void handleRequestPromotion(Number(cand.id), 'REPEATED', cand.average_score, cand.attendance_rate)} className="px-2.5 py-1 rounded border border-amber-500 text-amber-700 font-semibold">Repeat</button>
                    </td>
                  </tr>
                ))}
                {promoCandidates.length === 0 && (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">No Primary pupils eligible yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
            <h3 className="text-sm font-bold">Pending &amp; Recent Promotion Requests</h3>
            {promotionsList.filter((p) => String(p.level_code || '').toUpperCase() === 'PRIMARY').map((p) => (
              <div key={String(p.id)} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
                <span><strong>{String(p.student_name)}</strong>: {String(p.from_class_name)} → {String(p.to_class_name || 'Next Class')} ({String(p.decision)}) · <em>{String(p.approval_status)}</em></span>
                {p.approval_status === 'PENDING' && (
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => void handleApprovePromotion(Number(p.id), 'APPROVE')} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold">Approve</button>
                    <button type="button" onClick={() => void handleApprovePromotion(Number(p.id), 'REJECT')} className="px-2.5 py-1 rounded border border-rose-500 text-rose-600 font-semibold">Reject</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
