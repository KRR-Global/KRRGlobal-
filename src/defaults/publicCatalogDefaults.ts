import type { DeveloperApiCatalog, SaasPublicSettings, SaasSubscriptionPlan } from '../types';

export const DEFAULT_SAAS_PLANS: SaasSubscriptionPlan[] = [
  {
    id: 1,
    code: 'STARTER',
    name_en: 'Starter Campus',
    name_fr: 'Forfait Démarrage',
    description_en:
      'Essential online admissions, fee invoices, Mobile Money proof verification, and official PDF receipts for growing schools.',
    description_fr:
      'Inscriptions en ligne, facturation des frais, vérification Mobile Money et reçus PDF officiels.',
    billing_period: 'ANNUAL',
    duration_days: 365,
    price: 120000,
    currency: 'XAF',
    max_students: 350,
    max_staff: 35,
    storage_limit_mb: 1024,
    allowed_modules_json: JSON.stringify({
      library: false,
      resources: true,
      transport: false,
      boarding: false,
      messaging: true,
      timetable: true,
      hr_attendance: true,
    }),
    features_json: JSON.stringify([
      'Up to 350 active students & 35 staff',
      'Online Admissions + Document Uploads',
      'MTN MoMo & Orange Money Verification',
      'Official A4 QR-Verified PDF Receipts',
      'Bilingual English & French Portals',
    ]),
    features: [
      'Up to 350 active students & 35 staff',
      'Online Admissions + Document Uploads',
      'MTN MoMo & Orange Money Verification',
      'Official A4 QR-Verified PDF Receipts',
      'Bilingual English & French Portals',
    ],
    trial_enabled: 0,
    trial_days: 0,
    grace_period_days: 7,
    expired_mode: 'READ_ONLY',
    allow_upgrade: 1,
    allow_downgrade: 0,
    is_featured: 0,
    is_active: 1,
    sort_order: 1,
  },
  {
    id: 2,
    code: 'STANDARD_BILINGUAL',
    name_en: 'Standard Bilingual',
    name_fr: 'Standard Bilingue',
    description_en:
      'Complete Anglophone & Francophone General + Technical education management, report card scanner, HR, and parent/student portals.',
    description_fr:
      'Gestion complète bilingue général & technique, scanner de bulletins, RH et portails parents/élèves.',
    billing_period: 'ANNUAL',
    duration_days: 365,
    price: 250000,
    currency: 'XAF',
    max_students: 1200,
    max_staff: 120,
    storage_limit_mb: 5120,
    allowed_modules_json: JSON.stringify({
      library: true,
      resources: true,
      transport: true,
      boarding: true,
      messaging: true,
      timetable: true,
      hr_attendance: true,
    }),
    features_json: JSON.stringify([
      'Up to 1,200 students & 120 staff',
      'Anglophone & Francophone General + Technical Trades',
      'Anti-Fraud Report Card Scanner & OCR',
      'Installments, Fee Adjustments & Automated Reminders',
      'Student Portal, Timetable, Attendance & Library',
    ]),
    features: [
      'Up to 1,200 students & 120 staff',
      'Anglophone & Francophone General + Technical Trades',
      'Anti-Fraud Report Card Scanner & OCR',
      'Installments, Fee Adjustments & Automated Reminders',
      'Student Portal, Timetable, Attendance & Library',
    ],
    trial_enabled: 1,
    trial_days: 14,
    grace_period_days: 10,
    expired_mode: 'READ_ONLY',
    allow_upgrade: 1,
    allow_downgrade: 1,
    is_featured: 1,
    is_active: 1,
    sort_order: 2,
  },
  {
    id: 3,
    code: 'ENTERPRISE',
    name_en: 'Enterprise Multi-Campus',
    name_fr: 'Entreprise Multi-Campus',
    description_en:
      'High-capacity institutional plan with expanded student/staff quotas, full campus operations modules, and custom branding.',
    description_fr:
      'Forfait institutionnel haute capacité avec tous les modules campus, image de marque personnalisée et support prioritaire.',
    billing_period: 'ANNUAL',
    duration_days: 365,
    price: 480000,
    currency: 'XAF',
    max_students: 5000,
    max_staff: 400,
    storage_limit_mb: 20480,
    allowed_modules_json: JSON.stringify({
      library: true,
      resources: true,
      transport: true,
      boarding: true,
      messaging: true,
      timetable: true,
      hr_attendance: true,
    }),
    features_json: JSON.stringify([
      'Up to 5,000 students & 400 staff',
      '20 GB private document & receipt vault',
      'Transport, Boarding, HR & Campus Messaging',
      'Digital Admin Signatures & White-Label Microsite',
      'Dedicated Billing & Priority Support',
    ]),
    features: [
      'Up to 5,000 students & 400 staff',
      '20 GB private document & receipt vault',
      'Transport, Boarding, HR & Campus Messaging',
      'Digital Admin Signatures & White-Label Microsite',
      'Dedicated Billing & Priority Support',
    ],
    trial_enabled: 0,
    trial_days: 0,
    grace_period_days: 14,
    expired_mode: 'READ_ONLY',
    allow_upgrade: 0,
    allow_downgrade: 1,
    is_featured: 0,
    is_active: 1,
    sort_order: 3,
  },
];

export const DEFAULT_SAAS_SETTINGS: SaasPublicSettings = {
  platform_name: 'KRR GLOBAL',
  platform_tagline_en: 'Simplifying Education Administration. Connecting Schools, Parents and Students.',
  platform_tagline_fr: 'Simplifier l’administration scolaire. Connecter écoles, parents et élèves.',
  company_legal_name: 'KRR GLOBAL Education Systems',
  support_email: 'support@krrglobal.com',
  support_phone: '+237 600 000 000',
  company_address: 'Douala, Cameroon',
  registration_enabled: true,
  default_currency: 'XAF',
  default_duration_days: 365,
  default_grace_days: 7,
  trial_policy_note: 'Optional evaluation trials may be configured per subscription plan.',
  upgrade_policy_note: 'Schools may upgrade or renew their active subscription by submitting verified Mobile Money proof.',
  mtn_momo_enabled: true,
  mtn_momo_number: '+237 670 000 100',
  mtn_momo_account_name: 'KRR GLOBAL SaaS Subscriptions',
  mtn_momo_instructions:
    'Dial *126#, transfer the exact subscription amount to the official KRR GLOBAL MTN MoMo number, keep your transaction reference ID, and upload your confirmation screenshot.',
  orange_money_enabled: true,
  orange_money_number: '+237 690 000 200',
  orange_money_account_name: 'KRR GLOBAL SaaS Subscriptions',
  orange_money_instructions:
    'Dial #150#, transfer the exact subscription amount to the official KRR GLOBAL Orange Money number, keep your transaction reference ID, and upload your confirmation screenshot.',
  accepted_currencies: ['XAF'],
  require_proof_upload: true,
  require_transaction_ref: true,
  required_fields: ['schoolName', 'schoolType', 'country', 'city', 'schoolPhone', 'adminFullName', 'adminEmail', 'adminPhone', 'password'],
  required_docs: ['PAYMENT_PROOF'],
  hero_headline_en: 'Clear Admissions, Honest Fee Records & Bilingual School Administration',
  hero_headline_fr: 'Inscriptions Claires, Suivi Fiable des Frais et Gestion Scolaire Bilingue',
  hero_subheadline_en:
    'Built for nursery, primary, secondary, and technical schools: parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating any ledger balance, and families download QR-verified A4 PDF receipts from home.',
  hero_subheadline_fr:
    'Conçu pour les écoles maternelles, primaires, secondaires et techniques : les parents inscrivent leurs enfants en ligne, l’économat vérifie chaque transfert MTN MoMo ou Orange Money avant toute validation et les familles téléchargent leur reçu PDF officiel à distance.',
  overview_title_en: 'Practical Software for School Proprietors, Principals, Bursars & Parents',
  overview_title_fr: 'Un Outil Pratique pour Fondateurs, Chefs d’Établissement, Économes et Parents',
  overview_body_en:
    'Across Cameroon and Central Africa, school offices spend September and January sorting paper admission files, handwritten receipt books, and disputed Mobile Money transfers. KRR GLOBAL replaces stacked spreadsheets and carbon-copy pads with separate, audit-logged workspaces for each school so admissions officers, teachers, bursars, parents, and students work from one verified record.',
  overview_body_fr:
    'Chaque rentrée, les secrétariats et économats passent des semaines à trier des dossiers papier, des carnets à souche et des confirmations Mobile Money contestées. KRR GLOBAL remplace les cahiers dispersés par un espace isolé et audité par établissement où direction, enseignants, économat, parents et élèves consultent des données concordantes.',
  features: [
    {
      title_en: 'Online Admissions & Document Vault',
      title_fr: 'Admissions en ligne & coffre documentaire',
      desc_en:
        'Parents submit child applications from home, upload birth certificates and prior report cards, and follow approval status without lining up at the gate.',
      desc_fr:
        'Les parents déposent les dossiers d’inscription à distance, joignent acte de naissance et dernier bulletin et suivent la décision en ligne.',
    },
    {
      title_en: 'Bilingual General & Technical Academics',
      title_fr: 'Pédagogie Anglophone, Francophone & Technique',
      desc_en:
        'Run Nursery, Primary, Form 1–Upper Sixth, 6ème–Terminale, and industrial or commercial technical trades with weighted subject coefficients.',
      desc_fr:
        'Gérez maternelle, primaire, Form 1–Upper Sixth, 6ème–Terminale et spécialités techniques avec calcul pondéré par coefficients.',
    },
    {
      title_en: 'Verified Mobile Money Bursary',
      title_fr: 'Économat Mobile Money vérifié',
      desc_en:
        'Configure registration fees and multi-tranche installments. Parents pay directly to the school MTN MoMo or Orange Money number and upload proof for bursar confirmation.',
      desc_fr:
        'Paramétrez inscription et tranches de scolarité. Les preuves MTN MoMo et Orange Money sont contrôlées par l’économe avant mise à jour du solde.',
    },
    {
      title_en: 'QR-Verified Official PDF Receipts',
      title_fr: 'Reçus PDF officiels avec QR code',
      desc_en:
        'Confirmed payments issue numbered bilingual A4 PDF receipts carrying the school crest, digital administrator signature, and instant QR check.',
      desc_fr:
        'Chaque validation génère un reçu PDF A4 bilingue numéroté avec en-tête de l’école, signature numérique et code QR vérifiable.',
    },
    {
      title_en: 'Anti-Fraud Report Card Verification',
      title_fr: 'Contrôle anti-fraude des bulletins',
      desc_en:
        'Published term report cards store cryptographic snapshot hashes and arithmetic totals so altered grades or forged averages are flagged immediately.',
      desc_fr:
        'Les bulletins publiés intègrent une empreinte cryptographique et une vérification arithmétique détectant toute falsification de moyenne.',
    },
    {
      title_en: 'Role-Isolated Campus Workspaces',
      title_fr: 'Espaces cloisonnés par rôle',
      desc_en:
        'Separate permissions for Principals, Bursars, Teachers, Admissions Officers, Librarians, Parents, and Students under one school tenant.',
      desc_fr:
        'Droits distincts pour Direction, Économat, Enseignants, Secrétariat, Parents et Élèves dans un environnement strictement cloisonné.',
    },
  ],
  benefits: [
    {
      role_en: 'School Proprietors & Principals',
      role_fr: 'Promoteurs & Direction',
      points_en: [
        'Complete multi-campus tenant isolation',
        'Configurable classes, trades, and fee schedules',
        'Real-time collection totals & immutable audit logs',
      ],
      points_fr: [
        'Cloisonnement strict par établissement',
        'Classes, filières et grilles tarifaires configurables',
        'Encaissements en temps réel et piste d’audit complète',
      ],
    },
    {
      role_en: 'Bursars & Accountants',
      role_fr: 'Économes & Comptables',
      points_en: [
        'Zero unverified balance deductions',
        'Side-by-side MoMo/OM reference and screenshot review',
        'Automated payment reminders before tranche deadlines',
      ],
      points_fr: [
        'Aucune diminution de solde sans confirmation',
        'Contrôle visuel des références et captures MoMo/OM',
        'Rappels automatisés avant les échéances de tranches',
      ],
    },
    {
      role_en: 'Teachers & Staff',
      role_fr: 'Enseignants & Personnel',
      points_en: [
        'Structured mark entry (CA, tests, practicals, exams)',
        'Daily class attendance & timetable lookup',
        'Automatic weighted average ranking and report cards',
      ],
      points_fr: [
        'Saisie structurée (CC, devoirs, TP, examens)',
        'Présences quotidiennes et emplois du temps',
        'Calcul automatique des moyennes, rangs et bulletins',
      ],
    },
    {
      role_en: 'Parents & Students',
      role_fr: 'Parents & Élèves',
      points_en: [
        'No morning queues just to submit slips or collect receipts',
        'Download official A4 PDF receipts and report cards anytime',
        'Track attendance, timetables, and excused leave requests',
      ],
      points_fr: [
        'Fini les files d’attente pour déposer un bordereau',
        'Téléchargement permanent des reçus PDF et bulletins',
        'Suivi des présences, emplois du temps et absences',
      ],
    },
  ],
  onboarding_steps: [
    {
      step: '01',
      title_en: 'Choose Subscription Plan',
      title_fr: 'Choisir un forfait',
      desc_en: 'Pick Starter, Standard Bilingual, or Enterprise based on student enrollment capacity and campus modules.',
      desc_fr: 'Sélectionnez le forfait adapté à vos effectifs et modules.',
    },
    {
      step: '02',
      title_en: 'Submit School Application',
      title_fr: 'Déposer la demande',
      desc_en: 'Enter official school details, country/currency, and your primary School Administrator login.',
      desc_fr: 'Renseignez les coordonnées officielles de l’école et le compte administrateur.',
    },
    {
      step: '03',
      title_en: 'View MoMo / OM Instructions',
      title_fr: 'Consulter les numéros MoMo / OM',
      desc_en: 'Copy the active KRR GLOBAL MTN MoMo or Orange Money number and exact subscription fee.',
      desc_fr: 'Relevez les numéros officiels MTN MoMo ou Orange Money de la plateforme.',
    },
    {
      step: '04',
      title_en: 'Upload Payment Proof',
      title_fr: 'Joindre la preuve de paiement',
      desc_en: 'Submit transaction reference ID, payment date, sender number, and confirmation screenshot or PDF.',
      desc_fr: 'Saisissez la référence opérateur et téléversez la capture justificative.',
    },
    {
      step: '05',
      title_en: 'Super Admin Verification',
      title_fr: 'Vérification Super Admin',
      desc_en: 'A billing administrator checks the transfer on the receiving wallet—no blind auto-activation.',
      desc_fr: 'Un administrateur vérifie la réception réelle des fonds avant activation.',
    },
    {
      step: '06',
      title_en: 'Tenant Provisioning',
      title_fr: 'Activation de l’espace',
      desc_en: 'Once confirmed, your isolated school tenant, class catalog, and administrator access unlock together.',
      desc_fr: 'Votre espace école, vos niveaux et votre accès administrateur sont activés simultanément.',
    },
    {
      step: '07',
      title_en: 'Configure & Invite Families',
      title_fr: 'Paramétrer & ouvrir aux familles',
      desc_en: 'Sign in to publish your fee schedule, assign teachers, and open parent admissions.',
      desc_fr: 'Publiez votre grille tarifaire, affectez les enseignants et ouvrez les inscriptions.',
    },
  ],
  payment_explanation_en:
    'School subscriptions and student tuition fees are never auto-debited or blindly credited. Payers transfer the exact amount to the published MTN Mobile Money or Orange Money account, enter the operator transaction reference ID, and attach the confirmation screenshot or SMS PDF. An authorized administrator checks the actual Mobile Money statement before clicking Approve, which updates the ledger and issues an official receipt.',
  payment_explanation_fr:
    'Les abonnements d’établissements et les frais de scolarité ne sont jamais prélevés automatiquement ni crédités sans contrôle. Le payeur effectue le virement vers le numéro officiel MTN Mobile Money ou Orange Money affiché, saisit la référence opérateur et joint la capture de confirmation. L’administrateur habilité vérifie la réception réelle des fonds avant toute validation.',
  faqs: [
    {
      q_en: 'How long does school activation take after Mobile Money payment?',
      q_fr: 'Combien de temps prend l’activation après le paiement Mobile Money ?',
      a_en: 'Once your school uploads its MTN MoMo or Orange Money transaction reference ID and screenshot inside Step 4 of the onboarding tracker, a Platform Super Administrator compares the transfer against the receiving wallet statement and activates your school workspace—typically within the same business day.',
      a_fr: 'Dès le dépôt de votre référence et capture MTN MoMo ou Orange Money à l’étape 4, un Super Administrateur vérifie l’encaissement réel et active votre espace établissement, généralement le jour même.',
    },
    {
      q_en: 'Can parents pay school fees in tranches or installments?',
      q_fr: 'Les parents peuvent-ils régler les frais de scolarité par tranches ?',
      a_en: 'Yes. Each school sets its own installment policy per academic year—such as a 30% initial tranche at registration followed by second and third term deadlines—with automated due reminders and clear remaining balance tracking.',
      a_fr: 'Oui. Chaque école définit ses propres tranches (par exemple 30 % à l’inscription puis deux échéances) avec rappels automatisés et calcul clair du solde restant.',
    },
    {
      q_en: 'Why does the bursar verify Mobile Money proofs manually instead of crediting immediately?',
      q_fr: 'Pourquoi l’économe vérifie-t-il manuellement les captures Mobile Money ?',
      a_en: 'Manual confirmation stops edited SMS screenshots and wrong-number transfers from ever creating fake receipts. Pending proofs stay marked as PENDING until the bursar confirms the money actually landed in the school account.',
      a_fr: 'Le contrôle manuel empêche les fausses captures SMS ou erreurs de numéro de générer un reçu valable. Le solde reste inchangé tant que l’économe n’a pas vérifié le virement.',
    },
    {
      q_en: 'How does the system handle both Anglophone and Francophone classes?',
      q_fr: 'Comment le système gère-t-il les sections anglophone et francophone ?',
      a_en: 'Schools can run General and Technical streams side by side: Nursery through GCE O/L and A/L or Technical Years 1–7, alongside Maternelle, Primary SIL–CM2, 6ème–Terminale, CAP, Probatoire, and Baccalauréat with custom subject coefficients.',
      a_fr: 'Un même établissement peut activer enseignement général et technique : Nursery à GCE A/L, Technical Years 1–7, Maternelle à Terminale, CAP, Probatoire et Baccalauréat avec coefficients personnalisés.',
    },
    {
      q_en: 'Is student and financial data separated between schools?',
      q_fr: 'Les données sont-elles strictement isolées entre les écoles ?',
      a_en: 'Strictly. Every database query, private document upload, student record, receipt ledger, and staff login is locked to its school tenant, and every confirmation or reversal writes an immutable audit log entry.',
      a_fr: 'Absolument. Chaque requête, pièce jointe privée, dossier élève, journal financier et accès personnel est cloisonné par établissement avec traçabilité complète.',
    },
    {
      q_en: 'How can an employer, parent, or inspector verify a receipt or report card?',
      q_fr: 'Comment vérifier l’authenticité d’un reçu ou d’un bulletin ?',
      a_en: 'Every confirmed A4 PDF receipt (KRRV-...) and published term report card (KRR-RC-...) carries a unique code and scannable QR link. Anyone can check authenticity and tamper status on the public Verify page without logging in.',
      a_fr: 'Chaque reçu confirmé (KRRV-...) et bulletin officiel (KRR-RC-...) comporte un code unique et un QR code vérifiables librement sur la page publique de vérification.',
    },
    {
      q_en: 'Can parents track multiple children from one account?',
      q_fr: 'Un parent peut-il suivre plusieurs enfants depuis un seul compte ?',
      a_en: 'Yes. One parent login lists all children enrolled at the school, showing individual attendance summaries, fee installments, published report cards, and excused leave requests.',
      a_fr: 'Oui. Un seul compte parent regroupe tous les enfants inscrits dans l’établissement avec leurs présences, échéances, bulletins et demandes d’absence.',
    },
    {
      q_en: 'What happens to our records if our school subscription expires?',
      q_fr: 'Que deviennent nos archives en cas d’expiration de l’abonnement ?',
      a_en: 'Nothing is deleted. After the configured grace period ends, the school switches to read-only protection so existing ledgers, receipts, and report cards remain viewable until renewal proof is approved.',
      a_fr: 'Aucune donnée n’est supprimée. Après la période de grâce, l’établissement passe en lecture seule jusqu’à validation de la preuve de renouvellement.',
    },
  ],
  visible_sections: {
    overview: true,
    features: true,
    benefits: true,
    pricing: true,
    onboarding: true,
    payment_guide: true,
    guides: true,
    faq: true,
    contact: true,
    verify: true,
    schools_directory: false,
  },
  about_content_en:
    'KRR GLOBAL was designed directly around the daily realities of Anglophone and Francophone schools in Cameroon and neighboring countries. During peak back-to-school weeks, parents queue outside bursary windows just to confirm whether a bank slip or Mobile Money transfer arrived, while principals struggle to reconcile handwritten class lists with actual paid enrollment.\n\nOur platform gives each accredited school its own isolated tenant portal. Proprietors and principals configure exact academic levels—from Nursery and Primary through GCE O/L & A/L, BEPC, Probatoire, Baccalauréat, and technical CAP trades—alongside class-specific tuition schedules and 3-tranche installment plans.\n\nFinancial integrity is built into every workflow: no student balance or school subscription changes until a human bursar or Super Administrator inspects the Mobile Money transaction ID and proof screenshot, after which an immutable ledger entry and QR-verifiable A4 receipt or report card are generated.',
  about_content_fr:
    'KRR GLOBAL a été conçu à partir des réalités quotidiennes des établissements anglophones, francophones et bilingues. Chaque rentrée, les parents attendent devant l’économat pour faire pointer un bordereau ou un transfert Mobile Money pendant que la direction peine à rapprocher les effectifs en classe et la trésorerie.\n\nLa plateforme attribue à chaque école un espace cloisonné. La direction paramètre ses niveaux exacts — du maternel et primaire jusqu’au GCE O/L & A/L, BEPC, Probatoire, Baccalauréat et spécialités techniques CAP — ainsi que les grilles tarifaires et échéanciers par tranches.\n\nAucune écriture comptable n’est modifiée automatiquement : chaque preuve MTN MoMo ou Orange Money est examinée avant la génération d’un reçu PDF officiel vérifiable par code QR.',
  privacy_policy_en:
    '1. Purpose of Collection: KRR GLOBAL collects only the personal, academic, and payment verification records required to run authorized school admissions, student evaluations, tuition billing, and official document verification.\n\n2. Tenant Isolation & Private File Vault: Student birth certificates, prior report cards, digital administrator signatures, and Mobile Money proof screenshots are stored in private server directories outside public web folders. Files are served exclusively through authenticated permission checks scoped to the owning school or parent.\n\n3. Public Verification Boundaries: Public receipt and report card verification lookups expose only the minimum confirmation fields (school name, student name/matricule, confirmed amount or weighted average, and document status) needed to prove authenticity and detect tampering.\n\n4. Cookies & Third-Party Advertising (Google AdSense): Essential session storage maintains authentication security, language, and display preferences. When advertising is enabled on public informational pages, third-party vendors including Google may use cookies to serve ads based on a visitor’s prior visits to this site or other websites. Google’s use of advertising cookies enables it and its partners to serve ads based on visits to this site and/or other sites on the Internet. Visitors may opt out of personalized advertising at https://adssettings.google.com or https://www.aboutads.info/choices/. No advertisements are displayed inside authenticated student, parent, teacher, or school administration portals.\n\n5. Data Custody & Inquiries: KRR GLOBAL never sells student, parent, or staff records to third-party brokers. Schools retain full administrative custody over their enrolled rosters and may request account updates or export archives via support@krrglobal.com.',
  privacy_policy_fr:
    '1. Finalité de la collecte : KRR GLOBAL recueille uniquement les données nécessaires aux inscriptions scolaires, au suivi académique, à la facturation de la scolarité et à l’authentification des reçus et bulletins.\n\n2. Cloisonnement et stockage privé : Les actes de naissance, anciens bulletins, signatures administratives et captures Mobile Money sont conservés dans des répertoires privés inaccessibles par lien public direct et contrôlés par rôle utilisateur.\n\n3. Limites de vérification publique : Les recherches publiques par code QR affichent uniquement les éléments indispensables pour confirmer l’authenticité d’un reçu ou d’un bulletin officiel.\n\n4. Cookies et publicité tierce (Google AdSense) : Le stockage essentiel assure la sécurité de session, la langue et le thème. Lorsque la publicité est activée sur les pages publiques d’information, des prestataires tiers dont Google peuvent utiliser des cookies pour diffuser des annonces en fonction des visites antérieures. Les visiteurs peuvent désactiver la publicité personnalisée via https://adssettings.google.com ou https://www.aboutads.info/choices/. Aucune publicité n’est affichée dans les portails privés élèves, parents, enseignants ou direction.\n\n5. Confidentialité et contact : Aucune donnée d’élève ou de famille n’est revendue ni cédée à des fins commerciales. Pour toute demande, écrivez à support@krrglobal.com.',
  terms_content_en:
    '1. Institutional Subscriptions: School workspaces are provisioned per institution under the student, staff, and storage limits of the chosen plan. Submission of an application starts a review workflow; accounts move to ACTIVE status only after a Platform Super Administrator verifies payment proof.\n\n2. Grace Period & Expiry Handling: When an annual subscription reaches its end date, the school enters a configured grace period before switching to read-only protection so existing academic and financial history remains readable while renewal is processed.\n\n3. Acceptable Use & Role Accountability: School owners and principals are responsible for assigning accurate bursar, teacher, and admissions permissions within their campus. All receipt confirmations, fee adjustments, reversals, and report card publications are stamped with actor user IDs and timestamps.\n\n4. Parent & Student Accounts: Parents are responsible for keeping login credentials confidential and verifying the official school Mobile Money number inside their portal before sending funds.',
  terms_content_fr:
    '1. Abonnements des établissements : Chaque espace école est activé selon les quotas du forfait choisi après vérification manuelle du paiement par un Super Administrateur.\n\n2. Période de grâce : À l’échéance d’un abonnement, une période de grâce précède le passage en lecture seule afin de préserver la consultation des archives.\n\n3. Responsabilité des rôles : Chaque établissement gère ses accès économat, enseignants et secrétariat ; chaque validation financière ou publication de notes est tracée dans le journal d’audit.',
  payment_policy_en:
    '1. Manual Verification Standard: All school subscription payments and student tuition remittances via MTN Mobile Money or Orange Money require both an operator transaction reference ID and an uploaded confirmation screenshot or statement slip.\n\n2. Pending vs. Confirmed Balances: Pending proof submissions never reduce a student balance or extend a school subscription. Only an explicit confirmation by an authorized Bursar or Platform Super Administrator updates financial totals and issues an official numbered receipt.\n\n3. Corrections, Refunds & Reversals: Confirmed receipts are never silently deleted. Any overpayment adjustment or erroneous confirmation is recorded through an audited reversal or credit adjustment entry.\n\n4. Rejected & Flagged Submissions: When a transfer cannot be matched on the receiving wallet statement, the reviewer records an explicit reason so the payer may submit clearer evidence or recover misdirected funds with their telecom operator.',
  payment_policy_fr:
    '1. Norme de validation manuelle : Tout règlement par MTN Mobile Money ou Orange Money requiert une référence de transaction valide et un justificatif lisible.\n\n2. Soldes en attente et confirmés : Une preuve en attente ne diminue jamais la dette scolaire tant que l’économe ou le Super Administrateur n’a pas validé l’encaissement réel.\n\n3. Régularisations et annulations : Un reçu confirmé n’est jamais supprimé ; toute correction fait l’objet d’une écriture d’annulation ou d’avoir auditée.',
  cookie_notice_en:
    'Essential session storage supports security, language, and theme preferences. When enabled on public pages, Google AdSense may use cookies for advertising; you can manage preferences anytime via our Privacy Policy.',
  cookie_notice_fr:
    'Des cookies essentiels assurent la sécurité de session, la langue et le thème. Lorsqu’il est activé sur les pages publiques, Google AdSense peut utiliser des cookies publicitaires ; consultez notre Politique de confidentialité pour gérer vos choix.',
  cookie_consent_enabled: true,
  seo_title: 'KRR GLOBAL – Bilingual School Admissions, Tuition Verification & Academic Portal',
  seo_meta_description:
    'Manage online school registration, GCE & BEPC/BAC grading, installment schedules, manual MTN MoMo & Orange Money verification, and QR-verified official PDF receipts.',
  seo_keywords:
    'school management software cameroon, school fees payment, MTN MoMo, Orange Money, bilingual school ERP, KRR GLOBAL',
  canonical_base_url: '',
  og_title: 'KRR GLOBAL – Bilingual School Admissions & Verified Fee Administration',
  og_description: 'Online student admissions, bilingual report cards, installment tracking, and verified Mobile Money receipts.',
  og_image_url: '/assets/aistudio/KRR_Global_Education_Branding_Suite_3039b553.png',
  robots_directive: 'index, follow',
  sitemap_enabled: true,
  adsense_publisher_id: 'ca-pub-7227721489757915',
  adsense_enabled: true,
  footer_copyright: 'KRR GLOBAL. All rights reserved.',
  pwa_settings: {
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
  },
  editorial_guides: [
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
  ],
};

export function getDefaultDeveloperApiCatalog(origin: string): DeveloperApiCatalog {
  const baseUrl = origin.replace(/\/+$/, '');
  return {
    baseUrl,
    openApiUrl: `${baseUrl}/api/v1/openapi.json`,
    scopes: [
      { key: 'usage:read', label: 'Account Quota & Usage Telemetry' },
      { key: 'schools:read', label: 'Partner Schools Directory' },
      { key: 'academics:read', label: 'Classes, Trades, Streams & Subjects' },
      { key: 'fees:read', label: 'Published Fee Schedules & Mobile Money Accounts' },
      { key: 'verify:read', label: 'Official Receipt & Report Card Verification' },
      { key: 'admissions:write', label: 'Programmatic Student Admissions Submission' },
    ],
    paymentChannels: {
      mtn_momo_enabled: true,
      mtn_momo_number: '+237 670 000 100',
      mtn_momo_account_name: 'KRR GLOBAL SaaS Subscriptions',
      mtn_momo_instructions: DEFAULT_SAAS_SETTINGS.mtn_momo_instructions,
      orange_money_enabled: true,
      orange_money_number: '+237 690 000 200',
      orange_money_account_name: 'KRR GLOBAL SaaS Subscriptions',
      orange_money_instructions: DEFAULT_SAAS_SETTINGS.orange_money_instructions,
      support_email: 'support@krrglobal.com',
    },
    plans: [
      {
        id: 1,
        code: 'DEV_STARTER',
        name_en: 'Starter Integrator API',
        name_fr: 'API Intégrateur Débutant',
        description_en: 'Ideal for school websites, WordPress portals, and anti-fraud document verification widgets.',
        description_fr: 'Idéal pour les sites scolaires, portails WordPress et vérificateurs de reçus et bulletins.',
        billing_period: 'MONTHLY',
        duration_days: 30,
        price: 15000,
        currency: 'XAF',
        monthly_request_quota: 25000,
        rate_limit_per_minute: 60,
        max_api_keys: 2,
        allowed_scopes: ['usage:read', 'schools:read', 'academics:read', 'verify:read'],
        features: [
          '25,000 API requests / month',
          '60 requests / minute rate limit',
          'Up to 2 scoped live API keys',
          'Public school catalog, classes/trades & QR receipt/report card verification',
        ],
        is_featured: false,
        is_active: true,
        sort_order: 1,
        allow_ip_allowlist: false,
        allow_openapi_access: false,
        allow_multi_school: false,
        priority_support: false,
      },
      {
        id: 2,
        code: 'DEV_PRO',
        name_en: 'Growth EdTech API',
        name_fr: 'API EdTech Croissance',
        description_en: 'Built for third-party mobile apps, admissions portals, and tuition reconciliation dashboards.',
        description_fr: 'Conçu pour les applications mobiles tierces, portails d’admission et intégrations comptables.',
        billing_period: 'MONTHLY',
        duration_days: 30,
        price: 45000,
        currency: 'XAF',
        monthly_request_quota: 250000,
        rate_limit_per_minute: 300,
        max_api_keys: 5,
        allowed_scopes: ['usage:read', 'schools:read', 'academics:read', 'fees:read', 'verify:read', 'admissions:write'],
        features: [
          '250,000 API requests / month',
          '300 requests / minute rate limit',
          'Up to 5 scoped live API keys + IP allowlisting',
          'Programmatic online admissions submission & published fee schedule sync',
        ],
        is_featured: true,
        is_active: true,
        sort_order: 2,
        allow_ip_allowlist: true,
        allow_openapi_access: false,
        allow_multi_school: false,
        priority_support: false,
      },
      {
        id: 3,
        code: 'DEV_ENTERPRISE',
        name_en: 'Enterprise Partner Suite',
        name_fr: 'Suite Partenaire Entreprise',
        description_en: 'Full annual commercial license for national school networks, fintechs, and SaaS integrators.',
        description_fr: 'Licence commerciale annuelle complète pour réseaux scolaires, fintechs et éditeurs SaaS.',
        billing_period: 'ANNUAL',
        duration_days: 365,
        price: 350000,
        currency: 'XAF',
        monthly_request_quota: 2000000,
        rate_limit_per_minute: 1200,
        max_api_keys: 20,
        allowed_scopes: ['usage:read', 'schools:read', 'academics:read', 'fees:read', 'verify:read', 'admissions:write'],
        features: [
          '2,000,000 API requests / month',
          '1,200 requests / minute burst limit',
          'Up to 20 API keys + OpenAPI 3.1 schema access',
          'Multi-school tenant access & priority engineering support',
        ],
        is_featured: false,
        is_active: true,
        sort_order: 3,
        allow_ip_allowlist: true,
        allow_openapi_access: true,
        allow_multi_school: true,
        priority_support: true,
      },
    ],
    endpoints: [
      {
        method: 'GET',
        path: '/api/v1/account/usage',
        scope: 'usage:read',
        summary: 'Check active API subscription limits, remaining monthly quota, and key scopes.',
      },
      {
        method: 'GET',
        path: '/api/v1/schools',
        scope: 'schools:read',
        summary: 'List active KRR GLOBAL schools accessible to your API key.',
      },
      {
        method: 'GET',
        path: '/api/v1/schools/{slug}/structure',
        scope: 'academics:read',
        summary:
          'Retrieve education systems, classes (Year 1–7, Form 1–Upper Sixth, Francophone), technical trades, streams, and subjects.',
      },
      {
        method: 'GET',
        path: '/api/v1/schools/{slug}/fee-schedule',
        scope: 'fees:read',
        summary: 'Retrieve published class fee structures and active Mobile Money receiving instructions.',
      },
      {
        method: 'GET',
        path: '/api/v1/verify/receipt/{code}',
        scope: 'verify:read',
        summary: 'Verify authenticity of an official KRR GLOBAL tuition receipt code.',
      },
      {
        method: 'GET',
        path: '/api/v1/verify/report-card/{code}',
        scope: 'verify:read',
        summary: 'Verify authenticity and cryptographic snapshot hash of an official digital report card.',
      },
      {
        method: 'POST',
        path: '/api/v1/admissions',
        scope: 'admissions:write',
        summary: 'Submit an online admission application for a student into a partner school.',
      },
    ],
  };
}
