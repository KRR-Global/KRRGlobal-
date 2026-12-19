import { useEffect, useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ lang = 'en' }: { lang?: 'en' | 'fr' }) {
  const { canInstall, showIOSGuide, setShowIOSGuide, install } = usePWAInstall();

  if (!canInstall) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => void install()}
        className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        title={lang === 'fr' ? 'Installer l’application KRR GLOBAL' : 'Install KRR GLOBAL app'}
      >
        <Download className="w-3.5 h-3.5" />
        <span>{lang === 'fr' ? 'Installer' : 'Install App'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="krr-ios-install-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="krr-ios-install-title" className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'fr' ? 'Installer KRR GLOBAL sur iPhone / iPad' : 'Install KRR GLOBAL on iPhone / iPad'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {lang === 'fr'
                    ? 'Ajoutez le portail sur votre écran d’accueil pour un accès rapide.'
                    : 'Add the portal to your home screen for quick app-like access.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-2.5 list-decimal list-inside">
              <li className="leading-relaxed">
                {lang === 'fr' ? 'Appuyez sur le bouton Partager' : 'Tap the Share button'}{' '}
                <Share className="inline w-3.5 h-3.5 mx-0.5 text-[#0F2942] dark:text-amber-400" />{' '}
                {lang === 'fr' ? 'dans Safari.' : 'in Safari.'}
              </li>
              <li className="leading-relaxed">
                {lang === 'fr'
                  ? 'Faites défiler et choisissez « Sur l’écran d’accueil ».'
                  : 'Scroll down and choose “Add to Home Screen”.'}
              </li>
              <li className="leading-relaxed">
                {lang === 'fr' ? 'Appuyez sur « Ajouter » pour confirmer.' : 'Tap “Add” to confirm.'}
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 rounded-lg bg-[#0F2942] text-white text-xs font-semibold hover:bg-[#163A5C]"
            >
              {lang === 'fr' ? 'Compris' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator({ lang = 'en' }: { lang?: 'en' | 'fr' }) {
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
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-slate-900 text-white border border-amber-500/60 shadow-lg flex items-center gap-2 text-xs font-medium"
    >
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>
        {lang === 'fr'
          ? 'Vous êtes hors ligne. Les pages déjà visitées restent consultables.'
          : 'You are offline. Previously loaded pages remain available.'}
      </span>
    </div>
  );
}
