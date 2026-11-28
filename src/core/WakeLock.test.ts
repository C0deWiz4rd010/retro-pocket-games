import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('screen wake lock', () => {
  it('releases a pending lock if the game has already been left', async () => {
    vi.stubGlobal('document', new EventTarget());
    const sentinel = { released: false, release: vi.fn().mockResolvedValue(undefined) };
    let grant!: (value: typeof sentinel) => void;
    const pending = new Promise<typeof sentinel>((resolve) => {
      grant = resolve;
    });
    const request = vi.fn().mockReturnValue(pending);
    vi.stubGlobal('navigator', { wakeLock: { request } });
    const { wakeLock } = await import('./WakeLock');
    const first = wakeLock.request();
    const again = wakeLock.request();
    await wakeLock.release();
    grant(sentinel);
    await Promise.all([first, again]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(sentinel.release).toHaveBeenCalledTimes(1);
  });

  it('reacquires a lock that the OS released', async () => {
    vi.stubGlobal('document', new EventTarget());
    const sentinel = { released: true, release: vi.fn().mockResolvedValue(undefined) };
    const request = vi.fn().mockResolvedValue(sentinel);
    vi.stubGlobal('navigator', { wakeLock: { request } });
    const { wakeLock } = await import('./WakeLock');
    await wakeLock.request();
    await wakeLock.request();
    expect(request).toHaveBeenCalledTimes(2);
    await wakeLock.release();
  });
});
