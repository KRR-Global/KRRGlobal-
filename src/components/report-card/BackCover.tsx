import type { ReportCardPacket } from '../../types';
import { AuthImage } from './AuthImage';
import { resolvePacketTheme } from './reportCardDesign';
import { biLabel, DocumentLanguageMode, useQrDataUrl } from './reportCardLabels';

interface BackCoverProps {
  packet: ReportCardPacket;
  displayLang: DocumentLanguageMode;
}

export function BackCover({ packet, displayLang }: BackCoverProps) {
  const { template, school, brandingAssets } = packet;
  const qrDataUrl = useQrDataUrl(packet.qrPayload || packet.verificationCode);

  const backCfg = template.coverLayout?.back;
  const blockMap = new Map((backCfg?.blocks || []).map((b) => [b.id, b]));
  const logoBlk = blockMap.get('back_logo');
  const headBlk = blockMap.get('back_headline');
  const bodyBlk = blockMap.get('back_body');
  const photosBlk = blockMap.get('school_photos');
  const contactBlk = blockMap.get('back_contact');

  const theme = resolvePacketTheme(packet);
  const bannerColor = theme.bannerColor;
  const accentColor = theme.accentColor;
  const pageBgHex = backCfg?.backgroundHex || (theme.isGolden ? '#FFFDF5' : '#FFFFFF');
  const pageBorderHex = theme.isGolden ? theme.secondaryAccentHex : (backCfg?.borderHex || theme.borderHex || '#CBD5E1');
  const pageBorderPx = theme.isGolden ? 4 : (backCfg?.borderWidthPt !== undefined ? Math.max(0, Math.round(backCfg.borderWidthPt * 1.33)) : 2);
  const pagePadPx = backCfg?.paddingMm !== undefined ? Math.max(16, Math.round((backCfg.marginMm + backCfg.paddingMm) * 1.6)) : 32;
  const isDarkBg = ['#14532D', '#0F2942', '#1F2942', '#0F172A', '#1E293B'].includes(pageBgHex.toUpperCase());

  const mainLogo = brandingAssets.MAIN_LOGO || brandingAssets.ALT_LOGO || brandingAssets.COAT_OF_ARMS;

  const defaultCaptions: Record<string, string> = {
    CAMPUS_PHOTO: biLabel(displayLang, 'Campus Grounds', 'Campus Scolaire'),
    LAB_PHOTO: biLabel(displayLang, 'Academic & Practical Facilities', 'Laboratoires & Ateliers'),
    CAMPUS_PHOTO_2: biLabel(displayLang, 'Academic Block II', 'Bâtiment Académique II'),
    TRADE_PHOTO: biLabel(displayLang, 'Technical & Vocational Showcase', 'Filières Techniques'),
    WORKSHOP_PHOTO: biLabel(displayLang, 'Practical Workshop', 'Atelier Pratique'),
  };

  const photoSlots = (['CAMPUS_PHOTO', 'LAB_PHOTO', 'CAMPUS_PHOTO_2', 'TRADE_PHOTO', 'WORKSHOP_PHOTO'] as const)
    .map((key) => ({
      key,
      asset: brandingAssets[key],
      caption: backCfg?.photoCaptions?.[key] || defaultCaptions[key],
    }))
    .filter((p) => Boolean(p.asset));

  return (
    <section
      className={`report-card-page w-full max-w-[794px] min-h-[1080px] mx-auto shadow-sm flex flex-col justify-between print:shadow-none relative overflow-hidden ${theme.frameClass}`}
      style={{
        backgroundColor: pageBgHex,
        borderColor: pageBorderHex,
        borderStyle: theme.isGolden ? 'double' : pageBorderPx > 0 ? 'solid' : 'none',
        borderWidth: theme.isGolden ? '6px' : `${pageBorderPx}px`,
        padding: `${pagePadPx}px`,
        color: isDarkBg ? '#F8FAFC' : '#0F172A',
      }}
      aria-label="Report Card Back Cover"
    >
      <div
        className="absolute inset-x-0 top-0 h-2.5"
        style={{
          background: theme.isGolden
            ? `linear-gradient(90deg, ${theme.bannerColor}, #D4AF37, #F59E0B, ${theme.bannerColor})`
            : `linear-gradient(90deg, ${bannerColor}, ${accentColor})`,
        }}
      />
      <div className="space-y-5">
        {/* School Crest & Motto Header */}
        <div className="text-center border-b-2 pb-5" style={{ borderColor: isDarkBg ? '#FDE68A' : bannerColor }}>
          {(!logoBlk || logoBlk.visible) && mainLogo && (
            <AuthImage
              src={mainLogo.url}
              alt={school.name}
              className={`w-20 h-20 mx-auto mb-3 bg-white p-1 rounded ${
                logoBlk?.fit === 'cover' ? 'object-cover' : 'object-contain'
              }`}
            />
          )}
          <h2 className="font-display text-2xl font-bold" style={{ color: isDarkBg ? '#FFFFFF' : bannerColor }}>
            {school.name}
          </h2>
          {(template.schoolMottoEn || template.schoolMottoFr || school.slogan) && (
            <p className="text-sm font-medium italic mt-1" style={{ color: isDarkBg ? '#FDE68A' : accentColor }}>
              “{biLabel(displayLang, template.schoolMottoEn || school.slogan, template.schoolMottoFr || school.slogan)}”
            </p>
          )}
        </div>

        {/* Institutional Overview */}
        {(!headBlk || headBlk.visible || !bodyBlk || bodyBlk.visible) && (
          <div
            className="border border-slate-200 p-5 space-y-3 text-slate-900"
            style={{ backgroundColor: bodyBlk?.bgHex || '#F8FAFC' }}
          >
            {(!headBlk || headBlk.visible) && (
              <h3
                className="font-display text-base font-bold uppercase tracking-wide"
                style={{
                  color: headBlk?.colorHex || bannerColor,
                  textAlign: headBlk?.align || 'left',
                }}
              >
                {biLabel(
                  displayLang,
                  headBlk?.customTextEn || template.backCoverHeadlineEn || 'Institutional Mission & Academic Standards',
                  headBlk?.customTextFr || template.backCoverHeadlineFr || 'Mission Éducative & Excellence Académique'
                )}
              </h3>
            )}
            {(!bodyBlk || bodyBlk.visible) && (bodyBlk?.customTextEn || bodyBlk?.customTextFr || template.backCoverBodyEn || template.backCoverBodyFr) && (
              <p
                className="text-xs leading-relaxed whitespace-pre-line"
                style={{
                  color: bodyBlk?.colorHex || '#334155',
                  textAlign: bodyBlk?.align || 'left',
                }}
              >
                {biLabel(
                  displayLang,
                  bodyBlk?.customTextEn || template.backCoverBodyEn,
                  bodyBlk?.customTextFr || template.backCoverBodyFr
                )}
              </p>
            )}
          </div>
        )}

        {/* Academic Programmes */}
        {template.backCoverProgrammes.length > 0 && (
          <div className="border border-slate-200 p-5 bg-white text-slate-900">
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

        {/* ONLY render real uploaded campus / lab / trade / workshop photos; never fabricate placeholder photos */}
        {(!photosBlk || photosBlk.visible) && photoSlots.length > 0 && (
          <div className={`grid ${photoSlots.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-4`}>
            {photoSlots.map((slot) => (
              <figure key={slot.key} className="border border-slate-200 bg-white p-2 text-slate-900">
                <AuthImage
                  src={slot.asset.url}
                  alt={slot.caption}
                  className={`w-full h-40 ${photosBlk?.fit === 'contain' ? 'object-contain' : 'object-cover'}`}
                />
                <figcaption className="text-[10px] text-slate-600 mt-1.5 font-medium text-center">
                  {slot.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        )}

        {/* Contact & Official Location */}
        {(!contactBlk || contactBlk.visible) && (
          <div
            className="border border-slate-200 p-5 text-xs grid grid-cols-2 gap-4"
            style={{
              backgroundColor: contactBlk?.bgHex || '#FFFFFF',
              color: contactBlk?.colorHex || '#0F172A',
            }}
          >
            <div className="space-y-1">
              <h4 className="font-bold uppercase text-[10px] tracking-wider opacity-90">
                {biLabel(displayLang, 'Official Contact & Location', 'Coordonnées Officielles')}
              </h4>
              <p>{school.address || school.city}</p>
              {school.postalAddress && <p className="opacity-85">{school.postalAddress}</p>}
              <p className="tabular-nums">
                {school.city}
                {school.region ? `, ${school.region}` : ''}
                {school.country ? ` (${school.country})` : ''}
              </p>
            </div>
            <div className="space-y-1 text-right">
              <h4 className="font-bold uppercase text-[10px] tracking-wider opacity-90">
                {biLabel(displayLang, 'Administration', 'Administration')}
              </h4>
              {school.phone && <p className="tabular-nums">{school.phone}</p>}
              {school.email && <p>{school.email}</p>}
              {school.website && <p>{school.website}</p>}
            </div>
          </div>
        )}
      </div>

      {/* Verification Integrity Footer */}
      <div className="pt-5 border-t border-slate-300 flex items-center justify-between gap-4">
        <div className={`text-[10px] space-y-1 ${isDarkBg ? 'text-slate-200' : 'text-slate-600'}`}>
          <p className={`font-semibold ${isDarkBg ? 'text-white' : 'text-slate-800'}`}>
            {school.issuerDeclaration || biLabel(displayLang, 'Official Academic Record', 'Document Académique Officiel')}
          </p>
          <p className="font-mono text-[9.5px] opacity-85">
            Code: {packet.verificationCode || 'PENDING'} · SHA-256: {packet.snapshotHash ? `${packet.snapshotHash.slice(0, 16)}…` : 'PENDING'}
          </p>
        </div>
        {qrDataUrl && (
          <img src={qrDataUrl} alt="Report Card Verification QR" className="w-16 h-16 object-contain border border-slate-200 p-1 bg-white" />
        )}
      </div>
    </section>
  );
}
