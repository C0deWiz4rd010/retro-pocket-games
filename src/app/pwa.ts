import { el } from '@utils/dom';
import { t } from '@i18n/index';
import { icon } from '@ui/icons';
import { readBrowserPref, writeBrowserPref } from '@utils/browserPrefs';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Custom install prompt + offline-ready toast. Captures `beforeinstallprompt`, then shows a
 * dismissible banner after the second session so it isn't pushy. See docs/05 §5.
 */
export function initPwaUx(): void {
  let deferred: BeforeInstallPromptEvent | null = null;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    const sessions = Number(readBrowserPref('rp:sessions') ?? '0');
    if (sessions >= 2 && !readBrowserPref('rp:installDismissed')) showInstallBanner();
  });

  // iOS Safari never fires `beforeinstallprompt`, so guide users to Add-to-Home-Screen
  // manually after they've returned a couple of times (docs/05 §5, audit §8).
  const sessions = Number(readBrowserPref('rp:sessions') ?? '0');
  if (
    isIosDevice() &&
    !isStandalone() &&
    sessions >= 2 &&
    !readBrowserPref('rp:iosHintDismissed')
  ) {
    showIosHint();
  }

  function showIosHint(): void {
    if (document.querySelector('.install-banner')) return;
    const banner = el('div', { class: 'install-banner' }, [
      el('span', {}, ['📲 ' + t('install.ios.text')]),
      el('div', { class: 'install-banner__actions' }, [
        el(
          'button',
          {
            class: 'iconbtn',
            'aria-label': t('common.dismiss'),
            onClick: () => {
              writeBrowserPref('rp:iosHintDismissed', '1');
              banner.remove();
            },
          },
          ['✕'],
        ),
      ]),
    ]);
    document.body.append(banner);
  }

  function showInstallBanner(): void {
    if (document.querySelector('.install-banner')) return;
    const banner = el('div', { class: 'install-banner' }, [
      el('span', { class: 'install-banner__text' }, [icon('download'), t('install.text')]),
      el('div', { class: 'install-banner__actions' }, [
        el(
          'button',
          {
            class: 'btn btn--primary',
            onClick: async () => {
              banner.remove();
              if (!deferred) return;
              const prompt = deferred;
              deferred = null;
              try {
                await prompt.prompt();
                await prompt.userChoice;
              } catch (error) {
                console.warn('[pwa] install prompt unavailable', error);
              }
            },
          },
          [t('install.cta')],
        ),
        el(
          'button',
          {
            class: 'iconbtn',
            'aria-label': t('common.dismiss'),
            onClick: () => {
              writeBrowserPref('rp:installDismissed', '1');
              banner.remove();
            },
          },
          ['✕'],
        ),
      ]),
    ]);
    document.body.append(banner);
  }
}

/** Briefly confirm the app is cached for offline use (fired by the SW registration). */
export function offlineReadyToast(): void {
  const toast = el('div', { class: 'toast toast--offline' }, [`✓ ${t('offline.ready')}`]);
  document.body.append(toast);
  window.setTimeout(() => toast.remove(), 2600);
}

function isIosDevice(): boolean {
  const ua = navigator.userAgent;
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

let runActive = false;
let pendingUpdate: (() => Promise<void>) | null = null;

export function setPwaRunActive(active: boolean): void {
  runActive = active;
  if (active) document.querySelector('[data-pwa-update]')?.remove();
  else showPendingUpdate();
}

export async function activateWaitingWorker(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration();
  const worker = registration?.waiting;
  if (worker) {
    await new Promise<void>((resolve, reject) => {
      const check = (): void => {
        if (worker.state === 'activated') finish();
        else if (worker.state === 'redundant') finish(new Error('service worker was discarded'));
      };
      const timer = window.setTimeout(
        () => finish(new Error('service worker activation timed out')),
        15_000,
      );
      const finish = (error?: Error): void => {
        window.clearTimeout(timer);
        worker.removeEventListener('statechange', check);
        if (error) reject(error);
        else resolve();
      };
      worker.addEventListener('statechange', check);
      try {
        worker.postMessage({ type: 'SKIP_WAITING' });
        check();
      } catch {
        finish(new Error('could not message the waiting service worker'));
      }
    });
  }
  location.reload();
}

export function updateReadyBanner(reload: () => Promise<void>): void {
  pendingUpdate = reload;
  showPendingUpdate();
}

function showPendingUpdate(): void {
  if (runActive || !pendingUpdate || document.querySelector('[data-pwa-update]')) return;
  document.querySelector('.install-banner')?.remove();
  const reload = pendingUpdate;
  const status = el('span', { class: 'install-banner__text', role: 'status' }, [
    icon('restart'),
    t('update.text'),
  ]);
  const banner = el('div', { class: 'install-banner', 'data-pwa-update': true }, [
    status,
    el('div', { class: 'install-banner__actions' }, [
      el(
        'button',
        {
          class: 'btn btn--primary',
          onClick: async (event: Event) => {
            if (runActive) return;
            const button = event.currentTarget as HTMLButtonElement;
            button.disabled = true;
            try {
              await reload();
            } catch {
              status.textContent = t('update.failed');
              button.disabled = false;
            }
          },
        },
        [t('update.cta')],
      ),
      el(
        'button',
        {
          class: 'iconbtn',
          'aria-label': t('common.dismiss'),
          onClick: () => {
            pendingUpdate = null;
            banner.remove();
          },
        },
        ['✕'],
      ),
    ]),
  ]);
  document.body.append(banner);
}
