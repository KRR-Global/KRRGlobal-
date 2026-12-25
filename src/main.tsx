import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const RELOAD_GUARD_KEY = 'krr_last_update_reload';
const CURRENT_BUILD_ID = typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : '';

function triggerSingleReload() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    if (Date.now() - last < 15_000) return;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
  window.location.reload();
}

async function purgeCachesAndReload() {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
    }
  } catch {
    // ignore cache cleanup errors
  }
  triggerSingleReload();
}

async function checkRemoteBuildVersion() {
  if (!import.meta.env.PROD || !CURRENT_BUILD_ID || !navigator.onLine) return;
  try {
    const res = await fetch(`/build-info.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return;
    const data = (await res.json()) as { buildId?: string };
    if (data?.buildId && typeof data.buildId === 'string' && data.buildId !== CURRENT_BUILD_ID) {
      await purgeCachesAndReload();
    }
  } catch {
    // ignore transient offline errors
  }
}

// Recover cleanly if a newly deployed release replaced hashed JS/CSS chunks under an open tab
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  void purgeCachesAndReload();
});

// Check deployed build-info.json immediately and periodically so browsers never stay stuck on older bundles
if (import.meta.env.PROD) {
  void checkRemoteBuildVersion();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkRemoteBuildVersion();
    }
  });
  window.addEventListener('focus', () => {
    void checkRemoteBuildVersion();
  });
  window.setInterval(() => {
    void checkRemoteBuildVersion();
  }, 60_000);
}

// Register service worker in production with active update checks & instant reload on new deploy
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let controllerChanged = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || controllerChanged) return;
    controllerChanged = true;
    triggerSingleReload();
  });

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      void updateSW(true);
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;

      const checkForUpdate = () => {
        if (!navigator.onLine) return;
        registration.update().catch(() => {
          // ignore transient offline errors
        });
      };

      // Check immediately on load, whenever the tab regains focus, and every 60s while active
      checkForUpdate();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkForUpdate();
        }
      });
      window.addEventListener('focus', checkForUpdate);
      window.setInterval(checkForUpdate, 60_000);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
