import type { ReportCardPacket, ReportCardSubjectRow } from '../../types';
import { AuthImage } from './AuthImage';
import { resolvePacketTheme } from './reportCardDesign';
import { biLabel, DocumentLanguageMode, getTermHeaderLabel, useQrDataUrl } from './reportCardLabels';

interface AcademicEvaluationPagesProps {
  packet: ReportCardPacket;
  displayLang: DocumentLanguageMode;
}

const ROWS_PER_PAGE = 16;

export function AcademicEvaluationPages({ packet, displayLang }: AcademicEvaluationPagesProps) {
  const { subjects, summary, conduct, template, school, student, brandingAssets, signatures } = packet;
  const qrDataUrl = useQrDataUrl(packet.qrPayload || packet.verificationCode);
  const labels = getTermHeaderLabel(displayLang, packet.terminologyMode, student.educationSystem);
  const theme = resolvePacketTheme(packet);
  const bannerColor = theme.bannerColor;
  const stamp = brandingAssets.STAMP;
  const mainLogo = brandingAssets.MAIN_LOGO;

  // Paginate subjects cleanly across A4 pages so long technical/general transcripts never clip
  const pages: ReportCardSubjectRow[][] = [];
  if (subjects.length === 0) {
    pages.push([]);
  } else {
    for (let i = 0; i < subjects.length; i += ROWS_PER_PAGE) {
      pages.push(subjects.slice(i, i + ROWS_PER_PAGE));
    }
  }

  return (
    <>
      {pages.map((pageSubjects, pageIdx) => {
        const isLastPage = pageIdx === pages.length - 1;
        return (
          <section
            key={`eval-page-${pageIdx}`}
            className={`report-card-page w-full max-w-[794px] min-h-[1080px] mx-auto shadow-sm p-8 flex flex-col justify-between print:shadow-none print:p-6 ${theme.frameClass}`}
            style={{
              backgroundColor: theme.isGolden ? '#FFFDF5' : '#FFFFFF',
              borderColor: theme.isGolden ? theme.secondaryAccentHex : theme.borderHex,
              borderStyle: theme.isGolden ? 'double' : 'solid',
              borderWidth: theme.isGolden ? '5px' : '1px',
              color: '#0F172A',
            }}
            aria-label={`Academic Evaluation Page ${pageIdx + 1}`}
          >
            <div>
              {/* Compact Running Page Header */}
              <div
                className="flex items-center justify-between border-b-2 pb-2.5 mb-4"
                style={{ borderColor: bannerColor }}
              >
                <div className="flex items-center gap-3">
                  {mainLogo && (
                    <AuthImage src={mainLogo.url} alt={school.name} className="w-10 h-10 object-contain shrink-0" />
                  )}
                  <div>
                    <h2 className="font-display text-sm font-bold uppercase tracking-wide" style={{ color: bannerColor }}>
                      {school.name}
                    </h2>
                    <p className="text-[10px] text-slate-600">
                      {labels.reportTitle} — {packet.academicYearName} · {packet.term}
                    </p>
                  </div>
                </div>
                <div className="text-right text-[10px] text-slate-600 tabular-nums">
                  <p className="font-bold text-slate-900">{student.fullName}</p>
                  <p>
                    {student.studentRegNo} · {student.className} ·{' '}
                    {biLabel(displayLang, `Page ${pageIdx + 1}/${pages.length}`, `Page ${pageIdx + 1}/${pages.length}`)}
                  </p>
                </div>
              </div>

              {/* Real Nursery Developmental Milestones Section (when recorded) */}
              {pageIdx === 0 && theme.isNursery && packet.nurseryAssessments && packet.nurseryAssessments.length > 0 && (
                <div
                  className="mb-4 rounded-xl border p-3 overflow-hidden"
                  style={{ backgroundColor: theme.surfaceBgHex, borderColor: theme.borderHex }}
                >
                  <h3 className="text-[10.5px] font-bold uppercase tracking-wider mb-2" style={{ color: bannerColor }}>
                    {biLabel(displayLang, 'Early Years Developmental Milestones', 'Acquis de la Petite Enfance')}
                  </h3>
                  <table className="w-full border-collapse text-[10px] bg-white">
                    <thead>
                      <tr className="text-white" style={{ backgroundColor: bannerColor }}>
                        <th className="border border-slate-200 px-2 py-1 text-left">
                          {biLabel(displayLang, 'Learning Area', 'Domaine d’éveil')}
                        </th>
                        <th className="border border-slate-200 px-2 py-1 text-left">
                          {biLabel(displayLang, 'Milestone Indicator', 'Indicateur')}
                        </th>
                        <th className="border border-slate-200 px-2 py-1 text-left">
                          {biLabel(displayLang, 'Teacher Observation', 'Observation')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {packet.nurseryAssessments.map((na, idx) => (
                        <tr key={idx} className="even:bg-teal-50/40">
                          <td className="border border-slate-200 px-2 py-1 font-semibold">
                            {biLabel(displayLang, na.areaNameEn, na.areaNameFr)}
                          </td>
                          <td className="border border-slate-200 px-2 py-1 font-bold" style={{ color: na.colorHex || theme.accentColor }}>
                            {na.indicatorCode} — {biLabel(displayLang, na.indicatorLabelEn, na.indicatorLabelFr)}
                          </td>
                          <td className="border border-slate-200 px-2 py-1 text-slate-700">
                            {na.teacherComment || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Subject Evaluation Table */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="text-white" style={{ backgroundColor: bannerColor }}>
                      <th className="border border-slate-300 px-2 py-1.5 text-left font-semibold">
                        {biLabel(displayLang, 'Subject', 'Matière')}
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold tabular-nums">CA</th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold tabular-nums">
                        {biLabel(displayLang, 'Prac', 'TP')}
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold tabular-nums">
                        {biLabel(displayLang, 'Exam', 'Comp')}
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold tabular-nums">
                        {biLabel(displayLang, `Mark /${packet.gradingScale.maxScore}`, `Note /${packet.gradingScale.maxScore}`)}
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold tabular-nums">
                        {labels.coefLabel}
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold tabular-nums">
                        {biLabel(displayLang, 'Total', 'Total Pond.')}
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold">
                        {biLabel(displayLang, 'Grade', 'Cote')}
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold">
                        {biLabel(displayLang, 'CBC', 'Comp.')}
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold tabular-nums">
                        {biLabel(displayLang, 'Min/Avg/Max', 'Min/Moy/Max')}
                      </th>
                      <th className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold tabular-nums">
                        {biLabel(displayLang, 'Rank', 'Rang')}
                      </th>
                      <th className="border border-slate-300 px-2 py-1.5 text-left font-semibold">
                        {biLabel(displayLang, 'Remark', 'Appréciation')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageSubjects.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="border border-slate-300 p-6 text-center text-slate-500">
                          {biLabel(displayLang, 'No subject evaluations recorded for this term yet.', 'Aucune évaluation enregistrée pour ce trimestre.')}
                        </td>
                      </tr>
                    ) : (
                      pageSubjects.map((row) => {
                        const subjLabel =
                          displayLang === 'fr'
                            ? row.subjectNameFr || row.subjectName
                            : displayLang === 'en'
                              ? row.subjectNameEn || row.subjectName
                              : row.subjectNameEn && row.subjectNameFr && row.subjectNameFr !== row.subjectNameEn
                                ? `${row.subjectNameEn} / ${row.subjectNameFr}`
                                : row.subjectName;
                        const remarkLabel =
                          displayLang === 'fr'
                            ? row.remarkFr || row.remarks
                            : displayLang === 'en'
                              ? row.remarkEn || row.remarks
                              : row.remarkEn && row.remarkFr && row.remarkFr !== row.remarkEn
                                ? `${row.remarkEn} / ${row.remarkFr}`
                                : row.remarks || row.remarkEn;
                        const statsLabel =
                          row.classAvgScore !== null && row.classMinScore !== null && row.classMaxScore !== null
                            ? `${row.classMinScore.toFixed(1)}/${row.classAvgScore.toFixed(1)}/${row.classMaxScore.toFixed(1)}`
                            : '—';

                        return (
                          <tr key={row.subjectId} className="even:bg-slate-50">
                            <td className="border border-slate-300 px-2 py-1.5 font-medium text-slate-900">
                              <div>{subjLabel}</div>
                              <div className="font-mono text-[9px] text-slate-500">{row.subjectCode}</div>
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center tabular-nums">
                              {row.hasResult ? row.caScore.toFixed(1) : '—'}
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center tabular-nums">
                              {row.hasPractical && row.hasResult ? row.practicalScore.toFixed(1) : '—'}
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center tabular-nums">
                              {row.hasResult ? row.examScore.toFixed(1) : '—'}
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold tabular-nums">
                              {row.hasResult ? row.totalScore.toFixed(2) : '—'}
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center tabular-nums">
                              {row.coefficient}
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center font-semibold tabular-nums">
                              {row.hasResult ? row.weightedScore.toFixed(2) : '—'}
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center font-bold" style={{ color: row.colorHex || '#0F766E' }}>
                              {row.hasResult ? row.gradeLetter : '—'}
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center font-mono text-[9.5px]">
                              {row.hasResult ? row.competencyCode || '—' : '—'}
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center tabular-nums text-[9.5px] text-slate-600">
                              {statsLabel}
                            </td>
                            <td className="border border-slate-300 px-1.5 py-1.5 text-center tabular-nums">
                              {row.subjectRank ? `${row.subjectRank}` : '—'}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 text-slate-700">
                              {row.hasResult ? remarkLabel : '—'}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Summary, Conduct & Approvals on the final Academic Evaluation page */}
              {isLastPage && (
                <>
                  {/* Summary Metrics Bar */}
                  <div className="mt-4 grid grid-cols-5 gap-2 border border-slate-300 p-3 bg-slate-50 text-xs">
                    <div>
                      <p className="text-[9.5px] uppercase text-slate-500 font-semibold">
                        {biLabel(displayLang, 'Total Weighted', 'Total Pondéré')}
                      </p>
                      <p className="font-bold text-slate-900 tabular-nums">
                        {summary.totalWeightedScore.toFixed(2)} / {(summary.totalCoefficient * packet.gradingScale.maxScore).toFixed(1)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9.5px] uppercase text-slate-500 font-semibold">{labels.averageLabel}</p>
                      <p className="font-display text-base font-bold tabular-nums" style={{ color: bannerColor }}>
                        {summary.weightedAverage.toFixed(2)} / {packet.gradingScale.maxScore}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9.5px] uppercase text-slate-500 font-semibold">{labels.rankLabel}</p>
                      <p className="font-bold text-slate-900 tabular-nums">
                        {summary.classRank ? `${summary.classRank} / ${summary.classSize}` : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9.5px] uppercase text-slate-500 font-semibold">
                        {biLabel(displayLang, 'Class Avg / Min / Max', 'Moy / Min / Max Classe')}
                      </p>
                      <p className="font-semibold text-slate-800 tabular-nums">
                        {summary.classAverage !== null
                          ? `${summary.classAverage.toFixed(2)} (${summary.classLowestAvg?.toFixed(1) ?? '—'}–${summary.classHighestAvg?.toFixed(1) ?? '—'})`
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9.5px] uppercase text-slate-500 font-semibold">
                        {biLabel(displayLang, 'Annual Avg', 'Moyenne Annuelle')}
                      </p>
                      <p className="font-bold text-slate-900 tabular-nums">
                        {summary.annualAverage !== null ? `${summary.annualAverage.toFixed(2)} / ${packet.gradingScale.maxScore}` : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Conduct & Attendance Section (Configurable Toggle) */}
                  {template.includeConductSection && (
                    <div className="mt-4 border border-slate-300 p-3 text-[11px]">
                      <h3
                        className="text-[10.5px] font-bold uppercase tracking-wider border-b pb-1 mb-2"
                        style={{ borderColor: bannerColor, color: bannerColor }}
                      >
                        {biLabel(displayLang, 'CONDUCT, ATTENDANCE & DISCIPLINE', 'CONDUITE, ASSIDUITÉ & DISCIPLINE')}
                      </h3>
                      <div className="grid grid-cols-6 gap-2 text-center border-b border-slate-200 pb-2 mb-2">
                        <div>
                          <div className="text-[9px] text-slate-500">{biLabel(displayLang, 'Justified Abs.', 'Abs. Justifiées')}</div>
                          <div className="font-bold tabular-nums">{conduct.justifiedAbsences}h</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-500">{biLabel(displayLang, 'Unjustified Abs.', 'Abs. Non Just.')}</div>
                          <div className="font-bold tabular-nums">{conduct.unjustifiedAbsences}h</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-500">{biLabel(displayLang, 'Lateness', 'Retards')}</div>
                          <div className="font-bold tabular-nums">{conduct.lateArrivals}</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-500">{biLabel(displayLang, 'Suspensions', 'Exclusions')}</div>
                          <div className="font-bold tabular-nums">{conduct.suspensions}d</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-500">{biLabel(displayLang, 'Detention', 'Consignes')}</div>
                          <div className="font-bold tabular-nums">{conduct.detentionHours}h</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-slate-500">{biLabel(displayLang, 'Conduct Rating', 'Conduite')}</div>
                          <div className="font-bold">{conduct.conductRating}</div>
                        </div>
                      </div>
                      {(conduct.conductCommentEn || conduct.conductCommentFr) && (
                        <p className="text-slate-700">
                          <strong>{biLabel(displayLang, 'Work Appreciation', 'Appréciation du travail')}:</strong>{' '}
                          {biLabel(displayLang, conduct.conductCommentEn, conduct.conductCommentFr)}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Comments & Council Decision */}
                  <div className="mt-4 grid grid-cols-2 gap-3 text-[11px]">
                    <div className="border border-slate-300 p-3 min-h-[82px]">
                      <p className="text-[9.5px] font-bold uppercase text-slate-500 mb-1">
                        {biLabel(displayLang, 'Class Teacher Remarks', 'Observations du Professeur Principal')}
                      </p>
                      <p className="text-slate-800 whitespace-pre-line">
                        {conduct.classTeacherComment || summary.overallRemarkEn}
                      </p>
                    </div>
                    <div className="border border-slate-300 p-3 min-h-[82px]">
                      <p className="text-[9.5px] font-bold uppercase text-slate-500 mb-1">
                        {biLabel(displayLang, 'Principal / Class Council Decision', 'Décision du Chef d’Établissement / Conseil')}
                      </p>
                      <p className="text-slate-800 whitespace-pre-line">
                        {conduct.principalComment || ''}
                      </p>
                      {conduct.councilDecision && (
                        <p className="font-bold text-slate-900 mt-1">
                          {biLabel(displayLang, 'Decision', 'Décision')}: {conduct.councilDecision}
                        </p>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Bottom Authorized Signatures, Stamp & QR */}
            <div className="pt-4 mt-4 border-t border-slate-300 flex items-end justify-between gap-4">
              <div className="flex flex-wrap items-end gap-6 flex-1">
                {signatures.length > 0 ? (
                  signatures.slice(0, 2).map((sig) => (
                    <div key={sig.id} className="text-[10px] min-w-[140px]">
                      <p className="text-slate-500 font-semibold uppercase">{sig.designation}</p>
                      <div className="h-12 flex items-center my-1">
                        <AuthImage src={sig.imageUrl} alt={sig.fullName} className="max-h-12 object-contain" />
                      </div>
                      <p className="font-bold text-slate-900 border-t border-slate-300 pt-0.5">{sig.fullName}</p>
                      <p className="text-[9px] text-slate-500 tabular-nums">{sig.signatureDate}</p>
                    </div>
                  ))
                ) : (
                  <div className="text-[10px] min-w-[180px]">
                    <p className="text-slate-500 font-semibold uppercase">
                      {school.authorizedSignatoryTitle || biLabel(displayLang, 'Principal / Head Teacher', 'Chef d’Établissement')}
                    </p>
                    <div className="h-10" />
                    <p className="font-bold text-slate-900 border-t border-slate-300 pt-0.5">
                      {school.authorizedSignatoryName || 'Authorized Signatory'}
                    </p>
                  </div>
                )}

                {stamp && (
                  <div className="text-center">
                    <AuthImage src={stamp.url} alt="Official School Stamp" className="w-16 h-16 object-contain" />
                  </div>
                )}
              </div>

              {qrDataUrl && (
                <div className="flex items-center gap-2 shrink-0 border border-slate-200 p-1.5">
                  <img src={qrDataUrl} alt="QR Code" className="w-14 h-14 object-contain" />
                  <div className="text-[8.5px] font-mono text-slate-600">
                    <div>{packet.verificationCode || 'DRAFT'}</div>
                    <div>v{packet.versionNumber}</div>
                  </div>
                </div>
              )}
            </div>
          </section>
        );
      })}
    </>
  );
}
