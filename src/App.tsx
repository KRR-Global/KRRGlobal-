/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { apiJson, setActiveSchoolOverride, setAuthToken } from './api';
import { AdminDashboard } from './components/AdminDashboard';
import { FirstLoginPasswordGate } from './components/FirstLoginPasswordGate';
import { ParentPortal } from './components/ParentPortal';
import { PublicPortal } from './components/PublicPortal';
import { StudentPortal } from './components/StudentPortal';
import { TeacherPortal } from './components/TeacherPortal';
import { RoleDutyPortal } from './components/portals/RoleDutyPortal';
import { setActiveCurrencyMeta, setDynamicTranslationOverrides, type Lang } from './i18n';
import type { School, SchoolCurrencyConfig, User } from './types';
import { parsePublicLocation } from './routing';

export default function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [needsSetup, setNeedsSetup] = useState(false);
  const [hasBootstrapPasscodeEnv, setHasBootstrapPasscodeEnv] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [school, setSchool] = useState<School | null>(null);

  const parsedRoute = parsePublicLocation();
  const initialVerifyCode = parsedRoute.verifyCode;
  const initialSchoolSlug = parsedRoute.schoolSlug;
  const initialPageSlug = parsedRoute.pageSlug;
  const initialView = parsedRoute.modalAction || parsedRoute.view;
  const initialResetToken = parsedRoute.resetToken;
  const initialActivateToken = parsedRoute.activateToken;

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
    apiJson<{ needsSetup: boolean; hasBootstrapPasscodeEnv: boolean }>('/api/auth/bootstrap-status')
      .then((res) => {
        setNeedsSetup(res.needsSetup);
        setHasBootstrapPasscodeEnv(res.hasBootstrapPasscodeEnv);
      })
      .catch(() => {
        // ignore initial status fetch error
      });
  }, []);

  async function handleLogout() {
    try {
      await apiJson('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore logout error
    }
    setAuthToken(null);
    setActiveSchoolOverride(null);
    setUser(null);
    setSchool(null);
  }

  function handleAuthenticated(authUser: User, authSchool: School | null) {
    setUser(authUser);
    setSchool(authSchool);
    setNeedsSetup(false);
    if (authUser.language === 'fr' || authUser.language === 'en') {
      setLang(authUser.language);
    }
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

  if ((assignedPortal === 'teacher_portal' || user.role === 'teacher') && school) {
    return (
      <TeacherPortal
        user={user}
        school={school}
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onLogout={handleLogout}
      />
    );
  }

  if ((assignedPortal === 'student_portal' || user.role === 'student') && school) {
    return (
      <StudentPortal
        user={user}
        school={school}
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onLogout={handleLogout}
      />
    );
  }

  if ((assignedPortal === 'parent_portal' || user.role === 'parent') && school) {
    return (
      <ParentPortal
        user={user}
        school={school}
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onLogout={handleLogout}
      />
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
      <RoleDutyPortal
        user={user}
        school={school}
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <AdminDashboard
      user={user}
      initialSchool={school}
      lang={lang}
      onChangeLang={setLang}
      theme={theme}
      onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
      onLogout={handleLogout}
    />
  );
}
