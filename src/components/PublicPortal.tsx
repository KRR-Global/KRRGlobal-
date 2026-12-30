import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  FileCheck2,
  Globe,
  HelpCircle,
  Layers,
  Mail,
  MapPin,
  Menu,
  Moon,
  Phone,
  Search,
  ShieldCheck,
  Smartphone,
  Sun,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { apiJson, setAuthToken } from '../api';
import { DEFAULT_SAAS_PLANS, DEFAULT_SAAS_SETTINGS } from '../defaults/publicCatalogDefaults';
import { formatMoney, Lang, t } from '../i18n';
import { buildPublicPath, parsePublicLocation, type PlatformPublicView } from '../routing';
import type {
  AcademicClass,
  AuthPortalSettings,
  EducationPathway,
  EducationStream,
  PublicPage,
  PublicPortalDirectoryItem,
  RegistrationPolicySettings,
  SaasPublicSettings,
  SaasSubscriptionPlan,
  School,
  SchoolEvent,
  TechnicalTrade,
  User,
  WebsiteAdSettings,
} from '../types';
import { DeveloperApiPortal } from './DeveloperApiPortal';
import { PUBLIC_GUIDE_ARTICLES, PublicGuidesView } from './PublicGuidesView';
import { PWAInstallButton } from './PWAInstallBanner';
import { ResilientImage } from './ResilientImage';
import { SaasOnboardingWizard } from './SaasOnboardingWizard';
import { isPlaceholderSupportPhone } from '../utils/contactHelpers';

function AdSenseUnit({ slotKey, pubId }: { slotKey: string; pubId: string }) {
  useEffect(() => {
    try {
      const w = window as unknown as { adsbygoogle?: Array<Record<string, unknown>> };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
    } catch {
      // Ignore if blocked by browser ad-blocker or not yet initialized
    }
  }, [slotKey, pubId]);

  return (
    <aside
      aria-label="Advertisement"
      data-adsense-slot={slotKey}
      data-ad-client={pubId}
      className="max-w-5xl mx-auto px-4 sm:px-6 my-6"
    >
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-4 text-center">
        <p className="text-[10px] uppercase tracking-widest text-slate-400 mb-2">Advertisement</p>
        <ins
          className="adsbygoogle block min-h-[90px]"
          style={{ display: 'block' }}
          data-ad-client={pubId}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
}

interface PublicPortalProps {
  lang: Lang;
  onChangeLang: (lang: Lang) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  needsSetup: boolean;
  hasBootstrapPasscodeEnv: boolean;
  initialVerifyCode?: string;
  initialSchoolSlug?: string;
  initialPageSlug?: string;
  initialView?: string;
  initialResetToken?: string;
  initialActivateToken?: string;
  initialPortalSlug?: string;
  initialAuthAction?: AuthTab;
  platformInitialized?: boolean;
  bootstrapError?: string;
  initialAuthNotice?: string;
  onAuthenticated: (user: User, school: School | null) => void;
}

interface PublicSchoolProfileData {
  school: School;
  announcements: Array<{ id: number; title: string; body: string; created_at: string }>;
  events?: SchoolEvent[];
  classes: AcademicClass[];
  pathways: EducationPathway[];
  trades?: TechnicalTrade[];
  streams?: EducationStream[];
  branding: Record<string, string>;
  pages: PublicPage[];
  publishedFeeSchedule: {
    id: number;
    title: string;
    version: number;
    snapshot_json: string;
    published_at: string;
    academic_year_name: string;
  } | null;
  advertising: WebsiteAdSettings;
}

type AuthTab = 'signin' | 'register_parent' | 'setup' | 'forgot_password' | 'reset_password' | 'activate_account';
type PublicView = PlatformPublicView;

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = content;
}

function upsertLink(rel: string, href: string, hreflang?: string) {
  const selector = hreflang ? `link[rel="${rel}"][hreflang="${hreflang}"]` : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.querySelector<HTMLLinkElement>(selector);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    if (hreflang) el.hreflang = hreflang;
    document.head.appendChild(el);
  }
  el.href = href;
}

export function PublicPortal({
  lang,
  onChangeLang,
  theme,
  onToggleTheme,
  needsSetup,
  hasBootstrapPasscodeEnv,
  initialVerifyCode,
  initialSchoolSlug,
  initialPageSlug,
  initialView,
  initialResetToken,
  initialActivateToken,
  initialPortalSlug,
  initialAuthAction,
  platformInitialized: platformInitializedProp = true,
  bootstrapError = '',
  initialAuthNotice,
  onAuthenticated,
}: PublicPortalProps) {
  const [saasSettings, setSaasSettings] = useState<SaasPublicSettings>(DEFAULT_SAAS_SETTINGS);
  const [plans, setPlans] = useState<SaasSubscriptionPlan[]>(DEFAULT_SAAS_PLANS);
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedPublicSchool, setSelectedPublicSchool] = useState<PublicSchoolProfileData | null>(null);
  const [activePublicPageSlug, setActivePublicPageSlug] = useState<string>(initialPageSlug || 'home');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const resolvedInitialView: PublicView = (
    [
      'about',
      'features',
      'academics',
      'schools',
      'pricing',
      'faq',
      'contact',
      'privacy',
      'terms',
      'payment-policy',
      'verify',
      'developers',
      'guides',
    ].includes(initialView || '')
      ? initialView
      : initialVerifyCode
        ? 'verify'
        : 'home'
  ) as PublicView;

  const [publicView, setPublicView] = useState<PublicView>(resolvedInitialView);
  const [selectedGuideId, setSelectedGuideId] = useState<string | undefined>(undefined);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [schoolDirSearch, setSchoolDirSearch] = useState('');
  const [contactForm, setContactForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    schoolName: '',
    inquiryType: 'GENERAL_SUPPORT',
    subject: '',
    message: '',
  });
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState('');
  const [contactSuccessRef, setContactSuccessRef] = useState('');

  const [wizardState, setWizardState] = useState<{
    open: boolean;
    mode: 'onboard' | 'track';
    planId: number | null;
  }>({
    open: initialView === 'onboard' || initialView === 'track',
    mode: initialView === 'track' ? 'track' : 'onboard',
    planId: null,
  });

  const [cookieDismissed, setCookieDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('krr_cookie_consent_ack') === '1';
    } catch {
      return false;
    }
  });

  const [verifyCode, setVerifyCode] = useState(initialVerifyCode || '');
  const [verifyResult, setVerifyResult] = useState<{
    checked: boolean;
    verified: boolean;
    kind?: 'receipt' | 'report_card' | 'certificate';
    receipt?: Record<string, unknown>;
    reportCard?: Record<string, unknown>;
    certificate?: Record<string, unknown>;
    error?: string;
  } | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(
    Boolean(initialResetToken || initialActivateToken || initialPortalSlug || initialAuthAction || initialAuthNotice)
  );
  const [authTab, setAuthTab] = useState<AuthTab>(
    initialActivateToken
      ? 'activate_account'
      : initialResetToken
        ? 'reset_password'
        : initialAuthAction
          ? initialAuthAction
          : needsSetup
            ? 'setup'
            : 'signin'
  );
  const [activePortalSlug, setActivePortalSlug] = useState<string>(initialPortalSlug || '');
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState(initialAuthNotice || '');
  const [authBusy, setAuthBusy] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [portalDirectory, setPortalDirectory] = useState<PublicPortalDirectoryItem[]>([]);
  const [portalEntryInit, setPortalEntryInit] = useState<boolean>(platformInitializedProp);
  const [authPortalSettings, setAuthPortalSettings] = useState<AuthPortalSettings>({
    portal_title: 'KRR GLOBAL Academic Portal',
    welcome_headline_en: 'Welcome to the Official Academic Portal',
    welcome_headline_fr: 'Bienvenue sur le Portail Académique Officiel',
    welcome_subtitle_en:
      'Please sign in with your verified institutional credentials to access your authorized academic dashboard.',
    welcome_subtitle_fr:
      'Veuillez vous connecter avec vos identifiants institutionnels vérifiés pour accéder à votre espace autorisé.',
    support_notice:
      'Institutional staff, teacher, and student accounts are centrally provisioned by authorized school administrators.',
    show_duty_post_cards: true,
    allow_username_login: true,
  });
  const [regPolicy, setRegPolicy] = useState<RegistrationPolicySettings>({
    parent_registration_enabled: true,
    parent_require_email_verification: false,
    parent_require_approval: false,
    parent_link_requires_approval: true,
    allow_direct_student_portal_reg: false,
  });

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken || '');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [activateToken, setActivateToken] = useState(initialActivateToken || '');
  const [activateNewPassword, setActivateNewPassword] = useState('');
  const [activateConfirmPassword, setActivateConfirmPassword] = useState('');

  const [setupForm, setSetupForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    bootstrapPasscode: '',
  });

  const [parentForm, setParentForm] = useState({
    schoolId: '',
    fullName: '',
    email: '',
    phone: '',
    whatsappNumber: '',
    address: '',
    emergencyContact: '',
    password: '',
    studentRegNo: '',
    studentName: '',
    relationship: 'PARENT',
  });

  async function loadSaasPortal(attempt = 0) {
    try {
      const data = await apiJson<{ settings: SaasPublicSettings; plans: SaasSubscriptionPlan[] }>('/api/public/saas-portal');
      if (data?.settings) {
        setSaasSettings((prev) => ({
          ...prev,
          ...data.settings,
          features: Array.isArray(data.settings.features) ? data.settings.features : prev.features,
          benefits: Array.isArray(data.settings.benefits) ? data.settings.benefits : prev.benefits,
          onboarding_steps: Array.isArray(data.settings.onboarding_steps)
            ? data.settings.onboarding_steps
            : prev.onboarding_steps,
          faqs: Array.isArray(data.settings.faqs) ? data.settings.faqs : prev.faqs,
        }));
      }
      if (Array.isArray(data?.plans)) {
        setPlans(data.plans);
      }
    } catch {
      if (attempt < 1) {
        window.setTimeout(() => {
          void loadSaasPortal(attempt + 1);
        }, 1500);
      }
    }
  }

  async function loadPublicSchools() {
    try {
      const data = await apiJson<{ schools: School[] }>('/api/public/schools');
      setSchools(data.schools);
      if (data.schools.length > 0 && !parentForm.schoolId) {
        setParentForm((prev) => ({ ...prev, schoolId: String(data.schools[0].id) }));
      }
    } catch {
      // non-fatal
    }
  }

  async function loadPortalEntry() {
    try {
      const data = await apiJson<{
        platformInitialized: boolean;
        authPortalSettings: AuthPortalSettings;
        registrationPolicy: RegistrationPolicySettings;
        portals: PublicPortalDirectoryItem[];
      }>('/api/public/portal-entry');
      setPortalEntryInit(Boolean(data.platformInitialized));
      if (data.authPortalSettings) setAuthPortalSettings(data.authPortalSettings);
      if (data.registrationPolicy) setRegPolicy(data.registrationPolicy);
      if (Array.isArray(data.portals)) setPortalDirectory(data.portals);
    } catch {
      // non-fatal fallback to defaults
    }
  }

  async function loadSchoolProfile(slug: string, pageSlugOverride?: string, skipPushState = false) {
    try {
      const data = await apiJson<PublicSchoolProfileData>(`/api/public/schools/${encodeURIComponent(slug)}`);
      const targetPage = pageSlugOverride || initialPageSlug || 'home';
      setSelectedPublicSchool(data);
      setActivePublicPageSlug(targetPage);
      setMobileNavOpen(false);
      if (!skipPushState) {
        const nextUrl = buildPublicPath({ schoolSlug: data.school.slug, pageSlug: targetPage });
        if (window.location.pathname + window.location.search !== nextUrl) {
          window.history.pushState(null, '', nextUrl);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (data.school.seo_title || data.school.name) {
        document.title = data.school.seo_title || `${data.school.name} — ${saasSettings.platform_name}`;
      }
      const fav = data.branding?.FAVICON || data.school.favicon_url;
      if (fav) {
        let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
        if (!iconLink) {
          iconLink = document.createElement('link');
          iconLink.rel = 'icon';
          document.head.appendChild(iconLink);
        }
        iconLink.href = fav;
      }
    } catch {
      // ignore missing slug
    }
  }

  function selectSchoolPage(pageSlug: string) {
    setActivePublicPageSlug(pageSlug);
    if (selectedPublicSchool) {
      const nextUrl = buildPublicPath({ schoolSlug: selectedPublicSchool.school.slug, pageSlug });
      if (window.location.pathname + window.location.search !== nextUrl) {
        window.history.pushState(null, '', nextUrl);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleVerifyReceipt(codeOverride?: string) {
    const code = (codeOverride ?? verifyCode).trim();
    if (!code) return;
    if (/^(KRR-CERT-|CERT-)/i.test(code)) {
      try {
        const data = await apiJson<{ verified: boolean; certificate: Record<string, unknown> }>(
          `/api/public/verify-certificate/${encodeURIComponent(code)}`
        );
        setVerifyResult({ checked: true, verified: data.verified, kind: 'certificate', certificate: data.certificate });
      } catch (err) {
        setVerifyResult({ checked: true, verified: false, kind: 'certificate', error: (err as Error).message });
      }
      return;
    }
    if (/^KRR-RC-/i.test(code)) {
      try {
        const data = await apiJson<{ verified: boolean; reportCard: Record<string, unknown> }>(
          `/api/public/verify-report-card/${encodeURIComponent(code)}`
        );
        setVerifyResult({ checked: true, verified: data.verified, kind: 'report_card', reportCard: data.reportCard });
      } catch (err) {
        setVerifyResult({ checked: true, verified: false, kind: 'report_card', error: (err as Error).message });
      }
      return;
    }
    try {
      const data = await apiJson<{ verified: boolean; receipt: Record<string, unknown> }>(
        `/api/public/verify-receipt/${encodeURIComponent(code)}`
      );
      setVerifyResult({ checked: true, verified: true, kind: 'receipt', receipt: data.receipt });
    } catch (err) {
      setVerifyResult({ checked: true, verified: false, kind: 'receipt', error: (err as Error).message });
    }
  }

  useEffect(() => {
    loadSaasPortal();
    loadPublicSchools();
    loadPortalEntry();
    if (initialVerifyCode) {
      handleVerifyReceipt(initialVerifyCode);
    }
    if (initialSchoolSlug) {
      loadSchoolProfile(initialSchoolSlug, initialPageSlug || 'home', true);
    }

    const onPopState = () => {
      const parsed = parsePublicLocation();
      setMobileNavOpen(false);
      if (parsed.schoolSlug) {
        loadSchoolProfile(parsed.schoolSlug, parsed.pageSlug || 'home', true);
      } else {
        setSelectedPublicSchool(null);
        setPublicView(parsed.view);
      }
      if (parsed.modalAction) {
        setWizardState({ open: true, mode: parsed.modalAction, planId: null });
      }
      if (parsed.verifyCode) {
        setVerifyCode(parsed.verifyCode);
        handleVerifyReceipt(parsed.verifyCode);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    setPortalEntryInit(platformInitializedProp);
  }, [platformInitializedProp]);

  useEffect(() => {
    if (needsSetup && !initialResetToken && !initialActivateToken && !initialPortalSlug) setAuthTab('setup');
  }, [needsSetup, initialResetToken, initialActivateToken, initialPortalSlug]);

  useEffect(() => {
    if (initialAuthNotice) {
      setAuthNotice(initialAuthNotice);
      setAuthModalOpen(true);
    }
  }, [initialAuthNotice]);

  // Dynamic SEO metadata, canonical, OG tags, robots & JSON-LD driven by Super Admin settings or active school
  useEffect(() => {
    const origin = saasSettings.canonical_base_url?.replace(/\/$/, '') || window.location.origin;
    const isPrivateOrModalView = Boolean(
      authModalOpen || wizardState.open || initialVerifyCode || verifyResult || initialResetToken || initialActivateToken
    );
    upsertMeta('name', 'robots', isPrivateOrModalView ? 'noindex, nofollow' : saasSettings.robots_directive || 'index, follow');

    if (selectedPublicSchool) {
      const sc = selectedPublicSchool.school;
      const page = selectedPublicSchool.pages.find((p) => p.slug === activePublicPageSlug);
      const pageTitle = page ? (lang === 'fr' ? page.title_fr || page.title_en : page.title_en) : '';
      const fullTitle =
        page?.seo_title ||
        (pageTitle && activePublicPageSlug !== 'home'
          ? `${pageTitle} — ${sc.name}`
          : sc.seo_title || `${sc.name} — ${saasSettings.platform_name}`);
      const desc =
        page?.seo_description ||
        (page ? (lang === 'fr' ? page.summary_fr || page.summary_en : page.summary_en) : '') ||
        sc.seo_description ||
        sc.public_description ||
        `${sc.name} school admissions, programmes, fees & verification portal.`;

      const canonicalUrl = `${origin}${buildPublicPath({ schoolSlug: sc.slug, pageSlug: activePublicPageSlug })}`;
      document.title = fullTitle;
      upsertMeta('name', 'description', desc.slice(0, 160));
      upsertMeta('property', 'og:title', fullTitle);
      upsertMeta('property', 'og:description', desc.slice(0, 200));
      upsertMeta('property', 'og:url', canonicalUrl);
      upsertLink('canonical', canonicalUrl);
      upsertLink('alternate', canonicalUrl, 'en');
      upsertLink('alternate', canonicalUrl, 'fr');
      upsertLink('alternate', canonicalUrl, 'x-default');

      const ld: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'EducationalOrganization',
        name: sc.name,
        url: canonicalUrl,
      };
      if (desc) ld.description = desc;
      if (sc.email) ld.email = sc.email;
      if (sc.phone) ld.telephone = sc.phone;

      let ldScript = document.getElementById('krr-dynamic-jsonld') as HTMLScriptElement | null;
      if (!ldScript) {
        ldScript = document.createElement('script');
        ldScript.id = 'krr-dynamic-jsonld';
        ldScript.type = 'application/ld+json';
        document.head.appendChild(ldScript);
      }
      ldScript.textContent = JSON.stringify(ld);
    } else {
      const viewLabelMap: Record<PublicView, string> = {
        home: saasSettings.seo_title || `${saasSettings.platform_name} – School Management SaaS Platform`,
        about: `About Us — ${saasSettings.platform_name}`,
        features: `Platform Features — ${saasSettings.platform_name}`,
        academics: `Bilingual & Technical Academic Pathways — ${saasSettings.platform_name}`,
        schools: `Partner Schools Directory — ${saasSettings.platform_name}`,
        pricing: `Subscription Plans & Pricing — ${saasSettings.platform_name}`,
        faq: `Frequently Asked Questions — ${saasSettings.platform_name}`,
        contact: `Contact & Support — ${saasSettings.platform_name}`,
        privacy: `Privacy Policy — ${saasSettings.platform_name}`,
        terms: `Terms & Conditions — ${saasSettings.platform_name}`,
        'payment-policy': `Subscription & Payment Policy — ${saasSettings.platform_name}`,
        verify: `Verify Official Receipt or Report Card — ${saasSettings.platform_name}`,
        developers: `Developer API Marketplace & Docs — ${saasSettings.platform_name}`,
        guides: `Guides & Resources — ${saasSettings.platform_name}`,
      };
      const title = viewLabelMap[publicView] || saasSettings.seo_title;
      const desc = saasSettings.seo_meta_description || DEFAULT_SAAS_SETTINGS.seo_meta_description;
      const canonicalUrl = `${origin}${buildPublicPath({ view: publicView })}`;

      const ogImageRaw = saasSettings.og_image_url || '/assets/aistudio/KRR_Global_Education_Branding_Suite_3039b553.png';
      const resolvedOgImage = /^https?:\/\//i.test(ogImageRaw)
        ? ogImageRaw
        : `${origin}${ogImageRaw.startsWith('/') ? '' : '/'}${ogImageRaw}`;

      document.title = title;
      upsertMeta('name', 'description', desc.slice(0, 160));
      if (saasSettings.seo_keywords) upsertMeta('name', 'keywords', saasSettings.seo_keywords);
      upsertMeta('property', 'og:title', saasSettings.og_title || title);
      upsertMeta('property', 'og:description', (saasSettings.og_description || desc).slice(0, 200));
      upsertMeta('property', 'og:url', canonicalUrl);
      upsertMeta('property', 'og:image', resolvedOgImage);
      upsertMeta('name', 'twitter:title', title);
      upsertMeta('name', 'twitter:description', desc.slice(0, 160));
      upsertMeta('name', 'twitter:image', resolvedOgImage);
      if (saasSettings.pwa_settings?.theme_color) {
        upsertMeta('name', 'theme-color', saasSettings.pwa_settings.theme_color);
      }
      if (saasSettings.pwa_settings?.short_name) {
        upsertMeta('name', 'apple-mobile-web-app-title', saasSettings.pwa_settings.short_name);
      }
      upsertLink('icon', '/favicon.ico');
      upsertLink('canonical', canonicalUrl);
      upsertLink('alternate', canonicalUrl, 'en');
      upsertLink('alternate', canonicalUrl, 'fr');
      upsertLink('alternate', canonicalUrl, 'x-default');

      const appNode: Record<string, unknown> = {
        '@type': 'SoftwareApplication',
        name: saasSettings.platform_name,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        description: desc,
        url: origin,
        image: resolvedOgImage,
        provider: {
          '@type': 'Organization',
          name: saasSettings.company_legal_name || saasSettings.platform_name,
          logo: `${origin}/assets/aistudio/KRR_Global_Education_Emblem_fc14f529.png`,
          email: saasSettings.support_email,
          ...(saasSettings.support_phone && !isPlaceholderSupportPhone(saasSettings.support_phone)
            ? { telephone: saasSettings.support_phone }
            : {}),
        },
      };
      if (plans.length > 0) {
        appNode.offers = plans.map((p) => ({
          '@type': 'Offer',
          name: p.name_en,
          price: p.price,
          priceCurrency: p.currency,
        }));
      }

      const graph: Array<Record<string, unknown>> = [appNode];
      if (saasSettings.faqs.length > 0 && (publicView === 'home' || publicView === 'faq')) {
        graph.push({
          '@type': 'FAQPage',
          mainEntity: saasSettings.faqs.map((faq) => ({
            '@type': 'Question',
            name: lang === 'fr' ? faq.q_fr || faq.q_en : faq.q_en,
            acceptedAnswer: {
              '@type': 'Answer',
              text: lang === 'fr' ? faq.a_fr || faq.a_en : faq.a_en,
            },
          })),
        });
      }
      if (publicView === 'guides') {
        const customPublished = (saasSettings.editorial_guides || []).filter((g) => g.published !== false);
        for (const g of customPublished) {
          graph.push({
            '@type': 'Article',
            headline: lang === 'fr' ? g.title_fr || g.title_en : g.title_en,
            description: lang === 'fr' ? g.summary_fr || g.summary_en : g.summary_en,
            dateModified: g.updated_at,
            author: { '@type': 'Organization', name: `${saasSettings.platform_name} Editorial Desk` },
            publisher: {
              '@type': 'Organization',
              name: saasSettings.platform_name,
              logo: {
                '@type': 'ImageObject',
                url: `${origin}/assets/aistudio/KRR_Global_Education_Emblem_fc14f529.png`,
              },
            },
          });
        }
        for (const art of PUBLIC_GUIDE_ARTICLES) {
          graph.push({
            '@type': 'Article',
            headline: lang === 'fr' ? art.titleFr : art.titleEn,
            description: lang === 'fr' ? art.summaryFr : art.summaryEn,
            dateModified: art.updatedAt,
            author: {
              '@type': 'Organization',
              name: lang === 'fr' ? art.authorFr : art.authorEn,
            },
            publisher: {
              '@type': 'Organization',
              name: saasSettings.platform_name,
              logo: {
                '@type': 'ImageObject',
                url: `${origin}/assets/aistudio/KRR_Global_Education_Emblem_fc14f529.png`,
              },
            },
          });
        }
      }

      const ld: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@graph': graph,
      };

      let ldScript = document.getElementById('krr-dynamic-jsonld') as HTMLScriptElement | null;
      if (!ldScript) {
        ldScript = document.createElement('script');
        ldScript.id = 'krr-dynamic-jsonld';
        ldScript.type = 'application/ld+json';
        document.head.appendChild(ldScript);
      }
      ldScript.textContent = JSON.stringify(ld);
    }
  }, [
    saasSettings,
    plans,
    selectedPublicSchool,
    activePublicPageSlug,
    publicView,
    lang,
    authModalOpen,
    wizardState.open,
    initialVerifyCode,
    verifyResult,
    initialResetToken,
    initialActivateToken,
  ]);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      const data = await apiJson<{ token: string; user: User; school: School | null }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: loginEmail,
          email: loginEmail,
          password: loginPassword,
          targetPortalSlug: activePortalSlug || undefined,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user, data.school);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      const res = await apiJson<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setAuthNotice(res.message);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      await apiJson('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, newPassword: resetNewPassword }),
      });
      setAuthNotice('Password reset successfully. Sign in below with your new password.');
      setResetNewPassword('');
      setAuthTab('signin');
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleActivateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    if (activateNewPassword !== activateConfirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      await apiJson('/api/auth/activate-account', {
        method: 'POST',
        body: JSON.stringify({ token: activateToken, newPassword: activateNewPassword }),
      });
      setAuthNotice('Account activated successfully. Sign in below with your new password.');
      setActivateNewPassword('');
      setActivateConfirmPassword('');
      setAuthTab('signin');
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSetupSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const data = await apiJson<{ token: string; user: User }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ ...setupForm, language: lang }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user, null);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleParentRegSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      const data = await apiJson<{
        token?: string;
        user: User;
        school: School;
        requiresEmailVerification?: boolean;
        requiresApproval?: boolean;
        linkRequestCreated?: boolean;
        message?: string;
      }>('/api/auth/register-parent', {
        method: 'POST',
        body: JSON.stringify({ ...parentForm, schoolId: Number(parentForm.schoolId), language: lang }),
      });
      if (data.token) {
        setAuthToken(data.token);
        onAuthenticated(data.user, data.school);
      } else {
        setAuthNotice(
          data.message ||
            'Parent account created. Please complete verification/approval before signing in.'
        );
        setAuthTab('signin');
      }
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleContactSubmit(e: React.FormEvent) {
    e.preventDefault();
    setContactError('');
    setContactSuccessRef('');
    setContactBusy(true);
    try {
      const res = await apiJson<{ referenceCode: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify(contactForm),
      });
      setContactSuccessRef(res.referenceCode);
      setContactForm({
        fullName: '',
        email: '',
        phone: '',
        schoolName: '',
        inquiryType: 'GENERAL_SUPPORT',
        subject: '',
        message: '',
      });
    } catch (err) {
      setContactError((err as Error).message);
    } finally {
      setContactBusy(false);
    }
  }

  function openAuth(tab: AuthTab) {
    setAuthTab(tab);
    setAuthError('');
    setAuthNotice('');
    setAuthModalOpen(true);
  }

  function openOnboarding(planId: number | null = null, mode: 'onboard' | 'track' = 'onboard') {
    setWizardState({ open: true, mode, planId });
  }

  function navigateSection(view: PublicView, hashId?: string) {
    setSelectedPublicSchool(null);
    setMobileNavOpen(false);
    const nextUrl = buildPublicPath({ view, hash: view === 'home' ? hashId : undefined });
    if (window.location.pathname + window.location.search + window.location.hash !== nextUrl) {
      window.history.pushState(null, '', nextUrl);
    }
    if (view === 'home' && hashId) {
      setPublicView('home');
      setTimeout(() => {
        document.getElementById(hashId)?.scrollIntoView({ behavior: 'smooth' });
      }, 40);
    } else {
      setPublicView(view);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  const vis = saasSettings.visible_sections || {};
  const isMicrositeRestrictedPage =
    selectedPublicSchool !== null &&
    (activePublicPageSlug === 'verify' || activePublicPageSlug === 'admissions' || activePublicPageSlug === 'contact');

  const activeAdPublisherId = selectedPublicSchool
    ? selectedPublicSchool.advertising?.ads_enabled
      ? selectedPublicSchool.advertising.adsense_publisher_id
      : ''
    : saasSettings.adsense_enabled
      ? saasSettings.adsense_publisher_id
      : '';

  const showCommercialAds = Boolean(
    activeAdPublisherId &&
      /^ca-pub-\d{8,}$/i.test(activeAdPublisherId.trim()) &&
      !authModalOpen &&
      !wizardState.open &&
      !verifyResult &&
      !initialVerifyCode &&
      !initialResetToken &&
      !isMicrositeRestrictedPage &&
      ['home', 'about', 'features', 'academics', 'guides', 'pricing', 'faq'].includes(publicView)
  );

  // Strict AdSense loader: avoids duplicating the static head verification script for the same publisher ID
  useEffect(() => {
    const existing = document.getElementById('krr-adsense-script');
    if (!showCommercialAds) {
      if (existing) existing.remove();
      return;
    }
    const pubId = activeAdPublisherId.trim();
    const expectedSrc = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(pubId)}`;
    const alreadyInHead = Array.from(document.querySelectorAll<HTMLScriptElement>('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]')).some(
      (el) => el.src.includes(`client=${encodeURIComponent(pubId)}`) || el.src === expectedSrc
    );
    if (!existing && !alreadyInHead) {
      const s = document.createElement('script');
      s.id = 'krr-adsense-script';
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = expectedSrc;
      document.head.appendChild(s);
    }
  }, [showCommercialAds, activeAdPublisherId]);

  function renderAdSlot(slotKey: string) {
    if (!showCommercialAds) return null;
    return <AdSenseUnit slotKey={slotKey} pubId={activeAdPublisherId.trim()} />;
  }

  function renderBreadcrumb(label: string) {
    return (
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => navigateSection('home')}
          className="font-semibold text-[#0F2942] dark:text-amber-400 hover:underline"
        >
          {saasSettings.platform_name} Home
        </button>
        <span>/</span>
        <span className="font-medium text-slate-700 dark:text-slate-200">{label}</span>
      </nav>
    );
  }

  // Reusable Verification Box (used on #verify section and ?view=verify)
  function renderVerificationBlock() {
    return (
      <section id="verify" className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 py-14">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>QR &amp; Ledger Authenticity Lookup</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {t(lang, 'verifyHeading')}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{t(lang, 'verifySub')}</p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleVerifyReceipt();
            }}
            className="mt-6 flex flex-col sm:flex-row gap-3"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                placeholder="KRRV-... (Receipt), KRR-RC-... (Report Card), or KRR-CERT-... (Certificate)"
                aria-label="Receipt, Report Card, or Certificate Verification Code"
                className="w-full pl-10 pr-4 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0F2942]"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#163A5C] dark:bg-amber-600 dark:hover:bg-amber-500 whitespace-nowrap"
            >
              {t(lang, 'verifyBtn')}
            </button>
          </form>

          {verifyResult && (
            <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-5">
              {verifyResult.kind === 'certificate' && verifyResult.certificate ? (
                <div className="space-y-3">
                  <div
                    className={`flex items-center gap-2 font-semibold text-sm ${
                      verifyResult.verified ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {verifyResult.verified ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                    <span>
                      {verifyResult.verified
                        ? `Authentic Official Certificate · Status: ${String(verifyResult.certificate.status)}`
                        : `REVOKED Certificate · ${String(verifyResult.certificate.revoked_reason || 'Invalidated by school')}`}
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3 text-sm pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">School</span>
                      <span className="font-semibold">{String(verifyResult.certificate.school_name)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">Certificate &amp; Verification Code</span>
                      <span className="font-mono font-semibold">
                        {String(verifyResult.certificate.certificate_number)} · {String(verifyResult.certificate.verification_code)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">Recipient</span>
                      <span className="font-semibold">
                        {String(verifyResult.certificate.recipient_name)}
                        {verifyResult.certificate.student_reg_no ? ` (${String(verifyResult.certificate.student_reg_no)})` : ''}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">Document Title &amp; Issued Date</span>
                      <span className="font-semibold">
                        {String(verifyResult.certificate.title)} ({String(verifyResult.certificate.issued_date)})
                      </span>
                    </div>
                  </div>
                </div>
              ) : verifyResult.kind === 'report_card' && verifyResult.reportCard ? (
                <div className="space-y-3">
                  <div
                    className={`flex items-center gap-2 font-semibold text-sm ${
                      verifyResult.verified ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {verifyResult.verified ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                    <span>
                      {verifyResult.verified
                        ? `Authentic Official Report Card · Status: ${String(verifyResult.reportCard.status)}`
                        : `REVOKED Report Card · ${String(verifyResult.reportCard.revoked_reason || 'Invalidated by school')}`}
                    </span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3 text-sm pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">School</span>
                      <span className="font-semibold">{String(verifyResult.reportCard.school_name)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">Verification Code</span>
                      <span className="font-mono font-semibold">{String(verifyResult.reportCard.verification_code)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">Student</span>
                      <span className="font-semibold">
                        {String(verifyResult.reportCard.student_name)} ({String(verifyResult.reportCard.student_reg_no)})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">Official Weighted Average</span>
                      <span className="font-mono font-bold">
                        {Number(verifyResult.reportCard.weighted_average).toFixed(2)} / 20
                      </span>
                    </div>
                  </div>
                </div>
              ) : verifyResult.verified && verifyResult.receipt ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold text-sm">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Authentic Official Receipt · Status: {String(verifyResult.receipt.status)}</span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3 text-sm pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">School</span>
                      <span className="font-semibold">{String(verifyResult.receipt.school_name)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">Receipt Number</span>
                      <span className="font-mono font-semibold">{String(verifyResult.receipt.receipt_number)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">Student</span>
                      <span className="font-semibold">
                        {String(verifyResult.receipt.student_name)} ({String(verifyResult.receipt.student_reg_no)})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-xs">Confirmed Amount</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatMoney(Number(verifyResult.receipt.amount), String(verifyResult.receipt.currency), lang)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 text-sm font-semibold">
                  <XCircle className="w-4 h-4" />
                  <span>{verifyResult.error || 'Record not found.'}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    );
  }

  // Dedicated Public Informational Page Renderer (?view=about | features | pricing | faq | contact | privacy | terms | payment-policy | verify | developers)
  function renderStandalonePublicView() {
    if (publicView === 'verify') {
      return renderVerificationBlock();
    }
    if (publicView === 'developers') {
      return (
        <DeveloperApiPortal
          lang={lang}
          platformName={saasSettings.platform_name}
          onBackHome={() => navigateSection('home')}
        />
      );
    }
    if (publicView === 'guides') {
      return (
        <PublicGuidesView
          lang={lang}
          breadcrumb={renderBreadcrumb(lang === 'fr' ? 'Guides & Ressources' : 'Guides & Resources')}
          adSlot={renderAdSlot('saas-guides')}
          initialArticleId={selectedGuideId}
          customGuides={saasSettings.editorial_guides}
          onRegisterSchool={() => openOnboarding(null, 'onboard')}
          onOpenVerify={() => navigateSection('verify')}
          onOpenAcademics={() => navigateSection('academics')}
        />
      );
    }

    const simpleDocMap: Partial<Record<PublicView, { title: string; subtitle: string; body: string }>> = {
      about: {
        title: lang === 'fr' ? `À propos de ${saasSettings.platform_name}` : `About ${saasSettings.platform_name}`,
        subtitle: saasSettings.company_legal_name,
        body: lang === 'fr' ? saasSettings.about_content_fr : saasSettings.about_content_en,
      },
      privacy: {
        title: lang === 'fr' ? 'Politique de Confidentialité' : 'Privacy Policy',
        subtitle: saasSettings.company_legal_name,
        body: lang === 'fr' ? saasSettings.privacy_policy_fr : saasSettings.privacy_policy_en,
      },
      terms: {
        title: lang === 'fr' ? 'Conditions Générales d’Utilisation' : 'Terms & Conditions',
        subtitle: saasSettings.company_legal_name,
        body: lang === 'fr' ? saasSettings.terms_content_fr : saasSettings.terms_content_en,
      },
      'payment-policy': {
        title: lang === 'fr' ? 'Politique d’Abonnement & Paiement' : 'Subscription & Payment Policy',
        subtitle: 'Manual MTN Mobile Money & Orange Money Verification Standard',
        body: lang === 'fr' ? saasSettings.payment_policy_fr : saasSettings.payment_policy_en,
      },
    };

    const doc = simpleDocMap[publicView];
    if (doc) {
      return (
        <article className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-6">
          {renderBreadcrumb(doc.title)}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">{doc.subtitle}</p>
            <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">{doc.title}</h1>
            {publicView === 'about' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white p-4 sm:p-6 flex items-center justify-center">
                <img
                  src="/assets/aistudio/KRR_Global_Education_Branding_Suite_3039b553.png"
                  alt="KRR GLOBAL – Learn, Grow, Achieve"
                  className="max-h-56 w-auto object-contain"
                />
              </div>
            )}
            <div className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line space-y-4">
              {doc.body}
            </div>
            {publicView === 'about' && (
              <>
                <div className="pt-6 mt-6 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <p className="font-bold text-slate-900 dark:text-white">Tenant Isolation</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-1">
                      Separate class rosters, document vaults, and payment ledgers for every participating school.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <p className="font-bold text-slate-900 dark:text-white">Verified Mobile Money</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-1">
                      Bursars match operator reference codes before issuing QR-checked A4 receipts.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <p className="font-bold text-slate-900 dark:text-white">Bilingual Classrooms</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-1">
                      Supports Anglophone GCE, Francophone BEPC/BAC, and hands-on technical trade grading.
                    </p>
                  </div>
                </div>
                <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {lang === 'fr' ? 'Charte éditoriale & engagement de transparence' : 'Editorial Standards & Content Integrity'}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'fr'
                      ? 'Tous nos guides pratiques publiés dans la rubrique Guides & Ressources sont rédigés pour répondre aux problèmes réels rencontrés par les établissements scolaires bilingues et techniques. Nous ne publions ni témoignages inventés, ni statistiques artificielles, ni promesses trompeuses. Les publicités éventuellement affichées sur nos pages publiques d’information n’apparaissent jamais dans les portails privés des élèves, parents, enseignants ou administrations.'
                      : 'Every practical guide published inside our Guides & Resources hub is written specifically for the everyday workflows of bilingual and technical schools. We do not publish fabricated testimonials, invented adoption numbers, or synthetic reviews. Any advertising enabled on public informational pages never appears inside authenticated student, parent, teacher, or school administration portals.'}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => navigateSection('guides')}
                      className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold"
                    >
                      {lang === 'fr' ? 'Consulter nos guides pratiques' : 'Browse Practical Guides'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('contact')}
                      className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      {lang === 'fr' ? 'Contacter notre équipe' : 'Contact Our Team'}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
          {renderAdSlot(`saas-${publicView}`)}
        </article>
      );
    }

    if (publicView === 'pricing') {
      return (
        <div className="py-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
            {renderBreadcrumb(lang === 'fr' ? 'Tarifs & Forfaits' : 'Subscription Plans & Pricing')}
          </div>
          {renderPricingSection()}
          {renderAdSlot('saas-pricing')}
        </div>
      );
    }

    if (publicView === 'features') {
      return (
        <div className="py-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
            {renderBreadcrumb(lang === 'fr' ? 'Fonctionnalités' : 'Platform Features')}
          </div>
          {renderFeaturesSection()}
          {renderAdSlot('saas-features')}
          {renderBenefitsSection()}
        </div>
      );
    }

    if (publicView === 'faq') {
      return (
        <div className="py-6">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-4">
            {renderBreadcrumb('FAQ')}
          </div>
          {renderFaqSection()}
          {renderAdSlot('saas-faq')}
        </div>
      );
    }

    if (publicView === 'academics') {
      const pathways = [
        {
          system: 'ANGLOPHONE GENERAL',
          levels: 'Nursery 1–2 · Class 1–6 · Form 1–5 (GCE O/L) · Lower & Upper Sixth (GCE A/L)',
          streams: 'Science (SERIE SCI), Arts, Commercial',
          notes:
            'Term report cards track Continuous Assessment, class tests, and examination scores against configurable subject coefficients and class rankings.',
        },
        {
          system: 'ANGLOPHONE TECHNICAL',
          levels: 'Year 1–5 (CAP / Industrial GCE) · Lower & Upper Sixth Technical',
          streams: 'Building Construction (BC), Electrical Engineering (EE), Computer Engineering (CE), Tailoring (BT), Accounting (ACC)',
          notes:
            'Workshop practical evaluations carry dedicated score components alongside general subjects so trade proficiency is recorded accurately.',
        },
        {
          system: 'FRANCOPHONE GÉNÉRAL',
          levels: 'Maternelle · SIL–CM2 · 6ème–3ème (BEPC) · Seconde, Première (Probatoire), Terminale (BAC)',
          streams: 'Séries A, C, D, TI',
          notes:
            'Moyennes trimestrielles sur 20 pondérées par les coefficients officiels, avec rang de classe et appréciation du conseil de classe.',
        },
        {
          system: 'FRANCOPHONE TECHNIQUE',
          levels: '1ère–4ème Année (CAP) · Seconde–Terminale Technique (Probatoire & BAC Technique)',
          streams: 'Maçonnerie (F4), Électrotechnique (F3), Informatique, Comptabilité & Gestion (G2)',
          notes:
            'Suivi combiné des enseignements généraux, travaux pratiques d’atelier et spécialités techniques menant au CAP, Probatoire et Baccalauréat.',
        },
      ];
      return (
        <article className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
          {renderBreadcrumb(lang === 'fr' ? 'Parcours Académiques' : 'Academic Pathways')}
          <div className="max-w-3xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Bilingual Education Architecture
            </p>
            <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
              Anglophone &amp; Francophone General and Technical Pathways
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Every school tenant configures exact education systems, trades, streams, compulsory vs. elective subjects, CA/practical/exam weights, fee schedules, and bilingual PDF report cards.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            {pathways.map((p) => (
              <div
                key={p.system}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3"
              >
                <span className="inline-block text-[11px] font-mono font-bold px-2.5 py-0.5 rounded bg-[#0F2942] text-white dark:bg-amber-600">
                  {p.system}
                </span>
                <div>
                  <p className="text-xs font-semibold text-slate-500">Supported Classes &amp; Exam Levels</p>
                  <p className="text-sm font-medium text-slate-900 dark:text-white mt-0.5">{p.levels}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500">Streams, Series &amp; Technical Trades</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{p.streams}</p>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 leading-relaxed">
                  {p.notes}
                </p>
              </div>
            ))}
          </div>
          {renderAdSlot('saas-academics')}
          {/* SEO Comparison Table & Campus Duty Post Directory */}
          <section className="space-y-4">
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {lang === 'fr'
                ? 'Comparatif des systèmes académiques pris en charge'
                : 'Comparison of Supported Bilingual & Technical Systems'}
            </h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{lang === 'fr' ? 'Système' : 'Sub-System'}</th>
                    <th className="px-4 py-3 font-semibold">{lang === 'fr' ? 'Échelle de notation' : 'Grading Scale'}</th>
                    <th className="px-4 py-3 font-semibold">{lang === 'fr' ? 'Examens clés' : 'Key Exams'}</th>
                    <th className="px-4 py-3 font-semibold">{lang === 'fr' ? 'Spécificité bulletin' : 'Report Card Feature'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                  <tr>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">Anglophone General</td>
                    <td className="px-4 py-3">/20 · CBC (CTBA–CNA)</td>
                    <td className="px-4 py-3">FSLC · GCE O/L · GCE A/L</td>
                    <td className="px-4 py-3">{lang === 'fr' ? 'Contrôle continu, examens, rang de classe' : 'Continuous assessment, term exams & class rank'}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">Francophone Général</td>
                    <td className="px-4 py-3">/20 · Coefficients officiels</td>
                    <td className="px-4 py-3">CEP · BEPC · Probatoire · BAC</td>
                    <td className="px-4 py-3">{lang === 'fr' ? 'Moyenne pondérée et appréciation du conseil' : 'Weighted average & class council remarks'}</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">Technical &amp; Vocational</td>
                    <td className="px-4 py-3">/20 · Theory + Workshop</td>
                    <td className="px-4 py-3">CAP · Technical Probatoire &amp; BAC / GCE Tech</td>
                    <td className="px-4 py-3">{lang === 'fr' ? 'Notes pratiques d’atelier et filières spécialisées' : 'Workshop practical weights & trade tracks'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-4">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {lang === 'fr'
                ? 'Espaces de travail par poste de responsabilité'
                : 'Role-Based Workspaces for Every Campus Duty Post'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
              {lang === 'fr'
                ? 'À la connexion, chaque membre du personnel est dirigé automatiquement vers le portail correspondant à son poste réel. Le Super Administrateur contrôle intégralement les permissions, y compris l’autorisation d’exporter les bulletins officiels en PDF et Word.'
                : 'When staff members sign in, each account opens directly to the workspace tied to its assigned duty post. Super Administrators remain in full control of role permissions, including which officers are authorized to export official PDF and Word report cards.'}
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {[
                {
                  t: lang === 'fr' ? 'Direction & Pédagogie' : 'Leadership & Academics',
                  d: 'Principal, Vice Principal, Academic Coordinator, Exam Officer, Class Master, Guidance Counselor',
                },
                {
                  t: lang === 'fr' ? 'Secrétariat & Archives' : 'Records & Report Cards',
                  d: 'School Secretary, Archivist, Admissions Officer, HR Officer, Communications Officer',
                },
                {
                  t: lang === 'fr' ? 'Finances & Caisse' : 'Finance & Fee Control',
                  d: 'Bursar, Accountant, Cashier (Mobile Money verification & receipt issuance)',
                },
                {
                  t: lang === 'fr' ? 'Vie Scolaire & Internat' : 'Student Welfare & Boarding',
                  d: 'Discipline Master, Boarding Master, Sports Coordinator, School Nurse / Infirmary',
                },
                {
                  t: lang === 'fr' ? 'Ressources & Campus' : 'Campus Services & ICT',
                  d: 'Librarian, Transport Coordinator, ICT Officer, Laboratory & Workshop Staff',
                },
                {
                  t: lang === 'fr' ? 'Enseignants & Familles' : 'Classrooms & Families',
                  d: 'Subject Teachers, Students, Parents / Guardians (fee tracking & published reports)',
                },
              ].map((grp) => (
                <div
                  key={grp.t}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
                >
                  <p className="font-semibold text-slate-900 dark:text-white">{grp.t}</p>
                  <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{grp.d}</p>
                </div>
              ))}
            </div>
          </section>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold">Ready to launch your school academic structure?</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Start onboarding or browse active schools to register as a parent.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => openOnboarding(null, 'onboard')}
                className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold"
              >
                Register School
              </button>
              <button
                type="button"
                onClick={() => navigateSection('schools')}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Browse Partner Schools
              </button>
            </div>
          </div>
        </article>
      );
    }

    if (publicView === 'schools') {
      const q = schoolDirSearch.trim().toLowerCase();
      const matched = schools.filter(
        (sc) =>
          !q ||
          sc.name.toLowerCase().includes(q) ||
          (sc.city || '').toLowerCase().includes(q) ||
          (sc.country || '').toLowerCase().includes(q)
      );
      return (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
          <button
            type="button"
            onClick={() => navigateSection('home')}
            className="text-xs font-semibold text-[#0F2942] dark:text-amber-400 hover:underline"
          >
            ← Back to {saasSettings.platform_name} Home
          </button>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Active School Portals
              </p>
              <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white mt-1">
                {t(lang, 'participatingSchools')}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Select an accredited school to view its programmes, published tuition schedule, or register a parent account.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={schoolDirSearch}
                onChange={(e) => setSchoolDirSearch(e.target.value)}
                placeholder="Search school or city..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {matched.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {schools.length === 0
                  ? 'No active approved schools are listed yet. Register a school via our 7-step onboarding wizard.'
                  : 'No partner schools matched your search filter.'}
              </p>
              <button
                type="button"
                onClick={() => openOnboarding(null, 'onboard')}
                className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold"
              >
                Register a School
              </button>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {matched.map((sc) => (
                <div
                  key={sc.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between"
                >
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">{sc.name}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">{[sc.city, sc.country].filter(Boolean).join(' · ')}</p>
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 line-clamp-3">{sc.public_description}</p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => loadSchoolProfile(sc.slug, 'home')}
                      className="text-[#0F2942] dark:text-amber-400 hover:underline"
                    >
                      Open School Site
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setParentForm((p) => ({ ...p, schoolId: String(sc.id) }));
                        openAuth('register_parent');
                      }}
                      className="hover:underline"
                    >
                      Parent Registration
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (publicView === 'contact') {
      return (
        <div className="py-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
            <button
              type="button"
              onClick={() => navigateSection('home')}
              className="text-xs font-semibold text-[#0F2942] dark:text-amber-400 hover:underline"
            >
              ← Back to Home
            </button>
          </div>
          {renderContactSection()}
        </div>
      );
    }

    return null;
  }

  function renderFeaturesSection() {
    return (
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            Unified School Capabilities
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
            Everything Your Institution Needs in One Platform
          </h2>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {saasSettings.features.map((f, idx) => (
            <div
              key={idx}
              className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
            >
              <div className="w-9 h-9 rounded-lg bg-[#0F2942]/10 dark:bg-amber-500/15 flex items-center justify-center text-[#0F2942] dark:text-amber-400">
                <Layers className="w-4 h-4" />
              </div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                {lang === 'fr' ? f.title_fr || f.title_en : f.title_en}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'fr' ? f.desc_fr || f.desc_en : f.desc_en}
              </p>
            </div>
          ))}
        </div>
      </section>
    );
  }

  function renderBenefitsSection() {
    return (
      <section className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Built For Every Stakeholder
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
              Designed for Administrators, Bursars, Teachers &amp; Families
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {saasSettings.benefits.map((b, idx) => (
              <div
                key={idx}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 space-y-3"
              >
                <div className="flex items-center gap-2 font-display font-bold text-base text-slate-900 dark:text-white">
                  <Users className="w-4 h-4 text-[#0F2942] dark:text-amber-400 shrink-0" />
                  <span>{lang === 'fr' ? b.role_fr || b.role_en : b.role_en}</span>
                </div>
                <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  {(lang === 'fr' ? b.points_fr : b.points_en).map((pt, pIdx) => (
                    <li key={pIdx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  function renderPricingSection() {
    return (
      <section id="pricing" className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Transparent SaaS Subscriptions
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
              Flexible Plans for Schools of Every Size
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Every plan includes strict tenant isolation, role-based access, and verified Mobile Money fee workflows.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openOnboarding(null, 'track')}
            className="text-xs font-semibold px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start"
          >
            Already Applied? Track Status
          </button>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          {plans.map((p) => {
            const feats = p.features && p.features.length > 0 ? p.features : [];
            return (
              <div
                key={p.id}
                className={`rounded-2xl border p-6 flex flex-col justify-between transition-shadow ${
                  p.is_featured === 1
                    ? 'border-[#0F2942] dark:border-amber-500 bg-white dark:bg-slate-900 shadow-lg'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      {lang === 'fr' ? p.name_fr || p.name_en : p.name_en}
                    </h3>
                    {p.is_featured === 1 && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                        Recommended
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {lang === 'fr' ? p.description_fr || p.description_en : p.description_en}
                  </p>
                  <div className="mt-5 pb-5 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-mono text-3xl font-bold text-[#0F2942] dark:text-amber-400">
                      {formatMoney(p.price, p.currency, lang)}
                    </span>
                    <span className="text-xs text-slate-500 ml-1.5">
                      / {p.billing_period.toLowerCase()} ({p.duration_days} days)
                    </span>
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      <span>Up to {p.max_students} students</span>
                      <span>·</span>
                      <span>{p.max_staff} staff</span>
                      <span>·</span>
                      <span>{Math.round(p.storage_limit_mb / 1024)} GB vault</span>
                    </div>
                  </div>
                  <ul className="mt-5 space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                    {feats.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={!saasSettings.registration_enabled}
                  onClick={() => openOnboarding(p.id, 'onboard')}
                  className={`mt-6 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 ${
                    p.is_featured === 1
                      ? 'bg-[#0F2942] text-white hover:bg-[#163A5C] dark:bg-amber-600 dark:hover:bg-amber-500'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {saasSettings.registration_enabled ? 'Choose Plan & Register School' : 'Registration Paused'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  function renderFaqSection() {
    return (
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-16">
        <div className="text-center mb-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            Frequently Asked Questions
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
            Answers for School Leaders &amp; Parents
          </h2>
        </div>
        <div className="space-y-3">
          {saasSettings.faqs.map((faq, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 font-semibold text-sm text-slate-900 dark:text-white"
                >
                  <span className="flex items-center gap-2.5">
                    <HelpCircle className="w-4 h-4 text-[#0F2942] dark:text-amber-400 shrink-0" />
                    {lang === 'fr' ? faq.q_fr || faq.q_en : faq.q_en}
                  </span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 pt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800">
                    {lang === 'fr' ? faq.a_fr || faq.a_en : faq.a_en}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  function renderContactSection() {
    return (
      <section id="contact" className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Platform Support &amp; School Onboarding Desk
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                Ready to Modernize Your School?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Launch your school on {saasSettings.platform_name} with structured academic levels, verified MTN MoMo &amp; Orange Money billing, and official PDF receipts.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => openOnboarding(null, 'onboard')}
                  className="px-5 py-2.5 rounded-lg bg-[#0F2942] text-white text-sm font-semibold hover:bg-[#163A5C] dark:bg-amber-600"
                >
                  Start School Onboarding
                </button>
                <button
                  type="button"
                  onClick={() => openOnboarding(null, 'track')}
                  className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Track Application
                </button>
              </div>
            </div>

            <div className="space-y-3 text-sm bg-slate-50 dark:bg-slate-950 p-5 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="font-display font-bold text-base text-slate-900 dark:text-white">
                {saasSettings.company_legal_name || saasSettings.platform_name}
              </p>
              <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
                <Mail className="w-4 h-4 text-[#0F2942] dark:text-amber-400 shrink-0" />
                <span className="font-mono">{saasSettings.support_email}</span>
              </div>
              {saasSettings.support_phone && !isPlaceholderSupportPhone(saasSettings.support_phone) && (
                <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
                  <Phone className="w-4 h-4 text-[#0F2942] dark:text-amber-400 shrink-0" />
                  <span className="font-mono">{saasSettings.support_phone}</span>
                </div>
              )}
              <div className="flex items-center gap-2.5 text-slate-600 dark:text-slate-300">
                <MapPin className="w-4 h-4 text-[#0F2942] dark:text-amber-400 shrink-0" />
                <span>{saasSettings.company_address}</span>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleContactSubmit}
            className="lg:col-span-7 space-y-3.5 bg-slate-50 dark:bg-slate-950 p-6 rounded-xl border border-slate-200 dark:border-slate-800 text-sm"
          >
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Send a Direct Inquiry
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Questions about onboarding, Mobile Money verification, parent portals, or developer API access? Our team responds promptly.
              </p>
            </div>

            {saasSettings.contact_smtp_configured === false && (
              <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs font-medium text-amber-800 dark:text-amber-300">
                Direct contact form delivery requires SMTP to be configured by the platform administrator. In the meantime, please reach out directly via{' '}
                <span className="font-mono font-semibold">{saasSettings.support_email}</span>.
              </div>
            )}
            {contactError && (
              <div className="p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-700 dark:text-rose-300">
                {contactError}
              </div>
            )}
            {contactSuccessRef && (
              <div className="p-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                Your message has been sent via SMTP email to our support desk. Tracking reference:{' '}
                <span className="font-mono font-bold">{contactSuccessRef}</span>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Your Full Name"
                value={contactForm.fullName}
                onChange={(e) => setContactForm({ ...contactForm, fullName: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                required
                type="email"
                placeholder="Email Address"
                value={contactForm.email}
                onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <input
                placeholder="Phone / WhatsApp (optional)"
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <input
                placeholder="School / Organization (optional)"
                value={contactForm.schoolName}
                onChange={(e) => setContactForm({ ...contactForm, schoolName: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <select
                value={contactForm.inquiryType}
                onChange={(e) => setContactForm({ ...contactForm, inquiryType: e.target.value })}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="GENERAL_SUPPORT">General Support</option>
                <option value="SCHOOL_ONBOARDING">School Onboarding</option>
                <option value="BILLING_MOMO">Mobile Money Billing</option>
                <option value="PARENT_HELP">Parent / Admission Help</option>
                <option value="DEVELOPER_PARTNERSHIP">Developer API Inquiry</option>
              </select>
            </div>

            <input
              required
              placeholder="Subject"
              value={contactForm.subject}
              onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <textarea
              required
              rows={4}
              minLength={10}
              placeholder="Describe how our team can help..."
              value={contactForm.message}
              onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <button
              type="submit"
              disabled={contactBusy}
              className="px-5 py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold hover:bg-[#163A5C] disabled:opacity-50"
            >
              {contactBusy ? 'Sending Inquiry...' : 'Submit Inquiry'}
            </button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Commercial Top Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-18 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => navigateSection('home', 'top')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 flex items-center gap-2.5 min-h-[44px]"
          >
            <img
              src="/assets/aistudio/KRR_Global_Education_Emblem_fc14f529.png"
              alt="KRR GLOBAL Emblem"
              className="w-9 h-9 rounded-lg object-contain shrink-0"
            />
            <span>{saasSettings.platform_name}</span>
          </button>

          <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-7 text-[15px] font-medium text-slate-700 dark:text-slate-200">
            <button
              type="button"
              onClick={() => navigateSection('home', 'top')}
              className={`hover:text-[#0F2942] dark:hover:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[44px] ${
                publicView === 'home' ? 'text-[#0F2942] dark:text-amber-400 font-semibold underline underline-offset-4' : ''
              }`}
            >
              {lang === 'fr' ? 'Accueil' : 'Home'}
            </button>
            <button
              type="button"
              onClick={() => navigateSection('schools')}
              className={`hover:text-[#0F2942] dark:hover:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[44px] ${
                publicView === 'schools' ? 'text-[#0F2942] dark:text-amber-400 font-semibold underline underline-offset-4' : ''
              }`}
            >
              {lang === 'fr' ? 'Écoles' : 'Schools'}
            </button>
            <button
              type="button"
              onClick={() => navigateSection('home', 'pricing')}
              className="hover:text-[#0F2942] dark:hover:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[44px]"
            >
              {lang === 'fr' ? 'Tarifs' : 'Pricing'}
            </button>
            <button
              type="button"
              onClick={() => navigateSection('home', 'verify')}
              className="hover:text-[#0F2942] dark:hover:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[44px]"
            >
              {lang === 'fr' ? 'Vérifier un reçu' : 'Check Receipt'}
            </button>
            <button
              type="button"
              onClick={() => navigateSection('home', 'contact')}
              className="hover:text-[#0F2942] dark:hover:text-amber-400 hover:underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[44px]"
            >
              {lang === 'fr' ? 'Contact' : 'Contact'}
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => openAuth(needsSetup ? 'setup' : 'signin')}
              className="px-5 py-2.5 min-h-[44px] text-[15px] font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#163A5C] dark:bg-amber-600 dark:hover:bg-amber-500 transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'portalSignIn')}
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="lg:hidden inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              <span>{mobileNavOpen ? (lang === 'fr' ? 'Fermer' : 'Close') : 'Menu'}</span>
            </button>
          </div>
        </div>
        {mobileNavOpen && (
          <nav
            aria-label="Mobile navigation"
            className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 space-y-4 text-base font-medium text-slate-800 dark:text-slate-100"
          >
            <div className="space-y-1">
              <p className="px-3 text-xs font-semibold text-slate-500">{lang === 'fr' ? 'Pages principales' : 'Main Pages'}</p>
              <div className="grid sm:grid-cols-2 gap-1.5">
                <button type="button" onClick={() => navigateSection('home', 'top')} className="text-left px-3.5 py-3 min-h-[46px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  {lang === 'fr' ? 'Accueil' : 'Home'}
                </button>
                <button type="button" onClick={() => navigateSection('schools')} className="text-left px-3.5 py-3 min-h-[46px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  {lang === 'fr' ? 'Écoles' : 'Schools'}
                </button>
                <button type="button" onClick={() => navigateSection('pricing')} className="text-left px-3.5 py-3 min-h-[46px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  {lang === 'fr' ? 'Tarifs' : 'Pricing'}
                </button>
                <button type="button" onClick={() => navigateSection('verify')} className="text-left px-3.5 py-3 min-h-[46px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  {lang === 'fr' ? 'Vérifier un reçu' : 'Check Receipt'}
                </button>
                <button type="button" onClick={() => navigateSection('contact')} className="text-left px-3.5 py-3 min-h-[46px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  Contact
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    openOnboarding(null, 'onboard');
                  }}
                  className="text-left px-3.5 py-3 min-h-[46px] rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 font-semibold"
                >
                  {lang === 'fr' ? 'Inscrire une école' : 'Register a School'}
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <p className="px-3 text-xs font-semibold text-slate-500">{lang === 'fr' ? 'Plus d’informations' : 'More Information'}</p>
              <div className="grid sm:grid-cols-2 gap-1 text-sm">
                <button type="button" onClick={() => navigateSection('features')} className="text-left px-3.5 py-2.5 min-h-[42px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  {lang === 'fr' ? 'Fonctionnalités' : 'Features'}
                </button>
                <button type="button" onClick={() => navigateSection('academics')} className="text-left px-3.5 py-2.5 min-h-[42px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  {lang === 'fr' ? 'Programmes scolaires' : 'Academic Levels'}
                </button>
                <button type="button" onClick={() => navigateSection('guides')} className="text-left px-3.5 py-2.5 min-h-[42px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  {lang === 'fr' ? 'Guides & aide' : 'Help Guides'}
                </button>
                <button type="button" onClick={() => navigateSection('faq')} className="text-left px-3.5 py-2.5 min-h-[42px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  FAQ
                </button>
                <button type="button" onClick={() => navigateSection('about')} className="text-left px-3.5 py-2.5 min-h-[42px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  {lang === 'fr' ? 'À propos' : 'About Us'}
                </button>
                <button type="button" onClick={() => openOnboarding(null, 'track')} className="text-left px-3.5 py-2.5 min-h-[42px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  {lang === 'fr' ? 'Suivre une demande' : 'Track Application'}
                </button>
                <button type="button" onClick={() => navigateSection('developers')} className="text-left px-3.5 py-2.5 min-h-[42px] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                  Developer API
                </button>
              </div>
            </div>
          </nav>
        )}
      </header>

      {/* Calm Secondary Bar: Quick Actions, Language & Display */}
      <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-100/70 dark:bg-slate-900/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-4 text-sm text-slate-700 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => openOnboarding(null, 'onboard')}
              className="font-semibold text-[#0F2942] dark:text-amber-400 hover:underline whitespace-nowrap"
            >
              {lang === 'fr' ? 'Inscrire une école' : 'Register a School'}
            </button>
            <button
              type="button"
              onClick={() => openOnboarding(null, 'track')}
              className="hover:underline whitespace-nowrap"
            >
              {lang === 'fr' ? 'Suivre une demande' : 'Track Application'}
            </button>
            {needsSetup && (
              <button
                type="button"
                onClick={() => openAuth('setup')}
                className="font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
              >
                Platform Initial Setup
              </button>
            )}
          </div>
          <div className="flex items-center gap-4">
            <PWAInstallButton lang={lang} pwaSettings={saasSettings.pwa_settings} />
            <div className="flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-slate-500" />
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`px-2.5 py-1 rounded-md font-semibold ${lang === 'en' ? 'bg-[#0F2942] text-white dark:bg-amber-600' : 'hover:bg-slate-200 dark:hover:bg-slate-800'}`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('fr')}
                className={`px-2.5 py-1 rounded-md font-semibold ${lang === 'fr' ? 'bg-[#0F2942] text-white dark:bg-amber-600' : 'hover:bg-slate-200 dark:hover:bg-slate-800'}`}
              >
                FR
              </button>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white font-medium whitespace-nowrap"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              {theme === 'dark' ? t(lang, 'lightMode') : t(lang, 'darkMode')}
            </button>
          </div>
        </div>
      </div>

      {/* Participating School Microsite View (when ?school=<slug> is opened) */}
      {selectedPublicSchool ? (
        (() => {
          const {
            school: pSchool,
            pages,
            classes,
            pathways,
            trades = [],
            streams = [],
            publishedFeeSchedule,
            advertising,
            branding,
            announcements,
            events = [],
          } = selectedPublicSchool;
          const activePage = pages.find((p) => p.slug === activePublicPageSlug) ?? null;
          const navPages = pages.filter((p) => p.show_in_nav === 1);
          const footerPages = pages.filter((p) => p.show_in_footer === 1);
          let placements: Record<string, boolean> = {};
          try {
            placements = JSON.parse(advertising?.placements_json || '{}');
          } catch {
            placements = {};
          }
          const showPublicAds = Boolean(
            advertising?.ads_enabled &&
              advertising?.adsense_publisher_id &&
              /^ca-pub-\d{8,}$/i.test(advertising.adsense_publisher_id.trim()) &&
              !isMicrositeRestrictedPage &&
              !authModalOpen &&
              !wizardState.open &&
              !verifyResult
          );

          let feeScheduleRows: Array<{
            className: string;
            educationSystem?: string;
            pathwayType?: string;
            mandatoryTotal: number;
            fees: Array<{ title: string; category: string; amount: number }>;
          }> = [];
          if (publishedFeeSchedule?.snapshot_json) {
            try {
              feeScheduleRows = JSON.parse(publishedFeeSchedule.snapshot_json);
            } catch {
              feeScheduleRows = [];
            }
          }

          return (
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
              <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-6">
                <nav aria-label="Breadcrumb" className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={() => navigateSection('home')} className="hover:underline">
                    {saasSettings.platform_name}
                  </button>
                  <span>/</span>
                  <button type="button" onClick={() => selectSchoolPage('home')} className="hover:underline">
                    {pSchool.name}
                  </button>
                  {activePage && (
                    <>
                      <span>/</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {lang === 'fr' ? activePage.title_fr || activePage.title_en : activePage.title_en}
                      </span>
                    </>
                  )}
                </nav>

                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div className="flex items-center gap-3.5">
                    <img
                      src={branding?.MAIN_LOGO || '/src/assets/images/school_emblem_crest_1796882755938.jpg'}
                      alt={`${pSchool.name} logo`}
                      className="w-14 h-14 rounded-lg border border-slate-200 dark:border-slate-700 object-contain bg-white shrink-0"
                    />
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Official School Portal · /{pSchool.slug}
                      </p>
                      <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
                        {pSchool.name}
                      </h1>
                      {pSchool.slogan && <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{pSchool.slogan}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setParentForm((p) => ({ ...p, schoolId: String(pSchool.id) }));
                        openAuth('register_parent');
                      }}
                      className="text-xs font-semibold px-3.5 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600"
                    >
                      Parent Registration
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('home')}
                      className="text-xs font-semibold px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                    >
                      Platform Home
                    </button>
                  </div>
                </div>

                <nav className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 text-xs font-semibold">
                  {navPages.map((pg) => (
                    <button
                      key={pg.slug}
                      type="button"
                      onClick={() => selectSchoolPage(pg.slug)}
                      className={`px-3 py-1.5 rounded-lg transition-colors ${
                        activePublicPageSlug === pg.slug
                          ? 'bg-[#0F2942] text-white dark:bg-amber-600'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'fr' ? pg.title_fr || pg.title_en : pg.title_en}
                    </button>
                  ))}
                </nav>

                {showPublicAds && placements.header && (
                  <AdSenseUnit slotKey="public-header" pubId={advertising.adsense_publisher_id} />
                )}

                <div className="grid md:grid-cols-3 gap-6 text-sm">
                  <div className="md:col-span-2 space-y-5">
                    {activePage ? (
                      <>
                        <div>
                          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                            {lang === 'fr' ? activePage.title_fr || activePage.title_en : activePage.title_en}
                          </h2>
                          <p className="mt-3 text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                            {lang === 'fr' ? activePage.body_fr || activePage.body_en : activePage.body_en}
                          </p>
                        </div>
                        {(activePage.slug === 'programmes' || activePage.slug === 'home') && pathways.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                            <h3 className="font-semibold">Academic Pathways ({pathways.length})</h3>
                            <div className="grid sm:grid-cols-2 gap-2 text-xs">
                              {pathways.map((pw) => (
                                <div key={pw.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                                  <p className="font-bold">{lang === 'fr' ? pw.name_fr || pw.name_en : pw.name_en}</p>
                                  <p className="font-mono text-slate-500">{pw.system_code} · {pw.pathway_type}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {(activePage.slug === 'programmes' || activePage.slug === 'home') && trades.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                            <h3 className="font-semibold">Technical Trades ({trades.length})</h3>
                            <div className="flex flex-wrap gap-2 text-xs">
                              {trades.map((tr) => (
                                <span key={tr.id} className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700">
                                  {tr.code} — {lang === 'fr' ? tr.name_fr || tr.name_en : tr.name_en}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {(activePage.slug === 'programmes' || activePage.slug === 'home') && streams.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                            <h3 className="font-semibold">Streams &amp; Series ({streams.length})</h3>
                            <div className="flex flex-wrap gap-2 text-xs">
                              {streams.map((st) => (
                                <span key={st.id} className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700">
                                  {st.code} — {lang === 'fr' ? st.name_fr || st.name_en : st.name_en}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {(activePage.slug === 'programmes' || activePage.slug === 'admissions' || activePage.slug === 'home') &&
                          classes.length > 0 && (
                            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                              <h3 className="font-semibold">Active Classes &amp; Levels</h3>
                              <div className="flex flex-wrap gap-2 text-xs">
                                {classes.map((c) => (
                                  <span key={c.id} className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700">
                                    {lang === 'fr' ? c.name_fr || c.name : c.name_en || c.name}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        {activePage.slug === 'fees' && publishedFeeSchedule && feeScheduleRows.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800 overflow-x-auto">
                            <h3 className="font-semibold">{publishedFeeSchedule.title}</h3>
                            <table className="w-full text-xs text-left">
                              <thead>
                                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                                  <th className="py-2 pr-3">Class</th>
                                  <th className="py-2 pr-3">Breakdown</th>
                                  <th className="py-2 text-right">Mandatory Total</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {feeScheduleRows.map((row, idx) => (
                                  <tr key={idx}>
                                    <td className="py-2 pr-3 font-semibold">{row.className}</td>
                                    <td className="py-2 pr-3">
                                      {row.fees.map((f) => `${f.title}: ${formatMoney(f.amount, pSchool.currency, lang)}`).join(' · ')}
                                    </td>
                                    <td className="py-2 text-right font-mono font-bold">
                                      {formatMoney(row.mandatoryTotal, pSchool.currency, lang)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {activePage.slug === 'admissions' && (
                          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5">
                            <p className="font-display font-bold text-sm text-slate-900 dark:text-white">
                              Online Child Registration &amp; Admissions Portal
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              Create your parent account for {pSchool.name} (or sign in) to submit student details, upload birth certificates and prior report cards, and track admission approval remotely.
                            </p>
                            <div className="flex flex-wrap gap-2.5 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setParentForm((p) => ({ ...p, schoolId: String(pSchool.id) }));
                                  openAuth('register_parent');
                                }}
                                className="px-4 py-2 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-xs font-semibold"
                              >
                                Register Parent &amp; Apply Online
                              </button>
                              <button
                                type="button"
                                onClick={() => openAuth('signin')}
                                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                              >
                                Sign In to Parent Portal
                              </button>
                            </div>
                          </div>
                        )}
                        {activePage.slug === 'verify' && renderVerificationBlock()}
                      </>
                    ) : (
                      <p className="text-slate-500">Page not found.</p>
                    )}
                  </div>

                  <div className="space-y-4 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-800 pt-4 md:pt-0 md:pl-6 text-xs">
                    <h3 className="font-semibold text-sm">Contact &amp; Announcements</h3>
                    <p className="text-slate-600 dark:text-slate-300">
                      {[pSchool.address, pSchool.city, pSchool.country].filter(Boolean).join(', ')}
                    </p>
                    <p className="font-mono text-slate-500">{[pSchool.phone, pSchool.email].filter(Boolean).join(' · ')}</p>
                    {announcements.map((a) => (
                      <div key={a.id} className="pt-2 border-t border-slate-200 dark:border-slate-800">
                        <p className="font-semibold">{a.title}</p>
                        <p className="text-slate-600 dark:text-slate-400">{a.body}</p>
                      </div>
                    ))}
                    {events.slice(0, 4).map((ev) => (
                      <div key={ev.id} className="pt-2 border-t border-slate-200 dark:border-slate-800">
                        <p className="font-medium">{lang === 'fr' ? ev.title_fr || ev.title_en : ev.title_en}</p>
                        <p className="font-mono text-slate-500">{ev.start_date}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-3 text-xs text-slate-500">
                  <span>{pSchool.copyright_text || `© ${new Date().getFullYear()} ${pSchool.name}`}</span>
                  <div className="flex flex-wrap gap-3">
                    {footerPages.map((pg) => (
                      <button key={pg.slug} type="button" onClick={() => selectSchoolPage(pg.slug)} className="hover:underline">
                        {lang === 'fr' ? pg.title_fr || pg.title_en : pg.title_en}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          );
        })()
      ) : publicView !== 'home' ? (
        renderStandalonePublicView()
      ) : (
        <>
          {/* 1. COMMERCIAL SAAS HERO SECTION */}
          <section id="top" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
            <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-semibold tracking-wide text-amber-700 dark:text-amber-400 mb-3">
                  Multi-Tenant School SaaS · Bilingual Academics · MTN MoMo &amp; Orange Money
                </p>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                  {lang === 'fr' ? saasSettings.hero_headline_fr : saasSettings.hero_headline_en}
                </h1>
                <p className="mt-5 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  {lang === 'fr' ? saasSettings.hero_subheadline_fr : saasSettings.hero_subheadline_en}
                </p>
                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => openOnboarding(null, 'onboard')}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#163A5C] dark:bg-amber-600 dark:hover:bg-amber-500 transition-colors whitespace-nowrap"
                  >
                    <span>Register Your School</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openOnboarding(null, 'track')}
                    className="px-5 py-3 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Track Application
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuth(schools.length > 0 ? 'register_parent' : 'signin')}
                    className="px-4 py-3 text-sm font-semibold text-[#0F2942] dark:text-amber-400 hover:underline whitespace-nowrap"
                  >
                    {t(lang, 'ctaParentAccess')}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full min-h-[300px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-900 shadow-sm">
                  <ResilientImage
                    src="/src/assets/images/hero_campus_courtyard_1796882753566.jpg"
                    alt="Modern school campus supported by KRR GLOBAL platform"
                    className="w-full h-full object-cover"
                    fallbackTitle={saasSettings.platform_name}
                    loading="eager"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 2. PLATFORM OVERVIEW */}
          {vis.overview !== false && (
            <section className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 py-14">
              <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Platform Overview
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                  {lang === 'fr' ? saasSettings.overview_title_fr : saasSettings.overview_title_en}
                </h2>
                <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl mx-auto">
                  {lang === 'fr' ? saasSettings.overview_body_fr : saasSettings.overview_body_en}
                </p>
              </div>
            </section>
          )}

          {/* 3. CORE SCHOOL MANAGEMENT FEATURES */}
          {vis.features !== false && saasSettings.features.length > 0 && renderFeaturesSection()}

          {/* 4. BENEFITS BY ROLE */}
          {vis.benefits !== false && saasSettings.benefits.length > 0 && renderBenefitsSection()}

          {/* 5. DYNAMIC SUBSCRIPTION PLANS & PRICING */}
          {vis.pricing !== false && renderPricingSection()}

          {/* 6. 7-STEP SCHOOL REGISTRATION & APPROVAL PROCESS */}
          {vis.onboarding !== false && saasSettings.onboarding_steps.length > 0 && (
            <section id="onboarding-steps" className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 py-16">
              <div className="max-w-7xl mx-auto px-4 sm:px-6">
                <div className="max-w-2xl mb-10">
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    Controlled School Onboarding
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mt-1">
                    7-Step Registration &amp; Payment Approval Process
                  </h2>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {saasSettings.onboarding_steps.map((st) => (
                    <div
                      key={st.step}
                      className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 space-y-2"
                    >
                      <span className="inline-block font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#0F2942] text-white dark:bg-amber-600">
                        Step {st.step}
                      </span>
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        {lang === 'fr' ? st.title_fr || st.title_en : st.title_en}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {lang === 'fr' ? st.desc_fr || st.desc_en : st.desc_en}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* 7. MANUAL MOBILE MONEY PAYMENT EXPLANATION */}
          {vis.payment_guide !== false && (
            <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
              <div className="grid md:grid-cols-12 gap-8 items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8">
                <div className="md:col-span-7 space-y-3">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    <Smartphone className="w-4 h-4" />
                    <span>Manual Mobile Money Verification</span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    Pay via MTN Mobile Money &amp; Orange Money with Zero Hidden Fees
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'fr' ? saasSettings.payment_explanation_fr : saasSettings.payment_explanation_en}
                  </p>
                </div>
                <div className="md:col-span-5 grid gap-3 text-xs">
                  {saasSettings.mtn_momo_enabled && (
                    <div className="p-4 rounded-xl border border-yellow-300 dark:border-yellow-700 bg-yellow-50/70 dark:bg-yellow-950/20">
                      <p className="font-bold text-slate-900 dark:text-white">MTN Mobile Money Supported</p>
                      <p className="text-slate-600 dark:text-slate-300 mt-1">
                        Official account details are displayed directly inside Step 3 of your school onboarding application.
                      </p>
                    </div>
                  )}
                  {saasSettings.orange_money_enabled && (
                    <div className="p-4 rounded-xl border border-orange-300 dark:border-orange-700 bg-orange-50/70 dark:bg-orange-950/20">
                      <p className="font-bold text-slate-900 dark:text-white">Orange Money Supported</p>
                      <p className="text-slate-600 dark:text-slate-300 mt-1">
                        Upload confirmation screenshots and transaction reference IDs for verified manual approval.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 7b. FEATURED PRACTICAL GUIDES (HIGH-VALUE EDITORIAL CONTENT) */}
          <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  {lang === 'fr' ? 'Ressources Gratuites' : 'Free School Management Resources'}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                  {lang === 'fr'
                    ? 'Guides pratiques pour direction, économat et parents'
                    : 'Practical Guides for Principals, Bursars & Families'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedGuideId(undefined);
                  navigateSection('guides');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2942] dark:text-amber-400 hover:underline whitespace-nowrap"
              >
                <span>
                  {lang === 'fr'
                    ? `Voir les ${PUBLIC_GUIDE_ARTICLES.length} guides`
                    : `Browse all ${PUBLIC_GUIDE_ARTICLES.length} guides`}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {PUBLIC_GUIDE_ARTICLES.slice(0, 4).map((art) => (
                <article
                  key={art.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                      {lang === 'fr' ? art.categoryFr : art.categoryEn}
                    </p>
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {lang === 'fr' ? art.titleFr : art.titleEn}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
                      {lang === 'fr' ? art.summaryFr : art.summaryEn}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGuideId(art.id);
                      navigateSection('guides');
                    }}
                    className="self-start inline-flex items-center gap-1 text-xs font-semibold text-[#0F2942] dark:text-amber-400 hover:underline"
                  >
                    <span>{lang === 'fr' ? 'Lire le guide' : 'Read guide'}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </article>
              ))}
            </div>
          </section>

          {/* OPTIONAL PARTICIPATING SCHOOLS DIRECTORY (only shown when enabled in Super Admin visibility settings) */}
          {vis.schools_directory === true && schools.length > 0 && (
            <section id="schools" className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
              <div className="mb-8">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                  {t(lang, 'participatingSchools')}
                </h2>
              </div>
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {schools.map((sc) => (
                  <div
                    key={sc.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between"
                  >
                    <div>
                      <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{sc.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{[sc.city, sc.country].filter(Boolean).join(' · ')}</p>
                      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 line-clamp-3">{sc.public_description}</p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between text-xs font-semibold">
                      <button type="button" onClick={() => loadSchoolProfile(sc.slug, 'home')} className="text-[#0F2942] dark:text-amber-400 hover:underline">
                        View School Site
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setParentForm((p) => ({ ...p, schoolId: String(sc.id) }));
                          openAuth('register_parent');
                        }}
                        className="hover:underline"
                      >
                        Parent Portal
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 8. OPTIONAL AD PLACEMENT (STRICTLY ON PUBLIC INFORMATIONAL PAGES ONLY) */}
          {renderAdSlot('saas-home-mid')}

          {/* 9. FAQ SECTION */}
          {vis.faq !== false && saasSettings.faqs.length > 0 && renderFaqSection()}

          {/* 9. VERIFICATION & CONTACT SUPPORT */}
          {vis.verify !== false && renderVerificationBlock()}
          {vis.contact !== false && renderContactSection()}
        </>
      )}

      {/* 10. COMMERCIAL SAAS FOOTER */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-10 text-xs text-slate-600 dark:text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-8 pb-8 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <img
                src="/assets/aistudio/KRR_Global_Education_Emblem_fc14f529.png"
                alt="KRR GLOBAL Emblem"
                className="w-8 h-8 rounded-lg object-contain shrink-0"
              />
              <p className="font-display text-sm font-bold text-slate-900 dark:text-white">{saasSettings.platform_name}</p>
            </div>
            <p className="leading-relaxed">
              {lang === 'fr' ? saasSettings.platform_tagline_fr : saasSettings.platform_tagline_en}
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-slate-900 dark:text-white">Platform</p>
            <div className="flex flex-col items-start gap-1.5">
              <button type="button" onClick={() => navigateSection('about')} className="hover:underline">About Us</button>
              <button type="button" onClick={() => navigateSection('features')} className="hover:underline">Features</button>
              <button type="button" onClick={() => navigateSection('academics')} className="hover:underline">Academic Pathways</button>
              <button type="button" onClick={() => navigateSection('guides')} className="hover:underline">Guides &amp; Resources</button>
              <button type="button" onClick={() => navigateSection('schools')} className="hover:underline">Partner Schools</button>
              <button type="button" onClick={() => navigateSection('pricing')} className="hover:underline">Pricing Plans</button>
              <button type="button" onClick={() => navigateSection('developers')} className="hover:underline font-semibold">Developer API</button>
              <button type="button" onClick={() => navigateSection('faq')} className="hover:underline">FAQ</button>
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-slate-900 dark:text-white">Legal &amp; Verification</p>
            <div className="flex flex-col items-start gap-1.5">
              <button type="button" onClick={() => navigateSection('privacy')} className="hover:underline">Privacy Policy</button>
              <button type="button" onClick={() => navigateSection('terms')} className="hover:underline">Terms &amp; Conditions</button>
              <button type="button" onClick={() => navigateSection('payment-policy')} className="hover:underline">Subscription &amp; Payment Policy</button>
              <button type="button" onClick={() => navigateSection('verify')} className="hover:underline">Verify Receipt / Report Card</button>
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-slate-900 dark:text-white">Get Started</p>
            <div className="flex flex-col items-start gap-1.5">
              <button type="button" onClick={() => openOnboarding(null, 'onboard')} className="hover:underline">Register a School</button>
              <button type="button" onClick={() => openOnboarding(null, 'track')} className="hover:underline">Track Application Status</button>
              <button type="button" onClick={() => navigateSection('contact')} className="hover:underline">Contact Support</button>
              <button type="button" onClick={() => openAuth('signin')} className="hover:underline font-semibold text-[#0F2942] dark:text-amber-400">
                {t(lang, 'portalSignIn')}
              </button>
            </div>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 flex flex-wrap items-center justify-between gap-4">
          <span>© {new Date().getFullYear()} {saasSettings.footer_copyright}</span>
          <span>{saasSettings.company_legal_name} · {saasSettings.support_email}</span>
        </div>
      </footer>

      {/* Cookie Consent Notice */}
      {saasSettings.cookie_consent_enabled && !cookieDismissed && (
        <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-40 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-lg text-xs flex items-center justify-between gap-3">
          <p className="text-slate-600 dark:text-slate-300">
            {lang === 'fr' ? saasSettings.cookie_notice_fr : saasSettings.cookie_notice_en}
          </p>
          <button
            type="button"
            onClick={() => {
              setCookieDismissed(true);
              try {
                localStorage.setItem('krr_cookie_consent_ack', '1');
              } catch {
                // ignore storage restriction
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0F2942] text-white font-semibold shrink-0"
          >
            Accept
          </button>
        </div>
      )}

      {/* Controlled 7-Step SaaS School Onboarding & Tracker Modal */}
      {wizardState.open && (
        <SaasOnboardingWizard
          lang={lang}
          settings={saasSettings}
          plans={plans}
          initialPlanId={wizardState.planId}
          initialMode={wizardState.mode}
          onClose={() => {
            setWizardState((w) => ({ ...w, open: false }));
            if (window.location.pathname === '/onboard' || window.location.pathname === '/register' || window.location.pathname === '/track') {
              window.history.replaceState(null, '', '/');
            }
          }}
          onOpenSignIn={(prefillEmail) => {
            setWizardState((w) => ({ ...w, open: false }));
            if (prefillEmail) setLoginEmail(prefillEmail);
            openAuth('signin');
          }}
        />
      )}

      {/* Auth Modal (Sign In, Parent Account, Setup, Forgot/Reset Password — NO unapproved school registration) */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 my-8">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/KRR_Global_Education_Emblem_fc14f529.png"
                  alt="KRR GLOBAL Emblem"
                  className="w-8 h-8 rounded-lg object-contain shrink-0"
                />
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {activePortalSlug
                      ? portalDirectory.find((p) => p.route_slug.toLowerCase() === activePortalSlug.toLowerCase())?.[
                          lang === 'fr' ? 'title_fr' : 'title_en'
                        ] || `${saasSettings.platform_name} Portal Access`
                      : lang === 'fr'
                        ? authPortalSettings.welcome_headline_fr
                        : authPortalSettings.welcome_headline_en}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activePortalSlug
                      ? `Direct Portal URL: ${activePortalSlug}`
                      : lang === 'fr'
                        ? authPortalSettings.welcome_subtitle_fr
                        : authPortalSettings.welcome_subtitle_en}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="text-sm text-slate-500 hover:text-slate-900 dark:hover:text-white px-2 py-1 shrink-0"
              >
                Close
              </button>
            </div>

            {bootstrapError && (
              <div className="mt-4 p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-800 dark:text-rose-200">
                <strong>Backend database unavailable:</strong> {bootstrapError} (Ensure the latest code is deployed and <code>DATABASE_URL</code> is set to your Neon PostgreSQL connection string in Vercel/Netlify environment variables.)
              </div>
            )}

            {!bootstrapError && !portalEntryInit && (
              <div className="mt-4 p-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <p className="font-bold">Institutional portal initialization is pending.</p>
                <p>
                  Only authorized Platform Super Administrators may sign in to open institutional portals. Once signed in, click{' '}
                  <strong>Open Institutional Portals Now</strong> in Super Admin → Platform, MoMo &amp; Rules to unlock logins for all schools, staff, parents, and students.
                </p>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs font-semibold">
              {needsSetup && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('setup');
                    setAuthError('');
                  }}
                  className={`px-3 py-1.5 rounded-md whitespace-nowrap ${
                    authTab === 'setup'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Initial Setup
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setAuthTab('signin');
                  setAuthError('');
                }}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap ${
                  authTab === 'signin'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sign In
              </button>
              {regPolicy.parent_registration_enabled && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register_parent');
                    setAuthError('');
                  }}
                  className={`px-3 py-1.5 rounded-md whitespace-nowrap ${
                    authTab === 'register_parent'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Parent Account
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setAuthTab('activate_account');
                  setAuthError('');
                }}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap ${
                  authTab === 'activate_account'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Activate Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthModalOpen(false);
                  openOnboarding(null, 'onboard');
                }}
                className="px-3 py-1.5 rounded-md whitespace-nowrap text-[#0F2942] dark:text-amber-400 hover:underline"
              >
                Onboard a School →
              </button>
            </div>

            {authError && (
              <div className="mt-4 p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-700 dark:text-rose-300">
                {authError}
              </div>
            )}
            {authNotice && (
              <div className="mt-4 p-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                {authNotice}
              </div>
            )}

            {authTab === 'setup' && (
              <form onSubmit={handleSetupSubmit} className="mt-5 space-y-3 text-sm">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Claim the initial Platform Super Admin account for {saasSettings.platform_name}. Access is strictly restricted to pre-authorized platform administrator email addresses.
                </p>
                <input
                  required
                  placeholder="Super Admin Full Name"
                  value={setupForm.fullName}
                  onChange={(e) => setSetupForm({ ...setupForm, fullName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  required
                  type="email"
                  placeholder="Admin Email Address"
                  value={setupForm.email}
                  onChange={(e) => setSetupForm({ ...setupForm, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  placeholder="Phone Number (optional)"
                  value={setupForm.phone}
                  onChange={(e) => setSetupForm({ ...setupForm, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  required
                  type="password"
                  minLength={8}
                  placeholder="Password (min 8 characters)"
                  value={setupForm.password}
                  onChange={(e) => setSetupForm({ ...setupForm, password: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                {hasBootstrapPasscodeEnv && (
                  <input
                    required
                    type="password"
                    placeholder="Server Bootstrap Passcode"
                    value={setupForm.bootstrapPasscode}
                    onChange={(e) => setSetupForm({ ...setupForm, bootstrapPasscode: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                )}
                <button
                  disabled={authBusy}
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] disabled:opacity-50"
                >
                  {authBusy ? 'Initializing...' : 'Claim Platform Super Admin'}
                </button>
              </form>
            )}

            {authTab === 'signin' && (
              <div className="mt-5 space-y-5">
                <form onSubmit={handleLoginSubmit} className="space-y-3 text-sm">
                  <input
                    required
                    type="text"
                    autoComplete="username"
                    placeholder={
                      authPortalSettings.allow_username_login
                        ? 'Institutional Email or Username'
                        : 'Institutional Email Address'
                    }
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <div className="relative">
                    <input
                      required
                      type={showLoginPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full px-3 py-2.5 pr-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      aria-label="Toggle password visibility"
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    disabled={authBusy}
                    type="submit"
                    className="w-full py-2.5 rounded-lg bg-[#0F2942] dark:bg-amber-600 text-white font-semibold hover:opacity-95 disabled:opacity-50"
                  >
                    {authBusy ? 'Signing In...' : 'Sign In to Portal'}
                  </button>
                  <div className="flex flex-wrap justify-between items-center gap-2 text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError('');
                        setAuthNotice('');
                        setAuthTab('forgot_password');
                      }}
                      className="text-[#0F2942] dark:text-amber-400 hover:underline font-medium"
                    >
                      Forgot password?
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError('');
                        setAuthNotice('');
                        setAuthTab('reset_password');
                      }}
                      className="text-slate-500 hover:underline"
                    >
                      Have a reset token?
                    </button>
                  </div>
                </form>

                {authPortalSettings.show_duty_post_cards && portalDirectory.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Provisioned Duty-Post Accounts
                      </p>
                      {activePortalSlug && (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePortalSlug('');
                            window.history.pushState(null, '', '/login');
                          }}
                          className="text-[11px] text-[#0F2942] dark:text-amber-400 hover:underline"
                        >
                          All Portals
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {authPortalSettings.support_notice} Select your assigned portal route below to sign in directly.
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                      {portalDirectory
                        .filter((p) => p.is_active)
                        .map((portal) => {
                          const isSelected =
                            activePortalSlug.toLowerCase() === portal.route_slug.toLowerCase();
                          return (
                            <button
                              key={portal.portal_key}
                              type="button"
                              onClick={() => {
                                setActivePortalSlug(portal.route_slug);
                                setAuthError('');
                                window.history.pushState(null, '', portal.route_slug);
                              }}
                              className={`text-left p-2.5 rounded-lg border text-[11px] transition-colors ${
                                isSelected
                                  ? 'border-[#0F2942] bg-[#0F2942]/5 dark:border-amber-500 dark:bg-amber-950/30 text-slate-900 dark:text-white'
                                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <div className="font-semibold truncate">
                                {lang === 'fr' ? portal.title_fr : portal.title_en}
                              </div>
                              <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {portal.route_slug}
                              </div>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {authTab === 'forgot_password' && (
              <form onSubmit={handleForgotSubmit} className="mt-5 space-y-3 text-sm">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Enter your registered account email to request single-use password reset instructions.
                </p>
                <input
                  required
                  type="email"
                  placeholder="Registered Account Email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  disabled={authBusy}
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] disabled:opacity-50"
                >
                  {authBusy ? 'Requesting Reset...' : 'Send Password Reset Instructions'}
                </button>
                <div className="flex justify-between text-xs pt-1">
                  <button type="button" onClick={() => setAuthTab('signin')} className="hover:underline text-slate-500">
                    ← Back to Sign In
                  </button>
                  <button type="button" onClick={() => setAuthTab('reset_password')} className="hover:underline text-[#0F2942] dark:text-amber-400">
                    Enter Reset Token →
                  </button>
                </div>
              </form>
            )}

            {authTab === 'reset_password' && (
              <form onSubmit={handleResetSubmit} className="mt-5 space-y-3 text-sm">
                <input
                  required
                  placeholder="Password Reset Token"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  required
                  type="password"
                  minLength={8}
                  placeholder="New Password (min 8 characters)"
                  value={resetNewPassword}
                  onChange={(e) => setResetNewPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  disabled={authBusy}
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] disabled:opacity-50"
                >
                  {authBusy ? 'Resetting...' : 'Confirm Password Reset'}
                </button>
                <button type="button" onClick={() => setAuthTab('signin')} className="text-xs hover:underline text-slate-500">
                  ← Back to Sign In
                </button>
              </form>
            )}

            {authTab === 'activate_account' && (
              <form onSubmit={handleActivateSubmit} className="mt-5 space-y-3 text-sm">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Activate your provisioned account by choosing a secure personal password (minimum 8 characters).
                </p>
                <input
                  required
                  placeholder="Account Activation Token"
                  value={activateToken}
                  onChange={(e) => setActivateToken(e.target.value)}
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  required
                  type="password"
                  minLength={8}
                  placeholder="Set Password (min 8 characters)"
                  value={activateNewPassword}
                  onChange={(e) => setActivateNewPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  required
                  type="password"
                  minLength={8}
                  placeholder="Confirm Password"
                  value={activateConfirmPassword}
                  onChange={(e) => setActivateConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  disabled={authBusy}
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white font-semibold hover:bg-[#163A5C] disabled:opacity-50"
                >
                  {authBusy ? 'Activating Account...' : 'Activate Account & Set Password'}
                </button>
                <button type="button" onClick={() => setAuthTab('signin')} className="text-xs hover:underline text-slate-500">
                  ← Back to Sign In
                </button>
              </form>
            )}

            {authTab === 'register_parent' && (
              <form onSubmit={handleParentRegSubmit} className="mt-5 space-y-3 text-sm">
                {schools.length === 0 ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    No active approved schools exist yet. Register a school via the subscription onboarding wizard first.
                  </p>
                ) : (
                  <>
                    <select
                      required
                      value={parentForm.schoolId}
                      onChange={(e) => setParentForm({ ...parentForm, schoolId: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {schools.map((sc) => (
                        <option key={sc.id} value={sc.id}>
                          {sc.name} ({sc.city || sc.country})
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      placeholder="Parent / Guardian Full Name"
                      value={parentForm.fullName}
                      onChange={(e) => setParentForm({ ...parentForm, fullName: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        required
                        type="email"
                        placeholder="Email Address"
                        value={parentForm.email}
                        onChange={(e) => setParentForm({ ...parentForm, email: e.target.value })}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <input
                        required
                        placeholder="Telephone"
                        value={parentForm.phone}
                        onChange={(e) => setParentForm({ ...parentForm, phone: e.target.value })}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        placeholder="WhatsApp Number"
                        value={parentForm.whatsappNumber}
                        onChange={(e) => setParentForm({ ...parentForm, whatsappNumber: e.target.value })}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <input
                        placeholder="Emergency Contact"
                        value={parentForm.emergencyContact}
                        onChange={(e) => setParentForm({ ...parentForm, emergencyContact: e.target.value })}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                    <input
                      placeholder="Residential Address"
                      value={parentForm.address}
                      onChange={(e) => setParentForm({ ...parentForm, address: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <input
                      required
                      type="password"
                      minLength={8}
                      placeholder="Password (min 8 characters)"
                      value={parentForm.password}
                      onChange={(e) => setParentForm({ ...parentForm, password: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                      <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Optional: Request Student Record Link (requires school verification)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          placeholder="Student Reg. No."
                          value={parentForm.studentRegNo}
                          onChange={(e) => setParentForm({ ...parentForm, studentRegNo: e.target.value })}
                          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <input
                          placeholder="Student Full Name"
                          value={parentForm.studentName}
                          onChange={(e) => setParentForm({ ...parentForm, studentName: e.target.value })}
                          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <select
                          value={parentForm.relationship}
                          onChange={(e) => setParentForm({ ...parentForm, relationship: e.target.value })}
                          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        >
                          <option value="PARENT">Parent</option>
                          <option value="GUARDIAN">Guardian</option>
                          <option value="FATHER">Father</option>
                          <option value="MOTHER">Mother</option>
                        </select>
                      </div>
                    </div>
                    <button
                      disabled={authBusy}
                      type="submit"
                      className="w-full py-2.5 rounded-lg bg-[#0F2942] dark:bg-amber-600 text-white font-semibold hover:opacity-95 disabled:opacity-50"
                    >
                      {authBusy ? 'Creating Parent Account...' : 'Create Parent Account'}
                    </button>
                  </>
                )}
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
