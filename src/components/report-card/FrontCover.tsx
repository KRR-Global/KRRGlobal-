import type { ReportCardPacket } from '../../types';
import { AuthImage } from './AuthImage';
import { biLabel, DocumentLanguageMode, getTermHeaderLabel, useQrDataUrl } from './reportCardLabels';

interface FrontCoverProps {
  packet: ReportCardPacket;
  displayLang: DocumentLanguageMode;
}

export function FrontCover({ packet, displayLang }: FrontCoverProps) {
  const { template, school, student, summary, brandingAssets } = packet;
  const qrDataUrl = useQrDataUrl(packet.qrPayload || packet.verificationCode);
  const labels = getTermHeaderLabel(displayLang, packet.terminologyMode, student.educationSystem);

  const bannerColor = template.bannerColor || '#0F2942';
  const accentColor = template.accentColor || '#B45309';

  const mainLogo = brandingAssets.MAIN_LOGO || brandingAssets.ALT_LOGO;
  const coatOfArms = brandingAssets.COAT_OF_ARMS;
  const frontBanner = brandingAssets.FRONT_BANNER || brandingAssets.BANNER;

  const docTitleEn = template.templateCode?.includes('ANNUAL') ? 'ANNUAL ACADEMIC REPORT CARD' : labels.reportTitle;
  const docTitleFr = 'BULLETIN SCOLAIRE OFFICIEL';

  return (
    <section
      className="report-card-page w-full max-w-[794px] min-h-[1080px] mx-auto bg-white text-slate-900 border border-slate-300 shadow-sm p-8 flex flex-col justify-between print:border-none print:shadow-none print:p-6"
      aria-label="Report Card Front Cover"
    >
      {/* Top 3-column Institutional Bilingual Header */}
      <div>
        <div className="grid grid-cols-12 gap-3 items-start border-b-2 pb-4" style={{ borderColor: bannerColor }}>
          <div className="col-span-5 text-[10px] leading-tight space-y-0.5 text-slate-700">
            <p className="font-bold uppercase tracking-wide text-slate-900">
              {school.country === 'CM' ? 'REPUBLIC OF CAMEROON' : school.country || 'MINISTRY OF EDUCATION'}
            </p>
            <p className="italic text-[9px] text-slate-500">Peace – Work – Fatherland</p>
            {template.ministryNameEn && <p className="font-semibold text-slate-800">{template.ministryNameEn}</p>}
            {template.regionalDelegationEn && <p>{template.regionalDelegationEn}</p>}
            {template.divisionalDelegationEn && <p>{template.divisionalDelegationEn}</p>}
            <p className="font-bold text-slate-900 pt-1">{school.name}</p>
            {school.registrationNumber && <p className="text-[9px] text-slate-500">Reg: {school.registrationNumber}</p>}
          </div>

          <div className="col-span-2 flex flex-col items-center justify-center gap-1.5 pt-1">
            {coatOfArms ? (
              <AuthImage src={coatOfArms.url} alt="Official Coat of Arms" className="w-16 h-16 object-contain" />
            ) : mainLogo ? (
              <AuthImage src={mainLogo.url} alt={`${school.name} Crest`} className="w-16 h-16 object-contain" />
            ) : (
              <div
                className="w-14 h-14 border-2 flex items-center justify-center font-display font-bold text-lg"
                style={{ borderColor: bannerColor, color: bannerColor }}
              >
                {(school.shortName || school.name || 'SC').slice(0, 3).toUpperCase()}
              </div>
            )}
          </div>

          <div className="col-span-5 text-[10px] leading-tight space-y-0.5 text-right text-slate-700">
            <p className="font-bold uppercase tracking-wide text-slate-900">
              {school.country === 'CM' ? 'RÉPUBLIQUE DU CAMEROUN' : school.country || 'MINISTÈRE DE L’ÉDUCATION'}
            </p>
            <p className="italic text-[9px] text-slate-500">Paix – Travail – Patrie</p>
            {template.ministryNameFr && <p className="font-semibold text-slate-800">{template.ministryNameFr}</p>}
            {template.regionalDelegationFr && <p>{template.regionalDelegationFr}</p>}
            {template.divisionalDelegationFr && <p>{template.divisionalDelegationFr}</p>}
            <p className="font-bold text-slate-900 pt-1">{school.name}</p>
            {school.authorizationRef && <p className="text-[9px] text-slate-500">Auth: {school.authorizationRef}</p>}
          </div>
        </div>

        {/* School Motto Strip */}
        {(template.schoolMottoEn || template.schoolMottoFr || school.slogan) && (
          <div className="mt-2 py-1.5 text-center border-b border-slate-200 text-[11px] font-medium tracking-wide text-slate-700">
            {biLabel(
              displayLang,
              template.schoolMottoEn || school.slogan,
              template.schoolMottoFr || school.slogan
            )}
          </div>
        )}

        {/* Front Banner (Real Uploaded FRONT_BANNER image or Clean Geometric Branded Banner) */}
        <div className="mt-5 relative border border-slate-200 overflow-hidden" style={{ backgroundColor: bannerColor }}>
          {frontBanner && (
            <AuthImage
              src={frontBanner.url}
              alt={`${school.name} Banner`}
              className="w-full h-36 object-cover opacity-30"
            />
          )}
          <div className={`${frontBanner ? 'absolute inset-0' : 'py-8 px-6'} flex flex-col items-center justify-center text-center text-white`}>
            <p className="text-[11px] uppercase tracking-[0.22em] font-semibold" style={{ color: '#FDE68A' }}>
              {packet.academicYearName} — {packet.term}
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight mt-1.5 px-4">
              {biLabel(displayLang, docTitleEn, docTitleFr)}
            </h1>
            <p className="text-xs text-slate-200 mt-1">
              {student.educationSystem} · {student.pathwayType}
              {student.tradeOrStreamLabel ? ` · ${student.tradeOrStreamLabel}` : ''}
            </p>
          </div>
        </div>

        {/* Framed Class Seal + Real Student Portrait (only if uploaded) */}
        <div className="mt-6 flex items-center justify-between gap-6 border border-slate-200 p-5 bg-slate-50/70">
          <div className="flex items-center gap-4">
            <div
              className="w-24 h-24 border-2 flex flex-col items-center justify-center text-center p-2 bg-white shrink-0"
              style={{ borderColor: accentColor }}
            >
              <span className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold">
                {biLabel(displayLang, 'CLASS', 'CLASSE')}
              </span>
              <span className="font-display text-sm font-bold text-slate-900 mt-0.5 leading-tight">
                {student.classBadgeLabel || student.className || 'N/A'}
              </span>
              {student.academicSection && (
                <span className="text-[9px] text-slate-500 mt-0.5">{student.academicSection}</span>
              )}
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                {biLabel(displayLang, 'STUDENT FULL NAME', 'NOM COMPLET DE L’ÉLÈVE')}
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">{student.fullName}</h2>
              <p className="font-mono text-xs text-slate-700 mt-1 tabular-nums">
                {biLabel(displayLang, 'Matricule / Reg No', 'Matricule')}: <strong>{student.studentRegNo}</strong>
              </p>
            </div>
          </div>

          {student.photoDownloadUrl ? (
            <div className="w-24 h-28 border border-slate-300 bg-white overflow-hidden shrink-0">
              <AuthImage
                src={student.photoDownloadUrl}
                alt={student.fullName}
                className="w-full h-full object-cover"
              />
            </div>
          ) : mainLogo ? (
            <div className="w-24 h-24 border border-slate-200 bg-white p-2 flex items-center justify-center shrink-0">
              <AuthImage src={mainLogo.url} alt={school.name} className="w-full h-full object-contain" />
            </div>
          ) : null}
        </div>

        {/* 2-Column Student & Academic Bio Grid */}
        <div className="mt-6 grid grid-cols-2 gap-4 text-xs">
          <div className="border border-slate-200 p-4 space-y-2">
            <h3
              className="text-[11px] font-bold uppercase tracking-wider border-b pb-1.5"
              style={{ borderColor: bannerColor, color: bannerColor }}
            >
              {biLabel(displayLang, 'STUDENT CIVIL IDENTITY', 'IDENTITÉ DE L’ÉLÈVE')}
            </h3>
            <div className="grid grid-cols-2 gap-y-1.5 text-[11px]">
              <span className="text-slate-500">{biLabel(displayLang, 'Date of Birth', 'Date de naissance')}</span>
              <span className="font-medium text-slate-900 tabular-nums">{student.dateOfBirth || '—'}</span>

              <span className="text-slate-500">{biLabel(displayLang, 'Place of Birth', 'Lieu de naissance')}</span>
              <span className="font-medium text-slate-900">{student.placeOfBirth || '—'}</span>

              <span className="text-slate-500">{biLabel(displayLang, 'Gender', 'Sexe')}</span>
              <span className="font-medium text-slate-900">{student.gender || '—'}</span>

              <span className="text-slate-500">{biLabel(displayLang, 'Nationality', 'Nationalité')}</span>
              <span className="font-medium text-slate-900">{student.nationality || '—'}</span>
            </div>
          </div>

          <div className="border border-slate-200 p-4 space-y-2">
            <h3
              className="text-[11px] font-bold uppercase tracking-wider border-b pb-1.5"
              style={{ borderColor: bannerColor, color: bannerColor }}
            >
              {biLabel(displayLang, 'GUARDIAN & ENROLMENT', 'PARENT & SCOLARITÉ')}
            </h3>
            <div className="grid grid-cols-2 gap-y-1.5 text-[11px]">
              <span className="text-slate-500">{biLabel(displayLang, 'Parent / Guardian', 'Parent / Tuteur')}</span>
              <span className="font-medium text-slate-900">{student.parentName || '—'}</span>

              <span className="text-slate-500">{biLabel(displayLang, 'Guardian Phone', 'Téléphone')}</span>
              <span className="font-medium text-slate-900 tabular-nums">{student.guardianPhone || student.parentPhone || '—'}</span>

              <span className="text-slate-500">{biLabel(displayLang, 'Class Enrolment', 'Effectif de classe')}</span>
              <span className="font-medium text-slate-900 tabular-nums">{summary.classSize}</span>

              <span className="text-slate-500">{biLabel(displayLang, 'Version / Status', 'Version / Statut')}</span>
              <span className="font-medium text-slate-900 tabular-nums">
                v{packet.versionNumber} · {packet.workflowStatus}
              </span>
            </div>
          </div>
        </div>

        {/* Performance Snapshot Box */}
        <div className="mt-5 grid grid-cols-4 gap-3 border border-slate-200 p-4 bg-slate-50">
          <div>
            <p className="text-[10px] uppercase text-slate-500 font-semibold">{labels.averageLabel}</p>
            <p className="font-display text-lg font-bold tabular-nums" style={{ color: bannerColor }}>
              {summary.weightedAverage.toFixed(2)} / {packet.gradingScale.maxScore}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-slate-500 font-semibold">{labels.rankLabel}</p>
            <p className="font-display text-lg font-bold text-slate-900 tabular-nums">
              {summary.classRank ? `${summary.classRank} / ${summary.classSize}` : '—'}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-slate-500 font-semibold">
              {biLabel(displayLang, 'Grade / Competency', 'Mention / Compétence')}
            </p>
            <p className="font-display text-lg font-bold text-slate-900 tabular-nums">
              {summary.overallGradeLetter} ({summary.overallCompetencyCode})
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-slate-500 font-semibold">
              {biLabel(displayLang, 'Total Coef', 'Total Coef')}
            </p>
            <p className="font-display text-lg font-bold text-slate-900 tabular-nums">
              {summary.totalCoefficient.toFixed(1)}
            </p>
          </div>
        </div>
      </div>

      {/* Bottom QR Verification & Bilingual Footer */}
      <div className="pt-5 border-t border-slate-300 flex items-end justify-between gap-4">
        <div className="text-[10px] text-slate-600 space-y-1 max-w-lg">
          <p className="font-semibold text-slate-800">
            {school.name} {school.city ? `— ${school.city}` : ''} {school.country ? `(${school.country})` : ''}
          </p>
          <p>
            {[school.address, school.postalAddress, school.phone, school.email, school.website]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="font-mono text-[10px] text-slate-700">
            {biLabel(displayLang, 'Verification Code', 'Code de vérification')}:{' '}
            <strong>{packet.verificationCode || 'PENDING-PUBLICATION'}</strong>
          </p>
          {(template.footerNoteEn || template.footerNoteFr) && (
            <p className="italic text-[9px] text-slate-500">
              {biLabel(displayLang, template.footerNoteEn, template.footerNoteFr)}
            </p>
          )}
        </div>

        {qrDataUrl && (
          <div className="flex flex-col items-center border border-slate-200 p-1.5 bg-white shrink-0">
            <img src={qrDataUrl} alt="Report Card Verification QR" className="w-20 h-20 object-contain" />
            <span className="font-mono text-[8px] text-slate-600 mt-0.5">{packet.verificationCode}</span>
          </div>
        )}
      </div>
    </section>
  );
}
