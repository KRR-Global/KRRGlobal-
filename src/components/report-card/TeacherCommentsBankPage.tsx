import type { ReportCardPacket } from '../../types';
import { AuthImage } from './AuthImage';
import { resolvePacketTheme } from './reportCardDesign';
import { biLabel, DocumentLanguageMode } from './reportCardLabels';

interface TeacherCommentsBankPageProps {
  packet: ReportCardPacket;
  displayLang: DocumentLanguageMode;
}

export function TeacherCommentsBankPage({ packet, displayLang }: TeacherCommentsBankPageProps) {
  const { commentCategories, school, brandingAssets } = packet;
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
      aria-label="Bilingual Teacher Comment Bank"
    >
      <div className="space-y-5">
        <div className="flex items-center justify-between border-b-2 pb-3" style={{ borderColor: bannerColor }}>
          <div className="flex items-center gap-3">
            {mainLogo && <AuthImage src={mainLogo.url} alt={school.name} className="w-9 h-9 object-contain" />}
            <div>
              <h2 className="font-display text-base font-bold uppercase" style={{ color: bannerColor }}>
                {biLabel(displayLang, 'TEACHER EVALUATION COMMENT BANK', 'BANQUE D’APPRÉCIATIONS PÉDAGOGIQUES')}
              </h2>
              <p className="text-[11px] text-slate-600">
                {school.name} · {biLabel(displayLang, 'Standardized Bilingual Assessment Statements', 'Formulations Bilingues Standardisées')}
              </p>
            </div>
          </div>
          <span className="font-mono text-[10px] text-slate-500">v{packet.versionNumber}</span>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {commentCategories.map((cat) => (
            <div key={cat.id} className="border border-slate-300 overflow-hidden">
              <div className="px-3 py-2 text-white flex items-center justify-between" style={{ backgroundColor: cat.headerColor || bannerColor }}>
                <span className="font-display text-xs font-bold uppercase tracking-wide">
                  {biLabel(displayLang, cat.titleEn, cat.titleFr)}
                </span>
                <span className="font-mono text-[10px] opacity-85">{cat.items.length} items</span>
              </div>
              <table className="w-full border-collapse text-[10.5px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border-b border-r border-slate-200 px-2.5 py-1.5 text-left w-24">Code</th>
                    <th className="border-b border-r border-slate-200 px-2.5 py-1.5 text-left">English Comment</th>
                    <th className="border-b border-slate-200 px-2.5 py-1.5 text-left">Appréciation en Français</th>
                  </tr>
                </thead>
                <tbody>
                  {cat.items.map((item) => (
                    <tr key={item.id} className="even:bg-slate-50">
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 font-mono text-[9.5px] font-semibold text-slate-600">
                        {item.code}
                      </td>
                      <td className="border-b border-r border-slate-200 px-2.5 py-1.5 text-slate-800">{item.commentEn}</td>
                      <td className="border-b border-slate-200 px-2.5 py-1.5 text-slate-800">{item.commentFr}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-slate-200 text-[10px] text-slate-500 flex justify-between">
        <span>{school.name} — {biLabel(displayLang, 'Pedagogical Comment Guide', 'Guide d’Appréciations')}</span>
        <span className="font-mono">{packet.verificationCode || 'DRAFT'}</span>
      </div>
    </section>
  );
}
