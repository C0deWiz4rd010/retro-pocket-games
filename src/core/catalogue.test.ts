import { Container, Graphics, Text } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { GAMES } from './Registry';
import { InputManager, type Action } from './InputManager';
import { GameTimers } from './Timers';
import { GameFX } from './GameFX';
import { RNG } from '@utils/rng';
import type { GameFactory } from './types';

interface ProbeControls {
  key(action: Action, frames?: number): void;
  tap(x: number, y: number): void;
  wait(frames: number): void;
  move(x: number, y: number): void;
  mark(color: number, kind: 'circle' | 'roundRect' | 'lineTo'): { x: number; y: number };
}
type Probe = (controls: ProbeControls) => void;
const key =
  (action: Action, frames?: number): Probe =>
  (probe) =>
    probe.key(action, frames);
const tap =
  (x: number, y: number): Probe =>
  (probe) =>
    probe.tap(x, y);

// Each probe exercises an actual game input. The comparison advances an idle run
// by the same number of frames, so animations and timed waves alone cannot pass.
const probes: Record<string, Probe> = {
  asteroids: key('b', 12),
  battleship: tap(0.5, 0.52),
  blackjack: tap(0.5, 0.8375),
  blockcollapse: (p) => {
    p.tap(0.5, 0.45);
    p.tap(0.42, 0.45);
    p.tap(0.58, 0.45);
  },
  bomberman: key('a', 12),
  breakout: key('a', 16),
  brickbreaker: (p) => {
    p.move(0.23, 0.65);
    p.key('b', 18);
  },
  bubble: tap(0.46, 0.35),
  centipede: key('a', 12),
  chainreaction: tap(0.5, 0.45),
  checkers: (p) => {
    p.tap(0.32, 0.6);
    p.tap(0.44, 0.53);
  },
  colorclash: key('left'),
  colorswitch: key('a'),
  cometputt: tap(0.78, 0.3),
  cometsweep: tap(0.5, 0.35),
  connectfour: key('a', 20),
  crystalvault: (p) => {
    p.tap(0.5, 0.47);
    p.tap(0.42, 0.47);
    p.tap(0.58, 0.47);
  },
  dodger: (p) => p.move(0.22, 0.65),
  doodle: key('a', 12),
  dotcollector: key('right', 24),
  driftracer: key('right', 12),
  dualoop: key('a', 12),
  echorunner: (p) => {
    p.wait(95);
    p.tap(0.5, 0.42);
  },
  flappy: key('a', 20),
  flood: (p) => {
    p.key('right');
    p.key('a');
  },
  frogger: key('up', 10),
  g2048: (p) => {
    p.key('up');
    p.key('left');
  },
  galacticinvaders: key('b', 12),
  galaga: key('a', 12),
  gearlock: key('a'),
  hangman: key('b'),
  helicopter: key('a', 25),
  higherlower: key('right'),
  hotcold: tap(0.62, 0.7),
  invaders: key('a', 15),
  jumpquest: key('a', 26),
  lander: key('a', 24),
  lasermaze: (p) => {
    p.key('right');
    p.key('down');
  },
  lightsout: tap(0.5, 0.5),
  lockpick: key('a'),
  mastermind: (p) => {
    p.key('right');
    p.key('a');
  },
  match3: (p) => {
    p.tap(0.5, 0.48);
    p.tap(0.61, 0.48);
  },
  maze: key('a'),
  memory: (p) => {
    p.wait(150);
    p.tap(0.45, 0.48);
    p.tap(0.63, 0.48);
  },
  memorymatch: (p) => {
    p.key('right');
    p.key('a');
  },
  memorypath: (p) => {
    p.wait(80);
    p.tap(0.5, 0.62);
  },
  minesweeper: tap(0.5, 0.5),
  missile: tap(0.5, 0.32),
  neonrider: key('left', 15),
  neonrush: key('left', 15),
  numberhunt: tap(0.4, 0.65),
  orbit: key('right', 17),
  pacman: (p) => {
    p.key('left', 14);
    p.key('up', 24);
  },
  pinball: key('a', 12),
  pixeldash: key('b', 12),
  polara: key('a', 12),
  pong: (p) => p.move(0.52, 0.27),
  prismdash: key('a', 12),
  pulsecatch: key('a'),
  qbert: key('down', 18),
  quickmath: key('left'),
  reflex: tap(0.5, 0.5),
  retrosnake: key('up', 20),
  reversi: key('a'),
  rps: key('left'),
  runereactor: tap(0.45, 0.45),
  runner: key('a', 16),
  simon: (p) => {
    p.wait(108);
    p.key('a');
  },
  sliding: (p) => {
    p.key('right');
    p.key('up');
    p.key('left');
    p.key('down');
  },
  snake: key('up', 20),
  sokoban: (p) => {
    p.key('right');
    p.key('up');
    p.key('left');
    p.key('down');
  },
  spaceblaster: key('b', 14),
  stacker: key('a'),
  starforge: (p) => {
    p.wait(105);
    const pos = p.mark(0x22d3ee, 'lineTo');
    p.tap(pos.x, pos.y);
  },
  sudoku: key('select'),
  targettap: tap(0.5, 0.5),
  tetris: key('b', 14),
  tictactoe: tap(0.5, 0.5),
  tron: key('up', 20),
  tunnel: key('right', 20),
  turbodrift: (p) => {
    p.key('a', 26);
    p.key('right', 18);
  },
  whackamole: (p) => {
    p.wait(55);
    const pos = p.mark(0x101018, 'circle');
    p.tap(pos.x, pos.y);
  },
  wordmix: key('select'),
  yahtzee: key('a', 12),
  columns: key('b', 12),
};

function walk(node: Container): Container[] {
  return [node, ...node.children.flatMap(walk)];
}

function snapshot(stage: Container): string {
  return JSON.stringify(
    walk(stage).map((node) => [
      node.x,
      node.y,
      node.rotation,
      node.alpha,
      node.visible,
      node instanceof Text ? node.text : undefined,
      node instanceof Graphics
        ? node.context.instructions.map((instruction) =>
            'path' in instruction.data
              ? [
                  instruction.action,
                  instruction.data.style.color,
                  instruction.data.style.alpha,
                  instruction.data.path.instructions.map(({ action, data }) => [action, data]),
                ]
              : [instruction.action],
          )
        : undefined,
    ]),
    (key, value: unknown) => (key === 'uid' ? undefined : value),
  );
}

async function run(
  factory: GameFactory,
  width: number,
  height: number,
  probe: Probe,
  active: boolean,
) {
  const stage = new Container();
  const input = new InputManager();
  const timers = new GameTimers();
  const fx = new GameFX();
  const output: unknown[] = [];
  const samples: string[] = [];
  const rng = new RNG(27112026);
  const cosmeticRng = new RNG(123);
  const reducedMotion = {
    documentElement: { dataset: { colorblind: 'off' }, classList: { contains: () => true } },
  };
  const now = vi.spyOn(performance, 'now').mockImplementation(() => timers.now() * 1000);
  const random = vi.spyOn(Math, 'random').mockImplementation(() => cosmeticRng.next());
  vi.stubGlobal('document', reducedMotion);
  fx.attach(stage);
  try {
    const game = await factory({
      stage,
      width,
      height,
      input,
      timers,
      fx,
      rng,
      audio: {
        sfx: (name) => {
          output.push(['sfx', name]);
        },
      },
      hud: {
        setScore: (n) => output.push(['score', n]),
        setLives: (n) => output.push(['lives', n]),
        setLabel: (s) => output.push(['label', s]),
        toast: (s) => output.push(['toast', s]),
      },
      gameOver: (score, stats) => output.push(['gameOver', score, stats]),
    });
    const wait = (frames: number): void => {
      for (let i = 0; i < frames; i++) {
        timers.update(1 / 60);
        fx.update(1 / 60);
        game.update(1 / 60);
      }
    };
    try {
      probe({
        wait,
        key: (action, frames = 12) => {
          if (active) input.press(action);
          wait(frames);
          samples.push(snapshot(stage));
          if (active) input.release(action);
          wait(1);
        },
        tap: (x, y) => {
          if (active) input.emit('tap', { x: x * width, y: y * height });
          wait(2);
        },
        move: (x, y) => {
          if (active) input.emit('pointermove', { x: x * width, y: y * height, down: true });
          wait(12);
          if (active) input.emit('pointermove', { x: x * width, y: y * height, down: false });
        },
        mark: (color, kind) => {
          if (!active) return { x: 0, y: 0 };
          for (const node of walk(stage)) {
            if (!(node instanceof Graphics)) continue;
            for (const { data } of node.context.instructions) {
              if (!('path' in data) || data.style.color !== color) continue;
              const shape = data.path.instructions.find((entry) => entry.action === kind);
              if (!shape) continue;
              if (shape.action === 'lineTo') {
                const outline = data.path.instructions.filter((entry) => entry.action === kind);
                if (outline.length < 6) continue;
                const points = outline.map((entry) => entry.data as [number, number]);
                const xs = points.map(([x]) => x);
                const ys = points.map(([, y]) => y);
                return {
                  x: ((Math.min(...xs) + Math.max(...xs)) / 2 + node.x) / width,
                  y: ((Math.min(...ys) + Math.max(...ys)) / 2 + node.y) / height,
                };
              }
              const [x, y, w, h] = shape.data as number[];
              return {
                x: (x! + node.x + (kind === 'roundRect' ? w! / 2 : 0)) / width,
                y: (y! + node.y + (kind === 'roundRect' ? h! / 2 : 0)) / height,
              };
            }
          }
          throw new Error('Expected marker was not drawn');
        },
      });
      wait(4);
      return { output, samples, stage: snapshot(stage) };
    } finally {
      fx.clear();
      game.destroy();
      stage.destroy({ children: true });
    }
  } finally {
    now.mockRestore();
    random.mockRestore();
    vi.unstubAllGlobals();
  }
}

describe('playable catalogue', () => {
  it('defines a gameplay probe for every available cartridge', () => {
    expect(Object.keys(probes).sort()).toEqual(
      GAMES.filter((game) => game.available)
        .map((game) => game.id)
        .sort(),
    );
  });

  it.each(GAMES.filter((game) => game.available))(
    '$id responds to its gameplay probe',
    async (meta) => {
      const game = await meta.loader!();
      const probe = probes[meta.id]!;
      const active = await run(game.default, meta.virtual.w, meta.virtual.h, probe, true);
      const idle = await run(game.default, meta.virtual.w, meta.virtual.h, probe, false);
      expect(JSON.stringify(active) === JSON.stringify(idle)).toBe(false);
    },
  );
});
