// Static board art: void, nebulae, starfield, range grid and a brass frame. The star layout uses
// its own fixed-seed generator so it never touches the game RNG.
import { BOARD_H, BOARD_W } from '../engine/data';
import { s } from './dom';

function lcg(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

export function buildBackground(): SVGGElement {
  const defs = s(
    'defs',
    {},
    s(
      'clipPath',
      { id: 'vw-board-clip' },
      s('rect', { x: 0, y: 0, width: BOARD_W, height: BOARD_H }),
    ),
    s(
      'radialGradient',
      { id: 'vw-neb-a', cx: '50%', cy: '50%', r: '50%' },
      s('stop', { offset: '0%', 'stop-color': '#6b1d2a', 'stop-opacity': 0.45 }),
      s('stop', { offset: '100%', 'stop-color': '#6b1d2a', 'stop-opacity': 0 }),
    ),
    s(
      'radialGradient',
      { id: 'vw-neb-b', cx: '50%', cy: '50%', r: '50%' },
      s('stop', { offset: '0%', 'stop-color': '#1d4a5e', 'stop-opacity': 0.4 }),
      s('stop', { offset: '100%', 'stop-color': '#1d4a5e', 'stop-opacity': 0 }),
    ),
    s(
      'linearGradient',
      { id: 'vw-void', x1: 0, y1: 0, x2: 1, y2: 1 },
      s('stop', { offset: '0%', 'stop-color': '#05070b' }),
      s('stop', { offset: '100%', 'stop-color': '#0b0a10' }),
    ),
  );
  const g = s('g', { class: 'layer-bg', 'pointer-events': 'none' }, defs);
  g.append(
    s('rect', { x: -2, y: -2, width: BOARD_W + 4, height: BOARD_H + 4, class: 'bg-margin' }),
    s('rect', { x: 0, y: 0, width: BOARD_W, height: BOARD_H, fill: 'url(#vw-void)' }),
    s('ellipse', { cx: 40, cy: 12, rx: 22, ry: 12, fill: 'url(#vw-neb-a)' }),
    s('ellipse', { cx: 16, cy: 30, rx: 20, ry: 11, fill: 'url(#vw-neb-b)' }),
    s('ellipse', { cx: 52, cy: 34, rx: 10, ry: 6, fill: 'url(#vw-neb-b)' }),
  );
  const rnd = lcg(0x5eed);
  const stars = s('g', { class: 'stars' });
  for (let i = 0; i < 260; i++) {
    const big = rnd() > 0.93;
    stars.append(
      s('circle', {
        cx: (rnd() * BOARD_W).toFixed(2),
        cy: (rnd() * BOARD_H).toFixed(2),
        r: big ? 0.11 : 0.05 + rnd() * 0.04,
        opacity: (0.35 + rnd() * 0.65).toFixed(2),
        class: big ? 'star big' : 'star',
      }),
    );
  }
  g.append(stars);
  const grid = s('g', { class: 'grid' });
  for (let x = 5; x < BOARD_W; x += 5)
    grid.append(s('line', { x1: x, y1: 0, x2: x, y2: BOARD_H, class: x % 10 ? 'minor' : 'major' }));
  for (let y = 5; y < BOARD_H; y += 5)
    grid.append(s('line', { x1: 0, y1: y, x2: BOARD_W, y2: y, class: y % 10 ? 'minor' : 'major' }));
  g.append(grid);
  const ticks = s('g', { class: 'ticks' });
  for (let x = 10; x < BOARD_W; x += 10) ticks.append(s('text', { x, y: -0.6 }, String(x)));
  for (let y = 10; y < BOARD_H; y += 10) ticks.append(s('text', { x: -1, y: y + 0.3 }, String(y)));
  g.append(
    ticks,
    s('rect', { x: 0, y: 0, width: BOARD_W, height: BOARD_H, class: 'board-frame' }),
    ...[
      [0, 0],
      [BOARD_W, 0],
      [0, BOARD_H],
      [BOARD_W, BOARD_H],
    ].map(([x, y]) => s('circle', { cx: x, cy: y, r: 0.55, class: 'rivet' })),
  );
  return g;
}
