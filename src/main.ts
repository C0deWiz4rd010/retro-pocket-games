import './styles/index.css';
import { registerSW } from 'virtual:pwa-register';
import {
  flushSettings,
  loadSettings,
  settings,
  updateSettings,
  onSettingsChange,
} from '@store/settings';
import { audio } from '@core/AudioManager';
import { loadProfile } from '@store/profile';
import { loadAchievements } from '@store/achievements';
import { loadDaily } from '@store/dailyStore';
import { loadPrefs } from '@store/prefs';
import { detectLocale, ensureLocale, t } from '@i18n/index';
import { activateWaitingWorker, initPwaUx, offlineReadyToast, updateReadyBanner } from '@app/pwa';
import { showErrorScreen } from '@app/errorScreen';
import { App } from '@app/App';
import { readBrowserPref, writeBrowserPref } from '@utils/browserPrefs';
import { el } from '@utils/dom';

async function boot(): Promise<void> {
  await Promise.all([loadSettings(), loadProfile(), loadAchievements(), loadDaily(), loadPrefs()]);

  // First-run system-preference detection (locale + reduced motion).
  if (!readBrowserPref('rp:localeSet')) {
    updateSettings({ locale: detectLocale() });
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      updateSettings({ a11y: { ...settings().a11y, reducedMotion: true } });
    }
    writeBrowserPref('rp:localeSet', '1');
  }

  // German is a lazy chunk: fetch it before the first render so no English text flashes.
  await ensureLocale(settings().locale);

  // Count sessions (drives the delayed install banner).
  writeBrowserPref('rp:sessions', String((Number(readBrowserPref('rp:sessions')) || 0) + 1));

  // Keep the launcher as the default landing page. BIOS remains opt-in.
  if (settings().bios.showEachLaunch && !location.hash) {
    location.hash = '#/bios';
  }
  writeBrowserPref('rp:seen', '1');

  // React to live settings changes: re-sync music. (GameHost subscribes for the CRT shader while a
  // game runs, so the engine never has to load just to handle settings.)
  onSettingsChange(() => audio.syncMusic());

  initPwaUx();
  const app = new App();
  await app.init();
}

// Service worker: prompt to refresh when a new build is waiting + offline-ready confirmation.
registerSW({
  immediate: true,
  onOfflineReady: () => offlineReadyToast(),
  // A controller can change when somebody confirms the update in another tab.
  // Let the current tab keep its run and reload only after its own confirmation.
  onNeedReload: () => undefined,
  onNeedRefresh: () =>
    updateReadyBanner(async () => {
      await flushSettings();
      await activateWaitingWorker();
    }),
});

// Global safety net — surface a friendly screen instead of a blank page on a fatal error.
window.addEventListener('error', (e) => showErrorScreen(String(e.error?.stack ?? e.message)));
window.addEventListener('unhandledrejection', (e) =>
  showErrorScreen(String((e.reason as Error)?.stack ?? e.reason)),
);

let saveErrorTimer = 0;
window.addEventListener('rp:save-error', () => {
  if (document.querySelector('.save-warning')) return;
  const status = el('div', { class: 'save-warning', role: 'status' }, [t('settings.saveFail')]);
  document.body.append(status);
  window.clearTimeout(saveErrorTimer);
  saveErrorTimer = window.setTimeout(() => status.remove(), 5500);
});

boot().catch((err: unknown) => showErrorScreen(String((err as Error)?.stack ?? err)));
