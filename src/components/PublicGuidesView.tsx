import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckSquare,
  Clock,
  FileCheck2,
  FileDown,
  Scale,
  Search,
  ShieldCheck,
  Smartphone,
  Users,
  Wrench,
} from 'lucide-react';
import { resolveApiUrl } from '../api';
import type { Lang } from '../i18n';
import type { EditorialGuideItem } from '../types';

export interface GuideTable {
  headersEn: string[];
  headersFr: string[];
  rowsEn: string[][];
  rowsFr: string[][];
}

export interface GuideSection {
  headingEn: string;
  headingFr: string;
  paragraphsEn: string[];
  paragraphsFr: string[];
  bulletsEn?: string[];
  bulletsFr?: string[];
  table?: GuideTable;
}

export interface GuideArticle {
  id: string;
  categoryKey: 'finance' | 'academics' | 'administration' | 'families' | 'compliance';
  categoryEn: string;
  categoryFr: string;
  titleEn: string;
  titleFr: string;
  summaryEn: string;
  summaryFr: string;
  readMinutes: number;
  updatedAt: string;
  authorEn: string;
  authorFr: string;
  sections: GuideSection[];
}

export const PUBLIC_GUIDE_ARTICLES: GuideArticle[] = [
  {
    id: 'verify-school-fees-mobile-money',
    categoryKey: 'finance',
    categoryEn: 'School Finance & Safety',
    categoryFr: 'Finances Scolaires & Sécurité',
    titleEn: 'How to Verify School Fees Safely with MTN Mobile Money & Orange Money',
    titleFr: 'Vérifier les frais scolaires en toute sécurité via MTN Mobile Money et Orange Money',
    summaryEn:
      'A practical guide for bursars, principals, and parents on avoiding wrong-number transfers, spotting edited payment messages, and issuing QR-verified receipts.',
    summaryFr:
      'Guide pratique destiné aux économes, chefs d’établissement et parents pour éviter les erreurs de transfert, détecter les justificatifs falsifiés et délivrer des reçus vérifiables par QR code.',
    readMinutes: 6,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL School Operations Desk',
    authorFr: 'Équipe Opérations Scolaires KRR GLOBAL',
    sections: [
      {
        headingEn: 'Why manual verification protects both families and schools',
        headingFr: 'Pourquoi la vérification manuelle protège les familles et les écoles',
        paragraphsEn: [
          'Across Cameroon and much of Central and West Africa, MTN Mobile Money and Orange Money have made tuition payments far more convenient for parents who live or work away from campus. Yet convenience without structured reconciliation creates a familiar headache at the end of every term: disputed balances, forwarded SMS screenshots, and lost paper stubs.',
          'Rather than trusting a screenshot alone, reliable school bursars match every incoming payment proof directly against their operator statement using the unique transaction ID, exact amount, sender phone number, and date before marking a student installment as paid.',
        ],
        paragraphsFr: [
          'Au Cameroun et dans une grande partie de l’Afrique centrale et de l’Ouest, MTN Mobile Money et Orange Money simplifient considérablement le règlement des frais de scolarité. Toutefois, sans rapprochement rigoureux, chaque fin de trimestre amène son lot de litiges : captures d’écran transférées, reçus papier égarés et soldes contestés.',
          'Au lieu de se fier à une simple image, un économe rigoureux confronte systématiquement l’identifiant de transaction, le montant exact, le numéro expéditeur et la date avec le relevé officiel de l’opérateur avant de valider une tranche.',
        ],
      },
      {
        headingEn: 'Four checks every bursar should perform before approving a fee proof',
        headingFr: 'Quatre contrôles indispensables avant de valider un paiement',
        paragraphsEn: [
          'Establishing a calm, repeatable checklist reduces errors during busy September and January registration rushes.',
        ],
        paragraphsFr: [
          'Mettre en place une routine de contrôle claire permet de limiter les erreurs pendant les périodes d’inscription chargées de septembre et janvier.',
        ],
        bulletsEn: [
          'Confirm the recipient account number belongs to the school’s official registered MoMo or Orange Money wallet.',
          'Cross-check the operator transaction reference ID so the same transfer can never be submitted for two different students.',
          'Verify that the net amount received covers the stated installment or record any partial payment clearly against the remaining balance.',
          'Issue an official numbered receipt containing a verification code so parents and auditors can confirm authenticity anytime.',
        ],
        bulletsFr: [
          'Vérifier que le numéro bénéficiaire correspond bien au compte officiel MTN MoMo ou Orange Money de l’établissement.',
          'Contrôler l’identifiant unique de transaction afin qu’un même transfert ne soit jamais utilisé pour deux élèves.',
          'Confirmer que le montant net reçu correspond à la tranche annoncée, ou enregistrer explicitement tout versement partiel.',
          'Délivrer un reçu numéroté muni d’un code de vérification permettant aux parents et auditeurs d’en contrôler l’authenticité.',
        ],
      },
      {
        headingEn: 'What parents should keep after sending tuition',
        headingFr: 'Ce que les parents doivent conserver après un paiement',
        paragraphsEn: [
          'Parents should always double-check the merchant name shown on the mobile confirmation prompt before entering their PIN. Once the transfer succeeds, keep the operator SMS message intact and submit the exact transaction reference through the school portal so the bursar can approve it without delay.',
          'After approval, download or print the digital receipt and verify the code on the school’s public verification page whenever needed during exam clearance.',
        ],
        paragraphsFr: [
          'Avant de saisir leur code PIN, les parents doivent toujours vérifier le nom du bénéficiaire affiché par l’opérateur. Une fois le transfert validé, conservez le SMS de confirmation et saisissez la référence exacte sur le portail de l’école pour accélérer le rapprochement.',
          'Après validation par l’économe, téléchargez ou imprimez le reçu numérique ; son code peut être vérifié à tout moment sur la page publique de contrôle.',
        ],
      },
    ],
  },
  {
    id: 'understanding-bilingual-report-cards',
    categoryKey: 'academics',
    categoryEn: 'Academics & Grading',
    categoryFr: 'Pédagogie & Notation',
    titleEn: 'Understanding Bilingual Report Card Systems: GCE, BEPC/BAC & CBC Competencies',
    titleFr: 'Comprendre les bulletins scolaires bilingues : GCE, BEPC/BAC et compétences APC',
    summaryEn:
      'How Anglophone, Francophone, and Technical schools structure subject coefficients, CTBA–CNA competency tables, conduct marks, and formal approval gates.',
    summaryFr:
      'Comment les établissements anglophones, francophones et techniques structurent les coefficients, l’échelle de compétences CTBA–CNA, la conduite et les circuits de validation.',
    readMinutes: 7,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL Academic Architecture Team',
    authorFr: 'Équipe Architecture Pédagogique KRR GLOBAL',
    sections: [
      {
        headingEn: 'One school campus, multiple official grading traditions',
        headingFr: 'Un même établissement, plusieurs traditions d’évaluation',
        paragraphsEn: [
          'Bilingual and technical schools routinely manage different class structures side by side. An Anglophone Form 5 Science class prepares for GCE Ordinary Level with continuous assessment and term examinations, while a Francophone Première C or Terminale D class calculates weighted averages out of 20 using official subject coefficients.',
          'Technical sections introduce a third layer: workshop practicals and trade-specific evaluations such as Electrical Engineering, Building Construction, Tailoring, Accounting, or Computer Engineering must be weighted alongside core general subjects.',
        ],
        paragraphsFr: [
          'Les écoles bilingues et techniques gèrent quotidiennement plusieurs systèmes pédagogiques en parallèle. Une classe de Form 5 Science prépare le GCE O/L à travers les évaluations continues et examens trimestriels, tandis qu’une classe de Première C ou Terminale D calcule des moyennes pondérées sur 20 selon les coefficients officiels.',
          'Les filières techniques ajoutent une dimension pratique : les travaux d’atelier en électrotechnique, maçonnerie, couture, comptabilité ou informatique doivent être pondérés avec les matières générales.',
        ],
      },
      {
        headingEn: 'How the Competency-Based Scale (CTBA to CNA) translates averages',
        headingFr: 'Comment l’échelle par compétences (CTBA à CNA) interprète les moyennes',
        paragraphsEn: [
          'Competency-Based Curriculum (CBC / APC) descriptors help parents read beyond a raw number and understand how confidently a learner applies skills in real situations.',
        ],
        paragraphsFr: [
          'Les descripteurs de l’Approche Par Compétences (APC) aident les familles à comprendre au-delà d’une note brute le niveau réel de maîtrise d’un élève.',
        ],
        table: {
          headersEn: ['Code', 'Range (/20)', 'Meaning', 'Recommended Action'],
          headersFr: ['Code', 'Intervalle (/20)', 'Signification', 'Action recommandée'],
          rowsEn: [
            ['CTBA', '18.00 – 20.00', 'Competency Very Well Acquired', 'Honour roll & enrichment projects'],
            ['CBA', '16.00 – 17.99', 'Competency Well Acquired', 'Maintain steady exam technique'],
            ['CA', '14.00 – 15.99', 'Competency Acquired', 'Build speed on applied problems'],
            ['CMA', '10.00 – 13.99', 'Competency Moderately Acquired', 'Regular guided revision weekly'],
            ['CNA', '0.00 – 9.99', 'Competency Not Yet Acquired', 'Structured tutoring & parent follow-up'],
          ],
          rowsFr: [
            ['CTBA', '18,00 – 20,00', 'Compétence Très Bien Acquise', 'Tableau d’honneur et approfondissement'],
            ['CBA', '16,00 – 17,99', 'Compétence Bien Acquise', 'Maintenir la rigueur méthodologique'],
            ['CA', '14,00 – 15,99', 'Compétence Acquise', 'Renforcer la rapidité sur les exercices'],
            ['CMA', '10,00 – 13,99', 'Compétence Moyennement Acquise', 'Révisions encadrées chaque semaine'],
            ['CNA', '0,00 – 9,99', 'Compétence Non Acquise', 'Rattrapage ciblé et suivi parental'],
          ],
        },
      },
      {
        headingEn: 'Why approval gates matter before PDF and Word export',
        headingFr: 'Pourquoi la validation préalable est essentielle avant l’export PDF et Word',
        paragraphsEn: [
          'Digital report cards should never circulate officially while a single teacher is still entering marks. A disciplined workflow separates draft previewing (used during class council checks), formal approval by the Principal or Vice Principal, and controlled PDF/Word exporting by authorized staff such as the School Secretary, Vice Principal, Exam Officer, or Archivist.',
          'Whenever a correction is required after publication, issuing a new version preserves the full audit history instead of silently overwriting past records.',
        ],
        paragraphsFr: [
          'Un bulletin numérique ne devrait jamais être diffusé officiellement tant que la saisie des notes n’est pas clôturée. Un circuit rigoureux distingue l’aperçu brouillon (utile en conseil de classe), la validation formelle par le chef d’établissement ou le censeur, puis l’export PDF/Word contrôlé par les postes autorisés (secrétaire, censeur, responsable des examens, archiviste).',
          'En cas de correction après publication, la création d’une nouvelle version conserve la traçabilité complète des décisions scolaires.',
        ],
      },
    ],
  },
  {
    id: 'back-to-school-digital-checklist',
    categoryKey: 'administration',
    categoryEn: 'School Administration',
    categoryFr: 'Administration Scolaire',
    titleEn: 'Back-to-School Digital Checklist for Principals, Vice Principals & Secretaries',
    titleFr: 'Liste de contrôle de rentrée pour directeurs, censeurs et secrétaires',
    summaryEn:
      'Step-by-step preparation before opening day: academic calendar, class rosters, duty posts, fee schedules, branding assets, and role-based export permissions.',
    summaryFr:
      'Préparation étape par étape avant la rentrée : calendrier académique, effectifs de classe, postes de responsabilité, frais de scolarité, identité visuelle et droits d’export.',
    readMinutes: 5,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL Institutional Advisory',
    authorFr: 'Conseil Institutionnel KRR GLOBAL',
    sections: [
      {
        headingEn: 'Two weeks before reopening: structure and accountability',
        headingFr: 'Deux semaines avant la rentrée : structure et responsabilités',
        paragraphsEn: [
          'Smooth terms begin long before the first bell. Assigning clear duty posts inside the school management platform ensures every staff member lands directly on the workspace suited to their daily work—without exposing payroll or fee records to unrelated accounts.',
        ],
        paragraphsFr: [
          'Un trimestre serein se prépare bien avant la première sonnerie. L’attribution claire des postes de responsabilité permet à chaque membre du personnel d’accéder directement à son espace de travail sans exposer les données sensibles aux comptes non concernés.',
        ],
        bulletsEn: [
          'Create the new academic year and term dates, then verify promotion rules and class capacities.',
          'Assign education pathways, streams, series, and technical trades along with accurate subject coefficients.',
          'Verify staff duty posts: Principal, Vice Principal, School Secretary, Bursar, Cashier, Exam Officer, Academic Coordinator, Discipline Master, Librarian, Nurse, Transport Coordinator, Boarding Master, ICT Officer, and Archivist.',
          'Confirm which authorized roles hold report card export permission for end-of-term PDF and Word production.',
        ],
        bulletsFr: [
          'Créer la nouvelle année scolaire et le découpage trimestriel, puis vérifier les règles de passage et capacités.',
          'Configurer les filières, séries, spécialités techniques et coefficients officiels de chaque matière.',
          'Contrôler les postes du personnel : Directeur, Censeur, Secrétaire, Économe, Caissier, Responsable des examens, Coordinateur pédagogique, Surveillant général, Bibliothécaire, Infirmier, Transport, Internat, Responsable TIC et Archiviste.',
          'Vérifier les rôles autorisés à exporter les bulletins officiels en PDF et Word.',
        ],
      },
      {
        headingEn: 'One week before reopening: branding, fees, and family readiness',
        headingFr: 'Une semaine avant la rentrée : identité visuelle, frais et accueil des familles',
        paragraphsEn: [
          'Before printing notices or opening parent registration, double-check that every piece of public information reflects your real campus. Upload the school’s official coat of arms, crest, and principal signature specimen directly inside the Report Card Configuration area so generated documents look authentic from day one.',
          'Finally, publish clear installment schedules for tuition, registration, PTA, laboratory, and boarding fees so parents see transparent totals before making their first Mobile Money transfer.',
        ],
        paragraphsFr: [
          'Avant d’imprimer les circulaires ou d’ouvrir les inscriptions, vérifiez que chaque information publique correspond à votre établissement réel. Importez les armoiries officielles, le logo et les signatures dans la configuration des bulletins afin que chaque document généré soit conforme dès le premier jour.',
          'Publiez enfin un échéancier clair des tranches (inscription, scolarité, APE, laboratoire, internat) afin que les familles connaissent le montant exact avant tout transfert.',
        ],
      },
    ],
  },
  {
    id: 'parent-guide-attendance-fees-reports',
    categoryKey: 'families',
    categoryEn: 'For Parents & Guardians',
    categoryFr: 'Pour les Parents & Tuteurs',
    titleEn: 'How Parents Can Track Attendance, Installments & Report Cards Online',
    titleFr: 'Suivre les présences, tranches de paiement et bulletins scolaires en ligne',
    summaryEn:
      'A clear walkthrough for families registering a parent account, linking children securely, monitoring attendance notes, and downloading approved term reports.',
    summaryFr:
      'Parcours simple pour créer un compte parent, rattacher ses enfants en toute sécurité, suivre les absences et télécharger les bulletins publiés.',
    readMinutes: 4,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL Family Support Team',
    authorFr: 'Équipe Support Familles KRR GLOBAL',
    sections: [
      {
        headingEn: 'Safe parent registration and child linking',
        headingFr: 'Inscription sécurisée et rattachement de l’élève',
        paragraphsEn: [
          'To protect student privacy, a parent account never displays school records until the institution verifies the family link. When registering, choose your child’s school, enter your active contact details, and submit the student’s full name or matricule number. Once the school secretary or administrator confirms the link, your dashboard opens automatically.',
        ],
        paragraphsFr: [
          'Pour protéger la confidentialité des élèves, aucun dossier scolaire n’est visible tant que l’école n’a pas validé le lien familial. Lors de l’inscription, choisissez l’établissement de votre enfant, renseignez vos coordonnées et indiquez le nom complet ou le matricule de l’élève. Dès la validation par le secrétariat ou l’administration, le tableau de bord s’active automatiquement.',
        ],
      },
      {
        headingEn: 'Getting the most from your family portal during the term',
        headingFr: 'Tirer le meilleur parti du portail familial pendant le trimestre',
        paragraphsEn: [
          'A quick weekly check helps catch attendance gaps or missing assignments early, long before final term exams arrive.',
        ],
        paragraphsFr: [
          'Une consultation hebdomadaire permet de repérer rapidement une absence ou une difficulté scolaire, bien avant les examens de fin de trimestre.',
        ],
        bulletsEn: [
          'Check attendance summaries and discipline notifications to address lateness early.',
          'Review each fee installment deadline and upload official payment references promptly.',
          'Download published term report cards and verify any receipt or report card code directly on the verification page.',
          'Send meeting or support requests directly through the school’s official communication channel.',
        ],
        bulletsFr: [
          'Consulter le suivi des présences et les notifications de discipline pour réagir tôt.',
          'Vérifier les échéances de chaque tranche et transmettre rapidement les références de paiement.',
          'Télécharger les bulletins publiés et contrôler leur authenticité grâce au code de vérification.',
          'Adresser vos demandes de rendez-vous ou d’information via la messagerie officielle de l’école.',
        ],
      },
    ],
  },
  {
    id: 'school-fee-installment-policy',
    categoryKey: 'finance',
    categoryEn: 'School Finance & Safety',
    categoryFr: 'Finances Scolaires & Sécurité',
    titleEn: 'Designing a Clear School Fee Schedule & Installment Policy That Reduces Arrears',
    titleFr: 'Construire un échéancier de frais scolaires clair pour réduire les impayés',
    summaryEn:
      'How transparent tranche percentages, realistic due dates tied to family cash flow, and polite reminders help schools collect tuition predictably without friction.',
    summaryFr:
      'Comment des tranches transparentes, des dates réalistes et des rappels bienveillants améliorent le recouvrement sans tension avec les familles.',
    readMinutes: 5,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL School Operations Desk',
    authorFr: 'Équipe Opérations Scolaires KRR GLOBAL',
    sections: [
      {
        headingEn: 'Separate mandatory fees from optional services',
        headingFr: 'Séparer les frais obligatoires des services optionnels',
        paragraphsEn: [
          'Confusion over totals is one of the most common reasons parents delay payments. Rather than quoting one lump figure at the gate, break the academic bill into clear labeled lines: registration, core tuition, PTA or laboratory dues, uniforms, school bus routes, and boarding fees. Families immediately see which items apply to their child and how much remains after each payment.',
        ],
        paragraphsFr: [
          'Le manque de lisibilité sur le montant global explique souvent les retards de paiement. Au lieu d’annoncer une somme unique, détaillez clairement l’inscription, la scolarité, les frais de laboratoire ou APE, le transport et l’internat. Chaque famille comprend immédiatement ce qui s’applique à son enfant.',
        ],
      },
      {
        headingEn: 'Model three-tranche calendar used by high-compliance schools',
        headingFr: 'Exemple d’échéancier en trois tranches équilibrées',
        paragraphsEn: [
          'Most families budget around harvest cycles, salary days, and holiday expenses. Spacing three predictable tranches across the year keeps both school cash flow and household budgets manageable.',
        ],
        paragraphsFr: [
          'Adapter les échéances aux revenus des ménages facilite autant la trésorerie de l’établissement que l’organisation financière des parents.',
        ],
        table: {
          headersEn: ['Installment', 'Share of Tuition', 'Typical Window', 'Reminder Timing'],
          headersFr: ['Tranche', 'Part de la scolarité', 'Période indicative', 'Rappel conseillé'],
          rowsEn: [
            ['Registration + 1st Tranche', '40% – 50%', 'Before reopening (August – September)', 'At admission & 7 days before opening'],
            ['2nd Tranche', '30%', 'End of Term 1 (November – December)', '14 days and 3 days before deadline'],
            ['3rd Tranche (Final)', '20% – 30%', 'Mid Term 2 (February – March)', '21 days before mock exams'],
          ],
          rowsFr: [
            ['Inscription + 1ère tranche', '40 % – 50 %', 'Avant la rentrée (août – septembre)', 'À l’inscription et J-7'],
            ['2ème tranche', '30 %', 'Fin du 1er trimestre (nov. – déc.)', 'J-14 et J-3 avant échéance'],
            ['3ème tranche (Solde)', '20 % – 30 %', 'Milieu 2e trimestre (fév. – mars)', '21 jours avant les examens blancs'],
          ],
        },
      },
      {
        headingEn: 'Document every discount, scholarship, or reversal openly',
        headingFr: 'Tracer chaque remise, bourse ou régularisation',
        paragraphsEn: [
          'Whenever a principal approves a sibling discount, staff waiver, or scholarship, record it as an explicit adjustment entry rather than editing the base fee or accepting an unreceipted cash note. That way, end-of-year audits reconcile cleanly down to the last franc.',
        ],
        paragraphsFr: [
          'Toute réduction fratrie, bourse ou exonération accordée par la direction doit apparaître comme un ajustement distinct et justifié plutôt que par une modification silencieuse du tarif. Le bilan annuel reste ainsi parfaitement transparent.',
        ],
      },
    ],
  },
  {
    id: 'running-fair-class-councils',
    categoryKey: 'academics',
    categoryEn: 'Academics & Grading',
    categoryFr: 'Pédagogie & Notation',
    titleEn: 'Running Fair Class Councils: How Teachers, Class Masters & Vice Principals Finalize Marks',
    titleFr: 'Organiser un conseil de classe équitable : de la saisie à la validation des notes',
    summaryEn:
      'A repeatable workflow for reviewing missing grades, checking unusually low or high class averages, writing constructive comments, and publishing final results calmly.',
    summaryFr:
      'Méthode structurée pour repérer les notes manquantes, analyser les écarts de moyenne, rédiger des appréciations constructives et publier sereinement les bulletins.',
    readMinutes: 6,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL Academic Architecture Team',
    authorFr: 'Équipe Architecture Pédagogique KRR GLOBAL',
    sections: [
      {
        headingEn: 'Prepare a complete mark sheet before the meeting begins',
        headingFr: 'Préparer un relevé complet avant le début de la réunion',
        paragraphsEn: [
          'Class council meetings lose momentum when half the hour is spent chasing missing test scores. Set an internal teacher submission deadline at least 48 hours before the council sits so the Academic Coordinator or Vice Principal can spot blank entries, double-check subject coefficients, and catch data-entry typos (such as typing 140 instead of 14.0).',
        ],
        paragraphsFr: [
          'Un conseil de classe perd en efficacité lorsqu’il faut courir après des notes manquantes. Fixez une date limite de saisie au moins 48 heures avant la réunion afin que le censeur ou coordinateur pédagogique puisse repérer les oublis, vérifier les coefficients et corriger les erreurs de frappe.',
        ],
      },
      {
        headingEn: 'Use clear, respectful, action-oriented student remarks',
        headingFr: 'Rédiger des appréciations claires, respectueuses et utiles',
        paragraphsEn: [
          'A report card comment often stays folded in a family folder for years. Avoid vague or discouraging labels and instead connect the observation directly to a concrete next step.',
        ],
        paragraphsFr: [
          'Une appréciation de bulletin accompagne souvent l’élève tout au long de l’année. Privilégiez des remarques factuelles qui indiquent clairement le progrès attendu.',
        ],
        bulletsEn: [
          'Replace “Lazy student” with “Frequent incomplete homework; daily 30-minute review recommended.”',
          'Replace “Good” with “Strong reasoning in lab practicals; keep practicing timed exam questions.”',
          'Flag sudden drops of more than 3 points out of 20 between terms so the Guidance Counselor can check in privately.',
        ],
        bulletsFr: [
          'Remplacer « Élève paresseux » par « Devoirs souvent incomplets ; 30 minutes de révision quotidienne conseillées ».',
          'Remplacer « Bien » par « Bon raisonnement en travaux pratiques ; poursuivre l’entraînement en temps limité ».',
          'Signaler toute baisse brutale de plus de 3 points sur 20 entre deux trimestres pour un entretien de suivi.',
        ],
      },
    ],
  },
  {
    id: 'technical-vocational-workshop-assessment',
    categoryKey: 'academics',
    categoryEn: 'Academics & Grading',
    categoryFr: 'Pédagogie & Notation',
    titleEn: 'Managing Technical & Vocational Workshops: Theory vs. Practical Assessment Weights',
    titleFr: 'Évaluer les filières techniques : équilibrer théorie et travaux pratiques d’atelier',
    summaryEn:
      'Guidance for industrial and commercial technical colleges on balancing classroom exams, workshop safety, hands-on projects, and trade-specific coefficients.',
    summaryFr:
      'Repères pour les lycées et collèges techniques afin de pondérer examens écrits, sécurité en atelier, réalisations pratiques et coefficients de spécialité.',
    readMinutes: 6,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL Technical Education Desk',
    authorFr: 'Pôle Enseignement Technique KRR GLOBAL',
    sections: [
      {
        headingEn: 'Why one generic grading formula falls short in technical schools',
        headingFr: 'Pourquoi une formule unique ne suffit pas en enseignement technique',
        paragraphsEn: [
          'A student preparing for CAP, Technical Probatoire, Technical Baccalauréat, or Industrial GCE cannot be evaluated purely on written memorization. In trades such as Building Construction (BC/F4), Electrical Engineering (EE/F3), Tailoring, Computer Engineering, or Accounting (ACC/G2), employers and exam boards expect proof that learners can apply theory safely with real tools.',
          'Splitting each subject or trade module into Continuous Assessment, Written Theory, and Workshop Practical components ensures a strong hands-on craftsperson receives fair recognition while still flagging theory gaps before national exams.',
        ],
        paragraphsFr: [
          'Un apprenant préparant le CAP, le Probatoire technique, le Baccalauréat technique ou le GCE industriel ne peut être évalué uniquement sur la théorie écrite. En maçonnerie (F4), électrotechnique (F3), couture, informatique ou comptabilité (G2), la maîtrise des gestes professionnels et des consignes de sécurité est déterminante.',
          'Séparer contrôle continu, épreuve théorique et travaux pratiques d’atelier garantit une évaluation fidèle des compétences métier.',
        ],
      },
      {
        headingEn: 'Key workshop evaluation habits that build exam readiness',
        headingFr: 'Bonnes pratiques d’évaluation en atelier',
        bulletsEn: [
          'Score safety habits (protective gear, tool handling, workspace cleanup) as part of every practical rubric.',
          'Document equipment or material shortages separately so students are never penalized for missing lab consumables.',
          'Publish separate practical and theory columns on report cards so parents and future mentors understand strengths immediately.',
        ],
        bulletsFr: [
          'Intégrer le respect des règles de sécurité (équipements de protection, entretien des outils) dans la grille pratique.',
          'Consigner les manques de consommables séparément afin de ne pas pénaliser les apprenants.',
          'Afficher distinctement théorie et pratique sur le bulletin pour éclairer les familles et maîtres de stage.',
        ],
        paragraphsEn: [
          'Keeping tool inventories linked to the Inventory Officer portal also helps principals budget consumables accurately ahead of practical mock exams.',
        ],
        paragraphsFr: [
          'Relier le suivi du matériel d’atelier au module de stock aide également la direction à anticiper les achats avant les examens blancs.',
        ],
      },
    ],
  },
  {
    id: 'student-data-privacy-digital-archives',
    categoryKey: 'compliance',
    categoryEn: 'Privacy & Record Keeping',
    categoryFr: 'Confidentialité & Archives',
    titleEn: 'Student Data Privacy & Record Keeping: Protecting Digital Academic Archives',
    titleFr: 'Protection des données élèves et archivage numérique sécurisé',
    summaryEn:
      'Essential habits for school administrators and archivists handling birth certificates, disciplinary notes, medical alerts, staff files, and published transcripts.',
    summaryFr:
      'Règles essentielles pour sécuriser les actes de naissance, dossiers disciplinaires, fiches médicales, contrats du personnel et archives de bulletins.',
    readMinutes: 5,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL Security & Compliance Desk',
    authorFr: 'Équipe Sécurité & Conformité KRR GLOBAL',
    sections: [
      {
        headingEn: 'Apply least-privilege access across every school office',
        headingFr: 'Appliquer le principe du moindre privilège dans chaque service',
        paragraphsEn: [
          'Not every staff member needs access to every record on campus. A school nurse needs allergy and infirmary notes—not payroll records. A cashier needs fee schedules and receipt tools—not student counseling notes. Role-based portals keep sensitive student files visible strictly to the officers whose duty genuinely requires them.',
        ],
        paragraphsFr: [
          'Chaque membre du personnel ne doit accéder qu’aux informations nécessaires à sa mission. L’infirmier scolaire consulte les fiches médicales, non les fiches de paie ; le caissier gère les encaissements, non les dossiers disciplinaires confidentiels. Le cloisonnement par rôle protège efficacement les familles.',
        ],
      },
      {
        headingEn: 'Practical security hygiene every principal should enforce',
        headingFr: 'Réflexes de sécurité à instaurer dès la rentrée',
        bulletsEn: [
          'Require newly provisioned staff to change their temporary password on first sign-in.',
          'Deactivate former staff accounts immediately at the end of a contract instead of sharing logins between teachers.',
          'Store official verification codes rather than posting raw student birth certificates or fee slips on public social media groups.',
          'Preserve versioned report card snapshots and immutable audit logs so alumni transcript requests remain verifiable years later.',
        ],
        bulletsFr: [
          'Imposer le changement de mot de passe dès la première connexion pour chaque compte créé.',
          'Désactiver immédiatement les comptes des anciens employés plutôt que de partager un même identifiant.',
          'Éviter de publier des actes de naissance ou listes nominatives complètes sur les réseaux sociaux publics.',
          'Conserver les versions archivées et journaux d’audit pour répondre sereinement aux demandes d’attestation des anciens élèves.',
        ],
        paragraphsEn: [
          'Assigning a dedicated Archivist or Records Officer ensures alumni transcripts and ministry inspection folders stay indexed and retrievable within minutes.',
        ],
        paragraphsFr: [
          'Confier la tenue des archives à un archiviste dédié facilite grandement les inspections officielles et la délivrance de duplicatas.',
        ],
      },
    ],
  },
  {
    id: 'conduct-attendance-boarding-welfare',
    categoryKey: 'administration',
    categoryEn: 'School Administration',
    categoryFr: 'Administration Scolaire',
    titleEn: 'Conduct, Attendance & Boarding House Welfare: Building a Supportive Discipline Policy',
    titleFr: 'Assiduité, conduite et vie en internat : bâtir un cadre disciplinaire bienveillant',
    summaryEn:
      'How Discipline Masters, Boarding Masters, and School Nurses coordinate attendance logs, parent notifications, and health incidents calmly and transparently.',
    summaryFr:
      'Comment surveillants généraux, responsables d’internat et infirmiers coordonnent les présences, alertes aux parents et incidents de santé.',
    readMinutes: 5,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL Institutional Advisory',
    authorFr: 'Conseil Institutionnel KRR GLOBAL',
    sections: [
      {
        headingEn: 'Catch patterns early rather than reacting only at exam time',
        headingFr: 'Repérer les signaux faibles avant les examens',
        paragraphsEn: [
          'Persistent morning lateness, repeated unexplained absences, or sudden visits to the school infirmary often signal underlying stress, transport difficulties, or health needs. Logging attendance and incidents consistently inside the Discipline, Boarding, and Health portals lets leadership contact families early with constructive solutions.',
        ],
        paragraphsFr: [
          'Des retards répétés, des absences non justifiées ou des passages fréquents à l’infirmerie traduisent souvent une difficulté de transport, de santé ou d’environnement. Un suivi régulier et partagé avec les familles permet d’intervenir rapidement de manière constructive.',
        ],
      },
      {
        headingEn: 'Keep boarding roll calls and medical logs clearly separated',
        headingFr: 'Distinguer clairement les registres d’internat et d’infirmerie',
        bulletsEn: [
          'Record evening lights-out checks, weekend exeat permissions, and authorized parent pickups inside the Boarding portal.',
          'Keep private health observations, medication instructions, and emergency contact notes inside the School Nurse / Health portal.',
          'Share neutral attendance summaries with parents promptly so every absence dispute can be clarified before term conduct grades are locked.',
        ],
        bulletsFr: [
          'Enregistrer les appels du soir, autorisations de sortie et récupérations parentales dans le portail Internat.',
          'Réserver les informations médicales et allergies au portail Santé / Infirmerie.',
          'Partager rapidement les relevés d’absence aux familles pour éviter tout malentendu lors de la note de conduite.',
        ],
        paragraphsEn: [
          'When parents see accurate timestamps and respectful communication, discipline becomes a shared partnership rather than a source of conflict.',
        ],
        paragraphsFr: [
          'Des informations datées et une communication respectueuse transforment la discipline en véritable partenariat éducatif.',
        ],
      },
    ],
  },
  {
    id: 'end-of-term-report-card-export-workflow',
    categoryKey: 'administration',
    categoryEn: 'School Administration',
    categoryFr: 'Administration Scolaire',
    titleEn: 'Preventing End-of-Term Bottlenecks: Assigning Clear Duties for Report Card Production & Export',
    titleFr: 'Éviter les retards de fin de trimestre : organiser la production et l’export des bulletins',
    summaryEn:
      'A practical division of labor between Teachers, Exam Officers, Vice Principals, Secretaries, Archivists, and Super Admins so report cards ship on closing day.',
    summaryFr:
      'Répartition claire des tâches entre enseignants, responsables des examens, censeurs, secrétaires et archivistes pour remettre les bulletins à temps.',
    readMinutes: 5,
    updatedAt: '2026-12-19',
    authorEn: 'KRR GLOBAL School Operations Desk',
    authorFr: 'Équipe Opérations Scolaires KRR GLOBAL',
    sections: [
      {
        headingEn: 'Why closing day often becomes chaotic',
        headingFr: 'Pourquoi la journée de remise des bulletins devient souvent stressante',
        paragraphsEn: [
          'In many schools, a single person ends up entering late scores, fixing spelling mistakes in student names, checking rankings, approving layouts, and trying to print hundreds of PDFs on the final morning. Splitting responsibilities cleanly across authorized duty posts eliminates that bottleneck completely.',
        ],
        paragraphsFr: [
          'Dans de nombreux établissements, une seule personne se retrouve à saisir des notes tardives, corriger les noms, vérifier les rangs et imprimer des centaines de bulletins le dernier matin. Répartir clairement les étapes évite cette surcharge.',
        ],
        table: {
          headersEn: ['Stage', 'Primary Duty Post', 'Key Responsibility'],
          headersFr: ['Étape', 'Poste responsable', 'Mission principale'],
          rowsEn: [
            ['1. Marks Entry', 'Subject Teachers & Class Master', 'Submit CA, practical & exam scores on time'],
            ['2. Audit & Totals', 'Exam Officer / Academic Coordinator', 'Verify completeness, coefficients & class averages'],
            ['3. Approval Gate', 'Principal / Vice Principal', 'Approve drafts & lock official report card version'],
            ['4. Official Export', 'Secretary / Vice Principal / Archivist', 'Export verified PDF & Word bundles for printing'],
            ['5. Permissions', 'Super Administrator', 'Grant or revoke report card export rights per role'],
          ],
          rowsFr: [
            ['1. Saisie des notes', 'Enseignants & Professeur principal', 'Saisir CC, pratiques et examens dans les délais'],
            ['2. Contrôle & moyennes', 'Responsable des examens / Coordinateur', 'Vérifier coefficients, notes manquantes et moyennes'],
            ['3. Validation finale', 'Directeur / Censeur', 'Approuver le brouillon et figer la version officielle'],
            ['4. Export officiel', 'Secrétaire / Censeur / Archiviste', 'Exporter les PDF et Word pour impression et archives'],
            ['5. Gouvernance', 'Super Administrateur', 'Configurer les droits d’export par rôle'],
          ],
        },
      },
      {
        headingEn: 'Prepare Word and PDF backups calmly before printing',
        headingFr: 'Préparer sereinement les exports PDF et Word avant l’impression',
        paragraphsEn: [
          'Using controlled PDF files ensures crisp A4 printing with intact crests, digital signatures, and scannable verification QR codes. Editable Word exports remain handy strictly for authorized administrative formatting or ministry archiving when needed—while the locked snapshot keeps the official published figures trustworthy.',
        ],
        paragraphsFr: [
          'Le format PDF garantit une impression A4 nette avec armoiries, signatures et code QR de vérification intact. L’export Word reste réservé aux besoins administratifs autorisés tandis que l’instantané verrouillé garantit l’intégrité des résultats officiels.',
        ],
      },
    ],
  },
  {
    id: 'revise-with-past-exam-papers-effectively',
    categoryKey: 'academics',
    categoryEn: 'Exam Revision',
    categoryFr: 'Révision & Examens',
    titleEn: 'How to Revise Effectively with Past Exam Papers for GCE, BEPC, Probatoire & BAC',
    titleFr: 'Réviser efficacement avec les anciennes épreuves (GCE, BEPC, Probatoire et BAC)',
    summaryEn:
      'A calm four-week routine showing students why reading marking schemes matters more than memorizing answers, and how to turn mock mistakes into real exam points.',
    summaryFr:
      'Une méthode simple sur quatre semaines pour transformer vos erreurs sur d’anciennes épreuves en points réels le jour de l’examen.',
    readMinutes: 6,
    updatedAt: '2026-12-27',
    authorEn: 'KRR GLOBAL Learning Support Desk',
    authorFr: 'Équipe Pédagogique KRR GLOBAL',
    sections: [
      {
        headingEn: 'Reading a past paper is not the same as practising it',
        headingFr: 'Lire un ancien sujet ne suffit pas : il faut s’entraîner en conditions réelles',
        paragraphsEn: [
          'Most examination students download a folder full of old GCE, BEPC, or Baccalauréat PDFs, skim through the questions with the answers open beside them, and nod along thinking they understand everything. Then the exam hall goes quiet, the clock starts ticking, and the exact same topic feels completely unfamiliar.',
          'The fastest way to break that habit is to close your notebook, set a plain kitchen or phone timer, and write your full answer on paper — even if you get stuck halfway. Struggling with a question for ten minutes before checking the marking scheme teaches your memory far better than reading a neat solution passively.',
        ],
        paragraphsFr: [
          'Beaucoup de candidats téléchargent des dizaines d’anciens sujets de GCE, BEPC ou Baccalauréat, les parcourent avec le corrigé ouvert à côté et ont l’impression de tout maîtriser. Puis le jour de l’examen, face à la feuille blanche et au chronomètre, le blocage arrive.',
          'Pour éviter ce piège, fermez vos cahiers, lancez un simple minuteur et rédigez vos réponses comme en salle d’examen — même si vous hésitez. Chercher une question pendant dix minutes avant de consulter le barème ancre la méthode bien plus durablement qu’une lecture passive.',
        ],
      },
      {
        headingEn: 'A realistic four-week past-paper rhythm before mocks or finals',
        headingFr: 'Un rythme réaliste sur quatre semaines avant les examens',
        paragraphsEn: [
          'You do not need to study six hours without standing up. Short, focused blocks spaced across the week beat exhausted midnight cramming every single time.',
        ],
        paragraphsFr: [
          'Pas besoin de réviser six heures d’affilée sans pause. Des séances courtes, régulières et bien ciblées donnent de meilleurs résultats que des nuits blanches avant l’épreuve.',
        ],
        table: {
          headersEn: ['Week', 'Goal', 'Practical Habit'],
          headersFr: ['Semaine', 'Objectif', 'Habitude concrète'],
          rowsEn: [
            ['Week 1', 'Spot weak chapters', 'Do one untimed paper per major subject and list every question that felt shaky.'],
            ['Week 2', 'Rebuild basics', 'Re-read class notes only for those shaky topics, then retry similar questions.'],
            ['Week 3', 'Add the clock', 'Sit two papers under real time limits with phone away and calculator rules respected.'],
            ['Week 4', 'Sharpen marks', 'Review marking schemes, check units/spelling, and redo only your past mistakes.'],
          ],
          rowsFr: [
            ['Semaine 1', 'Repérer les lacunes', 'Traiter un sujet sans limite de temps par matière principale et noter les points flous.'],
            ['Semaine 2', 'Consolider les bases', 'Relire uniquement les leçons liées à ces difficultés puis refaire des exercices proches.'],
            ['Semaine 3', 'Respecter le temps', 'Composer deux sujets chronométrés sans téléphone et avec le matériel autorisé.'],
            ['Semaine 4', 'Gagner les derniers points', 'Étudier les barèmes, vérifier les unités/la rédaction et corriger vos erreurs passées.'],
          ],
        },
      },
      {
        headingEn: 'Keep a small "Mistake Notebook" next to your exam folder',
        headingFr: 'Tenir un petit carnet d’erreurs à côté de vos épreuves',
        paragraphsEn: [
          'Every time you lose a mark on a practice paper, write one short line explaining why: forgot to convert centimetres to metres, misread "state two" as "state one", or skipped the conclusion paragraph. Reading those ten lines the morning before an exam saves more marks than rereading an entire textbook.',
        ],
        paragraphsFr: [
          'À chaque point perdu, notez une phrase courte sur la cause : unité oubliée, consigne lue trop vite, conclusion absente. Relire ces quelques lignes la veille de l’épreuve évite souvent les fautes les plus coûteuses.',
        ],
      },
    ],
  },
  {
    id: 'running-focused-peer-study-groups-online',
    categoryKey: 'families',
    categoryEn: 'Study Habits & Online Learning',
    categoryFr: 'Méthodes d’Étude en Ligne',
    titleEn: 'Running Focused Peer Study Groups Online Without Distractions',
    titleFr: 'Organiser un groupe d’étude en ligne efficace entre élèves',
    summaryEn:
      'Simple ground rules for students using shared online whiteboards to revise together, explain tricky exercises to each other, and finish on time.',
    summaryFr:
      'Quelques règles simples pour réviser à plusieurs sur un tableau blanc en ligne sans perdre de temps ni se disperser.',
    readMinutes: 5,
    updatedAt: '2026-12-27',
    authorEn: 'KRR GLOBAL Learning Support Desk',
    authorFr: 'Équipe Pédagogique KRR GLOBAL',
    sections: [
      {
        headingEn: 'Keep the group small and pick one topic before opening the room',
        headingFr: 'Limiter la taille du groupe et fixer un seul sujet avant de commencer',
        paragraphsEn: [
          'The best student study groups rarely have twenty people talking over one another. Three to five classmates who take turns writing on the shared whiteboard get far more done in 45 minutes than a noisy crowd stays on for two hours.',
          'Before clicking Start, agree on one clear target in the session title — for example, "Form 5 Physics: Electricity Past Paper 2024" rather than "General Revision". That single line keeps everyone prepared with the right notebook and stops the first twenty minutes from drifting into small talk.',
        ],
        paragraphsFr: [
          'Les meilleurs groupes d’étude réunissent rarement vingt personnes qui parlent en même temps. Trois à cinq camarades qui se relaient sur le tableau blanc avancent beaucoup plus vite en 45 minutes qu’une grande réunion brouillonne de deux heures.',
          'Avant d’ouvrir la salle, choisissez un titre précis comme « Physique 3e : exercices électricité » plutôt que « Révisions ». Chacun arrive ainsi avec le bon cahier et les vingt premières minutes restent productives.',
        ],
      },
      {
        headingEn: 'A simple 45-minute format that actually works',
        headingFr: 'Un format simple de 45 minutes qui fonctionne vraiment',
        bulletsEn: [
          'Minutes 0–5: Write the two or three questions nobody in the group feels sure about on page 1 of the whiteboard.',
          'Minutes 5–25: Take turns solving one question aloud while another classmate checks steps and units.',
          'Minutes 25–40: Work quietly on one fresh practice question by yourself, then compare answers together.',
          'Minutes 40–45: Save a quick copy of the final board notes and pick who hosts the next session.',
        ],
        bulletsFr: [
          'Minutes 0–5 : noter les deux ou trois questions difficiles sur la première page du tableau blanc.',
          'Minutes 5–25 : chacun explique à tour de rôle une étape pendant que les autres vérifient le raisonnement.',
          'Minutes 25–40 : travailler individuellement sur un exercice similaire puis comparer les résultats.',
          'Minutes 40–45 : sauvegarder le tableau et décider du thème de la prochaine séance.',
        ],
        paragraphsEn: [
          'If your whole group gets genuinely stuck on a question, resist guessing. Write the question down carefully and bring it to your subject teacher during the next lesson — that turns a study hurdle into a great classroom discussion.',
        ],
        paragraphsFr: [
          'Si personne dans le groupe ne trouve la solution, évitez de deviner. Notez proprement la question pour la poser à votre enseignant au prochain cours.',
        ],
      },
    ],
  },
];

const CATEGORIES: Array<{ key: 'all' | GuideArticle['categoryKey']; en: string; fr: string }> = [
  { key: 'all', en: 'All Guides', fr: 'Tous les guides' },
  { key: 'finance', en: 'Finance & MoMo', fr: 'Finances & MoMo' },
  { key: 'academics', en: 'Academics & Grading', fr: 'Pédagogie & Notes' },
  { key: 'administration', en: 'Administration', fr: 'Administration' },
  { key: 'families', en: 'Parents & Families', fr: 'Parents & Familles' },
  { key: 'compliance', en: 'Privacy & Archives', fr: 'Confidentialité' },
];

interface PublicGuidesViewProps {
  lang: Lang;
  breadcrumb: React.ReactNode;
  initialArticleId?: string;
  customGuides?: EditorialGuideItem[];
  onRegisterSchool: () => void;
  onOpenVerify: () => void;
  onOpenAcademics: () => void;
}

function mapCategoryKey(category: string): GuideArticle['categoryKey'] {
  const c = category.toLowerCase();
  if (/finance|bursar|money|momo|fee|tuition/.test(c)) return 'finance';
  if (/academic|grading|technical|vocational|exam|gce|bac/.test(c)) return 'academics';
  if (/parent|family|handbook|student/.test(c)) return 'families';
  if (/privacy|security|document|compliance|fraud/.test(c)) return 'compliance';
  return 'administration';
}

function toGuideArticle(item: EditorialGuideItem): GuideArticle {
  const parasEn = String(item.body_en || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const parasFr = String(item.body_fr || item.body_en || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    id: item.slug || item.id,
    categoryKey: mapCategoryKey(item.category || ''),
    categoryEn: item.category || 'Editorial Guide',
    categoryFr: item.category || 'Guide éditorial',
    titleEn: item.title_en || item.title_fr,
    titleFr: item.title_fr || item.title_en,
    summaryEn: item.summary_en || item.summary_fr,
    summaryFr: item.summary_fr || item.summary_en,
    readMinutes: Math.max(1, Number(item.read_time_minutes || 4)),
    updatedAt: item.updated_at || new Date().toISOString().slice(0, 10),
    authorEn: 'KRR GLOBAL Editorial Desk',
    authorFr: 'Rédaction KRR GLOBAL',
    sections: [
      {
        headingEn: 'Overview & Practical Guidance',
        headingFr: 'Présentation & conseils pratiques',
        paragraphsEn: parasEn.length > 0 ? parasEn : [item.summary_en || item.title_en],
        paragraphsFr: parasFr.length > 0 ? parasFr : [item.summary_fr || item.title_fr],
      },
    ],
  };
}

export function PublicGuidesView({
  lang,
  breadcrumb,
  initialArticleId,
  customGuides,
  onRegisterSchool,
  onOpenVerify,
  onOpenAcademics,
}: PublicGuidesViewProps) {
  const allArticles = useMemo(() => {
    const publishedCustom = (customGuides || [])
      .filter((g) => g && g.published !== false && (g.title_en || g.title_fr))
      .map(toGuideArticle);
    const seen = new Set(publishedCustom.map((a) => a.id));
    const merged = [...publishedCustom];
    for (const art of PUBLIC_GUIDE_ARTICLES) {
      if (!seen.has(art.id)) {
        merged.push(art);
        seen.add(art.id);
      }
    }
    return merged.length > 0 ? merged : PUBLIC_GUIDE_ARTICLES;
  }, [customGuides]);

  const [activeId, setActiveId] = useState<string>(
    initialArticleId && allArticles.some((a) => a.id === initialArticleId)
      ? initialArticleId
      : allArticles[0].id
  );
  const [selectedCategory, setSelectedCategory] = useState<'all' | GuideArticle['categoryKey']>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (initialArticleId && allArticles.some((a) => a.id === initialArticleId)) {
      setActiveId(initialArticleId);
    } else if (!allArticles.some((a) => a.id === activeId) && allArticles.length > 0) {
      setActiveId(allArticles[0].id);
    }
  }, [initialArticleId, allArticles, activeId]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allArticles.filter((art) => {
      if (selectedCategory !== 'all' && art.categoryKey !== selectedCategory) return false;
      if (!q) return true;
      const haystack = [
        art.titleEn,
        art.titleFr,
        art.summaryEn,
        art.summaryFr,
        art.categoryEn,
        art.categoryFr,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allArticles, selectedCategory, searchQuery]);

  const activeArticle =
    allArticles.find((a) => a.id === activeId) || allArticles[0];

  const relatedArticles = useMemo(
    () =>
      allArticles
        .filter((a) => a.id !== activeArticle.id)
        .sort((a, b) => Number(b.categoryKey === activeArticle.categoryKey) - Number(a.categoryKey === activeArticle.categoryKey))
        .slice(0, 3),
    [allArticles, activeArticle]
  );

  const getArticleIcon = (id: string) => {
    switch (id) {
      case 'verify-school-fees-mobile-money':
        return <Smartphone className="w-4 h-4 shrink-0" />;
      case 'understanding-bilingual-report-cards':
        return <FileCheck2 className="w-4 h-4 shrink-0" />;
      case 'back-to-school-digital-checklist':
        return <CheckSquare className="w-4 h-4 shrink-0" />;
      case 'school-fee-installment-policy':
        return <CalendarCheck className="w-4 h-4 shrink-0" />;
      case 'technical-vocational-workshop-assessment':
        return <Wrench className="w-4 h-4 shrink-0" />;
      case 'student-data-privacy-digital-archives':
        return <Scale className="w-4 h-4 shrink-0" />;
      case 'running-fair-class-councils':
        return <BookOpen className="w-4 h-4 shrink-0" />;
      default:
        return <Users className="w-4 h-4 shrink-0" />;
    }
  };

  function selectArticle(id: string) {
    setActiveId(id);
    window.scrollTo({ top: 120, behavior: 'smooth' });
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {breadcrumb}

      <header className="max-w-3xl space-y-2.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5" />
          <span>{lang === 'fr' ? 'Ressources & Guides Pratiques' : 'Practical Guides & Resources'}</span>
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white tracking-tight">
          {lang === 'fr'
            ? 'Guides bilingues pour la gestion scolaire moderne'
            : 'Bilingual Guides for Modern School Administration'}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
          {lang === 'fr'
            ? `${allArticles.length} guides concrets rédigés pour les chefs d’établissement, économes, secrétaires, enseignants et familles d’écoles générales, bilingues et techniques.`
            : `${allArticles.length} original operational guides written for principals, bursars, secretaries, teachers, and families across general, bilingual, and technical schools.`}
        </p>
      </header>

      {/* Featured Official PDF Guide & School Presentation Brochure */}
      <section className="rounded-2xl border border-indigo-200 dark:border-indigo-900/60 bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#312E81] text-white p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-md">
        <div className="space-y-2 max-w-2xl">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
            {lang === 'fr' ? 'Brochure Officielle & Guide Pratique (PDF — 8 pages)' : 'Official Brochure & Platform Guide (8-Page PDF)'}
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug">
            {lang === 'fr'
              ? 'Téléchargez le guide complet pour présenter la plateforme à votre école'
              : 'Take Our Complete Guide Offline & Share With Your School Board'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
            {lang === 'fr'
              ? 'Inclut la Maternelle, le Primaire, le Secondaire, la Classe Virtuelle, le Tableau Blanc géant, l’IA, les tarifs en direct, un QR code officiel et le plan de navigation de chaque portail.'
              : 'Covers Nursery, Primary & Secondary parity, Live Virtual Classroom, Extra-Large Whiteboard, AI tools, live subscription plans, official QR codes, and a role-by-role navigation map.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href={resolveApiUrl('/api/public/platform-guide.pdf?lang=en&download=1')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>English PDF</span>
          </a>
          <a
            href={resolveApiUrl('/api/public/platform-guide.pdf?lang=fr&download=1')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/25 text-white font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>Version Française (PDF)</span>
          </a>
          <a
            href={resolveApiUrl(`/api/public/platform-guide.pdf?lang=${lang === 'fr' ? 'fr' : 'en'}&download=0`)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-semibold text-amber-200 hover:text-white hover:underline whitespace-nowrap"
          >
            <span>{lang === 'fr' ? 'Aperçu' : 'Preview'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>

      {/* Filter bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setSelectedCategory(cat.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#0F2942] text-white border-[#0F2942] dark:bg-amber-600 dark:border-amber-600'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {lang === 'fr' ? cat.fr : cat.en}
              </button>
            );
          })}
        </div>
        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={lang === 'fr' ? 'Rechercher un guide...' : 'Search guides...'}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
          />
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        {/* Sidebar article directory */}
        <aside className="lg:col-span-4 space-y-3" aria-label={lang === 'fr' ? 'Liste des guides' : 'Guide directory'}>
          {filteredArticles.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-xs text-slate-500">
              {lang === 'fr' ? 'Aucun guide ne correspond à votre recherche.' : 'No guides match your filter.'}
            </div>
          ) : (
            filteredArticles.map((art) => {
              const selected = art.id === activeArticle.id;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => selectArticle(art.id)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors space-y-1.5 ${
                    selected
                      ? 'border-[#0F2942] bg-[#0F2942] text-white dark:border-amber-500 dark:bg-amber-600'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600'
                  }`}
                >
                  <div className={`flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide ${selected ? 'text-amber-200 dark:text-amber-100' : 'text-amber-700 dark:text-amber-400'}`}>
                    {getArticleIcon(art.id)}
                    <span>{lang === 'fr' ? art.categoryFr : art.categoryEn}</span>
                  </div>
                  <p className="font-display text-sm font-bold leading-snug">
                    {lang === 'fr' ? art.titleFr : art.titleEn}
                  </p>
                  <p className={`text-xs flex items-center gap-1.5 ${selected ? 'text-slate-200 dark:text-amber-50' : 'text-slate-500 dark:text-slate-400'}`}>
                    <Clock className="w-3 h-3" />
                    <span>{art.readMinutes} {lang === 'fr' ? 'min de lecture' : 'min read'}</span>
                  </p>
                </button>
              );
            })
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{lang === 'fr' ? 'Outils utiles' : 'Quick Tools'}</span>
            </div>
            <div className="flex flex-col items-start gap-2">
              <button
                type="button"
                onClick={onOpenVerify}
                className="text-[#0F2942] dark:text-amber-400 font-semibold hover:underline inline-flex items-center gap-1"
              >
                <span>{lang === 'fr' ? 'Vérifier un reçu ou bulletin' : 'Verify a Receipt or Report Card'}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onOpenAcademics}
                className="text-[#0F2942] dark:text-amber-400 font-semibold hover:underline inline-flex items-center gap-1"
              >
                <span>{lang === 'fr' ? 'Parcours bilingues et techniques' : 'Explore Academic Pathways'}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={onRegisterSchool}
                className="text-[#0F2942] dark:text-amber-400 font-semibold hover:underline inline-flex items-center gap-1"
              >
                <span>{lang === 'fr' ? 'Inscrire votre établissement' : 'Register Your School'}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </aside>

        {/* Active full article */}
        <article className="lg:col-span-8 space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 space-y-6">
            <div className="space-y-3 border-b border-slate-200 dark:border-slate-800 pb-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                {lang === 'fr' ? activeArticle.categoryFr : activeArticle.categoryEn}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white leading-tight">
                {lang === 'fr' ? activeArticle.titleFr : activeArticle.titleEn}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'fr' ? activeArticle.summaryFr : activeArticle.summaryEn}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-1">
                <span>{lang === 'fr' ? activeArticle.authorFr : activeArticle.authorEn}</span>
                <span>·</span>
                <time dateTime={activeArticle.updatedAt}>
                  {lang === 'fr' ? 'Mis à jour le' : 'Updated'} {activeArticle.updatedAt}
                </time>
                <span>·</span>
                <span>{activeArticle.readMinutes} {lang === 'fr' ? 'min de lecture' : 'min read'}</span>
              </div>
            </div>

            <div className="space-y-7">
              {activeArticle.sections.map((section) => {
                const heading = lang === 'fr' ? section.headingFr : section.headingEn;
                const paragraphs = lang === 'fr' ? section.paragraphsFr : section.paragraphsEn;
                const bullets = lang === 'fr' ? section.bulletsFr : section.bulletsEn;
                return (
                  <section key={heading} className="space-y-3">
                    <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                      {heading}
                    </h3>
                    {paragraphs.map((p, idx) => (
                      <p
                        key={idx}
                        className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed"
                      >
                        {p}
                      </p>
                    ))}
                    {bullets && bullets.length > 0 && (
                      <ul className="space-y-2 pt-1 pl-5 list-disc text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed marker:text-amber-600">
                        {bullets.map((b, idx) => (
                          <li key={idx}>{b}</li>
                        ))}
                      </ul>
                    )}
                    {section.table && (
                      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 mt-3">
                        <table className="w-full text-left text-xs sm:text-sm">
                          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              {(lang === 'fr' ? section.table.headersFr : section.table.headersEn).map((h) => (
                                <th key={h} className="px-3.5 py-2.5 font-semibold whitespace-nowrap">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                            {(lang === 'fr' ? section.table.rowsFr : section.table.rowsEn).map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`px-3.5 py-2.5 ${cIdx === 0 ? 'font-semibold text-slate-900 dark:text-white whitespace-nowrap' : ''}`}
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>

            <div className="pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'fr'
                  ? 'Prêt à structurer votre établissement sur une plateforme sécurisée ?'
                  : 'Ready to organize your school on a structured bilingual platform?'}
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={onOpenVerify}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {lang === 'fr' ? 'Vérifier un document' : 'Verify Document'}
                </button>
                <button
                  type="button"
                  onClick={onRegisterSchool}
                  className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold hover:bg-[#163A5C]"
                >
                  {lang === 'fr' ? 'Inscrire une école' : 'Register a School'}
                </button>
              </div>
            </div>
          </div>

          {/* Related Guides for deep internal linking & reader engagement */}
          <section className="space-y-3" aria-label={lang === 'fr' ? 'Guides recommandés' : 'Related guides'}>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {lang === 'fr' ? 'À lire également' : 'Related Practical Guides'}
            </h3>
            <div className="grid sm:grid-cols-3 gap-3">
              {relatedArticles.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => selectArticle(rel.id)}
                  className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-slate-400 dark:hover:border-slate-600 transition-colors flex flex-col justify-between gap-2"
                >
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                      {lang === 'fr' ? rel.categoryFr : rel.categoryEn}
                    </p>
                    <p className="font-display text-xs font-bold text-slate-900 dark:text-white leading-snug">
                      {lang === 'fr' ? rel.titleFr : rel.titleEn}
                    </p>
                  </div>
                  <p className="text-[11px] font-semibold text-[#0F2942] dark:text-amber-400 inline-flex items-center gap-1">
                    <span>{lang === 'fr' ? 'Lire le guide' : 'Read guide'}</span>
                    <ArrowRight className="w-3 h-3" />
                  </p>
                </button>
              ))}
            </div>
          </section>
        </article>
      </div>
    </div>
  );
}
