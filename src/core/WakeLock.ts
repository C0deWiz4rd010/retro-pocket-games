/**
 * Screen Wake Lock wrapper — keeps the display awake during play where supported.
 * Progressive: silently no-ops on browsers without the API. Re-acquires on visibility
 * regain (the OS drops the lock when the tab is hidden). See docs/05 §5.
 */
interface WakeLockSentinelLike {
  released: boolean;
  release(): Promise<void>;
}
interface WakeLockNavigator {
  wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
}

class WakeLockManager {
  private sentinel: WakeLockSentinelLike | null = null;
  private wanted = false;
  private pending: Promise<void> | null = null;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (this.wanted && document.visibilityState === 'visible') void this.acquire();
    });
  }

  async request(): Promise<void> {
    this.wanted = true;
    await this.acquire();
  }

  async release(): Promise<void> {
    this.wanted = false;
    const sentinel = this.sentinel;
    this.sentinel = null;
    try {
      await sentinel?.release();
    } catch {
      // The OS may already have released this lock.
    }
  }

  private async acquire(): Promise<void> {
    const nav = navigator as Navigator & WakeLockNavigator;
    if (!this.wanted || !nav.wakeLock || (this.sentinel && !this.sentinel.released)) return;
    this.pending ??= nav.wakeLock
      .request('screen')
      .then(async (sentinel) => {
        if (this.wanted) this.sentinel = sentinel;
        else await sentinel.release();
      })
      .catch(() => {})
      .finally(() => {
        this.pending = null;
      });
    await this.pending;
  }
}

export const wakeLock = new WakeLockManager();
