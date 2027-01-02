/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  apiJson,
  applyPublicDomainConfig,
  setActiveSchoolOverride,
  setAuthToken,
  type PublicDomainConfig,
} from './api';
import { AdminDashboard } from './components/AdminDashboard';
import { FirstLoginPasswordGate } from './components/FirstLoginPasswordGate';
import { ParentPortal } from './components/ParentPortal';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { PublicPortal } from './components/PublicPortal';
import { StudentPortal } from './components/StudentPortal';
import { TeacherPortal } from './components/TeacherPortal';
import { RoleDutyPortal } from './components/portals/RoleDutyPortal';
import { setActiveCurrencyMeta, setDynamicTranslationOverrides, type Lang } from './i18n';
import type { School, SchoolCurrencyConfig, User } from './types';
import { parsePublicLocation, PORTAL_KEY_TO_ROUTE, resolvePortalFromPath } from './routing';

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [hasBootstrapPasscodeEnv, setHasBootstrapPasscodeEnv] = useState(false);
  const [platformInitialized, setPlatformInitialized] = useState(true);
  const [bootstrapError, setBootstrapError] = useState('');
  const [superAdminVerifyNotice, setSuperAdminVerifyNotice] = useState('');
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname);

  const [user, setUser] = useState<User | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [authHydrating, setAuthHydrating] = useState(true);

  const parsedRoute = parsePublicLocation(currentPath, window.location.search);
  const initialVerifyCode = parsedRoute.verifyCode;
  const initialSchoolSlug = parsedRoute.schoolSlug;
  const initialPageSlug = parsedRoute.pageSlug;
  const initialView = parsedRoute.modalAction || parsedRoute.view;
  const initialResetToken = parsedRoute.resetToken;
  const initialActivateToken = parsedRoute.activateToken;
  const initialPortalSlug = parsedRoute.portalSlug;
  const initialAuthAction = parsedRoute.authAction;

  useEffect(() => {
    const onPop = () => setCurrentPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = user ? 'noindex, nofollow' : 'index, follow';
  }, [user]);

  useEffect(() => {
    let iconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!iconLink) {
      iconLink = document.createElement('link');
      iconLink.rel = 'icon';
      document.head.appendChild(iconLink);
    }
    if (school) {
      document.title = school.seo_title ? school.seo_title : `${school.name} — KRR GLOBAL`;
      iconLink.href = school.favicon_url || '/favicon.ico';
    } else {
      iconLink.href = '/favicon.ico';
    }
  }, [school]);

  useEffect(() => {
    apiJson<{
      needsSetup: boolean;
      hasBootstrapPasscodeEnv: boolean;
      platformInitialized?: boolean;
      domainConfig?: PublicDomainConfig;
    }>('/api/auth/bootstrap-status')
      .then((res) => {
        applyPublicDomainConfig(res.domainConfig);
        setNeedsSetup(res.needsSetup);
        setHasBootstrapPasscodeEnv(res.hasBootstrapPasscodeEnv);
        if (typeof res.platformInitialized === 'boolean') {
          setPlatformInitialized(res.platformInitialized);
        }
        setBootstrapError('');
      })
      .catch((err) => {
        setBootstrapError((err as Error)?.message || 'Unable to verify backend setup status.');
      });

    let cancelled = false;
    apiJson<{ user: User; school: School | null }>('/api/auth/me')
      .then((res) => {
        if (cancelled || !res?.user) return;
        setUser(res.user);
        setSchool(res.school ?? null);
        if (res.user.language === 'fr' || res.user.language === 'en') {
          setLang(res.user.language);
        }
        const activeRoutePortal = resolvePortalFromPath(window.location.pathname);
        if (!activeRoutePortal) {
          const targetRoute =
            res.user.portalRouteSlug ||
            PORTAL_KEY_TO_ROUTE[res.user.assignedPortal || res.user.portal_key || ''] ||
            (res.user.role === 'platform_super_admin' ? '/super-admin' : '/');
          if (targetRoute !== '/' && window.location.pathname === '/') {
            navigateAppPath(targetRoute);
          }
        }
      })
      .catch(() => {
        // Not signed in or session expired — stay unauthenticated
      })
      .finally(() => {
        if (!cancelled) {
          setAuthHydrating(false);
        }
      });

    if (parsedRoute.verifySuperAdminToken) {
      apiJson<{ ok: boolean; email: string }>('/api/saas/verify-super-admin-email', {
        method: 'POST',
        body: JSON.stringify({ token: parsedRoute.verifySuperAdminToken }),
      })
        .then((res) => {
          setSuperAdminVerifyNotice(`Super Admin email ${res.email} has been verified. You may now sign in.`);
        })
        .catch((err) => {
          setSuperAdminVerifyNotice(`Verification failed: ${(err as Error).message}`);
        });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  function navigateAppPath(nextPath: string) {
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    setCurrentPath(nextPath);
  }

  async function handleLogout() {
    try {
      await apiJson('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore logout error
    }
    setAuthToken(null);
    setActiveSchoolOverride(null);
    try {
      window.sessionStorage.removeItem('krr_admin_tab');
      window.sessionStorage.removeItem('krr_saas_subtab');
      window.sessionStorage.removeItem('krr_infra_subtab');
    } catch {
      // ignore storage access issues
    }
    setUser(null);
    setSchool(null);
    navigateAppPath('/');
  }

  function handleAuthenticated(authUser: User, authSchool: School | null) {
    setUser(authUser);
    setSchool(authSchool);
    setNeedsSetup(false);
    if (authUser.language === 'fr' || authUser.language === 'en') {
      setLang(authUser.language);
    }
    const targetRoute =
      authUser.portalRouteSlug ||
      PORTAL_KEY_TO_ROUTE[authUser.assignedPortal || authUser.portal_key || ''] ||
      (authUser.role === 'platform_super_admin' ? '/super-admin' : '/');
    navigateAppPath(targetRoute);
  }

  useEffect(() => {
    const schoolIdParam = school?.id ? `?schoolId=${school.id}` : '';
    apiJson<{ en: Record<string, string>; fr: Record<string, string> }>(`/api/translations${schoolIdParam}`)
      .then((res) => {
        if (res?.en || res?.fr) {
          setDynamicTranslationOverrides({ en: res.en, fr: res.fr });
        }
      })
      .catch(() => {
        // non-fatal
      });

    if (user && school) {
      apiJson<{ config: SchoolCurrencyConfig }>('/api/school/currency-config')
        .then((res) => {
          if (res?.config) {
            setActiveCurrencyMeta({
              currency: res.config.currency,
              symbol: res.config.symbol,
              precision: res.config.precision,
              locale: res.config.locale,
            });
          }
        })
        .catch(() => {
          setActiveCurrencyMeta({ currency: school.currency });
        });
    } else if (!user) {
      setActiveCurrencyMeta({ currency: 'XAF', symbol: 'FCFA', precision: 0, locale: 'fr-CM' });
    }
  }, [user, school]);

  if (!user && authHydrating && resolvePortalFromPath(currentPath)) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-slate-300 dark:border-slate-700 border-t-[#0F2942] dark:border-t-amber-500 animate-spin" />
          <p className="text-sm font-medium">Restoring your secure session…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <PublicPortal
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        needsSetup={needsSetup}
        hasBootstrapPasscodeEnv={hasBootstrapPasscodeEnv}
        initialVerifyCode={initialVerifyCode}
        initialSchoolSlug={initialSchoolSlug}
        initialPageSlug={initialPageSlug}
        initialView={initialView}
        initialResetToken={initialResetToken}
        initialActivateToken={initialActivateToken}
        initialPortalSlug={initialPortalSlug}
        initialAuthAction={initialAuthAction}
        platformInitialized={platformInitialized}
        bootstrapError={bootstrapError}
        initialAuthNotice={superAdminVerifyNotice}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (Number(user.must_change_password) === 1) {
    return (
      <FirstLoginPasswordGate
        user={user}
        school={school}
        lang={lang}
        onPasswordUpdated={(updated) => setUser(updated)}
        onLogout={handleLogout}
      />
    );
  }

  const assignedPortal = user.assignedPortal || user.portal_key || '';
  const authorizedPortalRoute = user.portalRouteSlug || PORTAL_KEY_TO_ROUTE[assignedPortal] || '/';
  const requestedPortal = resolvePortalFromPath(currentPath);

  if (
    user.role !== 'platform_super_admin' &&
    user.role !== 'student' &&
    user.role !== 'parent' &&
    user.role !== 'teacher' &&
    user.role !== 'school_owner' &&
    user.role !== 'school_administrator' &&
    !assignedPortal &&
    (!Array.isArray(user.authorizedPortals) || user.authorizedPortals.length === 0)
  ) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 space-y-4 text-center">
          <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="font-display text-xl font-bold">No Active Duty Post Assigned</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your staff account is active, but no duty post or institutional portal has been assigned to you yet. Send a request to notify your School Proprietor or Principal.
          </p>
          <button
            type="button"
            onClick={async () => {
              try {
                await apiJson('/api/auth/request-duty-post-assignment', {
                  method: 'POST',
                  body: JSON.stringify({ note: 'Requesting active duty post portal assignment.' }),
                });
                setSuperAdminVerifyNotice('Your request for an active duty post has been sent to your school administrator.');
              } catch (err) {
                setSuperAdminVerifyNotice((err as Error).message);
              }
            }}
            className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-sm font-semibold hover:opacity-95"
          >
            Request Duty Post Assignment
          </button>
          {superAdminVerifyNotice && (
            <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg px-3 py-2">
              {superAdminVerifyNotice}
            </p>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  if (user.role !== 'platform_super_admin' && user.portalIsActive === false) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 space-y-4 text-center">
          <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="font-display text-xl font-bold">Portal Temporarily Disabled</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your assigned institutional portal is currently disabled by platform administration. Please contact your school administrator for assistance.
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-sm font-semibold hover:opacity-95"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // Enforce strict client-side route guard matching server authorizedPortals
  if (
    requestedPortal &&
    user.role !== 'platform_super_admin' &&
    Array.isArray(user.authorizedPortals) &&
    user.authorizedPortals.length > 0 &&
    !user.authorizedPortals.includes(requestedPortal.portalKey)
  ) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 space-y-4 text-center">
          <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
          <h1 className="font-display text-xl font-bold">Access Denied</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your account ({user.role.replace(/_/g, ' ')}) is not authorized to open <code className="font-mono">{requestedPortal.portalSlug}</code>.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigateAppPath(authorizedPortalRoute)}
              className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-sm font-semibold hover:opacity-95"
            >
              Go to My Authorized Portal
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if ((assignedPortal === 'teacher_portal' || user.role === 'teacher') && school) {
    return (
      <>
        <TeacherPortal
          user={user}
          school={school}
          lang={lang}
          onChangeLang={setLang}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          onLogout={handleLogout}
        />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  if ((assignedPortal === 'student_portal' || user.role === 'student') && school) {
    return (
      <>
        <StudentPortal
          user={user}
          school={school}
          lang={lang}
          onChangeLang={setLang}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          onLogout={handleLogout}
        />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  if ((assignedPortal === 'parent_portal' || user.role === 'parent') && school) {
    return (
      <>
        <ParentPortal
          user={user}
          school={school}
          lang={lang}
          onChangeLang={setLang}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          onLogout={handleLogout}
        />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  const isExecutiveAdmin =
    assignedPortal === 'super_admin' ||
    assignedPortal === 'executive_admin' ||
    user.role === 'platform_super_admin' ||
    user.role === 'school_owner' ||
    user.role === 'school_administrator' ||
    !school;

  if (!isExecutiveAdmin && school) {
    return (
      <>
        <RoleDutyPortal
          user={user}
          school={school}
          lang={lang}
          onChangeLang={setLang}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          onLogout={handleLogout}
        />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  return (
    <>
      <AdminDashboard
        user={user}
        initialSchool={school}
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onLogout={handleLogout}
      />
      <OfflineIndicator lang={lang} />
    </>
  );
}
