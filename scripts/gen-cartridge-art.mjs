import { writeFileSync } from 'node:fs';
import { encodePNG } from './gen-icons.mjs';

// Game IDs, two colours and the rows of each original pixel design.
// A = light, B = colour, C = shade, W = highlight. Dots are transparent.
const designs = [
  [
    'snake retrosnake',
    '#b6ff84',
    '#4fca77',
    '.............|.WWW.........|WAAWW...WWW..|WAAWW..WAAAW.|WWWW...WBBBW.|.WBW...WBBW..|.WBBW.WWBBW..|..WBBWWBBW...|...WCCCCW....|....WWWW.....',
  ],
  [
    'tetris columns blockcollapse',
    '#9cfcff',
    '#40bddc',
    '..........|..WWWW....|..WAAW....|WWWWBWWW..|WAAAAAAW..|WBBBBBBW..|WWWWWWWW..|......WWWW|......WAAW|......WBBW|......WWWW',
  ],
  [
    'flappy doodle',
    '#ffd975',
    '#ff9458',
    '...........|...WWWWW...|..WAAAAAW..|.WAAWAAAW..|WWABAAAWWWW|WBBBBBBWAAW|.WWBBBBWWWW|..WWCCWW...|....WW.....|...WBW.....|...WWW.....',
  ],
  [
    'breakout brickbreaker pong',
    '#8df9ff',
    '#4685eb',
    '............|..WWWWWWWW..|..WAAWWAAW..|..WWWWWWWW..|............|......WW....|......WA....|............|.WWWWWWWWWW.|.WAAAAAAAAB.|.WWWWWWWWWW.',
  ],
  [
    'invaders galaga galacticinvaders spaceblaster',
    '#dec4ff',
    '#a568ff',
    '............|..WW....WW..|...WW..WW...|..WAAAAAAW..|.WAWAWAWAAW.|WWAAABAAAWWW|W.WBBBBBBW.W|W..WWWWWW..W|...WW..WW...|..WW....WW..',
  ],
  [
    'asteroids missile',
    '#bdf7ff',
    '#588cfa',
    '............|..W.....WW..|........WAW.|....W..WAAW.|...WW.WBBBW.|..WAAWWBBW..|..WAAWBBW...|.WWBBBWW....|.WBWWCCW....|.WWW..WW....|.........W..',
  ],
  [
    'g2048 quickmath numberhunt',
    '#fff1a1',
    '#fdb957',
    '..........|WWWWWWWWWW|WAAAAAAAWW|WAWBBAAAWW|WAAAABAAWW|WAAABAAAWW|WAABAAAAWW|WAWBBBBAWW|WCBBBBBBWW|WWWWWWWWWW',
  ],
  [
    'minesweeper',
    '#ffd6fa',
    '#ec62a0',
    '............|.....WW.....|.W...AA...W.|..W.WAAW.W..|...WAAAWW...|..WAABAAAW..|WWWAABCABWWW|..WBBBBBBW..|...WCCCCW...|.W..WWWW..W.|W...W..W...W',
  ],
  [
    'pacman maze',
    '#ffe8a3',
    '#eca945',
    'WWWWWWWWWWWW|WAAAAAAAAAAW|WAWBWWBWWBAW|WAWBWABAWBAW|WAWBWABAWBAW|WABBBABABBAW|WAWWWWWAWBAW|WABBBBBABBAW|WWWWAWBAWBAW|WBBBBWBBBBBW|WWWWWWWWWWWW',
  ],
  [
    'dotcollector',
    '#f9dd9b',
    '#d28dff',
    '............|....W..W....|.W...WW...W.|..W.WAAW.W..|...WAAAWW...|...WWAAWW...|...WWWWWW...|..WWWWWWWW..|..WBBBBBBW..|...WWWWWW...|...WW..WW...',
  ],
  [
    'frogger',
    '#abff96',
    '#42c488',
    '.............|..WWW...WWW..|..WAW...WAW..|..WAW...WAW..|.WAAAAAAAABW.|WWAAAAAAAABWW|WABBWABWABBAW|WABBBBBBBBBBW|.WCCCCCCCCCW.|..WWWWWWWWW..|.WWW.....WWW.',
  ],
  [
    'centipede whackamole',
    '#ffdaa3',
    '#f39847',
    '............|...W....W...|....W..W....|...WAAAAW...|..WAWAAWAW..|.WWBBABBBWW.|W.WBBBBBBW.W|.WWCCCCCCWW.|...WWWWWW...|..W.W..W.W..|.W........W.',
  ],
  [
    'bomberman chainreaction',
    '#ffc0d3',
    '#ff6f83',
    '............|..........W.|........WW..|......WW.W..|....WWAW....|..WWWWWW....|.WAAAAABW...|.WAABBBBW...|.WABBBBBW...|..WCCCCW....|...WWWW.....',
  ],
  [
    'qbert stacker sokoban jumpquest',
    '#ffc286',
    '#fa8062',
    '............|.....WW.....|...WWAAWW...|.WWAAAAAAWW.|WAAAAAAAABAW|WBBWWAAWWBBW|WBBBBWWBBCCW|WBBBBWABCCCW|WBBBBWACCCCW|.WWBBWACCWW.|...WWW CWW...|.....WW.....'.replace(
      ' ',
      '',
    ),
  ],
  [
    'lander helicopter',
    '#cbf7ff',
    '#65bae4',
    '............|.....WW.....|....WAAW....|....WAAW....|...WAAAAW...|..WAAAAAAW..|.WWBBBBBBWW.|WWWWWWWWWWWW|...W....W...|..WW....WW..|..W.W..W.W..',
  ],
  [
    'tron neonrider driftracer turbodrift',
    '#a7fff0',
    '#43dacb',
    '............|.....WW.....|....WAAW....|....WBBW....|.WWWWBBWWWW.|.WAABBBBBBW.|.WAAABBBBAW.|.WBBBBBBBBW.|.WWWWWWWWWW.|...WC..WC...|...WW..WW...',
  ],
  [
    'memory memorymatch sliding reversi checkers',
    '#ffd6fc',
    '#d976d9',
    '............|.WWWW.......|.WAABWWWWW..|.WAABWAAAW..|.WAABWAAAW..|.WBBBWAWAW..|.WCCCWAWAW..|.WWWWWAAAW..|.....WBBBW..|.....WCCCW..|.....WWWWW..',
  ],
  [
    'blackjack higherlower',
    '#feeaac',
    '#f6ba57',
    '............|.WWWW.......|.WAAAWWWWW..|.WAAAWAAAW..|.WBBBWABAW..|.WBBBWBBBW..|.WBBBWABAW..|.WWWWWAAAW..|.....WBBBW..|.....WCCCW..|.....WWWWW..',
  ],
  [
    'hangman wordmix',
    '#dff3ff',
    '#7c9fe9',
    '............|..WWWWWWWW..|..WAAAAABW..|..WABBABAW..|..WABAABAW..|..WABBBBAW..|..WAABAAAW..|..WAABAAAW..|..WBBBBBBW..|..WCCCCCCW..|..WWWWWWWW..',
  ],
  [
    'yahtzee rps',
    '#ffe6bf',
    '#f98291',
    '............|...WWWWWWW..|..WAAAAAAAW.|..WAWAAWAAW.|..WAAAAAAAW.|..WAAAWAAAW.|..WAAAAAAAW.|..WBWBBWBBW.|..WBBBBBBBW.|...WWWWWWW..',
  ],
  [
    'connectfour targettap reflex hotcold',
    '#ffd5ac',
    '#ff8654',
    '............|....WWWW....|..WWAAAAWW..|.WAAWWWWAAW.|.WAWBBBBWAW.|WAWBWWWWBAAW|WAWBWAAWBAAW|.WAWBBBBWAW.|.WAAWWWWAAW.|..WWAAAAWW..|....WWWW....',
  ],
  [
    'lightsout simon colorclash pulsecatch',
    '#f3b2ff',
    '#c96bec',
    '............|.WWWW.WWWW..|.WAAW.WBBW..|.WAAW.WBBW..|.WWWW.WWWW..|............|.WWWW.WWWW..|.WBBW.WAAW..|.WBBW.WAAW..|.WWWW.WWWW..',
  ],
  [
    'match3 crystalvault runereactor prismdash',
    '#bdfbff',
    '#6fa9ff',
    '............|...WWWWWW...|..WAAAAABW..|.WAAAAAAAAW.|WWWWBWWBWWWW|WBBBBBBBBBBW|.WACCBBCCAW.|..WACCCBAW..|...WACCAW...|....WCCW....|.....WW.....',
  ],
  [
    'lockpick mastermind',
    '#ffed9f',
    '#e9a94c',
    '............|....WWWW....|...WAAABW...|...WA..BW...|...WA..BW...|..WWWWWWWW..|..WAAAAABW..|..WAAWAABW..|..WABWBABW..|..WBBBBBBW..|..WWWWWWWW..',
  ],
  [
    'battleship',
    '#c0ebff',
    '#5074c7',
    '............|.....WW.....|.....AW.....|...WWWWWW...|...WABABW...|.WWWWWWWWWW.|WWAAAABBBAWW|.WBBBBBBBBW.|..WWWWWWWW..|.WW..WW..WW.|W..WW..WW..W',
  ],
  [
    'bubble flood',
    '#e0f9ff',
    '#62cdf8',
    '............|..WWWW......|.WAAAAW.WW..|.WAAAABWAAW.|.WABBBBWAAW.|..WBBBW.WW..|...WWW......|......WWWW..|.....WAAAABW|.....WABBBBW|......WWWWW.',
  ],
  [
    'cometputt',
    '#ddffa1',
    '#76cd68',
    '............|....WWW.....|....WAAWW...|....WAAAAW..|....WWWWW...|....W.......|....W.......|....W...WW..|..WWWWW.WAW.|.WBBBBBW.WW.|..WWWWW.....',
  ],
  [
    'starforge',
    '#fff0a8',
    '#ffab61',
    '.............|.......W.....|......WAW....|.W...WAAAW...|..WWWAAAAWWWW|...WAAAABBBW.|....WABBWW...|....WBBBBW...|...WBBWWWAW..|...WW.....W..',
  ],
  [
    'orbit polara dualoop',
    '#d4c4ff',
    '#8c77ef',
    '............|....WWWW....|..WWAAAWWW..|.WAAABBBBAW.|.WAAABAWWWW.|WAABWWCCBAAW|WWWWCCBBBAAW|.WABBBBAAAW.|..WWAAAAWW..|....WWWW....',
  ],
  [
    'neonrush pixeldash runner dodger',
    '#ffd3a5',
    '#ff7656',
    '............|....WWWWW...|...WAAAWW...|..WAAWW.....|.WAAAWWWW...|.WAAAAAABW..|.WWWWWABBW..|....WBBWW...|...WBBWW....|..WBWWW.....|.WWWW.......',
  ],
  [
    'tunnel lasermaze echorunner memorypath',
    '#a6fff6',
    '#38c6b5',
    '............|WWWWWWWWWWWW|WAAAAAAAAAAW|WABBBBBBBBAW|WABAWWWWABAW|WABAW..WABAW|WABAW..WABAW|WABAWCCCABAW|WABBBBBBBBAW|WAAAAAAAAAAW|WWWWWWWWWWWW',
  ],
  [
    'pinball',
    '#ffbde0',
    '#f052a3',
    '............|...WWWWWW...|..WAAAAAAW..|..WAWWAAAW..|..WAWWAABW..|...WBBBBW...|....WBBW....|.....WW.....|...WW..WW...|..WAW..WAW..|..WW....WW..',
  ],
  [
    'sudoku tictactoe',
    '#b7ddff',
    '#658bf8',
    '............|.WWWWWWWWWW.|.WAAWAAWAAW.|.WABWAAWABW.|.WWWWWWWWWW.|.WAAWABWAAW.|.WAAWAAWAAW.|.WWWWWWWWWW.|.WABWAAWABW.|.WAAWAAWAAW.|.WWWWWWWWWW.',
  ],
  [
    'colorswitch',
    '#ecbaff',
    '#a57cfa',
    '............|...VV.PPP...|..VVV.PPPP..|.VVV....PPP.|.VVV....PPP.|............|............|.GGG....YYY.|.GGG....YYY.|..GGGG.YYY..|...GGG.YY...',
  ],
  [
    'cometsweep',
    '#fff0aa',
    '#ff9850',
    '............|..........WW|.......W.WAW|......WAWAAW|....WWAWAAWW|...WAAWABBW.|.WWABWABBW..|..WABWBBBW..|...WCCBBW...|....WCCW....|.....WW.....',
  ],
  [
    'gearlock',
    '#ffeda4',
    '#e4a04e',
    '............|....WWWW....|.WW.WAAW.WW.|.WAAWAAWAAW.|..WAAAAAAW..|WWWAAWWAAWWW|WAABW..WBAAW|WBBBWWWWBBBW|..WBBCCBBW..|.WBBCCCCBBW.|.WW.WWWW.WW.',
  ],
];

const columns = 6;
const cell = 16;
const size = columns * cell;
const px = Buffer.alloc(size * size * 4);
const ids = new Map();

function rgb(hex) {
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}

designs.forEach(([games, light, colour, pattern], slot) => {
  for (const id of games.split(' ')) {
    if (ids.has(id)) throw new Error('Duplicate cover for ' + id);
    ids.set(id, slot);
  }
  const rows = pattern.split('|');
  const width = Math.max(...rows.map((row) => row.length));
  const horizontal = Math.floor((cell - width) / 2);
  const vertical = Math.floor((cell - rows.length) / 2);
  if (width > cell || rows.length > cell) throw new Error('Cover exceeds its sprite cell');
  const originX = (slot % columns) * cell + horizontal;
  const originY = Math.floor(slot / columns) * cell + vertical;
  const palette = {
    A: rgb(light),
    B: rgb(colour),
    C: rgb(colour).map((value) => Math.round(value * 0.65)),
    W: [242, 249, 255],
    P: [255, 116, 173],
    G: [118, 243, 192],
    Y: [255, 216, 103],
    V: [167, 144, 255],
  };
  rows.forEach((row, y) => {
    [...row].forEach((colour, x) => {
      const channels = palette[colour];
      if (!channels) return;
      px.set([...channels, 255], ((originY + y) * size + originX + x) * 4);
    });
  });
});

writeFileSync(new URL('../public/cartridge-art.png', import.meta.url), encodePNG({ size, px }));
const entries = [...ids]
  .sort(([a], [b]) => a.localeCompare(b, 'en'))
  .map(([id, slot]) => '  ' + id + ': ' + slot + ',')
  .join('\n');
writeFileSync(
  new URL('../src/ui/cartridgeArt.ts', import.meta.url),
  '// Generated by scripts/gen-cartridge-art.mjs.\nexport const ART_COLUMNS = ' +
    columns +
    ';\nexport const CARTRIDGE_ART: Readonly<Record<string, number>> = {\n' +
    entries +
    '\n};\n',
);
