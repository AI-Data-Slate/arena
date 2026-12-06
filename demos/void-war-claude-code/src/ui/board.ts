// SVG battle board: starfield, grid, fire arcs, move preview, ship tokens, status markers and
// transient effects. Tokens are real SVG <g> elements with data-testid hooks (CONTRACT 2.2).
import { BOARD_H, BOARD_W } from '../engine/data';
import { normDeg, onBoard, stepFrom } from '../engine/geometry';
import { cls, isCrippled, workingWeapons } from '../engine/stats';
import type { Arc, Ship } from '../engine/types';
import { s } from './dom';
import { HIT_RADIUS, hullArt } from './shipArt';
import { buildBackground } from './boardBg';

export interface BoardModel {
  ships: Ship[];
  activeId: string | null;
  /** Remaining steps of the active unit: [toMinimum, toMaximum]. */
  moveLeft: [number, number] | null;
  targetId: string | null;
  targetOk: boolean;
  /** Tokens that can be clicked now and why. */
  clickable: Map<string, 'own' | 'enemy'>;
  inspectId: string | null;
}

interface Token {
  root: SVGGElement;
  body: SVGGElement;
  hull: SVGGElement;
  hullKey: string;
  ring: SVGCircleElement;
  cur: { x: number; y: number; r: number };
  goal: { x: number; y: number; r: number };
}

const ARC_CENTRE: Record<Arc, number> = { prow: 0, starboard: 90, aft: 180, port: 270 };

function polar(x: number, y: number, deg: number, r: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [x + r * Math.sin(rad), y - r * Math.cos(rad)];
}

function wedge(x: number, y: number, from: number, to: number, r: number): string {
  const [x1, y1] = polar(x, y, from, r);
  const [x2, y2] = polar(x, y, to, r);
  return `M${x},${y} L${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2} Z`;
}

function arcLine(x: number, y: number, from: number, to: number, r: number): string {
  const [x1, y1] = polar(x, y, from, r);
  const [x2, y2] = polar(x, y, to, r);
  return `M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}`;
}

export class Board {
  readonly el: SVGSVGElement;
  private arcs = s('g', { class: 'layer-arcs', 'clip-path': 'url(#vw-board-clip)' });
  private path = s('g', { class: 'layer-path', 'clip-path': 'url(#vw-board-clip)' });
  private tokens = s('g', { class: 'layer-tokens' });
  private labels = s('g', { class: 'layer-labels' });
  private fx = s('g', { class: 'layer-fx' });
  private map = new Map<string, Token>();
  private tweenFrom = 0;
  private tweenMs = 0;
  private raf = 0;

  constructor(
    private onClick: (id: string) => void,
    private fast: boolean,
  ) {
    this.el = s('svg', {
      'data-testid': 'board',
      class: 'board',
      viewBox: `-2 -2 ${BOARD_W + 4} ${BOARD_H + 4}`,
      role: 'img',
      'aria-label': 'Battle board, 60 by 40 units',
    });
    this.el.append(buildBackground(), this.arcs, this.path, this.tokens, this.labels, this.fx);
  }

  private token(sh: Ship): Token {
    let t = this.map.get(sh.id);
    if (t) return t;
    const r = HIT_RADIUS[sh.classId] ?? 1.8;
    const ring = s('circle', { r, class: 'token-ring' });
    const body = s('g', { class: 'token-body' });
    const hit = s('circle', {
      r,
      class: 'token-hit',
      fill: 'transparent',
      'pointer-events': 'all',
    });
    const root = s(
      'g',
      { 'data-testid': `ship-${sh.id}`, 'data-faction': sh.faction, class: `token ${sh.faction}` },
      ring,
      body,
      hit,
    );
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onClick(sh.id);
    });
    const pose = { x: sh.x, y: sh.y, r: sh.heading };
    t = { root, body, hull: s('g'), hullKey: '', ring, cur: { ...pose }, goal: { ...pose } };
    this.map.set(sh.id, t);
    this.tokens.append(root);
    return t;
  }

  render(m: BoardModel, animMs: number): void {
    this.renderArcs(m);
    this.labels.replaceChildren();
    const order: Token[] = [];
    const top: Token[] = [];
    for (const sh of m.ships) {
      const t = this.token(sh);
      const hullKey = `${sh.hits}`;
      if (t.hullKey !== hullKey) {
        const hull = hullArt(sh.classId, sh.faction, sh.hits);
        const nose = s('path', { d: 'M0,-2.6 L0.35,-2.1 L-0.35,-2.1 Z', class: 'token-nose' });
        t.body.replaceChildren(hull, nose);
        t.hull = hull;
        t.hullKey = hullKey;
      }
      const click = m.clickable.get(sh.id);
      const hidden = sh.destroyed && sh.fate !== 'hulk';
      t.root.setAttribute('data-destroyed', String(sh.destroyed));
      t.root.setAttribute(
        'class',
        [
          'token',
          sh.faction,
          sh.destroyed ? (sh.fate === 'hulk' ? 'hulk' : 'gone') : '',
          sh.activated && !sh.destroyed ? 'spent' : '',
          m.activeId === sh.id ? 'active' : '',
          click ? `clickable click-${click}` : '',
          m.targetId === sh.id ? 'targeted' : '',
          m.inspectId === sh.id ? 'inspected' : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
      t.root.style.display = hidden ? 'none' : '';
      // Unwrap headings so a 315 -> 0 turn rotates 45° the short way.
      const delta = ((normDeg(sh.heading - t.goal.r) + 540) % 360) - 180;
      t.goal = { x: sh.x, y: sh.y, r: t.goal.r + delta };
      (click || m.activeId === sh.id ? top : order).push(t);
      if (!hidden) this.renderLabels(sh, m);
    }
    // Clickable tokens are drawn above the rest (CONTRACT 2.3).
    for (const t of [...order, ...top]) this.tokens.append(t.root);
    this.startTween(this.fast ? 0 : animMs);
  }

  private startTween(ms: number): void {
    this.tweenFrom = performance.now();
    this.tweenMs = ms;
    for (const t of this.map.values()) t.cur = { ...this.pose(t) };
    if (ms <= 0) {
      for (const t of this.map.values()) this.apply(t, t.goal);
      return;
    }
    cancelAnimationFrame(this.raf);
    const tick = (): void => {
      const k = Math.min(1, (performance.now() - this.tweenFrom) / this.tweenMs);
      for (const t of this.map.values()) {
        const p = {
          x: t.cur.x + (t.goal.x - t.cur.x) * k,
          y: t.cur.y + (t.goal.y - t.cur.y) * k,
          r: t.cur.r + (t.goal.r - t.cur.r) * k,
        };
        this.apply(t, p);
      }
      if (k < 1) this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  private pose(t: Token): { x: number; y: number; r: number } {
    const p = t.root.dataset.pose?.split(',').map(Number);
    return p && p.length === 3 ? { x: p[0], y: p[1], r: p[2] } : t.goal;
  }

  private apply(t: Token, p: { x: number; y: number; r: number }): void {
    t.root.dataset.pose = `${p.x},${p.y},${p.r}`;
    t.root.setAttribute('transform', `translate(${p.x} ${p.y})`);
    t.body.setAttribute('transform', `rotate(${p.r})`);
  }

  private renderLabels(sh: Ship, m: BoardModel): void {
    const c = cls(sh);
    const r = HIT_RADIUS[sh.classId] ?? 1.8;
    const g = s('g', { transform: `translate(${sh.x} ${sh.y})`, class: 'ship-label' });
    if (sh.fate === 'hulk') {
      g.append(s('text', { y: r + 1.1, class: 'tag tag-hulk' }, 'HULK'));
      this.labels.append(g);
      return;
    }
    const pip = 0.34;
    const w = sh.maxHits * pip;
    for (let i = 0; i < sh.maxHits; i++) {
      g.append(
        s('rect', {
          x: -w / 2 + i * pip + 0.03,
          y: r + 0.25,
          width: pip - 0.06,
          height: 0.36,
          class: i < sh.hits ? (isCrippled(sh) ? 'pip-hit crippled' : 'pip-hit') : 'pip-lost',
        }),
      );
    }
    // Shields still up (cyan) and blast markers (orange) above the token.
    const sw = c.shields * 0.5;
    for (let i = 0; i < c.shields; i++) {
      const used = i < sh.blastMarkers;
      g.append(
        s('circle', {
          cx: -sw / 2 + 0.25 + i * 0.5,
          cy: -r - 0.45,
          r: 0.19,
          class: used ? 'pip-blast' : 'pip-shield',
        }),
      );
    }
    const tags: string[] = [];
    if (sh.activated) tags.push('DONE');
    if (isCrippled(sh)) tags.push('CRIPPLED');
    if (sh.braced) tags.push('BRACED');
    const fires = sh.criticals.filter((x) => x.kind === 'fire').length;
    if (fires) tags.push(`FIRE×${fires}`);
    if (tags.length) g.append(s('text', { y: r + 1.45, class: 'tag' }, tags.join(' · ')));
    if (m.targetId === sh.id) {
      g.append(
        s('path', {
          d: `M${-r - 0.6},0 h0.9 M${r + 0.6},0 h-0.9 M0,${-r - 0.6} v0.9 M0,${r + 0.6} v-0.9`,
          class: m.targetOk ? 'reticle ok' : 'reticle bad',
        }),
        s('circle', { r: r + 0.3, class: m.targetOk ? 'reticle ok' : 'reticle bad' }),
      );
    }
    this.labels.append(g);
  }

  private renderArcs(m: BoardModel): void {
    this.arcs.replaceChildren();
    this.path.replaceChildren();
    const sh = m.ships.find((x) => x.id === m.activeId);
    if (!sh || sh.destroyed) return;
    const byArc = new Map<Arc, number>();
    for (const w of workingWeapons(sh))
      for (const a of w.arcs) byArc.set(a, Math.max(byArc.get(a) ?? 0, w.range));
    for (const [arc, range] of byArc) {
      const mid = sh.heading + ARC_CENTRE[arc];
      this.arcs.append(
        s('path', { d: wedge(sh.x, sh.y, mid - 45, mid + 45, range), class: `arc arc-${arc}` }),
        s('path', { d: arcLine(sh.x, sh.y, mid - 45, mid + 45, range / 2), class: 'arc-half' }),
      );
    }
    const target = m.ships.find((x) => x.id === m.targetId);
    if (target && !target.destroyed)
      this.path.append(
        s('line', {
          x1: sh.x,
          y1: sh.y,
          x2: target.x,
          y2: target.y,
          class: m.targetOk ? 'target-line ok' : 'target-line bad',
        }),
      );
    if (!m.moveLeft) return;
    const [toMin, toMax] = m.moveLeft;
    let p = { x: sh.x, y: sh.y };
    for (let i = 1; i <= toMax; i++) {
      p = stepFrom(p.x, p.y, sh.heading);
      if (!onBoard(p.x, p.y)) break;
      this.path.append(
        s('circle', { cx: p.x, cy: p.y, r: 0.22, class: i <= toMin ? 'step must' : 'step may' }),
      );
    }
  }

  /** Transient effects (visual only). */
  attack(from: Ship, to: Ship, weapon: 'battery' | 'lance'): void {
    this.flash(
      s('line', { x1: from.x, y1: from.y, x2: to.x, y2: to.y, class: `fx-shot fx-${weapon}` }),
      600,
    );
  }

  hit(sh: Ship, absorbed: boolean, crit: boolean): void {
    const r = HIT_RADIUS[sh.classId] ?? 1.8;
    this.flash(
      s('circle', {
        cx: sh.x,
        cy: sh.y,
        r: absorbed ? r + 0.2 : 0.9,
        class: absorbed ? 'fx-shield' : 'fx-hull',
      }),
      500,
    );
    if (crit)
      this.flash(s('text', { x: sh.x, y: sh.y - r - 1, class: 'fx-crit' }, 'CRITICAL'), 1100);
  }

  destroyed(sh: Ship, fate: 'removed' | 'hulk' | 'exploded'): void {
    if (fate === 'exploded') {
      this.flash(s('circle', { cx: sh.x, cy: sh.y, r: 3, class: 'fx-explode' }), 1100);
      this.flash(s('circle', { cx: sh.x, cy: sh.y, r: 3, class: 'fx-blast-radius' }), 1400);
    } else this.flash(s('circle', { cx: sh.x, cy: sh.y, r: 1.6, class: 'fx-wreck' }), 900);
  }

  private flash(el: SVGElement, ms: number): void {
    this.fx.append(el);
    setTimeout(() => el.remove(), this.fast ? 120 : ms);
  }
}
