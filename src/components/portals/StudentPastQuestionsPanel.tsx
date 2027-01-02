import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Download, Eye, FileText, Search, Sparkles } from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { Lang } from '../../i18n';

interface StudentPastPaperItem {
  id: number;
  title: string;
  description: string;
  exam_body: string;
  exam_year: number;
  paper_type: string;
  language?: string;
  original_filename: string;
  file_ext: string;
  size_bytes: number;
  download_count: number;
  class_name?: string | null;
  subject_name?: string | null;
  uploaded_by_name?: string | null;
  created_at: string;
}

const EXAM_BODY_FILTERS = [
  { value: 'ALL', label: 'All Exams' },
  { value: 'GCE_OL', label: 'GCE O/L' },
  { value: 'GCE_AL', label: 'GCE A/L' },
  { value: 'BEPC', label: 'BEPC' },
  { value: 'PROBATOIRE', label: 'Probatoire' },
  { value: 'BACCALAUREAT', label: 'Baccalauréat' },
  { value: 'CAP', label: 'CAP' },
  { value: 'FSLC', label: 'FSLC' },
  { value: 'CEP', label: 'CEP' },
  { value: 'MOCK', label: 'Mock' },
  { value: 'SCHOOL_EXAM', label: 'School Exam' },
];

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StudentPastQuestionsPanel({
  lang,
  onStudyWithAi,
}: {
  lang: Lang;
  onStudyWithAi?: (context: { subjectName: string; prompt: string }) => void;
}) {
  const isFr = lang === 'fr';
  const [items, setItems] = useState<StudentPastPaperItem[]>([]);
  const [subjects, setSubjects] = useState<Array<{ id: number; name: string }>>([]);
  const [years, setYears] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const [search, setSearch] = useState('');
  const [examBody, setExamBody] = useState('ALL');
  const [subjectId, setSubjectId] = useState('');
  const [examYear, setExamYear] = useState('');
  const [paperType, setPaperType] = useState('ALL');
  const [paperLang, setPaperLang] = useState('ALL');

  const loadPapers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (examBody !== 'ALL') qs.set('examBody', examBody);
      if (subjectId) qs.set('subjectId', subjectId);
      if (examYear) qs.set('examYear', examYear);
      if (paperType !== 'ALL') qs.set('paperType', paperType);
      if (paperLang !== 'ALL') qs.set('language', paperLang);
      if (search.trim()) qs.set('search', search.trim());

      const [metaRes, listRes] = await Promise.all([
        apiJson<{ subjects: Array<{ id: number; name: string }>; years: number[] }>(
          '/api/past-questions/meta'
        ),
        apiJson<{ pastQuestions: StudentPastPaperItem[] }>(
          `/api/past-questions${qs.toString() ? `?${qs.toString()}` : ''}`
        ),
      ]);
      setSubjects(metaRes.subjects || []);
      setYears(metaRes.years || []);
      setItems(listRes.pastQuestions || []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [examBody, examYear, paperLang, paperType, search, subjectId]);

  useEffect(() => {
    void loadPapers();
  }, [loadPapers]);

  async function handleDownload(item: StudentPastPaperItem) {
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

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-1">
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-[#0F2942] dark:text-amber-400" />
          {isFr ? 'Anciennes Épreuves d’Examen' : 'Past Exam Questions'}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {isFr
            ? 'Téléchargez les sujets et corrigés partagés par votre Censeur ou vos enseignants pour bien préparer vos examens.'
            : 'Download real past question papers and marking schemes uploaded by your Vice Principal and teachers.'}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isFr ? 'Rechercher par titre ou matière…' : 'Search by title or subject…'}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={examBody}
          onChange={(e) => setExamBody(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          {EXAM_BODY_FILTERS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.value === 'ALL' && isFr ? 'Tous examens' : opt.label}
            </option>
          ))}
        </select>
        <select
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="">{isFr ? 'Toutes matières' : 'All subjects'}</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {years.length > 0 && (
          <select
            value={examYear}
            onChange={(e) => setExamYear(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          >
            <option value="">{isFr ? 'Toutes années' : 'All years'}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        )}
        <select
          value={paperType}
          onChange={(e) => setPaperType(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="ALL">{isFr ? 'Tous types' : 'All types'}</option>
          <option value="QUESTION_PAPER">{isFr ? 'Épreuves' : 'Question Papers'}</option>
          <option value="MARKING_SCHEME">{isFr ? 'Corrigés / Barèmes' : 'Marking Schemes'}</option>
          <option value="MODEL_ANSWER">{isFr ? 'Corrections types' : 'Model Answers'}</option>
          <option value="PRACTICAL">{isFr ? 'Pratiques' : 'Practical Papers'}</option>
          <option value="TECHNICAL_DRAWING">{isFr ? 'Dessin technique' : 'Technical Drawing'}</option>
          <option value="REVISION_NOTES">{isFr ? 'Fiches de révision' : 'Revision Notes'}</option>
        </select>
        <select
          value={paperLang}
          onChange={(e) => setPaperLang(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
        >
          <option value="ALL">{isFr ? 'Toutes langues' : 'All languages'}</option>
          <option value="en">{isFr ? 'Anglais' : 'English'}</option>
          <option value="fr">{isFr ? 'Français' : 'French'}</option>
          <option value="bilingual">{isFr ? 'Bilingue' : 'Bilingual'}</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
          {isFr ? 'Chargement des épreuves…' : 'Loading past exam papers…'}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center space-y-2">
          <FileText className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {isFr ? 'Aucune épreuve disponible pour votre classe pour le moment.' : 'No past exam papers published for your class yet.'}
          </p>
          <p className="text-xs text-slate-500">
            {isFr
              ? 'Dès que votre Censeur ou vos enseignants publient des sujets, ils apparaîtront ici.'
              : 'As soon as your Vice Principal or teachers upload papers for your class, they will show up here.'}
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                  {item.exam_body.replace(/_/g, ' ')} · {item.exam_year}
                </p>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-500">
                  {item.subject_name || (isFr ? 'Général' : 'General')}
                  {item.class_name ? ` · ${item.class_name}` : ''} · {item.file_ext.toUpperCase()} · {formatSize(item.size_bytes)}
                </p>
                {item.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 leading-relaxed">
                    {item.description}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={async () => {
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
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold disabled:opacity-60"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {isFr ? 'Aperçu' : 'Preview'}
                </button>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void handleDownload(item)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F2942] hover:bg-[#163A5C] dark:bg-amber-600 text-white text-xs font-semibold disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isFr ? 'Télécharger' : 'Download Paper'}
                </button>
                {onStudyWithAi && (
                  <button
                    type="button"
                    onClick={() =>
                      onStudyWithAi({
                        subjectName: item.subject_name || '',
                        prompt: isFr
                          ? `Aide-moi à réviser pour "${item.title}" (${item.exam_body.replace(/_/g, ' ')} ${item.exam_year}). Quels sont les chapitres clés, la méthode pour gagner le maximum de points et un mini-quiz d'entraînement ?`
                          : `Help me revise for "${item.title}" (${item.exam_body.replace(/_/g, ' ')} ${item.exam_year}). Outline the key topics to review, common exam mistakes to avoid, and give me a quick practice quiz.`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    {isFr ? 'Réviser avec l’IA' : 'Study with AI'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
