export interface PwaSettingsConfig {
  app_name: string;
  short_name: string;
  description: string;
  theme_color: string;
  background_color: string;
  install_prompt_enabled: boolean;
  install_button_label_en: string;
  install_button_label_fr: string;
  install_banner_title_en: string;
  install_banner_title_fr: string;
  install_banner_desc_en: string;
  install_banner_desc_fr: string;
  offline_notice_en: string;
  offline_notice_fr: string;
}

export interface EditorialGuideRecord {
  id: string;
  slug: string;
  category: string;
  read_time_minutes: number;
  published: boolean;
  updated_at: string;
  title_en: string;
  title_fr: string;
  summary_en: string;
  summary_fr: string;
  body_en: string;
  body_fr: string;
}

export const DEFAULT_PWA_SETTINGS: PwaSettingsConfig = {
  app_name: 'KRR GLOBAL School Management Platform',
  short_name: 'KRR GLOBAL',
  description:
    'Bilingual school admissions, GCE & BEPC/BAC report card processing, Mobile Money fee verification, and QR-verified official PDF receipts.',
  theme_color: '#0F2942',
  background_color: '#0A192F',
  install_prompt_enabled: true,
  install_button_label_en: 'Install App',
  install_button_label_fr: 'Installer l’app',
  install_banner_title_en: 'Install KRR GLOBAL on Your Device',
  install_banner_title_fr: 'Installez KRR GLOBAL sur votre appareil',
  install_banner_desc_en:
    'Get instant home-screen access on Android, iPhone, iPad, Windows, and Mac with faster loading and offline viewing of cached pages.',
  install_banner_desc_fr:
    'Accédez en un clic depuis votre écran d’accueil sur Android, iPhone, iPad, Windows et Mac avec un chargement rapide et la consultation hors ligne.',
  offline_notice_en:
    'You are viewing cached content while offline. Connect to the internet to submit forms, verify receipts, or synchronize live school records.',
  offline_notice_fr:
    'Vous consultez le contenu en cache hors ligne. Reconnectez-vous pour soumettre des formulaires, vérifier des reçus ou synchroniser les données.',
};

export const DEFAULT_EDITORIAL_GUIDES: EditorialGuideRecord[] = [
  {
    id: 'guide-bilingual-grading',
    slug: 'cameroon-bilingual-gce-bepc-bac-grading-guide',
    category: 'Academic Standards',
    read_time_minutes: 6,
    published: true,
    updated_at: '2026-12-20',
    title_en: 'Understanding Anglophone (GCE) & Francophone (BEPC, Probatoire, BAC) Term Grading',
    title_fr: 'Comprendre la notation anglophone (GCE) et francophone (BEPC, Probatoire, BAC)',
    summary_en:
      'A practical breakdown for principals, teachers, and parents on weighted subject coefficients, term averages on a 20-point scale, and bilingual promotion benchmarks.',
    summary_fr:
      'Un guide pratique pour directions, enseignants et parents sur les coefficients pondérés, les moyennes sur 20 et les seuils de passage bilingues.',
    body_en:
      'Schools operating both Anglophone and Francophone sub-systems juggle distinct assessment terminology every term while sharing the same end-of-year accountability standards. In the Anglophone track, continuous assessment (CA) marks combine with sequence or terminal exams from Nursery and Primary through Form 1–5 (GCE Ordinary Level) and Lower/Upper Sixth (GCE Advanced Level). In the Francophone track, evaluations run across 6ème to 3ème (BEPC) and Seconde to Terminale (Probatoire and Baccalauréat) with stream-specific subject coefficients.\n\nAccurate weighted average computation follows one transparent formula: each subject mark (normalized to /20) is multiplied by its official coefficient, summed across all registered subjects, and divided by the total coefficient weight. For example, Mathematics with a coefficient of 5 carries five times the weight of a minor elective with coefficient 1. Publishing the exact breakdown—CA score, practical score where applicable, exam mark, coefficient, weighted total, and class rank—eliminates end-of-term disputes between families and subject teachers.\n\nBefore releasing official PDF or Word report cards, principals and exam officers should enforce two safeguards: checking that every subject mark sits strictly inside the school ceiling (0–20 by default) and locking a cryptographic snapshot hash of the computed weighted average so no printed transcript can later be altered unnoticed.',
    body_fr:
      'Les établissements bilingues gèrent chaque trimestre deux terminologies d’évaluation distinctes tout en respectant les mêmes exigences de transparence. En section anglophone, les contrôles continus (CA) s’articulent avec les examens de séquence jusqu’au GCE O/L et A/L. En section francophone, les moyennes trimestrielles couvrent la 6ème à la 3ème (BEPC) puis la Seconde à la Terminale (Probatoire et Baccalauréat) selon les coefficients de chaque série.\n\nLe calcul pondéré suit une règle simple : la note sur 20 de chaque matière est multipliée par son coefficient, les produits sont additionnés puis divisés par le total des coefficients. L’affichage détaillé (note CC, TP éventuel, examen, coefficient, produit et rang) prévient les contestations en fin de trimestre.\n\nAvant diffusion officielle, l’équipe examen doit contrôler le respect des plafonds (0 à 20) et figer une empreinte cryptographique de la moyenne pour empêcher toute falsification ultérieure du bulletin imprimé.',
  },
  {
    id: 'guide-technical-vocational',
    slug: 'technical-vocational-education-tracks-guide',
    category: 'Technical Education',
    read_time_minutes: 5,
    published: true,
    updated_at: '2026-12-20',
    title_en: 'Organizing Technical & Vocational Trades Alongside General Secondary Streams',
    title_fr: 'Structurer les filières techniques et professionnelles aux côtés du général',
    summary_en:
      'How technical colleges manage workshop practicals, industrial and commercial specialties (CAP, Technical Years 1–7, BAC Technique), and equipment safety.',
    summary_fr:
      'Comment les collèges techniques organisent les ateliers pratiques, spécialités industrielles et commerciales (CAP, Years 1–7, BAC Technique) et la sécurité.',
    body_en:
      'Technical and vocational colleges carry operational requirements that generic school spreadsheets routinely miss. Alongside core languages and mathematics, students enroll in specialized trades such as Electrical Installation, Building Construction, Automotive Mechanics, Accounting & Finance, Secretarial Duties, Carpentry, Welding, and Computer Maintenance—spanning Year 1–7 (Anglophone Technical) or Première à Terminale Technique (CAP, Probatoire de Technicien, and Baccalauréat Technique).\n\nHigh-performing technical departments track practical workshop scores separately from written theory papers before rolling them into the final weighted subject mark. Recording workshop attendance, tool inventory, consumable stock alerts, and safety compliance directly inside the department workspace keeps laboratory sessions running smoothly and documents real-world skill mastery for parents and employers.\n\nDuring online admissions, displaying published trade options, entry requirements, and class-specific practical fee schedules helps families select the right career track early in the registration season without crowded information desks.',
    body_fr:
      'Les établissements techniques ont des besoins que les tableurs classiques ne couvrent pas. En parallèle des matières générales, les élèves suivent des filières spécialisées : Électricité, Génie Civil, Mécanique Automobile, Comptabilité, Secrétariat, Menuiserie, Soudure ou Maintenance Informatique (CAP, Probatoire Technique, BAC Technique ou Technical Years 1–7).\n\nUne bonne organisation sépare les notes d’atelier pratique de la théorie avant de calculer la note finale pondérée. Le suivi du matériel, des consommables et de la présence en atelier garantit un apprentissage sûr et concret.\n\nPublier clairement les spécialités ouvertes, prérequis et grilles de frais techniques dès l’ouverture des inscriptions permet aux familles de faire un choix éclairé à distance.',
  },
  {
    id: 'guide-momo-bursary-verification',
    slug: 'mobile-money-tuition-verification-anti-fraud',
    category: 'Finance & Bursary',
    read_time_minutes: 5,
    published: true,
    updated_at: '2026-12-20',
    title_en: 'Why Manual MTN MoMo & Orange Money Verification Protects School Fee Ledgers',
    title_fr: 'Pourquoi la vérification manuelle MTN MoMo & Orange Money protège l’économat',
    summary_en:
      'Best practices for preventing fake SMS screenshots, reconciling multi-tranche tuition installments, and maintaining an audit-ready school cashbook.',
    summary_fr:
      'Bonnes pratiques pour éviter les fausses captures SMS, rapprocher les tranches de scolarité et tenir un journal comptable vérifiable.',
    body_en:
      'Mobile Money has transformed tuition collection across Cameroon by letting parents pay from their phones instead of carrying cash through crowded back-to-school traffic. Yet edited confirmation screenshots, reused transaction IDs, and accidental wrong-number transfers still cause painful disputes every September and January.\n\nThe safest bursary workflow separates submission from confirmation. When a parent transfers an installment to the official school MTN MoMo or Orange Money number, they submit the exact amount, sender phone number, date, operator transaction reference ID, and a screenshot or SMS slip. Until a human bursar matches that reference ID against the school wallet statement, the submission stays strictly marked PENDING—zero automatic balance deductions, zero premature receipts.\n\nOnce confirmed, the ledger updates atomically, computes the remaining tranche balance, and issues a sequentially numbered bilingual A4 PDF receipt carrying a QR verification code. If an error ever occurs, the receipt is never deleted; instead, an authorized administrator records an audited reversal or fee adjustment with an explicit reason.',
    body_fr:
      'Le Mobile Money a simplifié le paiement des frais scolaires, mais les captures SMS modifiées, références réutilisées ou erreurs de numéro génèrent encore des litiges coûteux à chaque rentrée.\n\nLa méthode la plus sûre dissocie le dépôt de la preuve et la validation comptable. Tant que l’économe n’a pas vérifié la référence opérateur sur le relevé officiel MTN MoMo ou Orange Money de l’école, le paiement reste EN ATTENTE sans modifier le solde.\n\nDès validation, un reçu PDF A4 bilingue numéroté avec QR code est émis automatiquement. Aucun reçu confirmé n’est supprimé : toute correction passe par une annulation ou un ajustement audité.',
  },
  {
    id: 'guide-report-card-verification',
    slug: 'authenticating-report-cards-and-qr-receipts',
    category: 'Document Security',
    read_time_minutes: 4,
    published: true,
    updated_at: '2026-12-20',
    title_en: 'How to Verify Official Report Cards & Tuition Receipts Against Forgery',
    title_fr: 'Comment vérifier l’authenticité des bulletins et reçus officiels',
    summary_en:
      'Step-by-step instructions for transfer admissions officers, inspectors, and parents using QR verification codes, SHA-256 digests, and arithmetic audits.',
    summary_fr:
      'Étapes pratiques pour les responsables des admissions, inspecteurs et parents grâce aux codes QR, empreintes SHA-256 et contrôles arithmétiques.',
    body_en:
      'Transferring students often present printed transcripts from previous terms or schools, and forged PDFs with altered final averages are increasingly hard to spot by eye alone. Reliable verification combines three independent checks: registry matching, mathematical consistency, and visual inspection.\n\nFirst, look for the printed verification code—KRRV-... for confirmed tuition receipts and KRR-RC-... for issued term report cards—or scan its embedded QR code. Entering the code on the public Verify page (or inside the school’s Report Card Scanner) pulls the immutable issued snapshot directly from the database: official student name, class, term, weighted average, total coefficient, and validity status (VALID vs. REVOKED).\n\nSecond, when evaluating external transcripts without a digital code, the Report Card Scanner checks duplicate file SHA-256 hashes across applicants so the same scan cannot be reused for multiple candidates, and recomputes the weighted average from individual subject marks and coefficients to highlight any arithmetic discrepancy immediately.',
    body_fr:
      'Lors d’un transfert scolaire, repérer un bulletin modifié à l’œil nu devient difficile. Un contrôle fiable combine trois niveaux : la correspondance registre, la cohérence arithmétique et l’inspection visuelle.\n\nRepérez le code unique imprimé (KRRV-... pour les reçus de scolarité, KRR-RC-... pour les bulletins) ou scannez le code QR. La vérification affiche immédiatement l’enregistrement officiel : élève, classe, trimestre, moyenne pondérée et statut (VALIDE ou RÉVOQUÉ).\n\nPour les relevés externes sans code, le scanner contrôle l’empreinte SHA-256 pour éviter la réutilisation d’un même fichier et recalcule automatiquement la moyenne pondérée à partir des notes et coefficients saisis.',
  },
  {
    id: 'guide-parent-handbook',
    slug: 'parent-guide-online-admissions-installments-attendance',
    category: 'Parent Guide',
    read_time_minutes: 5,
    published: true,
    updated_at: '2026-12-20',
    title_en: 'Parent Handbook: Applying Online, Managing Tranches & Following Attendance',
    title_fr: 'Guide des parents : Inscriptions en ligne, tranches et suivi des présences',
    summary_en:
      'Everything families need to register multiple children from one account, track approval steps, pay school fees securely, and download documents anytime.',
    summary_fr:
      'Tout ce qu’il faut savoir pour inscrire plusieurs enfants depuis un seul compte, payer en sécurité et télécharger reçus et bulletins.',
    body_en:
      'A single Parent Account gives families organized visibility across every enrolled child at a participating school—without repeating paperwork or making extra morning trips just to ask about an invoice balance.\n\nStart by submitting the online admission form with accurate birth date, desired class or technical trade, emergency contact phone number, and clear scans of required documents (typically birth certificate and prior term report card). Once the admissions office reviews and approves the dossier, the student automatically appears on your dashboard alongside the assigned tuition fee schedule and tranche deadlines.\n\nTo avoid missed reminders before examinations or fee cutoffs, keep your email and phone number current in your profile, confirm the school’s official Mobile Money number inside the portal before every transfer, and save copies of your downloaded QR-verified A4 PDF receipts for your family records.',
    body_fr:
      'Un seul compte Parent permet de suivre tous les enfants inscrits dans l’établissement, sans démarches répétées ni files d’attente matinales.\n\nDéposez le dossier d’admission avec des scans lisibles (acte de naissance et dernier bulletin). Dès validation par le secrétariat, le profil de l’élève apparaît avec l’échéancier complet des tranches de scolarité.\n\nAvant chaque transfert Mobile Money, vérifiez toujours le numéro officiel affiché dans le portail et conservez vos reçus PDF A4 vérifiables par QR code.',
  },
  {
    id: 'guide-back-to-school-checklist',
    slug: 'school-digital-readiness-back-to-school-checklist',
    category: 'School Operations',
    read_time_minutes: 4,
    published: true,
    updated_at: '2026-12-20',
    title_en: 'Back-to-School Readiness Checklist for Principals, Bursars & Registrars',
    title_fr: 'Liste de préparation de rentrée pour directions, économes et secrétariats',
    summary_en:
      'A structured pre-term rollout plan covering academic year setup, fee schedules, teacher assignments, timetable publishing, and mobile app installation.',
    summary_fr:
      'Un plan pratique avant la rentrée : année scolaire, grille tarifaire, affectation des enseignants, emplois du temps et installation de l’application.',
    body_en:
      'Smooth academic years are built two weeks before students walk through the campus gate. Use this five-step checklist to prepare your school workspace ahead of peak admissions:\n\n1. Activate the Academic Year & Class Catalog: Confirm Nursery, Primary, Secondary, or Technical trades are open with accurate capacities and stream definitions.\n2. Publish Fee Schedules & Installment Deadlines: Double-check registration fees, tuition totals, optional transport or boarding charges, and tranche due dates (e.g., 30% / 40% / 30%) so families receive transparent invoices from day one.\n3. Verify Receiving Mobile Money Numbers & Signatures: Confirm your MTN MoMo / Orange Money wallet names match the school’s official account and upload the principal’s authorized stamp and digital signature for automated A4 PDF receipts.\n4. Assign Teachers, Subjects & Timetables: Link each staff member to their exact classes and subjects so mark entry, daily attendance, and duty post dashboards load immediately with proper access restrictions.\n5. Share the Installable Portal Link: Invite parents and staff to install the web app directly onto their phones and computers for quick one-tap access to receipts, attendance alerts, and published report cards throughout the term.',
    body_fr:
      'Une rentrée sereine se prépare deux semaines avant l’ouverture des classes. Suivez ces cinq étapes essentielles :\n\n1. Activez l’année scolaire et les classes/filières avec leurs capacités.\n2. Publiez la grille tarifaire complète et les échéances par tranches (ex. 30 % / 40 % / 30 %).\n3. Vérifiez vos numéros MTN MoMo / Orange Money ainsi que le cachet et la signature officielle pour les reçus PDF.\n4. Affectez les enseignants aux matières, classes et emplois du temps avec les droits adaptés.\n5. Invitez parents et personnel à installer l’application depuis leur navigateur sur téléphone et ordinateur.',
  },
];
