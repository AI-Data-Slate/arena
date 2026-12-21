/** Small drawn charts: interval bars, axis mini-bars, gate summaries. */
import { el } from './dom.js';
import { AXES, type BoardEntry } from './leaderboard.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

/** A rating with its 95% interval drawn as a bar on a shared scale. */
export function intervalBar(
  entry: Pick<BoardEntry, 'rating' | 'lo' | 'hi'>,
  scale: { min: number; max: number },
  className = 'interval',
): SVGSVGElement {
  const span = scale.max - scale.min || 1;
  const x = (v: number): number => ((v - scale.min) / span) * 100;
  const chart = svg('svg', {
    class: className,
    viewBox: '0 0 100 14',
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': `Rating ${entry.rating}, 95% interval ${entry.lo} to ${entry.hi}`,
  });
  chart.append(svg('rect', { class: 'interval-track', x: 0, y: 6, width: 100, height: 2, rx: 1 }));
  chart.append(
    svg('rect', {
      class: 'interval-span',
      x: x(entry.lo),
      y: 3.5,
      width: Math.max(0.8, x(entry.hi) - x(entry.lo)),
      height: 7,
      rx: 3.5,
    }),
  );
  chart.append(
    svg('rect', { class: 'interval-mark', x: x(entry.rating) - 0.6, y: 0, width: 1.2, height: 14 }),
  );
  return chart;
}

/** Five tiny bars for the per-axis ratings, normalised across the board's axis range. */
export function axisBars(entry: BoardEntry, all: BoardEntry[]): HTMLElement {
  const values = all.flatMap((e) => AXES.map((a) => e.axes[a]));
  const min = Math.min(...values) - 20;
  const max = Math.max(...values);
  const wrap = el('div', {
    class: 'axis-bars',
    role: 'img',
    'aria-label': AXES.map((a) => `${a} ${entry.axes[a]}`).join(', '),
  });
  for (const axis of AXES) {
    const height = Math.max(8, ((entry.axes[axis] - min) / (max - min || 1)) * 100);
    const bar = el('span', { class: 'axis-bar', title: `${axis} ${entry.axes[axis]}` });
    const fill = el('span', { class: 'axis-fill' });
    fill.style.height = `${height}%`;
    bar.append(
      fill,
      el('span', {
        class: 'axis-letter',
        'aria-hidden': 'true',
        text: axis[0]?.toUpperCase() ?? '',
      }),
    );
    wrap.append(bar);
  }
  return wrap;
}

export function gateSummary(
  gates: { passed: number; total: number } | undefined,
  dnf: boolean,
): HTMLElement {
  if (dnf) return el('span', { class: 'chip chip-bad', text: 'Did not finish' });
  if (!gates) return el('span', { class: 'chip chip-plain', text: 'Gates pending' });
  const ok = gates.passed === gates.total;
  return el('span', {
    class: `chip ${ok ? 'chip-ok' : 'chip-warm'}`,
    text: `${gates.passed}/${gates.total} gates`,
  });
}
