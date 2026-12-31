import { db } from '../db.ts';

export interface DefaultGradingBandSeed {
  min_score: number;
  max_score: number;
  min_inclusive: number;
  max_inclusive: number;
  grade_letter: string;
  gpa_points: number;
  remark_en: string;
  remark_fr: string;
  description_en: string;
  description_fr: string;
  is_passing: number;
  color_hex: string;
  sort_order: number;
}

export const DEFAULT_REPORT_CARD_BANDS: DefaultGradingBandSeed[] = [
  {
    min_score: 18,
    max_score: 20,
    min_inclusive: 1,
    max_inclusive: 1,
    grade_letter: 'A+',
    gpa_points: 4.0,
    remark_en: 'Excellent',
    remark_fr: 'Excellent',
    description_en: 'Outstanding mastery of learning objectives and independent analytical rigor.',
    description_fr: 'Maîtrise exceptionnelle des objectifs et rigueur analytique remarquable.',
    is_passing: 1,
    color_hex: '#15803D',
    sort_order: 1,
  },
  {
    min_score: 16,
    max_score: 18,
    min_inclusive: 1,
    max_inclusive: 0,
    grade_letter: 'A',
    gpa_points: 3.7,
    remark_en: 'Very Good',
    remark_fr: 'Très Bien',
    description_en: 'Thorough understanding of concepts with consistent precision.',
    description_fr: 'Compréhension approfondie des notions avec une grande régularité.',
    is_passing: 1,
    color_hex: '#16A34A',
    sort_order: 2,
  },
  {
    min_score: 15,
    max_score: 16,
    min_inclusive: 1,
    max_inclusive: 0,
    grade_letter: 'B+',
    gpa_points: 3.3,
    remark_en: 'Good+',
    remark_fr: 'Bien+',
    description_en: 'Strong competence and steady engagement across assessments.',
    description_fr: 'Solides compétences et engagement soutenu lors des évaluations.',
    is_passing: 1,
    color_hex: '#0D9488',
    sort_order: 3,
  },
  {
    min_score: 14,
    max_score: 15,
    min_inclusive: 1,
    max_inclusive: 0,
    grade_letter: 'B',
    gpa_points: 3.0,
    remark_en: 'Good',
    remark_fr: 'Bien',
    description_en: 'Solid command of core subject competencies.',
    description_fr: 'Bonne maîtrise des compétences fondamentales de la discipline.',
    is_passing: 1,
    color_hex: '#0284C7',
    sort_order: 4,
  },
  {
    min_score: 12,
    max_score: 14,
    min_inclusive: 1,
    max_inclusive: 0,
    grade_letter: 'C+',
    gpa_points: 2.5,
    remark_en: 'Fairly Good',
    remark_fr: 'Assez Bien',
    description_en: 'Satisfactory attainment; further practice will sharpen accuracy.',
    description_fr: 'Résultats satisfaisants ; un entraînement régulier consolidera les acquis.',
    is_passing: 1,
    color_hex: '#2563EB',
    sort_order: 5,
  },
  {
    min_score: 10,
    max_score: 12,
    min_inclusive: 1,
    max_inclusive: 0,
    grade_letter: 'C',
    gpa_points: 2.0,
    remark_en: 'Average / Pass',
    remark_fr: 'Passable',
    description_en: 'Minimum passing standard met; structured revision recommended.',
    description_fr: 'Seuil de réussite atteint ; des révisions régulières sont conseillées.',
    is_passing: 1,
    color_hex: '#D97706',
    sort_order: 6,
  },
  {
    min_score: 0,
    max_score: 10,
    min_inclusive: 1,
    max_inclusive: 0,
    grade_letter: 'D',
    gpa_points: 0.0,
    remark_en: 'Needs Improvement',
    remark_fr: 'Insuffisant',
    description_en: 'Below passing threshold; targeted remedial support required.',
    description_fr: 'En dessous du seuil requis ; un soutien pédagogique ciblé est nécessaire.',
    is_passing: 0,
    color_hex: '#DC2626',
    sort_order: 7,
  },
];

export const DEFAULT_COMPETENCY_REMARKS = [
  {
    code: 'CTBA',
    label_en: 'Competency Very Well Acquired',
    label_fr: 'Compétence Très Bien Acquise',
    description_en: 'Demonstrates autonomous, accurate, and transferable mastery across complex tasks.',
    description_fr: 'Démontre une maîtrise autonome, rigoureuse et transférable dans des situations complexes.',
    min_score: 18,
    max_score: 20,
    sort_order: 1,
  },
  {
    code: 'CBA',
    label_en: 'Competency Well Acquired',
    label_fr: 'Compétence Bien Acquise',
    description_en: 'Applies expected methods reliably with minimal guidance.',
    description_fr: 'Applique les méthodes attendues avec fiabilité et autonomie.',
    min_score: 16,
    max_score: 17.99,
    sort_order: 2,
  },
  {
    code: 'CA',
    label_en: 'Competency Acquired',
    label_fr: 'Compétence Acquise',
    description_en: 'Satisfies standard curriculum requirements accurately.',
    description_fr: 'Répond correctement aux exigences du programme officiel.',
    min_score: 14,
    max_score: 15.99,
    sort_order: 3,
  },
  {
    code: 'CMA',
    label_en: 'Competency Moderately Acquired',
    label_fr: 'Compétence Moyennement Acquise',
    description_en: 'Core skills emerging; requires guided consolidation and homework follow-up.',
    description_fr: 'Notions de base en cours d’acquisition ; nécessite consolidation et suivi régulier.',
    min_score: 10,
    max_score: 13.99,
    sort_order: 4,
  },
  {
    code: 'CNA',
    label_en: 'Competency Not Yet Acquired',
    label_fr: 'Compétence Non Acquise',
    description_en: 'Foundational gaps remain; immediate remediation and parent partnership advised.',
    description_fr: 'Lacunes fondamentales persistantes ; remédiation immédiate et suivi parental requis.',
    min_score: 0,
    max_score: 9.99,
    sort_order: 5,
  },
];

export const DEFAULT_PERFORMANCE_LEVELS = [
  {
    level_key: 'EXCELLENT',
    title_en: 'Level 4 — Distinction & Honours',
    title_fr: 'Niveau 4 — Excellence & Tableau d’Honneur',
    summary_en: '16.00 – 20.00 (/20): Consistently high attainment across coursework, practicals, and term exams.',
    summary_fr: '16,00 – 20,00 (/20) : Excellence constante dans les évaluations continues, travaux pratiques et examens.',
    min_score: 16,
    max_score: 20,
    sort_order: 1,
  },
  {
    level_key: 'PROFICIENT',
    title_en: 'Level 3 — Proficient Achievement',
    title_fr: 'Niveau 3 — Maîtrise Satisfaisante',
    summary_en: '13.00 – 15.99 (/20): Sound grasp of subject concepts and reliable exam technique.',
    summary_fr: '13,00 – 15,99 (/20) : Bonne assimilation des notions et méthode d’évaluation solide.',
    min_score: 13,
    max_score: 15.99,
    sort_order: 2,
  },
  {
    level_key: 'DEVELOPING',
    title_en: 'Level 2 — Standard Passing Attainment',
    title_fr: 'Niveau 2 — Acquis Passables',
    summary_en: '10.00 – 12.99 (/20): Meets minimum progression standard; regular exercise practice encouraged.',
    summary_fr: '10,00 – 12,99 (/20) : Niveau de passage atteint ; exercices quotidiens vivement encouragés.',
    min_score: 10,
    max_score: 12.99,
    sort_order: 3,
  },
  {
    level_key: 'BEGINNING',
    title_en: 'Level 1 — Academic Support Required',
    title_fr: 'Niveau 1 — Remédiation Requise',
    summary_en: '0.00 – 9.99 (/20): Below progression requirement; structured tutoring and revision plan needed.',
    summary_fr: '0,00 – 9,99 (/20) : Moyenne insuffisante ; plan de rattrapage et encadrement rapproché requis.',
    min_score: 0,
    max_score: 9.99,
    sort_order: 4,
  },
];

export const DEFAULT_COMMENT_CATEGORIES = [
  {
    code: 'ACADEMIC_FR',
    title_en: 'Francophone Academic Appreciation',
    title_fr: 'Appréciations Académiques (Section Francophone)',
    description_en: 'Standardized bilingual remarks for academic subject performance.',
    description_fr: 'Observations normalisées sur la progression scolaire et les résultats par matière.',
    header_color: '#1E3A8A',
    sort_order: 1,
  },
  {
    code: 'ACADEMIC_EN',
    title_en: 'Anglophone Academic Appreciation',
    title_fr: 'Évaluation Pédagogique (Section Anglophone)',
    description_en: 'Structured English/French feedback for GCE, Primary & Technical coursework.',
    description_fr: 'Commentaires bilingues pour les évaluations de cours, travaux pratiques et examens.',
    header_color: '#B45309',
    sort_order: 2,
  },
  {
    code: 'CONDUCT_DISCIPLINE',
    title_en: 'Conduct, Attendance & Citizenship',
    title_fr: 'Conduite, Assiduité & Vie Scolaire',
    description_en: 'Behavioural observations, punctuality, and respect for school regulations.',
    description_fr: 'Discipline, ponctualité, respect du règlement intérieur et esprit de camaraderie.',
    header_color: '#0F766E',
    sort_order: 3,
  },
  {
    code: 'CLASS_COUNCIL',
    title_en: 'Class Council & Promotion Decisions',
    title_fr: 'Décisions du Conseil de Classe',
    description_en: 'Official term commendations, warnings, and end-of-year council recommendations.',
    description_fr: 'Encouragements, félicitations, avertissements et orientations du conseil de classe.',
    header_color: '#334155',
    sort_order: 4,
  },
];

export const DEFAULT_COMMENT_ITEMS: Array<{
  categoryCode: string;
  code: string;
  comment_en: string;
  comment_fr: string;
  tag: string;
  min_score: number | null;
  max_score: number | null;
  is_positive: number;
  sort_order: number;
}> = [
  {
    categoryCode: 'ACADEMIC_FR',
    code: 'ACFR_01',
    comment_en: 'Outstanding academic term; demonstrates curiosity and exemplary rigor.',
    comment_fr: 'Excellent trimestre ; fait preuve de curiosité intellectuelle et d’une rigueur exemplaire.',
    tag: 'HONOURS',
    min_score: 16,
    max_score: 20,
    is_positive: 1,
    sort_order: 1,
  },
  {
    categoryCode: 'ACADEMIC_FR',
    code: 'ACFR_02',
    comment_en: 'Very good progress; sustained participation and thorough written work.',
    comment_fr: 'Très bon travail ; participation active et devoirs écrits soignés tout au long du trimestre.',
    tag: 'ENCOURAGEMENT',
    min_score: 14,
    max_score: 15.99,
    is_positive: 1,
    sort_order: 2,
  },
  {
    categoryCode: 'ACADEMIC_FR',
    code: 'ACFR_03',
    comment_en: 'Satisfactory results overall; regular personal study can raise results further.',
    comment_fr: 'Ensemble convenable ; un travail personnel plus régulier permettra de progresser davantage.',
    tag: 'STEADY',
    min_score: 10,
    max_score: 13.99,
    is_positive: 1,
    sort_order: 3,
  },
  {
    categoryCode: 'ACADEMIC_FR',
    code: 'ACFR_04',
    comment_en: 'Insufficient attainment; urgent academic catch-up and close supervision needed.',
    comment_fr: 'Résultats insuffisants ; un rattrapage urgent et un suivi rigoureux à domicile s’imposent.',
    tag: 'REMEDIAL',
    min_score: 0,
    max_score: 9.99,
    is_positive: 0,
    sort_order: 4,
  },
  {
    categoryCode: 'ACADEMIC_EN',
    code: 'ACEN_01',
    comment_en: 'Distinctive mastery of core principles and laboratory applications.',
    comment_fr: 'Maîtrise remarquable des notions fondamentales et des applications pratiques.',
    tag: 'DISTINCTION',
    min_score: 16,
    max_score: 20,
    is_positive: 1,
    sort_order: 1,
  },
  {
    categoryCode: 'ACADEMIC_EN',
    code: 'ACEN_02',
    comment_en: 'Consistent effort and clear expression; keep building analytical confidence.',
    comment_fr: 'Effort constant et expression claire ; poursuivre dans cette dynamique constructive.',
    tag: 'PROFICIENT',
    min_score: 13,
    max_score: 15.99,
    is_positive: 1,
    sort_order: 2,
  },
  {
    categoryCode: 'ACADEMIC_EN',
    code: 'ACEN_03',
    comment_en: 'Capable student, though revision before summative tests must improve.',
    comment_fr: 'Élève capable, mais la préparation des compositions doit être intensifiée.',
    tag: 'DEVELOPING',
    min_score: 10,
    max_score: 12.99,
    is_positive: 1,
    sort_order: 3,
  },
  {
    categoryCode: 'ACADEMIC_EN',
    code: 'ACEN_04',
    comment_en: 'Struggling with foundational skills; extra tutoring and daily exercises advised.',
    comment_fr: 'Difficultés sur les bases ; cours de soutien et exercices quotidiens vivement conseillés.',
    tag: 'SUPPORT',
    min_score: 0,
    max_score: 9.99,
    is_positive: 0,
    sort_order: 4,
  },
  {
    categoryCode: 'CONDUCT_DISCIPLINE',
    code: 'COND_01',
    comment_en: 'Exemplary conduct, punctual attendance, and respectful classroom leadership.',
    comment_fr: 'Conduite exemplaire, ponctualité irréprochable et attitude respectueuse en classe.',
    tag: 'EXEMPLARY',
    min_score: 14,
    max_score: 20,
    is_positive: 1,
    sort_order: 1,
  },
  {
    categoryCode: 'CONDUCT_DISCIPLINE',
    code: 'COND_02',
    comment_en: 'Good behaviour and positive cooperation with peers and teaching staff.',
    comment_fr: 'Bonne conduite et esprit de coopération satisfaisant avec les camarades et enseignants.',
    tag: 'GOOD',
    min_score: 10,
    max_score: 20,
    is_positive: 1,
    sort_order: 2,
  },
  {
    categoryCode: 'CONDUCT_DISCIPLINE',
    code: 'COND_03',
    comment_en: 'Frequent lateness or distractions observed; stricter punctuality expected.',
    comment_fr: 'Retards ou bavardages répétés ; une plus grande discipline et assiduité sont attendues.',
    tag: 'CAUTION',
    min_score: 0,
    max_score: 13.99,
    is_positive: 0,
    sort_order: 3,
  },
  {
    categoryCode: 'CLASS_COUNCIL',
    code: 'CNCL_01',
    comment_en: 'Honour Roll & Congratulations of the Class Council.',
    comment_fr: 'Tableau d’Honneur et Félicitations du Conseil de Classe.',
    tag: 'FELICITATIONS',
    min_score: 16,
    max_score: 20,
    is_positive: 1,
    sort_order: 1,
  },
  {
    categoryCode: 'CLASS_COUNCIL',
    code: 'CNCL_02',
    comment_en: 'Encouragements of the Class Council — keep up steady momentum.',
    comment_fr: 'Encouragements du Conseil de Classe — maintenir ces bons efforts.',
    tag: 'ENCOURAGEMENTS',
    min_score: 13,
    max_score: 15.99,
    is_positive: 1,
    sort_order: 2,
  },
  {
    categoryCode: 'CLASS_COUNCIL',
    code: 'CNCL_03',
    comment_en: 'Academic Warning issued — close parent-teacher follow-up required.',
    comment_fr: 'Avertissement Travail — suivi étroit entre la famille et l’établissement requis.',
    tag: 'WARNING',
    min_score: 0,
    max_score: 9.99,
    is_positive: 0,
    sort_order: 3,
  },
];

export async function seedSchoolReportCardDefaults(schoolId: number): Promise<void> {
  // 1. Default Grading Scale + 7 Non-Overlapping Bands
  const existingScale = (await db
    .prepare(`SELECT id FROM grading_scales WHERE school_id = ? LIMIT 1`)
    .get(schoolId)) as { id: number } | undefined;

  if (!existingScale) {
    const scaleRes = await db
      .prepare(
        `INSERT INTO grading_scales (school_id, name_en, name_fr, education_system, pathway_type, max_score, passing_score, is_default, is_active)
         VALUES (?, ?, ?, 'ALL', 'ALL', 20, 10, 1, 1)`
      )
      .run(
        schoolId,
        'Bilingual 20-Point Reference Scale',
        'Barème Bilingue sur 20 Points'
      );
    const scaleId = Number(scaleRes.lastInsertRowid);
    for (const band of DEFAULT_REPORT_CARD_BANDS) {
      await db
        .prepare(
          `INSERT INTO grading_scale_bands (
            scale_id, school_id, min_score, max_score, min_inclusive, max_inclusive,
            grade_letter, gpa_points, remark_en, remark_fr, description_en, description_fr,
            is_passing, color_hex, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          scaleId,
          schoolId,
          band.min_score,
          band.max_score,
          band.min_inclusive,
          band.max_inclusive,
          band.grade_letter,
          band.gpa_points,
          band.remark_en,
          band.remark_fr,
          band.description_en,
          band.description_fr,
          band.is_passing,
          band.color_hex,
          band.sort_order
        );
    }
  }

  // 2. Competency Remarks
  for (const cr of DEFAULT_COMPETENCY_REMARKS) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO competency_remarks
          (school_id, code, label_en, label_fr, description_en, description_fr, min_score, max_score, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(schoolId, cr.code, cr.label_en, cr.label_fr, cr.description_en, cr.description_fr, cr.min_score, cr.max_score, cr.sort_order);
  }

  // 3. Performance Level Descriptions
  for (const pl of DEFAULT_PERFORMANCE_LEVELS) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO performance_level_descriptions
          (school_id, level_key, title_en, title_fr, summary_en, summary_fr, min_score, max_score, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(schoolId, pl.level_key, pl.title_en, pl.title_fr, pl.summary_en, pl.summary_fr, pl.min_score, pl.max_score, pl.sort_order);
  }

  // 4. Teacher Comment Categories & Comment Bank
  for (const cat of DEFAULT_COMMENT_CATEGORIES) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO teacher_comment_categories
          (school_id, code, title_en, title_fr, description_en, description_fr, header_color, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(schoolId, cat.code, cat.title_en, cat.title_fr, cat.description_en, cat.description_fr, cat.header_color, cat.sort_order);
  }

  const catRows = (await db
    .prepare(`SELECT id, code FROM teacher_comment_categories WHERE school_id = ?`)
    .all(schoolId)) as Array<{ id: number; code: string }>;
  const catMap = new Map(catRows.map((c) => [c.code, c.id]));

  const existingCommentsCount = await db
    .prepare(`SELECT COUNT(*) AS cnt FROM teacher_comment_bank WHERE school_id = ?`)
    .get<{ cnt: number }>(schoolId);
  if (Number(existingCommentsCount?.cnt ?? 0) === 0) {
    for (const item of DEFAULT_COMMENT_ITEMS) {
      const catId = catMap.get(item.categoryCode);
      if (!catId) continue;
      await db
        .prepare(
          `INSERT OR IGNORE INTO teacher_comment_bank
            (school_id, category_id, code, comment_en, comment_fr, tag, min_score, max_score, is_positive, sort_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .run(
          schoolId,
          catId,
          item.code,
          item.comment_en,
          item.comment_fr,
          item.tag,
          item.min_score,
          item.max_score,
          item.is_positive,
          item.sort_order
        );
    }
  }

  // 5. Default A4 Report Card Templates for all 4 levels/sections (reads tenant profile; never hardcodes fake school identity)
  const school = (await db
    .prepare(
      `SELECT name, slogan, ministry_name_en, ministry_name_fr, regional_delegation_en, regional_delegation_fr,
              divisional_delegation_en, divisional_delegation_fr, academic_programmes, public_description
       FROM schools WHERE id = ?`
    )
    .get(schoolId)) as
    | {
        name?: string;
        slogan?: string;
        ministry_name_en?: string;
        ministry_name_fr?: string;
        regional_delegation_en?: string;
        regional_delegation_fr?: string;
        divisional_delegation_en?: string;
        divisional_delegation_fr?: string;
        academic_programmes?: string;
        public_description?: string;
      }
    | undefined;

  const programmesJson = JSON.stringify(
    school?.academic_programmes
      ? school.academic_programmes.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 8)
      : []
  );

  const templateSpecs = [
    {
      code: 'STANDARD_A4',
      name: 'Secondary General A4 Packet (Executive Navy & Forest)',
      headerStyle: 'SECONDARY_GENERAL',
      bannerColor: '#0F2942',
      accentColor: '#15803D',
      isDefault: 1,
      headlineEn: school?.name ? `${school.name} — Academic Excellence & Character` : 'General Secondary Academic Profile',
      headlineFr: school?.name ? `${school.name} — Excellence Académique & Discipline` : 'Profil Secondaire Général',
    },
    {
      code: 'SECONDARY_TECHNICAL_A4',
      name: 'Secondary Technical A4 Packet (Prestige Golden Edition)',
      headerStyle: 'SECONDARY_TECHNICAL',
      bannerColor: '#854D0E',
      accentColor: '#B45309',
      isDefault: 0,
      headlineEn: school?.name ? `${school.name} — Technical & Vocational Excellence` : 'Technical & Vocational Profile',
      headlineFr: school?.name ? `${school.name} — Excellence Technique & Professionnelle` : 'Profil Technique & Professionnel',
    },
    {
      code: 'PRIMARY_A4',
      name: 'Primary School A4 Packet (Royal Sky & Terracotta)',
      headerStyle: 'PRIMARY',
      bannerColor: '#0369A1',
      accentColor: '#C2410C',
      isDefault: 0,
      headlineEn: school?.name ? `${school.name} — Primary Foundations & Growth` : 'Primary Education Profile',
      headlineFr: school?.name ? `${school.name} — Apprentissages du Primaire` : 'Profil Enseignement Primaire',
    },
    {
      code: 'NURSERY_A4',
      name: 'Nursery Early Years A4 Booklet (Botanical Teal & Honey)',
      headerStyle: 'NURSERY',
      bannerColor: '#0F766E',
      accentColor: '#D97706',
      isDefault: 0,
      headlineEn: school?.name ? `${school.name} — Early Years Discovery & Care` : 'Nursery Early Years Profile',
      headlineFr: school?.name ? `${school.name} — Éveil & Petite Enfance` : 'Profil Enseignement Maternel',
    },
  ];

  for (const spec of templateSpecs) {
    const existing = (await db
      .prepare(`SELECT id FROM report_card_templates WHERE school_id = ? AND template_code = ? LIMIT 1`)
      .get(schoolId, spec.code)) as { id: number } | undefined;
    if (existing) continue;
    await db
      .prepare(
        `INSERT INTO report_card_templates (
          school_id, name, template_code, header_style, banner_color, accent_color,
          ministry_name_en, ministry_name_fr, regional_delegation_en, regional_delegation_fr,
          divisional_delegation_en, divisional_delegation_fr, school_motto_en, school_motto_fr,
          page_order_json, include_front_cover, include_grading_reference, include_comment_bank,
          include_conduct_section, include_back_cover, back_cover_headline_en, back_cover_headline_fr,
          back_cover_body_en, back_cover_body_fr, back_cover_programmes_json, footer_note_en, footer_note_fr,
          is_default, is_active
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, 1, 1, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        schoolId,
        spec.name,
        spec.code,
        spec.headerStyle,
        spec.bannerColor,
        spec.accentColor,
        school?.ministry_name_en || '',
        school?.ministry_name_fr || '',
        school?.regional_delegation_en || '',
        school?.regional_delegation_fr || '',
        school?.divisional_delegation_en || '',
        school?.divisional_delegation_fr || '',
        school?.slogan || '',
        school?.slogan || '',
        JSON.stringify(['front_cover', 'academic_pages', 'grading_reference', 'comment_bank', 'back_cover']),
        spec.headlineEn,
        spec.headlineFr,
        school?.public_description || 'Official academic progress booklet issued under school administration authority.',
        school?.public_description || 'Livret scolaire officiel délivré sous l’autorité de la direction de l’établissement.',
        programmesJson,
        'Verify authenticity by scanning the QR code or entering the verification code on the official portal.',
        'Vérifiez l’authenticité de ce bulletin en scannant le QR code ou via le portail officiel.',
        spec.isDefault
      );
  }
}
