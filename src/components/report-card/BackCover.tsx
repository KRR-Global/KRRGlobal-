import type { ReportCardPacket } from '../../types';
import { AuthImage } from './AuthImage';
import { biLabel, DocumentLanguageMode, useQrDataUrl } from './reportCardLabels';

interface BackCoverProps {
  packet: ReportCardPacket;
  displayLang: DocumentLanguageMode;
}

export function BackCover({ packet, displayLang }: BackCoverProps) {
  const { template, school, brandingAssets } = packet;
  const qrDataUrl = useQrDataUrl(packet.qrPayload || packet.verificationCode);
  const bannerColor = template.bannerColor || '#0F2942';
  const accentColor = template.accentColor || '#B45309';

  const mainLogo = brandingAssets.MAIN_LOGO;
  const campusPhoto = brandingAssets.CAMPUS_PHOTO;
  const labPhoto = brandingAssets.LAB_PHOTO;
  const hasRealPhotos = Boolean(campusPhoto || labPhoto);

  return (
    <section
      className="report-card-page w-full max-w-[794px] min-h-[1080px] mx-auto bg-white text-slate-900 border border-slate-300 shadow-sm p-8 flex flex-col justify-between print:border-none print:shadow-none print:p-6"
      aria-label="Report Card Back Cover"
    >
      <div className="space-y-6">
        {/* School Crest & Motto Header */}
        <div className="text-center border-b-2 pb-6" style={{ borderColor: bannerColor }}>
          {mainLogo && (
            <AuthImage src={mainLogo.url} alt={school.name} className="w-20 h-20 object-contain mx-auto mb-3" />
          )}
          <h2 className="font-display text-2xl font-bold" style={{ color: bannerColor }}>
            {school.name}
          </h2>
          {(template.schoolMottoEn || template.schoolMottoFr || school.slogan) && (
            <p className="text-sm font-medium italic mt-1" style={{ color: accentColor }}>
              “{biLabel(displayLang, template.schoolMottoEn || school.slogan, template.schoolMottoFr || school.slogan)}”
            </p>
          )}
        </div>

        {/* Institutional Overview */}
        <div className="border border-slate-200 p-6 bg-slate-50/70 space-y-3">
          <h3 className="font-display text-base font-bold uppercase tracking-wide" style={{ color: bannerColor }}>
            {biLabel(
              displayLang,
              template.backCoverHeadlineEn || 'Institutional Mission & Academic Standards',
              template.backCoverHeadlineFr || 'Mission Éducative & Excellence Académique'
            )}
          </h3>
          {(template.backCoverBodyEn || template.backCoverBodyFr) && (
            <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-line">
              {biLabel(displayLang, template.backCoverBodyEn, template.backCoverBodyFr)}
            </p>
          )}
        </div>

        {/* Academic Programmes */}
        {template.backCoverProgrammes.length > 0 && (
          <div className="border border-slate-200 p-6">
            <h3 className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: bannerColor }}>
              {biLabel(displayLang, 'Academic Programmes Offered', 'Filières & Programmes Académiques')}
            </h3>
            <ul className="grid grid-cols-2 gap-2 text-xs text-slate-800">
              {template.backCoverProgrammes.map((prog, idx) => (
                <li key={idx} className="flex items-start gap-2 border-b border-slate-100 pb-1.5">
                  <span className="font-mono text-[10px] font-bold" style={{ color: accentColor }}>
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span>{prog}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* ONLY render real uploaded campus / lab photos; never fabricate placeholder photos */}
        {hasRealPhotos && (
          <div className={`grid ${campusPhoto && labPhoto ? 'grid-cols-2' : 'grid-cols-1'} gap-4`}>
            {campusPhoto && (
              <figure className="border border-slate-200 bg-white p-2">
                <AuthImage src={campusPhoto.url} alt={`${school.name} Campus`} className="w-full h-44 object-cover" />
                <figcaption className="text-[10px] text-slate-600 mt-1.5 font-medium text-center">
                  {biLabel(displayLang, 'Campus Grounds', 'Campus Scolaire')}
                </figcaption>
              </figure>
            )}
            {labPhoto && (
              <figure className="border border-slate-200 bg-white p-2">
                <AuthImage src={labPhoto.url} alt={`${school.name} Facilities`} className="w-full h-44 object-cover" />
                <figcaption className="text-[10px] text-slate-600 mt-1.5 font-medium text-center">
                  {biLabel(displayLang, 'Academic & Practical Facilities', 'Laboratoires & Ateliers')}
                </figcaption>
              </figure>
            )}
          </div>
        )}

        {/* Contact & Official Location */}
        <div className="border border-slate-200 p-5 text-xs grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <h4 className="font-bold uppercase text-[10px] tracking-wider" style={{ color: bannerColor }}>
              {biLabel(displayLang, 'Official Contact & Location', 'Coordonnées Officielles')}
            </h4>
            <p className="text-slate-700">{school.address || school.city}</p>
            {school.postalAddress && <p className="text-slate-600">{school.postalAddress}</p>}
            <p className="text-slate-700 tabular-nums">
              {school.city}
              {school.region ? `, ${school.region}` : ''}
              {school.country ? ` (${school.country})` : ''}
            </p>
          </div>
          <div className="space-y-1 text-right">
            <h4 className="font-bold uppercase text-[10px] tracking-wider" style={{ color: bannerColor }}>
              {biLabel(displayLang, 'Administration', 'Administration')}
            </h4>
            {school.phone && <p className="text-slate-700 tabular-nums">{school.phone}</p>}
            {school.email && <p className="text-slate-700">{school.email}</p>}
            {school.website && <p className="text-slate-700">{school.website}</p>}
          </div>
        </div>
      </div>

      {/* Verification Integrity Footer */}
      <div className="pt-5 border-t border-slate-300 flex items-center justify-between gap-4">
        <div className="text-[10px] text-slate-600 space-y-1">
          <p className="font-semibold text-slate-800">{school.issuerDeclaration || biLabel(displayLang, 'Official Academic Record', 'Document Académique Officiel')}</p>
          <p className="font-mono text-[9.5px] text-slate-500">
            Code: {packet.verificationCode || 'PENDING'} · SHA-256: {packet.snapshotHash ? `${packet.snapshotHash.slice(0, 16)}…` : 'PENDING'}
          </p>
        </div>
        {qrDataUrl && (
          <img src={qrDataUrl} alt="Report Card Verification QR" className="w-16 h-16 object-contain border border-slate-200 p-1" />
        )}
      </div>
    </section>
  );
}
