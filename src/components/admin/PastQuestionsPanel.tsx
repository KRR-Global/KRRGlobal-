import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFormData, apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { Lang } from '../../i18n';

interface PastQuestionMetaClass {
  id: number;
  name: string;
  section?: string;
  pathway_type?: string;
  education_level_code: 'NURSERY' | 'PRIMARY' | 'SECONDARY';
  is_exam_class: boolean;
}

interface PastQuestionItem {
  id: number;
  class_id: number | null;
  subject_id: number | null;
  education_level_code: string;
  exam_body: string;
  exam_year: number;
  paper_type: string;
  language?: string;
  title: string;
  description: string;
  original_filename: string;
  file_ext: string;
  size_bytes: number;
  is_published: number;
  download_count: number;
  class_name?: string | null;
  subject_name?: string | null;
  uploaded_by_name?: string | null;
  created_at: string;
}

const EXAM_BODY_OPTIONS = [
  { value: 'GCE_OL', label: 'GCE Ordinary Level' },
  { value: 'GCE_AL', label: 'GCE Advanced Level' },
  { value: 'BEPC', label: 'BEPC' },
  { value: 'PROBATOIRE', label: 'Probatoire' },
  { value: 'BACCALAUREAT', label: 'Baccalauréat' },
  { value: 'CAP', label: 'CAP (Technical)' },
  { value: 'FSLC', label: 'FSLC' },
  { value: 'CEP', label: 'CEP' },
  { value: 'MOCK', label: 'Mock Exam' },
  { value: 'SCHOOL_EXAM', label: 'School Exam' },
  { value: 'OTHER', label: 'Other' },
];

const PAPER_TYPE_OPTIONS = [
  { value: 'QUESTION_PAPER', en: 'Question Paper', fr: 'Épreuve' },
  { value: 'MARKING_SCHEME', en: 'Marking Scheme', fr: 'Barème / Corrigé' },
  { value: 'MODEL_ANSWER', en: 'Model Answer', fr: 'Correction type' },
  { value: 'PRACTICAL', en: 'Practical Paper', fr: 'Épreuve pratique' },
  { value: 'TECHNICAL_DRAWING', en: 'Technical Drawing', fr: 'Dessin technique' },
  { value: 'REVISION_NOTES', en: 'Revision Notes', fr: 'Fiche de révision' },
];

const LANG_OPTIONS = [
  { value: 'en', en: 'English', fr: 'Anglais' },
  { value: 'fr', en: 'French', fr: 'Français' },
  { value: 'bilingual', en: 'Bilingual EN/FR', fr: 'Bilingue EN/FR' },
];

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PastQuestionsPanel({ lang }: { lang: Lang }) {
  const isFr = lang === 'fr';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [items, setItems] = useState<PastQuestionItem[]>([]);
  const [classes, setClasses] = useState<PastQuestionMetaClass[]>([]);
  const [subjects, setSubjects] = useState<Array<{ id: number; name: string; code?: string }>>([]);
  const [canManage, setCanManage] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [filterClassId, setFilterClassId] = useState('');
  const [filterExamBody, setFilterExamBody] = useState('ALL');
  const [filterPaperType, setFilterPaperType] = useState('ALL');
  const [filterLanguage, setFilterLanguage] = useState('ALL');
  const [filterYear, setFilterYear] = useState('');

  // Upload form
  const [showUpload, setShowUpload] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [examBody, setExamBody] = useState('GCE_OL');
  const [examYear, setExamYear] = useState(String(new Date().getFullYear()));
  const [paperType, setPaperType] = useState('QUESTION_PAPER');
  const [paperLang, setPaperLang] = useState('en');
  const [isPublished, setIsPublished] = useState(true);
  const [onlyExamClasses, setOnlyExamClasses] = useState(false);

  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<PastQuestionItem | null>(null);
  const [editingItem, setEditingItem] = useState<PastQuestionItem | null>(null);
  const [editForm, setEditForm] = useState({ title: '', description: '', examBody: 'GCE_OL', examYear: '2026', paperType: 'QUESTION_PAPER', language: 'en' });
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (filterClassId) qs.set('classId', filterClassId);
      if (filterExamBody !== 'ALL') qs.set('examBody', filterExamBody);
      if (filterPaperType !== 'ALL') qs.set('paperType', filterPaperType);
      if (filterLanguage !== 'ALL') qs.set('language', filterLanguage);
      if (filterYear.trim()) qs.set('examYear', filterYear.trim());
      if (search.trim()) qs.set('search', search.trim());

      const [metaRes, listRes] = await Promise.all([
        apiJson<{
          classes: PastQuestionMetaClass[];
          subjects: Array<{ id: number; name: string; code?: string }>;
          canManage: boolean;
        }>('/api/past-questions/meta'),
        apiJson<{ pastQuestions: PastQuestionItem[]; canManage: boolean }>(
          `/api/past-questions${qs.toString() ? `?${qs.toString()}` : ''}`
        ),
      ]);
      setClasses(metaRes.classes || []);
      setSubjects(metaRes.subjects || []);
      setCanManage(Boolean(metaRes.canManage ?? listRes.canManage));
      setItems(listRes.pastQuestions || []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [filterClassId, filterExamBody, filterLanguage, filterPaperType, filterYear, search]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectableClasses = useMemo(() => {
    if (!onlyExamClasses) return classes;
    const examOnly = classes.filter((c) => c.is_exam_class);
    return examOnly.length > 0 ? examOnly : classes;
  }, [classes, onlyExamClasses]);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((cur) => (cur === msg ? '' : cur)), 4500);
  };

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError(isFr ? 'Veuillez choisir un fichier d’épreuve à importer.' : 'Please choose a file to upload.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const selectedClass = classes.find((c) => String(c.id) === classId);
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title.trim() || file.name.replace(/\.[^.]+$/, ''));
      fd.append('description', description.trim());
      if (classId) fd.append('classId', classId);
      if (subjectId) fd.append('subjectId', subjectId);
      fd.append('educationLevelCode', selectedClass?.education_level_code || 'SECONDARY');
      fd.append('examBody', examBody);
      fd.append('examYear', examYear);
      fd.append('paperType', paperType);
      fd.append('language', paperLang);
      fd.append('isPublished', isPublished ? '1' : '0');

      await apiFormData('/api/past-questions', fd);
      setShowUpload(false);
      setFile(null);
      setTitle('');
      setDescription('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      flashNotice(
        isFr
          ? 'Ancienne épreuve importée avec succès.'
          : 'Past exam paper uploaded and saved.'
      );
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function handleTogglePublish(item: PastQuestionItem) {
    setBusyId(item.id);
    setError('');
    try {
      const next = item.is_published === 1 ? 0 : 1;
      await apiJson(`/api/past-questions/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublished: next === 1 }),
      });
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, is_published: next } : row))
      );
      flashNotice(
        next === 1
          ? (isFr ? 'Épreuve rendue visible aux élèves.' : 'Paper published to students.')
          : (isFr ? 'Épreuve retirée de la vue élève.' : 'Paper hidden from students (draft).')
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDownload(item: PastQuestionItem) {
    setBusyId(item.id);
    setError('');
    try {
      const blob = await fetchAuthenticatedBlob(`/api/past-questions/${item.id}/download`);
      openBlobDocument(blob.blobUrl, blob.filename || item.original_filename);
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, download_count: Number(row.download_count || 0) + 1 } : row
        )
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handlePreview(item: PastQuestionItem) {
    setBusyId(item.id);
    setError('');
    try {
      const blob = await fetchAuthenticatedBlob(`/api/past-questions/${item.id}/download?inline=1`);
      openBlobDocument(blob.blobUrl, blob.filename || item.original_filename);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    setBusyId(editingItem.id);
    setError('');
    try {
      await apiJson(`/api/past-questions/${editingItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editForm.title.trim(),
          description: editForm.description.trim(),
          examBody: editForm.examBody,
          examYear: Number(editForm.examYear),
          paperType: editForm.paperType,
          language: editForm.language,
        }),
      });
      setEditingItem(null);
      flashNotice(isFr ? 'Métadonnées mises à jour.' : 'Past paper details updated.');
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleReplaceFile(fileObj: File) {
    if (!replaceTargetId) return;
    setBusyId(replaceTargetId);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', fileObj);
      const token = localStorage.getItem('krr_token') || '';
      const resp = await fetch(`/api/past-questions/${replaceTargetId}/file`, {
        method: 'PUT',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      if (!resp.ok) {
        const d = await resp.json().catch(() => ({}));
        throw new Error(d.error || 'Could not replace file.');
      }
      flashNotice(isFr ? 'Fichier remplacé avec succès.' : 'Past paper file replaced.');
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setReplaceTargetId(null);
      setBusyId(null);
      if (replaceFileInputRef.current) replaceFileInputRef.current.value = '';
    }
  }

  async function handleDelete(item: PastQuestionItem) {
    setBusyId(item.id);
    setError('');
    try {
      await apiJson(`/api/past-questions/${item.id}`, { method: 'DELETE' });
      setConfirmDelete(null);
      setItems((prev) => prev.filter((row) => row.id !== item.id));
      flashNotice(isFr ? 'Épreuve supprimée.' : 'Past question paper deleted.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const totalDownloads = useMemo(
    () => items.reduce((sum, it) => sum + Number(it.download_count || 0), 0),
    [items]
  );

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#0F2942] dark:text-amber-400" />
            {isFr ? 'Anciennes Épreuves & Examens' : 'Past Exam Questions'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {isFr
              ? 'Importez des sujets réels (PDF, Word, images) pour vos classes d’examen afin que les élèves puissent les télécharger et réviser.'
              : 'Upload real past exam papers (PDF, Word, PowerPoint, or images) for exam classes so students can download and study inside their portal.'}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowUpload((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F2942] hover:bg-[#163A5C] dark:bg-amber-600 dark:hover:bg-amber-700 text-white text-sm font-semibold"
          >
            {showUpload ? <X className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
            {showUpload
              ? (isFr ? 'Fermer' : 'Close Form')
              : (isFr ? 'Importer une épreuve' : 'Upload Past Paper')}
          </button>
        )}
      </div>

      {/* Compact real metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">{isFr ? 'Épreuves enregistrées' : 'Uploaded Papers'}</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">{items.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">{isFr ? 'Publiées aux élèves' : 'Published to Students'}</p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
            {items.filter((i) => i.is_published === 1).length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-slate-500">{isFr ? 'Téléchargements réels' : 'Student Downloads'}</p>
          <p className="text-2xl font-bold text-sky-700 dark:text-sky-400 mt-0.5">{totalDownloads}</p>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Upload Form */}
      {showUpload && canManage && (
        <form
          onSubmit={handleUpload}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
        >
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {isFr ? 'Nouvelle épreuve d’examen' : 'Upload a New Past Paper'}
          </h3>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isFr ? 'Fichier réel (PDF, Word, PowerPoint, image, texte — max 25 Mo)' : 'Paper File (PDF, Word, PowerPoint, image, or text — max 25 MB)'} *
              </label>
              <input
                ref={fileInputRef}
                type="file"
                required
                accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.txt"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] || null;
                  setFile(chosen);
                  if (chosen && !title.trim()) {
                    setTitle(chosen.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
                  }
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[#0F2942] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isFr ? 'Titre de l’épreuve' : 'Title'} *
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isFr ? 'Ex. GCE O/L Mathématiques Paper 2 — 2025' : 'e.g., GCE O/L Mathematics Paper 2 — 2025'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {isFr ? 'Classe cible' : 'Target Class'}
                </label>
                <label className="text-[11px] text-slate-500 flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyExamClasses}
                    onChange={(e) => setOnlyExamClasses(e.target.checked)}
                  />
                  {isFr ? 'Classes d’examen' : 'Exam classes only'}
                </label>
              </div>
              <select
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">{isFr ? 'Toutes les classes de l’école' : 'All school classes'}</option>
                {selectableClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.is_exam_class ? (isFr ? ' (Examen)' : ' (Exam Class)') : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isFr ? 'Matière' : 'Subject'}
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">{isFr ? 'Général / non précisé' : 'General / unspecified'}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isFr ? 'Examen officiel' : 'Exam Body'}
              </label>
              <select
                value={examBody}
                onChange={(e) => setExamBody(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {EXAM_BODY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {isFr ? 'Année' : 'Exam Year'}
                </label>
                <input
                  type="number"
                  min={1990}
                  max={2035}
                  value={examYear}
                  onChange={(e) => setExamYear(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {isFr ? 'Type de document' : 'Paper Type'}
                </label>
                <select
                  value={paperType}
                  onChange={(e) => setPaperType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {PAPER_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {isFr ? opt.fr : opt.en}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {isFr ? 'Langue du sujet' : 'Paper Language'}
                </label>
                <select
                  value={paperLang}
                  onChange={(e) => setPaperLang(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  {LANG_OPTIONS.map((l) => (
                    <option key={l.value} value={l.value}>{isFr ? l.fr : l.en}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isFr ? 'Consignes ou notes (optionnel)' : 'Short Notes or Instructions (optional)'}
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={isFr ? 'Ex. Durée 2h30, calculatrice autorisée.' : 'e.g., Time allowed 2h30m. Answer all questions in Section A.'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <label className="sm:col-span-2 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="accent-emerald-700"
              />
              {isFr
                ? 'Publier immédiatement dans le portail des élèves'
                : 'Publish immediately so students can view and download'}
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowUpload(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium"
            >
              {isFr ? 'Annuler' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="px-5 py-2 rounded-lg bg-[#0F2942] hover:bg-[#163A5C] dark:bg-amber-600 text-white text-sm font-semibold disabled:opacity-60"
            >
              {uploading
                ? (isFr ? 'Envoi en cours…' : 'Uploading…')
                : (isFr ? 'Enregistrer l’épreuve' : 'Save & Upload')}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isFr ? 'Rechercher une épreuve...' : 'Search past papers...'}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={filterClassId}
          onChange={(e) => setFilterClassId(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="">{isFr ? 'Toutes classes' : 'All classes'}</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={filterExamBody}
          onChange={(e) => setFilterExamBody(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="ALL">{isFr ? 'Tous examens' : 'All exams'}</option>
          {EXAM_BODY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <select
          value={filterPaperType}
          onChange={(e) => setFilterPaperType(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="ALL">{isFr ? 'Tous types' : 'All types'}</option>
          {PAPER_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {isFr ? opt.fr : opt.en}
            </option>
          ))}
        </select>
        <select
          value={filterLanguage}
          onChange={(e) => setFilterLanguage(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="ALL">{isFr ? 'Toutes langues' : 'All languages'}</option>
          {LANG_OPTIONS.map((l) => (
            <option key={l.value} value={l.value}>{isFr ? l.fr : l.en}</option>
          ))}
        </select>
        <input
          type="number"
          placeholder={isFr ? 'Année' : 'Year'}
          value={filterYear}
          onChange={(e) => setFilterYear(e.target.value)}
          className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        />
      </div>

      {/* Papers list */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
          {isFr ? 'Chargement des épreuves…' : 'Loading past papers…'}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
          <FileText className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {isFr ? 'Aucune ancienne épreuve importée pour le moment.' : 'No past exam papers uploaded yet.'}
          </p>
          <p className="text-xs text-slate-500">
            {isFr
              ? 'Cliquez sur « Importer une épreuve » pour ajouter un sujet PDF ou Word réel.'
              : 'Click "Upload Past Paper" to add a real PDF, Word, or image exam paper for students.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">{isFr ? 'Épreuve' : 'Paper'}</th>
                <th className="px-4 py-3 font-semibold">{isFr ? 'Classe & Matière' : 'Class & Subject'}</th>
                <th className="px-4 py-3 font-semibold">{isFr ? 'Examen / Année' : 'Exam / Year'}</th>
                <th className="px-4 py-3 font-semibold">{isFr ? 'Statut' : 'Status'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isFr ? 'Actions' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3.5 align-top">
                    <p className="font-semibold text-slate-900 dark:text-white">{item.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {item.file_ext.toUpperCase()} · {formatFileSize(item.size_bytes)} ·{' '}
                      {item.download_count} {isFr ? 'tél.' : 'downloads'}
                    </p>
                    {item.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                        {item.description}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3.5 align-top text-xs text-slate-700 dark:text-slate-300">
                    <p className="font-medium">{item.class_name || (isFr ? 'Toutes classes' : 'All classes')}</p>
                    <p className="text-slate-500">{item.subject_name || '—'}</p>
                  </td>
                  <td className="px-4 py-3.5 align-top text-xs">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">{item.exam_body.replace(/_/g, ' ')}</p>
                    <p className="text-slate-500">
                      {item.exam_year} · {PAPER_TYPE_OPTIONS.find((p) => p.value === item.paper_type)?.[isFr ? 'fr' : 'en'] || item.paper_type}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 align-top text-xs">
                    <span
                      className={`font-semibold ${
                        item.is_published === 1
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {item.is_published === 1
                        ? (isFr ? 'Publiée' : 'Published')
                        : (isFr ? 'Brouillon' : 'Draft')}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 align-top">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handlePreview(item)}
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={isFr ? 'Aperçu' : 'Preview'}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleDownload(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={isFr ? 'Télécharger' : 'Download'}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isFr ? 'Télécharger' : 'Download'}</span>
                      </button>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => {
                              setEditingItem(item);
                              setEditForm({
                                title: item.title,
                                description: item.description || '',
                                examBody: item.exam_body,
                                examYear: String(item.exam_year),
                                paperType: item.paper_type,
                                language: item.language || 'en',
                              });
                            }}
                            className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={isFr ? 'Modifier' : 'Edit details'}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => {
                              setReplaceTargetId(item.id);
                              replaceFileInputRef.current?.click();
                            }}
                            className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={isFr ? 'Remplacer le fichier' : 'Replace file'}
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleTogglePublish(item)}
                            className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={
                              item.is_published === 1
                                ? (isFr ? 'Masquer aux élèves' : 'Hide from students')
                                : (isFr ? 'Publier aux élèves' : 'Publish to students')
                            }
                          >
                            {item.is_published === 1 ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => setConfirmDelete(item)}
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                            title={isFr ? 'Supprimer' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Inline Delete Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xl">
            <h3 className="font-bold text-base text-slate-900 dark:text-white">
              {isFr ? 'Supprimer cette épreuve ?' : 'Delete this past paper?'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {confirmDelete.title}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={() => void handleDelete(confirmDelete)}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                {isFr ? 'Supprimer' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Hidden replace file input */}
      <input
        ref={replaceFileInputRef}
        type="file"
        className="hidden"
        accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.txt"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleReplaceFile(f);
        }}
      />

      {/* Edit Metadata Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-bold text-base text-slate-900 dark:text-white">
              {isFr ? 'Modifier les détails de l’épreuve' : 'Edit Past Paper Details'}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Titre' : 'Title'}</label>
                <input required value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">{isFr ? 'Examen' : 'Exam Body'}</label>
                  <select value={editForm.examBody} onChange={(e) => setEditForm({ ...editForm, examBody: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    {EXAM_BODY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{isFr ? 'Année' : 'Year'}</label>
                  <input type="number" value={editForm.examYear} onChange={(e) => setEditForm({ ...editForm, examYear: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">{isFr ? 'Type' : 'Paper Type'}</label>
                  <select value={editForm.paperType} onChange={(e) => setEditForm({ ...editForm, paperType: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    {PAPER_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{isFr ? o.fr : o.en}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{isFr ? 'Langue' : 'Language'}</label>
                  <select value={editForm.language} onChange={(e) => setEditForm({ ...editForm, language: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                    {LANG_OPTIONS.map((l) => <option key={l.value} value={l.value}>{isFr ? l.fr : l.en}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{isFr ? 'Description' : 'Notes'}</label>
                <textarea rows={2} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingItem(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold">
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button type="submit" disabled={busyId === editingItem.id} className="px-4 py-2 rounded-lg bg-[#0F2942] text-white text-xs font-bold">
                {isFr ? 'Enregistrer' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
