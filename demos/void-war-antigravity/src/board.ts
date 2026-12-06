import { buildShotPreview, canWeaponFireAt } from './combat.ts';
import type { BoardEffect, GameController } from './controller.ts';
import { getShipClass } from './fleets.ts';
import { aspectOf, distance, headingVector, stepPosition } from './geometry.ts';
import { getActiveShip, getShip, isCrippled } from './movement.ts';
import { renderShipTokenSvg } from './ship-art.ts';
import type { Arc, Heading, ShipState } from './types.ts';

const STARFIELD_SVG = (() => {
  // Deterministic decorative starfield (never touches game RNG).
  let s = 133791;
  const next = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const stars: string[] = [];
  for (let i = 0; i < 120; i += 1) {
    const x = (next() * 60).toFixed(2);
    const y = (next() * 40).toFixed(2);
    const r = (0.04 + next() * 0.11).toFixed(3);
    const op = (0.2 + next() * 0.65).toFixed(2);
    const fill = i % 9 === 0 ? '#ffd89a' : i % 7 === 0 ? '#9de2ff' : '#d8f3e4';
    stars.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${op}"/>`);
  }
  const gridLines: string[] = [];
  for (let x = 5; x < 60; x += 5) {
    const major = x % 10 === 0;
    gridLines.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="40" stroke="#39ff88" stroke-width="${major ? 0.08 : 0.04}" opacity="${major ? 0.18 : 0.08}"/>`,
    );
  }
  for (let y = 5; y < 40; y += 5) {
    const major = y % 10 === 0;
    gridLines.push(
      `<line x1="0" y1="${y}" x2="60" y2="${y}" stroke="#39ff88" stroke-width="${major ? 0.08 : 0.04}" opacity="${major ? 0.18 : 0.08}"/>`,
    );
  }
  return `
    <defs>
      <radialGradient id="nebula-a" cx="25%" cy="35%" r="55%">
        <stop offset="0%" stop-color="#193b2a" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#07090a" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="nebula-b" cx="78%" cy="68%" r="50%">
        <stop offset="0%" stop-color="#3b161b" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#07090a" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="60" height="40" fill="#06090b"/>
    <rect width="60" height="40" fill="url(#nebula-a)"/>
    <rect width="60" height="40" fill="url(#nebula-b)"/>
    ${stars.join('')}
    ${gridLines.join('')}
  `;
})();

function arcAngles(heading: Heading, arc: Arc): [number, number] {
  const center =
    arc === 'prow'
      ? heading
      : arc === 'starboard'
        ? heading + 90
        : arc === 'aft'
          ? heading + 180
          : heading + 270;
  return [center - 45, center + 45];
}

function compassToSvgPoint(cx: number, cy: number, deg: number, r: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + Math.sin(rad) * r, cy - Math.cos(rad) * r];
}

function wedgePath(cx: number, cy: number, startDeg: number, endDeg: number, r: number): string {
  const [x1, y1] = compassToSvgPoint(cx, cy, startDeg, r);
  const [x2, y2] = compassToSvgPoint(cx, cy, endDeg, r);
  return `M ${cx.toFixed(2)} ${cy.toFixed(2)} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

function buildActiveOverlays(
  ctrl: GameController,
  active: ShipState,
  target: ShipState | undefined,
): string {
  const parts: string[] = [];
  const color = active.faction === 'imperial' ? '#ffb000' : '#ff3b30';
  const cls = getShipClass(active.classId);

  // 4 Quadrant arc divider lines
  for (const offset of [45, 135, 225, 315]) {
    const [ex, ey] = compassToSvgPoint(active.x, active.y, active.heading + offset, 34);
    parts.push(
      `<line x1="${active.x.toFixed(2)}" y1="${active.y.toFixed(2)}" x2="${ex.toFixed(2)}" y2="${ey.toFixed(2)}" stroke="${color}" stroke-width="0.1" stroke-dasharray="0.6 0.6" opacity="0.32"/>`,
    );
  }

  // Active unfired, non-disabled weapon arcs
  if (active.activeOrder !== 'brace') {
    const seen = new Set<string>();
    cls.weapons.forEach((w, idx) => {
      if (active.firedWeapons.includes(idx) || active.disabledWeapons.includes(idx)) return;
      if (w.type === 'lance' && active.activeOrder === 'all-ahead-full') return;
      const stroke = w.type === 'lance' ? '#7df9ff' : color;
      for (const arc of w.arcs) {
        const key = `${arc}:${w.range}:${w.type}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const [a1, a2] = arcAngles(active.heading, arc);
        parts.push(
          `<path d="${wedgePath(active.x, active.y, a1, a2, w.range)}" fill="${stroke}" fill-opacity="0.045" stroke="${stroke}" stroke-width="0.11" stroke-opacity="0.38" stroke-dasharray="${w.type === 'lance' ? '0.9 0.45' : '0.4 0.5'}"/>`,
        );
        if (w.type === 'battery') {
          const half = w.range / 2;
          const [hx1, hy1] = compassToSvgPoint(active.x, active.y, a1, half);
          const [hx2, hy2] = compassToSvgPoint(active.x, active.y, a2, half);
          parts.push(
            `<path d="M ${hx1.toFixed(2)} ${hy1.toFixed(2)} A ${half} ${half} 0 0 1 ${hx2.toFixed(2)} ${hy2.toFixed(2)}" fill="none" stroke="${stroke}" stroke-width="0.08" stroke-opacity="0.28" stroke-dasharray="0.35 0.45"/>`,
          );
        }
      }
    });
  }

  // Next 1-unit forward step ghost
  const next = stepPosition(
    active.x,
    active.y,
    active.heading,
    ctrl.state.boardWidth,
    ctrl.state.boardHeight,
  );
  if (next.onBoard && ctrl.canPlayerStep()) {
    const [vx, vy] = headingVector(active.heading);
    const gx = active.x + vx;
    const gy = active.y + vy;
    parts.push(
      `<line x1="${active.x.toFixed(2)}" y1="${active.y.toFixed(2)}" x2="${gx.toFixed(2)}" y2="${gy.toFixed(2)}" stroke="#39ff88" stroke-width="0.16" stroke-dasharray="0.3 0.25" opacity="0.75"/>`,
      `<circle cx="${gx.toFixed(2)}" cy="${gy.toFixed(2)}" r="0.48" fill="none" stroke="#39ff88" stroke-width="0.14" opacity="0.8"/>`,
    );
  }

  // Target vector & aspect badge
  if (target && !target.destroyed) {
    const dist = distance(active, target);
    const ready = cls.weapons.some((_, i) => canWeaponFireAt(ctrl.state, active, i, target));
    const lineColor = ready ? '#39ff88' : '#b08d57';
    parts.push(
      `<line x1="${active.x.toFixed(2)}" y1="${active.y.toFixed(2)}" x2="${target.x.toFixed(2)}" y2="${target.y.toFixed(2)}" stroke="${lineColor}" stroke-width="0.18" stroke-dasharray="0.6 0.4" opacity="0.85"/>`,
      `<circle cx="${target.x.toFixed(2)}" cy="${target.y.toFixed(2)}" r="1.9" fill="none" stroke="${lineColor}" stroke-width="0.16" stroke-dasharray="0.7 0.45" opacity="0.9"/>`,
    );
    const mx = (active.x + target.x) / 2;
    const my = (active.y + target.y) / 2;
    const aspect = aspectOf(target, active).aspect;
    const label = `${dist.toFixed(1)}u · ${aspect.toUpperCase()}`;
    const firstWeaponIdx = cls.weapons.findIndex((_, i) =>
      canWeaponFireAt(ctrl.state, active, i, target),
    );
    const suffix =
      firstWeaponIdx >= 0
        ? ` (${buildShotPreview(active, firstWeaponIdx, target).hitTarget}+)`
        : '';
    parts.push(
      `<g transform="translate(${mx.toFixed(2)} ${my.toFixed(2)})">
        <rect x="-5.4" y="-1.05" width="10.8" height="2.1" rx="0.45" fill="#07090a" fill-opacity="0.88" stroke="${lineColor}" stroke-width="0.12"/>
        <text x="0" y="0.38" text-anchor="middle" fill="${lineColor}" font-size="1.12" font-family="monospace">${label}${suffix}</text>
      </g>`,
    );
  }

  return parts.join('');
}

function buildEffectsSvg(effects: BoardEffect[]): string {
  return effects
    .map((fx) => {
      if (fx.kind === 'laser' && fx.x2 !== undefined && fx.y2 !== undefined) {
        return `
          <line class="fx-beam" x1="${fx.x1}" y1="${fx.y1}" x2="${fx.x2}" y2="${fx.y2}" stroke="${fx.color}" stroke-width="0.65" opacity="0.55"/>
          <line class="fx-beam" x1="${fx.x1}" y1="${fx.y1}" x2="${fx.x2}" y2="${fx.y2}" stroke="#ffffff" stroke-width="0.22"/>
        `;
      }
      if (fx.kind === 'battery' && fx.x2 !== undefined && fx.y2 !== undefined) {
        return `
          <line class="fx-salvo" x1="${fx.x1}" y1="${fx.y1}" x2="${fx.x2}" y2="${fx.y2}" stroke="${fx.color}" stroke-width="0.3" stroke-dasharray="0.9 0.7"/>
        `;
      }
      if (fx.kind === 'shield') {
        return `<circle class="fx-shield" cx="${fx.x1}" cy="${fx.y1}" r="1.8" fill="none" stroke="#38bdf8" stroke-width="0.26"/>`;
      }
      return `
        <circle class="fx-explosion" cx="${fx.x1}" cy="${fx.y1}" r="3" fill="${fx.color}" fill-opacity="0.25" stroke="${fx.color}" stroke-width="0.25"/>
      `;
    })
    .join('');
}

export class BoardView {
  public readonly root: HTMLElement;
  private readonly surface: HTMLElement;
  private readonly svgLayer: SVGSVGElement;
  private readonly tokenButtons = new Map<string, HTMLButtonElement>();
  private readonly lastTokenMarkup = new Map<string, string>();
  private lastSvgContent = '';

  constructor(private readonly ctrl: GameController) {
    this.root = document.createElement('div');
    this.root.className = 'board-frame frame';

    this.surface = document.createElement('div');
    this.surface.className = 'board-surface';
    this.surface.setAttribute('data-testid', 'board');
    this.surface.setAttribute('role', 'region');
    this.surface.setAttribute('aria-label', 'Tactical Void Map 60 by 40');

    this.svgLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svgLayer.setAttribute('class', 'board-svg');
    this.svgLayer.setAttribute('viewBox', '0 0 60 40');
    this.svgLayer.setAttribute('preserveAspectRatio', 'none');
    this.svgLayer.setAttribute('aria-hidden', 'true');
    this.surface.append(this.svgLayer);

    this.root.append(this.surface);
  }

  public sync(): void {
    const state = this.ctrl.state;
    const active = getActiveShip(state);
    const target = getShip(state, state.targetId);

    const overlaySvg =
      active && !active.destroyed ? buildActiveOverlays(this.ctrl, active, target) : '';
    const effectsSvg = buildEffectsSvg(this.ctrl.effects);
    const nextSvg = `${STARFIELD_SVG}${overlaySvg}${effectsSvg}`;
    if (nextSvg !== this.lastSvgContent) {
      this.svgLayer.innerHTML = nextSvg;
      this.lastSvgContent = nextSvg;
    }

    const isPlayerPick = this.ctrl.isPlayerTurn() && state.phase === 'pick';
    const isPlayerActive = this.ctrl.isPlayerTurn() && !!active;

    for (const ship of state.ships) {
      let btn = this.tokenButtons.get(ship.id);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-testid', `ship-${ship.id}`);
        btn.addEventListener('click', () => this.ctrl.clickShip(ship.id));
        this.tokenButtons.set(ship.id, btn);
        this.surface.append(btn);
      }

      const cls = getShipClass(ship.classId);
      const crippled = !ship.destroyed && isCrippled(ship);
      const isSelectedTarget = state.targetId === ship.id;
      const isActive = state.activeShipId === ship.id;
      const isInspected = this.ctrl.inspectedShipId === ship.id;

      const clickableNow =
        (isPlayerPick &&
          ship.faction === state.playerFaction &&
          !ship.destroyed &&
          !ship.activated) ||
        (isPlayerActive && ship.faction !== state.playerFaction && !ship.destroyed);

      const hiddenDead = ship.destroyed && !ship.hulk;
      btn.hidden = hiddenDead;
      btn.disabled = ship.hulk;

      btn.setAttribute('data-faction', ship.faction);
      btn.setAttribute('data-destroyed', ship.destroyed ? 'true' : 'false');
      btn.setAttribute(
        'aria-label',
        `${ship.name}, ${ship.faction}, ${ship.hits} of ${ship.maxHits} hits, heading ${ship.heading} degrees${ship.destroyed ? ', destroyed' : ''}`,
      );

      btn.style.left = `${(ship.x / state.boardWidth) * 100}%`;
      btn.style.top = `${(ship.y / state.boardHeight) * 100}%`;
      btn.style.zIndex = ship.hulk ? '1' : clickableNow ? '30' : isActive ? '20' : '10';

      btn.className = [
        'ship-token',
        ship.faction,
        `class-${ship.shipClass}`,
        isActive ? 'is-active' : '',
        isSelectedTarget ? 'is-target' : '',
        isInspected ? 'is-inspected' : '',
        clickableNow ? 'is-clickable' : '',
        ship.activated ? 'is-activated' : '',
        crippled ? 'is-crippled' : '',
        ship.hulk ? 'is-hulk' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const markup = this.renderTokenContent(ship, cls.shields, crippled);
      if (this.lastTokenMarkup.get(ship.id) !== markup) {
        btn.innerHTML = markup;
        this.lastTokenMarkup.set(ship.id, markup);
      }
    }
  }

  private renderTokenContent(ship: ShipState, maxShields: number, crippled: boolean): string {
    const svg = renderShipTokenSvg(
      ship.faction,
      ship.shipClass,
      ship.heading,
      ship.hits,
      ship.hulk,
    );
    if (ship.hulk) {
      return `${svg}<span class="token-badge hulk-tag">HULK</span>`;
    }

    const shieldPips = Array.from({ length: maxShields }, (_, i) => {
      const soaked = i < ship.blastMarkers;
      return `<i class="sh-pip ${soaked ? 'is-blast' : 'is-up'}"></i>`;
    }).join('');

    const shortLabel = ship.id.split('-')[1]?.toUpperCase() ?? ship.id;
    const statusIcons = [
      ship.isFlagship ? '<span class="t-flag" title="Flagship">★</span>' : '',
      ship.braced ? '<span class="t-brace" title="Braced">⛨</span>' : '',
      ship.criticals.includes('fire') ? '<span class="t-fire" title="On Fire">♨</span>' : '',
      crippled ? '<span class="t-crit" title="Crippled">!</span>' : '',
      ship.activated ? '<span class="t-done" title="Activated">✓</span>' : '',
    ]
      .filter(Boolean)
      .join('');

    return `
      ${svg}
      <span class="token-hud">
        <span class="token-top">${statusIcons}</span>
        <span class="token-bottom">
          <span class="token-shields">${shieldPips}</span>
          <span class="token-hp ${crippled ? 'is-crippled' : ''}">${ship.hits}/${ship.maxHits}</span>
          <span class="token-code">${shortLabel}</span>
        </span>
      </span>
    `;
  }
}
