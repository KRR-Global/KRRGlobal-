import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { Lang } from '../../i18n';

interface TimetableSlot {
  id: number;
  class_id: number;
  subject_id: number;
  teacher_user_id: number | null;
  academic_year_id: number | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_label: string;
  term: string;
  slot_type: string;
  is_published: number;
  published_at?: string | null;
  notes?: string;
  class_name?: string;
  subject_name?: string;
  teacher_name?: string;
}

interface TimetableConflict {
  type: 'CLASS' | 'TEACHER' | 'ROOM' | 'SUBJECT_SESSION';
  message: string;
  conflictingSlotId: number;
}

interface TeacherWorkloadEntry {
  teacherUserId: number;
  teacherName: string;
  totalPeriods: number;
  totalMinutes: number;
  totalHours: number;
  subjectCount: number;
  classCount: number;
  subjects: Array<{ subjectId: number; subjectName: string; periods: number; minutes: number; hours: number }>;
  classes: Array<{ classId: number; className: string; periods: number }>;
}

interface TeacherAssignmentSummary {
  id: number;
  teacher_user_id: number;
  teacher_name: string;
  class_id: number;
  class_name: string;
  subject_id: number;
  subject_name: string;
  academic_year_name?: string | null;
  timetable_slot_count: number;
  marks_count: number;
  attendance_count: number;
  progression_sheet_count: number;
}

const DAYS = [1, 2, 3, 4, 5, 6] as const;
const DAY_LABELS: Record<number, { en: string; fr: string }> = {
  1: { en: 'Monday', fr: 'Lundi' },
  2: { en: 'Tuesday', fr: 'Mardi' },
  3: { en: 'Wednesday', fr: 'Mercredi' },
  4: { en: 'Thursday', fr: 'Jeudi' },
  5: { en: 'Friday', fr: 'Vendredi' },
  6: { en: 'Saturday', fr: 'Samedi' },
  7: { en: 'Sunday', fr: 'Dimanche' },
};

const SLOT_TYPES = [
  { value: 'LESSON', en: 'Lesson', fr: 'Cours' },
  { value: 'DOUBLE_PERIOD', en: 'Double Period', fr: 'Double période' },
  { value: 'PRACTICAL', en: 'Practical', fr: 'Travaux pratiques' },
  { value: 'WORKSHOP', en: 'Workshop', fr: 'Atelier' },
  { value: 'LAB', en: 'Laboratory', fr: 'Laboratoire' },
  { value: 'EXAM', en: 'Examination', fr: 'Examen' },
  { value: 'REVISION', en: 'Revision', fr: 'Révision' },
  { value: 'ASSEMBLY', en: 'Assembly', fr: 'Rassemblement' },
  { value: 'BREAK', en: 'Break / Recess', fr: 'Récréation / Pause' },
];

const TERMS = ['Term 1', 'Term 2', 'Term 3'];

const SLOT_TYPE_COLOR: Record<string, string> = {
  LESSON: 'bg-sky-50 border-sky-200 text-sky-900 dark:bg-sky-950/50 dark:border-sky-800 dark:text-sky-100',
  DOUBLE_PERIOD: 'bg-indigo-50 border-indigo-200 text-indigo-900 dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-100',
  PRACTICAL: 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-100',
  WORKSHOP: 'bg-teal-50 border-teal-200 text-teal-900 dark:bg-teal-950/50 dark:border-teal-800 dark:text-teal-100',
  LAB: 'bg-cyan-50 border-cyan-200 text-cyan-900 dark:bg-cyan-950/50 dark:border-cyan-800 dark:text-cyan-100',
  EXAM: 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-100',
  REVISION: 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-100',
  ASSEMBLY: 'bg-purple-50 border-purple-200 text-purple-900 dark:bg-purple-950/50 dark:border-purple-800 dark:text-purple-100',
  BREAK: 'bg-slate-100 border-slate-300 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300',
};

export function TimetableManagementPanel({
  lang,
  classes,
  subjects,
  teachers,
  academicYears = [],
  canManage = true,
}: {
  lang: Lang;
  classes: Array<{ id: number; name: string }>;
  subjects: Array<{ id: number; name: string }>;
  teachers: Array<{ id: number; full_name: string; role?: string }>;
  academicYears?: Array<{ id: number; name: string; is_current?: number }>;
  canManage?: boolean;
}) {
  const isFr = lang === 'fr';
  const currentYear = academicYears.find((y) => y.is_current === 1) || academicYears[0];

  const [slots, setSlots] = useState<TimetableSlot[]>([]);
  const [teacherWorkload, setTeacherWorkload] = useState<TeacherWorkloadEntry[]>([]);
  const [availableRooms, setAvailableRooms] = useState<string[]>([]);
  const [assignmentSummary, setAssignmentSummary] = useState<TeacherAssignmentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'weekly' | 'daily' | 'workload' | 'linkage'>('weekly');
  const [activeDay, setActiveDay] = useState<number>(1);
  const [filterYearId, setFilterYearId] = useState('');
  const [filterClassId, setFilterClassId] = useState('');
  const [filterTeacherId, setFilterTeacherId] = useState('');
  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [filterDay, setFilterDay] = useState('');
  const [filterRoom, setFilterRoom] = useState('');
  const [filterTerm, setFilterTerm] = useState('Term 1');

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [conflicts, setConflicts] = useState<TimetableConflict[]>([]);
  const [busy, setBusy] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null);
  const [notifyTeachers, setNotifyTeachers] = useState(true);

  const [form, setForm] = useState({
    classId: '',
    subjectId: '',
    teacherUserId: '',
    academicYearId: currentYear ? String(currentYear.id) : '',
    dayOfWeek: '1',
    startTime: '08:00',
    endTime: '09:00',
    roomLabel: '',
    term: 'Term 1',
    slotType: 'LESSON',
    notes: '',
  });

  const teacherOptions = useMemo(
    () =>
      teachers.filter(
        (t) =>
          !t.role ||
          ['teacher', 'hod', 'vice_principal', 'principal', 'school_owner', 'academic_coordinator'].includes(t.role)
      ),
    [teachers]
  );

  const loadTimetable = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (filterYearId) qs.set('academicYearId', filterYearId);
      if (filterClassId) qs.set('classId', filterClassId);
      if (filterTeacherId) qs.set('teacherId', filterTeacherId);
      if (filterSubjectId) qs.set('subjectId', filterSubjectId);
      if (filterDay) qs.set('dayOfWeek', filterDay);
      if (filterRoom) qs.set('roomLabel', filterRoom);
      if (filterTerm) qs.set('term', filterTerm);
      const linkQs = new URLSearchParams();
      if (filterTeacherId) linkQs.set('teacherId', filterTeacherId);
      const [res, linkRes] = await Promise.all([
        apiJson<{ slots?: TimetableSlot[]; teacherWorkload?: TeacherWorkloadEntry[]; rooms?: string[] }>(
          `/api/school/timetable${qs.toString() ? `?${qs.toString()}` : ''}`
        ),
        apiJson<{ assignments?: TeacherAssignmentSummary[] }>(
          `/api/school/timetable/teacher-assignments-summary${linkQs.toString() ? `?${linkQs.toString()}` : ''}`
        ).catch(() => ({ assignments: [] })),
      ]);
      setSlots(Array.isArray(res.slots) ? res.slots : []);
      setTeacherWorkload(Array.isArray(res.teacherWorkload) ? res.teacherWorkload : []);
      setAvailableRooms(Array.isArray(res.rooms) ? res.rooms : []);
      setAssignmentSummary(Array.isArray(linkRes.assignments) ? linkRes.assignments : []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filterYearId, filterClassId, filterTeacherId, filterSubjectId, filterDay, filterRoom, filterTerm]);

  useEffect(() => {
    void loadTimetable();
  }, [loadTimetable]);

  const draftCount = useMemo(() => slots.filter((s) => Number(s.is_published) !== 1).length, [slots]);
  const publishedCount = useMemo(() => slots.filter((s) => Number(s.is_published) === 1).length, [slots]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? '' : cur)), 5000);
  };

  function openCreateModal(presetDay?: number) {
    setEditingSlot(null);
    setConflicts([]);
    setError('');
    setForm({
      classId: filterClassId || (classes[0] ? String(classes[0].id) : ''),
      subjectId: subjects[0] ? String(subjects[0].id) : '',
      teacherUserId: filterTeacherId || '',
      academicYearId: currentYear ? String(currentYear.id) : '',
      dayOfWeek: String(presetDay || activeDay || 1),
      startTime: '08:00',
      endTime: '09:00',
      roomLabel: '',
      term: filterTerm || 'Term 1',
      slotType: 'LESSON',
      notes: '',
    });
    setShowModal(true);
  }

  function openEditModal(slot: TimetableSlot) {
    setEditingSlot(slot);
    setConflicts([]);
    setError('');
    setForm({
      classId: String(slot.class_id || ''),
      subjectId: String(slot.subject_id || ''),
      teacherUserId: slot.teacher_user_id ? String(slot.teacher_user_id) : '',
      academicYearId: slot.academic_year_id ? String(slot.academic_year_id) : currentYear ? String(currentYear.id) : '',
      dayOfWeek: String(slot.day_of_week || 1),
      startTime: slot.start_time || '08:00',
      endTime: slot.end_time || '09:00',
      roomLabel: slot.room_label || '',
      term: slot.term || 'Term 1',
      slotType: slot.slot_type || 'LESSON',
      notes: slot.notes || '',
    });
    setShowModal(true);
  }

  async function handleSaveSlot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setConflicts([]);
    try {
      const payload = {
        classId: Number(form.classId),
        subjectId: Number(form.subjectId),
        teacherUserId: form.teacherUserId ? Number(form.teacherUserId) : null,
        academicYearId: form.academicYearId ? Number(form.academicYearId) : null,
        dayOfWeek: Number(form.dayOfWeek),
        startTime: form.startTime,
        endTime: form.endTime,
        roomLabel: form.roomLabel.trim(),
        term: form.term,
        slotType: form.slotType,
        notes: form.notes.trim(),
      };

      const url = editingSlot ? `/api/school/timetable/${editingSlot.id}` : '/api/school/timetable';
      const method = editingSlot ? 'PUT' : 'POST';

      const token = localStorage.getItem('krr_token') || '';
      const resp = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        if (resp.status === 409 && Array.isArray(data.conflicts)) {
          setConflicts(data.conflicts);
        }
        setError(data.error || 'Could not save timetable slot.');
        return;
      }

      setShowModal(false);
      flashNotice(
        editingSlot
          ? (isFr ? 'Créneau modifié avec succès.' : 'Timetable period updated.')
          : (isFr ? 'Créneau ajouté (brouillon). Publiez pour rendre visible.' : 'Timetable period added as draft. Publish when ready.')
      );
      await loadTimetable();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(slotId: number) {
    setBusy(true);
    setError('');
    try {
      await apiJson(`/api/school/timetable/${slotId}`, { method: 'DELETE' });
      flashNotice(isFr ? 'Créneau supprimé.' : 'Timetable slot deleted.');
      await loadTimetable();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish(publish: boolean) {
    setBusy(true);
    setError('');
    try {
      const body = {
        ...(filterClassId ? { classId: Number(filterClassId) } : {}),
        ...(filterTerm ? { term: filterTerm } : {}),
        notifyTeachers,
      };
      const res = await apiJson<{ updated?: number; publishedCount?: number }>(
        publish ? '/api/school/timetable/publish' : '/api/school/timetable/unpublish',
        { method: 'POST', body: JSON.stringify(body) }
      );
      const count = res.publishedCount ?? res.updated ?? 0;
      flashNotice(
        publish
          ? (isFr
              ? `${count} créneau(x) publié(s) pour les enseignants, élèves et parents.`
              : `Published ${count} timetable period(s). Now visible to teachers, students, and parents.`)
          : (isFr
              ? `${count} créneau(x) remis en brouillon.`
              : `Moved ${count} period(s) back to draft.`)
      );
      await loadTimetable();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadPdf(view: 'weekly' | 'daily') {
    setBusy(true);
    setError('');
    try {
      const qs = new URLSearchParams({ view });
      if (filterClassId) qs.set('classId', filterClassId);
      if (filterTeacherId) qs.set('teacherId', filterTeacherId);
      if (filterTerm) qs.set('term', filterTerm);
      if (view === 'daily') qs.set('day', String(activeDay));
      const blob = await fetchAuthenticatedBlob(`/api/school/timetable/pdf?${qs.toString()}`);
      openBlobDocument(blob.blobUrl, blob.filename || `timetable-${view}.pdf`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const slotsByDay = useMemo(() => {
    const map: Record<number, TimetableSlot[]> = {};
    for (const d of DAYS) map[d] = [];
    for (const s of slots) {
      const key = Number(s.day_of_week || 1);
      if (!map[key]) map[key] = [];
      map[key].push(s);
    }
    for (const d of Object.keys(map)) {
      map[Number(d)].sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));
    }
    return map;
  }, [slots]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[#0F2942] dark:text-amber-400" />
            {isFr ? 'Gestion des Emplois du Temps' : 'Timetable Builder & Publishing'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            {isFr
              ? 'Planifiez les cours, TP, doubles périodes, examens et pauses avec détection automatique des conflits (classe, enseignant, salle).'
              : 'Schedule classes, practicals, double periods, exams, and breaks with automatic conflict checks for teachers, classes, and rooms.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDownloadPdf('weekly')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            {isFr ? 'PDF Hebdo' : 'Weekly PDF'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDownloadPdf('daily')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            {isFr ? 'PDF Jour' : 'Daily PDF'}
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2942] hover:bg-[#163A5C] dark:bg-amber-600 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              {isFr ? 'Ajouter un créneau' : 'Add Period'}
            </button>
          )}
        </div>
      </div>

      {/* Filters & Publish bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {academicYears.length > 0 && (
            <select
              value={filterYearId}
              onChange={(e) => setFilterYearId(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="">{isFr ? 'Toutes années' : 'All years'}</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>{y.name}</option>
              ))}
            </select>
          )}
          <select
            value={filterTerm}
            onChange={(e) => setFilterTerm(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="">{isFr ? 'Tous trimestres' : 'All terms'}</option>
            {TERMS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <select
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="">{isFr ? 'Toutes classes' : 'All classes'}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={filterTeacherId}
            onChange={(e) => setFilterTeacherId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="">{isFr ? 'Tous enseignants' : 'All teachers'}</option>
            {teacherOptions.map((t) => (
              <option key={t.id} value={t.id}>{t.full_name}</option>
            ))}
          </select>
          <select
            value={filterSubjectId}
            onChange={(e) => setFilterSubjectId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="">{isFr ? 'Toutes matières' : 'All subjects'}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            value={filterDay}
            onChange={(e) => setFilterDay(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="">{isFr ? 'Tous jours' : 'All days'}</option>
            {DAYS.map((d) => (
              <option key={d} value={d}>{DAY_LABELS[d][isFr ? 'fr' : 'en']}</option>
            ))}
          </select>
          {availableRooms.length > 0 && (
            <select
              value={filterRoom}
              onChange={(e) => setFilterRoom(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="">{isFr ? 'Toutes salles' : 'All rooms/labs'}</option>
              {availableRooms.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          )}
          <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode('weekly')}
              className={`px-3 py-1.5 text-xs font-semibold ${viewMode === 'weekly' ? 'bg-[#0F2942] text-white dark:bg-amber-600' : 'text-slate-600 dark:text-slate-300'}`}
            >
              {isFr ? 'Semaine' : 'Weekly'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`px-3 py-1.5 text-xs font-semibold ${viewMode === 'daily' ? 'bg-[#0F2942] text-white dark:bg-amber-600' : 'text-slate-600 dark:text-slate-300'}`}
            >
              {isFr ? 'Jour' : 'Daily'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('workload')}
              className={`px-3 py-1.5 text-xs font-semibold ${viewMode === 'workload' ? 'bg-[#0F2942] text-white dark:bg-amber-600' : 'text-slate-600 dark:text-slate-300'}`}
            >
              {isFr ? `Charges (${teacherWorkload.length})` : `Workload (${teacherWorkload.length})`}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('linkage')}
              className={`px-3 py-1.5 text-xs font-semibold ${viewMode === 'linkage' ? 'bg-[#0F2942] text-white dark:bg-amber-600' : 'text-slate-600 dark:text-slate-300'}`}
            >
              {isFr ? `Liens (${assignmentSummary.length})` : `Linkage (${assignmentSummary.length})`}
            </button>
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500">
              {publishedCount} {isFr ? 'publiés' : 'published'} · {draftCount} {isFr ? 'brouillons' : 'drafts'}
            </span>
            <label className="text-[11px] text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyTeachers}
                onChange={(e) => setNotifyTeachers(e.target.checked)}
              />
              {isFr ? 'Notifier enseignants' : 'Email teachers'}
            </label>
            <button
              type="button"
              disabled={busy || slots.length === 0}
              onClick={() => void handlePublish(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {isFr ? 'Publier' : 'Publish'}
            </button>
            <button
              type="button"
              disabled={busy || publishedCount === 0}
              onClick={() => void handlePublish(false)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold disabled:opacity-50"
            >
              <EyeOff className="w-3.5 h-3.5" />
              {isFr ? 'Dépublier' : 'Unpublish'}
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 px-4 py-2.5 text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && !showModal && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-4 py-2.5 text-sm text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Timetable Grid */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
          {isFr ? 'Chargement de l’emploi du temps…' : 'Loading timetable…'}
        </div>
      ) : viewMode === 'weekly' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {DAYS.map((day) => {
            const daySlots = slotsByDay[day] || [];
            return (
              <div
                key={day}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
              >
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-xs uppercase tracking-wide text-[#0F2942] dark:text-amber-400">
                    {DAY_LABELS[day][isFr ? 'fr' : 'en']}
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openCreateModal(day)}
                      className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0F2942] dark:hover:text-white inline-flex items-center gap-0.5"
                    >
                      <Plus className="w-3 h-3" /> {isFr ? 'Ajouter' : 'Add'}
                    </button>
                  )}
                </div>
                <div className="p-3 space-y-2 flex-1">
                  {daySlots.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4 text-center">
                      {isFr ? 'Aucun cours programmé' : 'No periods scheduled'}
                    </p>
                  ) : (
                    daySlots.map((slot) => (
                      <div
                        key={slot.id}
                        className={`rounded-xl border p-2.5 space-y-1 text-xs ${SLOT_TYPE_COLOR[slot.slot_type] || SLOT_TYPE_COLOR.LESSON}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold">
                            {slot.start_time} – {slot.end_time}
                          </span>
                          <span className="text-[10px] font-semibold flex items-center gap-1">
                            {Number(slot.is_published) === 1 ? (
                              <span className="text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-0.5">
                                <Eye className="w-3 h-3" /> {isFr ? 'Publié' : 'Live'}
                              </span>
                            ) : (
                              <span className="text-amber-700 dark:text-amber-300">
                                {isFr ? 'Brouillon' : 'Draft'}
                              </span>
                            )}
                          </span>
                        </div>
                        <p className="font-bold text-sm leading-tight">
                          {slot.slot_type === 'BREAK'
                            ? (isFr ? 'Récréation / Pause' : 'Break / Recess')
                            : (slot.subject_name || `Subject #${slot.subject_id}`)}
                        </p>
                        <p className="opacity-85">
                          {slot.class_name || `Class #${slot.class_id}`}
                          {slot.room_label ? ` · ${slot.room_label}` : ''}
                        </p>
                        {slot.teacher_name && <p className="opacity-80">{slot.teacher_name}</p>}
                        {slot.notes && <p className="italic text-[11px] opacity-75">{slot.notes}</p>}
                        {canManage && (
                          <div className="flex items-center justify-end gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(slot)}
                              className="p-1 rounded bg-white/70 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-900"
                              title={isFr ? 'Modifier' : 'Edit'}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(slot.id)}
                              className="p-1 rounded bg-white/70 dark:bg-slate-900/60 hover:text-rose-600"
                              title={isFr ? 'Supprimer' : 'Delete'}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'workload' ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
            <h4 className="font-bold text-sm text-slate-900 dark:text-white">
              {isFr ? 'Charge horaire hebdomadaire par enseignant (Multi-matières)' : 'Weekly Teacher Workload Summary (Multi-Subject)'}
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">{isFr ? 'Enseignant' : 'Teacher'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Périodes / sem.' : 'Periods / wk'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Heures / sem.' : 'Hours / wk'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Matières assignées' : 'Subjects Breakdown'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Classes' : 'Classes'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {teacherWorkload.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      {isFr ? 'Aucune charge enregistrée pour ce filtre.' : 'No scheduled teacher workload found for the current filters.'}
                    </td>
                  </tr>
                ) : (
                  teacherWorkload.map((w) => (
                    <tr key={w.teacherUserId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{w.teacherName}</td>
                      <td className="px-4 py-3 font-mono font-bold">{w.totalPeriods}</td>
                      <td className="px-4 py-3 font-mono">{w.totalHours}h ({w.totalMinutes}m)</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {w.subjects.map((sub) => (
                            <span key={sub.subjectId} className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium">
                              {sub.subjectName}: {sub.periods}p / {sub.hours}h
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {w.classes.map((c) => `${c.className} (${c.periods})`).join(', ')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : viewMode === 'linkage' ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
            <h4 className="font-bold text-sm text-slate-900 dark:text-white">
              {isFr ? 'Liens Emploi du temps ↔ Notes, Présences & Fiches de progression' : 'Subject Assignment Linkage (Timetable ↔ Marks, Attendance & Progression)'}
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">{isFr ? 'Enseignant' : 'Teacher'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Classe' : 'Class'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Matière' : 'Subject'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Créneaux' : 'Timetable Slots'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Notes' : 'Marks Recorded'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Présences' : 'Attendance'}</th>
                  <th className="px-4 py-2.5">{isFr ? 'Progressions' : 'Progression Sheets'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assignmentSummary.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      {isFr ? 'Aucune affectation active.' : 'No active teacher-subject assignments yet.'}
                    </td>
                  </tr>
                ) : (
                  assignmentSummary.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">{row.teacher_name}</td>
                      <td className="px-4 py-2.5">{row.class_name}</td>
                      <td className="px-4 py-2.5 font-medium">{row.subject_name}</td>
                      <td className="px-4 py-2.5 font-mono">{row.timetable_slot_count}</td>
                      <td className="px-4 py-2.5 font-mono">{row.marks_count}</td>
                      <td className="px-4 py-2.5 font-mono">{row.attendance_count}</td>
                      <td className="px-4 py-2.5 font-mono">{row.progression_sheet_count}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex flex-wrap gap-1 p-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
            {DAYS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setActiveDay(d)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  activeDay === d
                    ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {DAY_LABELS[d][isFr ? 'fr' : 'en']} ({(slotsByDay[d] || []).length})
              </button>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">{isFr ? 'Horaire' : 'Time'}</th>
                  <th className="px-4 py-3">{isFr ? 'Type' : 'Type'}</th>
                  <th className="px-4 py-3">{isFr ? 'Matière / Activité' : 'Subject / Activity'}</th>
                  <th className="px-4 py-3">{isFr ? 'Classe' : 'Class'}</th>
                  <th className="px-4 py-3">{isFr ? 'Enseignant' : 'Teacher'}</th>
                  <th className="px-4 py-3">{isFr ? 'Salle' : 'Room'}</th>
                  <th className="px-4 py-3">{isFr ? 'Statut' : 'Status'}</th>
                  {canManage && <th className="px-4 py-3 text-right">{isFr ? 'Actions' : 'Actions'}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(slotsByDay[activeDay] || []).length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 8 : 7} className="px-4 py-8 text-center text-sm text-slate-400">
                      {isFr ? 'Aucun créneau pour ce jour.' : 'No periods scheduled for this day.'}
                    </td>
                  </tr>
                ) : (
                  (slotsByDay[activeDay] || []).map((slot) => (
                    <tr key={slot.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono font-semibold text-xs">{slot.start_time} – {slot.end_time}</td>
                      <td className="px-4 py-3 text-xs">{SLOT_TYPES.find((t) => t.value === slot.slot_type)?.[isFr ? 'fr' : 'en'] || slot.slot_type}</td>
                      <td className="px-4 py-3 font-semibold">{slot.subject_name || (slot.slot_type === 'BREAK' ? 'Break' : '—')}</td>
                      <td className="px-4 py-3 text-xs">{slot.class_name || '—'}</td>
                      <td className="px-4 py-3 text-xs">{slot.teacher_name || '—'}</td>
                      <td className="px-4 py-3 text-xs">{slot.room_label || '—'}</td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {Number(slot.is_published) === 1
                          ? <span className="text-emerald-700 dark:text-emerald-400">{isFr ? 'Publié' : 'Published'}</span>
                          : <span className="text-amber-700 dark:text-amber-400">{isFr ? 'Brouillon' : 'Draft'}</span>}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <button type="button" onClick={() => openEditModal(slot)} className="p-1.5 rounded border border-slate-300 dark:border-slate-700">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => void handleDelete(slot.id)} className="p-1.5 rounded border border-rose-200 text-rose-600">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveSlot}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                {editingSlot
                  ? (isFr ? 'Modifier le créneau' : 'Edit Timetable Period')
                  : (isFr ? 'Nouveau créneau d’emploi du temps' : 'Add Timetable Period')}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {error}
                </p>
                {conflicts.map((c, i) => (
                  <p key={i} className="pl-5">• {c.type}: {c.message}</p>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Classe' : 'Class'} *</label>
                <select required value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="">{isFr ? 'Sélectionner...' : 'Select class...'}</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Matière' : 'Subject'} *</label>
                <select required value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="">{isFr ? 'Sélectionner...' : 'Select subject...'}</option>
                  {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Enseignant' : 'Teacher'}</label>
                <select value={form.teacherUserId} onChange={(e) => setForm({ ...form, teacherUserId: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  <option value="">{isFr ? 'Aucun / non assigné' : 'Unassigned / optional'}</option>
                  {teacherOptions.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Type de créneau' : 'Period Type'}</label>
                <select value={form.slotType} onChange={(e) => setForm({ ...form, slotType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  {SLOT_TYPES.map((st) => <option key={st.value} value={st.value}>{isFr ? st.fr : st.en}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Jour' : 'Day'} *</label>
                <select value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  {DAYS.map((d) => <option key={d} value={d}>{DAY_LABELS[d][isFr ? 'fr' : 'en']}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Trimestre' : 'Term'}</label>
                <select value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                  {TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Début (HH:MM)' : 'Start Time'} *</label>
                <input required type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Fin (HH:MM)' : 'End Time'} *</label>
                <input required type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Salle / Labo' : 'Room / Lab'}</label>
                <input value={form.roomLabel} onChange={(e) => setForm({ ...form, roomLabel: e.target.value })} placeholder={isFr ? 'Ex. Salle 12 / Labo Physique' : 'e.g., Room 12 / Physics Lab'} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Remarques (optionnel)' : 'Notes (optional)'}</label>
                <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold">
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#0F2942] hover:bg-[#163A5C] dark:bg-amber-600 text-white text-xs font-bold disabled:opacity-50">
                {busy ? (isFr ? 'Enregistrement…' : 'Saving…') : (isFr ? 'Enregistrer' : 'Save Period')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
