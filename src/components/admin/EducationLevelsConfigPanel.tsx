import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  CheckCircle2,
  GraduationCap,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiJson } from '../../api';
import { Lang } from '../../i18n';

interface EducationLevel {
  id: number;
  code: string;
  name_en: string;
  name_fr: string;
  description: string;
  sort_order: number;
  is_system: number;
  is_active: number;
  default_naming_scheme: string;
  uses_numeric_marks: number;
  uses_qualitative_indicators: number;
  assessment_model: string;
  min_age: number | null;
  max_age: number | null;
  admission_requirements: string[];
  default_attendance_policy: Record<string, unknown>;
  default_promotion_policy: Record<string, unknown>;
  default_timetable_settings: Record<string, unknown>;
  default_language_policy: string;
  default_report_template_code: string;
  default_modules: string[];
}

interface SchoolAssignmentSummary {
  id: number;
  name: string;
  slug: string;
  city: string;
  school_type: string;
  is_active: number;
  assigned_levels: Array<{
    education_level_id: number;
    level_code: string;
    is_active: number;
    naming_scheme: string;
    language_mode: string;
  }>;
}

interface EducationLevelsConfigPanelProps {
  lang: Lang;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onRefreshSchools?: () => Promise<void> | void;
}

export function EducationLevelsConfigPanel({ onNotify, onRefreshSchools }: EducationLevelsConfigPanelProps) {
  const [loading, setLoading] = useState(true);
  const [levels, setLevels] = useState<EducationLevel[]>([]);
  const [schools, setSchools] = useState<SchoolAssignmentSummary[]>([]);
  const [nurseryAreas, setNurseryAreas] = useState<Array<Record<string, unknown>>>([]);
  const [nurseryScales, setNurseryScales] = useState<Array<Record<string, unknown>>>([]);
  const [activeView, setActiveView] = useState<'levels' | 'schools' | 'defaults'>('levels');

  const [selectedSchoolId, setSelectedSchoolId] = useState<number | null>(null);
  const [schoolLevelDraft, setSchoolLevelDraft] = useState<
    Array<{
      education_level_id: number;
      code: string;
      name_en: string;
      is_active: boolean;
      naming_scheme: string;
      language_mode: string;
      min_average: number;
      min_attendance_pct: number;
      require_approval: boolean;
      periods_per_day: number;
      period_minutes: number;
    }>
  >([]);
  const [savingSchool, setSavingSchool] = useState(false);
  const [presetStreams, setPresetStreams] = useState('A,B,C');
  const [presetNaming, setPresetNaming] = useState('CLASS_1_6');
  const [applyingPreset, setApplyingPreset] = useState(false);

  const [newLevel, setNewLevel] = useState({
    code: '',
    name_en: '',
    name_fr: '',
    description: '',
    assessment_model: 'NUMERIC_WEIGHTED',
    min_age: '',
    max_age: '',
    default_naming_scheme: 'STANDARD',
    default_language_policy: 'bilingual',
  });
  const [creatingLevel, setCreatingLevel] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [confirmToggleLevel, setConfirmToggleLevel] = useState<EducationLevel | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const data = await apiJson<{
        levels: EducationLevel[];
        schools: SchoolAssignmentSummary[];
        nurseryLearningAreas: Array<Record<string, unknown>>;
        nurseryScales: Array<Record<string, unknown>>;
      }>('/api/super-admin/education-levels');
      setLevels(data.levels || []);
      setSchools(data.schools || []);
      setNurseryAreas(data.nurseryLearningAreas || []);
      setNurseryScales(data.nurseryScales || []);

      if (data.schools?.length > 0 && !selectedSchoolId) {
        const firstId = data.schools[0].id;
        setSelectedSchoolId(firstId);
        buildSchoolDraft(firstId, data.levels, data.schools);
      } else if (selectedSchoolId) {
        buildSchoolDraft(selectedSchoolId, data.levels, data.schools);
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function buildSchoolDraft(schoolId: number, lvls: EducationLevel[], schList: SchoolAssignmentSummary[]) {
    const sch = schList.find((s) => s.id === schoolId);
    const assignedMap = new Map((sch?.assigned_levels || []).map((a) => [a.education_level_id, a]));
    setSchoolLevelDraft(
      lvls.map((l) => {
        const existing = assignedMap.get(l.id);
        return {
          education_level_id: l.id,
          code: l.code,
          name_en: l.name_en,
          is_active: existing ? Number(existing.is_active) === 1 : false,
          naming_scheme: existing?.naming_scheme || l.default_naming_scheme || 'STANDARD',
          language_mode: existing?.language_mode || l.default_language_policy || 'bilingual',
          min_average: Number(l.default_promotion_policy?.min_average ?? (l.code === 'NURSERY' ? 0 : 10)),
          min_attendance_pct: Number(l.default_promotion_policy?.min_attendance_pct ?? 75),
          require_approval: l.default_promotion_policy?.require_approval !== false,
          periods_per_day: Number(l.default_timetable_settings?.periods_per_day ?? 6),
          period_minutes: Number(l.default_timetable_settings?.period_minutes ?? 45),
        };
      })
    );
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleCreateLevel(e: React.FormEvent) {
    e.preventDefault();
    if (!newLevel.code.trim() || !newLevel.name_en.trim()) {
      onNotify('error', 'Level code and English name are required.');
      return;
    }
    setCreatingLevel(true);
    try {
      await apiJson('/api/super-admin/education-levels', {
        method: 'POST',
        body: JSON.stringify({
          ...newLevel,
          min_age: newLevel.min_age ? Number(newLevel.min_age) : undefined,
          max_age: newLevel.max_age ? Number(newLevel.max_age) : undefined,
        }),
      });
      onNotify('success', `Education level "${newLevel.name_en}" created.`);
      setNewLevel({
        code: '',
        name_en: '',
        name_fr: '',
        description: '',
        assessment_model: 'NUMERIC_WEIGHTED',
        min_age: '',
        max_age: '',
        default_naming_scheme: 'STANDARD',
        default_language_policy: 'bilingual',
      });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setCreatingLevel(false);
    }
  }

  async function handleConfirmToggleLevel(lvl: EducationLevel) {
    try {
      await apiJson(`/api/super-admin/education-levels/${lvl.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: lvl.is_active ? 0 : 1 }),
      });
      onNotify('success', `${lvl.name_en} is now ${lvl.is_active ? 'deactivated' : 'activated'}.`);
      setConfirmToggleLevel(null);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSaveSchoolLevels() {
    if (!selectedSchoolId) return;
    setSavingSchool(true);
    try {
      await apiJson(`/api/super-admin/education-levels/schools/${selectedSchoolId}`, {
        method: 'PUT',
        body: JSON.stringify({
          levels: schoolLevelDraft.map((d) => ({
            education_level_id: d.education_level_id,
            is_active: d.is_active,
            naming_scheme: d.naming_scheme,
            language_mode: d.language_mode,
            promotion_policy: {
              require_approval: d.require_approval,
              min_average: d.min_average,
              min_attendance_pct: d.min_attendance_pct,
            },
            timetable_settings: {
              periods_per_day: d.periods_per_day,
              period_minutes: d.period_minutes,
            },
          })),
        }),
      });
      onNotify('success', 'School education levels and academic rules saved to PostgreSQL.');
      await loadAll();
      await onRefreshSchools?.();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSavingSchool(false);
    }
  }

  async function handleApplyPreset(levelCode: string) {
    if (!selectedSchoolId) return;
    setApplyingPreset(true);
    try {
      const streams = presetStreams
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiJson<{ classesCreated: number; subjectsCreated: number; learningAreasReady: number }>(
        `/api/super-admin/education-levels/schools/${selectedSchoolId}/apply-preset`,
        {
          method: 'POST',
          body: JSON.stringify({
            levelCode,
            namingScheme: levelCode === 'PRIMARY' ? presetNaming : 'NURSERY_1_3',
            streams: levelCode === 'PRIMARY' ? streams : [],
          }),
        }
      );
      onNotify(
        'success',
        `${levelCode} preset applied: ${res.classesCreated} classes, ${res.subjectsCreated} subjects, ${res.learningAreasReady} learning areas ready.`
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setApplyingPreset(false);
    }
  }

  async function handleRestoreDefaults() {
    try {
      const res = await apiJson<{ message: string }>('/api/super-admin/education-levels/restore-defaults', {
        method: 'POST',
      });
      onNotify('success', res.message || 'Default education level configurations restored.');
      setConfirmRestore(false);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Loading Education Levels & Academic Configuration...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <GraduationCap className="w-6 h-6 text-[#0F2942] dark:text-amber-400" />
            Education Levels & Academic Configuration
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Configure Nursery, Primary, Secondary, and custom education levels, assign authorized levels per school, and manage academic structures, grading, promotion rules, calendars, and defaults.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmRestore(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Restore Defaults
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {confirmRestore && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Restore default Nursery, Primary, and Secondary templates? Historical student records and approved results will NOT be modified.</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmRestore(false)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleRestoreDefaults()}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700"
            >
              Confirm Restore
            </button>
          </div>
        </div>
      )}

      {confirmToggleLevel && (
        <div className="p-4 rounded-xl border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-red-900 dark:text-red-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {confirmToggleLevel.is_active ? 'Deactivate' : 'Activate'} <strong>{confirmToggleLevel.name_en}</strong> globally?
              Existing student records remain preserved.
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmToggleLevel(null)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmToggleLevel(confirmToggleLevel)}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700"
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'levels' as const, label: 'Education Levels Registry', icon: Layers },
          { id: 'schools' as const, label: 'School Level Assignments & Presets', icon: Building2 },
          { id: 'defaults' as const, label: 'Nursery Learning Areas & Qualitative Scales', icon: BookOpen },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                active
                  ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {activeView === 'levels' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {levels.map((lvl) => (
              <div
                key={lvl.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {lvl.code}
                    </span>
                    <h3 className="font-bold text-base mt-1.5">{lvl.name_en}</h3>
                    <p className="text-xs text-slate-500">{lvl.name_fr}</p>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                      lvl.is_active
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {lvl.is_active ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{lvl.description}</p>
                <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-slate-500 block">Assessment Model</span>
                    <span className="font-semibold">{lvl.assessment_model}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Age Range</span>
                    <span className="font-semibold">
                      {lvl.min_age ?? '—'}–{lvl.max_age ?? '—'} yrs
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Naming Preset</span>
                    <span className="font-semibold">{lvl.default_naming_scheme}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Language Mode</span>
                    <span className="font-semibold uppercase">{lvl.default_language_policy}</span>
                  </div>
                </div>
                <div className="pt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    {lvl.admission_requirements?.length || 0} admission reqs
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmToggleLevel(lvl)}
                    className="text-xs font-semibold px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {lvl.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleCreateLevel}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Plus className="w-4 h-4" /> Create Custom Education Level
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Code (e.g. VOCATIONAL)"
                value={newLevel.code}
                onChange={(e) => setNewLevel({ ...newLevel, code: e.target.value })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <input
                type="text"
                placeholder="English Name"
                value={newLevel.name_en}
                onChange={(e) => setNewLevel({ ...newLevel, name_en: e.target.value })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <input
                type="text"
                placeholder="French Name"
                value={newLevel.name_fr}
                onChange={(e) => setNewLevel({ ...newLevel, name_fr: e.target.value })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <select
                value={newLevel.assessment_model}
                onChange={(e) => setNewLevel({ ...newLevel, assessment_model: e.target.value })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="QUALITATIVE">Qualitative Indicators (Early Childhood)</option>
                <option value="NUMERIC_WEIGHTED">Weighted Numeric Marks & Exams</option>
                <option value="SECONDARY_MINESEC">Secondary / MINESEC Standard</option>
              </select>
              <input
                type="number"
                placeholder="Min Age"
                value={newLevel.min_age}
                onChange={(e) => setNewLevel({ ...newLevel, min_age: e.target.value })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <input
                type="number"
                placeholder="Max Age"
                value={newLevel.max_age}
                onChange={(e) => setNewLevel({ ...newLevel, max_age: e.target.value })}
                className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <input
              type="text"
              placeholder="Short description of this education level..."
              value={newLevel.description}
              onChange={(e) => setNewLevel({ ...newLevel, description: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={creatingLevel}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" /> {creatingLevel ? 'Creating...' : 'Create Education Level'}
            </button>
          </form>
        </div>
      )}

      {activeView === 'schools' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Building2 className="w-5 h-5 text-slate-500" />
              <div>
                <label className="text-xs font-semibold text-slate-500 block">Select School Tenant</label>
                <select
                  value={selectedSchoolId ?? ''}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setSelectedSchoolId(id);
                    buildSchoolDraft(id, levels, schools);
                  }}
                  className="mt-1 px-3 py-2 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 min-w-[260px]"
                >
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.slug}) — {s.assigned_levels.filter((a) => a.is_active).map((a) => a.level_code).join(' + ') || 'None'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveSchoolLevels()}
              disabled={savingSchool || !selectedSchoolId}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Save className="w-4 h-4" /> {savingSchool ? 'Saving...' : 'Save School Level Configuration'}
            </button>
          </div>

          <div className="space-y-3">
            {schoolLevelDraft.map((d, idx) => (
              <div
                key={d.education_level_id}
                className={`rounded-xl border p-4 transition-colors ${
                  d.is_active
                    ? 'border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 opacity-85'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={d.is_active}
                      onChange={(e) => {
                        const next = [...schoolLevelDraft];
                        next[idx] = { ...d, is_active: e.target.checked };
                        setSchoolLevelDraft(next);
                      }}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <div>
                      <span className="font-bold text-sm">{d.name_en}</span>
                      <span className="ml-2 text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                        {d.code}
                      </span>
                    </div>
                  </label>
                  <span className={`text-xs font-semibold flex items-center gap-1 ${d.is_active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
                    {d.is_active ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Settings className="w-3.5 h-3.5" />}
                    {d.is_active ? 'Enabled for School' : 'Disabled'}
                  </span>
                </div>

                {d.is_active && (
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div>
                      <label className="text-slate-500 block mb-1">Language Mode</label>
                      <select
                        value={d.language_mode}
                        onChange={(e) => {
                          const next = [...schoolLevelDraft];
                          next[idx] = { ...d, language_mode: e.target.value };
                          setSchoolLevelDraft(next);
                        }}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      >
                        <option value="bilingual">Bilingual (EN/FR)</option>
                        <option value="en">English Only</option>
                        <option value="fr">French Only</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-slate-500 block mb-1">Min Promotion Avg</label>
                      <input
                        type="number"
                        step="0.5"
                        value={d.min_average}
                        disabled={d.code === 'NURSERY'}
                        onChange={(e) => {
                          const next = [...schoolLevelDraft];
                          next[idx] = { ...d, min_average: Number(e.target.value) };
                          setSchoolLevelDraft(next);
                        }}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="text-slate-500 block mb-1">Min Attendance %</label>
                      <input
                        type="number"
                        value={d.min_attendance_pct}
                        onChange={(e) => {
                          const next = [...schoolLevelDraft];
                          next[idx] = { ...d, min_attendance_pct: Number(e.target.value) };
                          setSchoolLevelDraft(next);
                        }}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="text-slate-500 block mb-1">Periods / Day</label>
                      <input
                        type="number"
                        value={d.periods_per_day}
                        onChange={(e) => {
                          const next = [...schoolLevelDraft];
                          next[idx] = { ...d, periods_per_day: Number(e.target.value) };
                          setSchoolLevelDraft(next);
                        }}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={d.require_approval}
                          onChange={(e) => {
                            const next = [...schoolLevelDraft];
                            next[idx] = { ...d, require_approval: e.target.checked };
                            setSchoolLevelDraft(next);
                          }}
                          className="accent-[#0F2942]"
                        />
                        <span>Require Approval</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" /> Quick Provision Default Classes, Learning Areas & Subjects
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              After saving enabled levels for a school above, click to safely create default classes, streams, learning areas, and subjects without overwriting existing records.
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-500 block mb-1">Primary Naming Convention</label>
                <select
                  value={presetNaming}
                  onChange={(e) => setPresetNaming(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                >
                  <option value="CLASS_1_6">Class 1 – Class 6</option>
                  <option value="PRIMARY_1_6">Primary 1 – Primary 6</option>
                  <option value="STANDARD_1_6">Standard 1 – Standard 6</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-500 block mb-1">Primary Streams (CSV)</label>
                <input
                  type="text"
                  value={presetStreams}
                  onChange={(e) => setPresetStreams(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 w-32"
                />
              </div>
              <button
                type="button"
                disabled={applyingPreset}
                onClick={() => void handleApplyPreset('NURSERY')}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white disabled:opacity-50"
              >
                Provision Nursery 1–3 + Learning Areas
              </button>
              <button
                type="button"
                disabled={applyingPreset}
                onClick={() => void handleApplyPreset('PRIMARY')}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-sky-700 text-white disabled:opacity-50"
              >
                Provision Primary 1–6 + 14 Subjects
              </button>
            </div>
          </div>
        </div>
      )}

      {activeView === 'defaults' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" /> Default Nursery Learning Areas ({nurseryAreas.length})
            </h3>
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {nurseryAreas.map((a) => (
                <div key={String(a.id)} className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{String(a.name_en)}</span>
                    <span className="font-mono text-[10px] text-slate-500">{String(a.category)}</span>
                  </div>
                  <div className="text-slate-500 mt-0.5">{String(a.name_fr)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h3 className="text-sm font-bold">Default Nursery Qualitative Assessment Scales ({nurseryScales.length})</h3>
            <p className="text-xs text-slate-500">Nursery learners use qualitative developmental indicators instead of forced numeric exam marks.</p>
            <div className="space-y-2">
              {nurseryScales.map((s) => (
                <div key={String(s.id)} className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm flex items-center gap-2">
                      <span
                        className="inline-block w-3 h-3 rounded-full"
                        style={{ backgroundColor: String(s.color_hex || '#2563EB') }}
                      />
                      {String(s.label_en)}
                    </div>
                    <div className="text-xs text-slate-500">{String(s.label_fr)} — {String(s.description || '')}</div>
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-400">Rank {String(s.score_rank)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
