import React, { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, Download, Eye, RefreshCw, ShieldAlert, Trophy } from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { Lang } from '../../i18n';

interface RankedEntry {
  studentId: number;
  fullName: string;
  studentRegNo: string;
  className: string;
  division: string;
  tradeName: string;
  subjectCount: number;
  expectedSubjectCount: number;
  isIncomplete: boolean;
  weightedAverage: number;
  classRank: number | null;
  tradeRank: number | null;
  divisionRank: number | null;
  classSize: number;
  tradeSize: number;
  divisionSize: number;
}

interface HonourRollAward {
  id: number;
  student_name: string;
  student_reg_no: string;
  class_name?: string;
  trade_name?: string;
  division: string;
  term: string;
  award_category: 'CLASS_HONOUR_ROLL' | 'SILVER_HONOUR_ROLL' | 'GOLD_HONOUR_ROLL';
  position: number;
  weighted_average: number;
  class_size: number;
  division_size: number;
  status: string;
  certificate_number: string;
  verification_code: string;
  reissue_count: number;
  download_count: number;
}

export function HonourRollsPanel({
  lang,
  classes,
  academicYears = [],
  onNotify,
}: {
  lang: Lang;
  classes: Array<{ id: number; name: string }>;
  academicYears?: Array<{ id: number; name: string; is_current?: number }>;
  onNotify?: (type: 'success' | 'error', msg: string) => void;
}) {
  const isFr = lang === 'fr';
  const currentYear = academicYears.find((y) => y.is_current === 1) || academicYears[0];
  const [term, setTerm] = useState('Term 1');
  const [academicYearId, setAcademicYearId] = useState(currentYear ? String(currentYear.id) : '');
  const [division, setDivision] = useState('');
  const [classId, setClassId] = useState('');
  const [tiePolicy, setTiePolicy] = useState<'STANDARD_COMPETITION' | 'DENSE'>('STANDARD_COMPETITION');
  const [missingPolicy, setMissingPolicy] = useState<'EXCLUDE_INCOMPLETE' | 'INCLUDE_RECORDED_ONLY'>('EXCLUDE_INCOMPLETE');
  const [view, setView] = useState<'awards' | 'rankings'>('awards');

  const [awards, setAwards] = useState<HonourRollAward[]>([]);
  const [rankings, setRankings] = useState<RankedEntry[]>([]);
  const [divisionSizes, setDivisionSizes] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const notify = useCallback(
    (type: 'success' | 'error', msg: string) => {
      if (type === 'error') setError(msg);
      else setError('');
      onNotify?.(type, msg);
    },
    [onNotify]
  );

  const loadAll = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ term, tiePolicy, missingPolicy });
      if (academicYearId) qs.set('academicYearId', academicYearId);
      if (division) qs.set('division', division);
      if (classId) qs.set('classId', classId);
      const [awRes, rkRes] = await Promise.all([
        apiJson<{ awards?: HonourRollAward[] }>(`/api/school/honour-rolls?${qs.toString()}`),
        apiJson<{ entries?: RankedEntry[]; divisionSizes?: Record<string, number> }>(`/api/school/academic-rankings?${qs.toString()}`),
      ]);
      setAwards(Array.isArray(awRes.awards) ? awRes.awards : []);
      setRankings(Array.isArray(rkRes.entries) ? rkRes.entries : []);
      setDivisionSizes(rkRes.divisionSizes || {});
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }, [term, academicYearId, division, classId, tiePolicy, missingPolicy, notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSync() {
    setBusy(true);
    try {
      const res = await apiJson<{ goldCount: number; silverCount: number; classHonourCount: number; created: number }>(
        '/api/school/honour-rolls/sync',
        {
          method: 'POST',
          body: JSON.stringify({
            term,
            academicYearId: academicYearId ? Number(academicYearId) : null,
            tiePolicy,
            missingPolicy,
          }),
        }
      );
      notify(
        'success',
        `Honour roll synced: ${res.goldCount} Gold, ${res.silverCount} Silver, ${res.classHonourCount} Class Honour (${res.created} new).`
      );
      await loadAll();
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAction(id: number, action: 'approve' | 'issue' | 'revoke') {
    try {
      if (action === 'revoke') {
        await apiJson(`/api/school/honour-rolls/${id}/revoke`, {
          method: 'PATCH',
          body: JSON.stringify({ reason: 'Revoked after academic audit' }),
        });
      } else {
        await apiJson(`/api/school/honour-rolls/${id}/${action}`, { method: 'POST', body: JSON.stringify({}) });
      }
      notify('success', `Award ${action}d.`);
      await loadAll();
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function handlePdf(id: number, inline: boolean) {
    try {
      const res = await fetchAuthenticatedBlob(`/api/school/honour-rolls/${id}/pdf${inline ? '?inline=1' : ''}`);
      openBlobDocument(res.blobUrl, res.filename || `honour-roll-${id}.pdf`);
      await loadAll();
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold flex items-center gap-2 text-slate-900 dark:text-white">
            <Trophy className="w-5 h-5 text-amber-600" />
            {isFr ? 'Classements académiques & Tableaux d’honneur' : 'Academic Rankings & Honour Roll Certificates'}
          </h2>
          <p className="text-slate-600 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Classements séparés Maternelle, Primaire, Secondaire, Filières techniques et attribution automatique Or / Argent / Tableau d’honneur.'
              : 'Auditable rankings strictly separating Nursery, Primary, Secondary, and technical trades. Top 3 per class earn Honour Roll (1st = Silver); overall 1st per division earns Gold.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSync}
          disabled={busy}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F2942] text-white font-semibold disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
          Sync Honour Roll Eligibility
        </button>
      </div>

      {error && <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800">{error}</div>}

      {/* Filter bar */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <select value={term} onChange={(e) => setTerm(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
          <option value="Term 1">Term 1</option>
          <option value="Term 2">Term 2</option>
          <option value="Term 3">Term 3</option>
        </select>
        <select value={academicYearId} onChange={(e) => setAcademicYearId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
          <option value="">All Years</option>
          {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
        </select>
        <select value={division} onChange={(e) => setDivision(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
          <option value="">All Divisions (Separated)</option>
          <option value="NURSERY">Nursery ({divisionSizes.NURSERY || 0})</option>
          <option value="PRIMARY">Primary ({divisionSizes.PRIMARY || 0})</option>
          <option value="SECONDARY">Secondary ({divisionSizes.SECONDARY || 0})</option>
        </select>
        <select value={classId} onChange={(e) => setClassId(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
          <option value="">All Classes</option>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={tiePolicy} onChange={(e) => setTiePolicy(e.target.value as 'STANDARD_COMPETITION' | 'DENSE')} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
          <option value="STANDARD_COMPETITION">Ties: 1, 1, 3</option>
          <option value="DENSE">Ties: 1, 1, 2 (Dense)</option>
        </select>
        <select value={missingPolicy} onChange={(e) => setMissingPolicy(e.target.value as 'EXCLUDE_INCOMPLETE' | 'INCLUDE_RECORDED_ONLY')} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
          <option value="EXCLUDE_INCOMPLETE">Exclude Incomplete</option>
          <option value="INCLUDE_RECORDED_ONLY">Include Recorded Only</option>
        </select>
      </div>

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        <button type="button" onClick={() => setView('awards')} className={`px-3 py-2 font-semibold border-b-2 ${view === 'awards' ? 'border-[#0F2942] dark:border-amber-400 text-[#0F2942] dark:text-amber-300' : 'border-transparent text-slate-500'}`}>
          Honour Roll Certificates ({awards.length})
        </button>
        <button type="button" onClick={() => setView('rankings')} className={`px-3 py-2 font-semibold border-b-2 ${view === 'rankings' ? 'border-[#0F2942] dark:border-amber-400 text-[#0F2942] dark:text-amber-300' : 'border-transparent text-slate-500'}`}>
          Detailed Rankings ({rankings.length})
        </button>
      </div>

      {view === 'awards' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="p-3">Award</th>
                <th className="p-3">Student</th>
                <th className="p-3">Division / Class</th>
                <th className="p-3">Avg / Pos</th>
                <th className="p-3">Status &amp; Ref</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {awards.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-slate-500">No honour roll awards generated yet. Ensure approved marks exist and click Sync Honour Roll Eligibility.</td></tr>
              ) : (
                awards.map((a) => (
                  <tr key={a.id}>
                    <td className="p-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold text-[11px] ${
                        a.award_category === 'GOLD_HONOUR_ROLL'
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300'
                          : a.award_category === 'SILVER_HONOUR_ROLL'
                            ? 'bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white'
                            : 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200'
                      }`}>
                        <Award className="w-3.5 h-3.5" />
                        {a.award_category === 'GOLD_HONOUR_ROLL' ? 'Gold Division Champion' : a.award_category === 'SILVER_HONOUR_ROLL' ? 'Silver Class 1st' : 'Class Honour Roll'}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold">{a.student_name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{a.student_reg_no}</div>
                    </td>
                    <td className="p-3">{a.division} • {a.class_name || '—'}{a.trade_name ? ` (${a.trade_name})` : ''}</td>
                    <td className="p-3 tabular-nums">
                      <div className="font-bold">{Number(a.weighted_average).toFixed(2)} / 20</div>
                      <div className="text-[11px] text-slate-500">Pos #{a.position}</div>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded font-semibold text-[11px] ${a.status === 'ISSUED' ? 'bg-emerald-100 text-emerald-800' : a.status === 'REVOKED' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}`}>
                        {a.status}
                      </span>
                      {a.verification_code && <div className="text-[10px] font-mono text-slate-500 mt-0.5">{a.verification_code}</div>}
                    </td>
                    <td className="p-3">
                      <div className="flex justify-end gap-1.5 flex-wrap">
                        <button type="button" onClick={() => handlePdf(a.id, true)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5" /> Preview
                        </button>
                        <button type="button" onClick={() => handlePdf(a.id, false)} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1">
                          <Download className="w-3.5 h-3.5" /> PDF
                        </button>
                        {a.status === 'ELIGIBLE' && (
                          <button type="button" onClick={() => handleAction(a.id, 'approve')} className="px-2 py-1 rounded bg-sky-700 text-white inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                        )}
                        {(a.status === 'ELIGIBLE' || a.status === 'APPROVED' || a.status === 'ISSUED') && (
                          <button type="button" onClick={() => handleAction(a.id, 'issue')} className="px-2 py-1 rounded bg-emerald-700 text-white font-semibold">
                            {a.status === 'ISSUED' ? 'Reissue' : 'Issue'}
                          </button>
                        )}
                        {a.status === 'ISSUED' && (
                          <button type="button" onClick={() => handleAction(a.id, 'revoke')} className="px-2 py-1 rounded bg-rose-700 text-white inline-flex items-center gap-1">
                            <ShieldAlert className="w-3.5 h-3.5" /> Revoke
                          </button>
                        )}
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
                <th className="p-3">Student</th>
                <th className="p-3">Division / Class / Trade</th>
                <th className="p-3">Subjects</th>
                <th className="p-3">Average</th>
                <th className="p-3">Class Pos</th>
                <th className="p-3">Trade Pos</th>
                <th className="p-3">Division Pos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rankings.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-slate-500">No ranked students found for the selected term.</td></tr>
              ) : (
                rankings.map((r) => (
                  <tr key={r.studentId}>
                    <td className="p-3">
                      <div className="font-semibold">{r.fullName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{r.studentRegNo}</div>
                    </td>
                    <td className="p-3">{r.division} • {r.className}{r.tradeName ? ` • ${r.tradeName}` : ''}</td>
                    <td className="p-3 tabular-nums">
                      {r.subjectCount}/{r.expectedSubjectCount || r.subjectCount}
                      {r.isIncomplete && <span className="ml-1 text-amber-700 font-semibold">(Incomplete)</span>}
                    </td>
                    <td className="p-3 font-bold tabular-nums">{r.weightedAverage.toFixed(2)}</td>
                    <td className="p-3 tabular-nums">{r.classRank ? `#${r.classRank} / ${r.classSize}` : '—'}</td>
                    <td className="p-3 tabular-nums">{r.tradeRank ? `#${r.tradeRank} / ${r.tradeSize}` : '—'}</td>
                    <td className="p-3 tabular-nums">{r.divisionRank ? `#${r.divisionRank} / ${r.divisionSize}` : '—'}</td>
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
