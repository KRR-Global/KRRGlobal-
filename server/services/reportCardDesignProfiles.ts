export type ReportCardDesignProfile =
  | 'NURSERY'
  | 'PRIMARY'
  | 'SECONDARY_TECHNICAL'
  | 'SECONDARY_GENERAL';

export interface ReportCardDesignTheme {
  profile: ReportCardDesignProfile;
  templateCode: string;
  templateName: string;
  bannerColor: string;
  accentColor: string;
  secondaryAccentHex: string;
  surfaceBgHex: string;
  borderHex: string;
  badgeBgHex: string;
  bannerSubtextHex: string;
  headerBorderStyle: 'solid' | 'double' | 'rounded';
  headerTagEn: string;
  headerTagFr: string;
  titleEn: string;
  titleFr: string;
  subtitleEn: string;
  subtitleFr: string;
  isGolden: boolean;
}

export const REPORT_CARD_DESIGN_THEMES: Record<ReportCardDesignProfile, ReportCardDesignTheme> = {
  NURSERY: {
    profile: 'NURSERY',
    templateCode: 'NURSERY_A4',
    templateName: 'Nursery Early Years Booklet (Botanical Teal & Honey)',
    bannerColor: '#0F766E',
    accentColor: '#D97706',
    secondaryAccentHex: '#14B8A6',
    surfaceBgHex: '#F0FDFA',
    borderHex: '#5EEAD4',
    badgeBgHex: '#FEF3C7',
    bannerSubtextHex: '#FEF08A',
    headerBorderStyle: 'rounded',
    headerTagEn: 'Early Years & Developmental Progress Booklet',
    headerTagFr: 'Livret de Développement — Enseignement Maternel',
    titleEn: 'NURSERY PROGRESS & DEVELOPMENT REPORT CARD',
    titleFr: 'LIVRET DE PROGRESSION ET D’ÉVEIL — MATERNELLE',
    subtitleEn: 'Holistic Early Childhood Milestones & Observations',
    subtitleFr: 'Acquis de la Petite Enfance & Observations Pédagogiques',
    isGolden: false,
  },
  PRIMARY: {
    profile: 'PRIMARY',
    templateCode: 'PRIMARY_A4',
    templateName: 'Primary School Report Card (Royal Sky & Terracotta)',
    bannerColor: '#0369A1',
    accentColor: '#C2410C',
    secondaryAccentHex: '#0EA5E9',
    surfaceBgHex: '#F0F9FF',
    borderHex: '#7DD3FC',
    badgeBgHex: '#FFEDD5',
    bannerSubtextHex: '#BAE6FD',
    headerBorderStyle: 'solid',
    headerTagEn: 'Primary Education Academic Report Card',
    headerTagFr: 'Bulletin Scolaire de l’Enseignement Primaire',
    titleEn: 'PRIMARY SCHOOL ACADEMIC REPORT CARD',
    titleFr: 'BULLETIN SCOLAIRE OFFICIEL — PRIMAIRE',
    subtitleEn: 'Foundational Literacy, Numeracy & Competencies',
    subtitleFr: 'Apprentissages Fondamentaux & Compétences du Primaire',
    isGolden: false,
  },
  SECONDARY_TECHNICAL: {
    profile: 'SECONDARY_TECHNICAL',
    templateCode: 'SECONDARY_TECHNICAL_A4',
    templateName: 'Secondary Technical Report Card (Prestige Golden Edition)',
    bannerColor: '#854D0E',
    accentColor: '#B45309',
    secondaryAccentHex: '#D4AF37',
    surfaceBgHex: '#FFFBEB',
    borderHex: '#D97706',
    badgeBgHex: '#FEF3C7',
    bannerSubtextHex: '#FDE68A',
    headerBorderStyle: 'double',
    headerTagEn: 'Technical & Vocational Secondary Education — Golden Edition',
    headerTagFr: 'Enseignement Secondaire Technique et Professionnel — Édition Dorée',
    titleEn: 'TECHNICAL & VOCATIONAL REPORT CARD',
    titleFr: 'BULLETIN DE L’ENSEIGNEMENT TECHNIQUE & PROFESSIONNEL',
    subtitleEn: 'Academic Mastery, Workshop Practicals & Trade Competencies',
    subtitleFr: 'Maîtrise Académique, Travaux Pratiques d’Atelier & Compétences Métier',
    isGolden: true,
  },
  SECONDARY_GENERAL: {
    profile: 'SECONDARY_GENERAL',
    templateCode: 'STANDARD_A4',
    templateName: 'Secondary General Report Card (Executive Navy & Forest)',
    bannerColor: '#0F2942',
    accentColor: '#15803D',
    secondaryAccentHex: '#1D4ED8',
    surfaceBgHex: '#F8FAFC',
    borderHex: '#94A3B8',
    badgeBgHex: '#EFF6FF',
    bannerSubtextHex: '#E2E8F0',
    headerBorderStyle: 'solid',
    headerTagEn: 'General Secondary Education Academic Transcript',
    headerTagFr: 'Bulletin de l’Enseignement Secondaire Général',
    titleEn: 'GENERAL SECONDARY REPORT CARD',
    titleFr: 'BULLETIN SCOLAIRE — SECONDAIRE GÉNÉRAL',
    subtitleEn: 'Academic Evaluation, Class Ranking & Council Decision',
    subtitleFr: 'Évaluation Académique, Rang de Classe & Décision du Conseil',
    isGolden: false,
  },
};

export function resolveReportCardDesignProfile(input: {
  educationLevelCode?: string | null;
  pathwayType?: string | null;
  className?: string | null;
  academicSection?: string | null;
  tradeId?: number | null;
  tradeOrStreamLabel?: string | null;
}): ReportCardDesignProfile {
  const level = String(input.educationLevelCode || '').trim().toUpperCase();
  const pathway = String(input.pathwayType || '').trim().toUpperCase();
  const clsHay = `${input.className || ''} ${input.academicSection || ''} ${input.tradeOrStreamLabel || ''}`.toLowerCase();

  if (
    level === 'NURSERY' ||
    /\b(nursery|pre-?nursery|maternelle|kinder|kg\s*\d?|petite section|moyenne section|grande section)\b/i.test(clsHay)
  ) {
    return 'NURSERY';
  }

  if (
    level === 'PRIMARY' ||
    /\b(primary|primaire|class\s*[1-6]|grade\s*[1-6]|sil\b|cp\b|ce[12]\b|cm[12]\b)\b/i.test(clsHay)
  ) {
    return 'PRIMARY';
  }

  if (
    pathway === 'TECHNICAL' ||
    pathway === 'VOCATIONAL' ||
    (input.tradeId !== undefined && input.tradeId !== null && Number(input.tradeId) > 0) ||
    /\b(technical|technique|vocational|cap\b|bep\b|bt\b|bac\s*tech|lyc[ée]e\s*tech|workshop|atelier|industrial|commercial|f[1-4]\b|esf\b|stt\b|cg\b|acc\b|elec|auto|plumb|carpentry|masonry|bc\b)\b/i.test(
      clsHay
    )
  ) {
    return 'SECONDARY_TECHNICAL';
  }

  return 'SECONDARY_GENERAL';
}

export function getDesignTheme(profile?: string | null): ReportCardDesignTheme {
  const key = String(profile || 'SECONDARY_GENERAL').toUpperCase() as ReportCardDesignProfile;
  return REPORT_CARD_DESIGN_THEMES[key] || REPORT_CARD_DESIGN_THEMES.SECONDARY_GENERAL;
}
