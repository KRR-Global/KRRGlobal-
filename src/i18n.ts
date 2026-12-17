export type Lang = 'en' | 'fr';

const dict = {
  en: {
    brand: 'KRR GLOBAL',
    slogan: 'Simplifying Education Administration. Connecting Schools, Parents and Students.',
    navSchools: 'Schools',
    navPayments: 'Mobile Money',
    navVerify: 'Verify Receipt',
    navDeploy: 'Deployment',
    portalSignIn: 'Portal Sign In',
    openDashboard: 'Open Portal',
    signOut: 'Sign Out',
    heroTitle: 'School admissions, fee verification, and official receipts in one trusted workspace.',
    heroSub:
      'Parents register children online, verify report cards, track installment deadlines, pay directly to the school’s MTN Mobile Money or Orange Money account, and download verified A4 PDF receipts immediately after bursar confirmation.',
    ctaRegisterSchool: 'Register a School',
    ctaParentAccess: 'Parent Sign In / Register',
    howItWorks: 'Verified Local Mobile Money Workflow',
    step1Title: '01. Select School Fees or Installment',
    step1Desc: 'View transparent tuition structures, confirmed payments, pending submissions, and approved installment schedules.',
    step2Title: '02. Pay Directly to School MoMo / OM',
    step2Desc: 'Copy the school’s official active MTN Mobile Money or Orange Money number and complete the transfer from your phone.',
    step3Title: '03. Submit Proof & Bursar Verification',
    step3Desc: 'Upload your transaction ID and screenshot. Pending submissions never alter balances until an authorized administrator confirms receipt.',
    step4Title: '04. Instant Official A4 PDF Receipt',
    step4Desc: 'Upon administrator confirmation, your balance updates atomically and your QR-verified official PDF receipt unlocks immediately.',
    verifyHeading: 'Official Receipt Authenticity Verification',
    verifySub: 'Enter the verification code (e.g. KRRV-...) or receipt number printed on any KRR GLOBAL school receipt.',
    verifyBtn: 'Verify Receipt',
    participatingSchools: 'Participating Schools Directory',
    noSchoolsYet: 'No schools registered yet. Claim platform setup or register the first school to begin.',
    firstRunTitle: 'First-Run Platform Setup',
    firstRunDesc: 'Claim the initial Platform Super Admin account to manage multi-school hosting, or register a school directly.',
    totalFees: 'Total Fees',
    confirmedPaid: 'Confirmed Paid',
    pendingVerification: 'Pending Verification',
    outstandingBalance: 'Outstanding Balance',
    mtnMomo: 'MTN Mobile Money',
    orangeMoney: 'Orange Money',
    copyNumber: 'Copy Number',
    copied: 'Copied',
    submitProof: 'Submit Payment Proof',
    downloadReceipt: 'Download Official PDF Receipt',
    confirmPayment: 'Confirm Payment',
    rejectPayment: 'Reject Payment',
    requestEvidence: 'Request Evidence',
    flagInvestigation: 'Flag Investigation',
    pendingStatusLabel: 'PENDING ADMINISTRATOR VERIFICATION',
    confirmedStatusLabel: 'CONFIRMED',
    rejectedStatusLabel: 'REJECTED',
    lightMode: 'Light',
    darkMode: 'Dark',
  },
  fr: {
    brand: 'KRR GLOBAL',
    slogan: 'Simplifier l’administration scolaire. Connecter écoles, parents et élèves.',
    navSchools: 'Écoles',
    navPayments: 'Mobile Money',
    navVerify: 'Vérifier un reçu',
    navDeploy: 'Déploiement',
    portalSignIn: 'Connexion Portail',
    openDashboard: 'Ouvrir le portail',
    signOut: 'Déconnexion',
    heroTitle: 'Inscriptions scolaires, vérification des frais et reçus officiels dans un espace unique.',
    heroSub:
      'Les parents inscrivent leurs enfants en ligne, vérifient les bulletins, suivent les tranches de paiement, paient directement sur le compte MTN Mobile Money ou Orange Money de l’école et téléchargent le reçu PDF officiel dès confirmation.',
    ctaRegisterSchool: 'Inscrire une école',
    ctaParentAccess: 'Espace Parent / Inscription',
    howItWorks: 'Processus vérifié de paiement Mobile Money local',
    step1Title: '01. Choisir les frais ou une tranche',
    step1Desc: 'Consultez la scolarité totale, les paiements confirmés, les preuves en attente et votre échéancier approuvé.',
    step2Title: '02. Payer directement sur MoMo / OM',
    step2Desc: 'Copiez le numéro officiel actif MTN Mobile Money ou Orange Money de l’école et effectuez le transfert depuis votre téléphone.',
    step3Title: '03. Soumettre la preuve et vérification',
    step3Desc: 'Téléversez la référence de transaction et la capture. Les preuves en attente ne modifient jamais le solde avant validation.',
    step4Title: '04. Reçu officiel PDF A4 immédiat',
    step4Desc: 'Dès confirmation par l’économe autorisé, votre solde est mis à jour et votre reçu PDF avec QR code est disponible immédiatement.',
    verifyHeading: 'Vérification d’authenticité d’un reçu officiel',
    verifySub: 'Saisissez le code de vérification (ex. KRRV-...) ou le numéro figurant sur le reçu officiel KRR GLOBAL.',
    verifyBtn: 'Vérifier le reçu',
    participatingSchools: 'Répertoire des établissements',
    noSchoolsYet: 'Aucune école enregistrée pour le moment. Initialisez la plateforme ou créez la première école.',
    firstRunTitle: 'Configuration initiale de la plateforme',
    firstRunDesc: 'Créez le premier compte Super Administrateur ou inscrivez directement un établissement scolaire.',
    totalFees: 'Total des frais',
    confirmedPaid: 'Montant confirmé',
    pendingVerification: 'En attente de validation',
    outstandingBalance: 'Solde restant dû',
    mtnMomo: 'MTN Mobile Money',
    orangeMoney: 'Orange Money',
    copyNumber: 'Copier le numéro',
    copied: 'Copié',
    submitProof: 'Soumettre la preuve de paiement',
    downloadReceipt: 'Télécharger le reçu PDF officiel',
    confirmPayment: 'Confirmer le paiement',
    rejectPayment: 'Rejeter le paiement',
    requestEvidence: 'Demander un justificatif',
    flagInvestigation: 'Signaler pour enquête',
    pendingStatusLabel: 'EN ATTENTE DE VÉRIFICATION ADMIN',
    confirmedStatusLabel: 'CONFIRMÉ',
    rejectedStatusLabel: 'REJETÉ',
    lightMode: 'Clair',
    darkMode: 'Sombre',
  },
} as const;

export type TranslationKey = keyof typeof dict.en;

let dynamicOverrides: { en: Record<string, string>; fr: Record<string, string> } = {
  en: {},
  fr: {},
};

let activeCurrencyMeta: {
  currency: string;
  symbol: string;
  precision: number;
  locale: string;
} = {
  currency: 'XAF',
  symbol: 'FCFA',
  precision: 0,
  locale: 'fr-CM',
};

export function setDynamicTranslationOverrides(overrides: {
  en?: Record<string, string>;
  fr?: Record<string, string>;
}): void {
  dynamicOverrides = {
    en: overrides.en ?? {},
    fr: overrides.fr ?? {},
  };
}

export function setActiveCurrencyMeta(meta: {
  currency?: string;
  symbol?: string;
  precision?: number;
  locale?: string;
}): void {
  const code = String(meta.currency || 'XAF').trim().toUpperCase();
  const isZeroDec = code === 'XAF' || code === 'XOF' || code === 'JPY';
  activeCurrencyMeta = {
    currency: code,
    symbol: String(meta.symbol || (code === 'XAF' || code === 'XOF' ? 'FCFA' : code)),
    precision: meta.precision !== undefined ? Math.max(0, Math.min(4, Number(meta.precision))) : isZeroDec ? 0 : 2,
    locale: String(meta.locale || (isZeroDec ? 'fr-CM' : 'en-US')),
  };
}

export function t(lang: Lang, key: TranslationKey): string {
  return dynamicOverrides[lang]?.[key] ?? dict[lang][key] ?? dynamicOverrides.en?.[key] ?? dict.en[key];
}

export function tKey(lang: Lang, key: string, fallback?: string): string {
  const table = dict[lang] as Record<string, string>;
  const enTable = dict.en as Record<string, string>;
  return dynamicOverrides[lang]?.[key] ?? table[key] ?? dynamicOverrides.en?.[key] ?? enTable[key] ?? fallback ?? key;
}

export function formatMoney(
  amount: number,
  currency?: string,
  lang: Lang = 'en',
  opts?: { symbol?: string; precision?: number; locale?: string }
): string {
  const num = Number(amount || 0);
  const code = String(currency || activeCurrencyMeta.currency || 'XAF').trim().toUpperCase();
  const matchesActive = code === activeCurrencyMeta.currency;
  const zeroDec = code === 'XAF' || code === 'XOF' || code === 'JPY';
  const precision =
    opts?.precision ??
    (matchesActive ? activeCurrencyMeta.precision : zeroDec ? 0 : 2);
  const label =
    opts?.symbol ??
    (matchesActive ? activeCurrencyMeta.symbol : code === 'XAF' || code === 'XOF' ? 'FCFA' : code);
  const locale =
    opts?.locale ??
    (matchesActive ? activeCurrencyMeta.locale : lang === 'fr' ? 'fr-FR' : 'en-US');

  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  }).format(num);
  return `${formatted} ${label}`;
}
