import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  Baby,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { ReportCardPacket, TranslationCheckResult } from '../../types';
import { ReportCardDocument } from '../report-card/ReportCardDocument';

interface NurseryManagementPanelProps {
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type NurserySubTab =
  | 'overview'
  | 'learners'
  | 'attendance'
  | 'collection'
  | 'assessments'
  | 'reports'
  | 'areas'
  | 'promotions';

export function NurseryManagementPanel({ onNotify }: NurseryManagementPanelProps) {
  const [subTab, setSubTab] = useState<NurserySubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<Array<Record<string, unknown>>>([]);
  const [students, setStudents] = useState<Array<Record<string, unknown>>>([]);
  const [learningAreas, setLearningAreas] = useState<Array<Record<string, unknown>>>([]);
  const [scales, setScales] = useState<Array<Record<string, unknown>>>([]);
  const [collectionLogs, setCollectionLogs] = useState<Array<Record<string, unknown>>>([]);
  const [reportCards, setReportCards] = useState<Array<Record<string, unknown>>>([]);

  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attDraft, setAttDraft] = useState<Record<number, { status: string; note: string }>>({});
  const [selectedLearnerId, setSelectedLearnerId] = useState<string>('');
  const [termLabel, setTermLabel] = useState('Term 1');
  const [assessmentDraft, setAssessmentDraft] = useState<Record<number, { indicator_code: string; teacher_comment: string }>>({});
  const [reportComments, setReportComments] = useState({ teacher_comment: '', head_teacher_comment: '' });
  const [activePacket, setActivePacket] = useState<ReportCardPacket | null>(null);
  const [packetVersion, setPacketVersion] = useState<number | null>(null);
  const [packetTranslationCheck, setPacketTranslationCheck] = useState<TranslationCheckResult | null>(null);
  const [loadingPacket, setLoadingPacket] = useState(false);

  const [newClass, setNewClass] = useState({ name: '', name_fr: '', min_age: '2', max_age: '3', capacity: '25' });
  const [newLearner, setNewLearner] = useState({
    full_name: '',
    date_of_birth: '',
    gender: 'Female',
    class_id: '',
    parent_name: '',
    parent_phone: '',
    parent_email: '',
    emergency_contact: '',
    collector_name: '',
    collector_relationship: 'Mother',
    medical_allergies: '',
    blood_group: '',
  });
  const [newLog, setNewLog] = useState({
    student_id: '',
    check_in_at: '07:45',
    check_out_at: '',
    dropped_by_name: '',
    collected_by_name: '',
    relationship: 'Mother',
    verified_id_check: true,
    notes: '',
  });
  const [newArea, setNewArea] = useState({ name_en: '', name_fr: '', category: 'DEVELOPMENT', description: '' });
  const [learnerSearch, setLearnerSearch] = useState('');
  const [bulkCsv, setBulkCsv] = useState('');
  const [assessmentStatus, setAssessmentStatus] = useState<string>('');
  const [editingClassId, setEditingClassId] = useState<number | null>(null);
  const [editClassForm, setEditClassForm] = useState({ name: '', name_fr: '', min_age: '', max_age: '', capacity: '' });
  const [editingAreaId, setEditingAreaId] = useState<number | null>(null);
  const [editAreaForm, setEditAreaForm] = useState({ name_en: '', name_fr: '', category: 'DEVELOPMENT' });
  const [promoCandidates, setPromoCandidates] = useState<Array<Record<string, unknown>>>([]);
  const [promoTargetClassId, setPromoTargetClassId] = useState('');
  const [promotionsList, setPromotionsList] = useState<Array<Record<string, unknown>>>([]);
  const [allSchoolClasses, setAllSchoolClasses] = useState<Array<Record<string, unknown>>>([]);

  async function loadAll() {
    setLoading(true);
    try {
      const [clsRes, stuRes, areaRes, scRes, logRes, rcRes] = await Promise.all([
        apiJson<{ classes: Array<Record<string, unknown>> }>('/api/school/education/classes?levelCode=NURSERY'),
        apiJson<{ students: Array<Record<string, unknown>> }>('/api/school/education/students?levelCode=NURSERY'),
        apiJson<{ learningAreas: Array<Record<string, unknown>> }>('/api/school/education/nursery/learning-areas'),
        apiJson<{ scales: Array<Record<string, unknown>> }>('/api/school/education/nursery/scales'),
        apiJson<{ logs: Array<Record<string, unknown>> }>(`/api/school/education/nursery/collection-logs?date=${encodeURIComponent(attDate)}`),
        apiJson<{ reportCards: Array<Record<string, unknown>> }>('/api/school/education/nursery/report-cards'),
      ]);
      setClasses(clsRes.classes || []);
      setStudents(stuRes.students || []);
      setLearningAreas(areaRes.learningAreas || []);
      setScales(scRes.scales || []);
      setCollectionLogs(logRes.logs || []);
      setReportCards(rcRes.reportCards || []);

      if (!selectedClassId && clsRes.classes?.length > 0) {
        setSelectedClassId(String(clsRes.classes[0].id));
      }
      if (!newLearner.class_id && clsRes.classes?.length > 0) {
        setNewLearner((prev) => ({ ...prev, class_id: String(clsRes.classes[0].id) }));
      }
      if (!selectedLearnerId && stuRes.students?.length > 0) {
        setSelectedLearnerId(String(stuRes.students[0].id));
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [attDate]);

  async function handleLoadAttendance(classId: string, date: string) {
    if (!classId) return;
    try {
      const res = await apiJson<{ records: Array<Record<string, unknown>> }>(
        `/api/school/education/nursery/attendance?classId=${encodeURIComponent(classId)}&date=${encodeURIComponent(date)}`
      );
      const next: Record<number, { status: string; note: string }> = {};
      for (const r of res.records || []) {
        next[Number(r.student_id)] = {
          status: String(r.status || 'PRESENT'),
          note: String(r.note || ''),
        };
      }
      setAttDraft(next);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  useEffect(() => {
    if (selectedClassId) void handleLoadAttendance(selectedClassId, attDate);
  }, [selectedClassId, attDate]);

  async function handleLoadAssessments(studentId: string, term: string) {
    if (!studentId) return;
    try {
      const res = await apiJson<{ assessments: Array<Record<string, unknown>> }>(
        `/api/school/education/nursery/assessments?studentId=${encodeURIComponent(studentId)}&termLabel=${encodeURIComponent(term)}`
      );
      const next: Record<number, { indicator_code: string; teacher_comment: string }> = {};
      let firstStatus = '';
      for (const a of res.assessments || []) {
        next[Number(a.learning_area_id)] = {
          indicator_code: String(a.indicator_code || 'GOOD'),
          teacher_comment: String(a.teacher_comment || ''),
        };
        if (!firstStatus && a.status) firstStatus = String(a.status);
      }
      setAssessmentDraft(next);
      setAssessmentStatus(firstStatus);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  useEffect(() => {
    if (selectedLearnerId) void handleLoadAssessments(selectedLearnerId, termLabel);
  }, [selectedLearnerId, termLabel]);

  async function loadPromotions() {
    try {
      const [candRes, promoRes, clsAllRes] = await Promise.all([
        apiJson<{ candidates: Array<Record<string, unknown>> }>(
          `/api/school/education/promotions/candidates?levelCode=NURSERY${selectedClassId ? `&classId=${encodeURIComponent(selectedClassId)}` : ''}`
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
    if (subTab === 'promotions') void loadPromotions();
  }, [subTab, selectedClassId]);

  async function handleApplyPreset() {
    try {
      const res = await apiJson<{ classesCreated: number; learningAreasReady: number }>('/api/school/education/apply-preset', {
        method: 'POST',
        body: JSON.stringify({ levelCode: 'NURSERY', namingScheme: 'NURSERY_1_3' }),
      });
      onNotify('success', `Nursery preset applied: ${res.classesCreated} classes created, ${res.learningAreasReady} learning areas ready.`);
      await loadAll();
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
          levelCode: 'NURSERY',
          name: newClass.name,
          name_fr: newClass.name_fr,
          min_age: Number(newClass.min_age),
          max_age: Number(newClass.max_age),
          capacity: Number(newClass.capacity),
        }),
      });
      onNotify('success', `Nursery class "${newClass.name}" created.`);
      setNewClass({ name: '', name_fr: '', min_age: '2', max_age: '3', capacity: '25' });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleRegisterLearner(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiJson<{ student_reg_no: string }>('/api/school/education/students', {
        method: 'POST',
        body: JSON.stringify({
          levelCode: 'NURSERY',
          full_name: newLearner.full_name,
          date_of_birth: newLearner.date_of_birth,
          gender: newLearner.gender,
          class_id: Number(newLearner.class_id),
          parent_name: newLearner.parent_name,
          parent_phone: newLearner.parent_phone,
          parent_email: newLearner.parent_email,
          emergency_contact: newLearner.emergency_contact || newLearner.parent_phone,
          authorized_collectors: newLearner.collector_name
            ? [{ name: newLearner.collector_name, relationship: newLearner.collector_relationship, phone: newLearner.parent_phone }]
            : [],
          medical_allergies: newLearner.medical_allergies,
          blood_group: newLearner.blood_group,
        }),
      });
      onNotify('success', `Nursery learner registered! Admission No: ${res.student_reg_no}`);
      setNewLearner({
        full_name: '',
        date_of_birth: '',
        gender: 'Female',
        class_id: newLearner.class_id,
        parent_name: '',
        parent_phone: '',
        parent_email: '',
        emergency_contact: '',
        collector_name: '',
        collector_relationship: 'Mother',
        medical_allergies: '',
        blood_group: '',
      });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveAttendance() {
    if (!selectedClassId) return;
    const classLearners = students.filter((s) => String(s.class_id) === selectedClassId);
    const entries = classLearners.map((s) => ({
      student_id: Number(s.id),
      status: attDraft[Number(s.id)]?.status || 'PRESENT',
      note: attDraft[Number(s.id)]?.note || '',
    }));
    try {
      await apiJson('/api/school/education/nursery/attendance', {
        method: 'POST',
        body: JSON.stringify({ class_id: Number(selectedClassId), attendance_date: attDate, entries }),
      });
      onNotify('success', `Saved daily Nursery attendance for ${entries.length} learners.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveCollectionLog(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/school/education/nursery/collection-logs', {
        method: 'POST',
        body: JSON.stringify({
          ...newLog,
          student_id: Number(newLog.student_id),
          attendance_date: attDate,
        }),
      });
      onNotify('success', 'Check-in / Authorized collection log saved.');
      setNewLog({ ...newLog, dropped_by_name: '', collected_by_name: '', notes: '' });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveAssessments(status: 'DRAFT' | 'SUBMITTED') {
    if (!selectedLearnerId) return;
    const items = learningAreas.map((la) => ({
      learning_area_id: Number(la.id),
      indicator_code: assessmentDraft[Number(la.id)]?.indicator_code || 'GOOD',
      teacher_comment: assessmentDraft[Number(la.id)]?.teacher_comment || '',
    }));
    try {
      await apiJson('/api/school/education/nursery/assessments', {
        method: 'POST',
        body: JSON.stringify({ student_id: Number(selectedLearnerId), term_label: termLabel, items, status }),
      });
      onNotify('success', `Qualitative Nursery assessments saved (${status}).`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function openFullReportCardPacket(studentId: number, versionNumber?: number) {
    if (!studentId) {
      onNotify('error', 'Select a learner first.');
      return;
    }
    setLoadingPacket(true);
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
      setLoadingPacket(false);
    }
  }

  async function handleApproveAssessments() {
    if (!selectedLearnerId) return;
    try {
      await apiJson('/api/school/education/nursery/assessments/approve', {
        method: 'POST',
        body: JSON.stringify({ student_id: Number(selectedLearnerId), term_label: termLabel }),
      });
      onNotify('success', 'Nursery qualitative assessments approved by Head Teacher.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleGenerateReportCard() {
    if (!selectedLearnerId) return;
    try {
      await apiJson('/api/school/education/nursery/report-cards/generate', {
        method: 'POST',
        body: JSON.stringify({
          student_id: Number(selectedLearnerId),
          term_label: termLabel,
          teacher_comment: reportComments.teacher_comment,
          head_teacher_comment: reportComments.head_teacher_comment,
        }),
      });
      onNotify('success', 'Nursery qualitative report card generated and archived.');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleDownloadPdf(rcId: number) {
    try {
      const fetched = await fetchAuthenticatedBlob(`/api/school/education/nursery/report-cards/${rcId}/pdf?lang=bilingual`);
      openBlobDocument(fetched.blobUrl, fetched.filename || `nursery-report-${rcId}.pdf`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleAddLearningArea(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiJson('/api/school/education/nursery/learning-areas', {
        method: 'POST',
        body: JSON.stringify(newArea),
      });
      onNotify('success', `Learning area "${newArea.name_en}" added.`);
      setNewArea({ name_en: '', name_fr: '', category: 'DEVELOPMENT', description: '' });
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
          min_age: editClassForm.min_age === '' ? null : Number(editClassForm.min_age),
          max_age: editClassForm.max_age === '' ? null : Number(editClassForm.max_age),
          capacity: Number(editClassForm.capacity || 25),
        }),
      });
      onNotify('success', 'Nursery class updated.');
      setEditingClassId(null);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleDeleteClass(id: number) {
    try {
      const res = await apiJson<{ ok: boolean; archived?: boolean; message?: string }>(`/api/school/education/classes/${id}`, {
        method: 'DELETE',
      });
      onNotify('success', res.archived ? res.message || 'Class archived.' : 'Nursery class deleted.');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleBulkImport() {
    const lines = bulkCsv.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0 || !newLearner.class_id) {
      onNotify('error', 'Select a Nursery class above and paste CSV lines: Full Name, Gender, Parent Name, Parent Phone');
      return;
    }
    const payload = lines.map((line) => {
      const [full_name, gender, parent_name, parent_phone] = line.split(',').map((c) => c.trim());
      return {
        full_name,
        gender: gender || 'Female',
        parent_name: parent_name || 'Guardian',
        parent_phone: parent_phone || '',
        class_id: Number(newLearner.class_id),
      };
    });
    try {
      const res = await apiJson<{ importedCount: number; errorCount: number }>('/api/school/education/students/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ levelCode: 'NURSERY', students: payload }),
      });
      onNotify('success', `Bulk import complete: ${res.importedCount} learners imported, ${res.errorCount} errors.`);
      setBulkCsv('');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleUpdateArea(id: number) {
    try {
      await apiJson(`/api/school/education/nursery/learning-areas/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(editAreaForm),
      });
      onNotify('success', 'Learning area updated.');
      setEditingAreaId(null);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleDeleteArea(id: number) {
    try {
      const res = await apiJson<{ archived?: boolean }>(`/api/school/education/nursery/learning-areas/${id}`, {
        method: 'DELETE',
      });
      onNotify('success', res.archived ? 'Learning area archived (linked to assessments).' : 'Learning area deleted.');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleRequestPromotion(studentId: number, decision: string, attendanceRate: unknown) {
    try {
      await apiJson('/api/school/education/promotions/request', {
        method: 'POST',
        body: JSON.stringify({
          levelCode: 'NURSERY',
          student_id: studentId,
          to_class_id: promoTargetClassId ? Number(promoTargetClassId) : null,
          decision,
          attendance_rate: Number(attendanceRate || 0),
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
      onNotify('success', action === 'APPROVE' ? 'Learner promotion approved.' : 'Promotion request rejected.');
      await loadPromotions();
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  const classLearners = students.filter((s) => !selectedClassId || String(s.class_id) === selectedClassId);
  const filteredLearners = students.filter((s) => {
    const q = learnerSearch.trim().toLowerCase();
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
            <Baby className="w-6 h-6 text-amber-500" />
            Nursery School Management (Early Childhood)
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Manage Nursery 1–3 classes, learner dossiers, restricted medical notes, authorized check-in/out logs, qualitative developmental assessments, and printable PDF progress reports.
          </p>
        </div>
        <div className="flex gap-2">
          {classes.length === 0 && (
            <button
              type="button"
              onClick={() => void handleApplyPreset()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700"
            >
              <Sparkles className="w-3.5 h-3.5" /> Initialize Nursery 1–3
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'overview' as const, label: 'Classes & Overview', icon: Baby },
          { id: 'learners' as const, label: 'Learners & Registration', icon: UserPlus },
          { id: 'attendance' as const, label: 'Daily Attendance', icon: CalendarCheck },
          { id: 'collection' as const, label: 'Check-In / Collection Logs', icon: ShieldAlert },
          { id: 'assessments' as const, label: 'Qualitative Assessments', icon: ClipboardCheck },
          { id: 'reports' as const, label: 'PDF Progress Reports', icon: FileText },
          { id: 'areas' as const, label: 'Learning Areas', icon: BookOpen },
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
                  ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading && <p className="text-sm text-slate-500">Loading Nursery module...</p>}

      {!loading && subTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500">Nursery Classes</div>
              <div className="text-2xl font-bold mt-1">{classes.length}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500">Enrolled Learners</div>
              <div className="text-2xl font-bold mt-1">{students.length}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500">Learning Areas</div>
              <div className="text-2xl font-bold mt-1">{learningAreas.length}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-xs text-slate-500">Issued PDF Reports</div>
              <div className="text-2xl font-bold mt-1">{reportCards.length}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {classes.map((c) => {
              const cid = Number(c.id);
              const isEditing = editingClassId === cid;
              return (
                <div key={cid} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                  {isEditing ? (
                    <div className="space-y-2 text-xs">
                      <input value={editClassForm.name} onChange={(e) => setEditClassForm({ ...editClassForm, name: e.target.value })} placeholder="Name (EN)" className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      <input value={editClassForm.name_fr} onChange={(e) => setEditClassForm({ ...editClassForm, name_fr: e.target.value })} placeholder="Nom (FR)" className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      <div className="grid grid-cols-3 gap-1">
                        <input type="number" value={editClassForm.min_age} onChange={(e) => setEditClassForm({ ...editClassForm, min_age: e.target.value })} placeholder="Min" className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                        <input type="number" value={editClassForm.max_age} onChange={(e) => setEditClassForm({ ...editClassForm, max_age: e.target.value })} placeholder="Max" className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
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
                          <div className="font-bold text-sm">{String(c.name)}</div>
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
                                min_age: c.min_age !== null && c.min_age !== undefined ? String(c.min_age) : '',
                                max_age: c.max_age !== null && c.max_age !== undefined ? String(c.max_age) : '',
                                capacity: String(c.capacity ?? 25),
                              });
                            }}
                            className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete class"
                            onClick={() => void handleDeleteClass(cid)}
                            className="p-1 rounded border border-rose-200 text-rose-600 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                        <span>Ages {String(c.min_age ?? '2')}–{String(c.max_age ?? '5')}</span>
                        <span>{String(c.student_count ?? 0)} learners</span>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleCreateClass} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2"><Plus className="w-4 h-4" /> Add Nursery Class</h3>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
              <input required placeholder="Class name (e.g. Pre-Nursery)" value={newClass.name} onChange={(e) => setNewClass({ ...newClass, name: e.target.value })} className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input placeholder="French name" value={newClass.name_fr} onChange={(e) => setNewClass({ ...newClass, name_fr: e.target.value })} className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input type="number" placeholder="Min Age" value={newClass.min_age} onChange={(e) => setNewClass({ ...newClass, min_age: e.target.value })} className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input type="number" placeholder="Max Age" value={newClass.max_age} onChange={(e) => setNewClass({ ...newClass, max_age: e.target.value })} className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <button type="submit" className="px-3 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white">Create Class</button>
            </div>
          </form>
        </div>
      )}

      {!loading && subTab === 'learners' && (
        <div className="space-y-5">
          <form onSubmit={handleRegisterLearner} className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2"><UserPlus className="w-4 h-4" /> Register Nursery Learner</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <input required placeholder="Full Name" value={newLearner.full_name} onChange={(e) => setNewLearner({ ...newLearner, full_name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input type="date" value={newLearner.date_of_birth} onChange={(e) => setNewLearner({ ...newLearner, date_of_birth: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <select value={newLearner.gender} onChange={(e) => setNewLearner({ ...newLearner, gender: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
              <select required value={newLearner.class_id} onChange={(e) => setNewLearner({ ...newLearner, class_id: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <option value="">Select Nursery Class</option>
                {classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}
              </select>
              <input required placeholder="Parent / Guardian Name" value={newLearner.parent_name} onChange={(e) => setNewLearner({ ...newLearner, parent_name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input required placeholder="Parent Phone" value={newLearner.parent_phone} onChange={(e) => setNewLearner({ ...newLearner, parent_phone: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input type="email" placeholder="Parent Email (optional)" value={newLearner.parent_email} onChange={(e) => setNewLearner({ ...newLearner, parent_email: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input placeholder="Authorized Collector Name" value={newLearner.collector_name} onChange={(e) => setNewLearner({ ...newLearner, collector_name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input placeholder="Blood Group (restricted)" value={newLearner.blood_group} onChange={(e) => setNewLearner({ ...newLearner, blood_group: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input placeholder="Medical / Allergy Notes (encrypted at rest)" value={newLearner.medical_allergies} onChange={(e) => setNewLearner({ ...newLearner, medical_allergies: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 md:col-span-2" />
              <button type="submit" className="px-4 py-2 font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">Register Learner</button>
            </div>
          </form>

          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 text-xs">
            <h3 className="text-sm font-bold flex items-center gap-2"><FileSpreadsheet className="w-4 h-4" /> Bulk CSV Learner Import</h3>
            <p className="text-slate-500">One learner per line: Full Name, Gender, Parent Name, Parent Phone (imports into selected Nursery class above).</p>
            <textarea rows={2} value={bulkCsv} onChange={(e) => setBulkCsv(e.target.value)} placeholder="Grace Fon, Female, Fon Paul, 677001122" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono" />
            <button type="button" onClick={() => void handleBulkImport()} className="px-4 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">Run Bulk Import</button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <div className="relative max-w-xs w-full">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input value={learnerSearch} onChange={(e) => setLearnerSearch(e.target.value)} placeholder="Search learner, admission no, parent..." className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            </div>
            <span className="text-slate-500">{filteredLearners.length} of {students.length} learner(s)</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="p-3">Admission No</th>
                  <th className="p-3">Learner Name</th>
                  <th className="p-3">Class</th>
                  <th className="p-3">Parent / Phone</th>
                  <th className="p-3">Medical / Allergies</th>
                </tr>
              </thead>
              <tbody>
                {filteredLearners.map((s) => (
                  <tr key={String(s.id)} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="p-3 font-mono">{String(s.student_reg_no)}</td>
                    <td className="p-3 font-semibold">{String(s.full_name)}</td>
                    <td className="p-3">{String(s.class_name || '—')}</td>
                    <td className="p-3">{String(s.parent_name || '—')} · {String(s.parent_phone || '')}</td>
                    <td className="p-3 text-slate-600 dark:text-slate-400">
                      {s.medical_restricted ? 'Restricted (RBAC)' : String(s.medical_allergies || 'None recorded')}
                    </td>
                  </tr>
                ))}
                {filteredLearners.length === 0 && (
                  <tr><td colSpan={5} className="p-6 text-center text-slate-500">No matching Nursery learners found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && subTab === 'attendance' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)} className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              {classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}
            </select>
            <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            <button type="button" onClick={() => void handleSaveAttendance()} className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white">Save Daily Attendance</button>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {classLearners.map((s) => {
              const sid = Number(s.id);
              const cur = attDraft[sid] || { status: 'PRESENT', note: '' };
              return (
                <div key={sid} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold">{String(s.full_name)}</span>
                    <span className="ml-2 font-mono text-slate-500">{String(s.student_reg_no)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={cur.status}
                      onChange={(e) => setAttDraft({ ...attDraft, [sid]: { ...cur, status: e.target.value } })}
                      className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    >
                      <option value="PRESENT">Present</option>
                      <option value="ABSENT">Absent</option>
                      <option value="LATE">Late</option>
                      <option value="EXCUSED">Excused</option>
                    </select>
                    <input
                      placeholder="Note"
                      value={cur.note}
                      onChange={(e) => setAttDraft({ ...attDraft, [sid]: { ...cur, note: e.target.value } })}
                      className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 w-40"
                    />
                  </div>
                </div>
              );
            })}
            {classLearners.length === 0 && <p className="p-6 text-center text-xs text-slate-500">No learners in selected class.</p>}
          </div>
        </div>
      )}

      {!loading && subTab === 'collection' && (
        <div className="space-y-5">
          <form onSubmit={handleSaveCollectionLog} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Record Authorized Drop-Off / Pick-Up Log</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <select required value={newLog.student_id} onChange={(e) => setNewLog({ ...newLog, student_id: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <option value="">Select Learner</option>
                {students.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.full_name)}</option>)}
              </select>
              <input placeholder="Dropped Off By" value={newLog.dropped_by_name} onChange={(e) => setNewLog({ ...newLog, dropped_by_name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input placeholder="Collected By" value={newLog.collected_by_name} onChange={(e) => setNewLog({ ...newLog, collected_by_name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input placeholder="Relationship (Mother/Driver)" value={newLog.relationship} onChange={(e) => setNewLog({ ...newLog, relationship: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input type="time" value={newLog.check_in_at} onChange={(e) => setNewLog({ ...newLog, check_in_at: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input type="time" value={newLog.check_out_at} onChange={(e) => setNewLog({ ...newLog, check_out_at: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <label className="flex items-center gap-2 px-2"><input type="checkbox" checked={newLog.verified_id_check} onChange={(e) => setNewLog({ ...newLog, verified_id_check: e.target.checked })} /> ID Verified</label>
              <button type="submit" className="px-3 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">Save Log</button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="p-3">Learner</th>
                  <th className="p-3">Check-In</th>
                  <th className="p-3">Dropped By</th>
                  <th className="p-3">Check-Out</th>
                  <th className="p-3">Collected By</th>
                  <th className="p-3">ID Verified</th>
                </tr>
              </thead>
              <tbody>
                {collectionLogs.map((l) => (
                  <tr key={String(l.id)} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="p-3 font-semibold">{String(l.student_name)}</td>
                    <td className="p-3">{String(l.check_in_at || '—')}</td>
                    <td className="p-3">{String(l.dropped_by_name || '—')}</td>
                    <td className="p-3">{String(l.check_out_at || '—')}</td>
                    <td className="p-3">{String(l.collected_by_name || '—')} ({String(l.relationship || '')})</td>
                    <td className="p-3">{l.verified_id_check ? 'Verified' : 'No'}</td>
                  </tr>
                ))}
                {collectionLogs.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No check-in/out logs for {attDate}.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && subTab === 'assessments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select value={selectedLearnerId} onChange={(e) => setSelectedLearnerId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 min-w-[220px]">
              <option value="">Select Learner</option>
              {students.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.full_name)} ({String(s.class_name || '')})</option>)}
            </select>
            <select value={termLabel} onChange={(e) => setTermLabel(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option value="Term 1">Term 1</option>
              <option value="Term 2">Term 2</option>
              <option value="Term 3">Term 3</option>
            </select>
            <button type="button" onClick={() => void handleSaveAssessments('DRAFT')} className="px-3 py-2 font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">Save Draft</button>
            <button type="button" onClick={() => void handleSaveAssessments('SUBMITTED')} className="px-3 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">Submit Qualitative Indicators</button>
            <button type="button" onClick={() => void handleApproveAssessments()} className="inline-flex items-center gap-1 px-3 py-2 font-semibold rounded-lg bg-emerald-600 text-white">
              <CheckCircle2 className="w-3.5 h-3.5" /> Head Teacher Approve
            </button>
            {assessmentStatus && (
              <span className={`px-2 py-1 rounded text-[11px] font-bold ${
                assessmentStatus === 'APPROVED'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
              }`}>
                Status: {assessmentStatus}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">Nursery learners are evaluated using qualitative developmental indicators only (no forced conventional exam marks).</p>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {learningAreas.map((la) => {
              const lid = Number(la.id);
              const cur = assessmentDraft[lid] || { indicator_code: 'GOOD', teacher_comment: '' };
              return (
                <div key={lid} className="p-3 grid grid-cols-1 md:grid-cols-12 gap-2 items-center text-xs">
                  <div className="md:col-span-4">
                    <div className="font-semibold">{String(la.name_en)}</div>
                    <div className="text-slate-500">{String(la.name_fr)}</div>
                  </div>
                  <div className="md:col-span-3">
                    <select
                      value={cur.indicator_code}
                      onChange={(e) => setAssessmentDraft({ ...assessmentDraft, [lid]: { ...cur, indicator_code: e.target.value } })}
                      className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    >
                      {scales.map((sc) => (
                        <option key={String(sc.code)} value={String(sc.code)}>
                          {String(sc.label_en)} / {String(sc.label_fr)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-5">
                    <input
                      placeholder="Teacher observation / comment..."
                      value={cur.teacher_comment}
                      onChange={(e) => setAssessmentDraft({ ...assessmentDraft, [lid]: { ...cur, teacher_comment: e.target.value } })}
                      className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!loading && subTab === 'reports' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Generate Printable Nursery PDF Report Card</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <select value={selectedLearnerId} onChange={(e) => setSelectedLearnerId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <option value="">Select Learner</option>
                {students.map((s) => <option key={String(s.id)} value={String(s.id)}>{String(s.full_name)}</option>)}
              </select>
              <select value={termLabel} onChange={(e) => setTermLabel(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <option value="Term 1">Term 1</option>
                <option value="Term 2">Term 2</option>
                <option value="Term 3">Term 3</option>
              </select>
              <input placeholder="Class Teacher Comment" value={reportComments.teacher_comment} onChange={(e) => setReportComments({ ...reportComments, teacher_comment: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
              <input placeholder="Head Teacher Comment" value={reportComments.head_teacher_comment} onChange={(e) => setReportComments({ ...reportComments, head_teacher_comment: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loadingPacket || !selectedLearnerId}
                onClick={() => void openFullReportCardPacket(Number(selectedLearnerId))}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold rounded-lg bg-[#0F766E] text-white disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5" />
                {loadingPacket ? 'Loading Packet...' : 'Open Full Report Card Packet'}
              </button>
              <button type="button" onClick={() => void handleGenerateReportCard()} className="px-4 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">
                Generate & Archive Quick PDF
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Full packets use the Nursery Botanical Teal &amp; Honey A4 design with real recorded developmental milestones, draft editor, approval workflow, versioning, QR verification, official PDF, and editable Word (.docx).
            </p>
          </div>

          {activePacket && (
            <div className="space-y-2 rounded-xl border border-teal-200 dark:border-teal-900/50 bg-teal-50/40 dark:bg-teal-950/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0F766E] dark:text-teal-300">
                  Nursery Botanical Edition — Full Multi-Page Report Card Packet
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

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {reportCards.map((rc) => (
              <div key={String(rc.id)} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold">{String(rc.student_name)}</span> · {String(rc.class_name)} · {String(rc.term_label)}
                  <span className="ml-2 font-mono text-slate-500">{String(rc.verification_code)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openFullReportCardPacket(Number(rc.student_id))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F766E] text-white font-semibold"
                  >
                    <FileText className="w-3.5 h-3.5" /> Full Packet
                  </button>
                  <button type="button" onClick={() => void handleDownloadPdf(Number(rc.id))} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">
                    <Download className="w-3.5 h-3.5" /> Download PDF
                  </button>
                </div>
              </div>
            ))}
            {reportCards.length === 0 && <p className="p-6 text-center text-xs text-slate-500">No Nursery PDF report cards issued yet.</p>}
          </div>
        </div>
      )}

      {!loading && subTab === 'areas' && (
        <div className="space-y-4">
          <form onSubmit={handleAddLearningArea} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
            <input required placeholder="Area Name (EN)" value={newArea.name_en} onChange={(e) => setNewArea({ ...newArea, name_en: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input placeholder="Nom du domaine (FR)" value={newArea.name_fr} onChange={(e) => setNewArea({ ...newArea, name_fr: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <input placeholder="Category" value={newArea.category} onChange={(e) => setNewArea({ ...newArea, category: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
            <button type="submit" className="px-3 py-2 font-semibold rounded-lg bg-[#0F2942] text-white">Add Learning Area</button>
          </form>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {learningAreas.map((a) => {
              const aid = Number(a.id);
              const isEditing = editingAreaId === aid;
              return (
                <div key={aid} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs space-y-2">
                  {isEditing ? (
                    <div className="space-y-1.5">
                      <input value={editAreaForm.name_en} onChange={(e) => setEditAreaForm({ ...editAreaForm, name_en: e.target.value })} className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      <input value={editAreaForm.name_fr} onChange={(e) => setEditAreaForm({ ...editAreaForm, name_fr: e.target.value })} className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => void handleUpdateArea(aid)} className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold">Save</button>
                        <button type="button" onClick={() => setEditingAreaId(null)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold">{String(a.name_en)}</div>
                        <div className="text-slate-500">{String(a.name_fr)}</div>
                      </div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          aria-label="Edit learning area"
                          onClick={() => {
                            setEditingAreaId(aid);
                            setEditAreaForm({ name_en: String(a.name_en || ''), name_fr: String(a.name_fr || ''), category: String(a.category || 'DEVELOPMENT') });
                          }}
                          className="p-1 rounded border border-slate-200 dark:border-slate-700"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button type="button" aria-label="Delete learning area" onClick={() => void handleDeleteArea(aid)} className="p-1 rounded border border-rose-200 text-rose-600 dark:border-rose-900">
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

      {!loading && subTab === 'promotions' && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
              <option value="">All Nursery Classes</option>
              {classes.map((c) => <option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}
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
                  <th className="p-3">Learner</th>
                  <th className="p-3">Current Class</th>
                  <th className="p-3">Approved Assessments</th>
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
                    <td className="p-3 font-mono">{String(cand.approved_assessments ?? 0)}</td>
                    <td className="p-3 font-mono">{String(cand.attendance_rate ?? 0)}%</td>
                    <td className="p-3 font-semibold">{String(cand.recommended_decision)}</td>
                    <td className="p-3 text-right space-x-1">
                      <button type="button" onClick={() => void handleRequestPromotion(Number(cand.id), 'PROMOTED', cand.attendance_rate)} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold">Promote</button>
                      <button type="button" onClick={() => void handleRequestPromotion(Number(cand.id), 'REPEATED', cand.attendance_rate)} className="px-2.5 py-1 rounded border border-amber-500 text-amber-700 font-semibold">Repeat</button>
                    </td>
                  </tr>
                ))}
                {promoCandidates.length === 0 && (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">No Nursery learners eligible yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
            <h3 className="text-sm font-bold">Pending &amp; Recent Promotion Requests</h3>
            {promotionsList.filter((p) => String(p.level_code || '').toUpperCase() === 'NURSERY').map((p) => (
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
