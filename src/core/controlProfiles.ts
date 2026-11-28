import type { Action } from './InputManager';
import type { Kit, Orientation } from './Registry';

export type TouchSurface = 'dpad' | 'actions' | 'swipe' | 'tap' | 'drag';
export type PointerMode = 'none' | 'tap' | 'drag' | 'aim';

export interface ControlActionHint {
  action: Action;
  label: string;
}

export interface ControlProfile {
  preset: 'grid' | 'falling' | 'swipe' | 'tap' | 'drag' | 'shooter' | 'vector' | 'dual' | 'none';
  surfaces: TouchSurface[];
  pointerMode: PointerMode;
  /** Explicit keyboard pointer for games with a separate hint or assist action. */
  keyboardAim?: boolean;
  primaryActions: ControlActionHint[];
  /** Optional secondary on-screen button for tap/swipe games whose D-pad is hidden
   * (e.g. minesweeper flag toggle, puzzle hint). `label` is an i18n key. */
  assist?: ControlActionHint;
  hints: string[];
  gamepadDeadzone: number;
}

const base = (profile: Omit<ControlProfile, 'gamepadDeadzone'>): ControlProfile => ({
  ...profile,
  gamepadDeadzone: 0.5,
});

export const CONTROL_PROFILES = {
  grid: base({
    preset: 'grid',
    surfaces: ['dpad', 'actions', 'swipe'],
    pointerMode: 'none',
    primaryActions: [{ action: 'a', label: 'ctl.a' }],
    hints: ['Move', 'Action'],
  }),
  falling: base({
    preset: 'falling',
    surfaces: ['dpad', 'actions', 'swipe'],
    pointerMode: 'none',
    primaryActions: [
      { action: 'a', label: 'ctl.cycle' },
      { action: 'b', label: 'ctl.drop' },
    ],
    hints: ['Move', 'Cycle', 'Drop'],
  }),
  swipe: base({
    preset: 'swipe',
    surfaces: ['swipe'],
    pointerMode: 'none',
    primaryActions: [],
    hints: ['Swipe'],
  }),
  tap: base({
    preset: 'tap',
    surfaces: ['tap'],
    pointerMode: 'tap',
    primaryActions: [],
    hints: ['Tap'],
  }),
  drag: base({
    preset: 'drag',
    surfaces: ['drag', 'actions'],
    pointerMode: 'drag',
    primaryActions: [{ action: 'a', label: 'ctl.launch' }],
    hints: ['Drag', 'Action'],
  }),
  shooter: base({
    preset: 'shooter',
    surfaces: ['dpad', 'actions', 'drag'],
    pointerMode: 'drag',
    primaryActions: [{ action: 'a', label: 'ctl.fire' }],
    hints: ['Move', 'Fire'],
  }),
  vector: base({
    preset: 'vector',
    surfaces: ['dpad', 'actions'],
    pointerMode: 'none',
    primaryActions: [
      { action: 'a', label: 'ctl.thrust' },
      { action: 'b', label: 'ctl.fire' },
    ],
    hints: ['Rotate', 'Thrust', 'Fire'],
  }),
  none: base({
    preset: 'none',
    surfaces: [],
    pointerMode: 'none',
    primaryActions: [],
    hints: [],
  }),
} satisfies Record<string, ControlProfile>;

const explicit: Record<string, ControlProfile> = {
  columns: CONTROL_PROFILES.falling,
  tetris: CONTROL_PROFILES.falling,
  g2048: { ...CONTROL_PROFILES.swipe, assist: { action: 'b', label: 'assist.undo' } },
  match3: CONTROL_PROFILES.tap,
  checkers: CONTROL_PROFILES.tap,
  battleship: {
    ...CONTROL_PROFILES.tap,
    keyboardAim: true,
    assist: { action: 'b', label: 'assist.sonar' },
  },
  reversi: {
    ...CONTROL_PROFILES.tap,
    keyboardAim: true,
    assist: { action: 'b', label: 'assist.hint' },
  },
  sokoban: {
    ...CONTROL_PROFILES.grid,
    primaryActions: [
      { action: 'a', label: 'ctl.a' },
      { action: 'b', label: 'ctl.undo' },
    ],
  },
  minesweeper: { ...CONTROL_PROFILES.tap, assist: { action: 'a', label: 'assist.flag' } },
  memory: CONTROL_PROFILES.tap,
  lightsout: {
    ...CONTROL_PROFILES.tap,
    keyboardAim: true,
    assist: { action: 'b', label: 'assist.hint' },
  },
  mastermind: { ...CONTROL_PROFILES.tap, assist: { action: 'select', label: 'assist.hint' } },
  simon: CONTROL_PROFILES.tap,
  blackjack: CONTROL_PROFILES.tap,
  pong: CONTROL_PROFILES.drag,
  breakout: CONTROL_PROFILES.drag,
  bubble: CONTROL_PROFILES.drag,
  missile: CONTROL_PROFILES.tap,
  asteroids: CONTROL_PROFILES.vector,
  lander: CONTROL_PROFILES.vector,
  hangman: { ...CONTROL_PROFILES.tap, assist: { action: 'b', label: 'assist.hint' } },
  crystalvault: CONTROL_PROFILES.tap,
  starforge: CONTROL_PROFILES.tap,
  runereactor: CONTROL_PROFILES.tap,
  cometsweep: CONTROL_PROFILES.tap,
  gearlock: CONTROL_PROFILES.tap,
  echorunner: CONTROL_PROFILES.tap,
  wordmix: { ...CONTROL_PROFILES.tap, assist: { action: 'select', label: 'assist.hint' } },
  sudoku: { ...CONTROL_PROFILES.tap, assist: { action: 'select', label: 'assist.hint' } },
  driftracer: CONTROL_PROFILES.vector,
  // Batch 8.3: concept games with their own signature mechanic
  pixeldash: {
    ...CONTROL_PROFILES.grid,
    primaryActions: [
      { action: 'a', label: 'ctl.jump' },
      { action: 'b', label: 'ctl.flip' },
    ],
    hints: ['Jump', 'Flip'],
  },
  jumpquest: {
    ...CONTROL_PROFILES.grid,
    primaryActions: [{ action: 'a', label: 'ctl.charge' }],
    hints: ['Move', 'Charge'],
  },
  turbodrift: {
    ...CONTROL_PROFILES.vector,
    primaryActions: [{ action: 'a', label: 'ctl.drift' }],
    hints: ['Steer', 'Drift'],
  },
  galacticinvaders: {
    ...CONTROL_PROFILES.shooter,
    primaryActions: [
      { action: 'a', label: 'ctl.fire' },
      { action: 'b', label: 'ctl.mirror' },
    ],
    hints: ['Move', 'Fire', 'Mirror'],
  },
  memorymatch: { ...CONTROL_PROFILES.tap, assist: { action: 'b', label: 'assist.peek' } },
  pinball: base({
    preset: 'dual',
    surfaces: ['actions'],
    pointerMode: 'none',
    primaryActions: [
      { action: 'a', label: 'ctl.left' },
      { action: 'b', label: 'ctl.right' },
    ],
    hints: ['Flippers'],
  }),
};

export function controlsForGame(args: {
  id: string;
  kit: Kit;
  orientation: Orientation;
}): ControlProfile {
  const byId = explicit[args.id];
  if (byId) return byId;
  if (args.kit === 'shooter') return CONTROL_PROFILES.shooter;
  if (args.kit === 'paddle') return CONTROL_PROFILES.drag;
  if (args.kit === 'vector') return CONTROL_PROFILES.vector;
  if (args.kit === 'standalone') return CONTROL_PROFILES.tap;
  return CONTROL_PROFILES.grid;
}
