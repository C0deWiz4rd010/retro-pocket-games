import { Emitter } from '@utils/events';

export type Action = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'start' | 'select' | 'pause';
export type Dir = 'up' | 'down' | 'left' | 'right';

type InputEvents = {
  /** Keyboard-driven aim cursor for pointer-only games (visible once first used). */
  cursor: { x: number; y: number };
  down: Action;
  letter: string;
  up: Action;
  swipe: Dir;
  tap: { x: number; y: number };
  pointermove: { x: number; y: number; down: boolean };
};

/** Build a code→action override map from action→code user bindings (Settings rebinding UI). */
export function keyMapFromBindings(bindings: Record<string, string>): Record<string, Action> {
  const out: Record<string, Action> = {};
  for (const [action, code] of Object.entries(bindings)) {
    if (code) out[code] = action as Action;
  }
  return out;
}

export const DEFAULT_KEY_MAP: Record<string, Action> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  KeyZ: 'a',
  KeyJ: 'a',
  Space: 'a',
  KeyX: 'b',
  KeyK: 'b',
  Enter: 'start',
  Escape: 'pause',
  KeyP: 'pause',
  ShiftLeft: 'select',
};

const GAMEPAD_BUTTONS: Record<number, Action> = {
  0: 'a',
  1: 'b',
  8: 'select',
  9: 'pause', // Start button pauses; games keep Enter as their own 'start' action
  12: 'up',
  13: 'down',
  14: 'left',
  15: 'right',
};

/**
 * Normalizes keyboard + touch + gamepad into semantic actions. Touch controls call
 * press()/release(); the host wires pointer events for swipe/tap/pointer. See docs/03 §7.
 */
export class InputManager extends Emitter<InputEvents> {
  private pressed = new Map<Action, Set<string>>();
  private gpDirPrev = new Set<Action>();
  private gpDirNow = new Set<Action>();
  /** Connected gamepads; the per-frame poll is skipped entirely while this is 0. */
  private padCount = 0;
  private keyMap: Record<string, Action> = { ...DEFAULT_KEY_MAP };
  private gamepadDeadzone = 0.5;
  private toVirtual: (clientX: number, clientY: number) => { x: number; y: number } = (x, y) => ({
    x,
    y,
  });

  // pointer/swipe tracking
  private pointer: {
    id: number;
    x: number;
    y: number;
    t: number;
    lastX: number;
    lastY: number;
  } | null = null;
  /** While blocked (paused / overlay / countdown) only the 'pause' action reaches listeners. */
  private blocked = false;

  // Pause is handled by the host, outside the game's own 'down' listeners (see onPause()).
  private pauseHandlers: (() => void)[] = [];
  // Set when a game reads held keys directly (isDown/axis) instead of listening for events.
  private polled = false;
  private keyboardAim = false;
  private cursor = { x: 180, y: 320 };
  private cursorUsed = false;
  private bounds = { w: 360, h: 640 };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const a = this.keyMap[e.code];
    const target = e.target instanceof Element ? e.target : null;
    if (
      target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
    )
      return;
    if (a !== 'pause' && (this.blocked || target?.closest('button, a[href]'))) return;
    if (a !== 'pause' && this.listenerCount('letter') && /^[a-z]$/i.test(e.key)) {
      if (!e.repeat) this.emit('letter', e.key.toUpperCase());
      e.preventDefault();
      return;
    }
    if (!a) return;
    e.preventDefault();
    if (!e.repeat) this.press(a, e.code);
  };
  private onPadConnected = (): void => {
    this.padCount++;
  };
  private onPadDisconnected = (): void => {
    this.padCount = Math.max(0, this.padCount - 1);
    if (this.padCount === 0) this.releaseGamepad();
  };
  private onBlur = (): void => this.releaseAll();
  private onVisibility = (): void => {
    if (document.visibilityState === 'hidden') this.releaseAll();
  };
  private onPointerCancel = (e: PointerEvent): void => {
    if (this.pointer?.id === e.pointerId) this.releasePointer();
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    const a = this.keyMap[e.code];
    if (a) this.release(a, e.code);
  };

  attach(
    canvas: HTMLElement,
    toVirtual: (cx: number, cy: number) => { x: number; y: number },
  ): void {
    this.toVirtual = toVirtual;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('lostpointercapture', this.onPointerCancel);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerCancel);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('gamepadconnected', this.onPadConnected);
    window.addEventListener('gamepaddisconnected', this.onPadDisconnected);
    // A pad that was already connected (and woken by a button press) before this game mounted.
    this.padCount = [...(navigator.getGamepads?.() ?? [])].filter(Boolean).length;
  }

  configure(opts: {
    keyMap?: Record<string, Action>;
    gamepadDeadzone?: number;
    keyboardAim?: boolean;
  }): void {
    this.keyboardAim = opts.keyboardAim ?? false;
    if (opts.keyMap) this.keyMap = { ...DEFAULT_KEY_MAP, ...opts.keyMap };
    if (opts.gamepadDeadzone !== undefined) this.gamepadDeadzone = opts.gamepadDeadzone;
  }

  detach(canvas: HTMLElement): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('lostpointercapture', this.onPointerCancel);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerCancel);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('gamepadconnected', this.onPadConnected);
    window.removeEventListener('gamepaddisconnected', this.onPadDisconnected);
    this.pressed.clear();
    this.gpDirPrev.clear();
    this.gpDirNow.clear();
    this.pauseHandlers = [];
    this.pointer = null;
    this.polled = false;
    this.blocked = false;
    this.clear();
  }

  /** Gate game input (pause/overlays). Releases anything held so nothing sticks on resume. */
  setBlocked(blocked: boolean): void {
    if (this.blocked === blocked) return;
    this.blocked = blocked;
    if (blocked) this.releaseAll(true);
  }

  /** Release every held action (blur, visibility change, pause) so inputs never get stuck. */
  releaseAll(keepPause = false): void {
    for (const [action, sources] of this.pressed) {
      if (keepPause && action === 'pause') continue;
      for (const source of sources) this.release(action, source);
    }
    this.releasePointer();
  }

  /** Register the host's pause handler (fires for Esc/P/gamepad Start even while blocked). */
  onPause(fn: () => void): void {
    this.pauseHandlers.push(fn);
  }

  /** Tell the cursor the playfield size (virtual px) and re-centre it. */
  setVirtualBounds(w: number, h: number): void {
    this.bounds = { w, h };
    this.cursor = { x: w / 2, y: h / 2 };
    this.cursorUsed = false;
  }

  /**
   * A game with no 'down' listeners that never polls held keys can only be played by pointer.
   * For those, direction keys steer an on-screen aim cursor and A / Enter "tap" it, so the game
   * stays playable with a keyboard or gamepad.
   */
  private cursorMode(): boolean {
    return this.keyboardAim || (!this.polled && this.listenerCount('down') === 0);
  }

  press(a: Action, source = 'virtual'): void {
    if (this.blocked && a !== 'pause') return;
    const sources = this.pressed.get(a);
    if (sources) {
      sources.add(source);
      return;
    }
    this.pressed.set(a, new Set([source]));
    if (a === 'pause') {
      for (const fn of this.pauseHandlers) fn();
      return;
    }
    if ((a === 'a' || a === 'start') && this.cursorMode()) {
      this.cursorUsed = true;
      this.emit('cursor', { ...this.cursor });
      this.emit('pointermove', { ...this.cursor, down: true });
      this.emit('tap', { ...this.cursor });
    } else {
      this.emit('down', a);
    }
  }

  release(a: Action, source = 'virtual'): void {
    const sources = this.pressed.get(a);
    if (!sources?.delete(source) || sources.size) return;
    this.pressed.delete(a);
    if (a === 'pause') return;
    if ((a === 'a' || a === 'start') && this.cursorUsed && this.cursorMode()) {
      if (!this.pressed.has('a') && !this.pressed.has('start'))
        this.emit('pointermove', { ...this.cursor, down: false });
    } else {
      this.emit('up', a);
    }
  }

  /** Advance the aim cursor while a direction is held. Call once per frame from the host. */
  tickCursor(dt: number): void {
    if (this.blocked || !this.cursorMode()) return;
    const dx = (this.pressed.has('right') ? 1 : 0) - (this.pressed.has('left') ? 1 : 0);
    const dy = (this.pressed.has('down') ? 1 : 0) - (this.pressed.has('up') ? 1 : 0);
    if (!dx && !dy) return;
    const speed = Math.max(this.bounds.w, this.bounds.h) * 0.55;
    this.cursor.x = Math.min(this.bounds.w, Math.max(0, this.cursor.x + dx * speed * dt));
    this.cursor.y = Math.min(this.bounds.h, Math.max(0, this.cursor.y + dy * speed * dt));
    this.cursorUsed = true;
    this.emit('cursor', { ...this.cursor });
    this.emit('pointermove', { ...this.cursor, down: false });
  }

  isDown(a: Action): boolean {
    this.polled = true;
    return this.pressed.has(a);
  }

  /** Directional axis from held actions, range -1..1 each. */
  axis(): { x: number; y: number } {
    this.polled = true;
    const x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
    const y = (this.isDown('down') ? 1 : 0) - (this.isDown('up') ? 1 : 0);
    return { x, y };
  }

  private releaseGamepad(): void {
    for (const a of this.gpDirPrev) this.release(a, 'gamepad');
    this.gpDirPrev.clear();
  }

  /** Poll gamepads; call once per frame from the host loop. No-op (and no allocation) without one. */
  pollGamepad(): void {
    if (this.padCount === 0) return;
    const pads = navigator.getGamepads?.() ?? [];
    const now = this.gpDirNow;
    now.clear();
    for (const pad of pads) {
      if (!pad) continue;
      for (let i = 0; i < pad.buttons.length; i++) {
        const a = GAMEPAD_BUTTONS[i];
        if (a && pad.buttons[i]!.pressed) now.add(a);
      }
      const [ax = 0, ay = 0] = pad.axes;
      if (ax < -this.gamepadDeadzone) now.add('left');
      else if (ax > this.gamepadDeadzone) now.add('right');
      if (ay < -this.gamepadDeadzone) now.add('up');
      else if (ay > this.gamepadDeadzone) now.add('down');
    }
    for (const a of now) if (!this.gpDirPrev.has(a)) this.press(a, 'gamepad');
    for (const a of this.gpDirPrev) if (!now.has(a)) this.release(a, 'gamepad');
    // Swap buffers instead of allocating a fresh Set every frame.
    this.gpDirNow = this.gpDirPrev;
    this.gpDirPrev = now;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.blocked || this.pointer || e.button !== 0) return;
    this.cursorUsed = false;
    this.pointer = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
      lastX: e.clientX,
      lastY: e.clientY,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Window-level pointerup still releases the gesture if capture is unavailable.
    }
    this.emit('pointermove', { ...this.toVirtual(e.clientX, e.clientY), down: true });
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.blocked || (this.pointer && this.pointer.id !== e.pointerId)) return;
    if (this.pointer) {
      this.pointer.lastX = e.clientX;
      this.pointer.lastY = e.clientY;
    }
    this.emit('pointermove', { ...this.toVirtual(e.clientX, e.clientY), down: !!this.pointer });
  };

  private onPointerUp = (e: PointerEvent): void => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== e.pointerId) return;
    pointer.lastX = e.clientX;
    pointer.lastY = e.clientY;
    const dx = e.clientX - pointer.x;
    const dy = e.clientY - pointer.y;
    const dt = performance.now() - pointer.t;
    const adx = Math.abs(dx);
    const ady = Math.abs(dy);
    if (Math.max(adx, ady) > 28 && dt < 600) {
      this.emit('swipe', adx > ady ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    } else if (Math.max(adx, ady) < 12 && dt < 300) {
      this.emit('tap', this.toVirtual(e.clientX, e.clientY));
    }
    this.releasePointer();
  };

  private releasePointer(): void {
    const pointer = this.pointer;
    if (!pointer) return;
    this.pointer = null;
    this.emit('pointermove', { ...this.toVirtual(pointer.lastX, pointer.lastY), down: false });
  }
}
