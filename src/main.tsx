import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const RELOAD_GUARD_KEY = 'krr_last_update_reload';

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

// Recover cleanly if a newly deployed release replaced hashed JS/CSS chunks under an open tab
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  triggerSingleReload();
});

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
