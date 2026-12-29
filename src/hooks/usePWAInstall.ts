import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PwaDeviceKind = 'android' | 'ios' | 'macos_safari' | 'desktop_chromium' | 'firefox' | 'other';

const DISMISSED_KEY = 'krr_pwa_install_dismissed';

function detectDeviceKind(): PwaDeviceKind {
  if (typeof window === 'undefined') return 'other';
  const ua = window.navigator.userAgent || '';
  const platform = (window.navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform || window.navigator.platform || '';
  const isIPadOS = /Macintosh/i.test(ua) && (window.navigator.maxTouchPoints || 0) > 1;
  if (/iPad|iPhone|iPod/i.test(ua) || isIPadOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Firefox/i.test(ua)) return 'firefox';
  if (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR/i.test(ua) && /Mac/i.test(platform + ' ' + ua)) {
    return 'macos_safari';
  }
  if (/Chrome|Chromium|Edg|OPR|Brave|SamsungBrowser/i.test(ua)) return 'desktop_chromium';
  return 'other';
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [deviceKind, setDeviceKind] = useState<PwaDeviceKind>('other');
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [installOutcome, setInstallOutcome] = useState<'idle' | 'accepted' | 'dismissed'>('idle');

  useEffect(() => {
    const checkStandalone = () => {
      const mql = window.matchMedia?.('(display-mode: standalone)');
      const standalone =
        Boolean(mql?.matches) ||
        Boolean(window.matchMedia?.('(display-mode: window-controls-overlay)').matches) ||
        Boolean((window.navigator as { standalone?: boolean }).standalone);
      setIsInstalled(standalone);
    };

    checkStandalone();
    setDeviceKind(detectDeviceKind());

    try {
      setIsDismissed(window.sessionStorage.getItem(DISMISSED_KEY) === '1');
    } catch {
      // ignore storage restrictions
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowInstallModal(false);
      setInstallOutcome('accepted');
    };

    const mql = window.matchMedia?.('(display-mode: standalone)');
    const onDisplayModeChange = () => checkStandalone();
    mql?.addEventListener?.('change', onDisplayModeChange);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      mql?.removeEventListener?.('change', onDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  async function triggerNativePrompt(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      setInstallOutcome(choice.outcome);
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
        setShowInstallModal(false);
      }
      return choice.outcome;
    } catch {
      return 'unavailable';
    }
  }

  async function install(): Promise<'accepted' | 'dismissed' | 'guide'> {
    if (deferredPrompt) {
      const outcome = await triggerNativePrompt();
      if (outcome !== 'unavailable') return outcome;
    }
    setShowInstallModal(true);
    return 'guide';
  }

  function dismiss() {
    setIsDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // ignore storage restrictions
    }
  }

  return {
    canInstall: !isInstalled,
    hasNativePrompt: Boolean(deferredPrompt),
    isInstalled,
    isIOS: deviceKind === 'ios',
    deviceKind,
    isDismissed,
    installOutcome,
    showInstallModal,
    setShowInstallModal,
    showIOSGuide: showInstallModal,
    setShowIOSGuide: setShowInstallModal,
    triggerNativePrompt,
    install,
    dismiss,
  };
}
