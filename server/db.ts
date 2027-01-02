import {
  applyDrizzlePostgresBaseline,
  BACKUPS_DIR,
  BRANDING_DIR,
  computeSchemaBootstrapFingerprint,
  DATA_DIR,
  DEV_PROOFS_DIR,
  DOCUMENTS_DIR,
  getDatabaseAdapter,
  getDatabaseDiagnosticsSummary,
  getDrizzle,
  getNeonPool,
  initializeDatabaseAdapter,
  type KrrDatabaseAdapter,
  PROOFS_DIR,
  RECEIPTS_DIR,
  resetDatabaseAdapterForTesting,
  SAAS_PROOFS_DIR,
  SCANNER_DIR,
  SIGNATURES_DIR,
  STORAGE_BASE_DIR,
  testDatabaseConnection,
} from './db/adapter.ts';
import { resetRbacSeedCache, seedRbacCatalog, seedSchoolOrganizationDefaults } from './services/rbacService.ts';
import { seedPlatformCurrencies } from './services/currencyAndI18nService.ts';

export {
  applyDrizzlePostgresBaseline,
  BACKUPS_DIR,
  BRANDING_DIR,
  DATA_DIR,
  DEV_PROOFS_DIR,
  DOCUMENTS_DIR,
  getDatabaseAdapter,
  getDatabaseDiagnosticsSummary,
  getDrizzle,
  getNeonPool,
  initializeDatabaseAdapter,
  PROOFS_DIR,
  RECEIPTS_DIR,
  resetDatabaseAdapterForTesting,
  SAAS_PROOFS_DIR,
  SCANNER_DIR,
  SIGNATURES_DIR,
  STORAGE_BASE_DIR,
  testDatabaseConnection,
};

export const db: KrrDatabaseAdapter = {
  get driver() {
    return getDatabaseAdapter().driver;
  },
  get isPostgres() {
    return getDatabaseAdapter().isPostgres;
  },
  prepare(sql: string) {
    return getDatabaseAdapter().prepare(sql);
  },
  exec(sql: string) {
    return getDatabaseAdapter().exec(sql);
  },
  transaction<T>(fn: () => Promise<T>) {
    return getDatabaseAdapter().transaction(fn);
  },
  close() {
    return getDatabaseAdapter().close();
  },
};

export async function initializeDatabase(): Promise<void> {
  const startedAt = Date.now();
  resetRbacSeedCache();
  const { resetSuperAdminAllowlistCache, refreshSuperAdminAllowlistCache } = await import('./security.ts');
  resetSuperAdminAllowlistCache();
  const { refreshDomainConfigCache } = await import('./services/domainConfigService.ts');
  const adapter = await initializeDatabaseAdapter();

  const targetFingerprint = computeSchemaBootstrapFingerprint();
  const allowFastPath = process.env.FORCE_FULL_DB_BOOTSTRAP !== '1';

  // Single-query fast path: skips hundreds of DDL/seed round-trips on already-initialized Neon databases
  if (allowFastPath) {
    try {
      const stamp = (await db
        .prepare(
          `SELECT sc.value_json AS fingerprint,
                  (SELECT 1 FROM schema_migrations WHERE version = '014_live_domains_and_contact_smtp' LIMIT 1) AS has_014,
                  (SELECT 1 FROM schema_migrations WHERE version = '013_super_admin_allowlist_seed_v2' LIMIT 1) AS has_013,
                  (SELECT 1 FROM schema_migrations WHERE version = '015_pwa_and_editorial_guides_seed' LIMIT 1) AS has_015,
                  (SELECT 1 FROM schema_migrations WHERE version = '016_whatsapp_ai_seed' LIMIT 1) AS has_016,
                  (SELECT 1 FROM schema_migrations WHERE version = '017_education_levels_seed' LIMIT 1) AS has_017,
                  (SELECT 1 FROM schema_migrations WHERE version = '018_permanent_cloud_and_infra_configs' LIMIT 1) AS has_018,
                  (SELECT 1 FROM schema_migrations WHERE version = '019_virtual_classroom' LIMIT 1) AS has_019,
                  (SELECT 1 FROM schema_migrations WHERE version = '020_virtual_classroom_whiteboard' LIMIT 1) AS has_020,
                  (SELECT 1 FROM schema_migrations WHERE version = '021_past_questions_ai_peer_study' LIMIT 1) AS has_021,
                  (SELECT 1 FROM schema_migrations WHERE version = '022_timetable_guides_receipts_upgrade' LIMIT 1) AS has_022,
                  (SELECT 1 FROM schema_migrations WHERE version = '023_progression_certificates_honour_rolls' LIMIT 1) AS has_023
           FROM system_configurations sc
           WHERE sc.key = 'schema_bootstrap_fingerprint'
           LIMIT 1`
        )
        .get()) as { fingerprint?: string; has_014?: number | null; has_013?: number | null; has_015?: number | null; has_016?: number | null; has_017?: number | null; has_018?: number | null; has_019?: number | null; has_020?: number | null; has_021?: number | null; has_022?: number | null; has_023?: number | null } | undefined;

      if (
        stamp?.fingerprint === targetFingerprint &&
        Number(stamp.has_014) === 1 &&
        Number(stamp.has_013) === 1 &&
        Number(stamp.has_015) === 1 &&
        Number(stamp.has_016) === 1 &&
        Number(stamp.has_017) === 1 &&
        Number(stamp.has_018) === 1 &&
        Number(stamp.has_019) === 1 &&
        Number(stamp.has_020) === 1 &&
        Number(stamp.has_021) === 1 &&
        Number(stamp.has_022) === 1 &&
        Number(stamp.has_023) === 1
      ) {
        const { refreshCloudCredentialsCache } = await import('./services/storageService.ts');
        await Promise.all([
          refreshSuperAdminAllowlistCache(),
          refreshDomainConfigCache(),
          refreshCloudCredentialsCache(),
        ]);
        console.info(`[KRR GLOBAL] Database initialized (fast-path) in ${Date.now() - startedAt}ms.`);
        return;
      }
    } catch {
      // Fresh or legacy DB without fingerprint table yet — proceed with batched full bootstrap
    }
  }

  await applyDrizzlePostgresBaseline(adapter);

  // Seed default SaaS subscription plans ONLY when catalog is empty (works identically on Neon PostgreSQL & SQLite)
  const planCountRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM saas_subscription_plans`).get<{ cnt: number }>();
  const planCount = Number(planCountRow?.cnt ?? 0);
  if (planCount === 0) {
    const insertPlanSql = `INSERT INTO saas_subscription_plans (
        code, name_en, name_fr, description_en, description_fr, billing_period, duration_days,
        price, currency, max_students, max_staff, storage_limit_mb, allowed_modules_json,
        features_json, trial_enabled, trial_days, grace_period_days, expired_mode,
        allow_upgrade, allow_downgrade, is_featured, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    await db.prepare(insertPlanSql).run(
      'STARTER',
      'Starter Campus',
      'Forfait Démarrage',
      'Essential online admissions, fee invoices, Mobile Money proof verification, and official PDF receipts for growing schools.',
      'Inscriptions en ligne, facturation des frais, vérification Mobile Money et reçus PDF officiels.',
      'ANNUAL',
      365,
      120000,
      'XAF',
      350,
      35,
      1024,
      JSON.stringify({ library: false, resources: true, transport: false, boarding: false, messaging: true, timetable: true, hr_attendance: true }),
      JSON.stringify([
        'Up to 350 active students & 35 staff',
        'Online Admissions + Document Uploads',
        'MTN MoMo & Orange Money Verification',
        'Official A4 QR-Verified PDF Receipts',
        'Bilingual English & French Portals',
      ]),
      0,
      0,
      7,
      'READ_ONLY',
      1,
      0,
      0,
      1,
      1
    );
    await db.prepare(insertPlanSql).run(
      'STANDARD_BILINGUAL',
      'Standard Bilingual',
      'Standard Bilingue',
      'Complete Anglophone & Francophone General + Technical education management, report card scanner, HR, and parent/student portals.',
      'Gestion complète bilingue général & technique, scanner de bulletins, RH et portails parents/élèves.',
      'ANNUAL',
      365,
      250000,
      'XAF',
      1200,
      120,
      5120,
      JSON.stringify({ library: true, resources: true, transport: true, boarding: true, messaging: true, timetable: true, hr_attendance: true }),
      JSON.stringify([
        'Up to 1,200 students & 120 staff',
        'Anglophone & Francophone General + Technical Trades',
        'Anti-Fraud Report Card Scanner & OCR',
        'Installments, Fee Adjustments & Automated Reminders',
        'Student Portal, Timetable, Attendance & Library',
      ]),
      1,
      14,
      10,
      'READ_ONLY',
      1,
      1,
      1,
      1,
      2
    );
    await db.prepare(insertPlanSql).run(
      'ENTERPRISE',
      'Enterprise Multi-Campus',
      'Entreprise Multi-Campus',
      'High-capacity institutional plan with expanded student/staff quotas, full campus operations modules, and custom branding.',
      'Forfait institutionnel haute capacité avec tous les modules campus, image de marque personnalisée et support prioritaire.',
      'ANNUAL',
      365,
      480000,
      'XAF',
      5000,
      400,
      20480,
      JSON.stringify({ library: true, resources: true, transport: true, boarding: true, messaging: true, timetable: true, hr_attendance: true }),
      JSON.stringify([
        'Up to 5,000 students & 400 staff',
        '20 GB private document & receipt vault',
        'Transport, Boarding, HR & Campus Messaging',
        'Digital Admin Signatures & White-Label Microsite',
        'Dedicated Billing & Priority Support',
      ]),
      0,
      0,
      14,
      'READ_ONLY',
      0,
      1,
      0,
      1,
      3
    );
  }

  // Ensure singleton SaaS platform settings & infrastructure settings rows exist
  const existingSaasSettings = await db.prepare(`SELECT id FROM saas_platform_settings WHERE id = 1 LIMIT 1`).get();
  const isFreshSaasSettingsRow = !existingSaasSettings;
  if (isFreshSaasSettingsRow) {
    await db.prepare(`INSERT OR IGNORE INTO saas_platform_settings (id) VALUES (1)`).run();
  }
  const existingInfraSettings = await db.prepare(`SELECT id FROM infrastructure_settings WHERE id = 1 LIMIT 1`).get();
  if (!existingInfraSettings) {
    await db.prepare(`INSERT OR IGNORE INTO infrastructure_settings (id) VALUES (1)`).run();
  }
  const settingsRow = (await db
    .prepare(
      `SELECT features_json, faqs_json, hero_headline_en, hero_subheadline_en, overview_body_en,
              about_content_en, privacy_policy_en, terms_content_en, payment_policy_en
       FROM saas_platform_settings WHERE id = 1`
    )
    .get()) as {
    features_json: string;
    faqs_json: string;
    hero_headline_en: string;
    hero_subheadline_en: string;
    overview_body_en: string;
    about_content_en: string;
    privacy_policy_en: string;
    terms_content_en: string;
    payment_policy_en: string;
  };

  const defaultFaqs = [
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
  ];

  if (isFreshSaasSettingsRow || (!settingsRow.features_json && !settingsRow.faqs_json)) {
    await db.prepare(
      `UPDATE saas_platform_settings SET
        features_json = ?,
        benefits_json = ?,
        onboarding_steps_json = ?,
        faqs_json = ?
       WHERE id = 1`
    ).run(
      JSON.stringify([
        {
          title_en: 'Online Admissions & Document Vault',
          title_fr: 'Admissions en ligne & coffre documentaire',
          desc_en: 'Parents submit child applications from home, upload birth certificates and prior report cards, and follow approval status without lining up at the gate.',
          desc_fr: 'Les parents déposent les dossiers d’inscription à distance, joignent acte de naissance et dernier bulletin et suivent la décision en ligne.',
        },
        {
          title_en: 'Bilingual General & Technical Academics',
          title_fr: 'Pédagogie Anglophone, Francophone & Technique',
          desc_en: 'Run Nursery, Primary, Form 1–Upper Sixth, 6ème–Terminale, and industrial or commercial technical trades with weighted subject coefficients.',
          desc_fr: 'Gérez maternelle, primaire, Form 1–Upper Sixth, 6ème–Terminale et spécialités techniques avec calcul pondéré par coefficients.',
        },
        {
          title_en: 'Verified Mobile Money Bursary',
          title_fr: 'Économat Mobile Money vérifié',
          desc_en: 'Configure registration fees and multi-tranche installments. Parents pay directly to the school MTN MoMo or Orange Money number and upload proof for bursar confirmation.',
          desc_fr: 'Paramétrez inscription et tranches de scolarité. Les preuves MTN MoMo et Orange Money sont contrôlées par l’économe avant mise à jour du solde.',
        },
        {
          title_en: 'QR-Verified Official PDF Receipts',
          title_fr: 'Reçus PDF officiels avec QR code',
          desc_en: 'Confirmed payments issue numbered bilingual A4 PDF receipts carrying the school crest, digital administrator signature, and instant QR check.',
          desc_fr: 'Chaque validation génère un reçu PDF A4 bilingue numéroté avec en-tête de l’école, signature numérique et code QR vérifiable.',
        },
        {
          title_en: 'Anti-Fraud Report Card Verification',
          title_fr: 'Contrôle anti-fraude des bulletins',
          desc_en: 'Published term report cards store cryptographic snapshot hashes and arithmetic totals so altered grades or forged averages are flagged immediately.',
          desc_fr: 'Les bulletins publiés intègrent une empreinte cryptographique et une vérification arithmétique détectant toute falsification de moyenne.',
        },
        {
          title_en: 'Role-Isolated Campus Workspaces',
          title_fr: 'Espaces cloisonnés par rôle',
          desc_en: 'Separate permissions for Principals, Bursars, Teachers, Admissions Officers, Librarians, Parents, and Students under one school tenant.',
          desc_fr: 'Droits distincts pour Direction, Économat, Enseignants, Secrétariat, Parents et Élèves dans un environnement strictement cloisonné.',
        },
      ]),
      JSON.stringify([
        {
          role_en: 'School Proprietors & Principals',
          role_fr: 'Promoteurs & Direction',
          points_en: ['Complete multi-campus tenant isolation', 'Configurable classes, trades, and fee schedules', 'Real-time collection totals & immutable audit logs'],
          points_fr: ['Cloisonnement strict par établissement', 'Classes, filières et grilles tarifaires configurables', 'Encaissements en temps réel et piste d’audit complète'],
        },
        {
          role_en: 'Bursars & Accountants',
          role_fr: 'Économes & Comptables',
          points_en: ['Zero unverified balance deductions', 'Side-by-side MoMo/OM reference and screenshot review', 'Automated payment reminders before tranche deadlines'],
          points_fr: ['Aucune diminution de solde sans confirmation', 'Contrôle visuel des références et captures MoMo/OM', 'Rappels automatisés avant les échéances de tranches'],
        },
        {
          role_en: 'Teachers & Staff',
          role_fr: 'Enseignants & Personnel',
          points_en: ['Structured mark entry (CA, tests, practicals, exams)', 'Daily class attendance & timetable lookup', 'Automatic weighted average ranking and report cards'],
          points_fr: ['Saisie structurée (CC, devoirs, TP, examens)', 'Présences quotidiennes et emplois du temps', 'Calcul automatique des moyennes, rangs et bulletins'],
        },
        {
          role_en: 'Parents & Students',
          role_fr: 'Parents & Élèves',
          points_en: ['No morning queues just to submit slips or collect receipts', 'Download official A4 PDF receipts and report cards anytime', 'Track attendance, timetables, and excused leave requests'],
          points_fr: ['Fini les files d’attente pour déposer un bordereau', 'Téléchargement permanent des reçus PDF et bulletins', 'Suivi des présences, emplois du temps et absences'],
        },
      ]),
      JSON.stringify([
        { step: '01', title_en: 'Choose Subscription Plan', title_fr: 'Choisir un forfait', desc_en: 'Pick Starter, Standard Bilingual, or Enterprise based on student enrollment capacity and campus modules.', desc_fr: 'Sélectionnez le forfait adapté à vos effectifs et modules.' },
        { step: '02', title_en: 'Submit School Application', title_fr: 'Déposer la demande', desc_en: 'Enter official school details, country/currency, and your primary School Administrator login.', desc_fr: 'Renseignez les coordonnées officielles de l’école et le compte administrateur.' },
        { step: '03', title_en: 'View MoMo / OM Instructions', title_fr: 'Consulter les numéros MoMo / OM', desc_en: 'Copy the active KRR GLOBAL MTN MoMo or Orange Money number and exact subscription fee.', desc_fr: 'Relevez les numéros officiels MTN MoMo ou Orange Money de la plateforme.' },
        { step: '04', title_en: 'Upload Payment Proof', title_fr: 'Joindre la preuve de paiement', desc_en: 'Submit transaction reference ID, payment date, sender number, and confirmation screenshot or PDF.', desc_fr: 'Saisissez la référence opérateur et téléversez la capture justificative.' },
        { step: '05', title_en: 'Super Admin Verification', title_fr: 'Vérification Super Admin', desc_en: 'A billing administrator checks the transfer on the receiving wallet—no blind auto-activation.', desc_fr: 'Un administrateur vérifie la réception réelle des fonds avant activation.' },
        { step: '06', title_en: 'Tenant Provisioning', title_fr: 'Activation de l’espace', desc_en: 'Once confirmed, your isolated school tenant, class catalog, and administrator access unlock together.', desc_fr: 'Votre espace école, vos niveaux et votre accès administrateur sont activés simultanément.' },
        { step: '07', title_en: 'Configure & Invite Families', title_fr: 'Paramétrer & ouvrir aux familles', desc_en: 'Sign in to publish your fee schedule, assign teachers, and open parent admissions.', desc_fr: 'Publiez votre grille tarifaire, affectez les enseignants et ouvrez les inscriptions.' },
      ]),
      JSON.stringify(defaultFaqs)
    );
  }

  // Non-destructive content refresh: upgrade ONLY unmodified legacy placeholder strings (never overwrite custom admin copy)
  const legacyUpgrades: Array<[string, string, string]> = [
    [
      'hero_subheadline_en',
      'Empower your institution with online child registration, Anglophone & Francophone academic management, transparent tuition tracking, MTN MoMo & Orange Money verification, and QR-secured official PDF receipts.',
      'Built for nursery, primary, secondary, and technical schools: parents apply online, bursars verify MTN MoMo and Orange Money transfers before updating any ledger balance, and families download QR-verified A4 PDF receipts from home.',
    ],
    [
      'overview_body_en',
      'KRR GLOBAL unifies school administration, parent engagement, bursary accountability, and student records in one secure multi-tenant cloud workspace.',
      'Across Cameroon and Central Africa, school offices spend September and January sorting paper admission files, handwritten receipt books, and disputed Mobile Money transfers. KRR GLOBAL replaces stacked spreadsheets and carbon-copy pads with separate, audit-logged workspaces for each school so admissions officers, teachers, bursars, parents, and students work from one verified record.',
    ],
    [
      'about_content_en',
      'KRR GLOBAL is an enterprise multi-tenant school management SaaS platform engineered to eliminate queues, manual receipt fraud, and fragmented academic tracking.',
      'KRR GLOBAL was designed directly around the daily realities of Anglophone and Francophone schools in Cameroon and neighboring countries. During peak back-to-school weeks, parents queue outside bursary windows just to confirm whether a bank slip or Mobile Money transfer arrived, while principals struggle to reconcile handwritten class lists with actual paid enrollment.\n\nOur platform gives each accredited school its own isolated tenant portal. Proprietors and principals configure exact academic levels—from Nursery and Primary through GCE O/L & A/L, BEPC, Probatoire, Baccalauréat, and technical CAP trades—alongside class-specific tuition schedules and 3-tranche installment plans.\n\nFinancial integrity is built into every workflow: no student balance or school subscription changes until a human bursar or Super Administrator inspects the Mobile Money transaction ID and proof screenshot, after which an immutable ledger entry and QR-verifiable A4 receipt or report card are generated.',
    ],
    [
      'privacy_policy_en',
      'KRR GLOBAL processes school, parent, student, and payment verification records strictly for authorized educational administration. Payment proofs and school documents are stored in access-controlled private storage and never sold or publicly indexed.',
      '1. Purpose of Collection: KRR GLOBAL collects only the personal, academic, and payment verification records required to run authorized school admissions, student evaluations, tuition billing, and official document verification.\n\n2. Tenant Isolation & Private File Vault: Student birth certificates, prior report cards, digital administrator signatures, and Mobile Money proof screenshots are stored in private server directories outside public web folders. Files are served exclusively through authenticated permission checks scoped to the owning school or parent.\n\n3. Public Verification Boundaries: Public receipt and report card verification lookups expose only the minimum confirmation fields (school name, student name/matricule, confirmed amount or weighted average, and document status) needed to prove authenticity and detect tampering.\n\n4. Data Custody & Inquiries: KRR GLOBAL never sells student, parent, or staff records to third-party brokers. Schools retain full administrative custody over their enrolled rosters and may request account updates or export archives via our support desk.',
    ],
    [
      'terms_content_en',
      'School subscriptions are provisioned per approved institution under the selected plan limits and billing duration. Accounts remain pending until payment verification is confirmed by a Platform Super Administrator.',
      '1. Institutional Subscriptions: School workspaces are provisioned per institution under the student, staff, and storage limits of the chosen plan. Submission of an application starts a review workflow; accounts move to ACTIVE status only after a Platform Super Administrator verifies payment proof.\n\n2. Grace Period & Expiry Handling: When an annual subscription reaches its end date, the school enters a configured grace period before switching to read-only protection so existing academic and financial history remains readable while renewal is processed.\n\n3. Acceptable Use & Role Accountability: School owners and principals are responsible for assigning accurate bursar, teacher, and admissions permissions within their campus. All receipt confirmations, fee adjustments, reversals, and report card publications are stamped with actor user IDs and timestamps.\n\n4. Parent & Student Accounts: Parents are responsible for keeping login credentials confidential and verifying the official school Mobile Money number inside their portal before sending funds.',
    ],
    [
      'payment_policy_en',
      'All SaaS school subscription payments via MTN MoMo or Orange Money require valid transaction references and verifiable proof uploads. Rejected submissions include documented reasons so schools may resubmit corrected evidence.',
      '1. Manual Verification Standard: All school subscription payments and student tuition remittances via MTN Mobile Money or Orange Money require both an operator transaction reference ID and an uploaded confirmation screenshot or statement slip.\n\n2. Pending vs. Confirmed Balances: Pending proof submissions never reduce a student balance or extend a school subscription. Only an explicit confirmation by an authorized Bursar or Platform Super Administrator updates financial totals and issues an official numbered receipt.\n\n3. Corrections, Refunds & Reversals: Confirmed receipts are never silently deleted. Any overpayment adjustment or erroneous confirmation is recorded through an audited reversal or credit adjustment entry.\n\n4. Rejected & Flagged Submissions: When a transfer cannot be matched on the receiving wallet statement, the reviewer records an explicit reason so the payer may submit clearer evidence or recover misdirected funds with their telecom operator.',
    ],
  ];
  for (const [col, legacyVal, upgradedVal] of legacyUpgrades) {
    const current = String((settingsRow as Record<string, unknown>)[col] ?? '');
    if (!current || current === legacyVal) {
      await db.prepare(`UPDATE saas_platform_settings SET ${col} = ? WHERE id = 1`).run(upgradedVal);
    }
  }
  if (isFreshSaasSettingsRow) {
    // Only backfill expanded default FAQs on a freshly created settings row; never overwrite Super Admin edits
    await db.prepare(`UPDATE saas_platform_settings SET faqs_json = ? WHERE id = 1`).run(JSON.stringify(defaultFaqs));
  }

  // Seed default Developer API plans when catalog is empty
  const devPlansCountRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM developer_api_plans`).get<{ cnt: number }>();
  if (Number(devPlansCountRow?.cnt ?? 0) === 0) {
    const insDevPlanSql = `INSERT INTO developer_api_plans (
        code, name_en, name_fr, description_en, description_fr, billing_period, duration_days,
        price, currency, monthly_request_quota, rate_limit_per_minute, max_api_keys,
        allowed_scopes_json, allow_ip_allowlist, allow_openapi_access, allow_multi_school, priority_support,
        features_json, is_featured, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`;
    await db.prepare(insDevPlanSql).run(
      'DEV_STARTER',
      'Starter Integrator API',
      'API Intégrateur Débutant',
      'Ideal for school websites, WordPress portals, and anti-fraud document verification widgets.',
      'Idéal pour les sites scolaires, portails WordPress et vérificateurs de reçus et bulletins.',
      'MONTHLY',
      30,
      15000,
      'XAF',
      25000,
      60,
      2,
      JSON.stringify(['usage:read', 'schools:read', 'academics:read', 'verify:read']),
      0,
      0,
      0,
      0,
      JSON.stringify([
        '25,000 API requests / month',
        '60 requests / minute rate limit',
        'Up to 2 scoped live API keys',
        'Public school catalog, classes/trades & QR receipt/report card verification',
      ]),
      0,
      1
    );
    await db.prepare(insDevPlanSql).run(
      'DEV_PRO',
      'Growth EdTech API',
      'API EdTech Croissance',
      'Built for third-party mobile apps, admissions portals, and tuition reconciliation dashboards.',
      'Conçu pour les applications mobiles tierces, portails d’admission et intégrations comptables.',
      'MONTHLY',
      30,
      45000,
      'XAF',
      250000,
      300,
      5,
      JSON.stringify(['usage:read', 'schools:read', 'academics:read', 'fees:read', 'verify:read', 'admissions:write']),
      1,
      0,
      0,
      0,
      JSON.stringify([
        '250,000 API requests / month',
        '300 requests / minute rate limit',
        'Up to 5 scoped live API keys + IP allowlisting',
        'Programmatic online admissions submission & published fee schedule sync',
      ]),
      1,
      2
    );
    await db.prepare(insDevPlanSql).run(
      'DEV_ENTERPRISE',
      'Enterprise Partner Suite',
      'Suite Partenaire Entreprise',
      'Full annual commercial license for national school networks, fintechs, and SaaS integrators.',
      'Licence commerciale annuelle complète pour réseaux scolaires, fintechs et éditeurs SaaS.',
      'ANNUAL',
      365,
      350000,
      'XAF',
      2000000,
      1200,
      20,
      JSON.stringify(['usage:read', 'schools:read', 'academics:read', 'fees:read', 'verify:read', 'admissions:write']),
      1,
      1,
      1,
      1,
      JSON.stringify([
        '2,000,000 API requests / month',
        '1,200 requests / minute burst limit',
        'Up to 20 API keys + OpenAPI 3.1 schema access',
        'Multi-school tenant access & priority engineering support',
      ]),
      0,
      3
    );
  }

  // Non-destructive migration version ledger (single batched multi-row insert)
  const recMigSql = `INSERT OR IGNORE INTO schema_migrations (version, description) VALUES (?, ?)`;
  const baseMigrations: ReadonlyArray<[string, string]> = [
    ['001_core_multi_tenant_schema', 'Core schools, users, admissions, invoices, installments, Mobile Money verification, receipts, and reminders'],
    ['002_expanded_academics_fees_branding_scanner', 'Bilingual Anglophone/Francophone pathways, trades, streams, curriculum, fee snapshots, signatures, branding, public CMS, and anti-fraud report card scanner'],
    ['003_operations_hr_portal_modules', 'Password reset tokens, HR departments/staff/attendance, leave requests, timetable, events, discipline, messaging, student portal user linkage, and configurable campus modules'],
    ['004_saas_subscriptions_onboarding', 'SaaS subscription plan catalog, singleton platform/SEO/payment configuration, 7-step school onboarding applications, manual Mobile Money proof verification, subscription history, and tenant limit enforcement'],
    ['005_teacher_management_assessments', 'Teacher provisioning extensions, multi-component student assessments, marks draft/submission/review workflow, and digital report card metadata'],
    ['006_commercial_developer_api', 'Commercial developer API plans, developer accounts, purchase orders, scoped API keys, and request usage telemetry'],
    ['007_contact_inquiries_and_portability', 'Persistent public contact and support inquiries ledger with Super Admin inbox workflow'],
    ['008_cloud_neon_drizzle_supabase_infrastructure', 'Neon PostgreSQL Drizzle ORM schema, Supabase/Cloudinary unified file storage metadata, infrastructure control centre settings, backup ledger, login history, error tracking, and audit logs'],
    ['009_smis_enterprise_rbac_portals', 'Dynamic RBAC roles/permissions, duty posts & reporting hierarchy, configurable duty portals, user provisioning, expenses, restricted payroll, inventory & procurement, campus security, secretary & verifiable certificates, welfare, student lifecycle, parent meetings, and centralized audit logs'],
    ['010_report_card_i18n_currency', 'Multi-page configurable digital report card templates, non-overlapping grading scales, competency remarks, bilingual comment bank, report card versioning/approval workflow, verified FX exchange rates, platform currencies, and persistent translation overrides'],
    ['011_report_card_docx_cover_subs_webhooks', 'A4 Word (.docx) export, visual resizable Front/Back Cover designer with template versions, authorized grade override audit log, automated subscription expiry alerts, commercial developer applications, environment-scoped API keys, grading-scales API product, and HMAC-signed webhooks'],
    ['012_multi_portal_auth_rbac', 'Database-persisted Super Admin allowlist, platform/institution initialization gates, username & email login, dedicated portal route slugs, welfare portal, and parent-student link verification requests'],
  ];
  await db
    .prepare(
      `INSERT INTO schema_migrations (version, description)
       VALUES ${baseMigrations.map(() => '(?, ?)').join(', ')}
       ON CONFLICT(version) DO NOTHING`
    )
    .run(...baseMigrations.flat());

  // Seed Developer API Products catalog when empty
  const devProductsCountRow = await db.prepare(`SELECT COUNT(*) AS cnt FROM developer_api_products`).get<{ cnt: number }>();
  if (Number(devProductsCountRow?.cnt ?? 0) === 0) {
    const insProdSql = `INSERT INTO developer_api_products (
      code, name_en, name_fr, category, description_en, description_fr, required_scope, endpoints_json, is_active, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`;
    await db.prepare(insProdSql).run(
      'PROD_SCHOOLS_DIRECTORY',
      'Tenant Directory & Profile API',
      'API Annuaire des Établissements',
      'DIRECTORY',
      'Read public school metadata, supported academic systems, contact details, and tenant status.',
      'Consulter les établissements actifs, systèmes éducatifs et coordonnées officielles.',
      'schools:read',
      JSON.stringify(['GET /api/v1/schools']),
      1
    );
    await db.prepare(insProdSql).run(
      'PROD_ACADEMIC_STRUCTURE',
      'Academic Pathways, Trades & Classes API',
      'API Filières, Métiers & Classes',
      'ACADEMICS',
      'Retrieve Anglophone & Francophone classes, streams, technical CAP trades, and published fee schedules.',
      'Récupérer les classes, filières, spécialités techniques et grilles de frais scolaires.',
      'academics:read',
      JSON.stringify(['GET /api/v1/schools/{slug}/classes', 'GET /api/v1/schools/{slug}/fee-schedules']),
      2
    );
    await db.prepare(insProdSql).run(
      'PROD_GRADING_SCALES',
      'Bilingual Grading Scales & CBC Grid API',
      'API Barèmes & Compétences CBC',
      'ACADEMICS',
      'Access institutional grading bands, GPA conversions, bilingual mentions, and competency grids.',
      'Accéder aux barèmes bilingues, mentions et grilles de compétences CBC.',
      'academics:read',
      JSON.stringify(['GET /api/v1/schools/{slug}/grading-scales']),
      3
    );
    await db.prepare(insProdSql).run(
      'PROD_DOCUMENT_VERIFICATION',
      'QR Receipt & Report Card Verification API',
      'API Vérification Reçus & Bulletins',
      'VERIFICATION',
      'Cryptographic anti-fraud verification for official tuition receipts and digital report cards.',
      'Authentification cryptographique des reçus officiels et bulletins scolaires.',
      'verify:read',
      JSON.stringify(['GET /api/v1/verify/{code}']),
      4
    );
    await db.prepare(insProdSql).run(
      'PROD_ONLINE_ADMISSIONS',
      'Programmatic Student Admissions API',
      'API Inscriptions & Admissions en Ligne',
      'ADMISSIONS',
      'Submit structured bilingual online student admission applications into an accredited school.',
      'Soumettre des dossiers d’admission d’élèves par voie programmatique.',
      'admissions:write',
      JSON.stringify(['POST /api/v1/admissions']),
      5
    );
  }

  // Seed official Super Admin email allowlist idempotently (tracked once via schema_migrations so later admin removals persist)
  const { DEFAULT_SUPER_ADMIN_ALLOWLIST_ENTRIES } = await import('./security.ts');
  const [allowlistCountRow, seededV2] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS cnt FROM super_admin_allowlist`).get<{ cnt: number }>(),
    db.prepare(`SELECT version FROM schema_migrations WHERE version = ?`).get('013_super_admin_allowlist_seed_v2'),
  ]);
  if (Number(allowlistCountRow?.cnt ?? 0) === 0 || !seededV2) {
    const placeholders = DEFAULT_SUPER_ADMIN_ALLOWLIST_ENTRIES.map(() => '(?, ?, 1, 1)').join(', ');
    const params: unknown[] = [];
    for (const entry of DEFAULT_SUPER_ADMIN_ALLOWLIST_ENTRIES) {
      params.push(entry.email, entry.fullName);
    }
    await db
      .prepare(
        `INSERT INTO super_admin_allowlist (email, full_name, is_active, email_verified)
         VALUES ${placeholders}
         ON CONFLICT(email) DO NOTHING`
      )
      .run(...params);
    for (const entry of DEFAULT_SUPER_ADMIN_ALLOWLIST_ENTRIES) {
      await db
        .prepare(
          `UPDATE super_admin_allowlist
           SET full_name = ?, updated_at = datetime('now')
           WHERE LOWER(email) = ? AND (full_name IS NULL OR full_name = '' OR full_name = 'Authorized Platform Super Administrator')`
        )
        .run(entry.fullName, entry.email.toLowerCase());
    }
    await db.prepare(recMigSql).run(
      '013_super_admin_allowlist_seed_v2',
      'Seed updated official Super Admin allowlist emails (including reboyakasah59@gmail.com, infomadeccconstruction@gmail.com, madeccconstruction@gmail.com) with display names'
    );
  }

  await db.prepare(recMigSql).run(
    '014_live_domains_and_contact_smtp',
    'Super Admin configurable live primary domain, allowed CORS origins, API base URL override, and dedicated contact form SMTP recipient email'
  );

  // Seed PWA settings, guides visibility toggle, and rich bilingual SEO/AdSense editorial guides ONCE (never overwrite Super Admin edits)
  const seeded015 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('015_pwa_and_editorial_guides_seed');
  if (!seeded015) {
    const { DEFAULT_EDITORIAL_GUIDES, DEFAULT_PWA_SETTINGS } = await import('./defaults/portalContentDefaults.ts');
    const curRow = (await db
      .prepare(`SELECT pwa_settings_json, editorial_guides_json, visible_sections_json FROM saas_platform_settings WHERE id = 1`)
      .get()) as { pwa_settings_json?: string; editorial_guides_json?: string; visible_sections_json?: string } | undefined;
    if (curRow) {
      const nextPwa =
        !curRow.pwa_settings_json || curRow.pwa_settings_json.trim() === '{}'
          ? JSON.stringify(DEFAULT_PWA_SETTINGS)
          : curRow.pwa_settings_json;
      const nextGuides =
        !curRow.editorial_guides_json || curRow.editorial_guides_json.trim() === '[]'
          ? JSON.stringify(DEFAULT_EDITORIAL_GUIDES)
          : curRow.editorial_guides_json;
      let nextSections = curRow.visible_sections_json || '{}';
      try {
        const parsedSec = JSON.parse(nextSections) as Record<string, boolean>;
        if (parsedSec.guides === undefined) {
          parsedSec.guides = true;
          nextSections = JSON.stringify(parsedSec);
        }
      } catch {
        // leave as-is
      }
      await db
        .prepare(
          `UPDATE saas_platform_settings
           SET pwa_settings_json = ?, editorial_guides_json = ?, visible_sections_json = ?
           WHERE id = 1`
        )
        .run(nextPwa, nextGuides, nextSections);
    }
    await db.prepare(recMigSql).run(
      '015_pwa_and_editorial_guides_seed',
      'Seed default PWA manifest settings and bilingual SEO/AdSense editorial guides once'
    );
  }

  // Seed WhatsApp Cloud API config, AI config, local-only templates, notification rules & bilingual KB ONCE
  const seeded016 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('016_whatsapp_ai_seed');
  if (!seeded016) {
    const {
      DEFAULT_WHATSAPP_AI_CONFIG,
      DEFAULT_WHATSAPP_KB_ARTICLES,
      DEFAULT_WHATSAPP_LOCAL_TEMPLATES,
      DEFAULT_WHATSAPP_NOTIFICATION_RULES,
    } = await import('./defaults/whatsappDefaults.ts');

    await db.prepare(`INSERT OR IGNORE INTO whatsapp_platform_configs (id) VALUES (1)`).run();

    const existingAi = await db.prepare(`SELECT id FROM whatsapp_ai_configs WHERE id = 1`).get();
    if (!existingAi) {
      await db
        .prepare(
          `INSERT INTO whatsapp_ai_configs (
            id, enabled, model_name, assistant_name, assistant_description, system_instructions,
            default_language, response_style, response_length, thinking_level,
            operating_hours_enabled, operating_hours_json,
            welcome_message_en, welcome_message_fr,
            fallback_message_en, fallback_message_fr,
            outside_hours_message_en, outside_hours_message_fr
          ) VALUES (1, 0, 'gemini-helium', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          DEFAULT_WHATSAPP_AI_CONFIG.assistant_name,
          DEFAULT_WHATSAPP_AI_CONFIG.assistant_description,
          DEFAULT_WHATSAPP_AI_CONFIG.system_instructions,
          DEFAULT_WHATSAPP_AI_CONFIG.default_language,
          DEFAULT_WHATSAPP_AI_CONFIG.response_style,
          DEFAULT_WHATSAPP_AI_CONFIG.response_length,
          DEFAULT_WHATSAPP_AI_CONFIG.thinking_level,
          DEFAULT_WHATSAPP_AI_CONFIG.operating_hours_enabled,
          DEFAULT_WHATSAPP_AI_CONFIG.operating_hours_json,
          DEFAULT_WHATSAPP_AI_CONFIG.welcome_message_en,
          DEFAULT_WHATSAPP_AI_CONFIG.welcome_message_fr,
          DEFAULT_WHATSAPP_AI_CONFIG.fallback_message_en,
          DEFAULT_WHATSAPP_AI_CONFIG.fallback_message_fr,
          DEFAULT_WHATSAPP_AI_CONFIG.outside_hours_message_en,
          DEFAULT_WHATSAPP_AI_CONFIG.outside_hours_message_fr
        );
    }

    const templateIdsByEvent = new Map<string, number>();
    for (const tpl of DEFAULT_WHATSAPP_LOCAL_TEMPLATES) {
      const existingTpl = (await db
        .prepare(`SELECT id FROM whatsapp_templates WHERE school_id IS NULL AND name = ? AND language = ? LIMIT 1`)
        .get(tpl.name, tpl.language)) as { id: number } | undefined;
      if (existingTpl) {
        if (!templateIdsByEvent.has(tpl.event_key)) templateIdsByEvent.set(tpl.event_key, existingTpl.id);
        continue;
      }
      const ins = await db
        .prepare(
          `INSERT INTO whatsapp_templates (
            school_id, name, category, language, header_text, body_text, footer_text,
            variables_json, event_key, meta_status, is_active
          ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'LOCAL_ONLY', 1)`
        )
        .run(
          tpl.name,
          tpl.category,
          tpl.language,
          tpl.header_text,
          tpl.body_text,
          tpl.footer_text,
          JSON.stringify(tpl.variables),
          tpl.event_key
        );
      if (tpl.language === 'en' && ins.lastInsertRowid) {
        templateIdsByEvent.set(tpl.event_key, Number(ins.lastInsertRowid));
      }
    }

    for (const rule of DEFAULT_WHATSAPP_NOTIFICATION_RULES) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO whatsapp_notification_rules (
            event_key, label_en, label_fr, description, enabled, recipient_roles_json, template_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          rule.event_key,
          rule.label_en,
          rule.label_fr,
          rule.description,
          rule.enabled,
          JSON.stringify(rule.recipient_roles),
          templateIdsByEvent.get(rule.event_key) ?? null
        );
    }

    for (const kb of DEFAULT_WHATSAPP_KB_ARTICLES) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO whatsapp_knowledge_base (
            category, slug, title_en, title_fr, content_en, content_fr,
            keywords, escalation_contact, is_published, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          kb.category,
          kb.slug,
          kb.title_en,
          kb.title_fr,
          kb.content_en,
          kb.content_fr,
          kb.keywords,
          kb.escalation_contact,
          kb.sort_order
        );
    }

    await db.prepare(recMigSql).run(
      '016_whatsapp_ai_seed',
      'Seed WhatsApp Cloud API config singleton, AI assistant defaults, local-only EN/FR templates, notification rules, and bilingual knowledge base'
    );
  }

  // Seed Nursery, Primary & Secondary Education Levels + backfill existing secondary records ONCE
  const seeded017 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('017_education_levels_seed');
  if (!seeded017) {
    const {
      DEFAULT_EDUCATION_LEVELS,
      DEFAULT_NURSERY_LEARNING_AREAS,
      DEFAULT_NURSERY_SCALES,
    } = await import('./defaults/educationLevelDefaults.ts');

    const levelIds = new Map<string, number>();
    for (const lvl of DEFAULT_EDUCATION_LEVELS) {
      const existing = (await db
        .prepare(`SELECT id FROM education_levels WHERE code = ? LIMIT 1`)
        .get(lvl.code)) as { id: number } | undefined;
      if (existing) {
        levelIds.set(lvl.code, Number(existing.id));
        continue;
      }
      const ins = await db
        .prepare(
          `INSERT INTO education_levels (
            code, name_en, name_fr, description, sort_order, is_system, is_active,
            default_naming_scheme, uses_numeric_marks, uses_qualitative_indicators,
            assessment_model, min_age, max_age, admission_requirements_json,
            default_attendance_policy_json, default_promotion_policy_json,
            default_timetable_settings_json, default_language_policy,
            default_report_template_code, default_modules_json
          ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          lvl.code,
          lvl.name_en,
          lvl.name_fr,
          lvl.description,
          lvl.sort_order,
          lvl.is_system,
          lvl.default_naming_scheme,
          lvl.uses_numeric_marks,
          lvl.uses_qualitative_indicators,
          lvl.assessment_model,
          lvl.min_age,
          lvl.max_age,
          JSON.stringify(lvl.admission_requirements),
          JSON.stringify(lvl.default_attendance_policy),
          JSON.stringify(lvl.default_promotion_policy),
          JSON.stringify(lvl.default_timetable_settings),
          lvl.default_language_policy,
          lvl.default_report_template_code,
          JSON.stringify(lvl.default_modules)
        );
      levelIds.set(lvl.code, Number(ins.lastInsertRowid));
    }

    const nurseryId = levelIds.get('NURSERY');
    if (nurseryId) {
      for (const area of DEFAULT_NURSERY_LEARNING_AREAS) {
        const exists = await db
          .prepare(`SELECT id FROM nursery_learning_areas WHERE school_id IS NULL AND code = ? LIMIT 1`)
          .get(area.code);
        if (!exists) {
          await db
            .prepare(
              `INSERT INTO nursery_learning_areas (
                school_id, education_level_id, code, name_en, name_fr, description, category, sort_order, is_active
              ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, 1)`
            )
            .run(nurseryId, area.code, area.name_en, area.name_fr, area.description, area.category, area.sort_order);
        }
      }
      for (const sc of DEFAULT_NURSERY_SCALES) {
        const exists = await db
          .prepare(`SELECT id FROM nursery_assessment_scales WHERE school_id IS NULL AND code = ? LIMIT 1`)
          .get(sc.code);
        if (!exists) {
          await db
            .prepare(
              `INSERT INTO nursery_assessment_scales (
                school_id, code, label_en, label_fr, description, score_rank, color_hex, is_default, is_active
              ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, 1)`
            )
            .run(sc.code, sc.label_en, sc.label_fr, sc.description, sc.score_rank, sc.color_hex, sc.is_default);
        }
      }
    }

    const secondaryId = levelIds.get('SECONDARY');
    if (secondaryId) {
      const existingSchools = (await db.prepare(`SELECT id FROM schools`).all()) as Array<{ id: number }>;
      for (const sch of existingSchools) {
        await db
          .prepare(
            `INSERT OR IGNORE INTO school_education_levels (
              school_id, education_level_id, is_active, naming_scheme, language_mode, enabled_modules_json
            ) VALUES (?, ?, 1, 'SECONDARY_MINESEC', 'bilingual', ?)`
          )
          .run(sch.id, secondaryId, JSON.stringify(DEFAULT_EDUCATION_LEVELS[2].default_modules));
      }

      // Safely backfill existing secondary records that have NULL education_level_id
      await db.prepare(`UPDATE classes SET education_level_id = ? WHERE education_level_id IS NULL`).run(secondaryId);
      await db.prepare(`UPDATE subjects SET education_level_id = ? WHERE education_level_id IS NULL`).run(secondaryId);
      await db.prepare(`UPDATE students SET education_level_id = ? WHERE education_level_id IS NULL`).run(secondaryId);
      await db.prepare(`UPDATE fee_structures SET education_level_id = ? WHERE education_level_id IS NULL`).run(secondaryId);
    }

    await db.prepare(recMigSql).run(
      '017_education_levels_seed',
      'Seed Nursery, Primary, Secondary education levels, default learning areas and qualitative scales, and backfill existing secondary schools and records'
    );
  }

  // Record permanent encrypted cloud/secret configuration columns migration
  const seeded018 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('018_permanent_cloud_and_infra_configs');
  if (!seeded018) {
    await db.prepare(recMigSql).run(
      '018_permanent_cloud_and_infra_configs',
      'Add permanent encrypted Supabase, Cloudinary, Gemini, and Cron override columns on infrastructure_settings with hosting env fallback'
    );
  }

  // Record Advanced Virtual Classroom & Live Online Teaching System migration
  const seeded019 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('019_virtual_classroom');
  if (!seeded019) {
    await db.prepare(recMigSql).run(
      '019_virtual_classroom',
      'Create virtual classroom platform/school configs, rooms, participants, collaborative whiteboards, chat, polls, materials, submissions, recordings, breakouts, guardian consents, and event logs'
    );
  }

  // Record Advanced Virtual Classroom & Extra-Large Interactive Whiteboard Upgrade migration
  const seeded020 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('020_virtual_classroom_whiteboard');
  if (!seeded020) {
    await db.prepare(recMigSql).run(
      '020_virtual_classroom_whiteboard',
      'Upgrade virtual classroom whiteboards with library metadata, version history, cloud asset attachments, live Q&A panel, and configurable whiteboard tool settings'
    );
  }

  const seeded021 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('021_past_questions_ai_peer_study');
  if (!seeded021) {
    await db.prepare(recMigSql).run(
      '021_past_questions_ai_peer_study',
      'Add VP past exam questions repository, persistent Gemini AI study and lesson prep conversations, and student peer study classrooms'
    );
  }

  const seeded022 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('022_timetable_guides_receipts_upgrade');
  if (!seeded022) {
    await db.prepare(recMigSql).run(
      '022_timetable_guides_receipts_upgrade',
      'Add timetable term/slot_type/publish columns, past question language column, receipt reissue metadata, and generated_platform_guides freshness registry table'
    );
  }

  const seeded023 = await db
    .prepare(`SELECT version FROM schema_migrations WHERE version = ?`)
    .get('023_progression_certificates_honour_rolls');
  if (!seeded023) {
    await db.prepare(recMigSql).run(
      '023_progression_certificates_honour_rolls',
      'Add announcements targeting, timetable multi-subject metadata, teacher progression sheets & assignments, certificate draft/approve/issue workflow, ranking snapshots, and honour roll awards'
    );
  }

  // Seed platform currencies, enterprise RBAC catalog & caches in parallel where independent
  const { refreshCloudCredentialsCache } = await import('./services/storageService.ts');
  await Promise.all([
    refreshSuperAdminAllowlistCache(),
    refreshDomainConfigCache(),
    refreshCloudCredentialsCache(),
    seedPlatformCurrencies(),
    seedRbacCatalog(),
  ]);

  const activeSchools = (await db.prepare(`SELECT id FROM schools WHERE is_active = 1`).all()) as Array<{ id: number }>;
  for (const s of activeSchools) {
    await seedSchoolOrganizationDefaults(s.id);
  }

  // Stamp fingerprint so subsequent Vercel/Netlify cold starts take the single-query fast path
  try {
    await db
      .prepare(
        `INSERT INTO system_configurations (key, value_json, updated_at)
         VALUES ('schema_bootstrap_fingerprint', ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = datetime('now')`
      )
      .run(targetFingerprint);
  } catch (err) {
    console.warn(`[KRR GLOBAL] Non-fatal fingerprint stamp warning: ${(err as Error).message}`);
  }
  console.info(`[KRR GLOBAL] Database initialized (full-bootstrap) in ${Date.now() - startedAt}ms.`);
}

export async function logAudit(params: {
  schoolId: number | null;
  actorUserId: number | null;
  entityType: string;
  entityId: string | number;
  action: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO payment_audit_logs (school_id, actor_user_id, entity_type, entity_id, action, details_json, ip_address)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.schoolId,
        params.actorUserId,
        params.entityType,
        String(params.entityId),
        params.action,
        JSON.stringify(params.details ?? {}),
        params.ipAddress ?? ''
      );
  } catch (err) {
    const code = String((err as { code?: string })?.code || '');
    if (code === '42804' || code === '22P02') {
      try {
        const colRows = (await db
          .prepare(
            `SELECT column_name, data_type
             FROM information_schema.columns
             WHERE table_schema = current_schema() AND table_name = 'payment_audit_logs'`
          )
          .all()) as Array<{ column_name: string; data_type: string }>;
        const dt = new Map(colRows.map((c) => [c.column_name, (c.data_type || '').toLowerCase()]));
        const entityIdIsInt = dt.get('entity_id') === 'integer' || dt.get('entity_id') === 'bigint';
        const detailsIsJsonb = dt.get('details_json') === 'jsonb';
        const detailsIsJson = dt.get('details_json') === 'json';
        const entityIdVal = entityIdIsInt ? (Number.isFinite(Number(params.entityId)) ? Number(params.entityId) : null) : String(params.entityId);
        const detailsExpr = detailsIsJsonb ? '?::jsonb' : detailsIsJson ? '?::json' : '?::text';
        const entityExpr = entityIdIsInt ? '?::integer' : '?::text';
        await db
          .prepare(
            `INSERT INTO payment_audit_logs (school_id, actor_user_id, entity_type, entity_id, action, details_json, ip_address)
             VALUES (?, ?, ?, ${entityExpr}, ?, ${detailsExpr}, ?)`
          )
          .run(
            params.schoolId,
            params.actorUserId,
            params.entityType,
            entityIdVal,
            params.action,
            JSON.stringify(params.details ?? {}),
            params.ipAddress ?? ''
          );
      } catch (retryErr) {
        console.warn(`[KRR GLOBAL] Non-fatal payment_audit_logs write warning: ${(retryErr as Error).message}`);
      }
    } else {
      throw err;
    }
  }
  try {
    await db
      .prepare(
        `INSERT INTO audit_logs (school_id, actor_user_id, module_key, action, entity_type, entity_id, after_json, ip_address)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.schoolId,
        params.actorUserId,
        String(params.entityType || 'SYSTEM').toUpperCase(),
        params.action,
        params.entityType,
        String(params.entityId),
        JSON.stringify(params.details ?? {}),
        params.ipAddress ?? ''
      );
  } catch {
    // non-fatal mirror into enterprise audit_logs
  }
}

export async function logInfrastructureAudit(params: {
  actorUserId: number | null;
  actorEmail?: string;
  category: string;
  configKey: string;
  previousValue?: unknown;
  newValue?: unknown;
  status?: 'SUCCESS' | 'FAILED';
  reason?: string;
  ipAddress?: string;
}): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO infrastructure_audit_logs (
          actor_user_id, actor_email, category, config_key, previous_value_json, new_value_json, status, reason, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.actorUserId,
        params.actorEmail ?? '',
        params.category,
        params.configKey,
        JSON.stringify(params.previousValue ?? {}),
        JSON.stringify(params.newValue ?? {}),
        params.status ?? 'SUCCESS',
        params.reason ?? '',
        params.ipAddress ?? ''
      );
  } catch (err) {
    console.error('Failed to persist infrastructure audit log:', err);
  }
}

export async function logSystemError(params: {
  severity?: 'WARN' | 'ERROR' | 'CRITICAL';
  source?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  message: string;
  schoolId?: number | null;
  userId?: number | null;
}): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO system_error_logs (severity, source, method, path, status_code, message, school_id, user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.severity ?? 'ERROR',
        params.source ?? 'API',
        params.method ?? '',
        params.path ?? '',
        params.statusCode ?? 500,
        params.message.slice(0, 1000),
        params.schoolId ?? null,
        params.userId ?? null
      );
  } catch {
    // Never throw inside error logger
  }
}
