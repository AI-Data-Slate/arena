import { canWeaponTarget, isCrippled } from './combat.ts';
import type { GameEngine } from './engine.ts';
import { BOARD_HEIGHT, BOARD_WIDTH, headingVector } from './geometry.ts';
import type { Arc, ShipState } from './types.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function arcPath(cx: number, cy: number, heading: number, arc: Arc, range: number): string {
  const offsets: Record<Arc, [number, number]> = {
    prow: [-45, 45],
    starboard: [45, 135],
    aft: [135, 225],
    port: [225, 315],
  };
  const [a0, a1] = offsets[arc];
  const rad0 = ((heading + a0) * Math.PI) / 180;
  const rad1 = ((heading + a1) * Math.PI) / 180;
  const x0 = cx + Math.sin(rad0) * range;
  const y0 = cy - Math.cos(rad0) * range;
  const x1 = cx + Math.sin(rad1) * range;
  const y1 = cy - Math.cos(rad1) * range;
  return `M ${cx.toFixed(2)} ${cy.toFixed(2)} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${range} ${range} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

function shipSilhouette(ship: ShipState): string {
  if (ship.kind === 'squadron') {
    // Three escort chevrons in delta formation
    return 'M 0 -1.35 L 0.55 -0.35 L 0 -0.6 L -0.55 -0.35 Z M -0.95 0.2 L -0.45 1.05 L -0.95 0.85 L -1.45 1.05 Z M 0.95 0.2 L 1.45 1.05 L 0.95 0.85 L 0.45 1.05 Z';
  }
  if (ship.maxHits >= 12) {
    // Heavy battleship cathedral-prow silhouette
    return 'M 0 -2.1 L 0.75 -1.1 L 0.9 -0.2 L 1.2 0.35 L 0.85 1.25 L 0.45 1.9 L -0.45 1.9 L -0.85 1.25 L -1.2 0.35 L -0.9 -0.2 L -0.75 -1.1 Z';
  }
  // Cruiser blade silhouette
  return 'M 0 -1.75 L 0.65 -0.75 L 0.85 0.45 L 0.45 1.55 L -0.45 1.55 L -0.85 0.45 L -0.65 -0.75 Z';
}

export interface BeamEffect {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  kind: 'battery' | 'lance';
}

export interface BoardRenderOptions {
  engine: GameEngine;
  selectedTargetId: string | null;
  selectedWeaponId: string | null;
  beam: BeamEffect | null;
  onShipClick: (shipId: string) => void;
}

const STARS: ReadonlyArray<[number, number, number]> = [
  [4, 5, 0.14],
  [12, 3, 0.1],
  [19, 8, 0.16],
  [27, 4, 0.11],
  [35, 6, 0.15],
  [44, 3, 0.12],
  [55, 7, 0.14],
  [7, 17, 0.1],
  [16, 23, 0.13],
  [29, 19, 0.16],
  [38, 14, 0.1],
  [49, 21, 0.15],
  [57, 16, 0.11],
  [10, 35, 0.14],
  [22, 31, 0.11],
  [31, 36, 0.15],
  [42, 33, 0.12],
  [53, 37, 0.14],
];

export function renderBoard(container: HTMLElement, opts: BoardRenderOptions): void {
  const { engine, selectedTargetId, selectedWeaponId, beam, onShipClick } = opts;
  const svg = el('svg', {
    viewBox: `0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`,
    class: 'tactical-board',
    'data-testid': 'board',
    role: 'img',
    'aria-label': 'Void War tactical map',
  });

  // Layer 1: Space backdrop & grid (non-interactive)
  const bgGroup = el('g', { 'pointer-events': 'none' });
  bgGroup.appendChild(
    el('rect', { x: 0, y: 0, width: BOARD_WIDTH, height: BOARD_HEIGHT, class: 'board-bg' }),
  );
  for (const [sx, sy, sr] of STARS) {
    bgGroup.appendChild(el('circle', { cx: sx, cy: sy, r: sr, class: 'board-star' }));
  }
  for (let x = 5; x < BOARD_WIDTH; x += 5) {
    bgGroup.appendChild(
      el('line', {
        x1: x,
        y1: 0,
        x2: x,
        y2: BOARD_HEIGHT,
        class: x % 10 === 0 ? 'grid-major' : 'grid-minor',
      }),
    );
  }
  for (let y = 5; y < BOARD_HEIGHT; y += 5) {
    bgGroup.appendChild(
      el('line', {
        x1: 0,
        y1: y,
        x2: BOARD_WIDTH,
        y2: y,
        class: y % 10 === 0 ? 'grid-major' : 'grid-minor',
      }),
    );
  }
  svg.appendChild(bgGroup);

  // Layer 2: Active ship weapon arcs & movement vector (non-interactive)
  const overlayGroup = el('g', { 'pointer-events': 'none' });
  const activeShip = engine.getActiveShip();
  if (activeShip && !activeShip.destroyed) {
    const weapon =
      activeShip.weapons.find((w) => w.id === selectedWeaponId) ?? activeShip.weapons[0];
    if (weapon) {
      for (const arc of weapon.arcs) {
        overlayGroup.appendChild(
          el('path', {
            d: arcPath(activeShip.x, activeShip.y, activeShip.heading, arc, weapon.range),
            class: 'weapon-arc-wedge',
          }),
        );
      }
    }
    const vec = headingVector(activeShip.heading);
    const act = engine.activation;
    if (act && engine.phase === 'move') {
      const rem = Math.max(0, act.maxMove - act.moved);
      if (rem > 0) {
        overlayGroup.appendChild(
          el('line', {
            x1: activeShip.x,
            y1: activeShip.y,
            x2: activeShip.x + vec.dx * rem,
            y2: activeShip.y + vec.dy * rem,
            class: 'move-guide',
          }),
        );
      }
    }
  }

  if (beam) {
    overlayGroup.appendChild(
      el('line', {
        x1: beam.fromX,
        y1: beam.fromY,
        x2: beam.toX,
        y2: beam.toY,
        class: beam.kind === 'lance' ? 'beam-lance' : 'beam-battery',
      }),
    );
  }
  svg.appendChild(overlayGroup);

  // Layer 3: Ship labels & status bars (non-interactive)
  const labelGroup = el('g', { 'pointer-events': 'none' });
  for (const ship of engine.ships) {
    if (ship.destroyed && !ship.isHulk) continue;
    const label = el('text', {
      x: ship.x,
      y: ship.y + 3.15,
      class: 'ship-label',
    });
    label.textContent = ship.isHulk ? `${ship.name} [HULK]` : ship.name;
    labelGroup.appendChild(label);

    if (!ship.destroyed) {
      const barW = 3.4;
      const barX = ship.x - barW / 2;
      const barY = ship.y - 2.65;
      const pct = Math.max(0, ship.hits / ship.maxHits);
      labelGroup.appendChild(
        el('rect', { x: barX, y: barY, width: barW, height: 0.45, class: 'hp-bg' }),
      );
      labelGroup.appendChild(
        el('rect', {
          x: barX,
          y: barY,
          width: (barW * pct).toFixed(2),
          height: 0.45,
          class: isCrippled(ship) ? 'hp-crippled' : 'hp-fill',
        }),
      );
      // Shield pips
      const activeShields = Math.max(0, ship.shields - ship.blastMarkers);
      for (let i = 0; i < ship.shields; i++) {
        labelGroup.appendChild(
          el('circle', {
            cx: barX + 0.35 + i * 0.75,
            cy: barY - 0.55,
            r: 0.22,
            class: i < activeShields ? 'shield-pip-on' : 'shield-pip-off',
          }),
        );
      }
    }
  }
  svg.appendChild(labelGroup);

  // Layer 4 (TOP Z-ORDER): Clickable ship tokens
  const tokenGroup = el('g', { class: 'ship-tokens-layer' });
  const validTargets = activeShip
    ? new Set(
        engine.ships
          .filter((t) =>
            activeShip.weapons.some((w) => canWeaponTarget(activeShip, w, t, engine.activation)),
          )
          .map((t) => t.id),
      )
    : new Set<string>();

  const isPlayerPick = engine.phase === 'pick' && engine.activeSide === engine.playerFaction;
  const isPlayerActive =
    (engine.phase === 'move' || engine.phase === 'shoot') &&
    engine.activeSide === engine.playerFaction;

  const zPriority = (ship: ShipState): number => {
    if (ship.destroyed) return 0;
    if (isPlayerPick && ship.faction === engine.playerFaction && !ship.activated) return 3;
    if (isPlayerActive && ship.faction !== engine.playerFaction) {
      return validTargets.has(ship.id) ? 3 : 2;
    }
    if (engine.selectedShipId === ship.id) return 2;
    return 1;
  };

  const orderedShips = [...engine.ships].sort((a, b) => zPriority(a) - zPriority(b));

  for (const ship of orderedShips) {
    if (ship.destroyed && !ship.isHulk) continue;
    const isActive = engine.selectedShipId === ship.id;
    const isTargetable = validTargets.has(ship.id);
    const isSelectedTarget = selectedTargetId === ship.id;
    const isPickable =
      isPlayerPick && ship.faction === engine.playerFaction && !ship.destroyed && !ship.activated;

    const g = el('g', {
      transform: `translate(${ship.x.toFixed(2)}, ${ship.y.toFixed(2)})`,
      class: [
        'ship-token',
        `faction-${ship.faction}`,
        isActive ? 'is-active' : '',
        isPickable ? 'is-pickable' : '',
        isTargetable ? 'is-targetable' : '',
        isSelectedTarget ? 'is-selected-target' : '',
        ship.activated ? 'is-activated' : '',
        ship.destroyed ? 'is-destroyed' : '',
      ]
        .filter(Boolean)
        .join(' '),
      'data-testid': `ship-${ship.id}`,
      'data-faction': ship.faction,
      'data-destroyed': ship.destroyed ? 'true' : 'false',
      role: 'button',
      tabindex: '0',
      'aria-label': `${ship.name} (${ship.faction})`,
    });

    if (isActive || isPickable || isTargetable || isSelectedTarget) {
      g.appendChild(
        el('circle', {
          cx: 0,
          cy: 0,
          r: 2.35,
          class: isSelectedTarget
            ? 'ring-selected-target'
            : isTargetable
              ? 'ring-targetable'
              : isActive
                ? 'ring-active'
                : 'ring-pickable',
        }),
      );
    }

    // Rotated hull graphic
    const hullG = el('g', { transform: `rotate(${ship.heading})` });
    hullG.appendChild(el('path', { d: shipSilhouette(ship), class: 'ship-hull' }));
    if (ship.isFlagship && !ship.destroyed) {
      hullG.appendChild(el('circle', { cx: 0, cy: -0.1, r: 0.35, class: 'flagship-gem' }));
    }
    g.appendChild(hullG);

    // Generous transparent hit target for reliable clicks/taps
    g.appendChild(
      el('circle', {
        cx: 0,
        cy: 0,
        r: 2.5,
        fill: 'transparent',
        'pointer-events': 'all',
      }),
    );

    g.addEventListener('click', (ev) => {
      ev.stopPropagation();
      onShipClick(ship.id);
    });
    g.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        onShipClick(ship.id);
      }
    });

    tokenGroup.appendChild(g);
  }
  svg.appendChild(tokenGroup);

  container.replaceChildren(svg);
}
