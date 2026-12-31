import type { ReportCardPacket } from '../../types';
import { AuthImage } from './AuthImage';
import { resolvePacketTheme } from './reportCardDesign';
import { biLabel, DocumentLanguageMode } from './reportCardLabels';

interface GradingReferencePageProps {
  packet: ReportCardPacket;
  displayLang: DocumentLanguageMode;
}

export function GradingReferencePage({ packet, displayLang }: GradingReferencePageProps) {
  const { gradingScale, competencyRemarks, performanceLevels, school, brandingAssets } = packet;
  const theme = resolvePacketTheme(packet);
  const bannerColor = theme.bannerColor;
  const mainLogo = brandingAssets.MAIN_LOGO;

  return (
    <section
      className={`report-card-page w-full max-w-[794px] min-h-[1080px] mx-auto shadow-sm p-8 flex flex-col justify-between print:shadow-none print:p-6 ${theme.frameClass}`}
      style={{
        backgroundColor: theme.isGolden ? '#FFFDF5' : '#FFFFFF',
        borderColor: theme.isGolden ? theme.secondaryAccentHex : theme.borderHex,
        borderStyle: theme.isGolden ? 'double' : 'solid',
        borderWidth: theme.isGolden ? '5px' : '1px',
        color: '#0F172A',
      }}
      aria-label="Grading Reference and Performance Grid"
    >
      <div className="space-y-6">
        <div className="flex items-center justify-between border-b-2 pb-3" style={{ borderColor: bannerColor }}>
          <div className="flex items-center gap-3">
            {mainLogo && <AuthImage src={mainLogo.url} alt={school.name} className="w-9 h-9 object-contain" />}
            <div>
              <h2 className="font-display text-base font-bold uppercase" style={{ color: bannerColor }}>
                {biLabel(displayLang, 'GRADING SCALE & COMPETENCY REFERENCE', 'BARÈME DE NOTATION & GRILLE DE COMPÉTENCES')}
              </h2>
              <p className="text-[11px] text-slate-600">
                {school.name} · {biLabel(displayLang, gradingScale.nameEn, gradingScale.nameFr)}
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
            {biLabel(displayLang, `Max: ${gradingScale.maxScore} · Pass: ${gradingScale.passingScore}`, `Max: ${gradingScale.maxScore} · Seuil: ${gradingScale.passingScore}`)}
          </span>
        </div>

        {/* 1. Numerical Grading Bands */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: bannerColor }}>
            {biLabel(displayLang, '01. Institutional Grading Scale', '01. Échelle de Notation')}
          </h3>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="text-white" style={{ backgroundColor: bannerColor }}>
                <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                  {biLabel(displayLang, 'Score Range', 'Plage de Notes')}
                </th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                  {biLabel(displayLang, 'Grade', 'Cote')}
                </th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-center tabular-nums">GPA</th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                  {biLabel(displayLang, 'English Remark', 'Mention Anglaise')}
                </th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                  {biLabel(displayLang, 'French Remark', 'Mention Française')}
                </th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-center">
                  {biLabel(displayLang, 'Pass', 'Statut')}
                </th>
              </tr>
            </thead>
            <tbody>
              {gradingScale.bands.map((b, i) => (
                <tr key={i} className="even:bg-slate-50">
                  <td className="border border-slate-300 px-2.5 py-1.5 font-mono tabular-nums">
                    {b.minInclusive ? '[' : '('}
                    {b.minScore} – {b.maxScore}
                    {b.maxInclusive ? ']' : ')'}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-bold" style={{ color: b.colorHex || '#0F766E' }}>
                    {b.gradeLetter}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center tabular-nums">{b.gpaPoints.toFixed(1)}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 font-medium">{b.remarkEn}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 font-medium">{b.remarkFr}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center">
                    {b.isPassing ? biLabel(displayLang, 'Pass', 'Admis') : biLabel(displayLang, 'Fail', 'Échec')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 2. CBC Competency Remarks */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: bannerColor }}>
            {biLabel(displayLang, '02. Competency-Based Assessment Scale (CBC / APC)', '02. Échelle d’Évaluation des Compétences (APC / CBC)')}
          </h3>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-100 text-slate-900">
                <th className="border border-slate-300 px-2.5 py-1.5 text-left">Code</th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-center tabular-nums">
                  {biLabel(displayLang, 'Range', 'Plage')}
                </th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                  {biLabel(displayLang, 'Competency Label', 'Libellé de Compétence')}
                </th>
                <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                  {biLabel(displayLang, 'Pedagogical Interpretation', 'Interprétation Pédagogique')}
                </th>
              </tr>
            </thead>
            <tbody>
              {competencyRemarks.map((c, idx) => (
                <tr key={idx} className="even:bg-slate-50">
                  <td className="border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-slate-900">{c.code}</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono tabular-nums">
                    {c.minScore} – {c.maxScore}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 font-medium">
                    {biLabel(displayLang, c.labelEn, c.labelFr)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                    {biLabel(displayLang, c.descriptionEn, c.descriptionFr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 3. Performance Level Descriptors */}
        {performanceLevels.length > 0 && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: bannerColor }}>
              {biLabel(displayLang, '03. Performance Level Descriptors', '03. Niveaux de Performance')}
            </h3>
            <div className="grid grid-cols-2 gap-3 text-[11px]">
              {performanceLevels.map((lvl, idx) => (
                <div key={idx} className="border border-slate-300 p-3 bg-slate-50/50">
                  <div className="flex items-center justify-between font-bold text-slate-900 border-b border-slate-200 pb-1 mb-1">
                    <span>{biLabel(displayLang, lvl.titleEn, lvl.titleFr)}</span>
                    <span className="font-mono text-[10px] text-slate-600 tabular-nums">
                      {lvl.minScore} – {lvl.maxScore}
                    </span>
                  </div>
                  <p className="text-slate-700">{biLabel(displayLang, lvl.summaryEn, lvl.summaryFr)}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-slate-200 text-[10px] text-slate-500 flex justify-between">
        <span>{school.name} — {biLabel(displayLang, 'Grading Policy Reference', 'Référentiel de Notation')}</span>
        <span className="font-mono">{packet.verificationCode || 'DRAFT'}</span>
      </div>
    </section>
  );
}
