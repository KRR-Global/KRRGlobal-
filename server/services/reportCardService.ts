import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { BRANDING_DIR, db, DOCUMENTS_DIR, logAudit, SIGNATURES_DIR } from '../db.ts';
import {
  getSchoolCurrencyConfig,
  resolveStudentReportLanguage,
} from './currencyAndI18nService.ts';
import { seedSchoolReportCardDefaults } from './reportCardDefaults.ts';
import {
  getDesignTheme,
  resolveReportCardDesignProfile,
  type ReportCardDesignProfile,
  type ReportCardDesignTheme,
} from './reportCardDesignProfiles.ts';
import { generateMultiPageReportCardDocx } from './reportCardDocxService.ts';
import { getOrInitScannerConfig } from './reportCardScannerService.ts';
import { readLegacyOrCloudBuffer, uploadCloudObject } from './storageService.ts';

export class ReportCardValidationError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ReportCardValidationError';
  }
}

export class ReportCardNotPublishedError extends Error {
  statusCode = 403;
  constructor(message = 'This report card has not been published yet.') {
    super(message);
    this.name = 'ReportCardNotPublishedError';
  }
}

export interface GradingBandInput {
  id?: number;
  minScore: number;
  maxScore: number;
  minInclusive: boolean;
  maxInclusive: boolean;
  gradeLetter: string;
  gpaPoints: number;
  remarkEn: string;
  remarkFr: string;
  descriptionEn?: string;
  descriptionFr?: string;
  isPassing: boolean;
  colorHex?: string;
  sortOrder?: number;
}

export interface CompetencyRemarkDTO {
  id?: number;
  code: string;
  labelEn: string;
  labelFr: string;
  descriptionEn: string;
  descriptionFr: string;
  minScore: number;
  maxScore: number;
  sortOrder: number;
}

export interface PerformanceLevelDTO {
  id?: number;
  levelKey: string;
  titleEn: string;
  titleFr: string;
  summaryEn: string;
  summaryFr: string;
  minScore: number;
  maxScore: number;
  sortOrder: number;
}

export interface CommentBankItemDTO {
  id: number;
  categoryId: number;
  code: string;
  commentEn: string;
  commentFr: string;
  tag: string;
  minScore: number | null;
  maxScore: number | null;
  isPositive: boolean;
}

export interface CommentCategoryDTO {
  id: number;
  code: string;
  titleEn: string;
  titleFr: string;
  descriptionEn: string;
  descriptionFr: string;
  headerColor: string;
  sortOrder: number;
  items: CommentBankItemDTO[];
}

export interface CoverBlock {
  id: string;
  label: string;
  kind: 'header' | 'banner' | 'title' | 'badge' | 'student_card' | 'footer' | 'photos' | 'text' | 'contact' | 'logo';
  visible: boolean;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  lockAspect?: boolean;
  align?: 'left' | 'center' | 'right';
  fit?: 'cover' | 'contain';
  fontSizePt?: number;
  fontWeight?: 'normal' | 'bold';
  colorHex?: string;
  bgHex?: string;
  customTextEn?: string;
  customTextFr?: string;
}

export interface CoverPageLayout {
  backgroundHex: string;
  borderHex: string;
  borderWidthPt: number;
  marginMm: number;
  paddingMm: number;
  blocks: CoverBlock[];
  photoCaptions?: Record<string, string>;
}

export interface CoverLayoutConfig {
  front: CoverPageLayout;
  back: CoverPageLayout;
}

export const DEFAULT_COVER_LAYOUT: CoverLayoutConfig = {
  front: {
    backgroundHex: '#FFFFFF',
    borderHex: '#0F2942',
    borderWidthPt: 1.5,
    marginMm: 12,
    paddingMm: 6,
    blocks: [
      { id: 'ministry_header', label: 'Ministry Header', kind: 'header', visible: true, xPct: 5, yPct: 4, wPct: 90, hPct: 10, align: 'center', fontSizePt: 8, fontWeight: 'bold', colorHex: '#0F172A' },
      { id: 'school_banner', label: 'School Banner & Logo', kind: 'banner', visible: true, xPct: 5, yPct: 15, wPct: 90, hPct: 11, align: 'center', fontSizePt: 15, fontWeight: 'bold', colorHex: '#FFFFFF', bgHex: '#0F2942' },
      { id: 'report_title', label: 'Report Card Title', kind: 'title', visible: true, xPct: 8, yPct: 28, wPct: 84, hPct: 8, align: 'center', fontSizePt: 18, fontWeight: 'bold', colorHex: '#0F2942' },
      { id: 'class_badge', label: 'Class Emblem', kind: 'badge', visible: true, xPct: 36, yPct: 38, wPct: 28, hPct: 11, lockAspect: true, align: 'center', fontSizePt: 14, fontWeight: 'bold', colorHex: '#0F2942' },
      { id: 'student_card', label: 'Student Identification Card', kind: 'student_card', visible: true, xPct: 5, yPct: 52, wPct: 90, hPct: 29, align: 'left', fontSizePt: 9, fontWeight: 'normal', colorHex: '#0F172A', bgHex: '#F8FAFC' },
      { id: 'cover_footer', label: 'QR Verification Footer', kind: 'footer', visible: true, xPct: 5, yPct: 85, wPct: 90, hPct: 10, align: 'left', fontSizePt: 8, fontWeight: 'normal', colorHex: '#475569', bgHex: '#F8FAFC' },
    ],
  },
  back: {
    backgroundHex: '#FFFFFF',
    borderHex: '#0F2942',
    borderWidthPt: 1.5,
    marginMm: 12,
    paddingMm: 6,
    photoCaptions: {
      CAMPUS_PHOTO: 'Main Campus',
      LAB_PHOTO: 'Science & Computing Lab',
      CAMPUS_PHOTO_2: 'Academic Block II',
      TRADE_PHOTO: 'Technical & Vocational Showcase',
      WORKSHOP_PHOTO: 'Practical Workshop',
    },
    blocks: [
      { id: 'back_logo', label: 'Institution Emblem', kind: 'logo', visible: true, xPct: 42, yPct: 5, wPct: 16, hPct: 10, lockAspect: true, align: 'center', fit: 'contain' },
      { id: 'back_headline', label: 'Back Cover Headline', kind: 'title', visible: true, xPct: 8, yPct: 17, wPct: 84, hPct: 9, align: 'center', fontSizePt: 15, fontWeight: 'bold', colorHex: '#0F2942' },
      { id: 'back_body', label: 'Institution Overview & Programmes', kind: 'text', visible: true, xPct: 6, yPct: 28, wPct: 88, hPct: 26, align: 'left', fontSizePt: 9, fontWeight: 'normal', colorHex: '#1E293B', bgHex: '#F8FAFC' },
      { id: 'school_photos', label: 'Campus & Workshop Gallery', kind: 'photos', visible: true, xPct: 6, yPct: 56, wPct: 88, hPct: 23, align: 'center', fit: 'cover' },
      { id: 'back_contact', label: 'Contact & Verification Strip', kind: 'contact', visible: true, xPct: 6, yPct: 82, wPct: 88, hPct: 13, align: 'left', fontSizePt: 9, fontWeight: 'normal', colorHex: '#FFFFFF', bgHex: '#0F2942' },
    ],
  },
};

function sanitizeHex(raw: unknown, fallback: string): string {
  const s = String(raw || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(s) ? s.toUpperCase() : fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function normalizeCoverLayout(raw: unknown, bannerColor = '#0F2942', accentColor = '#15803D'): CoverLayoutConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<CoverLayoutConfig>;
  const normalizeSide = (sideRaw: Partial<CoverPageLayout> | undefined, def: CoverPageLayout): CoverPageLayout => {
    const rawBlocks = Array.isArray(sideRaw?.blocks) ? sideRaw!.blocks : [];
    const byId = new Map(rawBlocks.filter((b) => b && b.id).map((b) => [b.id, b]));
    const blocks = def.blocks.map((db) => {
      const ov = byId.get(db.id);
      if (!ov) {
        return {
          ...db,
          ...(db.id === 'school_banner' || db.id === 'back_contact' ? { bgHex: sanitizeHex(bannerColor, db.bgHex || '#0F2942') } : {}),
          ...(db.id === 'report_title' || db.id === 'back_headline' || db.id === 'class_badge'
            ? { colorHex: sanitizeHex(bannerColor, db.colorHex || '#0F2942') }
            : {}),
        };
      }
      const xPct = clampNum(ov.xPct, 0, 90, db.xPct);
      const yPct = clampNum(ov.yPct, 0, 90, db.yPct);
      const wPct = clampNum(ov.wPct, 10, 100 - xPct, db.wPct);
      const hPct = clampNum(ov.hPct, 4, 100 - yPct, db.hPct);
      return {
        ...db,
        visible: ov.visible !== undefined ? Boolean(ov.visible) : db.visible,
        xPct,
        yPct,
        wPct,
        hPct,
        lockAspect: ov.lockAspect !== undefined ? Boolean(ov.lockAspect) : db.lockAspect,
        align: ov.align === 'left' || ov.align === 'center' || ov.align === 'right' ? ov.align : db.align,
        fit: ov.fit === 'cover' || ov.fit === 'contain' ? ov.fit : db.fit,
        fontSizePt: clampNum(ov.fontSizePt, 6, 32, db.fontSizePt || 10),
        fontWeight: ov.fontWeight === 'bold' || ov.fontWeight === 'normal' ? ov.fontWeight : db.fontWeight,
        colorHex: ov.colorHex ? sanitizeHex(ov.colorHex, db.colorHex || '#0F172A') : db.colorHex,
        bgHex: ov.bgHex ? sanitizeHex(ov.bgHex, db.bgHex || '#FFFFFF') : db.bgHex,
        customTextEn: typeof ov.customTextEn === 'string' ? ov.customTextEn.slice(0, 300) : db.customTextEn,
        customTextFr: typeof ov.customTextFr === 'string' ? ov.customTextFr.slice(0, 300) : db.customTextFr,
      };
    });

    const captions: Record<string, string> = { ...(def.photoCaptions || {}) };
    if (sideRaw?.photoCaptions && typeof sideRaw.photoCaptions === 'object') {
      for (const [k, v] of Object.entries(sideRaw.photoCaptions)) {
        if (typeof v === 'string') captions[k] = v.slice(0, 120);
      }
    }

    return {
      backgroundHex: sanitizeHex(sideRaw?.backgroundHex, def.backgroundHex),
      borderHex: sanitizeHex(sideRaw?.borderHex, sanitizeHex(bannerColor, accentColor)),
      borderWidthPt: clampNum(sideRaw?.borderWidthPt, 0, 6, def.borderWidthPt),
      marginMm: clampNum(sideRaw?.marginMm, 6, 28, def.marginMm),
      paddingMm: clampNum(sideRaw?.paddingMm, 0, 20, def.paddingMm),
      blocks,
      ...(Object.keys(captions).length > 0 ? { photoCaptions: captions } : {}),
    };
  };

  return {
    front: normalizeSide(src.front, DEFAULT_COVER_LAYOUT.front),
    back: normalizeSide(src.back, DEFAULT_COVER_LAYOUT.back),
  };
}

export interface ReportCardTemplateDTO {
  id: number;
  name: string;
  templateCode: string;
  headerStyle: string;
  bannerColor: string;
  accentColor: string;
  ministryNameEn: string;
  ministryNameFr: string;
  regionalDelegationEn: string;
  regionalDelegationFr: string;
  divisionalDelegationEn: string;
  divisionalDelegationFr: string;
  schoolMottoEn: string;
  schoolMottoFr: string;
  pageOrder: string[];
  includeFrontCover: boolean;
  includeGradingReference: boolean;
  includeCommentBank: boolean;
  includeConductSection: boolean;
  includeBackCover: boolean;
  backCoverHeadlineEn: string;
  backCoverHeadlineFr: string;
  backCoverBodyEn: string;
  backCoverBodyFr: string;
  backCoverProgrammes: string[];
  footerNoteEn: string;
  footerNoteFr: string;
  coverLayout: CoverLayoutConfig;
  versionNumber: number;
}

export interface ReportCardSubjectRowDTO {
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  subjectNameEn: string;
  subjectNameFr: string;
  enrolmentType: string;
  coefficient: number;
  caScore: number;
  classTestScore: number;
  assignmentScore: number;
  practicalScore: number;
  examScore: number;
  totalScore: number;
  maxScore: number;
  percentage: number;
  weightedScore: number;
  gradeLetter: string;
  remarkEn: string;
  remarkFr: string;
  remarks: string;
  competencyCode: string;
  competencyLabelEn: string;
  competencyLabelFr: string;
  colorHex: string;
  isPassing: boolean;
  classMinScore: number | null;
  classMaxScore: number | null;
  classAvgScore: number | null;
  subjectRank: number | null;
  submissionStatus: string;
  hasPractical: boolean;
  hasResult: boolean;
}

export interface BrandingAssetSlot {
  id: number;
  assetType: string;
  url: string;
  storedFilename: string;
  mimeType: string;
  originalFilename: string;
}

export interface SignatureSlotDTO {
  id: number;
  adminUserId: number;
  fullName: string;
  designation: string;
  version: number;
  signatureDate: string;
  storedFilename: string;
  imageUrl: string;
}

export interface ReportCardVersionSummaryDTO {
  id: number;
  versionNumber: number;
  workflowStatus: string;
  amendmentReason: string;
  verificationCode: string;
  weightedAverage: number;
  createdAt: string;
  hasPdf: boolean;
  hasDocx: boolean;
}

export interface ReportCardPacket {
  recordId: number | null;
  versionNumber: number;
  workflowStatus: string;
  amendmentReason: string;
  returnReason: string;
  verificationCode: string;
  verificationStatus: string;
  qrPayload: string;
  snapshotHash: string;
  documentSha256: string;
  publishedAt: string | null;
  term: string;
  academicYearId: number | null;
  academicYearName: string;
  languageMode: 'en' | 'fr' | 'bilingual';
  terminologyMode: 'anglophone' | 'francophone' | 'bilingual';
  designProfile?: ReportCardDesignProfile;
  designTheme?: ReportCardDesignTheme;
  nurseryAssessments?: Array<{
    areaNameEn: string;
    areaNameFr: string;
    category: string;
    indicatorCode: string;
    indicatorLabelEn: string;
    indicatorLabelFr: string;
    colorHex: string;
    teacherComment: string;
  }>;
  currency: {
    code: string;
    symbol: string;
    precision: number;
    locale: string;
  };
  school: {
    id: number;
    name: string;
    shortName: string;
    slogan: string;
    country: string;
    city: string;
    region: string;
    division: string;
    address: string;
    postalAddress: string;
    phone: string;
    email: string;
    website: string;
    registrationNumber: string;
    authorizationRef: string;
    authorizedSignatoryName: string;
    authorizedSignatoryTitle: string;
    issuerDeclaration: string;
  };
  student: {
    id: number;
    fullName: string;
    studentRegNo: string;
    dateOfBirth: string;
    placeOfBirth: string;
    gender: string;
    nationality: string;
    classId: number | null;
    className: string;
    classBadgeLabel: string;
    academicSection: string;
    educationSystem: string;
    pathwayType: string;
    tradeOrStreamLabel: string;
    parentName: string;
    parentPhone: string;
    guardianPhone: string;
    parentEmail: string;
    photoDocumentId: number | null;
    photoDownloadUrl: string | null;
  };
  summary: {
    subjectCount: number;
    totalCoefficient: number;
    totalWeightedScore: number;
    weightedAverage: number;
    annualAverage: number | null;
    overallGradeLetter: string;
    overallRemarkEn: string;
    overallRemarkFr: string;
    overallCompetencyCode: string;
    classRank: number | null;
    classSize: number;
    classAverage: number | null;
    classHighestAvg: number | null;
    classLowestAvg: number | null;
  };
  conduct: {
    unjustifiedAbsences: number;
    justifiedAbsences: number;
    lateArrivals: number;
    suspensions: number;
    detentionHours: number;
    conductRating: string;
    conductCommentEn: string;
    conductCommentFr: string;
    classTeacherComment: string;
    principalComment: string;
    councilDecision: string;
  };
  subjects: ReportCardSubjectRowDTO[];
  gradingScale: {
    id: number | null;
    nameEn: string;
    nameFr: string;
    maxScore: number;
    passingScore: number;
    bands: GradingBandInput[];
  };
  competencyRemarks: CompetencyRemarkDTO[];
  performanceLevels: PerformanceLevelDTO[];
  commentCategories: CommentCategoryDTO[];
  template: ReportCardTemplateDTO;
  brandingAssets: Record<string, BrandingAssetSlot>;
  signatures: SignatureSlotDTO[];
  versions: ReportCardVersionSummaryDTO[];
}

export function pdfSafeText(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/œ/g, 'oe')
    .replace(/Œ/g, 'OE')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[—–]/g, '-')
    .replace(/[\u202f\u00a0]/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

export function validateGradingBands(
  bands: GradingBandInput[],
  scaleMaxScore: number,
  requireBilingual = false
): GradingBandInput[] {
  if (!Array.isArray(bands) || bands.length === 0) {
    throw new ReportCardValidationError('At least one grading band is required.');
  }
  const maxAllowed = Number(scaleMaxScore) > 0 ? Number(scaleMaxScore) : 20;

  const normalized = bands.map((b, idx) => {
    const minScore = Number(b.minScore);
    const maxScore = Number(b.maxScore);
    const minInclusive = Boolean(b.minInclusive ?? true);
    const maxInclusive = Boolean(b.maxInclusive ?? false);
    const gradeLetter = String(b.gradeLetter || '').trim();
    const remarkEn = String(b.remarkEn || '').trim();
    const remarkFr = String(b.remarkFr || '').trim();

    if (!Number.isFinite(minScore) || !Number.isFinite(maxScore)) {
      throw new ReportCardValidationError(`Band #${idx + 1} has invalid numeric bounds.`);
    }
    if (minScore < 0 || maxScore > maxAllowed) {
      throw new ReportCardValidationError(
        `Band ${gradeLetter || `#${idx + 1}`} must stay between 0 and ${maxAllowed}.`
      );
    }
    if (minScore > maxScore || (minScore === maxScore && !(minInclusive && maxInclusive))) {
      throw new ReportCardValidationError(
        `Band ${gradeLetter || `#${idx + 1}`} has an empty or inverted range (${minScore} to ${maxScore}).`
      );
    }
    if (!gradeLetter) {
      throw new ReportCardValidationError(`Band #${idx + 1} requires a grade letter.`);
    }
    if (!remarkEn || (requireBilingual && !remarkFr)) {
      throw new ReportCardValidationError(
        `Band ${gradeLetter} requires ${requireBilingual ? 'both English and French remarks' : 'an English remark'}.`
      );
    }

    return {
      ...b,
      minScore,
      maxScore,
      minInclusive,
      maxInclusive,
      gradeLetter,
      gpaPoints: Number.isFinite(Number(b.gpaPoints)) ? Number(b.gpaPoints) : 0,
      remarkEn,
      remarkFr: remarkFr || remarkEn,
      descriptionEn: String(b.descriptionEn || '').trim(),
      descriptionFr: String(b.descriptionFr || '').trim(),
      isPassing: Boolean(b.isPassing),
      colorHex: String(b.colorHex || '#15803D').trim() || '#15803D',
      sortOrder: Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : idx + 1,
    };
  });

  const sorted = [...normalized].sort((a, b) => {
    if (a.minScore !== b.minScore) return a.minScore - b.minScore;
    if (a.minInclusive !== b.minInclusive) return a.minInclusive ? -1 : 1;
    return a.maxScore - b.maxScore;
  });

  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length; j += 1) {
      const a = sorted[i];
      const b = sorted[j];
      const leftVal = Math.max(a.minScore, b.minScore);
      const leftInc =
        a.minScore > b.minScore
          ? a.minInclusive
          : b.minScore > a.minScore
          ? b.minInclusive
          : a.minInclusive && b.minInclusive;

      const rightVal = Math.min(a.maxScore, b.maxScore);
      const rightInc =
        a.maxScore < b.maxScore
          ? a.maxInclusive
          : b.maxScore < a.maxScore
          ? b.maxInclusive
          : a.maxInclusive && b.maxInclusive;

      const overlaps = leftVal < rightVal || (Math.abs(leftVal - rightVal) < 1e-9 && leftInc && rightInc);
      if (overlaps) {
        throw new ReportCardValidationError(
          `Overlapping grading bands detected between "${a.gradeLetter}" (${a.minScore}-${a.maxScore}) and "${b.gradeLetter}" (${b.minScore}-${b.maxScore}).`
        );
      }
    }
  }

  return sorted;
}

export function evaluateScoreWithScale(
  rawScore: number,
  bands: GradingBandInput[],
  competencies: CompetencyRemarkDTO[] = []
): {
  band: GradingBandInput | null;
  competency: CompetencyRemarkDTO | null;
} {
  const score = Number(rawScore) || 0;
  const eps = 1e-9;
  let matchedBand = bands.find((b) => {
    const minOk = b.minInclusive ? score >= b.minScore - eps : score > b.minScore + eps;
    const maxOk = b.maxInclusive ? score <= b.maxScore + eps : score < b.maxScore - eps;
    return minOk && maxOk;
  });

  if (!matchedBand && bands.length > 0) {
    const sortedDesc = [...bands].sort((a, b) => b.maxScore - a.maxScore);
    if (score >= sortedDesc[0].maxScore) matchedBand = sortedDesc[0];
    else matchedBand = sortedDesc[sortedDesc.length - 1];
  }

  let matchedComp = competencies.find(
    (c) => score >= c.minScore - eps && score <= c.maxScore + 0.015
  );
  if (!matchedComp && competencies.length > 0) {
    const sortedComp = [...competencies].sort((a, b) => b.maxScore - a.maxScore);
    matchedComp = score >= sortedComp[0].maxScore ? sortedComp[0] : sortedComp[sortedComp.length - 1];
  }

  return {
    band: matchedBand ?? null,
    competency: matchedComp ?? null,
  };
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  try {
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function computeClassAndAnnualStats(params: {
  schoolId: number;
  studentId: number;
  classId: number | null;
  academicYearId: number | null;
  term: string;
}): Promise<{
  classSize: number;
  classRank: number | null;
  classAverage: number | null;
  classHighestAvg: number | null;
  classLowestAvg: number | null;
  annualAverage: number | null;
  subjectStats: Map<number, { min: number; max: number; avg: number; ranks: Map<number, number> }>;
}> {
  const subjectStats = new Map<number, { min: number; max: number; avg: number; ranks: Map<number, number> }>();
  let classSize = 0;
  let classRank: number | null = null;
  let classAverage: number | null = null;
  let classHighestAvg: number | null = null;
  let classLowestAvg: number | null = null;
  let annualAverage: number | null = null;

  if (params.classId && params.academicYearId) {
    const classStudents = (await db
      .prepare(`SELECT id FROM students WHERE school_id = ? AND class_id = ? AND status = 'ACTIVE'`)
      .all(params.schoolId, params.classId)) as Array<{ id: number }>;
    classSize = classStudents.length;

    const termScores = (await db
      .prepare(
        `SELECT ar.student_id, ar.subject_id, ar.total_score,
                COALESCE(ar.coefficient_snapshot, s.coefficient, 1) AS coef
         FROM academic_results ar
         JOIN subjects s ON s.id = ar.subject_id
         WHERE ar.school_id = ? AND ar.class_id = ? AND ar.academic_year_id = ? AND ar.term = ?`
      )
      .all(params.schoolId, params.classId, params.academicYearId, params.term)) as Array<{
      student_id: number;
      subject_id: number;
      total_score: number;
      coef: number;
    }>;

    const stuTotals = new Map<number, { wSum: number; cSum: number }>();
    const bySubject = new Map<number, Array<{ studentId: number; score: number }>>();

    for (const row of termScores) {
      const sid = Number(row.student_id);
      const subjId = Number(row.subject_id);
      const score = Number(row.total_score || 0);
      const coef = Number(row.coef || 1);

      const prev = stuTotals.get(sid) || { wSum: 0, cSum: 0 };
      prev.wSum += score * coef;
      prev.cSum += coef;
      stuTotals.set(sid, prev);

      const arr = bySubject.get(subjId) || [];
      arr.push({ studentId: sid, score });
      bySubject.set(subjId, arr);
    }

    const averages = Array.from(stuTotals.entries())
      .filter(([, v]) => v.cSum > 0)
      .map(([studentId, v]) => ({
        studentId,
        avg: Number((v.wSum / v.cSum).toFixed(2)),
      }))
      .sort((a, b) => b.avg - a.avg);

    if (averages.length > 0) {
      classHighestAvg = averages[0].avg;
      classLowestAvg = averages[averages.length - 1].avg;
      classAverage = Number(
        (averages.reduce((acc, a) => acc + a.avg, 0) / averages.length).toFixed(2)
      );
      const idx = averages.findIndex((a) => a.studentId === params.studentId);
      if (idx >= 0) {
        // Dense/standard competition ranking for ties
        let rank = idx + 1;
        while (rank > 1 && Math.abs(averages[rank - 2].avg - averages[idx].avg) < 1e-6) {
          rank -= 1;
        }
        classRank = rank;
      }
      if (averages.length > classSize) {
        classSize = averages.length;
      }
    }

    for (const [subjId, list] of bySubject.entries()) {
      const sorted = [...list].sort((a, b) => b.score - a.score);
      const min = sorted[sorted.length - 1].score;
      const max = sorted[0].score;
      const avg = Number((sorted.reduce((s, x) => s + x.score, 0) / sorted.length).toFixed(2));
      const ranks = new Map<number, number>();
      for (let i = 0; i < sorted.length; i += 1) {
        let r = i + 1;
        while (r > 1 && Math.abs(sorted[r - 2].score - sorted[i].score) < 1e-6) {
          r -= 1;
        }
        ranks.set(sorted[i].studentId, r);
      }
      subjectStats.set(subjId, { min, max, avg, ranks });
    }
  }

  if (params.academicYearId) {
    const yearRows = (await db
      .prepare(
        `SELECT ar.term, ar.total_score, COALESCE(ar.coefficient_snapshot, s.coefficient, 1) AS coef
         FROM academic_results ar
         JOIN subjects s ON s.id = ar.subject_id
         WHERE ar.school_id = ? AND ar.student_id = ? AND ar.academic_year_id = ?`
      )
      .all(params.schoolId, params.studentId, params.academicYearId)) as Array<{
      term: string;
      total_score: number;
      coef: number;
    }>;

    const termMap = new Map<string, { w: number; c: number }>();
    for (const r of yearRows) {
      const t = termMap.get(r.term) || { w: 0, c: 0 };
      t.w += Number(r.total_score || 0) * Number(r.coef || 1);
      t.c += Number(r.coef || 1);
      termMap.set(r.term, t);
    }
    const termAvgs = Array.from(termMap.values())
      .filter((v) => v.c > 0)
      .map((v) => v.w / v.c);
    if (termAvgs.length > 0) {
      annualAverage = Number((termAvgs.reduce((s, a) => s + a, 0) / termAvgs.length).toFixed(2));
    }
  }

  return {
    classSize,
    classRank,
    classAverage,
    classHighestAvg,
    classLowestAvg,
    annualAverage,
    subjectStats,
  };
}

export async function loadSchoolGradingAndTemplateConfig(
  schoolId: number,
  educationSystem = 'ALL',
  designProfile?: ReportCardDesignProfile
) {
  await seedSchoolReportCardDefaults(schoolId);

  const scaleRow = (await db
    .prepare(
      `SELECT * FROM grading_scales
       WHERE school_id = ? AND is_active = 1
         AND (education_system = ? OR education_system = 'ALL')
       ORDER BY CASE WHEN education_system = ? THEN 0 ELSE 1 END ASC, is_default DESC, id DESC
       LIMIT 1`
    )
    .get(schoolId, educationSystem || 'ALL', educationSystem || 'ALL')) as Record<string, unknown> | undefined;

  const bandRows = scaleRow
    ? ((await db
        .prepare(`SELECT * FROM grading_scale_bands WHERE scale_id = ? ORDER BY min_score DESC, sort_order ASC`)
        .all(Number(scaleRow.id))) as Array<Record<string, unknown>>)
    : [];

  const bands: GradingBandInput[] = bandRows.map((b) => ({
    id: Number(b.id),
    minScore: Number(b.min_score),
    maxScore: Number(b.max_score),
    minInclusive: Number(b.min_inclusive ?? 1) === 1,
    maxInclusive: Number(b.max_inclusive ?? 0) === 1,
    gradeLetter: String(b.grade_letter),
    gpaPoints: Number(b.gpa_points ?? 0),
    remarkEn: String(b.remark_en),
    remarkFr: String(b.remark_fr),
    descriptionEn: String(b.description_en || ''),
    descriptionFr: String(b.description_fr || ''),
    isPassing: Number(b.is_passing ?? 1) === 1,
    colorHex: String(b.color_hex || '#15803D'),
    sortOrder: Number(b.sort_order ?? 1),
  }));

  const compRows = (await db
    .prepare(`SELECT * FROM competency_remarks WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`)
    .all(schoolId)) as Array<Record<string, unknown>>;

  const competencyRemarks: CompetencyRemarkDTO[] = compRows.map((c) => ({
    id: Number(c.id),
    code: String(c.code),
    labelEn: String(c.label_en),
    labelFr: String(c.label_fr),
    descriptionEn: String(c.description_en || ''),
    descriptionFr: String(c.description_fr || ''),
    minScore: Number(c.min_score),
    maxScore: Number(c.max_score),
    sortOrder: Number(c.sort_order),
  }));

  const perfRows = (await db
    .prepare(`SELECT * FROM performance_level_descriptions WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`)
    .all(schoolId)) as Array<Record<string, unknown>>;

  const performanceLevels: PerformanceLevelDTO[] = perfRows.map((p) => ({
    id: Number(p.id),
    levelKey: String(p.level_key),
    titleEn: String(p.title_en),
    titleFr: String(p.title_fr),
    summaryEn: String(p.summary_en),
    summaryFr: String(p.summary_fr),
    minScore: Number(p.min_score),
    maxScore: Number(p.max_score),
    sortOrder: Number(p.sort_order),
  }));

  const catRows = (await db
    .prepare(`SELECT * FROM teacher_comment_categories WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC`)
    .all(schoolId)) as Array<Record<string, unknown>>;
  const commentRows = (await db
    .prepare(`SELECT * FROM teacher_comment_bank WHERE school_id = ? AND is_active = 1 ORDER BY sort_order ASC, id ASC`)
    .all(schoolId)) as Array<Record<string, unknown>>;

  const commentCategories: CommentCategoryDTO[] = catRows.map((cat) => {
    const cid = Number(cat.id);
    return {
      id: cid,
      code: String(cat.code),
      titleEn: String(cat.title_en),
      titleFr: String(cat.title_fr),
      descriptionEn: String(cat.description_en || ''),
      descriptionFr: String(cat.description_fr || ''),
      headerColor: String(cat.header_color || '#1E3A8A'),
      sortOrder: Number(cat.sort_order),
      items: commentRows
        .filter((i) => Number(i.category_id) === cid)
        .map((i) => ({
          id: Number(i.id),
          categoryId: cid,
          code: String(i.code),
          commentEn: String(i.comment_en),
          commentFr: String(i.comment_fr),
          tag: String(i.tag || ''),
          minScore: i.min_score !== null && i.min_score !== undefined ? Number(i.min_score) : null,
          maxScore: i.max_score !== null && i.max_score !== undefined ? Number(i.max_score) : null,
          isPositive: Number(i.is_positive ?? 1) === 1,
        })),
    };
  });

  const desiredTemplateCode = designProfile ? getDesignTheme(designProfile).templateCode : 'STANDARD_A4';
  const tplRow = ((await db
    .prepare(
      `SELECT * FROM report_card_templates
       WHERE school_id = ? AND is_active = 1
       ORDER BY CASE WHEN template_code = ? THEN 0 WHEN is_default = 1 THEN 1 ELSE 2 END ASC, id DESC
       LIMIT 1`
    )
    .get(schoolId, desiredTemplateCode)) ||
    (await db
      .prepare(`SELECT * FROM report_card_templates WHERE school_id = ? AND is_active = 1 ORDER BY is_default DESC, id DESC LIMIT 1`)
      .get(schoolId))) as Record<string, unknown>;

  const resolvedTheme = designProfile ? getDesignTheme(designProfile) : null;
  const tplCode = String(tplRow.template_code || 'STANDARD_A4');
  const templateBannerColor =
    resolvedTheme && tplCode !== resolvedTheme.templateCode
      ? resolvedTheme.bannerColor
      : String(tplRow.banner_color || resolvedTheme?.bannerColor || '#0F2942');
  const templateAccentColor =
    resolvedTheme && tplCode !== resolvedTheme.templateCode
      ? resolvedTheme.accentColor
      : String(tplRow.accent_color || resolvedTheme?.accentColor || '#15803D');

  const template: ReportCardTemplateDTO = {
    id: Number(tplRow.id),
    name: String(tplRow.name),
    templateCode: tplCode,
    headerStyle: resolvedTheme ? resolvedTheme.profile : String(tplRow.header_style || 'BILINGUAL_INSTITUTIONAL'),
    bannerColor: templateBannerColor,
    accentColor: templateAccentColor,
    ministryNameEn: String(tplRow.ministry_name_en || ''),
    ministryNameFr: String(tplRow.ministry_name_fr || ''),
    regionalDelegationEn: String(tplRow.regional_delegation_en || ''),
    regionalDelegationFr: String(tplRow.regional_delegation_fr || ''),
    divisionalDelegationEn: String(tplRow.divisional_delegation_en || ''),
    divisionalDelegationFr: String(tplRow.divisional_delegation_fr || ''),
    schoolMottoEn: String(tplRow.school_motto_en || ''),
    schoolMottoFr: String(tplRow.school_motto_fr || ''),
    pageOrder: safeParseJson<string[]>(String(tplRow.page_order_json || ''), [
      'front_cover',
      'academic_pages',
      'grading_reference',
      'comment_bank',
      'back_cover',
    ]),
    includeFrontCover: Number(tplRow.include_front_cover ?? 1) === 1,
    includeGradingReference: Number(tplRow.include_grading_reference ?? 1) === 1,
    includeCommentBank: Number(tplRow.include_comment_bank ?? 1) === 1,
    includeConductSection: Number(tplRow.include_conduct_section ?? 1) === 1,
    includeBackCover: Number(tplRow.include_back_cover ?? 1) === 1,
    backCoverHeadlineEn: String(tplRow.back_cover_headline_en || ''),
    backCoverHeadlineFr: String(tplRow.back_cover_headline_fr || ''),
    backCoverBodyEn: String(tplRow.back_cover_body_en || ''),
    backCoverBodyFr: String(tplRow.back_cover_body_fr || ''),
    backCoverProgrammes: safeParseJson<string[]>(String(tplRow.back_cover_programmes_json || ''), []),
    footerNoteEn: String(tplRow.footer_note_en || ''),
    footerNoteFr: String(tplRow.footer_note_fr || ''),
    coverLayout: normalizeCoverLayout(
      safeParseJson<unknown>(String(tplRow.cover_layout_json || ''), null),
      String(tplRow.banner_color || '#0F2942'),
      String(tplRow.accent_color || '#15803D')
    ),
    versionNumber: Number(tplRow.version_number ?? 1),
  };

  return {
    gradingScale: {
      id: scaleRow ? Number(scaleRow.id) : null,
      nameEn: String(scaleRow?.name_en || 'Bilingual Grading Scale'),
      nameFr: String(scaleRow?.name_fr || 'Barème Bilingue'),
      maxScore: Number(scaleRow?.max_score ?? 20),
      passingScore: Number(scaleRow?.passing_score ?? 10),
      bands,
    },
    competencyRemarks,
    performanceLevels,
    commentCategories,
    template,
  };
}

export async function buildStudentReportCardPacket(params: {
  schoolId: number;
  studentId: number;
  term: string;
  actorUser: { id: number; role: string };
  academicYearId?: number | null;
  versionNumber?: number | null;
  requestedLanguageMode?: string | null;
  baseUrl?: string;
}): Promise<ReportCardPacket> {
  const { schoolId, studentId, term, actorUser } = params;
  const student = (await db
    .prepare(
      `SELECT st.*, c.name AS class_name, c.academic_section, c.education_system AS class_edu_system,
              c.pathway_type AS class_pathway_type, c.trade_id AS class_trade_id,
              el.code AS education_level_code,
              ay.name AS academic_year_name,
              tt.code AS trade_code, tt.name_en AS trade_name,
              es.code AS stream_code, es.name_en AS stream_name,
              p.full_name AS parent_name, p.phone AS parent_phone, p.email AS parent_email,
              sc.name AS school_name, sc.short_name AS school_short_name, sc.slogan AS school_slogan,
              sc.country AS school_country, sc.city AS school_city, sc.region AS school_region,
              sc.division AS school_division, sc.address AS school_address, sc.postal_address AS school_postal_address,
              sc.phone AS school_phone, sc.email AS school_email, sc.website AS school_website,
              sc.registration_number AS school_reg_no, sc.authorization_ref AS school_auth_ref,
              sc.authorized_signatory_name, sc.authorized_signatory_title
       FROM students st
       JOIN schools sc ON sc.id = st.school_id
       LEFT JOIN parents p ON p.id = st.parent_id
       LEFT JOIN classes c ON c.id = st.class_id
       LEFT JOIN education_levels el ON el.id = COALESCE(st.education_level_id, c.education_level_id)
       LEFT JOIN academic_years ay ON ay.id = st.academic_year_id
       LEFT JOIN technical_trades tt ON tt.id = COALESCE(st.trade_id, c.trade_id)
       LEFT JOIN education_streams es ON es.id = COALESCE(st.stream_id, c.stream_id)
       WHERE st.id = ? AND st.school_id = ?`
    )
    .get(studentId, schoolId)) as Record<string, unknown> | undefined;

  if (!student) {
    throw new Error('Student not found.');
  }

  const targetYearId = params.academicYearId ?? (student.academic_year_id ? Number(student.academic_year_id) : null);
  const existingRecord = targetYearId
    ? ((await db
        .prepare(
          `SELECT * FROM report_card_records
           WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
        )
        .get(schoolId, studentId, targetYearId, term)) as Record<string, unknown> | undefined)
    : undefined;

  const isParentOrStudent = actorUser.role === 'parent' || actorUser.role === 'student';

  // Fetch version history
  const allVersions = existingRecord
    ? ((await db
        .prepare(
          `SELECT id, version_number, workflow_status, amendment_reason, verification_code, weighted_average, created_at, pdf_file_uuid, docx_file_uuid, packet_json
           FROM report_card_versions
           WHERE record_id = ? ${isParentOrStudent ? "AND workflow_status = 'PUBLISHED'" : ''}
           ORDER BY version_number DESC`
        )
        .all(Number(existingRecord.id))) as Array<Record<string, unknown>>)
    : [];

  const versionsList: ReportCardVersionSummaryDTO[] = allVersions.map((v) => ({
    id: Number(v.id),
    versionNumber: Number(v.version_number),
    workflowStatus: String(v.workflow_status),
    amendmentReason: String(v.amendment_reason || ''),
    verificationCode: String(v.verification_code || ''),
    weightedAverage: Number(v.weighted_average || 0),
    createdAt: String(v.created_at || ''),
    hasPdf: Boolean(v.pdf_file_uuid),
    hasDocx: Boolean(v.docx_file_uuid),
  }));

  // Parent/Student strictly restricted to PUBLISHED snapshots!
  if (isParentOrStudent) {
    const chosenVersion = params.versionNumber
      ? allVersions.find((v) => Number(v.version_number) === Number(params.versionNumber))
      : allVersions[0];

    if (chosenVersion && chosenVersion.packet_json) {
      const frozen = safeParseJson<ReportCardPacket | null>(String(chosenVersion.packet_json), null);
      if (frozen) {
        frozen.versions = versionsList;
        return frozen;
      }
    }

    // Legacy fallback: check if academic_results were marked published directly without formal workflow version
    const legacyPublishedResults = (await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM academic_results
         WHERE school_id = ? AND student_id = ? AND term = ? AND (is_published = 1 OR submission_status = 'PUBLISHED')`
      )
      .get(schoolId, studentId, term)) as { cnt: number };

    if (
      existingRecord?.workflow_status !== 'PUBLISHED' &&
      Number(legacyPublishedResults?.cnt ?? 0) === 0
    ) {
      throw new ReportCardNotPublishedError('This report card has not been published yet.');
    }
  } else if (params.versionNumber) {
    const requestedVer = allVersions.find((v) => Number(v.version_number) === Number(params.versionNumber));
    if (requestedVer && requestedVer.packet_json) {
      const frozen = safeParseJson<ReportCardPacket | null>(String(requestedVer.packet_json), null);
      if (frozen) {
        frozen.versions = versionsList;
        return frozen;
      }
    }
  } else if (existingRecord?.workflow_status === 'PUBLISHED' && allVersions[0]?.packet_json) {
    // Return immutable published snapshot if currently PUBLISHED and no draft amendment is in progress
    const frozen = safeParseJson<ReportCardPacket | null>(String(allVersions[0].packet_json), null);
    if (frozen) {
      frozen.versions = versionsList;
      return frozen;
    }
  }

  // Otherwise build live packet for current DRAFT / SUBMITTED / VERIFIED / APPROVED state
  const eduSystem = String(student.education_system || student.class_edu_system || 'ANGLOPHONE').toUpperCase();
  const resolvedProfile = resolveReportCardDesignProfile({
    educationLevelCode: String(student.education_level_code || ''),
    pathwayType: String(student.pathway_type || student.class_pathway_type || ''),
    className: String(student.class_name || ''),
    academicSection: String(student.academic_section || ''),
    tradeId: student.trade_id ? Number(student.trade_id) : student.class_trade_id ? Number(student.class_trade_id) : null,
    tradeOrStreamLabel: String(student.trade_name || student.stream_name || ''),
  });
  const designTheme = getDesignTheme(resolvedProfile);
  const cfg = await loadSchoolGradingAndTemplateConfig(schoolId, eduSystem, resolvedProfile);
  const currencyCfg = await getSchoolCurrencyConfig(schoolId);
  const langRes = await resolveStudentReportLanguage({
    schoolId,
    classId: student.class_id ? Number(student.class_id) : null,
    studentId,
    requestedMode: params.requestedLanguageMode || null,
  });
  const scannerCfg = await getOrInitScannerConfig(schoolId);

  // Pull real Nursery qualitative developmental assessments when generating a Nursery report card packet
  let nurseryAssessments: Array<{
    areaNameEn: string;
    areaNameFr: string;
    category: string;
    indicatorCode: string;
    indicatorLabelEn: string;
    indicatorLabelFr: string;
    colorHex: string;
    teacherComment: string;
  }> = [];
  if (resolvedProfile === 'NURSERY' && targetYearId) {
    try {
      const nRows = (await db
        .prepare(
          `SELECT na.indicator_code, na.indicator_label_en, na.indicator_label_fr, na.teacher_comment,
                  la.name_en, la.name_fr, la.category, sc.color_hex
           FROM nursery_assessments na
           JOIN nursery_learning_areas la ON la.id = na.learning_area_id
           LEFT JOIN nursery_assessment_scales sc ON sc.id = na.scale_id
           WHERE na.school_id = ? AND na.student_id = ? AND na.academic_year_id = ? AND na.term_label = ?
           ORDER BY la.sort_order ASC`
        )
        .all(schoolId, studentId, targetYearId, term)) as Array<Record<string, unknown>>;
      nurseryAssessments = nRows.map((nr) => ({
        areaNameEn: String(nr.name_en || ''),
        areaNameFr: String(nr.name_fr || nr.name_en || ''),
        category: String(nr.category || ''),
        indicatorCode: String(nr.indicator_code || ''),
        indicatorLabelEn: String(nr.indicator_label_en || ''),
        indicatorLabelFr: String(nr.indicator_label_fr || nr.indicator_label_en || ''),
        colorHex: String(nr.color_hex || designTheme.accentColor),
        teacherComment: String(nr.teacher_comment || ''),
      }));
    } catch {
      nurseryAssessments = [];
    }
  }

  const enrolments = (await db
    .prepare(
      `SELECT sse.*, s.name AS live_subject_name, s.name_en, s.name_fr, s.code AS live_subject_code
       FROM student_subject_enrolments sse
       JOIN subjects s ON s.id = sse.subject_id
       WHERE sse.school_id = ? AND sse.student_id = ? AND sse.status = 'ACTIVE'
       ORDER BY sse.enrolment_type ASC, sse.subject_name_snapshot ASC`
    )
    .all(schoolId, studentId)) as Array<Record<string, unknown>>;

  const onlyPublishedRows = isParentOrStudent;
  const results = (await db
    .prepare(
      `SELECT ar.*, s.name AS live_subject_name, s.name_en, s.name_fr, s.code AS live_subject_code, s.coefficient AS live_coef
       FROM academic_results ar
       JOIN subjects s ON s.id = ar.subject_id
       WHERE ar.school_id = ? AND ar.student_id = ? AND ar.term = ? ${onlyPublishedRows ? "AND (ar.is_published = 1 OR ar.submission_status = 'PUBLISHED')" : ''}`
    )
    .all(schoolId, studentId, term)) as Array<Record<string, unknown>>;

  const stats = await computeClassAndAnnualStats({
    schoolId,
    studentId,
    classId: student.class_id ? Number(student.class_id) : null,
    academicYearId: targetYearId,
    term,
  });

  const resultBySubj = new Map<number, Record<string, unknown>>();
  for (const r of results) {
    resultBySubj.set(Number(r.subject_id), r);
  }

  const subjects: ReportCardSubjectRowDTO[] = [];
  const seen = new Set<number>();

  const mapSubjectRow = (
    subjId: number,
    subjCode: string,
    subjName: string,
    subjNameEn: string,
    subjNameFr: string,
    enrolmentType: string,
    coef: number,
    hasPractical: boolean,
    resRow?: Record<string, unknown>
  ): ReportCardSubjectRowDTO => {
    const maxScore = Number(resRow?.max_score ?? cfg.gradingScale.maxScore ?? 20) || 20;
    const totalScore = Number(resRow?.total_score ?? 0);
    const normalizedOn20 = maxScore > 0 ? (totalScore / maxScore) * cfg.gradingScale.maxScore : totalScore;
    const { band, competency } = evaluateScoreWithScale(
      normalizedOn20,
      cfg.gradingScale.bands,
      cfg.competencyRemarks
    );
    const subjStat = stats.subjectStats.get(subjId);
    const percentage = resRow
      ? Number(resRow.percentage ?? Number(((totalScore / maxScore) * 100).toFixed(1)))
      : 0;
    const weightedScore = Number(resRow?.weighted_score ?? Number((totalScore * coef).toFixed(2)));
    const gradeLetter = resRow
      ? String(resRow.grade_letter || band?.gradeLetter || '')
      : 'PENDING';
    const remarkEn = resRow ? band?.remarkEn || String(resRow.remarks || '') : '';
    const remarkFr = resRow ? band?.remarkFr || String(resRow.remarks || '') : '';

    return {
      subjectId: subjId,
      subjectCode: subjCode,
      subjectName: subjName,
      subjectNameEn: subjNameEn || subjName,
      subjectNameFr: subjNameFr || subjNameEn || subjName,
      enrolmentType,
      coefficient: coef,
      caScore: Number(resRow?.ca_score ?? 0),
      classTestScore: Number(resRow?.class_test_score ?? 0),
      assignmentScore: Number(resRow?.assignment_score ?? 0),
      practicalScore: Number(resRow?.practical_score ?? 0),
      examScore: Number(resRow?.exam_score ?? 0),
      totalScore,
      maxScore,
      percentage,
      weightedScore,
      gradeLetter,
      remarkEn,
      remarkFr,
      remarks: String(resRow?.remarks || (langRes.languageMode === 'fr' ? remarkFr : remarkEn)),
      competencyCode: String(resRow?.competency_code || competency?.code || ''),
      competencyLabelEn: String(resRow?.competency_label_en || competency?.labelEn || ''),
      competencyLabelFr: String(resRow?.competency_label_fr || competency?.labelFr || ''),
      colorHex: band?.colorHex || '#334155',
      isPassing: band ? band.isPassing : totalScore >= cfg.gradingScale.passingScore,
      classMinScore: resRow?.class_min_score !== null && resRow?.class_min_score !== undefined ? Number(resRow.class_min_score) : subjStat?.min ?? null,
      classMaxScore: resRow?.class_max_score !== null && resRow?.class_max_score !== undefined ? Number(resRow.class_max_score) : subjStat?.max ?? null,
      classAvgScore: resRow?.class_avg_score !== null && resRow?.class_avg_score !== undefined ? Number(resRow.class_avg_score) : subjStat?.avg ?? null,
      subjectRank: resRow?.subject_rank !== null && resRow?.subject_rank !== undefined ? Number(resRow.subject_rank) : subjStat?.ranks.get(studentId) ?? null,
      submissionStatus: String(resRow?.submission_status || (resRow?.is_published ? 'PUBLISHED' : 'DRAFT')),
      hasPractical,
      hasResult: Boolean(resRow),
    };
  };

  for (const e of enrolments) {
    const subjId = Number(e.subject_id);
    seen.add(subjId);
    const resRow = resultBySubj.get(subjId);
    const coef = Number(resRow?.coefficient_snapshot ?? e.coefficient_snapshot ?? 1);
    subjects.push(
      mapSubjectRow(
        subjId,
        String(e.subject_code_snapshot || e.live_subject_code),
        String(resRow?.subject_name_snapshot || e.subject_name_snapshot || e.live_subject_name),
        String(e.name_en || e.subject_name_snapshot || e.live_subject_name),
        String(e.name_fr || e.name_en || e.live_subject_name),
        String(e.enrolment_type || 'COMPULSORY'),
        coef,
        Boolean(e.has_practical),
        resRow
      )
    );
  }

  for (const r of results) {
    const subjId = Number(r.subject_id);
    if (seen.has(subjId)) continue;
    const coef = Number(r.coefficient_snapshot || r.live_coef || 1);
    subjects.push(
      mapSubjectRow(
        subjId,
        String(r.live_subject_code),
        String(r.subject_name_snapshot || r.live_subject_name),
        String(r.name_en || r.subject_name_snapshot || r.live_subject_name),
        String(r.name_fr || r.name_en || r.live_subject_name),
        'RECORDED',
        coef,
        Number(r.practical_score || 0) > 0,
        r
      )
    );
  }

  const gradedRows = subjects.filter((r) => r.hasResult);
  const totalCoefficient = gradedRows.reduce((s, r) => s + r.coefficient, 0);
  const totalWeightedScore = Number(gradedRows.reduce((s, r) => s + r.weightedScore, 0).toFixed(2));
  const weightedAverage = totalCoefficient > 0 ? Number((totalWeightedScore / totalCoefficient).toFixed(2)) : 0;

  const overallEval = evaluateScoreWithScale(
    weightedAverage,
    cfg.gradingScale.bands,
    cfg.competencyRemarks
  );

  // Conduct evaluation
  const conductRow = targetYearId
    ? ((await db
        .prepare(
          `SELECT * FROM student_conduct_evaluations
           WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
        )
        .get(schoolId, studentId, targetYearId, term)) as Record<string, unknown> | undefined)
    : undefined;

  // Branding assets (strictly only what exists on disk / cloud storage)
  const assetRows = (await db
    .prepare(
      `SELECT id, asset_type, stored_filename, mime_type, original_filename
       FROM school_branding_assets
       WHERE school_id = ? AND is_active = 1
       ORDER BY id DESC`
    )
    .all(schoolId)) as Array<{
    id: number;
    asset_type: string;
    stored_filename: string;
    mime_type: string;
    original_filename: string;
  }>;

  const brandingAssets: Record<string, BrandingAssetSlot> = {};
  for (const a of assetRows) {
    if (!brandingAssets[a.asset_type]) {
      brandingAssets[a.asset_type] = {
        id: Number(a.id),
        assetType: a.asset_type,
        url: `/api/public/branding-assets/${a.id}`,
        storedFilename: a.stored_filename,
        mimeType: a.mime_type,
        originalFilename: a.original_filename,
      };
    }
  }

  // Active administrator signatures
  const sigRows = (await db
    .prepare(
      `SELECT id, admin_user_id, admin_full_name, official_designation, version, signature_date, stored_filename
       FROM administrator_signatures
       WHERE school_id = ? AND is_active = 1
       ORDER BY version DESC`
    )
    .all(schoolId)) as Array<{
    id: number;
    admin_user_id: number;
    admin_full_name: string;
    official_designation: string;
    version: number;
    signature_date: string;
    stored_filename: string;
  }>;

  const signatures: SignatureSlotDTO[] = sigRows.map((s) => ({
    id: Number(s.id),
    adminUserId: Number(s.admin_user_id),
    fullName: s.admin_full_name,
    designation: s.official_designation,
    version: Number(s.version),
    signatureDate: s.signature_date,
    storedFilename: s.stored_filename,
    imageUrl: `/api/school/signatures/${s.id}/image`,
  }));

  const verificationCode =
    String(existingRecord?.verification_code || '') ||
    `KRR-RC-${schoolId}-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const cleanBase = (params.baseUrl || process.env.APP_URL || 'https://krrglobal.online').replace(/\/$/, '');
  const qrPayload = String(existingRecord?.qr_payload || `${cleanBase}/?verify=${encodeURIComponent(verificationCode)}`);

  const canonicalSnapshot = JSON.stringify({
    schoolId,
    studentId,
    academicYearId: targetYearId,
    classId: student.class_id ? Number(student.class_id) : null,
    term,
    weightedAverage,
    totalCoefficient,
    rows: subjects.map((r) => ({
      code: r.subjectCode,
      name: r.subjectName,
      coef: r.coefficient,
      ca: r.caScore,
      prac: r.practicalScore,
      exam: r.examScore,
      total: r.totalScore,
      weighted: r.weightedScore,
      grade: r.gradeLetter,
    })),
  });
  const snapshotHash = crypto.createHash('sha256').update(canonicalSnapshot).digest('hex');

  const tradeOrStreamLabel = [
    student.trade_code ? `${student.trade_code} — ${student.trade_name}` : '',
    student.stream_code ? `${student.stream_code} — ${student.stream_name}` : '',
  ]
    .filter(Boolean)
    .join(' / ');

  const classNameStr = String(student.class_name || 'Unassigned');
  const classBadgeLabel = classNameStr.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'CLS';

  const photoDocId = student.photo_document_id ? Number(student.photo_document_id) : null;

  const hasPublishedLegacyResults =
    !existingRecord &&
    targetYearId &&
    gradedRows.length > 0 &&
    results.some((r) => Number(r.is_published) === 1 || String(r.submission_status) === 'PUBLISHED');

  let persistedRecordId: number | null = existingRecord ? Number(existingRecord.id) : null;
  let persistedWorkflowStatus = existingRecord ? String(existingRecord.workflow_status || 'DRAFT') : 'DRAFT';
  let persistedVerificationStatus = existingRecord ? String(existingRecord.status || 'VALID') : 'DRAFT';

  if (hasPublishedLegacyResults) {
    const insLegacy = await db
      .prepare(
        `INSERT INTO report_card_records (
          school_id, student_id, academic_year_id, class_id, term, verification_code,
          qr_payload, snapshot_json, snapshot_hash, weighted_average, total_coefficient,
          subject_count, status, workflow_status, version_number, language_mode,
          currency_code, currency_snapshot, grading_scale_id, template_id,
          issued_by, published_by, published_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VALID', 'PUBLISHED', 1, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
        ON CONFLICT(school_id, student_id, academic_year_id, term) DO NOTHING`
      )
      .run(
        schoolId,
        studentId,
        targetYearId,
        student.class_id ? Number(student.class_id) : null,
        term,
        verificationCode,
        qrPayload,
        JSON.stringify(subjects),
        snapshotHash,
        weightedAverage,
        totalCoefficient,
        gradedRows.length,
        langRes.languageMode,
        currencyCfg.currency,
        currencyCfg.currency,
        cfg.gradingScale.id,
        cfg.template.id,
        actorUser.id,
        actorUser.id
      );
    if (insLegacy.lastInsertRowid) {
      persistedRecordId = Number(insLegacy.lastInsertRowid);
    } else {
      const refetch = (await db
        .prepare(
          `SELECT id, workflow_status, status FROM report_card_records
           WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
        )
        .get(schoolId, studentId, targetYearId, term)) as Record<string, unknown> | undefined;
      if (refetch) {
        persistedRecordId = Number(refetch.id);
        persistedWorkflowStatus = String(refetch.workflow_status || 'PUBLISHED');
        persistedVerificationStatus = String(refetch.status || 'VALID');
      }
    }
    if (persistedRecordId) {
      persistedWorkflowStatus = 'PUBLISHED';
      persistedVerificationStatus = 'VALID';
    }
  }

  return {
    recordId: persistedRecordId,
    versionNumber: existingRecord ? Number(existingRecord.version_number ?? 1) : 1,
    workflowStatus: persistedWorkflowStatus,
    amendmentReason: existingRecord ? String(existingRecord.amendment_reason || '') : '',
    returnReason: existingRecord ? String(existingRecord.return_reason || '') : '',
    verificationCode,
    verificationStatus: persistedVerificationStatus,
    qrPayload,
    snapshotHash,
    documentSha256: existingRecord ? String(existingRecord.document_sha256 || '') : '',
    publishedAt: existingRecord?.published_at ? String(existingRecord.published_at) : null,
    term,
    academicYearId: targetYearId,
    academicYearName: String(student.academic_year_name || ''),
    languageMode: langRes.languageMode,
    terminologyMode: langRes.terminologyMode,
    currency: {
      code: currencyCfg.currency,
      symbol: currencyCfg.symbol,
      precision: currencyCfg.precision,
      locale: currencyCfg.locale,
    },
    school: {
      id: schoolId,
      name: String(student.school_name || ''),
      shortName: String(student.school_short_name || ''),
      slogan: String(student.school_slogan || ''),
      country: String(student.school_country || 'CM'),
      city: String(student.school_city || ''),
      region: String(student.school_region || ''),
      division: String(student.school_division || ''),
      address: String(student.school_address || ''),
      postalAddress: String(student.school_postal_address || ''),
      phone: String(student.school_phone || ''),
      email: String(student.school_email || ''),
      website: String(student.school_website || ''),
      registrationNumber: String(student.school_reg_no || ''),
      authorizationRef: String(student.school_auth_ref || ''),
      authorizedSignatoryName: String(student.authorized_signatory_name || ''),
      authorizedSignatoryTitle: String(student.authorized_signatory_title || 'Principal'),
      issuerDeclaration: scannerCfg.issuer_declaration,
    },
    student: {
      id: studentId,
      fullName: String(student.full_name || ''),
      studentRegNo: String(student.student_reg_no || ''),
      dateOfBirth: String(student.date_of_birth || ''),
      placeOfBirth: String(student.place_of_birth || ''),
      gender: String(student.gender || ''),
      nationality: String(student.nationality || ''),
      classId: student.class_id ? Number(student.class_id) : null,
      className: classNameStr,
      classBadgeLabel,
      academicSection: String(student.academic_section || eduSystem),
      educationSystem: eduSystem,
      pathwayType: String(student.pathway_type || 'GENERAL'),
      tradeOrStreamLabel,
      parentName: String(student.parent_name || ''),
      parentPhone: String(student.parent_phone || ''),
      guardianPhone: String(student.guardian_phone || student.emergency_contact || student.parent_phone || ''),
      parentEmail: String(student.parent_email || ''),
      photoDocumentId: photoDocId,
      photoDownloadUrl: photoDocId ? `/api/documents/${photoDocId}/download` : null,
    },
    summary: {
      subjectCount: gradedRows.length,
      totalCoefficient,
      totalWeightedScore,
      weightedAverage,
      annualAverage: stats.annualAverage,
      overallGradeLetter: overallEval.band?.gradeLetter || '',
      overallRemarkEn: overallEval.band?.remarkEn || '',
      overallRemarkFr: overallEval.band?.remarkFr || '',
      overallCompetencyCode: overallEval.competency?.code || '',
      classRank: stats.classRank,
      classSize: stats.classSize,
      classAverage: stats.classAverage,
      classHighestAvg: stats.classHighestAvg,
      classLowestAvg: stats.classLowestAvg,
    },
    conduct: {
      unjustifiedAbsences: Number(conductRow?.unjustified_absences ?? 0),
      justifiedAbsences: Number(conductRow?.justified_absences ?? 0),
      lateArrivals: Number(conductRow?.late_arrivals ?? 0),
      suspensions: Number(conductRow?.suspensions ?? 0),
      detentionHours: Number(conductRow?.detention_hours ?? 0),
      conductRating: String(conductRow?.conduct_rating || 'GOOD'),
      conductCommentEn: String(conductRow?.conduct_comment_en || ''),
      conductCommentFr: String(conductRow?.conduct_comment_fr || ''),
      classTeacherComment: String(
        conductRow?.class_teacher_comment || existingRecord?.class_teacher_comment || ''
      ),
      principalComment: String(
        conductRow?.principal_comment || existingRecord?.principal_comment || ''
      ),
      councilDecision: String(conductRow?.council_decision || existingRecord?.council_decision || ''),
    },
    subjects,
    gradingScale: cfg.gradingScale,
    competencyRemarks: cfg.competencyRemarks,
    performanceLevels: cfg.performanceLevels,
    commentCategories: cfg.commentCategories,
    designProfile: resolvedProfile,
    designTheme,
    nurseryAssessments: resolvedProfile === 'NURSERY' ? nurseryAssessments : undefined,
    template: cfg.template,
    brandingAssets,
    signatures,
    versions: versionsList,
  };
}

export function validateReportCardTranslations(packet: ReportCardPacket): {
  complete: boolean;
  missing: string[];
} {
  const missing: string[] = [];
  if (!packet.gradingScale?.bands?.length) {
    missing.push('Grading scale bands missing');
  } else {
    for (const band of packet.gradingScale.bands) {
      if (!String(band.remarkEn || '').trim()) missing.push(`Grading band ${band.gradeLetter}: missing English remark`);
      if (!String(band.remarkFr || '').trim()) missing.push(`Grading band ${band.gradeLetter}: missing French remark`);
    }
  }
  for (const c of packet.competencyRemarks || []) {
    if (!String(c.labelEn || '').trim() || !String(c.labelFr || '').trim()) {
      missing.push(`Competency ${c.code}: missing bilingual label`);
    }
  }
  for (const s of packet.subjects || []) {
    if (!String(s.subjectNameEn || '').trim()) missing.push(`Subject ${s.subjectCode}: missing English name`);
    if (!String(s.subjectNameFr || '').trim()) missing.push(`Subject ${s.subjectCode}: missing French name`);
  }
  if (!String(packet.template?.ministryNameEn || '').trim() || !String(packet.template?.ministryNameFr || '').trim()) {
    missing.push('Template: missing bilingual ministry header');
  }
  return { complete: missing.length === 0, missing };
}

export async function saveReportCardDraftEdits(params: {
  schoolId: number;
  studentId: number;
  term: string;
  academicYearId?: number | null;
  actorUser: { id: number; role: string };
  conduct?: {
    unjustifiedAbsences?: number;
    justifiedAbsences?: number;
    lateArrivals?: number;
    suspensions?: number;
    detentionHours?: number;
    conductRating?: string;
    conductCommentEn?: string;
    conductCommentFr?: string;
    classTeacherComment?: string;
    principalComment?: string;
    councilDecision?: string;
  };
  gradeOverrides?: Array<{
    subjectId: number;
    caScore?: number;
    classTestScore?: number;
    assignmentScore?: number;
    practicalScore?: number;
    examScore?: number;
    totalScore?: number;
    remarks?: string;
    reason?: string;
  }>;
  allowGradeOverrides?: boolean;
  baseUrl?: string;
}): Promise<{ packet: ReportCardPacket; translationCheck: { complete: boolean; missing: string[] }; overrideCount: number }> {
  const { schoolId, studentId, term, actorUser } = params;
  const student = (await db
    .prepare(`SELECT id, class_id, academic_year_id, education_system FROM students WHERE id = ? AND school_id = ?`)
    .get(studentId, schoolId)) as
    | { id: number; class_id: number | null; academic_year_id: number | null; education_system?: string }
    | undefined;
  if (!student) {
    throw new Error('Student not found.');
  }

  const academicYearId = params.academicYearId ?? student.academic_year_id;
  if (!academicYearId) {
    throw new ReportCardValidationError('Student is not assigned to an academic year.');
  }

  const rec = (await db
    .prepare(
      `SELECT id, workflow_status FROM report_card_records
       WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
    )
    .get(schoolId, studentId, academicYearId, term)) as { id: number; workflow_status: string } | undefined;

  if (rec && rec.workflow_status === 'PUBLISHED') {
    throw new ReportCardValidationError(
      'This report card is PUBLISHED. Request an Amendment (AMEND) to open a new editable draft version.'
    );
  }

  const cfg = await loadSchoolGradingAndTemplateConfig(
    schoolId,
    String(student.education_system || 'ANGLOPHONE').toUpperCase()
  );

  // Upsert conduct & comments
  if (params.conduct) {
    const existingConduct = (await db
      .prepare(
        `SELECT * FROM student_conduct_evaluations
         WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
      )
      .get(schoolId, studentId, academicYearId, term)) as Record<string, unknown> | undefined;

    const c = params.conduct;
    const unj = Math.max(0, Math.round(Number(c.unjustifiedAbsences ?? existingConduct?.unjustified_absences ?? 0)));
    const jus = Math.max(0, Math.round(Number(c.justifiedAbsences ?? existingConduct?.justified_absences ?? 0)));
    const late = Math.max(0, Math.round(Number(c.lateArrivals ?? existingConduct?.late_arrivals ?? 0)));
    const susp = Math.max(0, Math.round(Number(c.suspensions ?? existingConduct?.suspensions ?? 0)));
    const det = Math.max(0, Number(c.detentionHours ?? existingConduct?.detention_hours ?? 0));
    const rating = String(c.conductRating ?? existingConduct?.conduct_rating ?? 'GOOD').trim().toUpperCase();
    const commentEn = String(c.conductCommentEn ?? existingConduct?.conduct_comment_en ?? '').trim();
    const commentFr = String(c.conductCommentFr ?? existingConduct?.conduct_comment_fr ?? '').trim();
    const teacherCmt = String(c.classTeacherComment ?? existingConduct?.class_teacher_comment ?? '').trim();
    const principalCmt = String(c.principalComment ?? existingConduct?.principal_comment ?? '').trim();
    const decision = String(c.councilDecision ?? existingConduct?.council_decision ?? '').trim();

    await db
      .prepare(
        `INSERT INTO student_conduct_evaluations (
          school_id, student_id, academic_year_id, class_id, term,
          unjustified_absences, justified_absences, late_arrivals,
          suspensions, detention_hours, conduct_rating,
          conduct_comment_en, conduct_comment_fr,
          class_teacher_comment, principal_comment, council_decision, recorded_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(school_id, student_id, academic_year_id, term) DO UPDATE SET
          class_id = excluded.class_id,
          unjustified_absences = excluded.unjustified_absences,
          justified_absences = excluded.justified_absences,
          late_arrivals = excluded.late_arrivals,
          suspensions = excluded.suspensions,
          detention_hours = excluded.detention_hours,
          conduct_rating = excluded.conduct_rating,
          conduct_comment_en = excluded.conduct_comment_en,
          conduct_comment_fr = excluded.conduct_comment_fr,
          class_teacher_comment = excluded.class_teacher_comment,
          principal_comment = excluded.principal_comment,
          council_decision = excluded.council_decision,
          recorded_by = excluded.recorded_by,
          updated_at = datetime('now')`
      )
      .run(
        schoolId,
        studentId,
        academicYearId,
        student.class_id,
        term,
        unj,
        jus,
        late,
        susp,
        det,
        rating,
        commentEn,
        commentFr,
        teacherCmt,
        principalCmt,
        decision,
        actorUser.id
      );

    if (rec) {
      await db
        .prepare(
          `UPDATE report_card_records SET
            class_teacher_comment = ?,
            principal_comment = ?,
            council_decision = ?,
            updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(teacherCmt, principalCmt, decision, rec.id);
    }
  }

  let overrideCount = 0;
  if (Array.isArray(params.gradeOverrides) && params.gradeOverrides.length > 0) {
    if (!params.allowGradeOverrides) {
      throw new ReportCardValidationError('Your role is not authorized to override subject marks on report cards.');
    }
    const maxScale = cfg.gradingScale.maxScore || 20;
    for (const ov of params.gradeOverrides) {
      const subjId = Number(ov.subjectId);
      if (!subjId) continue;

      const existingRes = (await db
        .prepare(
          `SELECT * FROM academic_results
           WHERE school_id = ? AND student_id = ? AND subject_id = ? AND academic_year_id = ? AND term = ?`
        )
        .get(schoolId, studentId, subjId, academicYearId, term)) as Record<string, unknown> | undefined;

      const subjRow = (await db
        .prepare(`SELECT id, code, name, name_en, coefficient FROM subjects WHERE id = ? AND school_id = ?`)
        .get(subjId, schoolId)) as { id: number; code: string; name: string; name_en: string; coefficient: number } | undefined;
      if (!subjRow) continue;

      const caScore = ov.caScore !== undefined ? clampNum(ov.caScore, 0, maxScale, 0) : Number(existingRes?.ca_score ?? 0);
      const classTestScore =
        ov.classTestScore !== undefined ? clampNum(ov.classTestScore, 0, maxScale, 0) : Number(existingRes?.class_test_score ?? 0);
      const assignmentScore =
        ov.assignmentScore !== undefined ? clampNum(ov.assignmentScore, 0, maxScale, 0) : Number(existingRes?.assignment_score ?? 0);
      const practicalScore =
        ov.practicalScore !== undefined ? clampNum(ov.practicalScore, 0, maxScale, 0) : Number(existingRes?.practical_score ?? 0);
      const examScore = ov.examScore !== undefined ? clampNum(ov.examScore, 0, maxScale, 0) : Number(existingRes?.exam_score ?? 0);

      let totalScore: number;
      if (ov.totalScore !== undefined && Number.isFinite(Number(ov.totalScore))) {
        totalScore = clampNum(ov.totalScore, 0, maxScale, 0);
      } else {
        totalScore = Number(((caScore + examScore) / (caScore > 0 && examScore > 0 ? 2 : 1)).toFixed(2));
        totalScore = Math.min(maxScale, totalScore);
      }

      const coef = Number(existingRes?.coefficient_snapshot ?? subjRow.coefficient ?? 1);
      const weightedScore = Number((totalScore * coef).toFixed(2));
      const percentage = Number(((totalScore / maxScale) * 100).toFixed(1));
      const evalRes = evaluateScoreWithScale(totalScore, cfg.gradingScale.bands, cfg.competencyRemarks);
      const gradeLetter = evalRes.band?.gradeLetter || '';
      const remarkStr = String(ov.remarks ?? evalRes.band?.remarkEn ?? existingRes?.remarks ?? '').trim();

      if (existingRes) {
        await db
          .prepare(
            `UPDATE academic_results SET
              ca_score = ?, class_test_score = ?, assignment_score = ?,
              practical_score = ?, exam_score = ?, total_score = ?,
              weighted_score = ?, percentage = ?, grade_letter = ?,
              competency_code = ?, competency_label_en = ?, competency_label_fr = ?,
              remarks = ?, updated_at = datetime('now')
             WHERE id = ?`
          )
          .run(
            caScore,
            classTestScore,
            assignmentScore,
            practicalScore,
            examScore,
            totalScore,
            weightedScore,
            percentage,
            gradeLetter,
            evalRes.competency?.code || '',
            evalRes.competency?.labelEn || '',
            evalRes.competency?.labelFr || '',
            remarkStr,
            existingRes.id
          );
      } else {
        await db
          .prepare(
            `INSERT INTO academic_results (
              school_id, student_id, subject_id, class_id, academic_year_id, term,
              ca_score, class_test_score, assignment_score, practical_score, exam_score,
              total_score, max_score, weighted_score, percentage, grade_letter,
              competency_code, competency_label_en, competency_label_fr,
              coefficient_snapshot, subject_name_snapshot, remarks, recorded_by, submission_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT')`
          )
          .run(
            schoolId,
            studentId,
            subjId,
            student.class_id,
            academicYearId,
            term,
            caScore,
            classTestScore,
            assignmentScore,
            practicalScore,
            examScore,
            totalScore,
            maxScale,
            weightedScore,
            percentage,
            gradeLetter,
            evalRes.competency?.code || '',
            evalRes.competency?.labelEn || '',
            evalRes.competency?.labelFr || '',
            coef,
            subjRow.name_en || subjRow.name,
            remarkStr,
            actorUser.id
          );
      }

      await db
        .prepare(
          `INSERT INTO report_card_grade_overrides (
            school_id, record_id, student_id, subject_id, academic_year_id, term,
            field_name, original_value, new_value, reason, overridden_by
          ) VALUES (?, ?, ?, ?, ?, ?, 'total_score', ?, ?, ?, ?)`
        )
        .run(
          schoolId,
          rec?.id ?? null,
          studentId,
          subjId,
          academicYearId,
          term,
          existingRes ? Number(existingRes.total_score ?? 0) : 0,
          totalScore,
          String(ov.reason || 'Authorized report-card review adjustment').trim().slice(0, 300),
          actorUser.id
        );

      overrideCount += 1;
    }
  }

  await logAudit({
    schoolId,
    actorUserId: actorUser.id,
    entityType: 'report_card_draft',
    entityId: studentId,
    action: 'REPORT_CARD_DRAFT_SAVED',
    details: { studentId, term, academicYearId, overrideCount, updatedConduct: Boolean(params.conduct) },
  });

  const packet = await buildStudentReportCardPacket({
    schoolId,
    studentId,
    academicYearId,
    term,
    actorUser,
    baseUrl: params.baseUrl,
  });

  return {
    packet,
    translationCheck: validateReportCardTranslations(packet),
    overrideCount,
  };
}

export async function resolveOptionalAssetBuffer(
  storedFilename: string | undefined,
  schoolId: number,
  legacyDir: string
): Promise<Buffer | null> {
  if (!storedFilename) return null;
  try {
    const res = await readLegacyOrCloudBuffer({
      storedFilename,
      schoolId,
      legacyDir,
    });
    const buf = res.buffer;
    if (!buf || buf.length < 8) return null;
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    return isPng || isJpg ? buf : null;
  } catch {
    return null;
  }
}

export async function generateMultiPageReportCardPdf(packet: ReportCardPacket): Promise<Buffer> {
  const qrBuffer = packet.qrPayload
    ? await QRCode.toBuffer(packet.qrPayload, {
        type: 'png',
        width: 96,
        margin: 1,
        color: { dark: '#0F2942', light: '#FFFFFF' },
      })
    : null;

  const schoolId = packet.school.id;
  const [
    mainLogoBuf,
    coatOfArmsBuf,
    frontBannerBuf,
    stampBuf,
    sigBuf,
    campusBuf,
    labBuf,
    campus2Buf,
    tradeBuf,
    workshopBuf,
    studentPhotoRow,
  ] = await Promise.all([
    resolveOptionalAssetBuffer(packet.brandingAssets.MAIN_LOGO?.storedFilename, schoolId, BRANDING_DIR),
    resolveOptionalAssetBuffer(packet.brandingAssets.COAT_OF_ARMS?.storedFilename, schoolId, BRANDING_DIR),
    resolveOptionalAssetBuffer(packet.brandingAssets.FRONT_BANNER?.storedFilename, schoolId, BRANDING_DIR),
    resolveOptionalAssetBuffer(packet.brandingAssets.STAMP?.storedFilename, schoolId, BRANDING_DIR),
    resolveOptionalAssetBuffer(packet.signatures[0]?.storedFilename, schoolId, SIGNATURES_DIR),
    resolveOptionalAssetBuffer(packet.brandingAssets.CAMPUS_PHOTO?.storedFilename, schoolId, BRANDING_DIR),
    resolveOptionalAssetBuffer(packet.brandingAssets.LAB_PHOTO?.storedFilename, schoolId, BRANDING_DIR),
    resolveOptionalAssetBuffer(packet.brandingAssets.CAMPUS_PHOTO_2?.storedFilename, schoolId, BRANDING_DIR),
    resolveOptionalAssetBuffer(packet.brandingAssets.TRADE_PHOTO?.storedFilename, schoolId, BRANDING_DIR),
    resolveOptionalAssetBuffer(packet.brandingAssets.WORKSHOP_PHOTO?.storedFilename, schoolId, BRANDING_DIR),
    packet.student.photoDocumentId
      ? (db
          .prepare(`SELECT stored_filename FROM documents WHERE id = ? AND school_id = ?`)
          .get(packet.student.photoDocumentId, schoolId) as Promise<{ stored_filename: string } | undefined>)
      : Promise.resolve(undefined),
  ]);

  const studentPhotoBuf = studentPhotoRow?.stored_filename
    ? await resolveOptionalAssetBuffer(studentPhotoRow.stored_filename, schoolId, DOCUMENTS_DIR)
    : null;

  const activeTheme = packet.designTheme || getDesignTheme(packet.designProfile || packet.template.headerStyle);
  const bannerColor = packet.template.bannerColor || activeTheme.bannerColor || '#0F2942';
  const accentColor = packet.template.accentColor || activeTheme.accentColor || '#15803D';
  const coverLayout = packet.template.coverLayout || normalizeCoverLayout(null, bannerColor, accentColor);
  const isOfficial = packet.workflowStatus === 'APPROVED' || packet.workflowStatus === 'PUBLISHED';

  return new Promise<Buffer>((resolve, reject) => {
    const marginPts = Math.round(clampNum(coverLayout.front.marginMm, 8, 26, 12) * 2.83465);
    const doc = new PDFDocument({ size: 'A4', margin: marginPts });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    const W = doc.page.width; // 595.28
    const H = doc.page.height; // 841.89
    const margin = marginPts;
    const innerW = W - margin * 2;
    let firstPage = true;

    const drawDraftWatermarkIfNeeded = () => {
      if (isOfficial) return;
      doc.save();
      doc.fillColor('#94A3B8').fillOpacity(0.16);
      doc.rotate(-35, { origin: [W / 2, H / 2] });
      doc.font('Helvetica-Bold').fontSize(32).text(`DRAFT PREVIEW (${packet.workflowStatus})`, 40, H / 2 - 20, {
        width: W - 80,
        align: 'center',
      });
      doc.restore();
    };

    const startPage = () => {
      if (!firstPage) doc.addPage();
      firstPage = false;
      drawDraftWatermarkIfNeeded();
    };

    const drawOfficialBilingualHeader = (yStart: number): number => {
      // 3-Column institutional / ministry header
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A');
      const colW = (innerW - 76) / 2;

      const leftLines = [
        packet.template.ministryNameFr || 'RÉPUBLIQUE DU CAMEROUN / MINISTRY OF EDUCATION',
        packet.template.regionalDelegationFr,
        packet.template.divisionalDelegationFr,
        packet.school.shortName || packet.school.name,
      ]
        .filter(Boolean)
        .map(pdfSafeText);
      doc.text(leftLines.join('\n'), margin, yStart, { width: colW, align: 'center' });

      const centerImg = coatOfArmsBuf || mainLogoBuf;
      if (centerImg) {
        try {
          doc.image(centerImg, margin + colW + 10, yStart, { fit: [56, 46], align: 'center', valign: 'center' });
        } catch {
          // ignore
        }
      }

      const rightLines = [
        packet.template.ministryNameEn || 'PEACE - WORK - FATHERLAND / OFFICIAL TRANSCRIPT',
        packet.template.regionalDelegationEn,
        packet.template.divisionalDelegationEn,
        packet.school.name,
      ]
        .filter(Boolean)
        .map(pdfSafeText);
      doc.text(rightLines.join('\n'), margin + colW + 76, yStart, { width: colW, align: 'center' });

      return yStart + 54;
    };

    const pageOrder = packet.template.pageOrder.length
      ? packet.template.pageOrder
      : ['front_cover', 'academic_pages', 'grading_reference', 'comment_bank', 'back_cover'];

    for (const section of pageOrder) {
      // 1. FRONT COVER (respecting CoverLayoutConfig)
      if (section === 'front_cover' && packet.template.includeFrontCover) {
        startPage();
        const frontCfg = coverLayout.front;
        const frontBg = frontCfg.backgroundHex || '#FFFFFF';
        if (frontBg !== '#FFFFFF') {
          doc.rect(0, 0, W, H).fill(frontBg);
          drawDraftWatermarkIfNeeded();
        }
        const bBorder = activeTheme.isGolden ? activeTheme.secondaryAccentHex : (frontCfg.borderHex || activeTheme.borderHex || bannerColor);
        const bWidth = activeTheme.isGolden ? 2.5 : Math.max(0.5, frontCfg.borderWidthPt || 1.5);
        doc.rect(margin * 0.55, margin * 0.55, W - margin * 1.1, H - margin * 1.1).lineWidth(bWidth).stroke(bBorder);
        doc.rect(margin * 0.72, margin * 0.72, W - margin * 1.44, H - margin * 1.44).lineWidth(activeTheme.isGolden ? 1.0 : 0.5).stroke(activeTheme.isGolden ? bannerColor : activeTheme.borderHex || '#94A3B8');
        if (activeTheme.isGolden || activeTheme.profile === 'NURSERY' || activeTheme.profile === 'PRIMARY') {
          doc.rect(margin * 0.55, margin * 0.55, W - margin * 1.1, 8).fill(activeTheme.isGolden ? activeTheme.secondaryAccentHex : bannerColor);
          doc.rect(margin * 0.55, H - margin * 0.55 - 8, W - margin * 1.1, 8).fill(activeTheme.isGolden ? activeTheme.secondaryAccentHex : accentColor);
        }

        const fBlock = (id: string) => frontCfg.blocks.find((b) => b.id === id);
        const headerBlk = fBlock('ministry_header');
        const bannerBlk = fBlock('school_banner');
        const titleBlk = fBlock('report_title');
        const badgeBlk = fBlock('class_badge');
        const cardBlk = fBlock('student_card');
        const footerBlk = fBlock('cover_footer');

        let y = margin + 4;
        if (!headerBlk || headerBlk.visible) {
          y = drawOfficialBilingualHeader(y);
          doc.moveTo(margin, y).lineTo(W - margin, y).lineWidth(1).stroke(accentColor);
          y += 10;
        }

        if (frontBannerBuf) {
          try {
            doc.image(frontBannerBuf, margin, y, { fit: [innerW, 56], align: 'center', valign: 'center' });
            y += 62;
          } catch {
            // ignore
          }
        }

        // School Banner
        if (!bannerBlk || bannerBlk.visible) {
          const bFill = bannerBlk?.bgHex || bannerColor;
          doc.rect(margin, y, innerW, 64).fill(bFill);
          if (mainLogoBuf) {
            try {
              doc.rect(margin + 10, y + 8, 48, 48).fill('#FFFFFF');
              doc.image(mainLogoBuf, margin + 12, y + 10, { fit: [44, 44], align: 'center', valign: 'center' });
            } catch {
              // ignore
            }
          }
          doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(bannerBlk?.fontSizePt || 15).text(
            pdfSafeText(bannerBlk?.customTextEn || packet.school.name),
            margin + 70,
            y + 12,
            { width: innerW - 84, align: bannerBlk?.align || 'center' }
          );
          doc.font('Helvetica-Oblique').fontSize(9).fillColor('#E2E8F0').text(
            pdfSafeText(bannerBlk?.customTextFr || packet.template.schoolMottoEn || packet.school.slogan || ''),
            margin + 70,
            y + 34,
            { width: innerW - 84, align: bannerBlk?.align || 'center' }
          );
          y += 78;
        }

        // Booklet Title
        if (!titleBlk || titleBlk.visible) {
          doc.fillColor(titleBlk?.colorHex || bannerColor).font('Helvetica-Bold').fontSize(titleBlk?.fontSizePt || 16).text(
            pdfSafeText(
              titleBlk?.customTextEn ||
                (packet.languageMode === 'fr'
                  ? activeTheme.titleFr
                  : packet.languageMode === 'en'
                  ? activeTheme.titleEn
                  : `${activeTheme.titleFr} / ${activeTheme.titleEn}`)
            ),
            margin,
            y,
            { width: innerW, align: titleBlk?.align || 'center' }
          );
          y += 26;
          doc.font('Helvetica').fontSize(10.5).fillColor('#334155').text(
            pdfSafeText(`${packet.term}  •  ${packet.academicYearName}  •  Version ${packet.versionNumber} (${packet.workflowStatus})`),
            margin,
            y,
            { width: innerW, align: titleBlk?.align || 'center' }
          );
          y += 28;
        }

        // Circular Class Badge
        if (!badgeBlk || badgeBlk.visible) {
          const cx = W / 2;
          doc.circle(cx, y + 36, 36).lineWidth(2.5).stroke(accentColor);
          doc.fillColor(badgeBlk?.colorHex || bannerColor).font('Helvetica-Bold').fontSize(badgeBlk?.fontSizePt || 14).text(
            pdfSafeText(packet.student.classBadgeLabel),
            cx - 32,
            y + 24,
            { width: 64, align: 'center' }
          );
          doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(
            pdfSafeText(packet.student.className),
            cx - 60,
            y + 42,
            { width: 120, align: 'center' }
          );
          y += 88;
        }

        // Student Identification Card on Front Cover
        if (!cardBlk || cardBlk.visible) {
          const cardH = Math.min(190, Math.max(150, H - margin - 88 - y));
          doc.rect(margin, y, innerW, cardH).fill(cardBlk?.bgHex || '#F8FAFC').stroke('#CBD5E1');
          doc.rect(margin, y, innerW, 24).fill(accentColor);
          doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(10).text(
            pdfSafeText('STUDENT IDENTIFICATION / FICHE DE L’ÉLÈVE'),
            margin + 12,
            y + 7
          );

          const bioW = studentPhotoBuf ? innerW - 120 : innerW - 24;
          if (studentPhotoBuf) {
            try {
              doc.rect(W - margin - 102, y + 34, 88, 108).stroke('#94A3B8');
              doc.image(studentPhotoBuf, W - margin - 100, y + 36, { fit: [84, 104], align: 'center', valign: 'center' });
            } catch {
              // ignore
            }
          }

          const bioRows: Array<[string, string]> = [
            ['Full Name / Nom Complet', packet.student.fullName],
            ['Registration No. / Matricule', packet.student.studentRegNo],
            ['Class & Section / Classe', `${packet.student.className} (${packet.student.academicSection})`],
            ['Date & Place of Birth / Né(e) le', [packet.student.dateOfBirth, packet.student.placeOfBirth].filter(Boolean).join(' — ') || 'N/A'],
            ['Gender & Nationality / Sexe', [packet.student.gender, packet.student.nationality].filter(Boolean).join(' · ') || 'N/A'],
            ['Pathway / Filière', packet.student.tradeOrStreamLabel || packet.student.pathwayType],
            ['Parent / Guardian', `${packet.student.parentName} (${packet.student.guardianPhone || packet.student.parentPhone || 'N/A'})`],
          ];
          let bioY = y + 34;
          for (const [k, v] of bioRows) {
            doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#475569').text(pdfSafeText(k + ':'), margin + 12, bioY, { width: 155 });
            doc.font('Helvetica').fontSize(8.6).fillColor(cardBlk?.colorHex || '#0F172A').text(pdfSafeText(v), margin + 170, bioY, { width: Math.max(120, bioW - 165) });
            bioY += Math.min(20, (cardH - 38) / bioRows.length);
          }
        }

        // Verification footer on cover
        if (!footerBlk || footerBlk.visible) {
          const footerY = H - margin - 72;
          doc.rect(margin, footerY, innerW, 64).fill(footerBlk?.bgHex || '#F8FAFC').stroke('#CBD5E1');
          if (qrBuffer) {
            doc.image(qrBuffer, margin + 10, footerY + 6, { width: 52 });
          }
          doc.font('Helvetica-Bold').fontSize(9).fillColor(bannerColor).text(
            pdfSafeText(`Verification Code: ${packet.verificationCode}`),
            margin + 74,
            footerY + 12
          );
          doc.font('Helvetica').fontSize(8).fillColor('#475569').text(
            pdfSafeText(`${packet.school.city ? packet.school.city + ' · ' : ''}${packet.school.phone || ''} ${packet.school.email ? '· ' + packet.school.email : ''}`),
            margin + 74,
            footerY + 28,
            { width: innerW - 88 }
          );
          doc.font('Helvetica').fontSize(7.5).fillColor(footerBlk?.colorHex || '#64748B').text(
            pdfSafeText(packet.template.footerNoteEn),
            margin + 74,
            footerY + 42,
            { width: innerW - 88 }
          );
        }
      }

      // 2. ACADEMIC EVALUATION PAGES
      if (section === 'academic_pages') {
        startPage();
        if (activeTheme.isGolden || activeTheme.profile === 'NURSERY' || activeTheme.profile === 'PRIMARY') {
          doc.rect(margin * 0.55, margin * 0.55, W - margin * 1.1, H - margin * 1.1)
            .lineWidth(activeTheme.isGolden ? 1.5 : 1)
            .stroke(activeTheme.isGolden ? activeTheme.secondaryAccentHex : activeTheme.borderHex);
        }
        let y = drawOfficialBilingualHeader(34);
        doc.rect(margin, y, innerW, 28).fill(bannerColor);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(10.5).text(
          pdfSafeText(`${activeTheme.headerTagEn} — ${packet.term} (${packet.academicYearName})`),
          margin + 10,
          y + 8,
          { width: innerW - 20 }
        );
        y += 34;

        // Render real Nursery qualitative developmental milestones if recorded
        if (packet.designProfile === 'NURSERY' && packet.nurseryAssessments && packet.nurseryAssessments.length > 0) {
          doc.rect(margin, y, innerW, 18).fill(activeTheme.surfaceBgHex).stroke(activeTheme.borderHex);
          doc.font('Helvetica-Bold').fontSize(8.2).fillColor(bannerColor).text(
            pdfSafeText('EARLY YEARS DEVELOPMENTAL MILESTONES / ACQUIS DE LA PETITE ENFANCE'),
            margin + 8,
            y + 5,
            { width: innerW - 16 }
          );
          y += 20;
          for (const item of packet.nurseryAssessments.slice(0, 12)) {
            doc.rect(margin, y, innerW, 16).fill('#FFFFFF').stroke('#E2E8F0');
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A').text(
              pdfSafeText(item.areaNameEn + (item.areaNameFr && item.areaNameFr !== item.areaNameEn ? ` / ${item.areaNameFr}` : '')),
              margin + 6,
              y + 4,
              { width: 210 }
            );
            doc.font('Helvetica-Bold').fontSize(7.5).fillColor(item.colorHex || accentColor).text(
              pdfSafeText(`${item.indicatorCode} — ${item.indicatorLabelEn}`),
              margin + 220,
              y + 4,
              { width: 150 }
            );
            doc.font('Helvetica').fontSize(7.2).fillColor('#475569').text(
              pdfSafeText(item.teacherComment || '-'),
              margin + 375,
              y + 4,
              { width: innerW - 382 }
            );
            y += 16;
          }
          y += 8;
        }

        // Compact student bar
        doc.rect(margin, y, innerW, 38).fill('#F8FAFC').stroke('#CBD5E1');
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0F172A').text(
          pdfSafeText(`${packet.student.fullName}  |  ID: ${packet.student.studentRegNo}  |  Class: ${packet.student.className}`),
          margin + 8,
          y + 7,
          { width: innerW - 16 }
        );
        doc.font('Helvetica').fontSize(8).fillColor('#475569').text(
          pdfSafeText(`Stream/Trade: ${packet.student.tradeOrStreamLabel || packet.student.pathwayType}  |  Scale: /${packet.gradingScale.maxScore}  |  Code: ${packet.verificationCode}`),
          margin + 8,
          y + 21,
          { width: innerW - 16 }
        );
        y += 46;

        const drawSubjectHeader = (topY: number): number => {
          doc.rect(margin, topY, innerW, 20).fill('#E2E8F0').stroke('#94A3B8');
          doc.font('Helvetica-Bold').fontSize(7.3).fillColor('#0F172A');
          doc.text(pdfSafeText('Subject / Matière'), margin + 5, topY + 6, { width: 138 });
          doc.text('CA', margin + 145, topY + 6, { width: 28, align: 'right' });
          doc.text('Prac', margin + 175, topY + 6, { width: 28, align: 'right' });
          doc.text('Exam', margin + 205, topY + 6, { width: 30, align: 'right' });
          doc.text('Score', margin + 238, topY + 6, { width: 34, align: 'right' });
          doc.text('Coef', margin + 274, topY + 6, { width: 26, align: 'right' });
          doc.text('Wtd', margin + 302, topY + 6, { width: 34, align: 'right' });
          doc.text('Grade', margin + 340, topY + 6, { width: 32, align: 'center' });
          doc.text('Comp', margin + 374, topY + 6, { width: 34, align: 'center' });
          doc.text('Min/Max', margin + 410, topY + 6, { width: 46, align: 'center' });
          doc.text('Rank', margin + 458, topY + 6, { width: 28, align: 'center' });
          doc.text(pdfSafeText('Remark'), margin + 488, topY + 6, { width: innerW - 492 });
          return topY + 20;
        };

        y = drawSubjectHeader(y);

        for (let idx = 0; idx < packet.subjects.length; idx += 1) {
          if (y > H - 220) {
            doc.addPage();
            y = drawSubjectHeader(36);
          }
          const r = packet.subjects[idx];
          const rowH = 19;
          if (idx % 2 === 1) {
            doc.rect(margin, y, innerW, rowH).fill('#F8FAFC');
          }
          doc.rect(margin, y, innerW, rowH).stroke('#E2E8F0');
          doc.font('Helvetica').fontSize(7.6).fillColor('#0F172A');
          doc.text(pdfSafeText(`${r.subjectCode} · ${r.subjectName}`).slice(0, 32), margin + 5, y + 6, { width: 138 });
          doc.text(r.hasResult ? r.caScore.toFixed(1) : '-', margin + 145, y + 6, { width: 28, align: 'right' });
          doc.text(r.hasResult ? r.practicalScore.toFixed(1) : '-', margin + 175, y + 6, { width: 28, align: 'right' });
          doc.text(r.hasResult ? r.examScore.toFixed(1) : '-', margin + 205, y + 6, { width: 30, align: 'right' });
          doc.font('Helvetica-Bold').text(r.hasResult ? r.totalScore.toFixed(2) : '-', margin + 238, y + 6, { width: 34, align: 'right' });
          doc.font('Helvetica').text(r.coefficient.toFixed(1), margin + 274, y + 6, { width: 26, align: 'right' });
          doc.text(r.hasResult ? r.weightedScore.toFixed(1) : '-', margin + 302, y + 6, { width: 34, align: 'right' });
          doc.font('Helvetica-Bold').text(pdfSafeText(r.gradeLetter), margin + 340, y + 6, { width: 32, align: 'center' });
          doc.font('Helvetica').text(pdfSafeText(r.competencyCode || '-'), margin + 374, y + 6, { width: 34, align: 'center' });
          const minMaxTxt =
            r.classMinScore !== null && r.classMaxScore !== null
              ? `${r.classMinScore.toFixed(0)}/${r.classMaxScore.toFixed(0)}`
              : '-';
          doc.text(minMaxTxt, margin + 410, y + 6, { width: 46, align: 'center' });
          doc.text(r.subjectRank ? `#${r.subjectRank}` : '-', margin + 458, y + 6, { width: 28, align: 'center' });
          const rem = packet.languageMode === 'fr' ? r.remarkFr : r.remarkEn;
          doc.text(pdfSafeText(rem).slice(0, 14), margin + 488, y + 6, { width: innerW - 492 });
          y += rowH;
        }

        y += 10;
        if (y > H - 220) {
          doc.addPage();
          y = 36;
        }

        // Summary + Conduct 2-column grid
        const colLeftW = innerW * 0.48;
        const colRightW = innerW * 0.49;
        const rightX = margin + innerW - colRightW;

        doc.rect(margin, y, colLeftW, 82).fill('#F8FAFC').stroke('#CBD5E1');
        doc.font('Helvetica-Bold').fontSize(9).fillColor(bannerColor).text(
          'TERM SUMMARY / BILAN TRIMESTRIEL',
          margin + 8,
          y + 7
        );
        doc.font('Helvetica').fontSize(8.2).fillColor('#0F172A');
        doc.text(
          pdfSafeText(`Weighted Average / Moyenne: ${packet.summary.weightedAverage.toFixed(2)} / ${packet.gradingScale.maxScore} (${packet.summary.overallGradeLetter})`),
          margin + 8,
          y + 22
        );
        doc.text(
          pdfSafeText(`Total Coef: ${packet.summary.totalCoefficient.toFixed(1)}  |  Weighted Total: ${packet.summary.totalWeightedScore.toFixed(2)}`),
          margin + 8,
          y + 36
        );
        doc.text(
          pdfSafeText(`Class Rank / Rang: ${packet.summary.classRank ? `${packet.summary.classRank} / ${packet.summary.classSize}` : 'N/A'}  |  Class Avg: ${packet.summary.classAverage !== null ? packet.summary.classAverage.toFixed(2) : 'N/A'}`),
          margin + 8,
          y + 50
        );
        doc.text(
          pdfSafeText(`Class Min/Max: ${packet.summary.classLowestAvg ?? '-'} / ${packet.summary.classHighestAvg ?? '-'}  |  Annual Avg: ${packet.summary.annualAverage !== null ? packet.summary.annualAverage.toFixed(2) : 'N/A'}`),
          margin + 8,
          y + 64
        );

        if (packet.template.includeConductSection) {
          doc.rect(rightX, y, colRightW, 82).fill('#F8FAFC').stroke('#CBD5E1');
          doc.font('Helvetica-Bold').fontSize(9).fillColor(accentColor).text(
            'CONDUCT & DISCIPLINE / CONDUITE',
            rightX + 8,
            y + 7
          );
          doc.font('Helvetica').fontSize(8.2).fillColor('#0F172A');
          doc.text(
            pdfSafeText(`Unjustified Absences: ${packet.conduct.unjustifiedAbsences}  |  Justified: ${packet.conduct.justifiedAbsences}`),
            rightX + 8,
            y + 22
          );
          doc.text(
            pdfSafeText(`Late Arrivals: ${packet.conduct.lateArrivals}  |  Suspensions: ${packet.conduct.suspensions}`),
            rightX + 8,
            y + 36
          );
          doc.text(
            pdfSafeText(`Conduct Rating: ${packet.conduct.conductRating}`),
            rightX + 8,
            y + 50
          );
          doc.text(
            pdfSafeText(`Council Decision: ${packet.conduct.councilDecision || '-'}`),
            rightX + 8,
            y + 64,
            { width: colRightW - 16 }
          );
        }

        y += 92;

        // Teacher & Principal Comments + Approvals + Signatures + QR
        doc.rect(margin, y, innerW, 52).stroke('#CBD5E1');
        doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#0F2942').text(
          'Class Teacher Comment / Appréciation du Professeur Principal:',
          margin + 8,
          y + 6
        );
        doc.font('Helvetica').fontSize(8).fillColor('#1E293B').text(
          pdfSafeText(packet.conduct.classTeacherComment || packet.summary.overallRemarkEn),
          margin + 8,
          y + 18,
          { width: innerW - 16 }
        );
        doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#0F2942').text(
          'Principal Observation / Visa du Chef d’Établissement:',
          margin + 8,
          y + 32
        );
        doc.font('Helvetica').fontSize(8).fillColor('#1E293B').text(
          pdfSafeText(packet.conduct.principalComment || packet.conduct.councilDecision || 'Approved by School Administration.'),
          margin + 8,
          y + 42,
          { width: innerW - 16 }
        );
        y += 60;

        // Signature + Stamp + QR strip
        doc.rect(margin, y, innerW, 76).fill('#F8FAFC').stroke('#CBD5E1');
        if (qrBuffer) {
          doc.image(qrBuffer, margin + 8, y + 8, { width: 60 });
        }
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F2942').text(
          pdfSafeText(`Code: ${packet.verificationCode}`),
          margin + 76,
          y + 10
        );
        doc.font('Helvetica').fontSize(7.2).fillColor('#475569').text(
          pdfSafeText(`SHA-256: ${packet.snapshotHash.slice(0, 28)}...`),
          margin + 76,
          y + 24
        );
        doc.text(
          pdfSafeText(packet.school.issuerDeclaration),
          margin + 76,
          y + 38,
          { width: 220 }
        );

        // Authorized signature & stamp on the right
        const sigBlockX = W - margin - 185;
        if (stampBuf) {
          try {
            doc.image(stampBuf, sigBlockX - 64, y + 10, { fit: [54, 54] });
          } catch {
            // ignore
          }
        }
        if (sigBuf) {
          try {
            doc.image(sigBuf, sigBlockX + 10, y + 8, { fit: [130, 36] });
          } catch {
            // ignore
          }
        }
        const sigInfo = packet.signatures[0];
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A').text(
          pdfSafeText(sigInfo?.fullName || packet.school.authorizedSignatoryName || 'School Principal'),
          sigBlockX,
          y + 48,
          { width: 175, align: 'center' }
        );
        doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(
          pdfSafeText(sigInfo?.designation || packet.school.authorizedSignatoryTitle || 'Principal / Chef d’Établissement'),
          sigBlockX,
          y + 60,
          { width: 175, align: 'center' }
        );
      }

      // 3. BILINGUAL GRADING REFERENCE & PERFORMANCE GRID
      if (section === 'grading_reference' && packet.template.includeGradingReference) {
        startPage();
        let y = drawOfficialBilingualHeader(34);
        doc.rect(margin, y, innerW, 28).fill(bannerColor);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(11).text(
          'BILINGUAL GRADING REFERENCE & PERFORMANCE GRID / GRILLE D’ÉVALUATION',
          margin + 10,
          y + 8
        );
        y += 38;

        // 7-Band Scale Table
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F2942').text(
          pdfSafeText(`1. ${packet.gradingScale.nameEn} / ${packet.gradingScale.nameFr} (/${packet.gradingScale.maxScore})`),
          margin,
          y
        );
        y += 16;

        doc.rect(margin, y, innerW, 20).fill('#E2E8F0').stroke('#94A3B8');
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#0F172A');
        doc.text('Score Range', margin + 8, y + 6, { width: 92 });
        doc.text('Grade', margin + 104, y + 6, { width: 42, align: 'center' });
        doc.text('GPA', margin + 150, y + 6, { width: 36, align: 'center' });
        doc.text('Remark (EN)', margin + 194, y + 6, { width: 110 });
        doc.text(pdfSafeText('Appréciation (FR)'), margin + 308, y + 6, { width: 110 });
        doc.text('Status', margin + 422, y + 6, { width: 70 });
        y += 20;

        for (const band of packet.gradingScale.bands) {
          doc.rect(margin, y, innerW, 22).stroke('#CBD5E1');
          const leftSym = band.minInclusive ? '[' : '(';
          const rightSym = band.maxInclusive ? ']' : ')';
          doc.font('Helvetica').fontSize(8).fillColor('#0F172A');
          doc.text(`${leftSym}${band.minScore} - ${band.maxScore}${rightSym}`, margin + 8, y + 7, { width: 92 });
          doc.font('Helvetica-Bold').text(pdfSafeText(band.gradeLetter), margin + 104, y + 7, { width: 42, align: 'center' });
          doc.font('Helvetica').text(band.gpaPoints.toFixed(1), margin + 150, y + 7, { width: 36, align: 'center' });
          doc.text(pdfSafeText(band.remarkEn), margin + 194, y + 7, { width: 110 });
          doc.text(pdfSafeText(band.remarkFr), margin + 308, y + 7, { width: 110 });
          doc.text(band.isPassing ? 'PASS / ADMIS' : 'REMEDIAL', margin + 422, y + 7, { width: 70 });
          y += 22;
        }
        y += 18;

        // Competency Remarks
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F2942').text(
          '2. Competency Remarks / Appréciation par Compétences',
          margin,
          y
        );
        y += 16;
        for (const c of packet.competencyRemarks) {
          doc.rect(margin, y, innerW, 34).fill('#F8FAFC').stroke('#CBD5E1');
          doc.font('Helvetica-Bold').fontSize(8.2).fillColor(accentColor).text(
            pdfSafeText(`${c.code} (${c.minScore}–${c.maxScore}): ${c.labelEn} / ${c.labelFr}`),
            margin + 8,
            y + 6,
            { width: innerW - 16 }
          );
          doc.font('Helvetica').fontSize(7.6).fillColor('#475569').text(
            pdfSafeText(`${c.descriptionEn} / ${c.descriptionFr}`),
            margin + 8,
            y + 18,
            { width: innerW - 16 }
          );
          y += 38;
        }
        y += 12;

        // 4 Performance Levels
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F2942').text(
          '3. Performance Level Descriptors / Niveaux de Performance',
          margin,
          y
        );
        y += 16;
        for (const p of packet.performanceLevels) {
          if (y > H - 80) {
            doc.addPage();
            y = 36;
          }
          doc.rect(margin, y, innerW, 42).stroke('#CBD5E1');
          doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#0F172A').text(
            pdfSafeText(`${p.titleEn}  |  ${p.titleFr}`),
            margin + 8,
            y + 6,
            { width: innerW - 16 }
          );
          doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(
            pdfSafeText(`${p.summaryEn}\n${p.summaryFr}`),
            margin + 8,
            y + 18,
            { width: innerW - 16 }
          );
          y += 46;
        }
      }

      // 4. BILINGUAL TEACHER COMMENT BANK
      if (section === 'comment_bank' && packet.template.includeCommentBank) {
        startPage();
        let y = drawOfficialBilingualHeader(34);
        doc.rect(margin, y, innerW, 28).fill(bannerColor);
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(11).text(
          'BILINGUAL TEACHER COMMENT BANK / BANQUE D’APPRÉCIATIONS BILINGUES',
          margin + 10,
          y + 8
        );
        y += 38;

        for (const cat of packet.commentCategories) {
          if (y > H - 140) {
            doc.addPage();
            y = 36;
          }
          doc.rect(margin, y, innerW, 22).fill(cat.headerColor || '#1E3A8A');
          doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.5).text(
            pdfSafeText(`${cat.titleFr}  /  ${cat.titleEn}`),
            margin + 8,
            y + 7,
            { width: innerW - 16 }
          );
          y += 22;

          for (const item of cat.items) {
            if (y > H - 65) {
              doc.addPage();
              y = 36;
            }
            doc.rect(margin, y, innerW, 28).stroke('#CBD5E1');
            doc.font('Helvetica-Bold').fontSize(7.4).fillColor('#334155').text(
              pdfSafeText(item.code),
              margin + 6,
              y + 8,
              { width: 48 }
            );
            doc.font('Helvetica').fontSize(7.5).fillColor('#0F172A').text(
              pdfSafeText(item.commentFr),
              margin + 58,
              y + 6,
              { width: (innerW - 70) / 2 }
            );
            doc.text(
              pdfSafeText(item.commentEn),
              margin + 62 + (innerW - 70) / 2,
              y + 6,
              { width: (innerW - 70) / 2 }
            );
            y += 28;
          }
          y += 12;
        }
      }

      // 5. BACK COVER (respecting CoverLayoutConfig + multi-slot photos & captions)
      if (section === 'back_cover' && packet.template.includeBackCover) {
        startPage();
        const backCfg = coverLayout.back;
        if (backCfg.backgroundHex && backCfg.backgroundHex !== '#FFFFFF') {
          doc.rect(0, 0, W, H).fill(backCfg.backgroundHex);
          drawDraftWatermarkIfNeeded();
        }
        doc.rect(margin * 0.55, margin * 0.55, W - margin * 1.1, H - margin * 1.1)
          .lineWidth(Math.max(0.5, backCfg.borderWidthPt || 1.5))
          .stroke(backCfg.borderHex || bannerColor);

        const bBlock = (id: string) => backCfg.blocks.find((b) => b.id === id);
        const logoBlk = bBlock('back_logo');
        const headBlk = bBlock('back_headline');
        const bodyBlk = bBlock('back_body');
        const photosBlk = bBlock('school_photos');
        const contactBlk = bBlock('back_contact');

        let y = margin + 12;
        if (mainLogoBuf && (!logoBlk || logoBlk.visible)) {
          try {
            doc.image(mainLogoBuf, W / 2 - 32, y, { fit: [64, 64], align: 'center', valign: 'center' });
            y += 74;
          } catch {
            // ignore
          }
        }
        if (!headBlk || headBlk.visible) {
          doc.font('Helvetica-Bold').fontSize(headBlk?.fontSizePt || 15).fillColor(headBlk?.colorHex || bannerColor).text(
            pdfSafeText(headBlk?.customTextEn || packet.template.backCoverHeadlineEn || packet.school.name),
            margin,
            y,
            { width: innerW, align: headBlk?.align || 'center' }
          );
          y += 22;
          doc.font('Helvetica-Oblique').fontSize(11).fillColor(accentColor).text(
            pdfSafeText(headBlk?.customTextFr || packet.template.backCoverHeadlineFr || packet.school.slogan),
            margin,
            y,
            { width: innerW, align: headBlk?.align || 'center' }
          );
          y += 26;
        }

        if (!bodyBlk || bodyBlk.visible) {
          doc.rect(margin, y, innerW, 88).fill(bodyBlk?.bgHex || '#F8FAFC').stroke('#CBD5E1');
          doc.font('Helvetica').fontSize(bodyBlk?.fontSizePt || 9).fillColor(bodyBlk?.colorHex || '#1E293B').text(
            pdfSafeText(`${packet.template.backCoverBodyEn}\n\n${packet.template.backCoverBodyFr}`),
            margin + 12,
            y + 10,
            { width: innerW - 24 }
          );
          y += 102;
        }

        if (packet.template.backCoverProgrammes.length > 0) {
          doc.font('Helvetica-Bold').fontSize(10).fillColor(bannerColor).text(
            'ACADEMIC PROGRAMMES / FILIÈRES D’ENSEIGNEMENT',
            margin,
            y
          );
          y += 15;
          for (const prog of packet.template.backCoverProgrammes.slice(0, 8)) {
            doc.font('Helvetica').fontSize(8.8).fillColor('#334155').text(
              pdfSafeText(`• ${prog}`),
              margin + 10,
              y,
              { width: innerW - 20 }
            );
            y += 14;
          }
          y += 10;
        }

        // Real uploaded campus/lab/trade/workshop photos ONLY (never fabricate!)
        const captions = backCfg.photoCaptions || {};
        const realPhotoSlots = [
          { buf: campusBuf, caption: captions.CAMPUS_PHOTO || 'Main Campus' },
          { buf: labBuf, caption: captions.LAB_PHOTO || 'Science & Computing Lab' },
          { buf: campus2Buf, caption: captions.CAMPUS_PHOTO_2 || 'Academic Block II' },
          { buf: tradeBuf, caption: captions.TRADE_PHOTO || 'Trade Showcase' },
          { buf: workshopBuf, caption: captions.WORKSHOP_PHOTO || 'Practical Workshop' },
        ].filter((p): p is { buf: Buffer; caption: string } => Boolean(p.buf));

        if (realPhotoSlots.length > 0 && (!photosBlk || photosBlk.visible)) {
          const displayed = realPhotoSlots.slice(0, 4);
          const cols = displayed.length === 1 ? 1 : 2;
          const photoW = cols === 2 ? (innerW - 14) / 2 : innerW * 0.65;
          const startX = cols === 2 ? margin : (W - photoW) / 2;
          const boxH = displayed.length > 2 ? 96 : 132;
          displayed.forEach((slot, idx) => {
            const col = idx % 2;
            const row = Math.floor(idx / 2);
            const px = cols === 1 ? startX : startX + col * (photoW + 14);
            const py = y + row * (boxH + 22);
            if (py + boxH + 16 < H - margin - 102) {
              try {
                doc.rect(px, py, photoW, boxH).stroke('#CBD5E1');
                doc.image(slot.buf, px + 2, py + 2, { fit: [photoW - 4, boxH - 4], align: 'center', valign: 'center' });
                doc.font('Helvetica').fontSize(7.2).fillColor('#475569').text(
                  pdfSafeText(slot.caption),
                  px,
                  py + boxH + 3,
                  { width: photoW, align: 'center' }
                );
              } catch {
                // ignore
              }
            }
          });
        }

        // Contact Block at bottom of back cover
        if (!contactBlk || contactBlk.visible) {
          const cY = H - margin - 94;
          doc.rect(margin, cY, innerW, 88).fill(contactBlk?.bgHex || bannerColor);
          doc.fillColor(contactBlk?.colorHex || '#FFFFFF').font('Helvetica-Bold').fontSize(10.5).text(
            pdfSafeText(packet.school.name),
            margin + 14,
            cY + 12
          );
          doc.font('Helvetica').fontSize(8.5).fillColor('#E2E8F0').text(
            pdfSafeText(
              [
                packet.school.address,
                packet.school.city,
                packet.school.region,
                packet.school.country,
              ]
                .filter(Boolean)
                .join(', ')
            ),
            margin + 14,
            cY + 29
          );
          doc.text(
            pdfSafeText(
              [
                packet.school.phone ? `Tel: ${packet.school.phone}` : '',
                packet.school.email ? `Email: ${packet.school.email}` : '',
                packet.school.website ? `Web: ${packet.school.website}` : '',
              ]
                .filter(Boolean)
                .join('  |  ')
            ),
            margin + 14,
            cY + 46
          );
          doc.fontSize(7.5).fillColor('#CBD5E1').text(
            pdfSafeText(`Document Ref: ${packet.verificationCode} · SHA-256: ${packet.snapshotHash.slice(0, 24)}...`),
            margin + 14,
            cY + 66
          );
        }
      }
    }

    doc.end();
  });
}

export async function transitionReportCardWorkflow(params: {
  schoolId: number;
  studentId: number;
  academicYearId?: number | null;
  term: string;
  action: 'SUBMIT' | 'VERIFY' | 'APPROVE' | 'PUBLISH' | 'RETURN' | 'AMEND';
  actorUser: { id: number; role: string };
  classTeacherComment?: string;
  principalComment?: string;
  councilDecision?: string;
  returnReason?: string;
  amendmentReason?: string;
  baseUrl?: string;
}): Promise<{
  recordId: number;
  workflowStatus: string;
  versionNumber: number;
  verificationCode: string;
  pdfFileUuid?: string;
}> {
  const { schoolId, studentId, term, action, actorUser } = params;
  const student = (await db
    .prepare(`SELECT id, class_id, academic_year_id FROM students WHERE id = ? AND school_id = ?`)
    .get(studentId, schoolId)) as { id: number; class_id: number | null; academic_year_id: number | null } | undefined;
  if (!student) {
    throw new Error('Student not found.');
  }

  const academicYearId = params.academicYearId ?? student.academic_year_id;
  if (!academicYearId) {
    throw new ReportCardValidationError('Student is not assigned to an academic year.');
  }

  let existing = (await db
    .prepare(
      `SELECT * FROM report_card_records
       WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
    )
    .get(schoolId, studentId, academicYearId, term)) as Record<string, unknown> | undefined;

  // Ensure initial record exists before state checks
  if (!existing) {
    if (action === 'AMEND') {
      throw new ReportCardValidationError('Only a published report card can be amended.');
    }
    const packet = await buildStudentReportCardPacket({
      schoolId,
      studentId,
      academicYearId,
      term,
      actorUser,
      baseUrl: params.baseUrl,
    });
    const ins = await db
      .prepare(
        `INSERT INTO report_card_records (
          school_id, student_id, academic_year_id, class_id, term, verification_code,
          qr_payload, snapshot_json, snapshot_hash, weighted_average, total_coefficient,
          subject_count, status, workflow_status, version_number, language_mode,
          currency_code, currency_snapshot, grading_scale_id, template_id, issued_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VALID', 'DRAFT', 1, ?, ?, ?, ?, ?, ?, datetime('now'))`
      )
      .run(
        schoolId,
        studentId,
        academicYearId,
        student.class_id,
        term,
        packet.verificationCode,
        packet.qrPayload,
        JSON.stringify(packet.subjects),
        packet.snapshotHash,
        packet.summary.weightedAverage,
        packet.summary.totalCoefficient,
        packet.summary.subjectCount,
        packet.languageMode,
        packet.currency.code,
        packet.currency.code,
        packet.gradingScale.id,
        packet.template.id,
        actorUser.id
      );
    existing = (await db
      .prepare(`SELECT * FROM report_card_records WHERE id = ?`)
      .get(Number(ins.lastInsertRowid))) as Record<string, unknown>;
  }

  const recordId = Number(existing.id);
  const currentStatus = String(existing.workflow_status || 'DRAFT');
  const currentVer = Number(existing.version_number ?? 1);

  if (action === 'RETURN') {
    const reason = String(params.returnReason || '').trim();
    if (!reason) {
      throw new ReportCardValidationError('A return reason is required when returning a report card for correction.');
    }
    await db
      .prepare(
        `UPDATE report_card_records SET
          workflow_status = 'RETURNED',
          returned_by = ?,
          returned_at = datetime('now'),
          return_reason = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(actorUser.id, reason, recordId);

    await logAudit({
      schoolId,
      actorUserId: actorUser.id,
      entityType: 'report_card_record',
      entityId: recordId,
      action: 'REPORT_CARD_RETURNED',
      details: { studentId, term, version: currentVer, reason },
    });

    return {
      recordId,
      workflowStatus: 'RETURNED',
      versionNumber: currentVer,
      verificationCode: String(existing.verification_code),
    };
  }

  if (action === 'AMEND') {
    if (currentStatus !== 'PUBLISHED') {
      throw new ReportCardValidationError('Only a PUBLISHED report card can be amended.');
    }
    const reason = String(params.amendmentReason || '').trim();
    if (!reason) {
      throw new ReportCardValidationError('An amendmentReason is required to create an amended draft version.');
    }
    const nextVer = currentVer + 1;
    await db
      .prepare(
        `UPDATE report_card_records SET
          workflow_status = 'DRAFT',
          version_number = ?,
          amendment_reason = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(nextVer, reason, recordId);

    await logAudit({
      schoolId,
      actorUserId: actorUser.id,
      entityType: 'report_card_record',
      entityId: recordId,
      action: 'REPORT_CARD_AMENDED',
      details: { studentId, term, previousVersion: currentVer, newVersion: nextVer, reason },
    });

    return {
      recordId,
      workflowStatus: 'DRAFT',
      versionNumber: nextVer,
      verificationCode: String(existing.verification_code),
    };
  }

  if (action === 'SUBMIT') {
    if (!['DRAFT', 'RETURNED'].includes(currentStatus)) {
      throw new ReportCardValidationError(`Cannot submit report card from status ${currentStatus}.`);
    }
    await db
      .prepare(
        `UPDATE report_card_records SET
          workflow_status = 'SUBMITTED',
          class_teacher_comment = COALESCE(NULLIF(?, ''), class_teacher_comment),
          return_reason = '',
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(String(params.classTeacherComment || '').trim(), recordId);

    await logAudit({
      schoolId,
      actorUserId: actorUser.id,
      entityType: 'report_card_record',
      entityId: recordId,
      action: 'REPORT_CARD_SUBMITTED',
      details: { studentId, term, version: currentVer },
    });

    return {
      recordId,
      workflowStatus: 'SUBMITTED',
      versionNumber: currentVer,
      verificationCode: String(existing.verification_code),
    };
  }

  if (action === 'VERIFY') {
    if (!['DRAFT', 'SUBMITTED', 'RETURNED'].includes(currentStatus)) {
      throw new ReportCardValidationError(`Cannot verify report card from status ${currentStatus}.`);
    }
    await db
      .prepare(
        `UPDATE report_card_records SET
          workflow_status = 'VERIFIED',
          verified_by = ?,
          verified_at = datetime('now'),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(actorUser.id, recordId);

    await logAudit({
      schoolId,
      actorUserId: actorUser.id,
      entityType: 'report_card_record',
      entityId: recordId,
      action: 'REPORT_CARD_VERIFIED',
      details: { studentId, term, version: currentVer },
    });

    return {
      recordId,
      workflowStatus: 'VERIFIED',
      versionNumber: currentVer,
      verificationCode: String(existing.verification_code),
    };
  }

  if (action === 'APPROVE') {
    if (!['DRAFT', 'SUBMITTED', 'VERIFIED'].includes(currentStatus)) {
      throw new ReportCardValidationError(`Cannot approve report card from status ${currentStatus}.`);
    }
    await db
      .prepare(
        `UPDATE report_card_records SET
          workflow_status = 'APPROVED',
          approved_by = ?,
          approved_at = datetime('now'),
          principal_comment = COALESCE(NULLIF(?, ''), principal_comment),
          council_decision = COALESCE(NULLIF(?, ''), council_decision),
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        actorUser.id,
        String(params.principalComment || '').trim(),
        String(params.councilDecision || '').trim(),
        recordId
      );

    await logAudit({
      schoolId,
      actorUserId: actorUser.id,
      entityType: 'report_card_record',
      entityId: recordId,
      action: 'REPORT_CARD_APPROVED',
      details: { studentId, term, version: currentVer },
    });

    return {
      recordId,
      workflowStatus: 'APPROVED',
      versionNumber: currentVer,
      verificationCode: String(existing.verification_code),
    };
  }

  // PUBLISH
  if (!['APPROVED', 'VERIFIED', 'SUBMITTED'].includes(currentStatus)) {
    throw new ReportCardValidationError(
      `Report card must be submitted/verified/approved before publishing (current status: ${currentStatus}).`
    );
  }

  if (params.classTeacherComment || params.principalComment || params.councilDecision) {
    await db
      .prepare(
        `UPDATE student_conduct_evaluations SET
          class_teacher_comment = COALESCE(NULLIF(?, ''), class_teacher_comment),
          principal_comment = COALESCE(NULLIF(?, ''), principal_comment),
          council_decision = COALESCE(NULLIF(?, ''), council_decision),
          updated_at = datetime('now')
         WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
      )
      .run(
        String(params.classTeacherComment || '').trim(),
        String(params.principalComment || '').trim(),
        String(params.councilDecision || '').trim(),
        schoolId,
        studentId,
        academicYearId,
        term
      );
  }

  // Force live packet build using force-live reader (bypassing published frozen lookup since we're publishing currentVer)
  const packet = await buildStudentReportCardPacket({
    schoolId,
    studentId,
    academicYearId,
    term,
    actorUser,
    baseUrl: params.baseUrl,
  });

  packet.workflowStatus = 'PUBLISHED';
  packet.versionNumber = currentVer;
  packet.publishedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
  if (params.classTeacherComment) packet.conduct.classTeacherComment = params.classTeacherComment;
  if (params.principalComment) packet.conduct.principalComment = params.principalComment;
  if (params.councilDecision) packet.conduct.councilDecision = params.councilDecision;

  const [pdfBuffer, docxBuffer] = await Promise.all([
    generateMultiPageReportCardPdf(packet),
    generateMultiPageReportCardDocx(packet),
  ]);
  const docSha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
  packet.documentSha256 = docSha256;

  const cloudObj = await uploadCloudObject({
    schoolId,
    ownerUserId: actorUser.id,
    bucket: 'generated-pdfs',
    entityType: 'report_card_pdf',
    entityId: `${recordId}_v${currentVer}`,
    originalFilename: `report-card-${packet.student.studentRegNo}-${term.replace(/\s+/g, '_')}-v${currentVer}.pdf`,
    buffer: pdfBuffer,
    mimeType: 'application/pdf',
    ext: '.pdf',
  });

  const docxCloudObj = await uploadCloudObject({
    schoolId,
    ownerUserId: actorUser.id,
    bucket: 'generated-pdfs',
    entityType: 'report_card_docx',
    entityId: `${recordId}_v${currentVer}`,
    originalFilename: `report-card-${packet.student.studentRegNo}-${term.replace(/\s+/g, '_')}-v${currentVer}.docx`,
    buffer: docxBuffer,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ext: '.docx',
  });

  const packetJson = JSON.stringify(packet);

  await db.transaction(async () => {
    await db
      .prepare(
        `UPDATE report_card_records SET
          workflow_status = 'PUBLISHED',
          status = 'VALID',
          published_by = ?,
          published_at = datetime('now'),
          document_sha256 = ?,
          snapshot_hash = ?,
          weighted_average = ?,
          total_coefficient = ?,
          subject_count = ?,
          language_mode = ?,
          currency_code = ?,
          currency_snapshot = ?,
          grading_scale_id = ?,
          template_id = ?,
          class_rank = ?,
          class_size = ?,
          class_average = ?,
          class_highest_avg = ?,
          class_lowest_avg = ?,
          annual_average = ?,
          council_decision = ?,
          class_teacher_comment = ?,
          principal_comment = ?,
          frozen_grading_scale_json = ?,
          frozen_template_json = ?,
          frozen_comment_bank_json = ?,
          frozen_branding_json = ?,
          frozen_conduct_json = ?,
          frozen_signatures_json = ?,
          pdf_file_uuid = ?,
          pdf_stored_filename = ?,
          docx_file_uuid = ?,
          docx_stored_filename = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        actorUser.id,
        docSha256,
        packet.snapshotHash,
        packet.summary.weightedAverage,
        packet.summary.totalCoefficient,
        packet.summary.subjectCount,
        packet.languageMode,
        packet.currency.code,
        packet.currency.code,
        packet.gradingScale.id,
        packet.template.id,
        packet.summary.classRank,
        packet.summary.classSize,
        packet.summary.classAverage,
        packet.summary.classHighestAvg,
        packet.summary.classLowestAvg,
        packet.summary.annualAverage,
        packet.conduct.councilDecision,
        packet.conduct.classTeacherComment,
        packet.conduct.principalComment,
        JSON.stringify(packet.gradingScale),
        JSON.stringify(packet.template),
        JSON.stringify(packet.commentCategories),
        JSON.stringify(packet.brandingAssets),
        JSON.stringify(packet.conduct),
        JSON.stringify(packet.signatures),
        cloudObj.file_uuid,
        cloudObj.object_key,
        docxCloudObj.file_uuid,
        docxCloudObj.object_key,
        recordId
      );

    await db
      .prepare(
        `INSERT INTO report_card_versions (
          school_id, record_id, student_id, academic_year_id, term, version_number,
          workflow_status, amendment_reason, verification_code, snapshot_hash, document_sha256,
          weighted_average, total_coefficient, language_mode, currency_code,
          packet_json, pdf_file_uuid, pdf_stored_filename, docx_file_uuid, docx_stored_filename, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, 'PUBLISHED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(record_id, version_number) DO UPDATE SET
          workflow_status = 'PUBLISHED',
          snapshot_hash = excluded.snapshot_hash,
          document_sha256 = excluded.document_sha256,
          weighted_average = excluded.weighted_average,
          total_coefficient = excluded.total_coefficient,
          packet_json = excluded.packet_json,
          pdf_file_uuid = excluded.pdf_file_uuid,
          pdf_stored_filename = excluded.pdf_stored_filename,
          docx_file_uuid = excluded.docx_file_uuid,
          docx_stored_filename = excluded.docx_stored_filename`
      )
      .run(
        schoolId,
        recordId,
        studentId,
        academicYearId,
        term,
        currentVer,
        String(existing.amendment_reason || ''),
        packet.verificationCode,
        packet.snapshotHash,
        docSha256,
        packet.summary.weightedAverage,
        packet.summary.totalCoefficient,
        packet.languageMode,
        packet.currency.code,
        packetJson,
        cloudObj.file_uuid,
        cloudObj.object_key,
        docxCloudObj.file_uuid,
        docxCloudObj.object_key,
        actorUser.id
      );

    await db
      .prepare(
        `UPDATE academic_results
         SET is_published = 1, submission_status = 'PUBLISHED'
         WHERE school_id = ? AND student_id = ? AND academic_year_id = ? AND term = ?`
      )
      .run(schoolId, studentId, academicYearId, term);
  });

  await logAudit({
    schoolId,
    actorUserId: actorUser.id,
    entityType: 'report_card_record',
    entityId: recordId,
    action: 'REPORT_CARD_PUBLISHED',
    details: {
      studentId,
      term,
      version: currentVer,
      pdfFileUuid: cloudObj.file_uuid,
      docxFileUuid: docxCloudObj.file_uuid,
      docSha256,
    },
  });

  return {
    recordId,
    workflowStatus: 'PUBLISHED',
    versionNumber: currentVer,
    verificationCode: packet.verificationCode,
    pdfFileUuid: cloudObj.file_uuid,
  };
}
