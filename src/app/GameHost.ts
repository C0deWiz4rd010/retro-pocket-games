import { Container, Ticker } from 'pixi.js';
import { pixi } from '@core/PixiManager';
import { GameTimers } from '@core/Timers';
import { InputManager, keyMapFromBindings, type Action } from '@core/InputManager';
import { controlsForGame } from '@core/controlProfiles';
import { GameFX } from '@core/GameFX';
import { audio } from '@core/AudioManager';
import { haptics } from '@core/Haptics';
import { wakeLock } from '@core/WakeLock';
import { screenFX } from '@core/ScreenFX';
import { perf } from '@core/PerfMonitor';
import { onSettingsChange } from '@store/settings';
import { RNG } from '@utils/rng';
import { el, clear } from '@utils/dom';
import { submitScore, getBest, loadScores } from '@store/scores';
import { applyRunReward, addPlayTime, type RunReward } from '@store/profile';
import { evaluateAchievements, buildContext, type Achievement } from '@store/achievements';
import { daily, recordDailyResult, currentStreak } from '@store/dailyStore';
import { loadLeaderboard, qualifies, addEntry } from '@store/leaderboard';
import { hasSeenTutorial, markTutorialSeen, playerName, setPlayerName } from '@store/prefs';
import { settings, updateSettings } from '@store/settings';
import { showTutorial } from './tutorial';
import { shareScoreCard } from './shareCard';
import { confettiBurst } from './confetti';
import { GAMES } from '@core/Registry';
import { t, hintLabel, gameBlurb, gameTutorialSteps } from '@i18n/index';
import { icon } from '@ui/icons';
import { markAsDialog, trapFocus } from '@ui/dialog';
import { enterPop } from '@ui/motion';
import { reportSaveError } from '@data/db';
import type { DailyModifier } from './daily';
import type { Profile } from '@data/schemas';
import { announce } from '@ui/announce';
import { attachTooltip } from '@ui/tooltip';
import type { Game, GameContext, Hud } from '@core/types';
import type { GameMeta } from '@core/Registry';

/**
 * Short landscape screens (phones on their side): too little height for controls below the
 * game, so the pads move to the sides. CSS (responsive.css) uses the identical query.
 */
export const SIDE_CONTROLS_QUERY = '(orientation: landscape) and (max-height: 520px)';

export interface RunOptions {
  seed?: number;
  label?: string; // e.g. "DAILY" banner
  daily?: { date: string; modifier: DailyModifier['id'] };
  timeScale?: number; // daily modifier: simulation speed multiplier
  scoreMult?: number; // daily modifier: score multiplier applied at game over
  practice?: boolean; // does not save scores, rewards, daily streaks, or achievements
}

/**
 * Mounts and runs a single game: builds the HUD + touch controls + pause/game-over overlays,
 * wires input, drives the Pixi ticker, and persists the score on game over. See docs/03 §6.
 */
export class GameHost {
  private input = new InputManager();
  private fx = new GameFX();
  private timers = new GameTimers();
  private game: Game | null = null;
  private root = new Container();
  private tickFn: ((t: Ticker) => void) | null = null;
  private running = false;
  /** True while the pause menu is up (distinguishes pause from tutorial/countdown/game over). */
  private paused = false;
  /** Set once the run ended; makes game over idempotent. */
  private ended = false;
  /** Bumped on every start/teardown; stale ctx callbacks from an old run compare against it. */
  private runId = 0;
  private destroyed = false;
  private mounted = false;
  private activeSince: number | null = null;
  private activeMs = 0;
  private opts: RunOptions = {};

  private hudScore!: HTMLElement;
  private hudLabel!: HTMLElement;
  private hudLives!: HTMLElement;
  private hudBest!: HTMLElement;
  private overlayHost!: HTMLElement;
  private touchEl?: HTMLElement;
  private overlayReturnFocus: HTMLElement | null = null;
  private overlayFocusCleanup: (() => void) | null = null;
  private lastHudScore = 0;
  private lastHudLives = 0;
  private lastHudLabel = '';
  /** Pending HUD/toast timers and the count-up frame; cancelled on teardown so none outlive the run. */
  private uiTimers = new Set<number>();
  private countRaf = 0;
  private cleanups: (() => void)[] = [];

  constructor(
    private screenView: HTMLElement,
    private meta: GameMeta,
    private onExit: () => void,
  ) {}

  /** Single place that flips the sim on/off so game input is blocked whenever it isn't running. */
  private setRunning(on: boolean): void {
    this.running = on;
    this.input.setBlocked(!on);
    if (on) {
      this.activeSince ??= performance.now();
      pixi.canvas.focus({ preventScroll: true });
    } else if (this.activeSince !== null) {
      this.activeMs += performance.now() - this.activeSince;
      this.activeSince = null;
    }
  }

  private isCurrent(runId: number): boolean {
    return !this.destroyed && this.runId === runId;
  }

  async start(opts: RunOptions = {}): Promise<void> {
    this.opts = opts;
    this.ended = false;
    this.paused = false;
    const runId = ++this.runId;
    const [mod] = await Promise.all([
      this.meta.loader!(),
      loadScores(this.meta.id),
      loadLeaderboard(this.meta.id),
      // Canvas text rasterises on creation; without this a cold start can bake in the fallback font.
      Promise.race([
        document.fonts.load('24px VT323'),
        new Promise((resolve) => window.setTimeout(resolve, 1500)),
      ]).catch(() => undefined),
    ]);
    if (!this.isCurrent(runId)) return;
    this.mounted = true;
    this.input.setBlocked(true);
    audio.unlock();
    void wakeLock.request();
    pixi.setVirtual(this.meta.virtual.w, this.meta.virtual.h);
    pixi.clearWorld();
    this.root = new Container();
    pixi.world.addChild(this.root);
    this.fx.attach(this.root);

    this.buildChrome();
    const profile =
      this.meta.controls ??
      controlsForGame({ id: this.meta.id, kit: this.meta.kit, orientation: this.meta.orientation });
    this.input.configure({
      gamepadDeadzone: profile.gamepadDeadzone,
      keyboardAim: profile.keyboardAim,
      keyMap: keyMapFromBindings(settings().keyBindings),
    });
    this.input.attach(pixi.canvas, pixi.screenToVirtual);
    this.input.setVirtualBounds(this.meta.virtual.w, this.meta.virtual.h);
    this.cleanups.push(this.input.on('cursor', ({ x, y }) => this.moveAimCursor(x, y)));
    // Identify the play surface for assistive tech (canvas content is otherwise opaque).
    pixi.canvas.setAttribute('role', 'img');
    pixi.canvas.tabIndex = 0;
    pixi.canvas.setAttribute('aria-label', this.meta.title);

    const ctx: GameContext = {
      stage: this.root,
      width: this.meta.virtual.w,
      height: this.meta.virtual.h,
      input: this.input,
      audio,
      rng: new RNG(opts.seed ?? Date.now() & 0xffffffff),
      hud: this.makeHud(),
      fx: this.fx,
      timers: this.timers,
      timeScale: opts.timeScale ?? 1,
      gameOver: (score, custom) => {
        if (runId === this.runId) void this.handleGameOver(score, custom);
      },
    };

    const game = await mod.default(ctx);
    if (!this.isCurrent(runId)) {
      game.destroy();
      return;
    }
    this.game = game;

    // Start the render loop (idle in menus), then CRT shader (if enabled) + FPS meter.
    pixi.setActive(true);
    screenFX.apply();
    this.cleanups.push(onSettingsChange(() => screenFX.apply()));
    perf.attach(this.screenView);

    // Pause on Esc/P (keyboard) or Start (gamepad). Enter stays a game action. Pressing it again
    // from the main pause menu resumes.
    this.input.onPause(() => {
      if (this.paused) this.resume();
      else this.pause();
    });

    const timeScale = opts.timeScale ?? 1;
    this.tickFn = (tk: Ticker) => {
      this.input.pollGamepad();
      if (this.running) this.input.tickCursor(Math.min(tk.deltaMS / 1000, 0.05));
      const dt = Math.min(tk.deltaMS / 1000, 0.05);
      perf.tick(dt);
      this.fx.update(dt);
      if (!this.running || !this.game) return;
      // Fold the daily time-scale into the (already 50 ms-clamped) frame time. Allow a little
      // headroom above 50 ms so turbo runs don't silently lose simulated time at low FPS.
      // A fixed-step accumulator was considered and rejected: games draw inside update(), so
      // sub-stepping would re-tessellate every frame several times on exactly the slow devices
      // that can least afford it.
      if (this.fx.isFrozen(dt)) return; // hit-stop: the picture holds for a few ms
      const step = Math.min(dt * timeScale, 0.075);
      this.timers.update(step);
      this.game.update(step);
    };
    pixi.app.ticker.add(this.tickFn);

    // First-run tutorial: hold the sim until dismissed, then play.
    if (!hasSeenTutorial(this.meta.id)) {
      this.setRunning(false);
      const ov = showTutorial(this.meta, () => {
        markTutorialSeen(this.meta.id);
        this.activateRun();
      });
      this.screenView.append(ov);
    } else {
      this.activateRun();
    }
  }

  private activateRun(): void {
    if (document.visibilityState === 'hidden') {
      this.paused = true;
      this.showPauseMenu();
    } else {
      this.setRunning(true);
    }
  }

  /** Draw/move the keyboard aim cursor (only exists once the player first uses it). */
  private moveAimCursor(x: number, y: number): void {
    let node = this.screenView.querySelector<HTMLElement>('.aim-cursor');
    if (!node) {
      node = el('div', { class: 'aim-cursor', 'aria-hidden': 'true' });
      this.screenView.append(node);
    }
    const p = pixi.virtualToClient(x, y);
    const r = this.screenView.getBoundingClientRect();
    node.style.transform = `translate(${p.x - r.left}px, ${p.y - r.top}px)`;
  }

  /** Pause from outside (e.g. tab blur). Safe to call repeatedly. */
  pauseExternal(): void {
    if (this.running) this.pause();
  }

  // ── chrome: HUD, controls, pause button ──
  private buildChrome(): void {
    clear(this.screenView);
    this.screenView.classList.add('is-game', 'power-on');

    this.hudScore = el('div', { class: 'hud__score' }, ['0']);
    const labelText = this.opts.label
      ? `${this.opts.label} · ${this.meta.title.toUpperCase()}`
      : this.meta.title.toUpperCase();
    this.hudLabel = el('div', { class: 'hud__label' }, [labelText]);
    this.hudLives = el('div', { class: 'hud__lives' });
    this.lastHudScore = 0;
    this.lastHudLives = 0;
    this.lastHudLabel = labelText;
    // Show the current best to beat (if any) as a subtle HUD badge.
    const best = this.opts.daily
      ? (daily().results[this.opts.daily.date]?.score ?? 0)
      : getBest(this.meta.id);
    this.hudBest = el('div', { class: 'hud__best' }, [best > 0 ? `★ ${best}` : '']);
    const muteBtn = el(
      'button',
      {
        class: 'iconbtn',
        'aria-label': t('settings.sfx'),
        onClick: () => {
          const on = !settings().audio.sfx;
          updateSettings({ audio: { ...settings().audio, sfx: on } });
          muteBtn.replaceChildren(icon(on ? 'soundOn' : 'soundOff'));
          if (on) audio.sfx('blip');
        },
      },
      [icon(settings().audio.sfx ? 'soundOn' : 'soundOff')],
    );
    const pauseBtn = el(
      'button',
      { class: 'iconbtn', 'aria-label': t('game.pause'), onClick: () => this.pause() },
      ['⏸'],
    );
    attachTooltip(muteBtn, t('settings.sfx'));
    pauseBtn.replaceChildren(icon('pause'));
    attachTooltip(pauseBtn, t('game.pause'));
    // Fullscreen toggle for a more app-like, immersive mobile feel (#10/#22).
    const fsGlyph = (): string => (document.fullscreenElement ? '⛗' : '⛶');
    const fsBtn = el(
      'button',
      {
        class: 'iconbtn',
        'aria-label': t('settings.fullscreen'),
        onClick: () => {
          if (document.fullscreenElement) void document.exitFullscreen?.();
          else void document.documentElement.requestFullscreen?.().catch(() => {});
        },
      },
      [fsGlyph()],
    );
    attachTooltip(fsBtn, t('settings.fullscreen'));
    const onFsChange = (): void => {
      fsBtn.textContent = fsGlyph();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    this.cleanups.push(() => document.removeEventListener('fullscreenchange', onFsChange));
    const hud = el('div', { class: 'hud' }, [
      this.hudScore,
      this.hudBest,
      this.hudLabel,
      this.hudLives,
      muteBtn,
      fsBtn,
      pauseBtn,
    ]);

    this.overlayHost = el('div', { class: 'overlay-host' });

    this.screenView.append(hud, this.buildControls(), this.buildAssist(), this.overlayHost);
    this.watchInsets();
    // Landscape games are auto-rotated to fill a portrait screen; nudge towards the better fit.
    if (
      this.meta.orientation === 'landscape' &&
      this.screenView.clientHeight > this.screenView.clientWidth
    )
      this.toast(t('rotate.text'));
  }

  /**
   * Keep the playfield clear of the HUD and on-screen controls: measure what they occupy and
   * tell Pixi to letterbox into the remaining area. Re-measured whenever any of them (or the
   * screen) changes size, e.g. rotation, handedness, control size, or the large-targets option.
   */
  private watchInsets(): void {
    let raf = 0;
    const measure = (): void => {
      raf = 0;
      const sr = this.screenView.getBoundingClientRect();
      if (sr.width === 0 || sr.height === 0) return;
      let top = 0;
      let right = 0;
      let bottom = 0;
      let left = 0;
      const hud = this.screenView.querySelector('.hud');
      if (hud) top = Math.max(0, hud.getBoundingClientRect().bottom - sr.top);
      // Wide screens (landscape phones, desktop, the "wide" console shell) have width to spare and
      // height to protect, so the pads' left/right edges are reserved instead of a bottom band.
      const sideLayout =
        window.matchMedia(SIDE_CONTROLS_QUERY).matches || sr.width / sr.height > 1.45;
      const pads = this.screenView.querySelectorAll<HTMLElement>(
        '.touch .dpad, .touch .actionbtns, .touch-assist',
      );
      for (const pad of pads) {
        const r = pad.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue; // hidden for this control preset
        const isAssist = pad.classList.contains('touch-assist');
        if (sideLayout && !isAssist) {
          // Short landscape screens: pads sit in the bottom corners, so reserve the sides.
          if (r.left + r.width / 2 < sr.left + sr.width / 2)
            left = Math.max(left, r.right - sr.left + 8);
          else right = Math.max(right, sr.right - r.left + 8);
        } else {
          bottom = Math.max(bottom, sr.bottom - r.top + 6);
        }
      }
      pixi.setInsets({
        top: Math.round(top),
        right: Math.round(right),
        bottom: Math.round(bottom),
        left: Math.round(left),
      });
    };
    const schedule = (): void => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(this.screenView);
    for (const node of this.screenView.querySelectorAll(
      '.hud, .touch .dpad, .touch .actionbtns, .touch-assist',
    ))
      ro.observe(node);
    const mq = window.matchMedia(SIDE_CONTROLS_QUERY);
    mq.addEventListener('change', schedule);
    this.cleanups.push(() => {
      ro.disconnect();
      mq.removeEventListener('change', schedule);
      cancelAnimationFrame(raf);
    });
    schedule();
  }

  /** A single secondary on-screen button for tap games whose D-pad is hidden
   * (e.g. minesweeper flag toggle, puzzle hint) so those actions stay reachable on touch. */
  private buildAssist(): HTMLElement | Text {
    const profile =
      this.meta.controls ??
      controlsForGame({ id: this.meta.id, kit: this.meta.kit, orientation: this.meta.orientation });
    const assist = profile.assist;
    if (!assist) return document.createTextNode('');
    const label = t(assist.label);
    return el(
      'button',
      {
        class: 'touch-assist',
        'aria-label': label,
        ...this.holdHandlers(assist.action),
      },
      [label],
    );
  }

  /**
   * Press-and-hold handlers for an on-screen button. The pointer is captured so a finger that
   * drifts off the button keeps (and later releases) the action; cancel/lost-capture also release
   * it, so an interrupted touch (call, notification, gesture) can never leave an input stuck.
   */
  private holdHandlers(action: Action): Record<string, EventListener> {
    const source = (event: Event): string => 'touch:' + (event as PointerEvent).pointerId;
    const release = (event: Event): void => this.input.release(action, source(event));
    return {
      onPointerdown: (e: Event) => {
        e.preventDefault();
        const pe = e as PointerEvent;
        try {
          (pe.currentTarget as HTMLElement).setPointerCapture(pe.pointerId);
        } catch {
          /* capture is best-effort */
        }
        this.input.press(action, source(e));
        haptics.tick();
      },
      onPointerup: release,
      onPointercancel: release,
      onLostpointercapture: release,
    };
  }

  private buildControls(): HTMLElement {
    const profile =
      this.meta.controls ??
      controlsForGame({ id: this.meta.id, kit: this.meta.kit, orientation: this.meta.orientation });
    const dirBtn = (dir: Action, glyph: string) =>
      el(
        'button',
        {
          class: dir,
          'aria-label': dir,
          ...this.holdHandlers(dir),
        },
        [glyph],
      );

    const dpad = el('div', { class: 'dpad' }, [
      dirBtn('up', '▲'),
      dirBtn('left', '◀'),
      dirBtn('right', '▶'),
      dirBtn('down', '▼'),
    ]);

    // Label the on-screen buttons from the control profile (e.g. Thrust/Fire, Cycle/Drop,
    // Left/Right) instead of a generic A/B, and scale the font to fit longer words.
    const labelKeyFor = (action: Action, fallbackKey: string): string =>
      profile.primaryActions.find((p) => p.action === action)?.label ?? fallbackKey;
    const actBtn = (cls: string, action: Action, labelKey: string) => {
      const label = t(labelKey);
      return el(
        'button',
        {
          class: cls,
          'aria-label': label,
          style: label.length > 3 ? 'font-size:10px' : label.length > 1 ? 'font-size:12px' : '',
          ...this.holdHandlers(action),
        },
        [label],
      );
    };

    const actions = el('div', { class: 'actionbtns' }, [
      actBtn('b', 'b', labelKeyFor('b', 'ctl.b')),
      actBtn('a', 'a', labelKeyFor('a', 'ctl.a')),
    ]);

    // CSS (.touch--swipe/tap/none/drag) still governs which surfaces are visible per preset.
    const touchEl = el(
      'div',
      {
        class: `touch touch--${profile.preset} touch--${settings().controls.touchLayout}`,
        'data-pointer': profile.pointerMode,
      },
      [dpad, actions],
    );
    this.touchEl = touchEl;
    return touchEl;
  }

  private makeHud(): Hud {
    return {
      // Games call these every frame; touching the DOM only on a real change keeps style/layout
      // work off the hot path.
      setScore: (n) => {
        if (n === this.lastHudScore) return;
        const delta = n - this.lastHudScore;
        this.hudScore.textContent = String(n);
        if (delta > 0) this.pulseHud(this.hudScore, 'is-up', delta >= 100 ? `+${delta}` : '');
        this.lastHudScore = n;
      },
      setLives: (n) => {
        if (n === this.lastHudLives) return;
        this.hudLives.textContent = '♥'.repeat(Math.max(0, n));
        if (this.lastHudLives > 0 && n < this.lastHudLives) this.pulseHud(this.hudLives, 'is-hit');
        else if (n > this.lastHudLives) this.pulseHud(this.hudLives, 'is-up');
        this.lastHudLives = n;
      },
      setLabel: (txt) => {
        if (txt === this.lastHudLabel) return;
        this.lastHudLabel = txt;
        this.pulseHud(this.hudLabel, 'is-change');
        this.hudLabel.textContent = txt;
      },
      toast: (txt) => this.toast(txt),
    };
  }

  /** setTimeout that is cancelled on teardown. */
  private later(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.uiTimers.delete(id);
      fn();
    }, ms);
    this.uiTimers.add(id);
  }

  /**
   * Flash a HUD value. No forced reflow: if the previous pulse is still playing it simply keeps
   * playing (rapid score ticks coalesce into one pulse) and at most two +N badges are alive.
   */
  private pulseHud(node: HTMLElement, cls: string, delta = ''): void {
    if (!node.classList.contains(cls)) {
      node.classList.add(cls);
      this.later(() => node.classList.remove(cls), 360);
    }
    if (!delta || node.querySelectorAll('.hud-delta').length >= 2) return;
    const badge = el('span', { class: 'hud-delta' }, [delta]);
    node.append(badge);
    this.later(() => badge.remove(), 720);
  }

  private toast(text: string): void {
    const node = el('div', { class: 'toast' }, [text]);
    this.screenView.append(node);
    this.later(() => node.remove(), 1900);
  }

  /** Queue achievement-unlock toasts so they don't overlap. */
  private toastAchievements(list: Achievement[]): void {
    list.forEach((a, i) => {
      window.setTimeout(
        () => {
          const node = el('div', { class: 'toast toast--ach' }, [
            el('span', { class: 'toast--ach__icon' }, [a.icon]),
            el('span', {}, [
              el('div', { class: 'toast--ach__title' }, [t('ach.unlocked')]),
              el('div', {}, [a.title]),
            ]),
          ]);
          this.screenView.append(node);
          audio.sfx('coin');
          window.setTimeout(() => node.remove(), 2600);
        },
        400 + i * 700,
      );
    });
  }

  // ── pause / resume / restart ──
  private pause(): void {
    if (!this.running) return;
    this.setRunning(false);
    this.paused = true;
    audio.sfx('select');
    this.showPauseMenu();
  }

  private showPauseMenu(): void {
    const panel = el('div', { class: 'panel' }, [
      el('div', { class: 'panel__title' }, [t('game.paused')]),
      this.buildQuickToggles(),
      el('button', { class: 'btn btn--primary btn--block', onClick: () => this.resume() }, [
        icon('play'),
        t('game.resume'),
      ]),
      el('button', { class: 'btn btn--ghost btn--block', onClick: () => this.restart() }, [
        icon('restart'),
        t('game.restart'),
      ]),
      el('div', { class: 'panel__row' }, [
        el(
          'button',
          { class: 'btn btn--ghost btn--block', onClick: () => this.showControlsPanel() },
          [icon('controls'), t('settings.controls')],
        ),
        el('button', { class: 'btn btn--ghost btn--block', onClick: () => this.showRulesPanel() }, [
          icon('rules'),
          t('game.rules'),
        ]),
      ]),
      el(
        'button',
        { class: 'btn btn--ghost btn--block', onClick: () => this.showAccessibilityPanel() },
        [icon('a11y'), t('settings.a11y')],
      ),
      el('button', { class: 'btn btn--ghost btn--block', onClick: () => this.confirmQuit() }, [
        icon('home'),
        t('game.home'),
      ]),
    ]);
    this.showOverlay(panel);
  }

  /** Pause sub-panel: the current game's control hints. */
  private showControlsPanel(): void {
    const hints = this.meta.controls?.hints ?? [];
    const rows: (Node | string)[] = [
      el('div', { class: 'panel__title' }, [t('settings.controls')]),
    ];
    if (hints.length) {
      rows.push(
        el(
          'ul',
          { class: 'pause-list' },
          hints.map((h) => el('li', {}, [hintLabel(h)])),
        ),
      );
    } else {
      rows.push(el('div', { class: 'text-note' }, [t('controls.tapHint')]));
    }
    rows.push(
      el('button', { class: 'btn btn--primary btn--block', onClick: () => this.showPauseMenu() }, [
        icon('back'),
        t('game.back'),
      ]),
    );
    this.showOverlay(el('div', { class: 'panel run-summary' }, rows));
  }

  /** Pause sub-panel: a short rules / how-to-play blurb. */
  private showRulesPanel(): void {
    const steps = gameTutorialSteps(this.meta).slice(1, 2);
    const rows: (Node | string)[] = [
      el('div', { class: 'panel__title' }, [t('game.rules')]),
      el('div', { class: 'run-comment' }, [gameBlurb(this.meta)]),
    ];
    if (steps.length)
      rows.push(
        el(
          'ul',
          { class: 'pause-list' },
          steps.map((s) => el('li', {}, [s])),
        ),
      );
    rows.push(
      el('button', { class: 'btn btn--primary btn--block', onClick: () => this.showPauseMenu() }, [
        icon('back'),
        t('game.back'),
      ]),
    );
    this.showOverlay(el('div', { class: 'panel run-summary' }, rows));
  }

  /** Pause sub-panel: accessibility toggles mirrored from the main settings. */
  private showAccessibilityPanel(): void {
    const panel = el('div', { class: 'panel' });
    const render = (): void => {
      const a = settings().a11y;
      const toggle = (on: boolean, label: string, onClick: () => void): HTMLElement =>
        el(
          'button',
          {
            class: `btn btn--ghost btn--block${on ? ' is-on' : ''}`,
            'aria-pressed': String(on),
            onClick,
          },
          [icon(on ? 'checkOn' : 'checkOff'), label],
        );
      clear(panel);
      panel.append(
        el('div', { class: 'panel__title' }, [t('settings.a11y')]),
        toggle(a.reducedMotion, t('settings.reducedMotion'), () => {
          updateSettings({ a11y: { ...settings().a11y, reducedMotion: !a.reducedMotion } });
          render();
        }),
        toggle(a.highContrast, t('settings.highContrast'), () => {
          updateSettings({ a11y: { ...settings().a11y, highContrast: !a.highContrast } });
          render();
        }),
        toggle(a.largeTargets, t('settings.largeTargets'), () => {
          updateSettings({ a11y: { ...settings().a11y, largeTargets: !a.largeTargets } });
          render();
        }),
        el(
          'button',
          { class: 'btn btn--primary btn--block', onClick: () => this.showPauseMenu() },
          [icon('back'), t('game.back')],
        ),
      );
    };
    render();
    this.showOverlay(panel);
  }

  /** Inline sound / FX quick-toggles on the pause overlay. */
  private buildQuickToggles(): HTMLElement {
    const chip = (on: boolean, label: (Node | string)[], onClick: () => void): HTMLElement =>
      el(
        'button',
        {
          class: `quick-toggle${on ? ' on' : ''}`,
          'aria-pressed': String(on),
          onClick,
        },
        label,
      );
    const row = el('div', { class: 'quick-toggles' });
    const rebuild = (): void => {
      const s = settings();
      row.replaceChildren(
        chip(s.audio.sfx, [icon('soundOn'), t('settings.sfx')], () => {
          updateSettings({ audio: { ...settings().audio, sfx: !settings().audio.sfx } });
          rebuild();
        }),
        chip(s.audio.music, [icon('music'), t('settings.music')], () => {
          updateSettings({ audio: { ...settings().audio, music: !settings().audio.music } });
          rebuild();
        }),
        chip(s.controls.haptics, [icon('haptics'), t('settings.haptics')], () => {
          updateSettings({
            controls: { ...settings().controls, haptics: !settings().controls.haptics },
          });
          if (settings().controls.haptics) haptics.bump();
          rebuild();
        }),
        chip(s.screenFx.mode !== 'off', [icon('crt'), 'CRT'], () => {
          const mode = settings().screenFx.mode === 'off' ? 'css' : 'off';
          updateSettings({ screenFx: { ...settings().screenFx, mode } });
          rebuild();
        }),
        chip(s.controls.touchLayout === 'left', [icon('hand'), t('settings.hand')], () => {
          const touchLayout = settings().controls.touchLayout === 'left' ? 'right' : 'left';
          updateSettings({ controls: { ...settings().controls, touchLayout } });
          // Reflect the change live on the already-mounted control surface.
          this.touchEl?.classList.toggle('touch--left', touchLayout === 'left');
          this.touchEl?.classList.toggle('touch--right', touchLayout === 'right');
          rebuild();
        }),
      );
    };
    rebuild();
    return row;
  }

  /** Confirm before leaving an in-progress game, so a stray tap doesn't lose the run. */
  private confirmQuit(): void {
    const panel = el('div', { class: 'panel' }, [
      el('div', { class: 'panel__title' }, [t('game.quitConfirm')]),
      el('button', { class: 'btn btn--danger btn--block', onClick: () => this.exit() }, [
        icon('home'),
        t('game.quit'),
      ]),
      el('button', { class: 'btn btn--ghost btn--block', onClick: () => this.showPauseMenu() }, [
        t('game.keepPlaying'),
      ]),
    ]);
    this.showOverlay(panel);
  }

  private resume(): void {
    this.paused = false;
    this.clearOverlay();
    if (document.documentElement.classList.contains('a11y-reduced-motion')) {
      this.setRunning(true);
      return;
    }
    // 3-2-1 countdown so the player isn't dropped straight back into the action.
    const overlay = el('div', { class: 'overlay overlay--count' });
    overlay.dataset.overlay = '1';
    const num = el('div', { class: 'countdown' }, ['3']);
    overlay.append(num);
    this.screenView.append(overlay);
    let n = 3;
    const tick = (): void => {
      if (n <= 0) {
        overlay.remove();
        this.activateRun();
        return;
      }
      num.textContent = String(n);
      num.style.animation = 'none';
      void num.offsetWidth;
      num.style.animation = '';
      audio.sfx('blip');
      n--;
      countdownTimer = window.setTimeout(tick, 700);
    };
    let countdownTimer = 0;
    this.cleanups.push(() => window.clearTimeout(countdownTimer));
    tick();
  }

  private async restart(): Promise<void> {
    const opts = this.opts;
    this.teardown();
    try {
      await this.start(opts);
    } catch (error) {
      console.warn('[game] restart failed', error);
      this.exit();
    }
  }

  private exit(): void {
    this.teardown();
    this.onExit();
  }

  private async handleGameOver(
    rawScore: number,
    custom: Record<string, number> = {},
  ): Promise<void> {
    if (this.ended || this.destroyed || this.game === null) return;
    this.ended = true;
    this.paused = false;
    this.setRunning(false);
    audio.sfx('gameover');
    haptics.bump();

    const runId = this.runId;
    const options = this.opts;
    const activeMs = this.activeMs;
    this.activeMs = 0;
    const isDaily = Boolean(options.daily);
    const practice = Boolean(options.practice);
    const mult = options.scoreMult ?? 1;
    const baseScore = Number.isFinite(rawScore) ? Math.round(rawScore) : 0;
    const score = Math.round(baseScore * mult);
    let prevBest =
      isDaily && options.daily
        ? (daily().results[options.daily.date]?.score ?? 0)
        : getBest(this.meta.id);
    let isBest = false;
    let saved = practice;
    let unlocked: Achievement[] = [];
    let reward: RunReward = {
      leveledUp: false,
      newLevel: 0,
      xpGain: 0,
      tokenGain: 0,
      breakdown: { base: 0, score: 0, improvement: 0, daily: 0, mastery: 0 },
    };
    if (!practice) {
      try {
        const compute = (p: Profile, previousBest: number, firstDaily = false): RunReward =>
          applyRunReward(
            p,
            this.meta.id,
            baseScore,
            {
              reward: this.meta.reward,
              previousBest: previousBest / mult,
              daily: firstDaily,
              masteryRank: isDaily ? 0 : this.masteryRankForRun(score, custom),
            },
            activeMs,
          );
        const result = options.daily
          ? await recordDailyResult(
              options.daily.date,
              {
                gameId: this.meta.id,
                score,
                modifier: options.daily.modifier,
              },
              compute,
            )
          : await submitScore(this.meta.id, score, custom, compute);
        prevBest = result.prevBest;
        reward = result.reward;
        const streak =
          'streak' in result && typeof result.streak === 'number' ? result.streak : currentStreak();
        saved = true;
        isBest = score > prevBest;
        unlocked = evaluateAchievements(
          buildContext(isDaily ? '' : this.meta.id, baseScore, isDaily ? {} : custom, streak),
        );
      } catch (error) {
        console.warn('[game] save failed', error);
        reportSaveError();
      }
    }

    // The transaction can finish after navigation, but its UI belongs to this run.
    if (!this.isCurrent(runId)) return;
    const { leveledUp, newLevel, xpGain } = reward;
    const scoreEl = el('div', { class: 'panel__score' }, ['0']);
    this.countUp(scoreEl, score);
    // New-best delta over the previous record (only when it's actually a new best > 0).
    const bestLine =
      isBest && prevBest > 0
        ? `${t('game.newBest')}  (+${(score - prevBest).toLocaleString()})`
        : isBest
          ? t('game.newBest')
          : practice
            ? t('go.practiceNotSaved')
            : t('game.best', { n: prevBest });
    const ratio = this.scoreRatio(score);
    const title = this.gameOverTitle(ratio, isBest, practice);
    const rows: (Node | string)[] = [
      el('div', { class: 'panel__title' }, [title]),
      scoreEl,
      el('div', { class: 'text-note' }, [bestLine]),
      el('div', { class: 'run-comment' }, [this.gameOverComment(ratio, isBest, practice)]),
      this.performanceGrid(score, prevBest, ratio, custom),
      el('div', { class: 'panel__xp' }, [
        !saved
          ? t('settings.saveFail')
          : practice
            ? t('go.rewardsPaused')
            : t('go.rewards', { xp: xpGain, chips: reward.tokenGain }),
      ]),
      this.rewardBreakdown(reward.breakdown),
    ];
    if (leveledUp) rows.push(el('div', { class: 'text-ok' }, [t('game.levelUp', { n: newLevel })]));
    if (isDaily)
      rows.push(
        el('div', { class: 'daily-progress' }, [
          t('go.dailyTarget', {
            a: Math.min(score, this.meta.dailyRules?.targetScore ?? score),
            b: this.meta.dailyRules?.targetScore ?? score,
          }),
        ]),
      );

    // Leaderboard: offer a name entry if the score cracks the local top 10.
    if (saved && !practice && !isDaily && qualifies(this.meta.id, score)) {
      rows.push(this.buildNameEntry(score));
    }

    if (mult !== 1) {
      rows.push(el('div', { class: 'text-accent-sm' }, [`×${mult} ${t('game.bonus')}`]));
    }

    rows.push(
      el('div', { class: 'panel__actions' }, [
        el('div', { class: 'panel__row' }, [
          el('button', { class: 'btn btn--primary btn--block', onClick: () => this.restart() }, [
            icon('restart'),
            t('game.retry'),
          ]),
          el('button', { class: 'btn btn--ghost btn--block', onClick: () => this.nextGame() }, [
            icon('skip'),
            t('game.next'),
          ]),
        ]),
        el('div', { class: 'panel__row' }, [
          el(
            'button',
            {
              class: 'btn btn--ghost btn--block',
              onClick: () => {
                this.teardown();
                location.hash = `#/scores/${this.meta.id}`;
              },
            },
            [icon('leaderboard'), t('game.leaderboard')],
          ),
          el(
            'button',
            {
              class: 'btn btn--ghost btn--block',
              onClick: () => void shareScoreCard(this.meta, score, isBest),
            },
            [icon('share'), t('game.share')],
          ),
        ]),
        el('button', { class: 'btn btn--ghost btn--block', onClick: () => this.exit() }, [
          icon('home'),
          t('game.home'),
        ]),
      ]),
    );

    this.showOverlay(el('div', { class: 'panel run-summary' }, rows));
    // Announce the result to assistive tech (game state is otherwise visual-only).
    const said = [t('a11y.gameOver', { title, score })];
    if (isBest) said.push(t('game.newBest'));
    if (leveledUp) said.push(t('game.levelUp', { n: newLevel }));
    if (unlocked.length)
      said.push(`${t('ach.unlocked')}: ${unlocked.map((a) => a.title).join(', ')}`);
    announce(said.join(' '));
    // Celebrate a genuine new best with a confetti burst over the screen.
    if (isBest && prevBest > 0) confettiBurst(this.screenView);
    if (unlocked.length) this.toastAchievements(unlocked);
  }

  /** Jump to a random different game, keeping the player in flow. */
  private nextGame(): void {
    const pool = GAMES.filter((g) => g.available && g.id !== this.meta.id);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.teardown();
    location.hash = pick ? `#/play/${pick.id}` : '#/';
  }

  /** Animate a number from 0 → target (respecting reduced-motion). */
  private countUp(node: HTMLElement, target: number): void {
    if (target <= 0 || document.documentElement.classList.contains('a11y-reduced-motion')) {
      node.textContent = String(target);
      return;
    }
    const dur = 700;
    const start = performance.now();
    const step = (now: number): void => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3); // ease-out cubic
      node.textContent = String(Math.round(target * eased));
      if (p < 1) this.countRaf = requestAnimationFrame(step);
      else node.textContent = String(target);
    };
    this.countRaf = requestAnimationFrame(step);
  }

  private scoreRatio(score: number): number {
    return score / Math.max(1, this.meta.reward?.targetScore ?? 1000);
  }

  private gameOverTitle(ratio: number, isBest: boolean, practice: boolean): string {
    if (practice) return t('go.titlePractice');
    if (isBest) return t('go.titleBest');
    if (ratio >= 1.2) return t('go.titleElite');
    if (ratio >= 0.65) return t('go.titleSolid');
    return t('go.titleWarmup');
  }

  private gameOverComment(ratio: number, isBest: boolean, practice: boolean): string {
    if (practice) return t('go.commentPractice');
    if (isBest && ratio >= 1) return t('go.commentBest');
    if (ratio >= 1.2) return t('go.commentElite');
    if (ratio >= 0.65) return t('go.commentSolid');
    return t('go.commentRough');
  }

  private performanceGrid(
    score: number,
    prevBest: number,
    ratio: number,
    custom: Record<string, number>,
  ): HTMLElement {
    const delta = prevBest > 0 ? score - prevBest : score;
    return el('div', { class: 'performance-grid' }, [
      this.performanceCell(`${Math.round(ratio * 100)}%`, t('go.cellTarget')),
      this.performanceCell(delta >= 0 ? `+${delta}` : String(delta), t('go.cellDelta')),
      this.performanceCell(`${this.masteryRankForRun(score, custom)}/3`, t('go.cellMastery')),
    ]);
  }

  private performanceCell(value: string, label: string): HTMLElement {
    return el('div', { class: 'performance-cell' }, [
      el('b', {}, [value]),
      el('span', {}, [label]),
    ]);
  }

  private masteryRankForRun(score: number, custom: Record<string, number>): number {
    let rank = 0;
    for (const goal of this.meta.masteryGoals ?? []) {
      const value =
        goal.metric === 'score'
          ? score
          : goal.metric === 'custom'
            ? (custom[goal.customKey ?? ''] ?? 0)
            : 0;
      if (value >= goal.target) rank++;
    }
    return Math.min(3, rank);
  }

  private rewardBreakdown(breakdown: {
    base: number;
    score: number;
    improvement: number;
    daily: number;
    mastery: number;
  }): HTMLElement {
    const rows = [
      [t('go.rewBase'), breakdown.base],
      [t('go.rewScore'), breakdown.score],
      [t('go.rewImprovement'), breakdown.improvement],
      [t('go.rewDaily'), breakdown.daily],
      [t('go.rewMastery'), breakdown.mastery],
    ].filter(([, value]) => Number(value) > 0);
    return el(
      'div',
      { class: 'reward-breakdown' },
      rows.map(([label, value]) =>
        el('div', { class: 'reward-breakdown__row' }, [
          el('span', {}, [String(label)]),
          el('b', {}, [`+${value}`]),
        ]),
      ),
    );
  }

  private buildNameEntry(score: number): HTMLElement {
    const input = el('input', {
      class: 'name-input',
      maxlength: '8',
      placeholder: t('game.enterName'),
      'aria-label': t('game.enterName'),
      value: playerName(),
    }) as HTMLInputElement;
    const wrap = el('div', { class: 'name-entry' }, [
      el('div', { class: 'text-accent-strong' }, [t('game.newRecord')]),
      el('div', { class: 'name-entry__row' }, [
        input,
        el(
          'button',
          {
            class: 'btn btn--primary',
            onClick: async (event: Event) => {
              const button = event.currentTarget as HTMLButtonElement;
              const name = input.value.trim() || 'YOU';
              button.disabled = true;
              try {
                await addEntry(this.meta.id, name, score);
                setPlayerName(name);
                audio.sfx('coin');
                wrap.replaceChildren(
                  el('div', { class: 'text-ok', role: 'status' }, [t('game.scoreSaved')]),
                );
              } catch {
                button.disabled = false;
                reportSaveError();
              }
            },
          },
          [t('game.save')],
        ),
      ]),
    ]);
    return wrap;
  }

  private showOverlay(panel: HTMLElement): void {
    this.clearOverlay();
    markAsDialog(panel);
    const ov = el('div', { class: 'overlay' }, [panel]);
    ov.dataset.overlay = '1';
    // Remember what had focus so we can restore it when the dialog closes.
    this.overlayReturnFocus = document.activeElement as HTMLElement | null;
    this.screenView.append(ov);
    enterPop(panel);
    this.overlayFocusCleanup = trapFocus(ov, panel);
  }
  private clearOverlay(): void {
    this.overlayFocusCleanup?.();
    this.overlayFocusCleanup = null;
    this.screenView.querySelector('[data-overlay]')?.remove();
    // Return focus to the control that opened the dialog.
    if (this.overlayReturnFocus?.isConnected) this.overlayReturnFocus.focus();
    this.overlayReturnFocus = null;
  }

  private teardown(): void {
    this.runId++;
    for (const id of this.uiTimers) window.clearTimeout(id);
    this.uiTimers.clear();
    cancelAnimationFrame(this.countRaf);
    this.setRunning(false);
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    if (!this.opts.practice) addPlayTime(this.activeMs);
    this.activeMs = 0;
    if (!this.mounted) return;
    this.mounted = false;
    this.clearOverlay();
    pixi.canvas.removeAttribute('tabindex');
    void wakeLock.release();
    perf.detach();
    if (this.tickFn) pixi.app.ticker.remove(this.tickFn);
    this.tickFn = null;
    this.game?.destroy();
    this.game = null;
    this.timers.clear();
    this.fx.clear();
    this.input.detach(pixi.canvas);
    pixi.clearWorld();
    // Back to menus: stop the render loop and drop the stage filter.
    pixi.setActive(false);
    screenFX.apply();
  }

  /** Called by the router when navigating away from a game. */
  destroy(): void {
    this.destroyed = true;
    this.teardown();
  }
}
