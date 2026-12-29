import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  MoreVertical,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { PwaPlatformSettings } from '../types';

export function PWAInstallButton({
  lang = 'en',
  pwaSettings,
}: {
  lang?: 'en' | 'fr';
  pwaSettings?: PwaPlatformSettings;
}) {
  const {
    canInstall,
    hasNativePrompt,
    deviceKind,
    showInstallModal,
    setShowInstallModal,
    triggerNativePrompt,
    install,
  } = usePWAInstall();

  if (pwaSettings?.install_prompt_enabled === false) return null;
  if (!canInstall) return null;

  const buttonLabel =
    lang === 'fr'
      ? pwaSettings?.install_button_label_fr || 'Installer l’app'
      : pwaSettings?.install_button_label_en || 'Install App';

  const modalTitle =
    lang === 'fr'
      ? pwaSettings?.install_banner_title_fr || 'Installez KRR GLOBAL sur votre appareil'
      : pwaSettings?.install_banner_title_en || 'Install KRR GLOBAL on Your Device';

  const modalDesc =
    lang === 'fr'
      ? pwaSettings?.install_banner_desc_fr ||
        'Accédez en un clic depuis votre écran d’accueil sur Android, iPhone, iPad, Windows et Mac.'
      : pwaSettings?.install_banner_desc_en ||
        'Get instant home-screen access on Android, iPhone, iPad, Windows, and Mac with faster loading and offline support.';

  return (
    <>
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        title={modalTitle}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{buttonLabel}</span>
      </button>

      {showInstallModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="krr-pwa-install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowInstallModal(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <img
                  src="/icon-192x192.png"
                  alt={pwaSettings?.short_name || 'KRR GLOBAL'}
                  className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <div>
                  <h2 id="krr-pwa-install-title" className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {modalTitle}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{modalDesc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 shrink-0"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {hasNativePrompt && (
              <div className="p-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-emerald-900 dark:text-emerald-200">
                  <p className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {lang === 'fr' ? 'Installation directe disponible' : 'One-Tap Install Ready'}
                  </p>
                  <p className="mt-0.5 opacity-90">
                    {lang === 'fr'
                      ? 'Votre navigateur prend en charge l’installation directe.'
                      : 'Your browser supports instant installation on this device.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void triggerNativePrompt()}
                  className="px-4 py-2 rounded-lg bg-[#0F2942] text-white text-xs font-semibold hover:bg-[#163A5C] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  {buttonLabel}
                </button>
              </div>
            )}

            <div className="grid gap-3 text-xs">
              {/* iOS / iPadOS */}
              <div
                className={`p-3.5 rounded-xl border ${
                  deviceKind === 'ios'
                    ? 'border-[#0F2942] dark:border-amber-500 bg-slate-50 dark:bg-slate-950'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <p className="font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#0F2942] dark:text-amber-400" />
                  iPhone / iPad (Safari)
                </p>
                <ol className="text-slate-600 dark:text-slate-300 space-y-1 list-decimal list-inside leading-relaxed">
                  <li>
                    {lang === 'fr' ? 'Ouvrez ce site dans Safari et appuyez sur Partager' : 'Open this site in Safari and tap Share'}{' '}
                    <Share className="inline w-3.5 h-3.5 mx-0.5" />.
                  </li>
                  <li>
                    {lang === 'fr'
                      ? 'Choisissez « Sur l’écran d’accueil ».'
                      : 'Scroll down and choose “Add to Home Screen”.'}
                  </li>
                  <li>{lang === 'fr' ? 'Appuyez sur « Ajouter ».' : 'Tap “Add” to install.'}</li>
                </ol>
              </div>

              {/* Android */}
              <div
                className={`p-3.5 rounded-xl border ${
                  deviceKind === 'android'
                    ? 'border-[#0F2942] dark:border-amber-500 bg-slate-50 dark:bg-slate-950'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <p className="font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#0F2942] dark:text-amber-400" />
                  Android (Chrome / Edge / Samsung Internet)
                </p>
                <ol className="text-slate-600 dark:text-slate-300 space-y-1 list-decimal list-inside leading-relaxed">
                  <li>
                    {lang === 'fr' ? 'Appuyez sur le menu' : 'Tap the browser menu'}{' '}
                    <MoreVertical className="inline w-3.5 h-3.5 mx-0.5" />{' '}
                    {lang === 'fr' ? 'en haut à droite.' : 'in the top-right corner.'}
                  </li>
                  <li>
                    {lang === 'fr'
                      ? 'Sélectionnez « Installer l’application » ou « Ajouter à l’écran d’accueil ».'
                      : 'Tap “Install app” or “Add to Home screen”.'}
                  </li>
                  <li>{lang === 'fr' ? 'Confirmez pour créer l’icône sur votre téléphone.' : 'Confirm to add the app icon to your phone.'}</li>
                </ol>
              </div>

              {/* Desktop */}
              <div
                className={`p-3.5 rounded-xl border ${
                  deviceKind === 'desktop_chromium' || deviceKind === 'macos_safari'
                    ? 'border-[#0F2942] dark:border-amber-500 bg-slate-50 dark:bg-slate-950'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <p className="font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-1.5">
                  <Laptop className="w-3.5 h-3.5 text-[#0F2942] dark:text-amber-400" />
                  Windows / Mac / Chromebook
                </p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {lang === 'fr'
                    ? 'Dans Chrome ou Edge, cliquez sur l’icône d’installation dans la barre d’adresse (ou Menu → Enregistrer et partager → Installer). Sur Safari Mac, cliquez sur Fichier → Ajouter au Dock.'
                    : 'In Chrome or Edge, click the install icon in the right side of the address bar (or Menu → Save and share → Install). On Safari for Mac, click File → Add to Dock.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowInstallModal(false)}
              className="w-full py-2.5 rounded-lg bg-[#0F2942] text-white text-xs font-semibold hover:bg-[#163A5C]"
            >
              {lang === 'fr' ? 'Fermer' : 'Done'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator({
  lang = 'en',
  pwaSettings,
}: {
  lang?: 'en' | 'fr';
  pwaSettings?: PwaPlatformSettings;
}) {
  const [offline, setOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const handleOnline = () => setOffline(false);
    const handleOffline = () => setOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-slate-900 text-white border border-amber-500/60 shadow-lg flex items-center gap-2 text-xs font-medium max-w-[92vw]"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>
        {lang === 'fr'
          ? pwaSettings?.offline_notice_fr || 'Vous êtes hors ligne. Les pages déjà visitées restent consultables.'
          : pwaSettings?.offline_notice_en || 'You are offline. Previously loaded pages remain available.'}
      </span>
    </div>
  );
}
