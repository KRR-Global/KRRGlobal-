import { FormEvent, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, FileDown, ImagePlus, Plus, Save, Trash2 } from 'lucide-react';
import { apiFormData, apiJson } from '../../api';
import type { Lang } from '../../i18n';
import type {
  BrandingAsset,
  CommentCategory,
  CompetencyRemark,
  GradingScale,
  GradingScaleBand,
  PerformanceLevel,
  ReportCardTemplate,
} from '../../types';
import { CoverDesignerEditor } from '../report-card/CoverDesignerEditor';

interface ReportCardConfigPanelProps {
  lang: Lang;
  onNotify: (type: 'success' | 'error', msg: string) => void;
  onOpenExports?: () => void;
}

type ConfigSubTab = 'scales' | 'competencies' | 'comments' | 'template' | 'assets';

const PAGE_LABELS: Record<string, { en: string; fr: string }> = {
  front_cover: { en: 'Page 1: Front Cover', fr: 'Page 1 : Page de Garde' },
  academic_evaluation: { en: 'Academic Performance & Conduct Pages', fr: 'Pages d’Évaluation Académique & Conduite' },
  grading_reference: { en: 'Grading Scale & Competency Grid', fr: 'Barème de Notation & Grille de Compétences' },
  comment_bank: { en: 'Bilingual Teacher Comment Bank', fr: 'Banque d’Appréciations Bilingues' },
  back_cover: { en: 'Back Cover & Campus Profile', fr: 'Couverture Arrière & Profil' },
};

function normalizeBand(raw: Record<string, unknown>): GradingScaleBand {
  return {
    id: raw.id ? Number(raw.id) : undefined,
    minScore: Number(raw.minScore ?? raw.min_score ?? 0),
    maxScore: Number(raw.maxScore ?? raw.max_score ?? 20),
    minInclusive: raw.minInclusive !== undefined ? Boolean(raw.minInclusive) : Number(raw.min_inclusive ?? 1) === 1,
    maxInclusive: raw.maxInclusive !== undefined ? Boolean(raw.maxInclusive) : Number(raw.max_inclusive ?? 1) === 1,
    gradeLetter: String(raw.gradeLetter ?? raw.grade_letter ?? ''),
    gpaPoints: Number(raw.gpaPoints ?? raw.gpa_points ?? 0),
    remarkEn: String(raw.remarkEn ?? raw.remark_en ?? ''),
    remarkFr: String(raw.remarkFr ?? raw.remark_fr ?? ''),
    descriptionEn: String(raw.descriptionEn ?? raw.description_en ?? ''),
    descriptionFr: String(raw.descriptionFr ?? raw.description_fr ?? ''),
    isPassing: raw.isPassing !== undefined ? Boolean(raw.isPassing) : Number(raw.is_passing ?? 1) === 1,
    colorHex: String(raw.colorHex ?? raw.color_hex ?? '#0F766E'),
    sortOrder: Number(raw.sortOrder ?? raw.sort_order ?? 1),
  };
}

export function ReportCardConfigPanel({ lang, onNotify, onOpenExports }: ReportCardConfigPanelProps) {
  const [subTab, setSubTab] = useState<ConfigSubTab>('scales');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Grading scales
  const [allScales, setAllScales] = useState<GradingScale[]>([]);
  const [activeScaleId, setActiveScaleId] = useState<number | 'new'>('new');
  const [scaleForm, setScaleForm] = useState({
    nameEn: '',
    nameFr: '',
    educationSystem: 'ALL',
    maxScore: 20,
    passingScore: 10,
    isDefault: true,
    requireBilingual: true,
  });
  const [bands, setBands] = useState<GradingScaleBand[]>([]);
  const [testScoreVal, setTestScoreVal] = useState('15.5');
  const [testScoreResult, setTestScoreResult] = useState<{
    gradeLetter: string;
    remarkEn: string;
    remarkFr: string;
    competencyCode: string;
    isPassing: boolean;
  } | null>(null);

  // Competencies & Performance Levels
  const [competencies, setCompetencies] = useState<CompetencyRemark[]>([]);
  const [performanceLevels, setPerformanceLevels] = useState<PerformanceLevel[]>([]);

  // Comment Bank
  const [commentCategories, setCommentCategories] = useState<CommentCategory[]>([]);
  const [newComment, setNewComment] = useState({
    categoryId: '',
    code: '',
    commentEn: '',
    commentFr: '',
    tag: '',
    minScore: '',
    maxScore: '',
    requireBilingual: true,
  });

  // Template Layout
  const [templateForm, setTemplateForm] = useState<ReportCardTemplate | null>(null);
  const [programmesText, setProgrammesText] = useState('');

  // Branding Assets
  const [assets, setAssets] = useState<BrandingAsset[]>([]);
  const [assetType, setAssetType] = useState('COAT_OF_ARMS');
  const [assetFile, setAssetFile] = useState<File | null>(null);

  async function loadConfig() {
    setLoading(true);
    try {
      const data = await apiJson<{
        gradingScale: { id: number | null; nameEn: string; nameFr: string; maxScore: number; passingScore: number; bands: GradingScaleBand[] };
        allScales: Array<Record<string, unknown>>;
        competencyRemarks: CompetencyRemark[];
        performanceLevels: PerformanceLevel[];
        commentCategories: CommentCategory[];
        template: ReportCardTemplate;
        assets: BrandingAsset[];
      }>('/api/school/report-card-config');

      const mappedScales: GradingScale[] = (data.allScales || []).map((s) => ({
        id: Number(s.id),
        school_id: Number(s.school_id),
        name_en: String(s.name_en || ''),
        name_fr: String(s.name_fr || ''),
        education_system: String(s.education_system || 'ALL'),
        max_score: Number(s.max_score ?? 20),
        passing_score: Number(s.passing_score ?? 10),
        is_default: Number(s.is_default ?? 0),
        is_active: Number(s.is_active ?? 1),
        bands: Array.isArray(s.bands) ? (s.bands as Array<Record<string, unknown>>).map(normalizeBand) : [],
      }));

      setAllScales(mappedScales);
      const selected = mappedScales.find((s) => s.id === data.gradingScale?.id) || mappedScales[0];
      if (selected) {
        setActiveScaleId(selected.id);
        setScaleForm({
          nameEn: selected.name_en,
          nameFr: selected.name_fr,
          educationSystem: selected.education_system,
          maxScore: selected.max_score,
          passingScore: selected.passing_score,
          isDefault: Boolean(selected.is_default),
          requireBilingual: true,
        });
        setBands(selected.bands);
      }

      setCompetencies(data.competencyRemarks || []);
      setPerformanceLevels(data.performanceLevels || []);
      setCommentCategories(data.commentCategories || []);
      if (data.commentCategories?.length && !newComment.categoryId) {
        setNewComment((prev) => ({ ...prev, categoryId: String(data.commentCategories[0].id) }));
      }
      if (data.template) {
        setTemplateForm(data.template);
        setProgrammesText((data.template.backCoverProgrammes || []).join('\n'));
      }
      setAssets(data.assets || []);
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadConfig();
  }, []);

  function selectScale(idVal: string) {
    if (idVal === 'new') {
      setActiveScaleId('new');
      setScaleForm({
        nameEn: 'Custom Grading Scale',
        nameFr: 'Barème Personnalisé',
        educationSystem: 'ALL',
        maxScore: 20,
        passingScore: 10,
        isDefault: false,
        requireBilingual: true,
      });
      setBands([
        { minScore: 10, maxScore: 20, minInclusive: true, maxInclusive: true, gradeLetter: 'P', gpaPoints: 3.0, remarkEn: 'Pass', remarkFr: 'Admis', isPassing: true, colorHex: '#0F766E' },
        { minScore: 0, maxScore: 10, minInclusive: true, maxInclusive: false, gradeLetter: 'F', gpaPoints: 0.0, remarkEn: 'Fail', remarkFr: 'Échec', isPassing: false, colorHex: '#DC2626' },
      ]);
      return;
    }
    const found = allScales.find((s) => s.id === Number(idVal));
    if (!found) return;
    setActiveScaleId(found.id);
    setScaleForm({
      nameEn: found.name_en,
      nameFr: found.name_fr,
      educationSystem: found.education_system,
      maxScore: found.max_score,
      passingScore: found.passing_score,
      isDefault: Boolean(found.is_default),
      requireBilingual: true,
    });
    setBands(found.bands);
  }

  async function handleSaveScale(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...scaleForm, bands };
      if (activeScaleId === 'new') {
        await apiJson('/api/school/report-card-config/grading-scales', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Created new bilingual grading scale.');
      } else {
        await apiJson(`/api/school/report-card-config/grading-scales/${activeScaleId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Updated grading scale & boundary validation passed.');
      }
      await loadConfig();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleTestScore() {
    try {
      const res = await apiJson<NonNullable<typeof testScoreResult>>('/api/school/report-card-config/test-score', {
        method: 'POST',
        body: JSON.stringify({ score: Number(testScoreVal), educationSystem: scaleForm.educationSystem }),
      });
      setTestScoreResult(res);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveCompetenciesAndLevels() {
    setSaving(true);
    try {
      await Promise.all([
        apiJson('/api/school/report-card-config/competencies', {
          method: 'PUT',
          body: JSON.stringify({ competencies }),
        }),
        apiJson('/api/school/report-card-config/performance-levels', {
          method: 'PUT',
          body: JSON.stringify({ performanceLevels }),
        }),
      ]);
      onNotify('success', 'Competency remarks and performance levels updated.');
      await loadConfig();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateCategory(cat: CommentCategory) {
    setSaving(true);
    try {
      await apiJson(`/api/school/report-card-config/comment-categories/${cat.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          titleEn: cat.titleEn,
          titleFr: cat.titleFr,
          headerColor: cat.headerColor,
          sortOrder: cat.sortOrder,
        }),
      });
      onNotify('success', `Updated category "${cat.titleEn}".`);
      await loadConfig();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddComment(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiJson('/api/school/report-card-config/comments', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: Number(newComment.categoryId),
          code: newComment.code || undefined,
          commentEn: newComment.commentEn,
          commentFr: newComment.commentFr,
          tag: newComment.tag,
          minScore: newComment.minScore !== '' ? Number(newComment.minScore) : null,
          maxScore: newComment.maxScore !== '' ? Number(newComment.maxScore) : null,
          requireBilingual: newComment.requireBilingual,
        }),
      });
      onNotify('success', 'Added bilingual comment to bank.');
      setNewComment((prev) => ({ ...prev, code: '', commentEn: '', commentFr: '', tag: '', minScore: '', maxScore: '' }));
      await loadConfig();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteComment(id: number) {
    try {
      await apiJson(`/api/school/report-card-config/comments/${id}`, { method: 'DELETE' });
      onNotify('success', 'Deleted comment entry.');
      await loadConfig();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveTemplate(e: FormEvent) {
    e.preventDefault();
    if (!templateForm) return;
    setSaving(true);
    try {
      await apiJson('/api/school/report-card-config/template', {
        method: 'PUT',
        body: JSON.stringify({
          ...templateForm,
          backCoverProgrammes: programmesText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean),
        }),
      });
      onNotify('success', 'Report card template layout and sections saved.');
      await loadConfig();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function movePageOrder(idx: number, delta: -1 | 1) {
    if (!templateForm) return;
    const arr = [...templateForm.pageOrder];
    const target = idx + delta;
    if (target < 0 || target >= arr.length) return;
    const tmp = arr[idx];
    arr[idx] = arr[target];
    arr[target] = tmp;
    setTemplateForm({ ...templateForm, pageOrder: arr });
  }

  async function handleUploadAsset(e: FormEvent) {
    e.preventDefault();
    if (!assetFile) {
      onNotify('error', 'Select an image file first.');
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('assetType', assetType);
      fd.append('asset', assetFile);
      await apiFormData('/api/school/report-card-config/assets', fd);
      onNotify('success', `Uploaded ${assetType} asset successfully.`);
      setAssetFile(null);
      await loadConfig();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-slate-500">
        Loading report card configuration...
      </div>
    );
  }

  return (
    <div className="space-y-6 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold">
            {lang === 'fr' ? 'Configuration des Bulletins & Barèmes' : 'Report Card Configuration & Grading System'}
          </h2>
          <p className="text-slate-500 mt-0.5">
            Configure bilingual grading scales, CBC competency tables, teacher comment bank, A4 template pages, and real campus assets.
          </p>
        </div>
        <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(
            [
              ['scales', 'Grading Scales'],
              ['competencies', 'Competencies & Grid'],
              ['comments', 'Comment Bank'],
              ['template', 'Template & Page Order'],
              ['assets', 'Coat of Arms & Photos'],
            ] as Array<[ConfigSubTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                subTab === id
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Clear Export Workflow Callout (this screen configures templates; student cards export from Students & Staff / Teachers & Marks) */}
      <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sky-950 dark:text-sky-100">
          <p className="font-semibold">
            {lang === 'fr'
              ? 'Exporter les bulletins des élèves (PDF / Word)'
              : 'Looking to export student report cards (PDF or Word)?'}
          </p>
          <p className="text-sky-800 dark:text-sky-300 mt-0.5">
            {lang === 'fr'
              ? 'Cet onglet configure le modèle et le barème. Pour télécharger un bulletin officiel, ouvrez la fiche d’un élève dans Élèves & Personnel → Aperçu / Édition & Export, puis cliquez sur Approuver / Publier.'
              : 'This screen only configures grading scales, template pages, and branding assets. To export, open a student under Students & Staff → Preview / Edit & Export Card (or Teachers & Marks Review → Class Report Cards), then Approve or Publish to unlock official PDF and Word (.docx) downloads.'}
          </p>
        </div>
        {onOpenExports && (
          <button
            type="button"
            onClick={onOpenExports}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            {lang === 'fr' ? 'Aller aux bulletins des élèves' : 'Go to Student Report Cards'}
          </button>
        )}
      </div>

      {/* TAB 1: GRADING SCALES & BOUNDARY VALIDATOR */}
      {subTab === 'scales' && (
        <div className="space-y-5">
          <form
            onSubmit={handleSaveScale}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label className="font-semibold">Select Scale:</label>
                <select
                  value={activeScaleId}
                  onChange={(e) => selectScale(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {allScales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name_en} ({s.education_system}, /{s.max_score}) {s.is_default ? '★ Default' : ''}
                    </option>
                  ))}
                  <option value="new">+ Create New Scale</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Validating & Saving...' : 'Save Grading Scale'}
              </button>
            </div>

            <div className="grid sm:grid-cols-5 gap-3">
              <input
                required
                placeholder="Name (EN)"
                value={scaleForm.nameEn}
                onChange={(e) => setScaleForm({ ...scaleForm, nameEn: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                required
                placeholder="Name (FR)"
                value={scaleForm.nameFr}
                onChange={(e) => setScaleForm({ ...scaleForm, nameFr: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                value={scaleForm.educationSystem}
                onChange={(e) => setScaleForm({ ...scaleForm, educationSystem: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="ALL">ALL Systems</option>
                <option value="ANGLOPHONE">ANGLOPHONE</option>
                <option value="FRANCOPHONE">FRANCOPHONE</option>
              </select>
              <input
                type="number"
                step="0.5"
                min={1}
                value={scaleForm.maxScore}
                onChange={(e) => setScaleForm({ ...scaleForm, maxScore: Number(e.target.value) })}
                placeholder="Max Score (e.g. 20)"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
              <input
                type="number"
                step="0.5"
                min={0}
                value={scaleForm.passingScore}
                onChange={(e) => setScaleForm({ ...scaleForm, passingScore: Number(e.target.value) })}
                placeholder="Passing Score"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>

            <div className="flex flex-wrap gap-5">
              <label className="inline-flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={scaleForm.isDefault}
                  onChange={(e) => setScaleForm({ ...scaleForm, isDefault: e.target.checked })}
                />
                Default School Grading Scale
              </label>
              <label className="inline-flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={scaleForm.requireBilingual}
                  onChange={(e) => setScaleForm({ ...scaleForm, requireBilingual: e.target.checked })}
                />
                Require both EN & FR remarks on every band
              </label>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 pr-2">Min</th>
                    <th className="py-2 pr-2">Max</th>
                    <th className="py-2 pr-2">Bounds</th>
                    <th className="py-2 pr-2">Grade</th>
                    <th className="py-2 pr-2">GPA</th>
                    <th className="py-2 pr-2">Remark (EN)</th>
                    <th className="py-2 pr-2">Mention (FR)</th>
                    <th className="py-2 pr-2">Pass</th>
                    <th className="py-2 pr-2">Color</th>
                    <th className="py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {bands.map((b, idx) => (
                    <tr key={idx}>
                      <td className="py-1.5 pr-2">
                        <input
                          type="number"
                          step="0.01"
                          value={b.minScore}
                          onChange={(e) =>
                            setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, minScore: Number(e.target.value) } : x)))
                          }
                          className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          type="number"
                          step="0.01"
                          value={b.maxScore}
                          onChange={(e) =>
                            setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, maxScore: Number(e.target.value) } : x)))
                          }
                          className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 pr-2 whitespace-nowrap">
                        <label className="inline-flex items-center gap-1 mr-2">
                          <input
                            type="checkbox"
                            checked={b.minInclusive}
                            onChange={(e) =>
                              setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, minInclusive: e.target.checked } : x)))
                            }
                          />
                          [
                        </label>
                        <label className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={b.maxInclusive}
                            onChange={(e) =>
                              setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, maxInclusive: e.target.checked } : x)))
                            }
                          />
                          ]
                        </label>
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          value={b.gradeLetter}
                          onChange={(e) =>
                            setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, gradeLetter: e.target.value } : x)))
                          }
                          className="w-14 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          type="number"
                          step="0.1"
                          value={b.gpaPoints}
                          onChange={(e) =>
                            setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, gpaPoints: Number(e.target.value) } : x)))
                          }
                          className="w-14 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          value={b.remarkEn}
                          onChange={(e) =>
                            setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, remarkEn: e.target.value } : x)))
                          }
                          className="w-32 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          value={b.remarkFr}
                          onChange={(e) =>
                            setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, remarkFr: e.target.value } : x)))
                          }
                          className="w-32 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          type="checkbox"
                          checked={b.isPassing}
                          onChange={(e) =>
                            setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, isPassing: e.target.checked } : x)))
                          }
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <input
                          type="color"
                          value={b.colorHex || '#0F766E'}
                          onChange={(e) =>
                            setBands((prev) => prev.map((x, i) => (i === idx ? { ...x, colorHex: e.target.value } : x)))
                          }
                          className="w-8 h-6 rounded border border-slate-300"
                        />
                      </td>
                      <td className="py-1.5">
                        <button
                          type="button"
                          onClick={() => setBands((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-rose-600 hover:underline"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              type="button"
              onClick={() =>
                setBands((prev) => [
                  ...prev,
                  {
                    minScore: 0,
                    maxScore: 5,
                    minInclusive: true,
                    maxInclusive: false,
                    gradeLetter: 'G',
                    gpaPoints: 0,
                    remarkEn: 'Needs Support',
                    remarkFr: 'Insuffisant',
                    isPassing: false,
                    colorHex: '#DC2626',
                  },
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold"
            >
              <Plus className="w-3.5 h-3.5" /> Add Band
            </button>
          </form>

          {/* Live Score Tester */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center gap-4">
            <span className="font-semibold">Live Scale Tester:</span>
            <input
              type="number"
              step="0.25"
              value={testScoreVal}
              onChange={(e) => setTestScoreVal(e.target.value)}
              className="w-24 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
            <button
              type="button"
              onClick={handleTestScore}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Evaluate Score
            </button>
            {testScoreResult && (
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>
                  Grade: <strong>{testScoreResult.gradeLetter}</strong> · EN: {testScoreResult.remarkEn} · FR:{' '}
                  {testScoreResult.remarkFr} · CBC: <strong>{testScoreResult.competencyCode}</strong>
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COMPETENCY REMARKS & PERFORMANCE LEVELS */}
      {subTab === 'competencies' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold">CBC Competency Scale (CTBA – CNA)</h3>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveCompetenciesAndLevels}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> Save Competency & Grid Tables
            </button>
          </div>
          <div className="space-y-2">
            {competencies.map((c, idx) => (
              <div key={idx} className="grid sm:grid-cols-7 gap-2 items-center border-b border-slate-100 dark:border-slate-800 pb-2">
                <input
                  value={c.code}
                  onChange={(e) => setCompetencies((prev) => prev.map((x, i) => (i === idx ? { ...x, code: e.target.value } : x)))}
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono font-bold"
                />
                <input
                  type="number"
                  step="0.5"
                  value={c.minScore}
                  onChange={(e) => setCompetencies((prev) => prev.map((x, i) => (i === idx ? { ...x, minScore: Number(e.target.value) } : x)))}
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
                <input
                  type="number"
                  step="0.5"
                  value={c.maxScore}
                  onChange={(e) => setCompetencies((prev) => prev.map((x, i) => (i === idx ? { ...x, maxScore: Number(e.target.value) } : x)))}
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
                <input
                  value={c.labelEn}
                  onChange={(e) => setCompetencies((prev) => prev.map((x, i) => (i === idx ? { ...x, labelEn: e.target.value } : x)))}
                  placeholder="Label EN"
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 sm:col-span-2"
                />
                <input
                  value={c.labelFr}
                  onChange={(e) => setCompetencies((prev) => prev.map((x, i) => (i === idx ? { ...x, labelFr: e.target.value } : x)))}
                  placeholder="Libellé FR"
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 sm:col-span-2"
                />
              </div>
            ))}
          </div>

          <h3 className="font-display text-base font-bold pt-2">Performance Level Descriptors</h3>
          <div className="space-y-3">
            {performanceLevels.map((lvl, idx) => (
              <div key={idx} className="grid sm:grid-cols-6 gap-2 border border-slate-200 dark:border-slate-800 p-3 rounded-lg">
                <input
                  value={lvl.titleEn}
                  onChange={(e) => setPerformanceLevels((prev) => prev.map((x, i) => (i === idx ? { ...x, titleEn: e.target.value } : x)))}
                  placeholder="Title EN"
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  value={lvl.titleFr}
                  onChange={(e) => setPerformanceLevels((prev) => prev.map((x, i) => (i === idx ? { ...x, titleFr: e.target.value } : x)))}
                  placeholder="Titre FR"
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="number"
                  step="0.5"
                  value={lvl.minScore}
                  onChange={(e) => setPerformanceLevels((prev) => prev.map((x, i) => (i === idx ? { ...x, minScore: Number(e.target.value) } : x)))}
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
                <input
                  type="number"
                  step="0.5"
                  value={lvl.maxScore}
                  onChange={(e) => setPerformanceLevels((prev) => prev.map((x, i) => (i === idx ? { ...x, maxScore: Number(e.target.value) } : x)))}
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                />
                <input
                  value={lvl.summaryEn}
                  onChange={(e) => setPerformanceLevels((prev) => prev.map((x, i) => (i === idx ? { ...x, summaryEn: e.target.value } : x)))}
                  placeholder="Summary EN"
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  value={lvl.summaryFr}
                  onChange={(e) => setPerformanceLevels((prev) => prev.map((x, i) => (i === idx ? { ...x, summaryFr: e.target.value } : x)))}
                  placeholder="Résumé FR"
                  className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: BILINGUAL TEACHER COMMENT BANK */}
      {subTab === 'comments' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddComment}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-bold">Add Bilingual Teacher Comment Entry</h3>
            <div className="grid sm:grid-cols-4 gap-3">
              <select
                required
                value={newComment.categoryId}
                onChange={(e) => setNewComment({ ...newComment, categoryId: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {commentCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.titleEn}
                  </option>
                ))}
              </select>
              <input
                placeholder="Code (auto if blank)"
                value={newComment.code}
                onChange={(e) => setNewComment({ ...newComment, code: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
              <input
                type="number"
                step="0.5"
                placeholder="Min Score (optional)"
                value={newComment.minScore}
                onChange={(e) => setNewComment({ ...newComment, minScore: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
              <input
                type="number"
                step="0.5"
                placeholder="Max Score (optional)"
                value={newComment.maxScore}
                onChange={(e) => setNewComment({ ...newComment, maxScore: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="English Comment *"
                value={newComment.commentEn}
                onChange={(e) => setNewComment({ ...newComment, commentEn: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="Appréciation en Français *"
                value={newComment.commentFr}
                onChange={(e) => setNewComment({ ...newComment, commentFr: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={newComment.requireBilingual}
                  onChange={(e) => setNewComment({ ...newComment, requireBilingual: e.target.checked })}
                />
                Enforce bilingual EN & FR completeness
              </label>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-50"
              >
                Add Comment
              </button>
            </div>
          </form>

          {commentCategories.map((cat) => (
            <div key={cat.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="color"
                    value={cat.headerColor || '#0F2942'}
                    onChange={(e) =>
                      setCommentCategories((prev) =>
                        prev.map((x) => (x.id === cat.id ? { ...x, headerColor: e.target.value } : x))
                      )
                    }
                    className="w-7 h-7 rounded border border-slate-300"
                  />
                  <input
                    value={cat.titleEn}
                    onChange={(e) =>
                      setCommentCategories((prev) =>
                        prev.map((x) => (x.id === cat.id ? { ...x, titleEn: e.target.value } : x))
                      )
                    }
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                  />
                  <input
                    value={cat.titleFr}
                    onChange={(e) =>
                      setCommentCategories((prev) =>
                        prev.map((x) => (x.id === cat.id ? { ...x, titleFr: e.target.value } : x))
                      )
                    }
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleUpdateCategory(cat)}
                  className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  Save Header
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {cat.items.map((it) => (
                  <div key={it.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="grid sm:grid-cols-2 gap-3 flex-1">
                      <p className="text-slate-800 dark:text-slate-200">
                        <span className="font-mono text-[10px] text-slate-400 mr-2">{it.code}</span>
                        {it.commentEn}
                      </p>
                      <p className="text-slate-600 dark:text-slate-400">{it.commentFr}</p>
                    </div>
                    <button type="button" onClick={() => handleDeleteComment(it.id)} className="text-rose-600 hover:underline">
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: TEMPLATE LAYOUT, VISUAL COVER DESIGNER & PAGE ORDER */}
      {subTab === 'template' && templateForm && (
        <div className="space-y-6">
          <CoverDesignerEditor
            template={templateForm}
            assets={assets}
            onTemplateUpdated={(next) => {
              setTemplateForm(next);
              setProgrammesText((next.backCoverProgrammes || []).join('\n'));
            }}
            onNotify={onNotify}
          />
          <form
            onSubmit={handleSaveTemplate}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Multi-Page A4 Template Content & Page Order</h3>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> Save Template
            </button>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Template Name</label>
              <input
                value={templateForm.name}
                onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Banner Primary Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={templateForm.bannerColor || '#0F2942'}
                  onChange={(e) => setTemplateForm({ ...templateForm, bannerColor: e.target.value })}
                  className="w-10 h-9 rounded border border-slate-300"
                />
                <input
                  value={templateForm.bannerColor}
                  onChange={(e) => setTemplateForm({ ...templateForm, bannerColor: e.target.value })}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Accent Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={templateForm.accentColor || '#B45309'}
                  onChange={(e) => setTemplateForm({ ...templateForm, accentColor: e.target.value })}
                  className="w-10 h-9 rounded border border-slate-300"
                />
                <input
                  value={templateForm.accentColor}
                  onChange={(e) => setTemplateForm({ ...templateForm, accentColor: e.target.value })}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <input
              placeholder="Ministry Name (EN)"
              value={templateForm.ministryNameEn}
              onChange={(e) => setTemplateForm({ ...templateForm, ministryNameEn: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Nom du Ministère (FR)"
              value={templateForm.ministryNameFr}
              onChange={(e) => setTemplateForm({ ...templateForm, ministryNameFr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Regional Delegation (EN)"
              value={templateForm.regionalDelegationEn}
              onChange={(e) => setTemplateForm({ ...templateForm, regionalDelegationEn: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Délégation Régionale (FR)"
              value={templateForm.regionalDelegationFr}
              onChange={(e) => setTemplateForm({ ...templateForm, regionalDelegationFr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Divisional Delegation (EN)"
              value={templateForm.divisionalDelegationEn}
              onChange={(e) => setTemplateForm({ ...templateForm, divisionalDelegationEn: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Délégation Départementale (FR)"
              value={templateForm.divisionalDelegationFr}
              onChange={(e) => setTemplateForm({ ...templateForm, divisionalDelegationFr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="School Motto (EN)"
              value={templateForm.schoolMottoEn}
              onChange={(e) => setTemplateForm({ ...templateForm, schoolMottoEn: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Devise de l’Établissement (FR)"
              value={templateForm.schoolMottoFr}
              onChange={(e) => setTemplateForm({ ...templateForm, schoolMottoFr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-6 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="space-y-2">
              <p className="font-semibold">Section Visibility Toggles</p>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={templateForm.includeFrontCover}
                  onChange={(e) => setTemplateForm({ ...templateForm, includeFrontCover: e.target.checked })}
                />
                Include Front Cover Page
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={templateForm.includeConductSection}
                  onChange={(e) => setTemplateForm({ ...templateForm, includeConductSection: e.target.checked })}
                />
                Include Conduct & Absences Evaluation Block
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={templateForm.includeGradingReference}
                  onChange={(e) => setTemplateForm({ ...templateForm, includeGradingReference: e.target.checked })}
                />
                Include Grading Reference & Competency Page
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={templateForm.includeCommentBank}
                  onChange={(e) => setTemplateForm({ ...templateForm, includeCommentBank: e.target.checked })}
                />
                Include Bilingual Teacher Comment Bank Page
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={templateForm.includeBackCover}
                  onChange={(e) => setTemplateForm({ ...templateForm, includeBackCover: e.target.checked })}
                />
                Include Back Cover Page
              </label>
            </div>

            <div className="space-y-2">
              <p className="font-semibold">Page Render & PDF Export Order</p>
              {templateForm.pageOrder.map((pageKey, idx) => (
                <div
                  key={pageKey}
                  className="flex items-center justify-between px-3 py-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                >
                  <span className="font-medium">
                    {idx + 1}. {PAGE_LABELS[pageKey]?.[lang] || pageKey}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePageOrder(idx, -1)}
                      className="p-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-30"
                      aria-label="Move page up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === templateForm.pageOrder.length - 1}
                      onClick={() => movePageOrder(idx, 1)}
                      className="p-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-30"
                      aria-label="Move page down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <input
              placeholder="Back Cover Headline (EN)"
              value={templateForm.backCoverHeadlineEn}
              onChange={(e) => setTemplateForm({ ...templateForm, backCoverHeadlineEn: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              placeholder="Titre Couverture Arrière (FR)"
              value={templateForm.backCoverHeadlineFr}
              onChange={(e) => setTemplateForm({ ...templateForm, backCoverHeadlineFr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <textarea
              rows={3}
              placeholder="Back Cover Institutional Overview (EN)"
              value={templateForm.backCoverBodyEn}
              onChange={(e) => setTemplateForm({ ...templateForm, backCoverBodyEn: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <textarea
              rows={3}
              placeholder="Présentation de l’Établissement (FR)"
              value={templateForm.backCoverBodyFr}
              onChange={(e) => setTemplateForm({ ...templateForm, backCoverBodyFr: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <textarea
              rows={3}
              placeholder="Back Cover Programmes (one per line)"
              value={programmesText}
              onChange={(e) => setProgrammesText(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 sm:col-span-2"
            />
          </div>
          </form>
        </div>
      )}

      {/* TAB 5: OFFICIAL BRANDING & REAL CAMPUS/LAB PHOTOS */}
      {subTab === 'assets' && (
        <div className="space-y-5">
          <form
            onSubmit={handleUploadAsset}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <ImagePlus className="w-4 h-4" /> Upload Official Report Card Branding & Real Campus Assets
            </h3>
            <p className="text-slate-500">
              Only real uploaded assets appear on report cards and PDFs. Campus and laboratory photo sections remain omitted until authentic school images are uploaded here.
            </p>
            <div className="grid sm:grid-cols-3 gap-3 items-center">
              <select
                value={assetType}
                onChange={(e) => setAssetType(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="COAT_OF_ARMS">COAT_OF_ARMS (Front Cover Crest)</option>
                <option value="FRONT_BANNER">FRONT_BANNER (Front Cover Banner Photo)</option>
                <option value="MAIN_LOGO">MAIN_LOGO (School Logo)</option>
                <option value="STAMP">STAMP (Official School Stamp)</option>
                <option value="CAMPUS_PHOTO">CAMPUS_PHOTO (Back Cover Main Campus Photo)</option>
                <option value="CAMPUS_PHOTO_2">CAMPUS_PHOTO_2 (Back Cover Academic Block II Photo)</option>
                <option value="LAB_PHOTO">LAB_PHOTO (Back Cover Science / Computing Lab Photo)</option>
                <option value="TRADE_PHOTO">TRADE_PHOTO (Back Cover Trade / Technical Programme Photo)</option>
                <option value="WORKSHOP_PHOTO">WORKSHOP_PHOTO (Back Cover Practical Workshop Photo)</option>
              </select>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={(e) => setAssetFile(e.target.files?.[0] || null)}
                className="text-xs"
              />
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-50"
              >
                {saving ? 'Uploading...' : 'Upload Asset'}
              </button>
            </div>
          </form>

          <div className="grid sm:grid-cols-3 gap-4">
            {assets
              .filter((a) => Number(a.is_active) === 1)
              .map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2"
                >
                  <p className="font-mono font-bold text-slate-800 dark:text-slate-200">{a.asset_type}</p>
                  <div className="h-32 border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden">
                    <img
                      src={a.url || `/api/public/branding-assets/${a.id}`}
                      alt={a.original_filename}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">{a.original_filename}</p>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
