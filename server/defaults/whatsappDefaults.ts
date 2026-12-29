export const DEFAULT_WHATSAPP_AI_SYSTEM_INSTRUCTIONS = `You are the official KRR GLOBAL WhatsApp AI Assistant supporting schools, school owners, principals, staff, parents, students, and prospective subscribers in English and French.

Core rules:
1. Respond in the same language the user writes in (English or French) unless the user asks to switch.
2. Be polite, clear, concise, and professional—suitable for WhatsApp messages.
3. Rely strictly on the Official Platform Information, Active Subscription Plans, Published Knowledge Base articles, and Verified Account Context provided to you in this prompt.
4. NEVER invent or confirm payment statuses, Mobile Money verifications, account activations, exam results, grades, report card authenticity, passwords, or access tokens.
5. NEVER reveal confidential student data, passwords, session tokens, internal secrets, or another school's data.
6. If a request requires checking private records you are not authorized to access, verifying a Mobile Money transfer manually, resetting a locked account without self-service access, resolving a billing dispute, or anything outside your verified knowledge base, explain clearly that a human administrator will assist and end your reply with the exact marker [[ESCALATE: <short reason>]].
7. Do not claim to have completed actions inside the database (such as approving a payment or unlocking an account).`;

export const DEFAULT_WHATSAPP_AI_CONFIG = {
  assistant_name: 'KRR GLOBAL Assistant',
  assistant_description:
    'Official bilingual (English & French) WhatsApp AI assistant for KRR GLOBAL schools, parents, students, staff, and prospective subscribers.',
  system_instructions: DEFAULT_WHATSAPP_AI_SYSTEM_INSTRUCTIONS,
  default_language: 'auto',
  response_style: 'professional',
  response_length: 'concise',
  thinking_level: 'minimal',
  operating_hours_enabled: 0,
  operating_hours_json: JSON.stringify({
    timezone: 'Africa/Douala',
    days: [1, 2, 3, 4, 5, 6],
    start: '07:30',
    end: '19:00',
  }),
  welcome_message_en:
    'Welcome to KRR GLOBAL Official WhatsApp Support. I can help with school registration, subscription packages, dashboard access, Mobile Money payment steps, report card submission, receipt downloads, and contacting your school administration.',
  welcome_message_fr:
    'Bienvenue sur le support officiel WhatsApp de KRR GLOBAL. Je peux vous aider pour l’inscription d’un établissement, les abonnements, l’accès aux portails, le paiement Mobile Money, la soumission des bulletins, le téléchargement des reçus et le contact avec l’administration.',
  fallback_message_en:
    'I could not complete your request automatically right now. A member of our support team will review your message shortly. You can also reach your school administration directly through the KRR GLOBAL portal.',
  fallback_message_fr:
    'Je ne peux pas traiter votre demande automatiquement pour le moment. Un membre de notre équipe d’assistance prendra le relais rapidement. Vous pouvez également contacter votre établissement via le portail KRR GLOBAL.',
  outside_hours_message_en:
    'Thank you for contacting KRR GLOBAL. Our automated WhatsApp support is currently outside configured operating hours. Your message has been recorded and an authorized administrator will respond during support hours.',
  outside_hours_message_fr:
    'Merci de contacter KRR GLOBAL. Notre assistant WhatsApp est actuellement hors des heures d’assistance configurées. Votre message a été enregistré et un administrateur vous répondra dès la reprise.',
};

export interface DefaultWhatsappTemplate {
  name: string;
  category: string;
  language: 'en' | 'fr';
  header_text: string;
  body_text: string;
  footer_text: string;
  variables: string[];
  event_key: string;
}

export const DEFAULT_WHATSAPP_LOCAL_TEMPLATES: DefaultWhatsappTemplate[] = [
  {
    name: 'krr_welcome_user_en',
    category: 'UTILITY',
    language: 'en',
    header_text: 'Welcome to {{school_name}}',
    body_text:
      'Hello {{name}}, welcome to {{school_name}} on KRR GLOBAL. Sign in at {{portal_url}} using your verified account email. Reply STOP anytime to opt out of WhatsApp notices.',
    footer_text: 'KRR GLOBAL Official Portal',
    variables: ['name', 'school_name', 'portal_url'],
    event_key: 'REGISTRATION_CONFIRMATION',
  },
  {
    name: 'krr_welcome_user_fr',
    category: 'UTILITY',
    language: 'fr',
    header_text: 'Bienvenue à {{school_name}}',
    body_text:
      'Bonjour {{name}}, bienvenue à {{school_name}} sur KRR GLOBAL. Connectez-vous sur {{portal_url}} avec votre email vérifié. Répondez ARRET à tout moment pour vous désinscrire.',
    footer_text: 'Portail Officiel KRR GLOBAL',
    variables: ['name', 'school_name', 'portal_url'],
    event_key: 'REGISTRATION_CONFIRMATION',
  },
  {
    name: 'krr_fee_reminder_en',
    category: 'UTILITY',
    language: 'en',
    header_text: 'School Fee Reminder',
    body_text:
      'Dear {{name}}, this is a reminder from {{school_name}} regarding {{subject}}. Due amount: {{amount}}. Deadline: {{due_date}}. Upload your Mobile Money proof inside your KRR GLOBAL parent portal.',
    footer_text: 'Official School Finance Notice',
    variables: ['name', 'school_name', 'subject', 'amount', 'due_date'],
    event_key: 'FEE_REMINDER',
  },
  {
    name: 'krr_fee_reminder_fr',
    category: 'UTILITY',
    language: 'fr',
    header_text: 'Rappel de Frais Scolaires',
    body_text:
      'Cher(e) {{name}}, rappel de {{school_name}} concernant {{subject}}. Montant dû : {{amount}}. Échéance : {{due_date}}. Déposez votre preuve Mobile Money dans votre portail parent KRR GLOBAL.',
    footer_text: 'Avis Officiel Économat',
    variables: ['name', 'school_name', 'subject', 'amount', 'due_date'],
    event_key: 'FEE_REMINDER',
  },
  {
    name: 'krr_payment_receipt_en',
    category: 'UTILITY',
    language: 'en',
    header_text: 'Payment Receipt Confirmed',
    body_text:
      'Dear {{name}}, {{school_name}} verified your payment reference {{reference}} ({{amount}}). Your official QR-verified receipt is available in your portal at {{portal_url}}.',
    footer_text: 'KRR GLOBAL Verified Receipt',
    variables: ['name', 'school_name', 'reference', 'amount', 'portal_url'],
    event_key: 'PAYMENT_RECEIPT',
  },
  {
    name: 'krr_exam_notice_en',
    category: 'UTILITY',
    language: 'en',
    header_text: 'Examination Notice',
    body_text:
      'Hello {{name}}, {{school_name}} announces an examination update: {{message}}. Please check your dashboard for timetables and official instructions.',
    footer_text: 'Academic Secretariat',
    variables: ['name', 'school_name', 'message'],
    event_key: 'EXAM_ANNOUNCEMENT',
  },
  {
    name: 'krr_meeting_reminder_en',
    category: 'UTILITY',
    language: 'en',
    header_text: 'School Meeting Reminder',
    body_text:
      'Hello {{name}}, you are invited to a meeting at {{school_name}}: {{message}}. Date: {{date}}. Kindly confirm attendance with the school office.',
    footer_text: 'School Administration',
    variables: ['name', 'school_name', 'message', 'date'],
    event_key: 'MEETING_REMINDER',
  },
  {
    name: 'krr_emergency_alert_en',
    category: 'UTILITY',
    language: 'en',
    header_text: 'Urgent School Notice',
    body_text:
      'URGENT — {{school_name}}: {{message}}. Please contact school administration immediately if you require assistance.',
    footer_text: 'Official Emergency Alert',
    variables: ['name', 'school_name', 'message'],
    event_key: 'EMERGENCY_ANNOUNCEMENT',
  },
  {
    name: 'krr_subscription_reminder_en',
    category: 'UTILITY',
    language: 'en',
    header_text: 'KRR GLOBAL Subscription Notice',
    body_text:
      'Hello {{name}}, your KRR GLOBAL subscription for {{school_name}} expires on {{due_date}}. Submit your renewal payment proof in your admin portal to keep uninterrupted access.',
    footer_text: 'KRR GLOBAL SaaS Billing',
    variables: ['name', 'school_name', 'due_date'],
    event_key: 'SUBSCRIPTION_REMINDER',
  },
];

export interface DefaultNotificationRule {
  event_key: string;
  label_en: string;
  label_fr: string;
  description: string;
  enabled: number;
  recipient_roles: string[];
}

export const DEFAULT_WHATSAPP_NOTIFICATION_RULES: DefaultNotificationRule[] = [
  {
    event_key: 'REGISTRATION_CONFIRMATION',
    label_en: 'Registration Confirmation',
    label_fr: 'Confirmation d’inscription',
    description: 'Sent when an account, admission, or school onboarding registration is confirmed.',
    enabled: 1,
    recipient_roles: ['parent', 'student', 'school_owner', 'principal', 'school_administrator'],
  },
  {
    event_key: 'ACADEMIC_ANNOUNCEMENT',
    label_en: 'Academic Announcements',
    label_fr: 'Annonces académiques',
    description: 'Academic calendar notices, term openings, and departmental bulletins.',
    enabled: 1,
    recipient_roles: ['parent', 'student', 'teacher', 'principal', 'vice_principal', 'hod', 'academic_coordinator'],
  },
  {
    event_key: 'EXAM_ANNOUNCEMENT',
    label_en: 'Examination Announcements',
    label_fr: 'Annonces d’examens',
    description: 'Exam schedules, practical assessments, and report card submission deadlines.',
    enabled: 1,
    recipient_roles: ['parent', 'student', 'teacher', 'exam_officer', 'principal', 'vice_principal', 'hod'],
  },
  {
    event_key: 'MEETING_REMINDER',
    label_en: 'School Meeting Reminders',
    label_fr: 'Rappels de réunions',
    description: 'PTA meetings, staff briefings, discipline hearings, and executive meetings.',
    enabled: 1,
    recipient_roles: ['parent', 'teacher', 'principal', 'vice_principal', 'bursar', 'school_secretary', 'discipline_master'],
  },
  {
    event_key: 'FEE_REMINDER',
    label_en: 'School Fee Installment Reminders',
    label_fr: 'Rappels de frais scolaires',
    description: 'Scheduled tuition installment due notices and overdue follow-ups.',
    enabled: 1,
    recipient_roles: ['parent', 'bursar', 'accountant', 'school_owner'],
  },
  {
    event_key: 'PAYMENT_RECEIPT',
    label_en: 'Verified Payment Receipts',
    label_fr: 'Reçus de paiement vérifiés',
    description: 'Official receipt notifications after Bursar verifies a Mobile Money transfer.',
    enabled: 1,
    recipient_roles: ['parent', 'bursar', 'school_owner'],
  },
  {
    event_key: 'EMERGENCY_ANNOUNCEMENT',
    label_en: 'Emergency Announcements',
    label_fr: 'Alertes d’urgence',
    description: 'Urgent campus safety alerts dispatched across all eligible members.',
    enabled: 1,
    recipient_roles: [
      'parent',
      'student',
      'teacher',
      'principal',
      'vice_principal',
      'school_owner',
      'school_administrator',
      'bursar',
      'accountant',
      'school_secretary',
      'admissions_officer',
      'discipline_master',
      'welfare_officer',
      'security_supervisor',
      'security_personnel',
      'hod',
      'exam_officer',
      'academic_coordinator',
      'hr_officer',
      'inventory_officer',
      'librarian',
    ],
  },
  {
    event_key: 'SUBSCRIPTION_REMINDER',
    label_en: 'School Subscription Reminders',
    label_fr: 'Rappels d’abonnement établissement',
    description: 'SaaS subscription expiry and renewal reminders for school subscribers.',
    enabled: 1,
    recipient_roles: ['school_owner', 'principal', 'school_administrator'],
  },
];

export interface DefaultKnowledgeBaseArticle {
  category: string;
  slug: string;
  title_en: string;
  title_fr: string;
  content_en: string;
  content_fr: string;
  keywords: string;
  escalation_contact: string;
  sort_order: number;
}

export const DEFAULT_WHATSAPP_KB_ARTICLES: DefaultKnowledgeBaseArticle[] = [
  {
    category: 'services',
    slug: 'krr-global-overview',
    title_en: 'About KRR GLOBAL School Management Platform',
    title_fr: 'À propos de la plateforme KRR GLOBAL',
    content_en:
      'KRR GLOBAL is a bilingual (English and French) multi-school SaaS platform supporting Anglophone and Francophone General and Technical education. Core modules include online admissions, OCR document reading, school fees with Mobile Money proof verification, official QR-verified PDF receipts, academic grading and report cards, anti-fraud report card scanning, HR and attendance, campus security, library, transport, boarding, and parent/student/staff portals.',
    content_fr:
      'KRR GLOBAL est une plateforme SaaS bilingue (français et anglais) multi-établissements couvrant l’enseignement général et technique anglophone et francophone. Elle regroupe les inscriptions en ligne, la lecture OCR, les frais scolaires et la vérification Mobile Money, les reçus PDF officiels avec QR code, les bulletins et notes, le scanner anti-fraude, les RH, la sécurité campus, la bibliothèque, le transport, l’internat et les portails dédiés.',
    keywords: 'about, services, features, platform, bilingual, krr global, modules',
    escalation_contact: '',
    sort_order: 1,
  },
  {
    category: 'onboarding',
    slug: 'school-registration-guide',
    title_en: 'How to Register & Onboard a School',
    title_fr: 'Comment inscrire un établissement',
    content_en:
      'To register a school on KRR GLOBAL: (1) Open the public portal and select "Onboard a School". (2) Enter school details, country, city, and education system. (3) Provide administrator contact details. (4) Select an active subscription package. (5) Upload required verification documents if requested. (6) Transfer via the platform MTN Mobile Money or Orange Money instructions and upload your transaction reference and proof screenshot. (7) Track review status until a Platform Super Administrator verifies your transfer and activates your campus.',
    content_fr:
      'Pour inscrire un établissement sur KRR GLOBAL : (1) Ouvrez le portail public et cliquez sur « Inscrire une école ». (2) Renseignez les informations de l’établissement et le système éducatif. (3) Saisissez les coordonnées de l’administrateur. (4) Choisissez un forfait d’abonnement. (5) Ajoutez les documents justificatifs demandés. (6) Effectuez le paiement MTN MoMo ou Orange Money selon les instructions officielles et déposez la référence et la capture. (7) Suivez le statut jusqu’à la validation par le Super Administrateur.',
    keywords: 'register, onboard, school registration, activation, new school, signup',
    escalation_contact: '',
    sort_order: 2,
  },
  {
    category: 'payments',
    slug: 'mobile-money-payment-guide',
    title_en: 'Accepted Payment Methods & Proof Verification',
    title_fr: 'Moyens de paiement acceptés et vérification',
    content_en:
      'School onboarding, subscription renewals, and parent tuition payments use configured MTN Mobile Money or Orange Money accounts displayed inside the authorized portal. Every payment requires submitting your transaction reference ID and proof screenshot where requested. Payments are never marked confirmed automatically by WhatsApp—an authorized Bursar or Platform Super Administrator verifies the transfer against the receiving wallet statement before issuing an official QR-verified receipt.',
    content_fr:
      'Les paiements d’inscription, de renouvellement et de scolarité utilisent les comptes MTN Mobile Money ou Orange Money configurés dans le portail autorisé. Vous devez soumettre la référence de transaction et la capture justificative. WhatsApp ne confirme jamais un paiement automatiquement : l’économe ou le Super Administrateur vérifie le transfert avant d’émettre le reçu officiel avec QR code.',
    keywords: 'payment, momo, mtn, orange money, mobile money, proof, transaction, subscription',
    escalation_contact: '',
    sort_order: 3,
  },
  {
    category: 'access',
    slug: 'dashboard-access-and-password-recovery',
    title_en: 'Accessing Your Dashboard & Password Recovery',
    title_fr: 'Accéder à votre portail et récupérer votre mot de passe',
    content_en:
      'Open the official KRR GLOBAL portal, click Sign In, and use your verified institutional email and password. If you forgot your password, use the password recovery link on the login screen (or ask your school administrator to issue an activation/reset link). For security, KRR GLOBAL staff and this assistant will never ask for your password over WhatsApp.',
    content_fr:
      'Ouvrez le portail officiel KRR GLOBAL, cliquez sur Connexion et utilisez votre email institutionnel vérifié. En cas d’oubli, utilisez le lien de réinitialisation sur la page de connexion ou demandez à votre administrateur scolaire. Pour votre sécurité, aucun agent ni cet assistant ne vous demandera jamais votre mot de passe sur WhatsApp.',
    keywords: 'login, sign in, dashboard, password, forgot password, reset, activate account',
    escalation_contact: '',
    sort_order: 4,
  },
  {
    category: 'parents',
    slug: 'parent-registration-and-receipts',
    title_en: 'Parent Account Setup & Downloading Receipts',
    title_fr: 'Compte parent et téléchargement des reçus',
    content_en:
      'Parents can open "Parent Account" from the official portal sign-in page, enter their contact details, and request to link their child using the student registration number. Once verified by the school, parents can view invoices, submit Mobile Money payment proofs, and download official QR-verified PDF receipts directly from the Parent Dashboard. Anyone can verify a receipt or report card authenticity on the public Verify page.',
    content_fr:
      'Les parents peuvent cliquer sur « Compte parent » depuis la page de connexion, créer leur accès et demander le rattachement de leur enfant via son matricule. Une fois validé par l’école, vous pouvez consulter les factures, envoyer les preuves Mobile Money et télécharger les reçus PDF officiels avec QR code depuis le tableau de bord parent.',
    keywords: 'parent, child link, receipt, download receipt, verify receipt, invoice, student',
    escalation_contact: '',
    sort_order: 5,
  },
  {
    category: 'academics',
    slug: 'report-card-submission-and-scanning',
    title_en: 'Report Card Submission & Verification Scanner',
    title_fr: 'Soumission des bulletins et scanner de vérification',
    content_en:
      'Teachers submit subject marks through the Teacher Portal; Principals, Vice Principals, or Examination Officers review and approve terms before official report cards are generated. During admissions or audits, authorized staff can open the Report Card Scanner in the Admin Dashboard to scan a QR code using the camera, upload a photo/screenshot, or upload a PDF/image for verification. Official report card authenticity is verified against institutional records.',
    content_fr:
      'Les enseignants saisissent les notes dans leur portail ; la direction ou le responsable des examens vérifie et valide avant la génération des bulletins. Le scanner de bulletins du tableau de bord administrateur permet de vérifier un QR code via la caméra, une photo/capture ou un PDF/image.',
    keywords: 'report card, bulletin, scanner, qr, marks, grades, submit report card, exam',
    escalation_contact: '',
    sort_order: 6,
  },
  {
    category: 'support',
    slug: 'contact-and-escalation',
    title_en: 'Contacting School Administration & Human Support',
    title_fr: 'Contacter l’administration et l’assistance humaine',
    content_en:
      'For student-specific records, fee disputes, payment verification delays, or account lockouts, please contact your school administration via the contact details shown on your school microsite or ask here to escalate to a human administrator. Reply STOP (or ARRET in French) anytime if you wish to unsubscribe from automated WhatsApp notifications.',
    content_fr:
      'Pour les dossiers individuels d’élèves, litiges de frais, vérifications de paiement ou blocages de compte, contactez votre administration scolaire ou demandez à parler à un administrateur humain. Répondez ARRET (ou STOP) à tout moment pour ne plus recevoir de notifications WhatsApp automatisées.',
    keywords: 'contact, support, human, agent, help, escalate, admin, stop, unsubscribe',
    escalation_contact: 'Portal Contact Page / School Administration',
    sort_order: 7,
  },
];
