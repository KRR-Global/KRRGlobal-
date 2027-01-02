import { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileText,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
  Users,
  Video,
  XCircle,
} from 'lucide-react';
import { apiJson, fetchAuthenticatedBlob, resolveApiUrl } from '../../api';
import { DEFAULT_SAAS_SETTINGS } from '../../defaults/publicCatalogDefaults';
import { formatMoney, Lang } from '../../i18n';
import type {
  AuthPortalSettings,
  EditorialGuideItem,
  PlatformCurrency,
  PwaPlatformSettings,
  RegistrationPolicySettings,
  SaasPaymentSubmission,
  SaasSchoolApplication,
  SaasSubscriptionPlan,
  School,
  SubscriptionNotificationLog,
} from '../../types';
import {
  isDefaultSupportEmail,
  isPlaceholderMomoNumber,
  isPlaceholderSupportPhone,
  isValidAdSensePublisherId,
} from '../../utils/contactHelpers';
import { DeveloperApiAdminPanel } from './DeveloperApiAdminPanel';
import { EducationLevelsConfigPanel } from './EducationLevelsConfigPanel';
import { SuperAdminWhatsappPanel } from './SuperAdminWhatsappPanel';
import { VirtualClassroomAdminPanel } from '../virtual-classroom/VirtualClassroomAdminPanel';

interface SaasPlatformPanelProps {
  lang: Lang;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onRefreshSchools: () => Promise<void> | void;
}

type ControlSubTab = 'applications' | 'schools' | 'plans' | 'education_levels' | 'inquiries' | 'settings' | 'website_seo' | 'developer_api' | 'whatsapp_ai' | 'virtual_classroom';

const ALL_MODULE_KEYS: Array<{ key: string; label: string }> = [
  { key: 'admissions', label: 'Online Admissions & OCR' },
  { key: 'fees', label: 'School Fees & Mobile Money' },
  { key: 'academics', label: 'Academics, Grades & Transcripts' },
  { key: 'report_cards', label: 'Report Cards & Fraud Scanner' },
  { key: 'attendance', label: 'Attendance Tracking' },
  { key: 'timetable', label: 'Timetable & Events' },
  { key: 'hr', label: 'HR, Staff & Leave' },
  { key: 'messaging', label: 'Parent-School Messaging' },
  { key: 'library', label: 'Library & Loans' },
  { key: 'resources', label: 'Digital Resources' },
  { key: 'transport', label: 'Transport Routes' },
  { key: 'boarding', label: 'Boarding & Dormitories' },
  { key: 'public_website', label: 'School Public Microsite' },
];

const SECTION_KEYS: Array<{ key: string; label: string }> = [
  { key: 'overview', label: 'Platform Overview' },
  { key: 'features', label: 'Core Modules & Features' },
  { key: 'benefits', label: 'Who It Serves (Benefits)' },
  { key: 'pricing', label: 'Subscription Plans & Pricing' },
  { key: 'onboarding', label: '7-Step Onboarding Flow' },
  { key: 'payment_guide', label: 'Mobile Money Payment Guide' },
  { key: 'faq', label: 'Frequently Asked Questions' },
  { key: 'contact', label: 'Contact & Support Section' },
  { key: 'verify', label: 'Receipt / Report Card Verification' },
  { key: 'guides', label: 'Guides & Editorial Resources (SEO/AdSense)' },
  { key: 'schools_directory', label: 'Active Partner Schools Directory' },
];

const REGISTRATION_FIELD_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'schoolName', label: 'School Name' },
  { key: 'schoolType', label: 'School Type / System' },
  { key: 'country', label: 'Country' },
  { key: 'city', label: 'City / Town' },
  { key: 'schoolPhone', label: 'School Phone' },
  { key: 'adminFullName', label: 'Admin Full Name' },
  { key: 'adminEmail', label: 'Admin Email' },
  { key: 'adminPhone', label: 'Admin Phone' },
];

const REGISTRATION_DOC_OPTIONS: Array<{ key: string; label: string }> = [
  { key: 'AUTHORIZATION_LETTER', label: 'Ministry Authorization Letter' },
  { key: 'TAX_CERTIFICATE', label: 'Tax / Registration Certificate' },
  { key: 'ID_CARD', label: 'Administrator ID Card' },
];

interface SaasSettingsForm {
  platform_name: string;
  platform_tagline_en: string;
  platform_tagline_fr: string;
  company_legal_name: string;
  support_email: string;
  support_phone: string;
  company_address: string;
  registration_enabled: boolean;
  default_currency: string;
  default_duration_days: number;
  auto_expire_enabled: boolean;
  default_grace_days: number;
  trial_policy_note: string;
  upgrade_policy_note: string;
  mtn_momo_enabled: boolean;
  mtn_momo_number: string;
  mtn_momo_account_name: string;
  mtn_momo_instructions: string;
  orange_money_enabled: boolean;
  orange_money_number: string;
  orange_money_account_name: string;
  orange_money_instructions: string;
  accepted_currencies: string[];
  require_proof_upload: boolean;
  require_transaction_ref: boolean;
  payment_alert_email: string;
  required_fields: string[];
  required_docs: string[];
  require_admin_approval: boolean;
  email_app_submitted_tpl: string;
  email_more_info_tpl: string;
  email_rejected_tpl: string;
  email_activated_tpl: string;
  expiry_reminder_days_csv: string;
  expiry_email_subject_en: string;
  expiry_email_subject_fr: string;
  expiry_email_tpl_en: string;
  expiry_email_tpl_fr: string;
  platform_initialized: boolean;
  auth_portal_settings: AuthPortalSettings;
  registration_settings: RegistrationPolicySettings;
  hero_headline_en: string;
  hero_headline_fr: string;
  hero_subheadline_en: string;
  hero_subheadline_fr: string;
  overview_title_en: string;
  overview_title_fr: string;
  overview_body_en: string;
  overview_body_fr: string;
  features: Array<{ title_en: string; title_fr: string; desc_en: string; desc_fr: string }>;
  benefits: Array<{ role_en: string; role_fr: string; points_en: string[]; points_fr: string[] }>;
  onboarding_steps: Array<{ step: string; title_en: string; title_fr: string; desc_en: string; desc_fr: string }>;
  payment_explanation_en: string;
  payment_explanation_fr: string;
  faqs: Array<{ q_en: string; q_fr: string; a_en: string; a_fr: string }>;
  visible_sections: Record<string, boolean>;
  about_content_en: string;
  about_content_fr: string;
  privacy_policy_en: string;
  privacy_policy_fr: string;
  terms_content_en: string;
  terms_content_fr: string;
  payment_policy_en: string;
  payment_policy_fr: string;
  cookie_notice_en: string;
  cookie_notice_fr: string;
  cookie_consent_enabled: boolean;
  seo_title: string;
  seo_meta_description: string;
  seo_keywords: string;
  canonical_base_url: string;
  og_title: string;
  og_description: string;
  og_image_url: string;
  robots_directive: string;
  sitemap_enabled: boolean;
  adsense_publisher_id: string;
  adsense_enabled: boolean;
  footer_copyright: string;
  pwa_settings: PwaPlatformSettings;
  editorial_guides: EditorialGuideItem[];
}

interface PlanFormState {
  id: number | null;
  code: string;
  name_en: string;
  name_fr: string;
  description_en: string;
  description_fr: string;
  billing_period: 'MONTHLY' | 'TERMLY' | 'ANNUAL' | 'CUSTOM';
  duration_days: number;
  price: number;
  currency: string;
  max_students: number;
  max_staff: number;
  storage_limit_mb: number;
  allowed_modules: Record<string, boolean>;
  featuresText: string;
  trial_enabled: boolean;
  trial_days: number;
  grace_period_days: number;
  expired_mode: 'READ_ONLY' | 'SUSPENDED';
  allow_upgrade: boolean;
  allow_downgrade: boolean;
  is_featured: boolean;
  is_active: boolean;
  sort_order: number;
  syncActiveSubscriptions: boolean;
}

const emptyPlanForm = (): PlanFormState => ({
  id: null,
  code: '',
  name_en: '',
  name_fr: '',
  description_en: '',
  description_fr: '',
  billing_period: 'ANNUAL',
  duration_days: 365,
  price: 150000,
  currency: 'XAF',
  max_students: 500,
  max_staff: 40,
  storage_limit_mb: 2048,
  allowed_modules: Object.fromEntries(ALL_MODULE_KEYS.map((m) => [m.key, true])),
  featuresText: 'Online Admissions & OCR\nSchool Fees & Mobile Money Verification\nOfficial PDF Receipts & Report Cards',
  trial_enabled: false,
  trial_days: 14,
  grace_period_days: 7,
  expired_mode: 'READ_ONLY',
  allow_upgrade: true,
  allow_downgrade: true,
  is_featured: false,
  is_active: true,
  sort_order: 20,
  syncActiveSubscriptions: true,
});

export function SaasPlatformPanel({ lang, onNotify, onRefreshSchools }: SaasPlatformPanelProps) {
  const ALLOWED_SAAS_SUBTABS: ControlSubTab[] = [
    'applications',
    'schools',
    'plans',
    'inquiries',
    'settings',
    'website_seo',
    'developer_api',
    'whatsapp_ai',
    'virtual_classroom',
  ];
  const [subTab, setSubTab] = useState<ControlSubTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('krr_saas_subtab') as ControlSubTab | null;
      if (saved && ALLOWED_SAAS_SUBTABS.includes(saved)) {
        return saved;
      }
    } catch {
      // ignore storage access issues
    }
    return 'applications';
  });

  useEffect(() => {
    try {
      window.sessionStorage.setItem('krr_saas_subtab', subTab);
    } catch {
      // ignore storage access issues
    }
  }, [subTab]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [overview, setOverview] = useState<{
    schoolsTotal: number;
    activeSchools: number;
    expiredSchools: number;
    suspendedSchools: number;
    pendingApps: number;
    pendingProofs: number;
    totalSaasRevenue: number;
  } | null>(null);

  const [applications, setApplications] = useState<SaasSchoolApplication[]>([]);
  const [renewalPayments, setRenewalPayments] = useState<SaasPaymentSubmission[]>([]);
  const [appStatusFilter, setAppStatusFilter] = useState('');
  const [confirmedAmounts, setConfirmedAmounts] = useState<Record<number, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [renewalAmounts, setRenewalAmounts] = useState<Record<number, string>>({});
  const [renewalNotes, setRenewalNotes] = useState<Record<number, string>>({});

  const [proofViewer, setProofViewer] = useState<{ url: string; mime: string; title: string } | null>(null);

  const [schools, setSchools] = useState<School[]>([]);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [selectedPlanBySchool, setSelectedPlanBySchool] = useState<Record<number, string>>({});
  const [extendDaysBySchool, setExtendDaysBySchool] = useState<Record<number, string>>({});
  const [historyDrawer, setHistoryDrawer] = useState<{
    schoolName: string;
    effectiveStatus: string;
    history: Array<Record<string, unknown>>;
  } | null>(null);

  const [plans, setPlans] = useState<SaasSubscriptionPlan[]>([]);
  const [planForm, setPlanForm] = useState<PlanFormState | null>(null);
  const [inquiries, setInquiries] = useState<
    Array<{
      id: number;
      reference_code: string;
      inquiry_type: string;
      full_name: string;
      email: string;
      phone: string;
      school_name: string;
      subject: string;
      message: string;
      status: string;
      admin_notes: string;
      created_at: string;
    }>
  >([]);
  const [inquiryNotes, setInquiryNotes] = useState<Record<number, string>>({});

  const [settingsForm, setSettingsForm] = useState<SaasSettingsForm | null>(null);
  const [currenciesInput, setCurrenciesInput] = useState('XAF');
  const [allowedSuperAdminEmails, setAllowedSuperAdminEmails] = useState<string[]>([]);
  const [superAdmins, setSuperAdmins] = useState<
    Array<{ id: number; full_name: string; email: string; phone: string; is_active: number; created_at: string }>
  >([]);
  const [superAdminForm, setSuperAdminForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
  });
  const [allowlistEntries, setAllowlistEntries] = useState<
    Array<{
      id: number;
      email: string;
      full_name: string;
      is_active: number;
      email_verified: number;
      last_login_at: string | null;
      account_last_login_at?: string | null;
      user_id?: number | null;
      account_active?: number | null;
    }>
  >([]);
  const [allowlistAudit, setAllowlistAudit] = useState<
    Array<{ id: number; action: string; entity_id: string | number; details_json: string; created_at: string }>
  >([]);
  const [reauthPassword, setReauthPassword] = useState('');
  const [newAllowlistForm, setNewAllowlistForm] = useState({
    email: '',
    fullName: '',
  });
  const [editingAllowlistId, setEditingAllowlistId] = useState<number | null>(null);
  const [editingAllowlistForm, setEditingAllowlistForm] = useState({ email: '', fullName: '' });
  const [initBusy, setInitBusy] = useState(false);
  const [platformCurrencies, setPlatformCurrencies] = useState<PlatformCurrency[]>([]);
  const [newCurrencyForm, setNewCurrencyForm] = useState({
    code: '',
    nameEn: '',
    nameFr: '',
    symbol: '',
    decimalPrecision: 2,
    locale: 'en-US',
    isDefault: false,
  });
  const [schoolCurrencyPerms, setSchoolCurrencyPerms] = useState<
    Record<number, { allowedCurrencies: string; multiCurrencyEnabled: boolean; defaultCurrency: string }>
  >({});
  const [subNotifications, setSubNotifications] = useState<SubscriptionNotificationLog[]>([]);
  const [runningReminders, setRunningReminders] = useState(false);

  const [smtpForm, setSmtpForm] = useState({
    smtp_host_override: '',
    smtp_port_override: 587,
    smtp_secure_override: 0,
    smtp_user_override: '',
    smtp_pass_masked: '',
    smtp_pass_configured: false,
    smtp_from_override: '',
    smtp_sender_name: 'KRR GLOBAL',
  });
  const [smtpPassInput, setSmtpPassInput] = useState('');
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpTestEmail, setSmtpTestEmail] = useState('');
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const [activationTempPasswords, setActivationTempPasswords] = useState<Record<number, string>>({});
  const [tempPwModal, setTempPwModal] = useState<{
    mode: 'application' | 'school_user';
    title: string;
    subtitle: string;
    appId?: number;
    schoolId?: number;
    userId?: number;
    customPassword: string;
    issued: {
      email: string;
      fullName: string;
      role: string;
      tempPassword: string;
      pendingActivation?: boolean;
      sessionsRevoked?: number;
    } | null;
  } | null>(null);
  const [tempPwBusy, setTempPwBusy] = useState(false);
  const [copiedTempPw, setCopiedTempPw] = useState(false);
  const [schoolAccountsModal, setSchoolAccountsModal] = useState<{
    school: School;
    roleFilter: 'all' | 'parent' | 'admins' | 'staff';
    search: string;
    loading: boolean;
    accounts: Array<{
      id: number;
      full_name: string;
      email: string;
      username: string;
      phone: string;
      role: string;
      portal_key: string;
      is_active: number;
      must_change_password: number;
      last_login_at: string | null;
    }>;
  } | null>(null);
  const [replyModal, setReplyModal] = useState<{
    inquiryId: number;
    email: string;
    fullName: string;
    referenceCode: string;
    subject: string;
    message: string;
    markResolved: boolean;
  } | null>(null);

  async function loadAll(filterStatus = appStatusFilter) {
    setLoading(true);
    try {
      const [ov, appRes, plansRes, schoolsRes, setRes, saRes, allowRes, inqRes, curRes, subNotifRes, infraRes] = await Promise.all([
        apiJson<NonNullable<typeof overview>>('/api/saas/overview'),
        apiJson<{ applications: SaasSchoolApplication[]; renewalPayments: SaasPaymentSubmission[] }>(
          `/api/saas/applications${filterStatus ? `?status=${encodeURIComponent(filterStatus)}` : ''}`
        ),
        apiJson<{ plans: SaasSubscriptionPlan[] }>('/api/saas/plans'),
        apiJson<{ schools: School[] }>('/api/schools'),
        apiJson<{ settings: Record<string, unknown> }>('/api/saas/settings'),
        apiJson<{
          allowedEmails: string[];
          superAdmins: Array<{
            id: number;
            full_name: string;
            email: string;
            phone: string;
            is_active: number;
            created_at: string;
          }>;
        }>('/api/saas/super-admins'),
        apiJson<{
          allowlist: typeof allowlistEntries;
          auditEvents: typeof allowlistAudit;
        }>('/api/saas/super-admin-allowlist').catch(() => ({ allowlist: [], auditEvents: [] })),
        apiJson<{ inquiries: typeof inquiries }>('/api/saas/inquiries'),
        apiJson<{ currencies: PlatformCurrency[] }>('/api/platform/currencies?includeInactive=1').catch(() => ({
          currencies: [],
        })),
        apiJson<{ notifications: SubscriptionNotificationLog[] }>('/api/saas/subscription-notifications').catch(() => ({
          notifications: [],
        })),
        apiJson<{ settings: Record<string, unknown> }>('/api/infrastructure/settings').catch(() => ({
          settings: {} as Record<string, unknown>,
        })),
      ]);

      const infraRaw = infraRes.settings || {};
      setSmtpForm({
        smtp_host_override: String(infraRaw.smtp_host_override ?? ''),
        smtp_port_override: Number(infraRaw.smtp_port_override ?? 587),
        smtp_secure_override: Number(infraRaw.smtp_secure_override ?? 0),
        smtp_user_override: String(infraRaw.smtp_user_override ?? ''),
        smtp_pass_masked: String(infraRaw.smtp_pass_masked ?? ''),
        smtp_pass_configured: Boolean(infraRaw.smtp_pass_configured),
        smtp_from_override: String(infraRaw.smtp_from_override ?? ''),
        smtp_sender_name: String(infraRaw.smtp_sender_name ?? 'KRR GLOBAL'),
      });

      setOverview(ov);
      setApplications(appRes.applications);
      setRenewalPayments(appRes.renewalPayments);
      setPlans(plansRes.plans);
      setSchools(schoolsRes.schools);
      setPlatformCurrencies(curRes.currencies || []);
      setSubNotifications(subNotifRes.notifications || []);
      setInquiries(inqRes.inquiries || []);
      setAllowedSuperAdminEmails(saRes.allowedEmails || []);
      setSuperAdmins(saRes.superAdmins || []);
      setAllowlistEntries(allowRes.allowlist || []);
      setAllowlistAudit(allowRes.auditEvents || []);
      setSuperAdminForm((prev) => {
        if (prev.email) return prev;
        const claimed = new Set((saRes.superAdmins || []).map((u) => u.email.toLowerCase()));
        const nextAllowed = (saRes.allowedEmails || []).find((e) => !claimed.has(e.toLowerCase())) || (saRes.allowedEmails || [])[0] || '';
        return { ...prev, email: nextAllowed };
      });

      const raw = setRes.settings;
      const acceptedCurrencies = Array.isArray(raw.accepted_currencies)
        ? (raw.accepted_currencies as string[])
        : ['XAF'];
      setCurrenciesInput(acceptedCurrencies.join(', '));

      setSettingsForm({
        platform_name: String(raw.platform_name ?? 'KRR GLOBAL'),
        platform_tagline_en: String(raw.platform_tagline_en ?? ''),
        platform_tagline_fr: String(raw.platform_tagline_fr ?? ''),
        company_legal_name: String(raw.company_legal_name ?? ''),
        support_email: String(raw.support_email ?? ''),
        support_phone: String(raw.support_phone ?? ''),
        company_address: String(raw.company_address ?? ''),
        registration_enabled: Boolean(raw.registration_enabled),
        default_currency: String(raw.default_currency ?? 'XAF'),
        default_duration_days: Number(raw.default_duration_days ?? 365),
        auto_expire_enabled: Boolean(raw.auto_expire_enabled),
        default_grace_days: Number(raw.default_grace_days ?? 7),
        trial_policy_note: String(raw.trial_policy_note ?? ''),
        upgrade_policy_note: String(raw.upgrade_policy_note ?? ''),
        mtn_momo_enabled: Boolean(raw.mtn_momo_enabled),
        mtn_momo_number: String(raw.mtn_momo_number ?? ''),
        mtn_momo_account_name: String(raw.mtn_momo_account_name ?? ''),
        mtn_momo_instructions: String(raw.mtn_momo_instructions ?? ''),
        orange_money_enabled: Boolean(raw.orange_money_enabled),
        orange_money_number: String(raw.orange_money_number ?? ''),
        orange_money_account_name: String(raw.orange_money_account_name ?? ''),
        orange_money_instructions: String(raw.orange_money_instructions ?? ''),
        accepted_currencies: acceptedCurrencies,
        require_proof_upload: Boolean(raw.require_proof_upload),
        require_transaction_ref: Boolean(raw.require_transaction_ref),
        payment_alert_email: String(raw.payment_alert_email ?? ''),
        required_fields: Array.isArray(raw.required_fields) ? (raw.required_fields as string[]) : [],
        required_docs: Array.isArray(raw.required_docs) ? (raw.required_docs as string[]) : [],
        require_admin_approval: Boolean(raw.require_admin_approval),
        email_app_submitted_tpl: String(raw.email_app_submitted_tpl ?? ''),
        email_more_info_tpl: String(raw.email_more_info_tpl ?? ''),
        email_rejected_tpl: String(raw.email_rejected_tpl ?? ''),
        email_activated_tpl: String(raw.email_activated_tpl ?? ''),
        expiry_reminder_days_csv: Array.isArray(raw.expiry_reminder_days)
          ? (raw.expiry_reminder_days as number[]).join(', ')
          : '14, 7, 3, 1, 0, -3',
        expiry_email_subject_en: String(raw.expiry_email_subject_en ?? ''),
        expiry_email_subject_fr: String(raw.expiry_email_subject_fr ?? ''),
        expiry_email_tpl_en: String(raw.expiry_email_tpl_en ?? ''),
        expiry_email_tpl_fr: String(raw.expiry_email_tpl_fr ?? ''),
        platform_initialized: Boolean(raw.platform_initialized),
        auth_portal_settings: {
          portal_title: String((raw.auth_portal_settings as Record<string, unknown> | undefined)?.portal_title ?? 'KRR GLOBAL Institutional Portal'),
          welcome_headline_en: String((raw.auth_portal_settings as Record<string, unknown> | undefined)?.welcome_headline_en ?? ''),
          welcome_headline_fr: String((raw.auth_portal_settings as Record<string, unknown> | undefined)?.welcome_headline_fr ?? ''),
          welcome_subtitle_en: String((raw.auth_portal_settings as Record<string, unknown> | undefined)?.welcome_subtitle_en ?? ''),
          welcome_subtitle_fr: String((raw.auth_portal_settings as Record<string, unknown> | undefined)?.welcome_subtitle_fr ?? ''),
          support_notice: String((raw.auth_portal_settings as Record<string, unknown> | undefined)?.support_notice ?? ''),
          show_duty_post_cards: (raw.auth_portal_settings as Record<string, unknown> | undefined)?.show_duty_post_cards !== false,
          allow_username_login: (raw.auth_portal_settings as Record<string, unknown> | undefined)?.allow_username_login !== false,
        },
        registration_settings: {
          parent_registration_enabled: Boolean((raw.registration_settings as Record<string, unknown> | undefined)?.parent_registration_enabled ?? true),
          parent_require_email_verification: Boolean((raw.registration_settings as Record<string, unknown> | undefined)?.parent_require_email_verification ?? false),
          parent_require_approval: Boolean((raw.registration_settings as Record<string, unknown> | undefined)?.parent_require_approval ?? false),
          parent_link_requires_approval: (raw.registration_settings as Record<string, unknown> | undefined)?.parent_link_requires_approval !== false,
          allow_direct_student_portal_reg: Boolean((raw.registration_settings as Record<string, unknown> | undefined)?.allow_direct_student_portal_reg ?? false),
        },
        hero_headline_en: String(raw.hero_headline_en ?? ''),
        hero_headline_fr: String(raw.hero_headline_fr ?? ''),
        hero_subheadline_en: String(raw.hero_subheadline_en ?? ''),
        hero_subheadline_fr: String(raw.hero_subheadline_fr ?? ''),
        overview_title_en: String(raw.overview_title_en ?? ''),
        overview_title_fr: String(raw.overview_title_fr ?? ''),
        overview_body_en: String(raw.overview_body_en ?? ''),
        overview_body_fr: String(raw.overview_body_fr ?? ''),
        features: Array.isArray(raw.features)
          ? (raw.features as SaasSettingsForm['features'])
          : [],
        benefits: Array.isArray(raw.benefits)
          ? (raw.benefits as SaasSettingsForm['benefits'])
          : [],
        onboarding_steps: Array.isArray(raw.onboarding_steps)
          ? (raw.onboarding_steps as SaasSettingsForm['onboarding_steps'])
          : [],
        payment_explanation_en: String(raw.payment_explanation_en ?? ''),
        payment_explanation_fr: String(raw.payment_explanation_fr ?? ''),
        faqs: Array.isArray(raw.faqs) ? (raw.faqs as SaasSettingsForm['faqs']) : [],
        visible_sections:
          raw.visible_sections && typeof raw.visible_sections === 'object'
            ? (raw.visible_sections as Record<string, boolean>)
            : {},
        about_content_en: String(raw.about_content_en ?? ''),
        about_content_fr: String(raw.about_content_fr ?? ''),
        privacy_policy_en: String(raw.privacy_policy_en ?? ''),
        privacy_policy_fr: String(raw.privacy_policy_fr ?? ''),
        terms_content_en: String(raw.terms_content_en ?? ''),
        terms_content_fr: String(raw.terms_content_fr ?? ''),
        payment_policy_en: String(raw.payment_policy_en ?? ''),
        payment_policy_fr: String(raw.payment_policy_fr ?? ''),
        cookie_notice_en: String(raw.cookie_notice_en ?? ''),
        cookie_notice_fr: String(raw.cookie_notice_fr ?? ''),
        cookie_consent_enabled: Boolean(raw.cookie_consent_enabled),
        seo_title: String(raw.seo_title ?? ''),
        seo_meta_description: String(raw.seo_meta_description ?? ''),
        seo_keywords: String(raw.seo_keywords ?? ''),
        canonical_base_url: String(raw.canonical_base_url ?? ''),
        og_title: String(raw.og_title ?? ''),
        og_description: String(raw.og_description ?? ''),
        og_image_url: String(raw.og_image_url ?? ''),
        robots_directive: String(raw.robots_directive ?? 'index, follow'),
        sitemap_enabled: Boolean(raw.sitemap_enabled),
        adsense_publisher_id: String(raw.adsense_publisher_id ?? ''),
        adsense_enabled: Boolean(raw.adsense_enabled),
        footer_copyright: String(raw.footer_copyright ?? ''),
        pwa_settings: {
          ...DEFAULT_SAAS_SETTINGS.pwa_settings!,
          ...(raw.pwa_settings && typeof raw.pwa_settings === 'object'
            ? (raw.pwa_settings as Partial<PwaPlatformSettings>)
            : {}),
        },
        editorial_guides: Array.isArray(raw.editorial_guides)
          ? (raw.editorial_guides as EditorialGuideItem[])
          : [],
      });
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [appStatusFilter]);

  async function inspectProof(submissionId: number, title: string) {
    try {
      const { blobUrl, mimeType } = await fetchAuthenticatedBlob(`/api/saas/payments/${submissionId}/proof`);
      setProofViewer({ url: blobUrl, mime: mimeType, title });
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function inspectAppDoc(appId: number, docId: number, title: string) {
    try {
      const { blobUrl, mimeType } = await fetchAuthenticatedBlob(
        `/api/saas/applications/${appId}/documents/${docId}/download`
      );
      setProofViewer({ url: blobUrl, mime: mimeType, title });
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleVerifyApplication(
    app: SaasSchoolApplication,
    action: 'CONFIRM_ACTIVATE' | 'REJECT' | 'REQUEST_INFO'
  ) {
    setSaving(true);
    try {
      const latestSub = app.paymentSubmissions?.[0];
      const confirmedVal = confirmedAmounts[app.id];
      const optTempPw = (activationTempPasswords[app.id] || '').trim();
      const res = await apiJson<{
        ok: boolean;
        status: string;
        slug?: string;
        tempPassword?: string;
      }>(`/api/saas/applications/${app.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          paymentSubmissionId: latestSub?.id,
          confirmedAmount: confirmedVal ? Number(confirmedVal) : latestSub?.amount_submitted,
          reasonOrNote: reviewNotes[app.id] || '',
          ...(action === 'CONFIRM_ACTIVATE' && optTempPw ? { tempPassword: optTempPw } : {}),
        }),
      });
      onNotify(
        'success',
        action === 'CONFIRM_ACTIVATE'
          ? `${app.school_name} verified and activated! Tenant slug: ${res.slug}.`
          : `Application ${app.application_number} updated to ${res.status}.`
      );
      if (action === 'CONFIRM_ACTIVATE' && res.tempPassword) {
        setActivationTempPasswords((prev) => ({ ...prev, [app.id]: '' }));
        setCopiedTempPw(false);
        setTempPwModal({
          mode: 'application',
          title: `Temporary Password Issued — ${app.school_name}`,
          subtitle: app.admin_email,
          appId: app.id,
          customPassword: '',
          issued: {
            email: app.admin_email,
            fullName: app.admin_full_name,
            role: 'school_owner',
            tempPassword: res.tempPassword,
          },
        });
      }
      await loadAll();
      await onRefreshSchools();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleExportCsv(endpoint: string, filename: string) {
    try {
      const { blobUrl } = await fetchAuthenticatedBlob(endpoint);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
      onNotify('success', `Downloaded ${filename}.`);
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  async function handleSendInquiryReply() {
    if (!replyModal || !replyModal.message.trim()) return;
    setSaving(true);
    try {
      const res = await apiJson<{ emailSent: boolean; smtpStatus: string }>(
        `/api/saas/inquiries/${replyModal.inquiryId}/reply`,
        {
          method: 'POST',
          body: JSON.stringify({
            subject: replyModal.subject,
            message: replyModal.message.trim(),
            markResolved: replyModal.markResolved,
          }),
        }
      );
      onNotify(
        'success',
        res.emailSent
          ? `Reply sent via SMTP to ${replyModal.email}.`
          : `Reply saved (${res.smtpStatus}). Configure SMTP to send emails live.`
      );
      setReplyModal(null);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteInquiry(id: number) {
    setSaving(true);
    try {
      await apiJson(`/api/saas/inquiries/${id}`, { method: 'DELETE' });
      onNotify('success', 'Inquiry deleted.');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function loadSchoolAccounts(
    school: School,
    roleFilter: 'all' | 'parent' | 'admins' | 'staff' = 'all',
    search = ''
  ) {
    setSchoolAccountsModal({ school, roleFilter, search, loading: true, accounts: [] });
    try {
      const qs = new URLSearchParams();
      if (roleFilter !== 'all') qs.set('role', roleFilter);
      if (search.trim()) qs.set('q', search.trim());
      const res = await apiJson<{
        accounts: Array<{
          id: number;
          full_name: string;
          email: string;
          username: string;
          phone: string;
          role: string;
          portal_key: string;
          is_active: number;
          must_change_password: number;
          last_login_at: string | null;
        }>;
      }>(`/api/saas/schools/${school.id}/accounts?${qs.toString()}`);
      setSchoolAccountsModal((prev) =>
        prev && prev.school.id === school.id ? { ...prev, loading: false, accounts: res.accounts || [] } : prev
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
      setSchoolAccountsModal((prev) => (prev ? { ...prev, loading: false } : null));
    }
  }

  async function handleIssueTempPassword(autoGenerate: boolean) {
    if (!tempPwModal) return;
    const custom = tempPwModal.customPassword.trim();
    if (!autoGenerate && custom.length < 8) {
      onNotify('error', 'Temporary password must be at least 8 characters.');
      return;
    }
    setTempPwBusy(true);
    setCopiedTempPw(false);
    try {
      const url =
        tempPwModal.mode === 'application'
          ? `/api/saas/applications/${tempPwModal.appId}/set-temp-password`
          : `/api/saas/schools/${tempPwModal.schoolId}/users/${tempPwModal.userId}/set-temp-password`;
      const res = await apiJson<{
        ok: boolean;
        email: string;
        fullName: string;
        role: string;
        tempPassword: string;
        pendingActivation?: boolean;
        sessionsRevoked?: number;
      }>(url, {
        method: 'POST',
        body: JSON.stringify(autoGenerate ? {} : { tempPassword: custom }),
      });
      setTempPwModal((prev) =>
        prev
          ? {
              ...prev,
              customPassword: '',
              issued: {
                email: res.email,
                fullName: res.fullName,
                role: res.role,
                tempPassword: res.tempPassword,
                pendingActivation: res.pendingActivation,
                sessionsRevoked: res.sessionsRevoked,
              },
            }
          : null
      );
      onNotify('success', `Temporary password issued for ${res.email}. They must change it on login.`);
      await loadAll();
      if (schoolAccountsModal && tempPwModal.schoolId === schoolAccountsModal.school.id) {
        await loadSchoolAccounts(
          schoolAccountsModal.school,
          schoolAccountsModal.roleFilter,
          schoolAccountsModal.search
        );
      }
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setTempPwBusy(false);
    }
  }

  async function handleRenewalAction(sub: SaasPaymentSubmission, approve: boolean) {
    if (!sub.school_id) return;
    setSaving(true);
    try {
      const action = !approve
        ? 'REJECT_RENEWAL'
        : sub.purpose === 'UPGRADE' || sub.purpose === 'DOWNGRADE'
          ? 'CHANGE_PLAN'
          : 'RENEW';
      await apiJson(`/api/saas/schools/${sub.school_id}/subscription-action`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          planId: sub.plan_id,
          paymentSubmissionId: sub.id,
          confirmedAmount: renewalAmounts[sub.id] ? Number(renewalAmounts[sub.id]) : sub.amount_submitted,
          notes: renewalNotes[sub.id] || (approve ? 'Mobile Money renewal proof confirmed.' : 'Proof could not be verified.'),
        }),
      });
      onNotify(
        'success',
        approve
          ? `Renewal/upgrade approved for ${sub.school_name} (${sub.submission_ref}).`
          : `Renewal submission ${sub.submission_ref} rejected.`
      );
      await loadAll();
      await onRefreshSchools();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSchoolAction(
    school: School,
    action: 'ACTIVATE' | 'SUSPEND' | 'RENEW' | 'EXTEND' | 'CHANGE_PLAN' | 'EXPIRE'
  ) {
    setSaving(true);
    try {
      const planIdStr = selectedPlanBySchool[school.id];
      const extDaysStr = extendDaysBySchool[school.id];
      await apiJson(`/api/saas/schools/${school.id}/subscription-action`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          planId: planIdStr ? Number(planIdStr) : undefined,
          extendDays: action === 'EXTEND' ? Number(extDaysStr || 30) : undefined,
          notes: `Super Admin action: ${action}`,
        }),
      });
      onNotify('success', `Updated subscription for ${school.name} (${action}).`);
      await loadAll();
      await onRefreshSchools();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleSchoolInitialization(school: School) {
    const nextInitialized = school.institution_initialized === 0;
    setSaving(true);
    try {
      await apiJson(`/api/saas/schools/${school.id}/initialization`, {
        method: 'PATCH',
        body: JSON.stringify({ institutionInitialized: nextInitialized }),
      });
      onNotify(
        'success',
        nextInitialized
          ? `Portal unlocked for ${school.name}.`
          : `Portal locked for ${school.name}. School users cannot sign in until unlocked.`
      );
      await loadAll();
      await onRefreshSchools();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(school: School) {
    try {
      const res = await apiJson<{ effectiveStatus: string; history: Array<Record<string, unknown>> }>(
        `/api/saas/schools/${school.id}/subscription-history`
      );
      setHistoryDrawer({
        schoolName: school.name,
        effectiveStatus: res.effectiveStatus,
        history: res.history,
      });
    } catch (err) {
      onNotify('error', (err as Error).message);
    }
  }

  function startEditPlan(p: SaasSubscriptionPlan) {
    let mods: Record<string, boolean> = {};
    try {
      mods = p.allowed_modules ?? JSON.parse(p.allowed_modules_json || '{}');
    } catch {
      mods = {};
    }
    let feats: string[] = [];
    try {
      feats = p.features ?? JSON.parse(p.features_json || '[]');
    } catch {
      feats = [];
    }
    setPlanForm({
      id: p.id,
      code: p.code,
      name_en: p.name_en,
      name_fr: p.name_fr,
      description_en: p.description_en,
      description_fr: p.description_fr,
      billing_period: p.billing_period,
      duration_days: p.duration_days,
      price: p.price,
      currency: p.currency,
      max_students: p.max_students,
      max_staff: p.max_staff,
      storage_limit_mb: p.storage_limit_mb,
      allowed_modules: Object.fromEntries(ALL_MODULE_KEYS.map((m) => [m.key, mods[m.key] !== false])),
      featuresText: feats.join('\n'),
      trial_enabled: Boolean(p.trial_enabled),
      trial_days: p.trial_days,
      grace_period_days: p.grace_period_days,
      expired_mode: p.expired_mode === 'SUSPENDED' ? 'SUSPENDED' : 'READ_ONLY',
      allow_upgrade: Boolean(p.allow_upgrade),
      allow_downgrade: Boolean(p.allow_downgrade),
      is_featured: Boolean(p.is_featured),
      is_active: Boolean(p.is_active),
      sort_order: p.sort_order,
      syncActiveSubscriptions: true,
    });
  }

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!planForm) return;
    setSaving(true);
    try {
      const payload = {
        code: planForm.code,
        name_en: planForm.name_en,
        name_fr: planForm.name_fr || planForm.name_en,
        description_en: planForm.description_en,
        description_fr: planForm.description_fr,
        billing_period: planForm.billing_period,
        duration_days: Number(planForm.duration_days),
        price: Number(planForm.price),
        currency: planForm.currency,
        max_students: Number(planForm.max_students),
        max_staff: Number(planForm.max_staff),
        storage_limit_mb: Number(planForm.storage_limit_mb),
        allowed_modules: planForm.allowed_modules,
        features: planForm.featuresText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean),
        trial_enabled: planForm.trial_enabled,
        trial_days: Number(planForm.trial_days),
        grace_period_days: Number(planForm.grace_period_days),
        expired_mode: planForm.expired_mode,
        allow_upgrade: planForm.allow_upgrade,
        allow_downgrade: planForm.allow_downgrade,
        is_featured: planForm.is_featured,
        is_active: planForm.is_active,
        sort_order: Number(planForm.sort_order),
        syncActiveSubscriptions: planForm.syncActiveSubscriptions,
      };

      if (planForm.id) {
        const res = await apiJson<{ plan: unknown; syncedSubscriptions?: number }>(`/api/saas/plans/${planForm.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        const synced = Number(res.syncedSubscriptions ?? 0);
        onNotify(
          'success',
          synced > 0
            ? `Subscription plan "${planForm.name_en}" updated and synced to ${synced} active school subscription(s).`
            : `Subscription plan "${planForm.name_en}" updated.`
        );
      } else {
        await apiJson('/api/saas/plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', `Subscription plan "${planForm.name_en}" created.`);
      }
      setPlanForm(null);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteOrArchivePlan(p: SaasSubscriptionPlan) {
    setSaving(true);
    try {
      const res = await apiJson<{ archived?: boolean; deleted?: boolean; message?: string }>(`/api/saas/plans/${p.id}`, {
        method: 'DELETE',
      });
      onNotify('success', res.message || `Plan "${p.name_en}" ${res.archived ? 'archived' : 'deleted'}.`);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function savePlatformSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settingsForm) return;
    const trimmedPubId = settingsForm.adsense_publisher_id.trim();
    if (trimmedPubId && !isValidAdSensePublisherId(trimmedPubId)) {
      onNotify('error', 'Google AdSense Publisher ID must follow the format ca-pub-XXXXXXXXXXXXXXXX.');
      return;
    }
    const normalizedPubId = /^pub-\d{10,20}$/i.test(trimmedPubId)
      ? `ca-${trimmedPubId.toLowerCase()}`
      : trimmedPubId;
    setSaving(true);
    try {
      const accepted_currencies = currenciesInput
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean);
      const parsedOffsets = settingsForm.expiry_reminder_days_csv
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isFinite(n));
      const { expiry_reminder_days_csv: _discardCsv, ...settingsPayload } = settingsForm;
      await apiJson('/api/saas/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...settingsPayload,
          adsense_publisher_id: normalizedPubId,
          accepted_currencies: accepted_currencies.length > 0 ? accepted_currencies : ['XAF'],
          expiry_reminder_days: parsedOffsets.length > 0 ? parsedOffsets : [14, 7, 3, 1, 0, -3],
        }),
      });
      onNotify('success', 'Platform SaaS, Mobile Money, onboarding, expiry reminder, and SEO settings saved.');
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function saveSmtpSettings(clearPassword = false) {
    setSmtpSaving(true);
    setSmtpTestResult(null);
    try {
      const res = await apiJson<{ settings: Record<string, unknown> }>('/api/infrastructure/settings', {
        method: 'PUT',
        body: JSON.stringify({
          smtp_host_override: smtpForm.smtp_host_override.trim(),
          smtp_port_override: Math.max(1, Math.min(65535, Number(smtpForm.smtp_port_override) || 587)),
          smtp_secure_override: smtpForm.smtp_secure_override === 1,
          smtp_user_override: smtpForm.smtp_user_override.trim(),
          smtp_pass_override: clearPassword ? undefined : smtpPassInput.trim() || undefined,
          clearSmtpPassword: clearPassword,
          smtp_from_override: smtpForm.smtp_from_override.trim(),
          smtp_sender_name: smtpForm.smtp_sender_name.trim() || 'KRR GLOBAL',
        }),
      });
      const s = res.settings || {};
      setSmtpForm({
        smtp_host_override: String(s.smtp_host_override ?? ''),
        smtp_port_override: Number(s.smtp_port_override ?? 587),
        smtp_secure_override: Number(s.smtp_secure_override ?? 0),
        smtp_user_override: String(s.smtp_user_override ?? ''),
        smtp_pass_masked: String(s.smtp_pass_masked ?? ''),
        smtp_pass_configured: Boolean(s.smtp_pass_configured),
        smtp_from_override: String(s.smtp_from_override ?? ''),
        smtp_sender_name: String(s.smtp_sender_name ?? 'KRR GLOBAL'),
      });
      setSmtpPassInput('');
      onNotify(
        'success',
        clearPassword
          ? 'Stored SMTP password cleared.'
          : 'Encrypted SMTP settings saved. The public contact form uses these credentials exclusively.'
      );
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSmtpSaving(false);
    }
  }

  async function handleTestSmtpConnection() {
    setSmtpTesting(true);
    setSmtpTestResult(null);
    try {
      const res = await apiJson<{
        verify: { status: string; detail: string; source?: string };
        send: { sent: boolean; status: string; detail: string } | null;
      }>('/api/infrastructure/email/test', {
        method: 'POST',
        body: JSON.stringify({ to: smtpTestEmail.trim() || undefined }),
      });
      if (res.verify.status === 'OPERATIONAL') {
        const msg = res.send
          ? res.send.sent
            ? `SMTP connected (${res.verify.detail}) and test email sent to ${smtpTestEmail.trim()}.`
            : `SMTP connected, but test email failed: ${res.send.detail}`
          : `SMTP connection verified (${res.verify.detail}).`;
        setSmtpTestResult({ ok: !res.send || res.send.sent, message: msg });
      } else {
        setSmtpTestResult({ ok: false, message: `SMTP verification failed: ${res.verify.detail}` });
      }
    } catch (err) {
      setSmtpTestResult({ ok: false, message: (err as Error).message });
    } finally {
      setSmtpTesting(false);
    }
  }

  async function runExpiryRemindersNow() {
    setRunningReminders(true);
    try {
      const res = await apiJson<{
        ok: boolean;
        summary: { evaluated: number; sent: number; queued: number; retried: number; skipped: number };
      }>('/api/saas/subscription-notifications/run', { method: 'POST' });
      const s = res.summary;
      onNotify(
        'success',
        `Expiry reminder pass finished: ${s.evaluated} evaluated, ${s.sent} sent, ${s.queued} queued/awaiting SMTP, ${s.retried} retried.`
      );
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setRunningReminders(false);
    }
  }

  async function provisionSuperAdmin(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiJson<{ id: number; email: string }>('/api/saas/super-admins', {
        method: 'POST',
        body: JSON.stringify(superAdminForm),
      });
      onNotify('success', `Authorized Super Admin account activated for ${res.email}.`);
      setSuperAdminForm({ fullName: '', email: '', phone: '', password: '' });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleInitializePlatform(initialized = true, initializeAllSchools = true) {
    setInitBusy(true);
    try {
      await apiJson('/api/saas/initialize-platform', {
        method: 'POST',
        body: JSON.stringify({ initialized, initializeAllSchools }),
      });
      onNotify(
        'success',
        initialized
          ? 'Platform initialized and all authorized institutional portals are now open for sign-in.'
          : 'Platform portals locked for maintenance. Only Super Administrators may sign in.'
      );
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setInitBusy(false);
    }
  }

  async function handleAddAllowlistEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!reauthPassword) {
      onNotify('error', 'Enter your current Super Admin password to authorize allowlist changes.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiJson<{ email: string; verificationSent: boolean }>('/api/saas/super-admin-allowlist', {
        method: 'POST',
        body: JSON.stringify({
          email: newAllowlistForm.email,
          fullName: newAllowlistForm.fullName,
          currentPassword: reauthPassword,
        }),
      });
      onNotify(
        'success',
        `Added ${res.email} to the Super Admin allowlist.${res.verificationSent ? ' Email verification link dispatched.' : ''}`
      );
      setNewAllowlistForm({ email: '', fullName: '' });
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateAllowlist(id: number, payload: Record<string, unknown>, label: string) {
    if (!reauthPassword) {
      onNotify('error', 'Enter your current Super Admin password in the re-authentication box first.');
      return;
    }
    setSaving(true);
    try {
      await apiJson(`/api/saas/super-admin-allowlist/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...payload, currentPassword: reauthPassword }),
      });
      onNotify('success', label);
      setEditingAllowlistId(null);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAllowlist(id: number, email: string) {
    if (!reauthPassword) {
      onNotify('error', 'Enter your current Super Admin password in the re-authentication box first.');
      return;
    }
    setSaving(true);
    try {
      await apiJson(`/api/saas/super-admin-allowlist/${id}`, {
        method: 'DELETE',
        body: JSON.stringify({ currentPassword: reauthPassword }),
      });
      onNotify('success', `Removed ${email} from the Super Admin allowlist and revoked active sessions.`);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function savePlatformCurrency(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiJson<{ currencies: PlatformCurrency[] }>('/api/platform/currencies', {
        method: 'POST',
        body: JSON.stringify(newCurrencyForm),
      });
      setPlatformCurrencies(res.currencies || []);
      setNewCurrencyForm({
        code: '',
        nameEn: '',
        nameFr: '',
        symbol: '',
        decimalPrecision: 2,
        locale: 'en-US',
        isDefault: false,
      });
      onNotify('success', 'Saved platform currency catalog entry.');
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function saveSchoolCurrencyPermissions(sc: School) {
    const entry = schoolCurrencyPerms[sc.id] || {
      allowedCurrencies: sc.currency || 'XAF',
      multiCurrencyEnabled: false,
      defaultCurrency: sc.currency || 'XAF',
    };
    const allowedCurrencies = entry.allowedCurrencies
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    setSaving(true);
    try {
      await apiJson(`/api/saas/schools/${sc.id}/currency-permissions`, {
        method: 'PATCH',
        body: JSON.stringify({
          allowedCurrencies,
          multiCurrencyEnabled: entry.multiCurrencyEnabled,
          defaultCurrency: entry.defaultCurrency.trim().toUpperCase() || sc.currency,
        }),
      });
      onNotify('success', `Updated currency permissions for ${sc.name}.`);
      await onRefreshSchools();
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const filteredSchools = schools.filter((sc) => {
    const q = schoolSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      sc.name.toLowerCase().includes(q) ||
      sc.slug.toLowerCase().includes(q) ||
      (sc.city || '').toLowerCase().includes(q)
    );
  });

  async function updateInquiryStatus(id: number, status: string) {
    setSaving(true);
    try {
      await apiJson(`/api/saas/inquiries/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminNotes: inquiryNotes[id] ?? undefined }),
      });
      onNotify('success', `Inquiry status updated to ${status}.`);
      await loadAll();
    } catch (err) {
      onNotify('error', (err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const subTabs: Array<{ id: ControlSubTab; label: string; icon: typeof ShieldCheck; badge?: number }> = [
    {
      id: 'applications',
      label: 'New Schools',
      icon: Smartphone,
      badge: (overview?.pendingApps ?? 0) + renewalPayments.filter((r) => r.status === 'PENDING_REVIEW').length,
    },
    { id: 'schools', label: 'Schools', icon: Building2, badge: overview?.schoolsTotal },
    { id: 'education_levels', label: 'School Levels', icon: BookOpen },
    { id: 'plans', label: 'Plans', icon: Layers },
    {
      id: 'inquiries',
      label: 'Messages',
      icon: Mail,
      badge: inquiries.filter((i) => i.status === 'NEW').length,
    },
    { id: 'whatsapp_ai', label: 'WhatsApp', icon: MessageSquare },
    { id: 'virtual_classroom', label: 'Virtual Classroom', icon: Video },
    { id: 'developer_api', label: 'Developer API', icon: Code2 },
    { id: 'settings', label: 'Settings & MoMo', icon: Settings },
    { id: 'website_seo', label: 'Website & Email', icon: Globe },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#0F2942] dark:text-amber-400" />
            Platform Controls
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 mt-1">
            Approve schools, check payments, manage plans, and update your public website and email settings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Data
        </button>
      </div>

      {/* Official Documentation, Confidential Presentation Guide & CSV Exports Bar */}
      <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 text-xs">
        <span className="font-semibold text-slate-600 dark:text-slate-300 mr-1">Official Guides &amp; Backups:</span>
        <a
          href={resolveApiUrl('/api/public/platform-guide.pdf?lang=en&download=1')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F2942] text-white font-semibold hover:opacity-95"
        >
          <Download className="w-3.5 h-3.5" />
          Public Guide (8p EN)
        </a>
        <a
          href={resolveApiUrl('/api/public/platform-guide.pdf?lang=fr&download=1')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Download className="w-3.5 h-3.5" />
          Guide Public (8p FR)
        </a>
        <button
          type="button"
          onClick={async () => {
            try {
              const token = localStorage.getItem('krr_token') || '';
              const resp = await fetch(resolveApiUrl('/api/saas/presentation-guide.pdf?lang=en&download=1'), {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
              });
              if (!resp.ok) throw new Error('Unable to download confidential presentation guide.');
              const blob = await resp.blob();
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'KRR-GLOBAL-Confidential-Super-Admin-Presentation-10-Pages-EN.pdf';
              a.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 5000);
            } catch (err) {
              onNotify('error', (err as Error).message);
            }
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700"
        >
          <Download className="w-3.5 h-3.5" />
          Confidential Admin Deck (10p EN)
        </button>
        <button
          type="button"
          onClick={async () => {
            try {
              const token = localStorage.getItem('krr_token') || '';
              const resp = await fetch(resolveApiUrl('/api/saas/presentation-guide.pdf?lang=fr&download=1'), {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
              });
              if (!resp.ok) throw new Error('Impossible de télécharger le guide confidentiel.');
              const blob = await resp.blob();
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'KRR-GLOBAL-Guide-Confidentiel-Super-Admin-10-Pages-FR.pdf';
              a.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 5000);
            } catch (err) {
              onNotify('error', (err as Error).message);
            }
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500 text-amber-800 dark:text-amber-300 bg-white dark:bg-slate-950 font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30"
        >
          <Download className="w-3.5 h-3.5" />
          Guide Admin (10p FR)
        </button>
        <button
          type="button"
          onClick={() => handleExportCsv('/api/saas/export/schools.csv', 'krr-schools-export.csv')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <FileText className="w-3.5 h-3.5" />
          Schools CSV
        </button>
        <button
          type="button"
          onClick={() => handleExportCsv('/api/saas/export/applications.csv', 'krr-applications-export.csv')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <FileText className="w-3.5 h-3.5" />
          Applications CSV
        </button>
      </div>

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Registered Schools</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{overview.schoolsTotal}</p>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400">{overview.activeSchools} active</span>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Pending Onboarding</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
              {overview.pendingApps}
            </p>
            <span className="text-[11px] text-slate-500">Awaiting review / proof</span>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Pending Proofs</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
              {overview.pendingProofs}
            </p>
            <span className="text-[11px] text-slate-500">New &amp; renewal MoMo proofs</span>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs text-slate-500">Expired / Suspended</span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
              {overview.expiredSchools + overview.suspendedSchools}
            </p>
            <span className="text-[11px] text-slate-500">
              {overview.expiredSchools} expired · {overview.suspendedSchools} suspended
            </span>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 col-span-2 lg:col-span-1">
            <span className="text-xs text-slate-500">Verified SaaS Revenue</span>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatMoney(overview.totalSaasRevenue, settingsForm?.default_currency || 'XAF', lang)}
            </p>
            <span className="text-[11px] text-slate-500">Confirmed platform subscriptions</span>
          </div>
        </div>
      )}

      {/* Global Pending Initialization Alert Banner */}
      {settingsForm && !settingsForm.platform_initialized && (
        <div className="rounded-xl border border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                Institutional Portal Initialization Pending
              </h2>
              <p className="text-xs text-amber-900/90 dark:text-amber-200/90 mt-0.5">
                Staff, school administrators, parents, and students currently see the pending initialization notice when trying to sign in. Open all portals when you are ready for live access.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={initBusy}
            onClick={() => handleInitializePlatform(true, true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold hover:opacity-90 disabled:opacity-50 shrink-0"
          >
            <Unlock className="w-4 h-4" />
            {initBusy ? 'Opening Portals...' : 'Open Institutional Portals Now'}
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
              {typeof t.badge === 'number' && t.badge > 0 && (
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Proof / Document Viewer Modal */}
      {proofViewer && (
        <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Protected Proof / Document Preview · {proofViewer.title}</span>
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(proofViewer.url);
                setProofViewer(null);
              }}
              className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Close Preview
            </button>
          </div>
          {proofViewer.mime.includes('pdf') ? (
            <iframe src={proofViewer.url} title={proofViewer.title} className="w-full h-96 rounded-lg border" />
          ) : (
            <img src={proofViewer.url} alt={proofViewer.title} className="max-h-96 rounded-lg border object-contain" />
          )}
        </div>
      )}

      {/* SUB-TAB 1: ONBOARDING & PAYMENT PROOFS */}
      {subTab === 'applications' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold">New School Onboarding Applications</h2>
              <select
                value={appStatusFilter}
                onChange={(e) => setAppStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">All Application Statuses</option>
                <option value="PAYMENT_UNDER_REVIEW">Payment Under Review</option>
                <option value="PENDING_PAYMENT">Pending Payment</option>
                <option value="ADDITIONAL_INFO_REQUIRED">Additional Info Required</option>
                <option value="ACTIVE">Activated</option>
                <option value="PAYMENT_REJECTED">Rejected</option>
              </select>
            </div>

            {applications.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                No school onboarding applications match the selected filter.
              </div>
            ) : (
              <div className="space-y-4">
                {applications.map((app) => {
                  const latestProof = app.paymentSubmissions?.[0];
                  const isActivated = app.status === 'ACTIVE' || app.status === 'APPROVED';
                  return (
                    <div
                      key={app.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
                    >
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-500">
                              {app.application_number}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                isActivated
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                  : app.status === 'PAYMENT_UNDER_REVIEW'
                                    ? 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
                                    : app.status === 'PAYMENT_REJECTED'
                                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                              }`}
                            >
                              {app.status.replace(/_/g, ' ')}
                            </span>
                            {app.admin_must_change_password ? (
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                                Temp PW Active
                              </span>
                            ) : app.admin_has_password ? (
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                Password Set
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                                Needs Password
                              </span>
                            )}
                          </div>
                          <h3 className="font-display text-lg font-bold mt-1">{app.school_name}</h3>
                          <p className="text-xs text-slate-500">
                            {app.school_type} · {app.city}, {app.country} · Reg #: {app.registration_number || 'N/A'}
                          </p>
                        </div>

                        <div className="text-left md:text-right text-xs space-y-0.5">
                          <p className="font-bold text-sm">
                            {app.plan_name_en} ({app.plan_code})
                          </p>
                          <p className="font-mono font-semibold text-[#0F2942] dark:text-amber-400">
                            {formatMoney(app.plan_price ?? 0, app.plan_currency || app.currency, lang)} · {app.duration_days} days
                          </p>
                          {app.assigned_school_slug && (
                            <p className="font-mono text-emerald-700 dark:text-emerald-400">
                              Tenant slug: {app.assigned_school_slug}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                        <div>
                          <span className="text-slate-500 block">Applicant Administrator</span>
                          <span className="font-semibold">{app.admin_full_name}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Admin Email</span>
                          <span className="font-mono">{app.admin_email}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Admin / School Phone</span>
                          <span className="font-mono">{app.admin_phone || app.school_phone || '—'}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Submitted</span>
                          <span className="font-mono">{app.created_at}</span>
                        </div>
                      </div>

                      {/* Accreditation / Supporting Docs */}
                      {app.documents && app.documents.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-slate-500 font-semibold">Documents:</span>
                          {app.documents.map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => inspectAppDoc(app.id, d.id, `${d.doc_type} · ${d.original_filename}`)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {d.doc_type}: {d.original_filename}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Submitted Payment Proofs */}
                      {app.paymentSubmissions && app.paymentSubmissions.length > 0 ? (
                        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                            Mobile Money Payment Submissions ({app.paymentSubmissions.length})
                          </p>
                          {app.paymentSubmissions.map((sub) => (
                            <div
                              key={sub.id}
                              className="flex flex-wrap items-center justify-between gap-3 text-xs border-t border-slate-200 dark:border-slate-800 pt-2 first:border-t-0 first:pt-0"
                            >
                              <div className="space-y-0.5">
                                <p className="font-mono font-semibold">
                                  {sub.submission_ref} · {sub.payment_method} · Tx: {sub.transaction_ref || 'N/A'}
                                </p>
                                <p className="text-slate-600 dark:text-slate-400">
                                  Amount: <strong>{formatMoney(sub.amount_submitted, sub.currency, lang)}</strong> · Sender:{' '}
                                  {sub.sender_number || '—'} · Date: {sub.payment_date} · Status: <strong>{sub.status}</strong>
                                </p>
                              </div>
                              {sub.proof_original_filename && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    inspectProof(sub.id, `${sub.submission_ref} (${sub.proof_original_filename})`)
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold hover:bg-slate-100"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Inspect Proof
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                          No Mobile Money payment proof uploaded yet for this application.
                        </p>
                      )}

                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-slate-500">
                          Need to let the owner/principal sign in right now? Issue a temporary password (forced change on login).
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCopiedTempPw(false);
                            setTempPwModal({
                              mode: 'application',
                              title: `Issue Temporary Password — ${app.school_name}`,
                              subtitle: `${app.admin_full_name} (${app.admin_email})`,
                              appId: app.id,
                              customPassword: '',
                              issued: null,
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-500 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 whitespace-nowrap"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Set Temp Password
                        </button>
                      </div>

                      {!isActivated && (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row gap-3">
                          <input
                            type="number"
                            placeholder={`Confirmed (${latestProof?.amount_submitted ?? app.plan_price ?? 0})`}
                            value={confirmedAmounts[app.id] ?? ''}
                            onChange={(e) => setConfirmedAmounts({ ...confirmedAmounts, [app.id]: e.target.value })}
                            className="lg:w-44 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <input
                            placeholder="Optional temp password (8+ chars, forced change)"
                            value={activationTempPasswords[app.id] ?? ''}
                            onChange={(e) =>
                              setActivationTempPasswords({ ...activationTempPasswords, [app.id]: e.target.value })
                            }
                            className="lg:w-64 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <input
                            placeholder="Review notes, info request instructions, or rejection reason"
                            value={reviewNotes[app.id] ?? ''}
                            onChange={(e) => setReviewNotes({ ...reviewNotes, [app.id]: e.target.value })}
                            className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleVerifyApplication(app, 'CONFIRM_ACTIVATE')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-600 disabled:opacity-50 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Confirm &amp; Activate School
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleVerifyApplication(app, 'REQUEST_INFO')}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 whitespace-nowrap"
                            >
                              <Clock className="w-3.5 h-3.5" />
                              Request Info
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleVerifyApplication(app, 'REJECT')}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-rose-500 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Renewal & Upgrade Proofs from Existing Schools */}
          <div className="space-y-4">
            <h2 className="font-display text-lg font-bold">School Renewal &amp; Upgrade Payment Proofs</h2>
            {renewalPayments.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500">
                No tenant renewal or plan upgrade payment proofs submitted yet.
              </div>
            ) : (
              <div className="space-y-3">
                {renewalPayments.map((rp) => (
                  <div
                    key={rp.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs text-slate-500">
                          {rp.submission_ref} · {rp.purpose} · {rp.status}
                        </p>
                        <h3 className="font-display font-bold text-base">
                          {rp.school_name} ({rp.school_slug}) → {rp.plan_name_en} ({rp.plan_code})
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {rp.payment_method} · Tx: <span className="font-mono">{rp.transaction_ref}</span> · Submitted:{' '}
                          <strong>{formatMoney(rp.amount_submitted, rp.currency, lang)}</strong> · Sender:{' '}
                          {rp.sender_number || '—'}
                        </p>
                      </div>
                      {rp.proof_original_filename && (
                        <button
                          type="button"
                          onClick={() => inspectProof(rp.id, `${rp.submission_ref} (${rp.proof_original_filename})`)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Inspect Proof
                        </button>
                      )}
                    </div>

                    {rp.status === 'PENDING_REVIEW' && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row gap-2">
                        <input
                          type="number"
                          placeholder={`Confirmed (${rp.amount_submitted})`}
                          value={renewalAmounts[rp.id] ?? ''}
                          onChange={(e) => setRenewalAmounts({ ...renewalAmounts, [rp.id]: e.target.value })}
                          className="lg:w-40 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <input
                          placeholder="Verification / rejection note"
                          value={renewalNotes[rp.id] ?? ''}
                          onChange={(e) => setRenewalNotes({ ...renewalNotes, [rp.id]: e.target.value })}
                          className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleRenewalAction(rp, true)}
                          className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-600"
                        >
                          Approve &amp; Apply {rp.purpose}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleRenewalAction(rp, false)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-500 text-rose-700 dark:text-rose-300"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: SCHOOLS & SUBSCRIPTION LIFECYCLE */}
      {subTab === 'schools' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold">School Tenants &amp; Subscription Lifecycle</h2>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                placeholder="Search school name, slug, city..."
                value={schoolSearch}
                onChange={(e) => setSchoolSearch(e.target.value)}
                className="pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 w-64"
              />
            </div>
          </div>

          {historyDrawer && (
            <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">
                  Subscription Audit History — {historyDrawer.schoolName} (Effective Status: {historyDrawer.effectiveStatus})
                </h3>
                <button
                  type="button"
                  onClick={() => setHistoryDrawer(null)}
                  className="px-2.5 py-1 text-xs font-semibold rounded border border-slate-300 dark:border-slate-700"
                >
                  Close
                </button>
              </div>
              {historyDrawer.history.length === 0 ? (
                <p className="text-xs text-slate-500">No subscription history entries yet.</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {historyDrawer.history.map((h, i) => (
                    <div key={i} className="py-2 flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold">{String(h.action)}</span> · Plan:{' '}
                        <span>{String(h.plan_name_en || h.plan_code || '—')}</span>
                        {Boolean(h.notes) && <p className="text-slate-500">{String(h.notes)}</p>}
                      </div>
                      <div className="text-right font-mono text-slate-500">
                        <p>{String(h.created_at)}</p>
                        {Boolean(h.ends_at) && <p>Ends: {String(h.ends_at).slice(0, 10)}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {filteredSchools.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No schools found. Schools appear once registered or approved from the onboarding queue.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSchools.map((sc) => (
                <div
                  key={sc.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold">{sc.name}</h3>
                        <span className="font-mono text-xs text-slate-500">({sc.slug})</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            sc.subscription_status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : sc.subscription_status === 'GRACE_PERIOD'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                          }`}
                        >
                          {sc.subscription_status}
                        </span>
                        {sc.institution_initialized === 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                            <Lock className="w-3 h-3" />
                            Portal Locked
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Plan: <strong>{sc.sub_plan_name || sc.subscription_plan}</strong> · Students:{' '}
                        <span className="font-mono">
                          {sc.student_count ?? 0} / {sc.sub_max_students ?? '∞'}
                        </span>{' '}
                        · Staff:{' '}
                        <span className="font-mono">
                          {sc.staff_count ?? 0} / {sc.sub_max_staff ?? '∞'}
                        </span>{' '}
                        · Expires:{' '}
                        <span className="font-mono">{sc.sub_ends_at ? sc.sub_ends_at.slice(0, 10) : 'Unlimited'}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void loadSchoolAccounts(sc, 'parent', '')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-500 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Parents &amp; Temp PW
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadSchoolAccounts(sc, 'all', '')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Users className="w-3.5 h-3.5" />
                        All Accounts
                      </button>
                      <button
                        type="button"
                        onClick={() => openHistory(sc)}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        View History
                      </button>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={selectedPlanBySchool[sc.id] ?? (sc.sub_plan_id ? String(sc.sub_plan_id) : '')}
                      onChange={(e) => setSelectedPlanBySchool({ ...selectedPlanBySchool, [sc.id]: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">Keep current plan</option>
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name_en} ({formatMoney(p.price, p.currency, lang)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSchoolAction(sc, 'CHANGE_PLAN')}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Apply Plan
                    </button>

                    <select
                      value={extendDaysBySchool[sc.id] ?? '30'}
                      onChange={(e) => setExtendDaysBySchool({ ...extendDaysBySchool, [sc.id]: e.target.value })}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="30">+30 days</option>
                      <option value="90">+90 days</option>
                      <option value="180">+180 days</option>
                      <option value="365">+365 days</option>
                    </select>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSchoolAction(sc, 'EXTEND')}
                      className="px-3 py-1.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
                    >
                      Extend
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSchoolAction(sc, 'RENEW')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold"
                    >
                      Renew Full Cycle
                    </button>
                    {sc.subscription_status === 'SUSPENDED' || sc.is_active === 0 ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSchoolAction(sc, 'ACTIVATE')}
                        className="px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 font-semibold"
                      >
                        Reactivate
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSchoolAction(sc, 'SUSPEND')}
                        className="px-3 py-1.5 rounded-lg border border-rose-500 text-rose-700 dark:text-rose-300 font-semibold"
                      >
                        Suspend
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSchoolAction(sc, 'EXPIRE')}
                      className="px-3 py-1.5 rounded-lg border border-amber-500 text-amber-700 dark:text-amber-300 font-semibold"
                    >
                      Force Expire
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => toggleSchoolInitialization(sc)}
                      className={
                        sc.institution_initialized === 0
                          ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                          : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-400 text-slate-700 dark:border-slate-600 dark:text-slate-200 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800'
                      }
                    >
                      {sc.institution_initialized === 0 ? (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          Unlock Portal
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          Lock Portal
                        </>
                      )}
                    </button>
                  </div>

                  {/* Per-School Currency Governance Controls */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Currency Permissions:</span>
                    <input
                      placeholder="Default (e.g. XAF)"
                      value={schoolCurrencyPerms[sc.id]?.defaultCurrency ?? sc.currency ?? 'XAF'}
                      onChange={(e) =>
                        setSchoolCurrencyPerms((prev) => ({
                          ...prev,
                          [sc.id]: {
                            allowedCurrencies: prev[sc.id]?.allowedCurrencies ?? (sc.currency || 'XAF'),
                            multiCurrencyEnabled: prev[sc.id]?.multiCurrencyEnabled ?? false,
                            defaultCurrency: e.target.value.toUpperCase(),
                          },
                        }))
                      }
                      className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <input
                      placeholder="Allowed CSV (e.g. XAF,EUR,USD)"
                      value={schoolCurrencyPerms[sc.id]?.allowedCurrencies ?? (sc.currency || 'XAF')}
                      onChange={(e) =>
                        setSchoolCurrencyPerms((prev) => ({
                          ...prev,
                          [sc.id]: {
                            defaultCurrency: prev[sc.id]?.defaultCurrency ?? (sc.currency || 'XAF'),
                            multiCurrencyEnabled: prev[sc.id]?.multiCurrencyEnabled ?? false,
                            allowedCurrencies: e.target.value.toUpperCase(),
                          },
                        }))
                      }
                      className="w-44 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={schoolCurrencyPerms[sc.id]?.multiCurrencyEnabled ?? false}
                        onChange={(e) =>
                          setSchoolCurrencyPerms((prev) => ({
                            ...prev,
                            [sc.id]: {
                              defaultCurrency: prev[sc.id]?.defaultCurrency ?? (sc.currency || 'XAF'),
                              allowedCurrencies: prev[sc.id]?.allowedCurrencies ?? (sc.currency || 'XAF'),
                              multiCurrencyEnabled: e.target.checked,
                            },
                          }))
                        }
                      />
                      Multi-Currency
                    </label>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => saveSchoolCurrencyPermissions(sc)}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Save Currency Policy
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Subscription Expiry Notifications Ledger */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                  Subscription Expiry Notifications Ledger ({subNotifications.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automated &amp; manual bilingual expiry alerts deduplicated per subscription interval ({settingsForm?.expiry_reminder_days_csv || '14, 7, 3, 1, 0, -3'} days).
                </p>
              </div>
              <button
                type="button"
                disabled={runningReminders}
                onClick={runExpiryRemindersNow}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold hover:opacity-95 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runningReminders ? 'animate-spin' : ''}`} />
                {runningReminders ? 'Running Reminders...' : 'Run Expiry Reminders Now'}
              </button>
            </div>

            {subNotifications.length === 0 ? (
              <p className="text-xs text-slate-500">
                No subscription expiry notifications dispatched yet. Trigger a manual pass or wait for the scheduled cron run.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">School</th>
                      <th className="py-2 pr-3">Recipient</th>
                      <th className="py-2 pr-3">Interval</th>
                      <th className="py-2 pr-3">Locale</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Attempts</th>
                      <th className="py-2">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {subNotifications.map((sn) => (
                      <tr key={sn.id}>
                        <td className="py-2 pr-3 font-semibold">{sn.school_name || `School #${sn.school_id}`}</td>
                        <td className="py-2 pr-3 font-mono">{sn.recipient_email}</td>
                        <td className="py-2 pr-3 font-mono">{sn.interval_key}</td>
                        <td className="py-2 pr-3 uppercase font-mono">{sn.locale}</td>
                        <td className="py-2 pr-3">
                          <span
                            className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                              sn.status === 'SENT'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                                : sn.status === 'FAILED'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                            }`}
                          >
                            {sn.status}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums">
                          {sn.attempts}/{sn.max_attempts}
                        </td>
                        <td className="py-2 font-mono text-slate-500">{(sn.sent_at || sn.created_at || '').slice(0, 16)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: SUBSCRIPTION PLANS & QUOTAS */}
      {subTab === 'plans' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold">Subscription Plans, Pricing &amp; Feature Quotas</h2>
              <p className="text-xs text-slate-500">
                Changes reflect immediately on the public pricing page and enforce student/staff/module limits server-side.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPlanForm(emptyPlanForm())}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
            >
              <Plus className="w-3.5 h-3.5" />
              Create New Plan
            </button>
          </div>

          {planForm && (
            <form
              onSubmit={savePlan}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-5 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="font-display text-base font-bold">
                  {planForm.id ? `Edit Plan: ${planForm.code}` : 'New Subscription Plan'}
                </h3>
                <button
                  type="button"
                  onClick={() => setPlanForm(null)}
                  className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  Cancel
                </button>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Plan Code *</label>
                  <input
                    required
                    disabled={Boolean(planForm.id)}
                    placeholder="e.g. PRO_BILINGUAL"
                    value={planForm.code}
                    onChange={(e) => setPlanForm({ ...planForm, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Name (English) *</label>
                  <input
                    required
                    value={planForm.name_en}
                    onChange={(e) => setPlanForm({ ...planForm, name_en: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Name (French)</label>
                  <input
                    value={planForm.name_fr}
                    onChange={(e) => setPlanForm({ ...planForm, name_fr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Billing Period</label>
                  <select
                    value={planForm.billing_period}
                    onChange={(e) =>
                      setPlanForm({ ...planForm, billing_period: e.target.value as PlanFormState['billing_period'] })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="MONTHLY">Monthly</option>
                    <option value="TERMLY">Termly</option>
                    <option value="ANNUAL">Annual</option>
                    <option value="CUSTOM">Custom</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">Price *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={planForm.price}
                    onChange={(e) => setPlanForm({ ...planForm, price: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Currency</label>
                  <input
                    value={planForm.currency}
                    onChange={(e) => setPlanForm({ ...planForm, currency: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Duration (Days)</label>
                  <input
                    type="number"
                    min={1}
                    value={planForm.duration_days}
                    onChange={(e) => setPlanForm({ ...planForm, duration_days: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Grace Period (Days)</label>
                  <input
                    type="number"
                    min={0}
                    value={planForm.grace_period_days}
                    onChange={(e) => setPlanForm({ ...planForm, grace_period_days: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Max Students</label>
                  <input
                    type="number"
                    min={1}
                    value={planForm.max_students}
                    onChange={(e) => setPlanForm({ ...planForm, max_students: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Max Staff</label>
                  <input
                    type="number"
                    min={1}
                    value={planForm.max_staff}
                    onChange={(e) => setPlanForm({ ...planForm, max_staff: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Storage Limit (MB)</label>
                  <input
                    type="number"
                    min={64}
                    value={planForm.storage_limit_mb}
                    onChange={(e) => setPlanForm({ ...planForm, storage_limit_mb: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Expired Mode</label>
                  <select
                    value={planForm.expired_mode}
                    onChange={(e) =>
                      setPlanForm({ ...planForm, expired_mode: e.target.value as 'READ_ONLY' | 'SUSPENDED' })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="READ_ONLY">Read-Only (Block New Enrollments/Writes)</option>
                    <option value="SUSPENDED">Suspended (Full Lockout)</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Description (English)</label>
                  <textarea
                    rows={2}
                    value={planForm.description_en}
                    onChange={(e) => setPlanForm({ ...planForm, description_en: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Description (French)</label>
                  <textarea
                    rows={2}
                    value={planForm.description_fr}
                    onChange={(e) => setPlanForm({ ...planForm, description_fr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Feature Highlights (one bullet per line)</label>
                <textarea
                  rows={4}
                  value={planForm.featuresText}
                  onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-semibold mb-2">Allowed School Modules</label>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {ALL_MODULE_KEYS.map((m) => (
                    <label key={m.key} className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(planForm.allowed_modules[m.key])}
                        onChange={(e) =>
                          setPlanForm({
                            ...planForm,
                            allowed_modules: { ...planForm.allowed_modules, [m.key]: e.target.checked },
                          })
                        }
                      />
                      <span>{m.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={planForm.is_active}
                    onChange={(e) => setPlanForm({ ...planForm, is_active: e.target.checked })}
                  />
                  Active on Public Pricing Page
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={planForm.is_featured}
                    onChange={(e) => setPlanForm({ ...planForm, is_featured: e.target.checked })}
                  />
                  Featured / Recommended
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={planForm.allow_upgrade}
                    onChange={(e) => setPlanForm({ ...planForm, allow_upgrade: e.target.checked })}
                  />
                  Allow Upgrades
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={planForm.allow_downgrade}
                    onChange={(e) => setPlanForm({ ...planForm, allow_downgrade: e.target.checked })}
                  />
                  Allow Downgrades
                </label>
                {planForm.id && (
                  <label className="inline-flex items-center gap-2 font-semibold text-[#0F2942] dark:text-amber-300">
                    <input
                      type="checkbox"
                      checked={planForm.syncActiveSubscriptions}
                      onChange={(e) => setPlanForm({ ...planForm, syncActiveSubscriptions: e.target.checked })}
                    />
                    Apply updated limits &amp; modules to active schools now
                  </label>
                )}
                <div className="ml-auto">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {planForm.id ? 'Update Plan' : 'Save New Plan'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="grid md:grid-cols-3 gap-4">
            {plans.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-500">{p.code}</span>
                    <div className="flex gap-1.5">
                      {Boolean(p.is_featured) && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          Featured
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          p.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {p.is_active ? 'ACTIVE' : 'ARCHIVED'}
                      </span>
                    </div>
                  </div>
                  <h3 className="font-display text-lg font-bold">{p.name_en}</h3>
                  <p className="font-mono text-xl font-bold text-[#0F2942] dark:text-amber-400">
                    {formatMoney(p.price, p.currency, lang)}{' '}
                    <span className="text-xs font-normal text-slate-500">/ {p.billing_period} ({p.duration_days}d)</span>
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{p.description_en}</p>
                  <div className="text-xs font-mono text-slate-500 pt-1 space-y-0.5">
                    <p>Max Students: {p.max_students} · Max Staff: {p.max_staff}</p>
                    <p>Grace: {p.grace_period_days}d · Storage: {p.storage_limit_mb} MB</p>
                    <p>Schools: {p.assigned_count ?? 0} · Applications: {p.application_count ?? 0}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => startEditPlan(p)}
                    className="flex-1 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Edit Plan
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteOrArchivePlan(p)}
                    className="p-1.5 rounded-lg border border-rose-300 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    title="Archive or delete plan"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: GROUP A, C & D SETTINGS (PLATFORM, MOBILE MONEY & ONBOARDING RULES) */}
      {subTab === 'settings' && settingsForm && (
        <form onSubmit={savePlatformSettings} className="space-y-6 text-xs">
          {/* Platform Initialization Gate Banner */}
          <div
            className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
              settingsForm.platform_initialized
                ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/30'
                : 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30'
            }`}
          >
            <div>
              <h2 className="font-display text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                <ShieldCheck className="w-4 h-4" />
                Platform Initialization Status:{' '}
                {settingsForm.platform_initialized ? 'Initialized (Portals Open)' : 'Pending Super Admin Initialization'}
              </h2>
              <p className="text-slate-700 dark:text-slate-300 mt-1">
                {settingsForm.platform_initialized
                  ? 'Authorized institutional portals and staff logins are active.'
                  : 'Non-Super-Admin logins and portals remain blocked until you confirm setup and initialize the platform.'}
              </p>
            </div>
            {!settingsForm.platform_initialized ? (
              <button
                type="button"
                disabled={initBusy}
                onClick={() => handleInitializePlatform(true, true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {initBusy ? 'Initializing...' : 'Initialize & Open All Portals'}
              </button>
            ) : (
              <button
                type="button"
                disabled={initBusy}
                onClick={() => handleInitializePlatform(false, false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-amber-400 bg-white text-amber-900 dark:bg-slate-900 dark:border-amber-700 dark:text-amber-300 font-semibold disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                {initBusy ? 'Updating...' : 'Lock Portals (Maintenance)'}
              </button>
            )}
          </div>

          {/* Group A: SaaS Platform Settings */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Building2 className="w-4 h-4" />
              SaaS Platform Identity &amp; Lifecycle Defaults
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Platform Name</label>
                <input
                  value={settingsForm.platform_name}
                  onChange={(e) => setSettingsForm({ ...settingsForm, platform_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Legal Operating Company</label>
                <input
                  value={settingsForm.company_legal_name}
                  onChange={(e) => setSettingsForm({ ...settingsForm, company_legal_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Support Email</label>
                <input
                  type="email"
                  value={settingsForm.support_email}
                  onChange={(e) => setSettingsForm({ ...settingsForm, support_email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                {isDefaultSupportEmail(settingsForm.support_email) && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                    Update to your live institutional support email before submitting to AdSense.
                  </p>
                )}
              </div>
              <div>
                <label className="block font-semibold mb-1">Support Phone / WhatsApp</label>
                <input
                  value={settingsForm.support_phone}
                  onChange={(e) => setSettingsForm({ ...settingsForm, support_phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                {isPlaceholderSupportPhone(settingsForm.support_phone) && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                    Placeholder hidden publicly until replaced with a real phone number.
                  </p>
                )}
              </div>
              <div>
                <label className="block font-semibold mb-1">Tagline (EN)</label>
                <input
                  value={settingsForm.platform_tagline_en}
                  onChange={(e) => setSettingsForm({ ...settingsForm, platform_tagline_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Tagline (FR)</label>
                <input
                  value={settingsForm.platform_tagline_fr}
                  onChange={(e) => setSettingsForm({ ...settingsForm, platform_tagline_fr: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Company Address</label>
                <input
                  value={settingsForm.company_address}
                  onChange={(e) => setSettingsForm({ ...settingsForm, company_address: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Default Currency</label>
                <input
                  value={settingsForm.default_currency}
                  onChange={(e) => setSettingsForm({ ...settingsForm, default_currency: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Default Days</label>
                  <input
                    type="number"
                    min={1}
                    value={settingsForm.default_duration_days}
                    onChange={(e) => setSettingsForm({ ...settingsForm, default_duration_days: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Grace Days</label>
                  <input
                    type="number"
                    min={0}
                    value={settingsForm.default_grace_days}
                    onChange={(e) => setSettingsForm({ ...settingsForm, default_grace_days: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-5 pt-2">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.registration_enabled}
                  onChange={(e) => setSettingsForm({ ...settingsForm, registration_enabled: e.target.checked })}
                />
                Public School Onboarding Registration Open
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.auto_expire_enabled}
                  onChange={(e) => setSettingsForm({ ...settingsForm, auto_expire_enabled: e.target.checked })}
                />
                Auto-Transition Expired Subscriptions
              </label>
            </div>
          </div>

          {/* Platform Currency Catalog */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-base font-bold">Platform Currency Catalog (ISO & Cameroon XAF Default)</h2>
            <div className="grid sm:grid-cols-6 gap-2 items-center">
              <input
                placeholder="Code (e.g. CAD)"
                value={newCurrencyForm.code}
                onChange={(e) => setNewCurrencyForm({ ...newCurrencyForm, code: e.target.value.toUpperCase() })}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
              <input
                placeholder="Name (EN)"
                value={newCurrencyForm.nameEn}
                onChange={(e) => setNewCurrencyForm({ ...newCurrencyForm, nameEn: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="Name (FR)"
                value={newCurrencyForm.nameFr}
                onChange={(e) => setNewCurrencyForm({ ...newCurrencyForm, nameFr: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                placeholder="Symbol (e.g. FCFA)"
                value={newCurrencyForm.symbol}
                onChange={(e) => setNewCurrencyForm({ ...newCurrencyForm, symbol: e.target.value })}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
              <input
                type="number"
                min={0}
                max={4}
                placeholder="Decimals"
                value={newCurrencyForm.decimalPrecision}
                onChange={(e) => setNewCurrencyForm({ ...newCurrencyForm, decimalPrecision: Number(e.target.value) })}
                className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
              <button
                type="button"
                disabled={saving}
                onClick={savePlatformCurrency}
                className="px-3 py-1.5 rounded bg-[#0F2942] text-white font-semibold"
              >
                Save Currency
              </button>
            </div>
            <div className="grid sm:grid-cols-4 gap-2 text-xs">
              {platformCurrencies.map((pc) => (
                <div key={pc.code} className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                  <div className="font-mono font-bold">
                    {pc.code} ({pc.symbol})
                  </div>
                  <div className="text-slate-500">
                    {pc.name_en} · Prec: {pc.decimal_precision} {pc.is_default ? '· Default' : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Group C: Platform Mobile Money Payment Settings */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <CreditCard className="w-4 h-4" />
              Platform Mobile Money Collection &amp; Proof Rules
            </h2>
            <div className="grid md:grid-cols-2 gap-5">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <label className="inline-flex items-center gap-2 font-bold text-sm">
                  <input
                    type="checkbox"
                    checked={settingsForm.mtn_momo_enabled}
                    onChange={(e) => setSettingsForm({ ...settingsForm, mtn_momo_enabled: e.target.checked })}
                  />
                  Enable MTN Mobile Money Subscriptions
                </label>
                <input
                  placeholder="MTN MoMo Account Holder Name"
                  value={settingsForm.mtn_momo_account_name}
                  onChange={(e) => setSettingsForm({ ...settingsForm, mtn_momo_account_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  placeholder="MTN MoMo Number (e.g. +237670000000)"
                  value={settingsForm.mtn_momo_number}
                  onChange={(e) => setSettingsForm({ ...settingsForm, mtn_momo_number: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                {isPlaceholderMomoNumber(settingsForm.mtn_momo_number) && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Placeholder number — hidden on public checkout until replaced with your live MTN MoMo account.
                  </p>
                )}
                <textarea
                  rows={2}
                  placeholder="MTN MoMo payment instructions"
                  value={settingsForm.mtn_momo_instructions}
                  onChange={(e) => setSettingsForm({ ...settingsForm, mtn_momo_instructions: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <label className="inline-flex items-center gap-2 font-bold text-sm">
                  <input
                    type="checkbox"
                    checked={settingsForm.orange_money_enabled}
                    onChange={(e) => setSettingsForm({ ...settingsForm, orange_money_enabled: e.target.checked })}
                  />
                  Enable Orange Money Subscriptions
                </label>
                <input
                  placeholder="Orange Money Account Holder Name"
                  value={settingsForm.orange_money_account_name}
                  onChange={(e) => setSettingsForm({ ...settingsForm, orange_money_account_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  placeholder="Orange Money Number (e.g. +237690000000)"
                  value={settingsForm.orange_money_number}
                  onChange={(e) => setSettingsForm({ ...settingsForm, orange_money_number: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                {isPlaceholderMomoNumber(settingsForm.orange_money_number) && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    Placeholder number — hidden on public checkout until replaced with your live Orange Money account.
                  </p>
                )}
                <textarea
                  rows={2}
                  placeholder="Orange Money payment instructions"
                  value={settingsForm.orange_money_instructions}
                  onChange={(e) => setSettingsForm({ ...settingsForm, orange_money_instructions: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Accepted Currencies (comma-separated)</label>
                <input
                  value={currenciesInput}
                  onChange={(e) => setCurrenciesInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Super Admin Payment Alert Email</label>
                <input
                  type="email"
                  value={settingsForm.payment_alert_email}
                  onChange={(e) => setSettingsForm({ ...settingsForm, payment_alert_email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.require_proof_upload}
                  onChange={(e) => setSettingsForm({ ...settingsForm, require_proof_upload: e.target.checked })}
                />
                Require Payment Proof Screenshot / PDF Upload
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.require_transaction_ref}
                  onChange={(e) => setSettingsForm({ ...settingsForm, require_transaction_ref: e.target.checked })}
                />
                Require Mobile Money Transaction Reference ID
              </label>
            </div>
          </div>

          {/* Group D: School Registration & Email Notification Templates */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-base font-bold">School Onboarding Rules &amp; Email Templates</h2>
            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <p className="font-semibold mb-2">Mandatory Application Fields</p>
                <div className="grid grid-cols-2 gap-2">
                  {REGISTRATION_FIELD_OPTIONS.map((opt) => (
                    <label key={opt.key} className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={settingsForm.required_fields.includes(opt.key)}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            required_fields: e.target.checked
                              ? [...settingsForm.required_fields, opt.key]
                              : settingsForm.required_fields.filter((k) => k !== opt.key),
                          })
                        }
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <p className="font-semibold mb-2">Optional / Requested Supporting Documents</p>
                <div className="space-y-2">
                  {REGISTRATION_DOC_OPTIONS.map((opt) => (
                    <label key={opt.key} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={settingsForm.required_docs.includes(opt.key)}
                        onChange={(e) =>
                          setSettingsForm({
                            ...settingsForm,
                            required_docs: e.target.checked
                              ? [...settingsForm.required_docs, opt.key]
                              : settingsForm.required_docs.filter((k) => k !== opt.key),
                          })
                        }
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block font-semibold mb-1">Email Template: Application Submitted</label>
                <textarea
                  rows={2}
                  value={settingsForm.email_app_submitted_tpl}
                  onChange={(e) => setSettingsForm({ ...settingsForm, email_app_submitted_tpl: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email Template: Additional Info Requested</label>
                <textarea
                  rows={2}
                  value={settingsForm.email_more_info_tpl}
                  onChange={(e) => setSettingsForm({ ...settingsForm, email_more_info_tpl: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email Template: Payment / Application Rejected</label>
                <textarea
                  rows={2}
                  value={settingsForm.email_rejected_tpl}
                  onChange={(e) => setSettingsForm({ ...settingsForm, email_rejected_tpl: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email Template: School Approved &amp; Activated</label>
                <textarea
                  rows={2}
                  value={settingsForm.email_activated_tpl}
                  onChange={(e) => setSettingsForm({ ...settingsForm, email_activated_tpl: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                Subscription Expiry Reminder Schedule &amp; Bilingual Templates (EN / FR)
              </h3>
              <div>
                <label className="block font-semibold mb-1">
                  Reminder Lead Offsets (comma-separated days; negative = overdue escalation)
                </label>
                <input
                  value={settingsForm.expiry_reminder_days_csv}
                  onChange={(e) => setSettingsForm({ ...settingsForm, expiry_reminder_days_csv: e.target.value })}
                  placeholder="14, 7, 3, 1, 0, -3"
                  className="w-full sm:w-80 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Placeholders: {'{schoolName}'}, {'{planName}'}, {'{endsAt}'}, {'{graceEndsAt}'}, {'{daysRemaining}'}, {'{statusLabel}'}
                </p>
              </div>
              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Expiry Reminder Subject (English)</label>
                  <input
                    value={settingsForm.expiry_email_subject_en}
                    onChange={(e) => setSettingsForm({ ...settingsForm, expiry_email_subject_en: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Expiry Reminder Subject (French)</label>
                  <input
                    value={settingsForm.expiry_email_subject_fr}
                    onChange={(e) => setSettingsForm({ ...settingsForm, expiry_email_subject_fr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Expiry Reminder Body Template (English)</label>
                  <textarea
                    rows={3}
                    value={settingsForm.expiry_email_tpl_en}
                    onChange={(e) => setSettingsForm({ ...settingsForm, expiry_email_tpl_en: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Expiry Reminder Body Template (French)</label>
                  <textarea
                    rows={3}
                    value={settingsForm.expiry_email_tpl_fr}
                    onChange={(e) => setSettingsForm({ ...settingsForm, expiry_email_tpl_fr: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Authentication Portal Copy & Registration Policy */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-base font-bold flex items-center gap-2">
              <Lock className="w-4 h-4" />
              Authentication Portal &amp; Registration Policy
            </h2>
            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Portal Title</label>
                <input
                  value={settingsForm.auth_portal_settings.portal_title}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      auth_portal_settings: { ...settingsForm.auth_portal_settings, portal_title: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Support / Access Notice</label>
                <input
                  value={settingsForm.auth_portal_settings.support_notice}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      auth_portal_settings: { ...settingsForm.auth_portal_settings, support_notice: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Welcome Headline (EN)</label>
                <input
                  value={settingsForm.auth_portal_settings.welcome_headline_en}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      auth_portal_settings: { ...settingsForm.auth_portal_settings, welcome_headline_en: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Welcome Headline (FR)</label>
                <input
                  value={settingsForm.auth_portal_settings.welcome_headline_fr}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      auth_portal_settings: { ...settingsForm.auth_portal_settings, welcome_headline_fr: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Welcome Subtitle (EN)</label>
                <textarea
                  rows={2}
                  value={settingsForm.auth_portal_settings.welcome_subtitle_en}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      auth_portal_settings: { ...settingsForm.auth_portal_settings, welcome_subtitle_en: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Welcome Subtitle (FR)</label>
                <textarea
                  rows={2}
                  value={settingsForm.auth_portal_settings.welcome_subtitle_fr}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      auth_portal_settings: { ...settingsForm.auth_portal_settings, welcome_subtitle_fr: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.auth_portal_settings.show_duty_post_cards}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      auth_portal_settings: { ...settingsForm.auth_portal_settings, show_duty_post_cards: e.target.checked },
                    })
                  }
                />
                Show Duty-Post Portal Cards on Login
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.auth_portal_settings.allow_username_login}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      auth_portal_settings: { ...settingsForm.auth_portal_settings, allow_username_login: e.target.checked },
                    })
                  }
                />
                Allow Email or Username Sign-In
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.registration_settings.parent_registration_enabled}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      registration_settings: { ...settingsForm.registration_settings, parent_registration_enabled: e.target.checked },
                    })
                  }
                />
                Enable Parent Self-Registration
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.registration_settings.parent_require_email_verification}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      registration_settings: { ...settingsForm.registration_settings, parent_require_email_verification: e.target.checked },
                    })
                  }
                />
                Require Parent Email Verification
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.registration_settings.parent_require_approval}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      registration_settings: { ...settingsForm.registration_settings, parent_require_approval: e.target.checked },
                    })
                  }
                />
                Require Admin Approval for New Parents
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={settingsForm.registration_settings.parent_link_requires_approval}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      registration_settings: { ...settingsForm.registration_settings, parent_link_requires_approval: e.target.checked },
                    })
                  }
                />
                Require Staff Verification for Student Links
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Platform, Payment & Onboarding Settings'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'settings' && settingsForm && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                Super Admin Access Control &amp; Allowlist Governance
              </h2>
              <p className="text-slate-600 dark:text-slate-400 mt-1">
                Manage the live Neon PostgreSQL Super Admin email allowlist. All Super Admin registration, logins, and password resets verify directly against the database. Every allowlist modification requires your current Super Admin password, and the final active, verified Super Admin cannot be deactivated or removed.
              </p>
            </div>
            <div className="min-w-[240px]">
              <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-200">
                Re-authentication Password (Required for Changes)
              </label>
              <input
                type="password"
                value={reauthPassword}
                onChange={(e) => setReauthPassword(e.target.value)}
                placeholder="Enter your current password"
                className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950">
                <tr>
                  <th className="px-3 py-2.5">Authorized Email &amp; Name</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Last Login</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {allowlistEntries.map((entry) => {
                  const isEditing = editingAllowlistId === entry.id;
                  const lastLogin = entry.account_last_login_at || entry.last_login_at;
                  return (
                    <tr key={entry.id}>
                      <td className="px-3 py-2.5">
                        {isEditing ? (
                          <div className="flex flex-wrap gap-2">
                            <input
                              value={editingAllowlistForm.email}
                              onChange={(e) => setEditingAllowlistForm({ ...editingAllowlistForm, email: e.target.value })}
                              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                            />
                            <input
                              value={editingAllowlistForm.fullName}
                              onChange={(e) => setEditingAllowlistForm({ ...editingAllowlistForm, fullName: e.target.value })}
                              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="font-mono font-semibold text-slate-900 dark:text-white">{entry.email}</div>
                            <div className="text-slate-500">{entry.full_name}</div>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              entry.is_active
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                            }`}
                          >
                            {entry.is_active ? 'ACTIVE' : 'INACTIVE'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                              entry.email_verified
                                ? 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                                : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                            }`}
                          >
                            {entry.email_verified ? 'VERIFIED' : 'PENDING VERIFY'}
                          </span>
                          {entry.user_id ? (
                            <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600 dark:border-slate-700 dark:text-slate-300">
                              Claimed
                            </span>
                          ) : (
                            <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500 dark:border-slate-700">
                              Unclaimed
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                        {lastLogin ? String(lastLogin).slice(0, 16) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  handleUpdateAllowlist(
                                    entry.id,
                                    { email: editingAllowlistForm.email, fullName: editingAllowlistForm.fullName },
                                    `Updated allowlist entry ${editingAllowlistForm.email}.`
                                  )
                                }
                                className="rounded border border-emerald-600 px-2 py-1 font-medium text-emerald-700 dark:text-emerald-300"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingAllowlistId(null)}
                                className="rounded border border-slate-300 px-2 py-1 dark:border-slate-700"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAllowlistId(entry.id);
                                  setEditingAllowlistForm({ email: entry.email, fullName: entry.full_name });
                                }}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                              >
                                <Pencil className="w-3 h-3" /> Edit
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  handleUpdateAllowlist(
                                    entry.id,
                                    { isActive: !entry.is_active },
                                    `${entry.is_active ? 'Deactivated' : 'Activated'} ${entry.email}.`
                                  )
                                }
                                className="rounded border border-amber-300 px-2 py-1 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                              >
                                {entry.is_active ? 'Deactivate' : 'Activate'}
                              </button>
                              {!entry.email_verified && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    handleUpdateAllowlist(entry.id, { emailVerified: true }, `Marked ${entry.email} as verified.`)
                                  }
                                  className="rounded border border-sky-300 px-2 py-1 text-sky-800 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-300"
                                >
                                  Verify
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleDeleteAllowlist(entry.id, entry.email)}
                                className="inline-flex items-center gap-1 rounded border border-rose-300 px-2 py-1 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-400"
                              >
                                <Trash2 className="w-3 h-3" /> Remove
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <form onSubmit={handleAddAllowlistEmail} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="font-semibold text-slate-700 dark:text-slate-200">Add Email to Super Admin Allowlist</div>
              <p className="text-[11px] text-slate-500">
                New emails require email verification before gaining active Super Admin access.
              </p>
              <input
                type="email"
                required
                placeholder="new.admin@example.com"
                value={newAllowlistForm.email}
                onChange={(e) => setNewAllowlistForm({ ...newAllowlistForm, email: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
              />
              <input
                type="text"
                placeholder="Administrator Full Name"
                value={newAllowlistForm.fullName}
                onChange={(e) => setNewAllowlistForm({ ...newAllowlistForm, fullName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Allowlist Email
                </button>
              </div>
            </form>

            <form onSubmit={provisionSuperAdmin} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="font-semibold text-slate-700 dark:text-slate-200">Activate Another Authorized Super Admin</div>
              <div>
                <label className="block font-semibold mb-1">Authorized Email</label>
                <select
                  required
                  value={superAdminForm.email}
                  onChange={(e) => setSuperAdminForm({ ...superAdminForm, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                >
                  <option value="">Select authorized email...</option>
                  {allowedSuperAdminEmails
                    .filter((em) => !superAdmins.some((u) => u.email.toLowerCase() === em.toLowerCase()))
                    .map((em) => (
                      <option key={em} value={em}>
                        {em}
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={superAdminForm.fullName}
                    onChange={(e) => setSuperAdminForm({ ...superAdminForm, fullName: e.target.value })}
                    placeholder="Administrator Name"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone</label>
                  <input
                    type="text"
                    value={superAdminForm.phone}
                    onChange={(e) => setSuperAdminForm({ ...superAdminForm, phone: e.target.value })}
                    placeholder="+2376..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Initial Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={superAdminForm.password}
                  onChange={(e) => setSuperAdminForm({ ...superAdminForm, password: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    saving ||
                    !superAdminForm.email ||
                    allowedSuperAdminEmails.every((em) =>
                      superAdmins.some((u) => u.email.toLowerCase() === em.toLowerCase())
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Activate Authorized Super Admin
                </button>
              </div>
            </form>
          </div>

          {allowlistAudit.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <div className="font-semibold text-slate-700 dark:text-slate-200">Recent Super Admin Allowlist Audit Events</div>
              <div className="max-h-48 overflow-y-auto space-y-1 text-[11px]">
                {allowlistAudit.slice(0, 15).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-1 dark:border-slate-800/60"
                  >
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{ev.action}</span>
                    <span className="text-slate-500 truncate max-w-md">{ev.details_json}</span>
                    <span className="font-mono text-slate-400">{String(ev.created_at).slice(0, 19)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 5: GROUP E — PUBLIC WEBSITE, POLICIES & SEO SETTINGS */}
      {subTab === 'website_seo' && settingsForm && (
        <form onSubmit={savePlatformSettings} className="space-y-6 text-xs">
          {/* Homepage Copy & Visibility */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-base font-bold">Public SaaS Homepage Content &amp; Sections</h2>
            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Hero Headline (EN)</label>
                <input
                  value={settingsForm.hero_headline_en}
                  onChange={(e) => setSettingsForm({ ...settingsForm, hero_headline_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Hero Headline (FR)</label>
                <input
                  value={settingsForm.hero_headline_fr}
                  onChange={(e) => setSettingsForm({ ...settingsForm, hero_headline_fr: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Hero Subheadline (EN)</label>
                <textarea
                  rows={2}
                  value={settingsForm.hero_subheadline_en}
                  onChange={(e) => setSettingsForm({ ...settingsForm, hero_subheadline_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Hero Subheadline (FR)</label>
                <textarea
                  rows={2}
                  value={settingsForm.hero_subheadline_fr}
                  onChange={(e) => setSettingsForm({ ...settingsForm, hero_subheadline_fr: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Overview Body (EN)</label>
                <textarea
                  rows={2}
                  value={settingsForm.overview_body_en}
                  onChange={(e) => setSettingsForm({ ...settingsForm, overview_body_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Overview Body (FR)</label>
                <textarea
                  rows={2}
                  value={settingsForm.overview_body_fr}
                  onChange={(e) => setSettingsForm({ ...settingsForm, overview_body_fr: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Subscription Payment Guide (EN)</label>
                <textarea
                  rows={2}
                  value={settingsForm.payment_explanation_en}
                  onChange={(e) => setSettingsForm({ ...settingsForm, payment_explanation_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Subscription Payment Guide (FR)</label>
                <textarea
                  rows={2}
                  value={settingsForm.payment_explanation_fr}
                  onChange={(e) => setSettingsForm({ ...settingsForm, payment_explanation_fr: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="pt-2">
              <p className="font-semibold mb-2">Homepage Section Visibility Controls</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2">
                {SECTION_KEYS.map((s) => (
                  <label key={s.key} className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={Boolean(settingsForm.visible_sections[s.key])}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          visible_sections: { ...settingsForm.visible_sections, [s.key]: e.target.checked },
                        })
                      }
                    />
                    <span>{s.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* FAQ Editor */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Frequently Asked Questions ({settingsForm.faqs.length})</h2>
              <button
                type="button"
                onClick={() =>
                  setSettingsForm({
                    ...settingsForm,
                    faqs: [...settingsForm.faqs, { q_en: '', q_fr: '', a_en: '', a_fr: '' }],
                  })
                }
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <Plus className="w-3.5 h-3.5" /> Add FAQ
              </button>
            </div>
            <div className="space-y-3">
              {settingsForm.faqs.map((faq, idx) => (
                <div key={idx} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 grid md:grid-cols-2 gap-2">
                  <input
                    placeholder="Question (EN)"
                    value={faq.q_en}
                    onChange={(e) => {
                      const next = [...settingsForm.faqs];
                      next[idx] = { ...next[idx], q_en: e.target.value };
                      setSettingsForm({ ...settingsForm, faqs: next });
                    }}
                    className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    placeholder="Question (FR)"
                    value={faq.q_fr}
                    onChange={(e) => {
                      const next = [...settingsForm.faqs];
                      next[idx] = { ...next[idx], q_fr: e.target.value };
                      setSettingsForm({ ...settingsForm, faqs: next });
                    }}
                    className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <textarea
                    rows={2}
                    placeholder="Answer (EN)"
                    value={faq.a_en}
                    onChange={(e) => {
                      const next = [...settingsForm.faqs];
                      next[idx] = { ...next[idx], a_en: e.target.value };
                      setSettingsForm({ ...settingsForm, faqs: next });
                    }}
                    className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <div className="flex gap-2">
                    <textarea
                      rows={2}
                      placeholder="Answer (FR)"
                      value={faq.a_fr}
                      onChange={(e) => {
                        const next = [...settingsForm.faqs];
                        next[idx] = { ...next[idx], a_fr: e.target.value };
                        setSettingsForm({ ...settingsForm, faqs: next });
                      }}
                      className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setSettingsForm({
                          ...settingsForm,
                          faqs: settingsForm.faqs.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-2 text-rose-600 self-start"
                      aria-label="Remove FAQ"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Policies & About Pages */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <h2 className="font-display text-base font-bold">About, Privacy, Terms &amp; Payment Policy Pages</h2>
            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">About Page (EN)</label>
                <textarea
                  rows={3}
                  value={settingsForm.about_content_en}
                  onChange={(e) => setSettingsForm({ ...settingsForm, about_content_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">About Page (FR)</label>
                <textarea
                  rows={3}
                  value={settingsForm.about_content_fr}
                  onChange={(e) => setSettingsForm({ ...settingsForm, about_content_fr: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Privacy Policy (EN)</label>
                <textarea
                  rows={3}
                  value={settingsForm.privacy_policy_en}
                  onChange={(e) => setSettingsForm({ ...settingsForm, privacy_policy_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Terms of Service (EN)</label>
                <textarea
                  rows={3}
                  value={settingsForm.terms_content_en}
                  onChange={(e) => setSettingsForm({ ...settingsForm, terms_content_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Subscription &amp; Mobile Money Payment Policy (EN)</label>
                <textarea
                  rows={3}
                  value={settingsForm.payment_policy_en}
                  onChange={(e) => setSettingsForm({ ...settingsForm, payment_policy_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Footer Copyright Text</label>
                <input
                  value={settingsForm.footer_copyright}
                  onChange={(e) => setSettingsForm({ ...settingsForm, footer_copyright: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 mb-3"
                />
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={settingsForm.cookie_consent_enabled}
                    onChange={(e) => setSettingsForm({ ...settingsForm, cookie_consent_enabled: e.target.checked })}
                  />
                  Show Cookie Consent Notice on Public Storefront
                </label>
              </div>
            </div>
          </div>

          {/* SEO & AdSense */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-base font-bold">Global SaaS SEO, Sitemap &amp; AdSense Configuration</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">SEO Title</label>
                <input
                  value={settingsForm.seo_title}
                  onChange={(e) => setSettingsForm({ ...settingsForm, seo_title: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Canonical Base URL</label>
                <input
                  placeholder="https://yourdomain.com"
                  value={settingsForm.canonical_base_url}
                  onChange={(e) => setSettingsForm({ ...settingsForm, canonical_base_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Robots Directive</label>
                <input
                  value={settingsForm.robots_directive}
                  onChange={(e) => setSettingsForm({ ...settingsForm, robots_directive: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block font-semibold mb-1">SEO Meta Description</label>
                <textarea
                  rows={2}
                  value={settingsForm.seo_meta_description}
                  onChange={(e) => setSettingsForm({ ...settingsForm, seo_meta_description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">SEO Keywords</label>
                <input
                  value={settingsForm.seo_keywords}
                  onChange={(e) => setSettingsForm({ ...settingsForm, seo_keywords: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">OpenGraph Title</label>
                <input
                  value={settingsForm.og_title}
                  onChange={(e) => setSettingsForm({ ...settingsForm, og_title: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">OpenGraph Image URL</label>
                <input
                  value={settingsForm.og_image_url}
                  onChange={(e) => setSettingsForm({ ...settingsForm, og_image_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Google AdSense Publisher ID (ca-pub-...)</label>
                <input
                  placeholder="ca-pub-1234567890123456"
                  value={settingsForm.adsense_publisher_id}
                  onChange={(e) => setSettingsForm({ ...settingsForm, adsense_publisher_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                {settingsForm.adsense_publisher_id.trim() &&
                  !isValidAdSensePublisherId(settingsForm.adsense_publisher_id) && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                      Must match format ca-pub- followed by 10–20 digits.
                    </p>
                  )}
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-5">
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={settingsForm.sitemap_enabled}
                    onChange={(e) => setSettingsForm({ ...settingsForm, sitemap_enabled: e.target.checked })}
                  />
                  Enable /sitemap.xml
                </label>
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={settingsForm.adsense_enabled}
                    onChange={(e) => setSettingsForm({ ...settingsForm, adsense_enabled: e.target.checked })}
                  />
                  Enable /ads.txt &amp; Public AdSense
                </label>
              </div>
            </div>

            {/* Unified Live Contact & Mobile Money Configuration + AdSense Readiness Checklist */}
            <div className="pt-5 mt-2 border-t border-slate-200 dark:border-slate-800 space-y-4">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Live Support Contact &amp; Mobile Money Details (Synced Across Public Site &amp; Onboarding)
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Replace every placeholder below before submitting to Google AdSense. Placeholder phone and Mobile Money numbers are automatically hidden publicly until customized.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Live Support Email</label>
                  <input
                    type="email"
                    placeholder="contact@krrglobal.online"
                    value={settingsForm.support_email}
                    onChange={(e) => setSettingsForm({ ...settingsForm, support_email: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Live Support Phone / WhatsApp</label>
                  <input
                    placeholder="+237 6XX XXX XXX"
                    value={settingsForm.support_phone}
                    onChange={(e) => setSettingsForm({ ...settingsForm, support_phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Office Address / City</label>
                  <input
                    placeholder="Douala, Cameroon"
                    value={settingsForm.company_address}
                    onChange={(e) => setSettingsForm({ ...settingsForm, company_address: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">MTN MoMo Account Holder</label>
                  <input
                    value={settingsForm.mtn_momo_account_name}
                    onChange={(e) => setSettingsForm({ ...settingsForm, mtn_momo_account_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">MTN MoMo Number</label>
                  <input
                    placeholder="+237 67X XXX XXX"
                    value={settingsForm.mtn_momo_number}
                    onChange={(e) => setSettingsForm({ ...settingsForm, mtn_momo_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={settingsForm.mtn_momo_enabled}
                      onChange={(e) => setSettingsForm({ ...settingsForm, mtn_momo_enabled: e.target.checked })}
                    />
                    MTN MoMo Active
                  </label>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Orange Money Account Holder</label>
                  <input
                    value={settingsForm.orange_money_account_name}
                    onChange={(e) => setSettingsForm({ ...settingsForm, orange_money_account_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Orange Money Number</label>
                  <input
                    placeholder="+237 69X XXX XXX"
                    value={settingsForm.orange_money_number}
                    onChange={(e) => setSettingsForm({ ...settingsForm, orange_money_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={settingsForm.orange_money_enabled}
                      onChange={(e) => setSettingsForm({ ...settingsForm, orange_money_enabled: e.target.checked })}
                    />
                    Orange Money Active
                  </label>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
                {[
                  {
                    label: 'AdSense Publisher ID',
                    ok: isValidAdSensePublisherId(settingsForm.adsense_publisher_id),
                    detail: isValidAdSensePublisherId(settingsForm.adsense_publisher_id)
                      ? 'Valid format saved'
                      : 'Enter ca-pub-... ID',
                  },
                  {
                    label: 'Live Support Email',
                    ok: !isDefaultSupportEmail(settingsForm.support_email),
                    detail: isDefaultSupportEmail(settingsForm.support_email)
                      ? 'Still default placeholder'
                      : settingsForm.support_email,
                  },
                  {
                    label: 'Live Support Phone',
                    ok: !isPlaceholderSupportPhone(settingsForm.support_phone),
                    detail: isPlaceholderSupportPhone(settingsForm.support_phone)
                      ? 'Hidden until customized'
                      : settingsForm.support_phone,
                  },
                  {
                    label: 'Mobile Money Accounts',
                    ok:
                      (!settingsForm.mtn_momo_enabled || !isPlaceholderMomoNumber(settingsForm.mtn_momo_number)) &&
                      (!settingsForm.orange_money_enabled || !isPlaceholderMomoNumber(settingsForm.orange_money_number)),
                    detail:
                      (!settingsForm.mtn_momo_enabled || !isPlaceholderMomoNumber(settingsForm.mtn_momo_number)) &&
                      (!settingsForm.orange_money_enabled || !isPlaceholderMomoNumber(settingsForm.orange_money_number))
                        ? 'Customized & ready'
                        : 'Placeholder hidden publicly',
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`p-3 rounded-lg border flex items-start gap-2 ${
                      item.ok
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                        : 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {item.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="font-bold">{item.label}</p>
                      <p className="opacity-85 mt-0.5 break-all">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                When saved and enabled, <code className="font-mono">/ads.txt</code> automatically publishes{' '}
                <code className="font-mono">
                  google.com, {settingsForm.adsense_publisher_id ? settingsForm.adsense_publisher_id.trim().replace(/^ca-/, '') : 'pub-XXXXXXXXXXXXXXXX'}, DIRECT, f08c47fec0942fa0
                </code>
                .
              </p>
            </div>
          </div>

          {/* Cross-Device PWA App Installation & Manifest Settings */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <Download className="w-4 h-4" />
                  PWA App Installation &amp; Cross-Device Manifest
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Configure how the installable web app appears when users download it from Android Chrome/Edge, iPhone/iPad Safari, or Windows/Mac browsers. Changes immediately update <code className="font-mono">/manifest.webmanifest</code> and the install modal.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 font-semibold px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <input
                  type="checkbox"
                  checked={settingsForm.pwa_settings.install_prompt_enabled}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: {
                        ...settingsForm.pwa_settings,
                        install_prompt_enabled: e.target.checked,
                      },
                    })
                  }
                />
                Enable Install App Button
              </label>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Installed App Full Name</label>
                <input
                  value={settingsForm.pwa_settings.app_name}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, app_name: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Home Screen Short Name (max 12 chars)</label>
                <input
                  maxLength={12}
                  value={settingsForm.pwa_settings.short_name}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, short_name: e.target.value.slice(0, 12) },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">Theme Color</label>
                  <input
                    type="text"
                    placeholder="#0F2942"
                    value={settingsForm.pwa_settings.theme_color}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        pwa_settings: { ...settingsForm.pwa_settings, theme_color: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Splash Bg</label>
                  <input
                    type="text"
                    placeholder="#0A192F"
                    value={settingsForm.pwa_settings.background_color}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        pwa_settings: { ...settingsForm.pwa_settings, background_color: e.target.value },
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-semibold mb-1">App Manifest Description</label>
                <textarea
                  rows={2}
                  value={settingsForm.pwa_settings.description}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, description: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Button Label (EN)</label>
                <input
                  value={settingsForm.pwa_settings.install_button_label_en}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, install_button_label_en: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Button Label (FR)</label>
                <input
                  value={settingsForm.pwa_settings.install_button_label_fr}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, install_button_label_fr: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Install Modal Title (EN)</label>
                <input
                  value={settingsForm.pwa_settings.install_banner_title_en}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, install_banner_title_en: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Install Modal Title (FR)</label>
                <input
                  value={settingsForm.pwa_settings.install_banner_title_fr}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, install_banner_title_fr: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Install Modal Description (EN)</label>
                <textarea
                  rows={2}
                  value={settingsForm.pwa_settings.install_banner_desc_en}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, install_banner_desc_en: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Install Modal Description (FR)</label>
                <textarea
                  rows={2}
                  value={settingsForm.pwa_settings.install_banner_desc_fr}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, install_banner_desc_fr: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Offline Banner Notice (EN)</label>
                <input
                  value={settingsForm.pwa_settings.offline_notice_en}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, offline_notice_en: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Offline Banner Notice (FR)</label>
                <input
                  value={settingsForm.pwa_settings.offline_notice_fr}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      pwa_settings: { ...settingsForm.pwa_settings, offline_notice_fr: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          </div>

          {/* Bilingual Editorial Guides & AdSense Content Manager */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold flex items-center gap-2">
                  <BookOpen className="w-4 h-4" />
                  Bilingual Editorial Guides &amp; AdSense Content ({settingsForm.editorial_guides.length})
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Publish genuine, educational English &amp; French articles for parents, bursars, and school leaders. Published guides automatically appear on the public Guides page, Schema.org Article structured data, and <code className="font-mono">/sitemap.xml</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const id = `guide-${Date.now()}`;
                  const newGuide: EditorialGuideItem = {
                    id,
                    slug: `school-guide-${settingsForm.editorial_guides.length + 1}`,
                    category: 'School Management',
                    read_time_minutes: 5,
                    published: true,
                    updated_at: new Date().toISOString().slice(0, 10),
                    title_en: '',
                    title_fr: '',
                    summary_en: '',
                    summary_fr: '',
                    body_en: '',
                    body_fr: '',
                  };
                  setSettingsForm({
                    ...settingsForm,
                    editorial_guides: [newGuide, ...settingsForm.editorial_guides],
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0F2942] dark:border-amber-500 text-[#0F2942] dark:text-amber-300 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Editorial Guide
              </button>
            </div>

            {settingsForm.editorial_guides.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center text-slate-500">
                No custom editorial guides saved yet. Click &ldquo;Add Editorial Guide&rdquo; to publish an SEO/AdSense article.
              </div>
            ) : (
              <div className="space-y-4">
                {settingsForm.editorial_guides.map((guide, idx) => (
                  <div
                    key={guide.id || idx}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        Guide #{idx + 1} · {guide.published ? 'PUBLISHED' : 'DRAFT'}
                      </span>
                      <div className="flex items-center gap-3">
                        <label className="inline-flex items-center gap-1.5 font-semibold">
                          <input
                            type="checkbox"
                            checked={guide.published}
                            onChange={(e) => {
                              const next = [...settingsForm.editorial_guides];
                              next[idx] = {
                                ...guide,
                                published: e.target.checked,
                                updated_at: new Date().toISOString().slice(0, 10),
                              };
                              setSettingsForm({ ...settingsForm, editorial_guides: next });
                            }}
                          />
                          Published Live
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const next = settingsForm.editorial_guides.filter((_, i) => i !== idx);
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-300 text-rose-600 dark:border-rose-800 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-semibold mb-1">URL Slug</label>
                        <input
                          value={guide.slug}
                          onChange={(e) => {
                            const next = [...settingsForm.editorial_guides];
                            next[idx] = {
                              ...guide,
                              slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
                            };
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Category</label>
                        <input
                          value={guide.category}
                          onChange={(e) => {
                            const next = [...settingsForm.editorial_guides];
                            next[idx] = { ...guide, category: e.target.value };
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Read Time (minutes)</label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={guide.read_time_minutes}
                          onChange={(e) => {
                            const next = [...settingsForm.editorial_guides];
                            next[idx] = { ...guide, read_time_minutes: Math.max(1, Number(e.target.value) || 5) };
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-semibold mb-1">Title (English)</label>
                        <input
                          value={guide.title_en}
                          onChange={(e) => {
                            const next = [...settingsForm.editorial_guides];
                            next[idx] = { ...guide, title_en: e.target.value };
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Title (French)</label>
                        <input
                          value={guide.title_fr}
                          onChange={(e) => {
                            const next = [...settingsForm.editorial_guides];
                            next[idx] = { ...guide, title_fr: e.target.value };
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Summary / Excerpt (EN)</label>
                        <textarea
                          rows={2}
                          value={guide.summary_en}
                          onChange={(e) => {
                            const next = [...settingsForm.editorial_guides];
                            next[idx] = { ...guide, summary_en: e.target.value };
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Summary / Excerpt (FR)</label>
                        <textarea
                          rows={2}
                          value={guide.summary_fr}
                          onChange={(e) => {
                            const next = [...settingsForm.editorial_guides];
                            next[idx] = { ...guide, summary_fr: e.target.value };
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Full Article Body (EN — blank line between paragraphs)</label>
                        <textarea
                          rows={5}
                          value={guide.body_en}
                          onChange={(e) => {
                            const next = [...settingsForm.editorial_guides];
                            next[idx] = {
                              ...guide,
                              body_en: e.target.value,
                              updated_at: new Date().toISOString().slice(0, 10),
                            };
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Full Article Body (FR — ligne vide entre paragraphes)</label>
                        <textarea
                          rows={5}
                          value={guide.body_fr}
                          onChange={(e) => {
                            const next = [...settingsForm.editorial_guides];
                            next[idx] = {
                              ...guide,
                              body_fr: e.target.value,
                              updated_at: new Date().toISOString().slice(0, 10),
                            };
                            setSettingsForm({ ...settingsForm, editorial_guides: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Public Website, PWA, Guides & SEO Settings'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'website_seo' && settingsForm && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 text-xs mt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                <Mail className="w-4 h-4" />
                Contact Form SMTP Configuration (Exclusive Email Delivery)
              </h2>
              <p className="text-slate-600 dark:text-slate-400 mt-1">
                The public contact form sends exclusively via SMTP to{' '}
                <strong className="font-mono">{settingsForm.support_email || smtpForm.smtp_from_override || 'your Support Email'}</strong>
                . If SMTP is not configured, visitors receive a clear notice and messages are never silently dropped or faked. Passwords are AES-256-GCM encrypted at rest.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded text-[11px] font-bold shrink-0 ${
                smtpForm.smtp_host_override && smtpForm.smtp_user_override && smtpForm.smtp_pass_configured
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              {smtpForm.smtp_host_override && smtpForm.smtp_user_override && smtpForm.smtp_pass_configured
                ? 'SMTP CONFIGURED'
                : 'SMTP REQUIRED'}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">SMTP Host</label>
              <input
                placeholder="smtp.zoho.com / smtp.gmail.com / mail.yourdomain.com"
                value={smtpForm.smtp_host_override}
                onChange={(e) => setSmtpForm({ ...smtpForm, smtp_host_override: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">SMTP Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={smtpForm.smtp_port_override}
                onChange={(e) => setSmtpForm({ ...smtpForm, smtp_port_override: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={smtpForm.smtp_secure_override === 1}
                  onChange={(e) => setSmtpForm({ ...smtpForm, smtp_secure_override: e.target.checked ? 1 : 0 })}
                />
                Use Implicit TLS / SSL (port 465)
              </label>
            </div>
            <div>
              <label className="block font-semibold mb-1">SMTP Username</label>
              <input
                autoComplete="off"
                placeholder="contact@yourdomain.com"
                value={smtpForm.smtp_user_override}
                onChange={(e) => setSmtpForm({ ...smtpForm, smtp_user_override: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                SMTP Password {smtpForm.smtp_pass_configured ? '(Saved & Encrypted)' : ''}
              </label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder={smtpForm.smtp_pass_masked || 'Enter SMTP password or app password'}
                value={smtpPassInput}
                onChange={(e) => setSmtpPassInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">From Address</label>
              <input
                placeholder="noreply@yourdomain.com"
                value={smtpForm.smtp_from_override}
                onChange={(e) => setSmtpForm({ ...smtpForm, smtp_from_override: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Sender Display Name</label>
              <input
                value={smtpForm.smtp_sender_name}
                onChange={(e) => setSmtpForm({ ...smtpForm, smtp_sender_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2 flex flex-wrap items-end gap-2">
              <button
                type="button"
                disabled={smtpSaving}
                onClick={() => saveSmtpSettings(false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
              >
                <Save className="w-3.5 h-3.5" />
                {smtpSaving ? 'Saving SMTP...' : 'Save SMTP Settings'}
              </button>
              {smtpForm.smtp_pass_configured && (
                <button
                  type="button"
                  disabled={smtpSaving}
                  onClick={() => saveSmtpSettings(true)}
                  className="px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold"
                >
                  Clear Stored Password
                </button>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block font-semibold mb-1">Test Recipient Email (optional)</label>
              <input
                type="email"
                placeholder="admin@yourdomain.com"
                value={smtpTestEmail}
                onChange={(e) => setSmtpTestEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="button"
              disabled={smtpTesting}
              onClick={handleTestSmtpConnection}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {smtpTesting ? 'Testing SMTP...' : 'Test SMTP Connection'}
            </button>
          </div>
          {smtpTestResult && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium ${
                smtpTestResult.ok
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300'
              }`}
            >
              {smtpTestResult.message}
            </div>
          )}
        </div>
      )}

      {subTab === 'inquiries' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold">Public Contact &amp; Support Inquiries (SMTP-Delivered)</h2>
            <button
              type="button"
              onClick={() => setSubTab('website_seo')}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Configure Contact Form SMTP
            </button>
          </div>
          {inquiries.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              No SMTP-delivered contact inquiries logged yet.
            </div>
          ) : (
            <div className="space-y-3">
              {inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-[#0F2942] dark:text-amber-400">{inq.reference_code}</span>
                      <span className="mx-2 text-slate-400">·</span>
                      <span className="font-semibold text-sm text-slate-900 dark:text-white">{inq.subject}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded font-semibold bg-slate-100 dark:bg-slate-800">
                      {inq.status} · {inq.inquiry_type}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">{inq.message}</p>
                  <div className="text-slate-500 flex flex-wrap gap-4">
                    <span>From: {inq.full_name} ({inq.email})</span>
                    {inq.phone && <span>Phone: {inq.phone}</span>}
                    {inq.school_name && <span>School: {inq.school_name}</span>}
                    <span>Submitted: {inq.created_at}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <input
                      placeholder="Internal admin resolution notes..."
                      value={inquiryNotes[inq.id] ?? inq.admin_notes ?? ''}
                      onChange={(e) => setInquiryNotes({ ...inquiryNotes, [inq.id]: e.target.value })}
                      className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        setReplyModal({
                          inquiryId: inq.id,
                          email: inq.email,
                          fullName: inq.full_name,
                          referenceCode: inq.reference_code,
                          subject: `Re: ${inq.subject} [${inq.reference_code}]`,
                          message: '',
                          markResolved: true,
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Reply via Email
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => updateInquiryStatus(inq.id, 'IN_PROGRESS')}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                    >
                      Mark In Progress
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => updateInquiryStatus(inq.id, 'RESOLVED')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold"
                    >
                      Mark Resolved
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => updateInquiryStatus(inq.id, 'ARCHIVED')}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 font-semibold"
                    >
                      Archive
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDeleteInquiry(inq.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Subscription Expiry Notifications Ledger */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#0F2942] dark:text-amber-400" />
                  Subscription Expiry Notifications Ledger ({subNotifications.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automated &amp; manual bilingual expiry alerts deduplicated per subscription interval ({settingsForm?.expiry_reminder_days_csv || '14, 7, 3, 1, 0, -3'} days).
                </p>
              </div>
              <button
                type="button"
                disabled={runningReminders}
                onClick={runExpiryRemindersNow}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold hover:opacity-95 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runningReminders ? 'animate-spin' : ''}`} />
                {runningReminders ? 'Running Reminders...' : 'Run Expiry Reminders Now'}
              </button>
            </div>

            {subNotifications.length === 0 ? (
              <p className="text-xs text-slate-500">
                No subscription expiry notifications dispatched yet. Trigger a manual pass or wait for the scheduled cron run.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">School</th>
                      <th className="py-2 pr-3">Recipient</th>
                      <th className="py-2 pr-3">Interval</th>
                      <th className="py-2 pr-3">Locale</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Attempts</th>
                      <th className="py-2">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {subNotifications.map((sn) => (
                      <tr key={sn.id}>
                        <td className="py-2 pr-3 font-semibold">{sn.school_name || `School #${sn.school_id}`}</td>
                        <td className="py-2 pr-3 font-mono">{sn.recipient_email}</td>
                        <td className="py-2 pr-3 font-mono">{sn.interval_key}</td>
                        <td className="py-2 pr-3 uppercase font-mono">{sn.locale}</td>
                        <td className="py-2 pr-3">
                          <span
                            className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                              sn.status === 'SENT'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                                : sn.status === 'FAILED'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                            }`}
                          >
                            {sn.status}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums">
                          {sn.attempts}/{sn.max_attempts}
                        </td>
                        <td className="py-2 font-mono text-slate-500">{(sn.sent_at || sn.created_at || '').slice(0, 16)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'developer_api' && <DeveloperApiAdminPanel lang={lang} onNotify={onNotify} />}
      {subTab === 'education_levels' && (
        <EducationLevelsConfigPanel lang={lang} onNotify={onNotify} onRefreshSchools={onRefreshSchools} />
      )}
      {subTab === 'whatsapp_ai' && <SuperAdminWhatsappPanel lang={lang} onNotify={onNotify} />}
      {subTab === 'virtual_classroom' && <VirtualClassroomAdminPanel scope="super_admin" language={lang} />}

      {/* School Accounts & Parents Directory Modal */}
      {schoolAccountsModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold">
                  Accounts &amp; Temporary Passwords — {schoolAccountsModal.school.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Issue a temporary password for any parent, school owner, principal, or staff member. They will be forced to set a new password immediately on login.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSchoolAccountsModal(null)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(['parent', 'admins', 'staff', 'all'] as const).map((rf) => (
                <button
                  key={rf}
                  type="button"
                  onClick={() => void loadSchoolAccounts(schoolAccountsModal.school, rf, schoolAccountsModal.search)}
                  className={`px-3 py-1.5 rounded-lg font-semibold border ${
                    schoolAccountsModal.roleFilter === rf
                      ? 'bg-[#0F2942] text-white border-[#0F2942] dark:bg-amber-600 dark:border-amber-600'
                      : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {rf === 'parent' ? 'Parents' : rf === 'admins' ? 'Owners & Admins' : rf === 'staff' ? 'All Staff' : 'All Accounts'}
                </button>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadSchoolAccounts(
                    schoolAccountsModal.school,
                    schoolAccountsModal.roleFilter,
                    schoolAccountsModal.search
                  );
                }}
                className="flex flex-1 min-w-[200px] gap-1.5"
              >
                <input
                  value={schoolAccountsModal.search}
                  onChange={(e) =>
                    setSchoolAccountsModal((prev) => (prev ? { ...prev, search: e.target.value } : null))
                  }
                  placeholder="Search name, email, phone..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-white dark:bg-slate-700 font-semibold"
                >
                  Search
                </button>
              </form>
            </div>

            {schoolAccountsModal.loading ? (
              <p className="text-xs text-slate-500 py-6 text-center">Loading accounts...</p>
            ) : schoolAccountsModal.accounts.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No matching accounts found for this filter.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {schoolAccountsModal.accounts.map((acc) => (
                  <div key={acc.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold">{acc.full_name}</span>
                        <span className="font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                          {acc.role}
                        </span>
                        {Number(acc.must_change_password) === 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-semibold">
                            Must Change PW
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-slate-500">
                        {acc.email}
                        {acc.phone ? ` · ${acc.phone}` : ''}
                        {acc.last_login_at ? ` · Last login: ${acc.last_login_at.slice(0, 16)}` : ' · Never signed in'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCopiedTempPw(false);
                        setTempPwModal({
                          mode: 'school_user',
                          title: `Set Temporary Password — ${acc.full_name}`,
                          subtitle: `${acc.email} (${acc.role})`,
                          schoolId: schoolAccountsModal.school.id,
                          userId: acc.id,
                          customPassword: '',
                          issued: null,
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500 text-amber-800 dark:text-amber-300 font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Set Temp PW
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* One-Time Temporary Password Modal */}
      {tempPwModal && (
        <div className="fixed inset-0 z-[60] bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-600" />
                  {tempPwModal.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{tempPwModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setTempPwModal(null)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Close
              </button>
            </div>

            {!tempPwModal.issued ? (
              <div className="space-y-3 text-xs">
                <p className="text-slate-600 dark:text-slate-400">
                  Assign a custom temporary password (min 8 characters) or generate a strong one automatically. Existing sessions are revoked and the user will be forced to replace it immediately after login.
                </p>
                <input
                  type="text"
                  placeholder="Optional custom temporary password (8+ chars)"
                  value={tempPwModal.customPassword}
                  onChange={(e) =>
                    setTempPwModal((prev) => (prev ? { ...prev, customPassword: e.target.value } : null))
                  }
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <div className="flex flex-wrap gap-2 justify-end">
                  <button
                    type="button"
                    disabled={tempPwBusy || tempPwModal.customPassword.trim().length < 8}
                    onClick={() => void handleIssueTempPassword(false)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-50"
                  >
                    Use Custom Password
                  </button>
                  <button
                    type="button"
                    disabled={tempPwBusy}
                    onClick={() => void handleIssueTempPassword(true)}
                    className="px-3.5 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold disabled:opacity-50"
                  >
                    {tempPwBusy ? 'Issuing...' : 'Auto-Generate Temp PW'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 space-y-2">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    Copy this temporary password now — it is hashed on the server and will not be shown again.
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-950 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
                    <code className="font-mono text-sm font-bold select-all break-all">
                      {tempPwModal.issued.tempPassword}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(tempPwModal.issued!.tempPassword);
                        setCopiedTempPw(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 text-white dark:bg-amber-600 text-[11px] font-semibold shrink-0"
                    >
                      {copiedTempPw ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedTempPw ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-[11px] text-amber-900/80 dark:text-amber-300">
                    Account: <strong>{tempPwModal.issued.email}</strong> ({tempPwModal.issued.role}) · Mandatory password change on login: <strong>Enabled</strong>
                    {tempPwModal.issued.pendingActivation
                      ? ' · Applied once the school application is activated.'
                      : ''}
                  </p>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setTempPwModal(null)}
                    className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {replyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold">Reply to Inquiry</h3>
                <p className="text-slate-500 mt-0.5">
                  To: <strong>{replyModal.fullName}</strong> ({replyModal.email}) · Ref {replyModal.referenceCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyModal(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block font-semibold mb-1">Subject</label>
                <input
                  value={replyModal.subject}
                  onChange={(e) => setReplyModal({ ...replyModal, subject: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Message</label>
                <textarea
                  rows={5}
                  placeholder="Write your reply..."
                  value={replyModal.message}
                  onChange={(e) => setReplyModal({ ...replyModal, message: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replyModal.markResolved}
                  onChange={(e) => setReplyModal({ ...replyModal, markResolved: e.target.checked })}
                />
                <span>Mark inquiry as RESOLVED after sending</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReplyModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || replyModal.message.trim().length < 3}
                onClick={handleSendInquiryReply}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold disabled:opacity-50"
              >
                <Mail className="w-3.5 h-3.5" />
                {saving ? 'Sending...' : 'Send Reply'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
