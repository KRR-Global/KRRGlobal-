import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { fetchAuthenticatedBlob, openBlobDocument } from '../../api';
import type { ReportCardPacket } from '../../types';
import { AcademicEvaluationPages } from './AcademicEvaluationPages';
import { BackCover } from './BackCover';
import { FrontCover } from './FrontCover';
import { GradingReferencePage } from './GradingReferencePage';
import { DocumentLanguageMode } from './reportCardLabels';
import { TeacherCommentsBankPage } from './TeacherCommentsBankPage';

interface ReportCardDocumentProps {
  packet: ReportCardPacket;
  selectedVersion?: number | null;
  onSelectVersion?: (versionNumber: number) => void;
  title?: string;
}

export function ReportCardDocument({
  packet,
  selectedVersion,
  onSelectVersion,
  title,
}: ReportCardDocumentProps) {
  const [displayLang, setDisplayLang] = useState<DocumentLanguageMode>(packet.languageMode || 'bilingual');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  const { template, versions } = packet;

  async function handleDownloadPdf() {
    setDownloadError('');
    setDownloading(true);
    try {
      const url = selectedVersion
        ? `/api/students/${packet.student.id}/report-card/versions/${selectedVersion}/pdf?term=${encodeURIComponent(packet.term)}`
        : `/api/students/${packet.student.id}/report-card?term=${encodeURIComponent(packet.term)}&format=pdf&lang=${displayLang}`;
      const { blobUrl } = await fetchAuthenticatedBlob(url);
      openBlobDocument(
        blobUrl,
        `report-card-${packet.student.studentRegNo}-${packet.term.replace(/\s+/g, '-')}-v${packet.versionNumber}.pdf`
      );
    } catch (err) {
      setDownloadError((err as Error).message);
    } finally {
      setDownloading(false);
    }
  }

  const normalizedOrder =
    Array.isArray(template.pageOrder) && template.pageOrder.length > 0
      ? template.pageOrder
      : ['front_cover', 'academic_evaluation', 'grading_reference', 'comment_bank', 'back_cover'];

  return (
    <div className="space-y-4 report-card-print-root">
      {/* Interactive Toolbar (hidden when printing A4) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {title || `${packet.student.fullName} — ${packet.term}`}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {packet.student.studentRegNo} · Version {packet.versionNumber} · {packet.workflowStatus}
            {packet.verificationCode ? ` · ${packet.verificationCode}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            disabled={downloading}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2942] text-white text-xs font-semibold hover:bg-[#163A5C] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Generating PDF...' : 'Download Official PDF'}
          </button>
        </div>
      </div>

      {downloadError && (
        <div className="no-print p-3 rounded-lg border border-rose-300 bg-rose-50 text-xs font-medium text-rose-700">
          {downloadError}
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

      {/* Multi-page A4 Portrait Sequence */}
      <div className="space-y-6 print:space-y-0">
        {normalizedOrder.map((pageKey) => {
          if (pageKey === 'front_cover') {
            return template.includeFrontCover ? (
              <FrontCover key={pageKey} packet={packet} displayLang={displayLang} />
            ) : null;
          }
          if (pageKey === 'academic_evaluation') {
            return <AcademicEvaluationPages key={pageKey} packet={packet} displayLang={displayLang} />;
          }
          if (pageKey === 'grading_reference') {
            return template.includeGradingReference ? (
              <GradingReferencePage key={pageKey} packet={packet} displayLang={displayLang} />
            ) : null;
          }
          if (pageKey === 'comment_bank') {
            return template.includeCommentBank ? (
              <TeacherCommentsBankPage key={pageKey} packet={packet} displayLang={displayLang} />
            ) : null;
          }
          if (pageKey === 'back_cover') {
            return template.includeBackCover ? (
              <BackCover key={pageKey} packet={packet} displayLang={displayLang} />
            ) : null;
          }
          return null;
        })}
      </div>
    </div>
  );
}
