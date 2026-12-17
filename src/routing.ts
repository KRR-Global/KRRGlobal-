export type PlatformPublicView =
  | 'home'
  | 'about'
  | 'features'
  | 'academics'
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
  schoolSlug?: string;
  pageSlug?: string;
  verifyCode?: string;
  resetToken?: string;
  activateToken?: string;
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

  if (querySchool) {
    return {
      view: 'home',
      schoolSlug: querySchool,
      pageSlug: queryPage || 'home',
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
    };
  }

  if (queryView === 'onboard' || queryView === 'track') {
    return {
      view: 'home',
      modalAction: queryView,
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
    };
  }

  if (queryView && isPlatformPublicView(queryView)) {
    return {
      view: queryView,
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
    };
  }

  if (queryVerify) {
    return {
      view: 'verify',
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
    };
  }

  // Clean pathname support (critical for Vercel, Netlify, and direct browser links)
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const segments = cleanPath === '/' ? [] : cleanPath.slice(1).split('/').map((s) => decodeURIComponent(s));

  if (segments.length === 0 || segments[0] === 'index.html') {
    return { view: 'home', resetToken: queryResetToken, activateToken: queryActivateToken };
  }

  const head = segments[0].toLowerCase();

  if (head === 'school' && segments[1]) {
    return {
      view: 'home',
      schoolSlug: segments[1],
      pageSlug: segments[2] || 'home',
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
    };
  }

  if (head === 'verify') {
    return {
      view: 'verify',
      verifyCode: segments[1] || queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
    };
  }

  if (head === 'onboard' || head === 'register') {
    return {
      view: 'home',
      modalAction: 'onboard',
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
    };
  }

  if (head === 'track') {
    return {
      view: 'home',
      modalAction: 'track',
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
    };
  }

  if (isPlatformPublicView(head)) {
    return {
      view: head,
      verifyCode: queryVerify,
      resetToken: queryResetToken,
      activateToken: queryActivateToken,
    };
  }

  return { view: 'home', resetToken: queryResetToken, activateToken: queryActivateToken };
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
