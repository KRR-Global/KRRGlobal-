export type PlatformPublicView =
  | 'home'
  | 'about'
  | 'features'
  | 'academics'
  | 'guides'
  | 'schools'
  | 'pricing'
  | 'faq'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'payment-policy'
  | 'verify'
  | 'developers';

export const STANDALONE_PUBLIC_VIEWS: ReadonlyArray<PlatformPublicView> = [
  'about',
  'features',
  'academics',
  'guides',
  'schools',
  'pricing',
  'faq',
  'contact',
  'privacy',
  'terms',
  'payment-policy',
  'verify',
  'developers',
];

export interface ParsedPublicLocation {
  view: PlatformPublicView;
  modalAction?: 'onboard' | 'track';
  authAction?: 'signin' | 'forgot_password' | 'reset_password' | 'activate_account' | 'register_parent';
  portalSlug?: string;
  portalKey?: string;
  schoolSlug?: string;
  pageSlug?: string;
  verifyCode?: string;
  resetToken?: string;
  activateToken?: string;
  verifySuperAdminToken?: string;
}

export const PORTAL_KEY_TO_ROUTE: Record<string, string> = {
  super_admin: '/super-admin',
  executive_admin: '/executive-admin',
  principal_portal: '/principal',
  vice_principal_portal: '/vice-principal',
  bursar_portal: '/bursar',
  secretary_portal: '/secretary',
  discipline_portal: '/discipline-master',
  welfare_portal: '/welfare',
  security_portal: '/security',
  hod_portal: '/hod',
  exam_officer_portal: '/exam-officer',
  academic_coordinator_portal: '/academic-coordinator',
  hr_portal: '/hr',
  inventory_portal: '/inventory',
  library_portal: '/library',
  health_portal: '/health',
  transport_portal: '/transport',
  boarding_portal: '/boarding',
  ict_portal: '/ict',
  teacher_portal: '/teacher',
  nursery_portal: '/nursery',
  primary_portal: '/primary',
  parent_portal: '/parent',
  student_portal: '/student',
  staff_workspace: '/staff',
};

export const ROUTE_TO_PORTAL_KEY: Record<string, string> = Object.fromEntries(
  Object.entries(PORTAL_KEY_TO_ROUTE).map(([key, route]) => [route.slice(1).toLowerCase(), key])
);

export function resolvePortalFromPath(pathname: string): { portalSlug: string; portalKey: string } | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (clean === '/' || clean === '/index.html') return null;
  const seg = clean.slice(1).split('/')[0];
  if (seg && ROUTE_TO_PORTAL_KEY[seg]) {
    return { portalSlug: `/${seg}`, portalKey: ROUTE_TO_PORTAL_KEY[seg] };
  }
  return null;
}

export function isPlatformPublicView(value: string): value is PlatformPublicView {
  return value === 'home' || (STANDALONE_PUBLIC_VIEWS as ReadonlyArray<string>).includes(value);
}

export function parsePublicLocation(
  pathname: string = window.location.pathname,
  search: string = window.location.search
): ParsedPublicLocation {
  const params = new URLSearchParams(search);
  const queryVerify = params.get('verify')?.trim() || undefined;
  const querySchool = params.get('school')?.trim() || undefined;
  const queryPage = params.get('page')?.trim() || undefined;
  const queryView = params.get('view')?.trim() || '';
  const queryResetToken = params.get('reset_token')?.trim() || undefined;
  const queryActivateToken = params.get('activate_token')?.trim() || undefined;
  const queryVerifySuperAdmin = params.get('verify_super_admin')?.trim() || undefined;

  if (querySchool) {
    return {
      view: 'home',
      schoolSlug: querySchool,
      pageSlug: queryPage || 'home',
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  if (queryView === 'onboard' || queryView === 'track') {
    return {
      view: 'home',
      modalAction: queryView,
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  if (queryView && isPlatformPublicView(queryView)) {
    return {
      view: queryView,
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  if (queryVerify) {
    return {
      view: 'verify',
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  // Clean pathname support (critical for Vercel, Netlify, and direct browser links)
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const segments = cleanPath === '/' ? [] : cleanPath.slice(1).split('/').map((s) => decodeURIComponent(s));

  if (segments.length === 0 || segments[0] === 'index.html') {
    return {
      view: 'home',
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  const head = segments[0].toLowerCase();

  // Direct authentication action routes
  if (head === 'login' || head === 'signin') {
    return {
      view: 'home',
      authAction: 'signin',
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }
  if (head === 'forgot-password') {
    return { view: 'home', authAction: 'forgot_password', verifySuperAdminToken: queryVerifySuperAdmin };
  }
  if (head === 'reset-password') {
    return { view: 'home', authAction: 'reset_password', resetToken: queryResetToken, verifySuperAdminToken: queryVerifySuperAdmin };
  }
  if (head === 'activate' || head === 'activate-account') {
    return {
      view: 'home',
      authAction: 'activate_account',
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }
  if (head === 'parent-register') {
    return { view: 'home', authAction: 'register_parent', verifySuperAdminToken: queryVerifySuperAdmin };
  }

  // Direct dedicated portal URLs (/super-admin, /principal, /bursar, /welfare, etc.)
  const matchedPortal = ROUTE_TO_PORTAL_KEY[head];
  if (matchedPortal) {
    return {
      view: 'home',
      authAction: 'signin',
      portalSlug: `/${head}`,
      portalKey: matchedPortal,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  if (head === 'school' && segments[1]) {
    return {
      view: 'home',
      schoolSlug: segments[1],
      pageSlug: segments[2] || 'home',
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  if (head === 'verify') {
    return {
      view: 'verify',
      verifyCode: segments[1] || queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  if (head === 'onboard' || head === 'register') {
    return {
      view: 'home',
      modalAction: 'onboard',
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  if (head === 'track') {
    return {
      view: 'home',
      modalAction: 'track',
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  if (isPlatformPublicView(head)) {
    return {
      view: head,
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
      verifySuperAdminToken: queryVerifySuperAdmin,
    };
  }

  return {
    view: 'home',
    resetToken: queryResetToken,
    activateToken: queryActivateToken,
    verifySuperAdminToken: queryVerifySuperAdmin,
  };
}

export function buildPublicPath(opts: {
  view?: PlatformPublicView;
  schoolSlug?: string | null;
  pageSlug?: string | null;
  hash?: string;
}): string {
  if (opts.schoolSlug) {
    const slug = encodeURIComponent(opts.schoolSlug);
    const page = opts.pageSlug && opts.pageSlug !== 'home' ? `/${encodeURIComponent(opts.pageSlug)}` : '';
    return `/school/${slug}${page}`;
  }
  const view = opts.view || 'home';
  if (view === 'home') {
    return opts.hash ? `/#${encodeURIComponent(opts.hash)}` : '/';
  }
  return `/${view}`;
}

export function navigateAppPath(path: string): void {
  const next = path.startsWith('/') ? path : `/${path}`;
  if (window.location.pathname !== next) {
    window.history.pushState({}, '', next);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
