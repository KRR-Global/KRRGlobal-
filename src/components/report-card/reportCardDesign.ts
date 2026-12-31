import type { ReportCardPacket } from '../../types';

export type ClientReportCardDesignProfile =
  | 'NURSERY'
  | 'PRIMARY'
  | 'SECONDARY_TECHNICAL'
  | 'SECONDARY_GENERAL';

export interface ResolvedReportCardTheme {
  profile: ClientReportCardDesignProfile;
  bannerColor: string;
  accentColor: string;
  secondaryAccentHex: string;
  surfaceBgHex: string;
  borderHex: string;
  badgeBgHex: string;
  bannerSubtextHex: string;
  headerTagEn: string;
  headerTagFr: string;
  titleEn: string;
  titleFr: string;
  subtitleEn: string;
  subtitleFr: string;
  isGolden: boolean;
  isNursery: boolean;
  isPrimary: boolean;
  frameClass: string;
}

const CLIENT_THEMES: Record<ClientReportCardDesignProfile, Omit<ResolvedReportCardTheme, 'isGolden' | 'isNursery' | 'isPrimary' | 'frameClass'>> = {
  NURSERY: {
    profile: 'NURSERY',
    bannerColor: '#0F766E',
    accentColor: '#D97706',
    secondaryAccentHex: '#14B8A6',
    surfaceBgHex: '#F0FDFA',
    borderHex: '#5EEAD4',
    badgeBgHex: '#FEF3C7',
    bannerSubtextHex: '#FEF08A',
    headerTagEn: 'Early Years & Developmental Progress Booklet',
    headerTagFr: 'Livret de Développement — Enseignement Maternel',
    titleEn: 'NURSERY PROGRESS & DEVELOPMENT REPORT CARD',
    titleFr: 'LIVRET DE PROGRESSION ET D’ÉVEIL — MATERNELLE',
    subtitleEn: 'Holistic Early Childhood Milestones & Observations',
    subtitleFr: 'Acquis de la Petite Enfance & Observations Pédagogiques',
  },
  PRIMARY: {
    profile: 'PRIMARY',
    bannerColor: '#0369A1',
    accentColor: '#C2410C',
    secondaryAccentHex: '#0EA5E9',
    surfaceBgHex: '#F0F9FF',
    borderHex: '#7DD3FC',
    badgeBgHex: '#FFEDD5',
    bannerSubtextHex: '#BAE6FD',
    headerTagEn: 'Primary Education Academic Report Card',
    headerTagFr: 'Bulletin Scolaire de l’Enseignement Primaire',
    titleEn: 'PRIMARY SCHOOL ACADEMIC REPORT CARD',
    titleFr: 'BULLETIN SCOLAIRE OFFICIEL — PRIMAIRE',
    subtitleEn: 'Foundational Literacy, Numeracy & Competencies',
    subtitleFr: 'Apprentissages Fondamentaux & Compétences du Primaire',
  },
  SECONDARY_TECHNICAL: {
    profile: 'SECONDARY_TECHNICAL',
    bannerColor: '#854D0E',
    accentColor: '#B45309',
    secondaryAccentHex: '#D4AF37',
    surfaceBgHex: '#FFFBEB',
    borderHex: '#D97706',
    badgeBgHex: '#FEF3C7',
    bannerSubtextHex: '#FDE68A',
    headerTagEn: 'Technical & Vocational Education — Golden Edition',
    headerTagFr: 'Enseignement Secondaire Technique — Édition Dorée',
    titleEn: 'TECHNICAL & VOCATIONAL REPORT CARD',
    titleFr: 'BULLETIN DE L’ENSEIGNEMENT TECHNIQUE & PROFESSIONNEL',
    subtitleEn: 'Academic Mastery, Workshop Practicals & Trade Competencies',
    subtitleFr: 'Maîtrise Académique, Travaux Pratiques & Compétences Métier',
  },
  SECONDARY_GENERAL: {
    profile: 'SECONDARY_GENERAL',
    bannerColor: '#0F2942',
    accentColor: '#15803D',
    secondaryAccentHex: '#1D4ED8',
    surfaceBgHex: '#F8FAFC',
    borderHex: '#94A3B8',
    badgeBgHex: '#EFF6FF',
    bannerSubtextHex: '#E2E8F0',
    headerTagEn: 'General Secondary Education Academic Transcript',
    headerTagFr: 'Bulletin de l’Enseignement Secondaire Général',
    titleEn: 'GENERAL SECONDARY REPORT CARD',
    titleFr: 'BULLETIN SCOLAIRE — SECONDAIRE GÉNÉRAL',
    subtitleEn: 'Academic Evaluation, Class Ranking & Council Decision',
    subtitleFr: 'Évaluation Académique, Rang de Classe & Décision du Conseil',
  },
};

export function resolvePacketTheme(packet: ReportCardPacket): ResolvedReportCardTheme {
  const fromPacket = packet.designTheme;
  const hay = `${packet.student.className || ''} ${packet.student.academicSection || ''} ${packet.student.tradeOrStreamLabel || ''} ${packet.student.pathwayType || ''}`.toLowerCase();

  let profile: ClientReportCardDesignProfile =
    fromPacket?.profile || packet.designProfile || 'SECONDARY_GENERAL';

  if (!fromPacket?.profile && !packet.designProfile) {
    if (/\b(nursery|pre-?nursery|maternelle|kinder|kg\s*\d?|petite section|moyenne section|grande section)\b/i.test(hay)) {
      profile = 'NURSERY';
    } else if (/\b(primary|primaire|class\s*[1-6]|grade\s*[1-6]|sil\b|cp\b|ce[12]\b|cm[12]\b)\b/i.test(hay)) {
      profile = 'PRIMARY';
    } else if (
      packet.student.pathwayType?.toUpperCase() === 'TECHNICAL' ||
      /\b(technical|technique|vocational|cap\b|bep\b|bt\b|bac\s*tech|workshop|atelier|industrial|commercial|f[1-4]\b|esf\b|stt\b)\b/i.test(hay)
    ) {
      profile = 'SECONDARY_TECHNICAL';
    }
  }

  const base = fromPacket || CLIENT_THEMES[profile];
  const isGolden = profile === 'SECONDARY_TECHNICAL';
  const isNursery = profile === 'NURSERY';
  const isPrimary = profile === 'PRIMARY';

  return {
    profile,
    bannerColor: packet.template.bannerColor || base.bannerColor,
    accentColor: packet.template.accentColor || base.accentColor,
    secondaryAccentHex: base.secondaryAccentHex,
    surfaceBgHex: base.surfaceBgHex,
    borderHex: base.borderHex,
    badgeBgHex: base.badgeBgHex,
    bannerSubtextHex: base.bannerSubtextHex,
    headerTagEn: base.headerTagEn,
    headerTagFr: base.headerTagFr,
    titleEn: base.titleEn,
    titleFr: base.titleFr,
    subtitleEn: base.subtitleEn,
    subtitleFr: base.subtitleFr,
    isGolden,
    isNursery,
    isPrimary,
    frameClass: isGolden
      ? 'ring-2 ring-inset ring-amber-400/90'
      : isNursery
        ? 'rounded-2xl'
        : isPrimary
          ? 'rounded-lg'
          : '',
  };
}
