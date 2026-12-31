import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { ReportCardPacket, TranslationCheckResult } from '../../types';
import { AcademicEvaluationPages } from './AcademicEvaluationPages';
import { BackCover } from './BackCover';
import { FrontCover } from './FrontCover';
import { GradingReferencePage } from './GradingReferencePage';
import { resolvePacketTheme } from './reportCardDesign';
import { DocumentLanguageMode } from './reportCardLabels';
import { TeacherCommentsBankPage } from './TeacherCommentsBankPage';

interface ReportCardDocumentProps {
  packet: ReportCardPacket;
  selectedVersion?: number | null;
  onSelectVersion?: (versionNumber: number) => void;
  onPacketUpdated?: (nextPacket: ReportCardPacket, nextTranslationCheck?: TranslationCheckResult) => void;
  translationCheck?: TranslationCheckResult | null;
  canEditDraft?: boolean;
  canOverrideGrades?: boolean;
  canApprovePublish?: boolean;
  canExportOfficial?: boolean;
  title?: string;
}

const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25] as const;

const PAGE_JUMP_META: Record<string, string> = {
  front_cover: 'Front Cover',
  academic_evaluation: 'Academic',
  grading_reference: 'Grading Ref',
  comment_bank: 'Comments',
  back_cover: 'Back Cover',
};

export function ReportCardDocument({
  packet: initialPacket,
  selectedVersion,
  onSelectVersion,
  onPacketUpdated,
  translationCheck: initialTranslationCheck,
  canEditDraft = false,
  canOverrideGrades = false,
  canApprovePublish = false,
  canExportOfficial = true,
  title,
}: ReportCardDocumentProps) {
  const [packet, setPacket] = useState<ReportCardPacket>(initialPacket);
  const [translationCheck, setTranslationCheck] = useState<TranslationCheckResult | null>(
    initialTranslationCheck ?? null
  );
  const [displayLang, setDisplayLang] = useState<DocumentLanguageMode>(
    initialPacket.languageMode || 'bilingual'
  );
  const [zoomIdx, setZoomIdx] = useState<number>(2); // 100%
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Inline authorized draft editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [runningWorkflow, setRunningWorkflow] = useState(false);
  const [conductDraft, setConductDraft] = useState({
    conductRating: initialPacket.conduct.conductRating || 'GOOD',
    unjustifiedAbsences: initialPacket.conduct.unjustifiedAbsences ?? 0,
    justifiedAbsences: initialPacket.conduct.justifiedAbsences ?? 0,
    lateArrivals: initialPacket.conduct.lateArrivals ?? 0,
    suspensions: initialPacket.conduct.suspensions ?? 0,
    detentionHours: initialPacket.conduct.detentionHours ?? 0,
    conductCommentEn: initialPacket.conduct.conductCommentEn || '',
    conductCommentFr: initialPacket.conduct.conductCommentFr || '',
    classTeacherComment: initialPacket.conduct.classTeacherComment || '',
    principalComment: initialPacket.conduct.principalComment || '',
    councilDecision: initialPacket.conduct.councilDecision || '',
  });
  const [scoreOverrides, setScoreOverrides] = useState<
    Record<number, { totalScore: string; reason: string }>
  >({});

  useEffect(() => {
    setPacket(initialPacket);
    setConductDraft({
      conductRating: initialPacket.conduct.conductRating || 'GOOD',
      unjustifiedAbsences: initialPacket.conduct.unjustifiedAbsences ?? 0,
      justifiedAbsences: initialPacket.conduct.justifiedAbsences ?? 0,
      lateArrivals: initialPacket.conduct.lateArrivals ?? 0,
      suspensions: initialPacket.conduct.suspensions ?? 0,
      detentionHours: initialPacket.conduct.detentionHours ?? 0,
      conductCommentEn: initialPacket.conduct.conductCommentEn || '',
      conductCommentFr: initialPacket.conduct.conductCommentFr || '',
      classTeacherComment: initialPacket.conduct.classTeacherComment || '',
      principalComment: initialPacket.conduct.principalComment || '',
      councilDecision: initialPacket.conduct.councilDecision || '',
    });
    setScoreOverrides({});
  }, [initialPacket]);

  useEffect(() => {
    setTranslationCheck(initialTranslationCheck ?? null);
  }, [initialTranslationCheck]);

  const { template, versions } = packet;
  const theme = resolvePacketTheme(packet);
  const zoom = ZOOM_LEVELS[zoomIdx] ?? 1;
  const isApprovedOrPublished = ['APPROVED', 'PUBLISHED'].includes(packet.workflowStatus);
  const canModifyCurrent = canEditDraft && packet.workflowStatus !== 'PUBLISHED';

  async function handleDownload(format: 'pdf' | 'docx') {
    setActionError('');
    setActionSuccess('');
    if (format === 'pdf') setDownloadingPdf(true);
    else setDownloadingDocx(true);

    try {
      const url = selectedVersion
        ? `/api/students/${packet.student.id}/report-card/versions/${selectedVersion}/${format}?term=${encodeURIComponent(packet.term)}&download=1`
        : `/api/students/${packet.student.id}/report-card?term=${encodeURIComponent(packet.term)}&format=${format}&download=1&lang=${displayLang}`;

      const { blobUrl, filename } = await fetchAuthenticatedBlob(url);
      const fallbackName = `report-card-${packet.student.studentRegNo}-${packet.term.replace(/\s+/g, '-')}-v${packet.versionNumber}.${format}`;
      openBlobDocument(blobUrl, filename || fallbackName);
      setActionSuccess(
        format === 'pdf'
          ? 'Official A4 PDF report card downloaded.'
          : 'Editable A4 Microsoft Word (.docx) report card downloaded.'
      );
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setDownloadingPdf(false);
      setDownloadingDocx(false);
    }
  }

  async function handlePreviewDraftPdf() {
    setActionError('');
    setActionSuccess('');
    setDownloadingPdf(true);
    try {
      const url = `/api/students/${packet.student.id}/report-card?term=${encodeURIComponent(packet.term)}&format=pdf&lang=${displayLang}`;
      const { blobUrl, filename } = await fetchAuthenticatedBlob(url);
      const fallbackName = `DRAFT-report-card-${packet.student.studentRegNo}-${packet.term.replace(/\s+/g, '-')}-v${packet.versionNumber}.pdf`;
      openBlobDocument(blobUrl, filename || fallbackName);
      setActionSuccess('Draft preview PDF downloaded (unofficial — approve or publish for official signed copy).');
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleSaveDraftEdits() {
    setActionError('');
    setActionSuccess('');
    setSavingDraft(true);
    try {
      const gradeOverrides = Object.entries(scoreOverrides)
        .filter(([, val]) => val.totalScore.trim() !== '')
        .map(([subjId, val]) => ({
          subjectId: Number(subjId),
          totalScore: Number(val.totalScore),
          reason: val.reason.trim() || 'Authorized report-card review adjustment',
        }));

      const res = await apiJson<{
        ok: boolean;
        packet: ReportCardPacket;
        translationCheck?: TranslationCheckResult;
        overrideCount?: number;
      }>(`/api/students/${packet.student.id}/report-card/draft`, {
        method: 'PATCH',
        body: JSON.stringify({
          term: packet.term,
          academicYearId: packet.academicYearId,
          conduct: conductDraft,
          gradeOverrides: canOverrideGrades && gradeOverrides.length > 0 ? gradeOverrides : undefined,
        }),
      });

      setPacket(res.packet);
      if (res.translationCheck) setTranslationCheck(res.translationCheck);
      setScoreOverrides({});
      onPacketUpdated?.(res.packet, res.translationCheck);
      setActionSuccess(
        `Draft saved & live preview updated${res.overrideCount ? ` (${res.overrideCount} subject override(s) logged)` : ''}.`
      );
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setSavingDraft(false);
    }
  }

  function handleRevertDraft() {
    setConductDraft({
      conductRating: packet.conduct.conductRating || 'GOOD',
      unjustifiedAbsences: packet.conduct.unjustifiedAbsences ?? 0,
      justifiedAbsences: packet.conduct.justifiedAbsences ?? 0,
      lateArrivals: packet.conduct.lateArrivals ?? 0,
      suspensions: packet.conduct.suspensions ?? 0,
      detentionHours: packet.conduct.detentionHours ?? 0,
      conductCommentEn: packet.conduct.conductCommentEn || '',
      conductCommentFr: packet.conduct.conductCommentFr || '',
      classTeacherComment: packet.conduct.classTeacherComment || '',
      principalComment: packet.conduct.principalComment || '',
      councilDecision: packet.conduct.councilDecision || '',
    });
    setScoreOverrides({});
    setActionSuccess('Reverted unsaved draft edits.');
  }

  async function handleWorkflowAction(action: 'SUBMIT' | 'VERIFY' | 'APPROVE' | 'PUBLISH' | 'AMEND') {
    setActionError('');
    setActionSuccess('');
    setRunningWorkflow(true);
    try {
      await apiJson(`/api/students/${packet.student.id}/report-card/workflow`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          term: packet.term,
          academicYearId: packet.academicYearId,
          classTeacherComment: conductDraft.classTeacherComment,
          principalComment: conductDraft.principalComment,
          councilDecision: conductDraft.councilDecision,
          amendmentReason: action === 'AMEND' ? 'Reopened from preview for authorized amendment' : undefined,
        }),
      });
      // Reload fresh packet
      const refreshed = await apiJson<{
        packet: ReportCardPacket;
        translationCheck?: TranslationCheckResult;
      }>(
        `/api/students/${packet.student.id}/report-card?term=${encodeURIComponent(packet.term)}&format=json&lang=${displayLang}`
      );
      setPacket(refreshed.packet);
      if (refreshed.translationCheck) setTranslationCheck(refreshed.translationCheck);
      onPacketUpdated?.(refreshed.packet, refreshed.translationCheck);
      setActionSuccess(`Report card workflow transitioned (${action}).`);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setRunningWorkflow(false);
    }
  }

  function jumpToPage(pageKey: string) {
    const el = document.querySelector(`[data-rc-page="${pageKey}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  const normalizedOrder =
    Array.isArray(template.pageOrder) && template.pageOrder.length > 0
      ? template.pageOrder
      : ['front_cover', 'academic_evaluation', 'grading_reference', 'comment_bank', 'back_cover'];

  return (
    <div className="space-y-4 report-card-print-root">
      {/* Interactive Toolbar (hidden when printing A4) */}
      <div className="no-print rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {title || `${packet.student.fullName} — ${packet.term}`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {packet.student.studentRegNo} · Version {packet.versionNumber} · Status:{' '}
              <strong className="text-slate-800 dark:text-slate-200">{packet.workflowStatus}</strong>
              {packet.verificationCode ? ` · ${packet.verificationCode}` : ''}
              {' · '}
              <span
                className="font-semibold"
                style={{ color: theme.bannerColor }}
              >
                {displayLang === 'fr' ? theme.headerTagFr : theme.headerTagEn}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Zoom Controls */}
            <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden text-xs">
              <button
                type="button"
                disabled={zoomIdx <= 0}
                onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
                className="px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 font-mono font-semibold tabular-nums text-[11px]">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                disabled={zoomIdx >= ZOOM_LEVELS.length - 1}
                onClick={() => setZoomIdx((i) => Math.min(ZOOM_LEVELS.length - 1, i + 1))}
                className="px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Language Switcher */}
            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
              {(['bilingual', 'en', 'fr'] as DocumentLanguageMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDisplayLang(mode)}
                  className={`px-2.5 py-1 rounded-md font-medium uppercase transition-colors ${
                    displayLang === mode
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  {mode === 'bilingual' ? 'EN / FR' : mode}
                </button>
              ))}
            </div>

            {/* Version History Switcher */}
            {versions.length > 0 && onSelectVersion && (
              <select
                value={selectedVersion ?? packet.versionNumber}
                onChange={(e) => onSelectVersion(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium tabular-nums"
                aria-label="Report Card Version"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.versionNumber}>
                    v{v.versionNumber} ({v.workflowStatus})
                  </option>
                ))}
              </select>
            )}

            {canModifyCurrent && (
              <button
                type="button"
                onClick={() => setEditorOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                  editorOpen
                    ? 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                {editorOpen ? 'Close Draft Editor' : 'Edit Draft'}
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Printer className="w-3.5 h-3.5" />
              Print A4
            </button>

            <button
              type="button"
              disabled={downloadingDocx || !isApprovedOrPublished || !canExportOfficial}
              title={
                !canExportOfficial
                  ? 'Your role does not currently have report_cards:export permission. Ask your Super Admin or School Admin to enable it.'
                  : isApprovedOrPublished
                    ? 'Download editable A4 Microsoft Word (.docx)'
                    : 'Approval or Publication required before downloading official Word (.docx)'
              }
              onClick={() => handleDownload('docx')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45"
            >
              <FileText className="w-3.5 h-3.5" />
              {downloadingDocx ? 'Generating Word...' : 'Download Word (.docx)'}
            </button>

            <button
              type="button"
              disabled={downloadingPdf || !isApprovedOrPublished || !canExportOfficial}
              title={
                !canExportOfficial
                  ? 'Your role does not currently have report_cards:export permission. Ask your Super Admin or School Admin to enable it.'
                  : isApprovedOrPublished
                    ? 'Download official signed A4 PDF'
                    : 'Approval or Publication required before downloading official PDF'
              }
              onClick={() => handleDownload('pdf')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2942] text-white text-xs font-semibold hover:bg-[#163A5C] disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              {downloadingPdf ? 'Generating PDF...' : 'Download Official PDF'}
            </button>
          </div>
        </div>

        {/* Page Jump Row + Workflow Transition Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">Jump to Page:</span>
            {normalizedOrder.map((pageKey) => {
              if (pageKey === 'front_cover' && !template.includeFrontCover) return null;
              if (pageKey === 'grading_reference' && !template.includeGradingReference) return null;
              if (pageKey === 'comment_bank' && !template.includeCommentBank) return null;
              if (pageKey === 'back_cover' && !template.includeBackCover) return null;
              return (
                <button
                  key={pageKey}
                  type="button"
                  onClick={() => jumpToPage(pageKey)}
                  className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {PAGE_JUMP_META[pageKey] || pageKey}
                </button>
              );
            })}
          </div>

          {(canEditDraft || canApprovePublish) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {packet.workflowStatus === 'DRAFT' && (
                <button
                  type="button"
                  disabled={runningWorkflow}
                  onClick={() => handleWorkflowAction('SUBMIT')}
                  className="px-2.5 py-1 rounded bg-slate-800 text-white font-semibold hover:bg-slate-700 disabled:opacity-50"
                >
                  Submit for Verification
                </button>
              )}
              {canApprovePublish && ['DRAFT', 'SUBMITTED'].includes(packet.workflowStatus) && (
                <button
                  type="button"
                  disabled={runningWorkflow}
                  onClick={() => handleWorkflowAction('VERIFY')}
                  className="px-2.5 py-1 rounded bg-sky-700 text-white font-semibold hover:bg-sky-600 disabled:opacity-50"
                >
                  Verify
                </button>
              )}
              {canApprovePublish && ['DRAFT', 'SUBMITTED', 'VERIFIED'].includes(packet.workflowStatus) && (
                <button
                  type="button"
                  disabled={runningWorkflow}
                  onClick={() => handleWorkflowAction('APPROVE')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold hover:bg-emerald-600 disabled:opacity-50"
                >
                  <ShieldCheck className="w-3 h-3" /> Approve
                </button>
              )}
              {canApprovePublish && ['APPROVED', 'VERIFIED'].includes(packet.workflowStatus) && (
                <button
                  type="button"
                  disabled={runningWorkflow}
                  onClick={() => handleWorkflowAction('PUBLISH')}
                  className="px-2.5 py-1 rounded bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] disabled:opacity-50"
                >
                  Publish Official Snapshot
                </button>
              )}
              {canApprovePublish && packet.workflowStatus === 'PUBLISHED' && (
                <button
                  type="button"
                  disabled={runningWorkflow}
                  onClick={() => handleWorkflowAction('AMEND')}
                  className="px-2.5 py-1 rounded border border-amber-500 text-amber-800 dark:text-amber-200 font-semibold hover:bg-amber-50"
                >
                  Open Amendment Draft
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Approval Gate Notice */}
      {!isApprovedOrPublished && (
        <div className="no-print p-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              This report card is currently <strong>{packet.workflowStatus}</strong>. Official PDF and Editable Word (.docx) downloads unlock automatically once approved or published
              {!canExportOfficial ? ' (and require the report_cards:export permission for your role).' : '.'}
            </span>
          </div>
          {(canEditDraft || canApprovePublish) && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={handlePreviewDraftPdf}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-500 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-100 font-semibold hover:bg-amber-100/60 dark:hover:bg-amber-900/40 disabled:opacity-50"
              >
                <Download className="w-3 h-3" />
                {downloadingPdf ? 'Generating...' : 'Download Draft PDF'}
              </button>
              {canApprovePublish && ['DRAFT', 'SUBMITTED', 'VERIFIED'].includes(packet.workflowStatus) && (
                <button
                  type="button"
                  disabled={runningWorkflow}
                  onClick={() => handleWorkflowAction('APPROVE')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold hover:bg-emerald-600 disabled:opacity-50"
                >
                  <ShieldCheck className="w-3 h-3" />
                  {runningWorkflow ? 'Approving...' : 'Approve & Unlock Exports'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Translation Completeness Alert */}
      {translationCheck && !translationCheck.complete && translationCheck.missing.length > 0 && (
        <div className="no-print p-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
          <p className="font-semibold">Bilingual Translation Completeness Warning:</p>
          <p className="mt-0.5 text-[11px]">{translationCheck.missing.slice(0, 4).join(' · ')}</p>
        </div>
      )}

      {actionError && (
        <div className="no-print p-3 rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-200">
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div className="no-print p-3 rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Authorized Inline Draft Editor Drawer */}
      {editorOpen && canModifyCurrent && (
        <div className="no-print rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Authorized Report Card Draft Editor
              </h4>
              <p className="text-[11px] text-slate-500">
                Save conduct metrics, bilingual teacher/principal remarks, council decisions{canOverrideGrades ? ', or authorized subject overrides' : ''} directly before exporting.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRevertDraft}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Revert
              </button>
              <button
                type="button"
                disabled={savingDraft}
                onClick={handleSaveDraftEdits}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" /> {savingDraft ? 'Saving...' : 'Save & Refresh Preview'}
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-6 gap-3">
            <label className="space-y-1 sm:col-span-2">
              <span className="block font-semibold text-slate-600 dark:text-slate-300">Conduct Rating</span>
              <select
                value={conductDraft.conductRating}
                onChange={(e) => setConductDraft({ ...conductDraft, conductRating: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="EXCELLENT">EXCELLENT</option>
                <option value="VERY_GOOD">VERY GOOD</option>
                <option value="GOOD">GOOD</option>
                <option value="FAIR">FAIR</option>
                <option value="NEEDS_IMPROVEMENT">NEEDS IMPROVEMENT</option>
                <option value="POOR">POOR</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block font-semibold text-slate-600 dark:text-slate-300">Unjust. Absences</span>
              <input
                type="number"
                min={0}
                value={conductDraft.unjustifiedAbsences}
                onChange={(e) => setConductDraft({ ...conductDraft, unjustifiedAbsences: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="block font-semibold text-slate-600 dark:text-slate-300">Just. Absences</span>
              <input
                type="number"
                min={0}
                value={conductDraft.justifiedAbsences}
                onChange={(e) => setConductDraft({ ...conductDraft, justifiedAbsences: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="block font-semibold text-slate-600 dark:text-slate-300">Lateness</span>
              <input
                type="number"
                min={0}
                value={conductDraft.lateArrivals}
                onChange={(e) => setConductDraft({ ...conductDraft, lateArrivals: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="block font-semibold text-slate-600 dark:text-slate-300">Council Decision</span>
              <input
                value={conductDraft.councilDecision}
                onChange={(e) => setConductDraft({ ...conductDraft, councilDecision: e.target.value })}
                placeholder="e.g. Honours / Promoted"
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="block font-semibold text-slate-600 dark:text-slate-300">Class Teacher Comment</span>
              <textarea
                rows={2}
                value={conductDraft.classTeacherComment}
                onChange={(e) => setConductDraft({ ...conductDraft, classTeacherComment: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
            <label className="space-y-1">
              <span className="block font-semibold text-slate-600 dark:text-slate-300">Principal / Headteacher Comment</span>
              <textarea
                rows={2}
                value={conductDraft.principalComment}
                onChange={(e) => setConductDraft({ ...conductDraft, principalComment: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </label>
          </div>

          {canOverrideGrades && packet.subjects.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
              <p className="font-semibold text-slate-800 dark:text-slate-200 mb-2">
                Authorized Subject Score Overrides (Audited)
              </p>
              <div className="overflow-x-auto max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                    <tr>
                      <th className="py-1.5 px-2.5">Subject</th>
                      <th className="py-1.5 px-2.5">Current</th>
                      <th className="py-1.5 px-2.5">New Total / {packet.gradingScale.maxScore}</th>
                      <th className="py-1.5 px-2.5">Audit Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {packet.subjects.map((sub) => {
                      const ov = scoreOverrides[sub.subjectId] || { totalScore: '', reason: '' };
                      return (
                        <tr key={sub.subjectId}>
                          <td className="py-1.5 px-2.5 font-medium">
                            {sub.subjectName} <span className="text-[10px] text-slate-400">({sub.subjectCode})</span>
                          </td>
                          <td className="py-1.5 px-2.5 font-mono tabular-nums">
                            {sub.hasResult ? `${sub.totalScore.toFixed(2)} (${sub.gradeLetter})` : '—'}
                          </td>
                          <td className="py-1.5 px-2.5">
                            <input
                              type="number"
                              step="0.25"
                              min={0}
                              max={packet.gradingScale.maxScore}
                              value={ov.totalScore}
                              onChange={(e) =>
                                setScoreOverrides((prev) => ({
                                  ...prev,
                                  [sub.subjectId]: { ...ov, totalScore: e.target.value },
                                }))
                              }
                              placeholder={String(sub.totalScore)}
                              className="w-24 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                            />
                          </td>
                          <td className="py-1.5 px-2.5">
                            <input
                              value={ov.reason}
                              onChange={(e) =>
                                setScoreOverrides((prev) => ({
                                  ...prev,
                                  [sub.subjectId]: { ...ov, reason: e.target.value },
                                }))
                              }
                              placeholder="Reason for grade adjustment"
                              className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {packet.returnReason && packet.workflowStatus === 'DRAFT' && (
        <div className="no-print p-3 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-900">
          <strong>Returned for Correction:</strong> {packet.returnReason}
        </div>
      )}

      {packet.amendmentReason && (
        <div className="no-print p-3 rounded-lg border border-slate-300 bg-slate-50 text-xs text-slate-700">
          <strong>Version {packet.versionNumber} Amendment Note:</strong> {packet.amendmentReason}
        </div>
      )}

      {/* Multi-page A4 Portrait Sequence with Zoom Wrapper */}
      <div className="overflow-x-auto pb-4 print:overflow-visible">
        <div
          className="space-y-6 print:space-y-0 transition-transform origin-top mx-auto"
          style={zoom !== 1 ? { transform: `scale(${zoom})`, width: `${100 / zoom}%` } : undefined}
        >
          {normalizedOrder.map((pageKey) => {
            if (pageKey === 'front_cover') {
              return template.includeFrontCover ? (
                <div key={pageKey} data-rc-page={pageKey}>
                  <FrontCover packet={packet} displayLang={displayLang} />
                </div>
              ) : null;
            }
            if (pageKey === 'academic_evaluation') {
              return (
                <div key={pageKey} data-rc-page={pageKey}>
                  <AcademicEvaluationPages packet={packet} displayLang={displayLang} />
                </div>
              );
            }
            if (pageKey === 'grading_reference') {
              return template.includeGradingReference ? (
                <div key={pageKey} data-rc-page={pageKey}>
                  <GradingReferencePage packet={packet} displayLang={displayLang} />
                </div>
              ) : null;
            }
            if (pageKey === 'comment_bank') {
              return template.includeCommentBank ? (
                <div key={pageKey} data-rc-page={pageKey}>
                  <TeacherCommentsBankPage packet={packet} displayLang={displayLang} />
                </div>
              ) : null;
            }
            if (pageKey === 'back_cover') {
              return template.includeBackCover ? (
                <div key={pageKey} data-rc-page={pageKey}>
                  <BackCover packet={packet} displayLang={displayLang} />
                </div>
              ) : null;
            }
            return null;
          })}
        </div>
      </div>
    </div>
  );
}
