import {
  canWeaponTarget,
  getEffectiveLeadership,
  getEffectiveSpeed,
  getShipCriticals,
  getWeaponFireInfo,
  isCrippled,
} from './combat.ts';
import type { GameEngine } from './engine.ts';
import { FLEETS_DATA } from './fleetData.ts';
import type { Faction, RollEvent, ShipState, SpecialOrder } from './types.ts';

export interface UiCallbacks {
  onChooseFaction: (faction: Faction) => void;
  onStartBattle: () => void;
  onMoveForward: () => void;
  onTurnLeft: () => void;
  onTurnRight: () => void;
  onFire: () => void;
  onEndActivation: () => void;
  onAttemptOrder: (order: SpecialOrder) => void;
  onSelectWeapon: (weaponId: string) => void;
  onRestart: () => void;
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderFactionSelect(
  root: HTMLElement,
  chosenFaction: Faction | null,
  seed: string,
  cb: UiCallbacks,
): void {
  const wrap = h('div', { class: 'select-screen', 'data-testid': 'faction-select' });
  const header = h('header', { class: 'select-header' });
  header.appendChild(h('p', { class: 'eyebrow' }, 'VOID WAR RULES v0.1 // AI DATA SLATE'));
  header.appendChild(h('h1', { 'data-testid': 'game-title' }, 'Void War Rebellion'));
  header.appendChild(
    h(
      'p',
      { class: 'subtitle' },
      'Command a battle group across a 60×40 void sector. Outmaneuver the enemy flagship, weather shields and broadsides, and prevail within 6 turns.',
    ),
  );
  wrap.appendChild(header);

  const cards = h('div', { class: 'faction-grid' });
  const factions: Array<{ id: Faction; title: string; fleet: string; desc: string }> = [
    {
      id: 'imperial',
      title: 'Imperial Fleet',
      fleet: 'Battle Group Resolute',
      desc: 'Armoured prows (6+), crushing broadsides, and a prow Nova Lance. Flagship: Unyielding Oath.',
    },
    {
      id: 'traitor',
      title: 'Traitor Fleet',
      fleet: 'Raid Fleet Ashen Crown',
      desc: 'Faster hulls, long-range batteries, and overlapping lance arcs. Flagship: Black Covenant.',
    },
  ];

  for (const f of factions) {
    const selected = chosenFaction === f.id;
    const btn = h('button', {
      type: 'button',
      class: `faction-card faction-${f.id}${selected ? ' is-selected' : ''}`,
      'data-testid': `faction-${f.id}`,
      'aria-pressed': selected ? 'true' : 'false',
    });
    btn.appendChild(h('span', { class: 'faction-badge' }, f.fleet));
    btn.appendChild(h('h2', {}, f.title));
    btn.appendChild(h('p', {}, f.desc));
    btn.addEventListener('click', () => cb.onChooseFaction(f.id));
    cards.appendChild(btn);
  }
  wrap.appendChild(cards);

  const footer = h('div', { class: 'select-actions' });
  const startBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn-primary start-btn',
      'data-testid': 'start-battle',
    },
    'Start Battle',
  );
  startBtn.disabled = chosenFaction === null;
  startBtn.addEventListener('click', () => cb.onStartBattle());
  footer.appendChild(startBtn);
  footer.appendChild(h('p', { class: 'seed-note' }, `Deterministic Seed: ${seed}`));
  wrap.appendChild(footer);

  root.replaceChildren(wrap);
}

export function renderDiceTray(
  container: HTMLElement,
  events: RollEvent[],
  rolling: boolean,
): void {
  container.replaceChildren();
  if (events.length === 0) {
    container.appendChild(h('p', { class: 'dice-empty' }, 'No dice rolled yet.'));
    return;
  }
  for (const ev of events) {
    const group = h('div', { class: 'dice-group' });
    group.appendChild(h('div', { class: 'dice-title' }, ev.title));
    const row = h('div', { class: 'dice-row' });
    for (const d of ev.dice) {
      const die = h('span', {
        class: [
          'die',
          d.success ? 'die-hit' : 'die-miss',
          d.rerolled ? 'die-rerolled' : '',
          rolling ? 'is-rolling' : '',
        ]
          .filter(Boolean)
          .join(' '),
        'data-testid': 'die',
        'data-value': String(d.value),
        'data-rolling': rolling ? 'true' : 'false',
        title: d.label ?? `Rolled ${d.value}`,
      });
      die.textContent = String(d.value);
      row.appendChild(die);
    }
    group.appendChild(row);
    group.appendChild(h('div', { class: 'dice-summary' }, ev.summary));
    container.appendChild(group);
  }
}

export function renderShipInspector(
  container: HTMLElement,
  engine: GameEngine,
  inspectedShip: ShipState | null,
  selectedWeaponId: string | null,
  selectedTargetId: string | null,
  cb: UiCallbacks,
): void {
  container.replaceChildren();
  if (!inspectedShip) {
    const msg =
      engine.phase === 'pick' && engine.activeSide === engine.playerFaction
        ? 'Select an unactivated ship on the board to begin its activation.'
        : 'Awaiting fleet orders...';
    container.appendChild(h('p', { class: 'inspector-empty' }, msg));
    return;
  }

  const head = h('div', { class: 'inspector-head' });
  head.appendChild(h('h3', {}, inspectedShip.name));
  head.appendChild(
    h(
      'span',
      { class: `tag tag-${inspectedShip.faction}` },
      `${inspectedShip.className}${inspectedShip.isFlagship ? ' ★' : ''}`,
    ),
  );
  container.appendChild(head);

  const stats = h('div', { class: 'stat-grid' });
  const spd = getEffectiveSpeed(
    inspectedShip,
    engine.activation?.shipId === inspectedShip.id ? engine.activation.speedBonus : 0,
  );
  const ld = getEffectiveLeadership(inspectedShip);
  const shieldsUp = Math.max(0, inspectedShip.shields - inspectedShip.blastMarkers);
  const pairs: Array<[string, string]> = [
    [
      'Hits',
      `${inspectedShip.hits}/${inspectedShip.maxHits}${isCrippled(inspectedShip) ? ' (Crippled)' : ''}`,
    ],
    ['Shields', `${shieldsUp}/${inspectedShip.shields} (${inspectedShip.blastMarkers} blast)`],
    ['Speed / Ld', `${spd} / Ld ${ld}`],
    [
      'Armour',
      `${inspectedShip.armour.prow}+ / ${inspectedShip.armour.flank}+ / ${inspectedShip.armour.aft}+`,
    ],
  ];
  for (const [k, v] of pairs) {
    const cell = h('div', { class: 'stat-cell' });
    cell.appendChild(h('span', { class: 'stat-k' }, k));
    cell.appendChild(h('span', { class: 'stat-v' }, v));
    stats.appendChild(cell);
  }
  container.appendChild(stats);

  const crits = getShipCriticals(inspectedShip);
  if (crits.length > 0 || inspectedShip.braced) {
    const badges = h('div', { class: 'crit-badges' });
    if (inspectedShip.braced) badges.appendChild(h('span', { class: 'crit-pill' }, 'Braced 4+'));
    for (const c of crits) {
      badges.appendChild(h('span', { class: 'crit-pill crit-dmg' }, c));
    }
    container.appendChild(badges);
  }

  const act = engine.activation?.shipId === inspectedShip.id ? engine.activation : null;
  if (act) {
    const moveLine = h(
      'p',
      { class: 'move-status' },
      `Moved: ${act.moved}/${act.maxMove} (min ${act.minMove}) · Turns: ${act.turnsMade}/${act.maxTurns}${act.activeOrder ? ` · Order: ${act.activeOrder.replaceAll('_', ' ')}` : ''}`,
    );
    container.appendChild(moveLine);
  }

  const wList = h('div', { class: 'weapon-list' });
  const targetShip = selectedTargetId ? (engine.getShip(selectedTargetId) ?? null) : null;
  for (const w of inspectedShip.weapons) {
    const disabled = inspectedShip.disabledWeapons.includes(w.id);
    const fired = act?.firedWeapons.includes(w.id) ?? false;
    const isSel = selectedWeaponId === w.id;
    const wBtn = h('button', {
      type: 'button',
      class: `weapon-item${isSel ? ' is-selected' : ''}${disabled || fired ? ' is-spent' : ''}`,
    });
    let detail = `${w.type === 'lance' ? 'Lance' : 'Battery'} S${w.strength} R${w.range} (${w.arcs.join('/')})`;
    if (targetShip && canWeaponTarget(inspectedShip, w, targetShip, act)) {
      const info = getWeaponFireInfo(inspectedShip, w, targetShip, act);
      detail += ` → ${info.diceCount}d6 @ ${info.hitTarget}+`;
    }
    wBtn.appendChild(
      h('strong', {}, w.name + (disabled ? ' [DISABLED]' : fired ? ' [FIRED]' : '')),
    );
    wBtn.appendChild(h('span', {}, detail));
    wBtn.addEventListener('click', () => cb.onSelectWeapon(w.id));
    wList.appendChild(wBtn);
  }
  container.appendChild(wList);
}

export function renderResultScreen(root: HTMLElement, engine: GameEngine, cb: UiCallbacks): void {
  const res = engine.result ?? 'draw';
  const wrap = h('div', {
    class: 'result-screen',
    'data-testid': 'result-screen',
    'data-result': res,
  });
  wrap.appendChild(
    h(
      'p',
      { class: 'eyebrow' },
      `VOID WAR REBELLION // TURN ${engine.turn} OF ${FLEETS_DATA.turnLimit}`,
    ),
  );
  const headingText = res === 'victory' ? 'Victory' : res === 'defeat' ? 'Defeat' : 'Draw';
  wrap.appendChild(h('h1', { class: `result-heading result-${res}` }, headingText));

  if (engine.score) {
    const scores = h('div', { class: 'score-grid' });
    const impCard = h('div', { class: 'score-card' });
    impCard.appendChild(h('span', { class: 'stat-k' }, 'Imperial VP'));
    impCard.appendChild(h('strong', { class: 'score-num' }, String(engine.score.imperial)));
    const traCard = h('div', { class: 'score-card' });
    traCard.appendChild(h('span', { class: 'stat-k' }, 'Traitor VP'));
    traCard.appendChild(h('strong', { class: 'score-num' }, String(engine.score.traitor)));
    scores.append(impCard, traCard);
    wrap.appendChild(scores);
  }

  const summary = h('ul', { class: 'result-fleet-list' });
  for (const s of engine.ships) {
    const status = s.destroyed
      ? s.isHulk
        ? 'Drifting Hulk'
        : 'Destroyed'
      : `${s.hits}/${s.maxHits} hits`;
    summary.appendChild(
      h('li', { class: `faction-${s.faction}` }, `${s.name} (${s.faction}): ${status}`),
    );
  }
  wrap.appendChild(summary);

  const restartBtn = h(
    'button',
    { type: 'button', class: 'btn-primary', 'data-testid': 'restart' },
    'Play Again',
  );
  restartBtn.addEventListener('click', () => cb.onRestart());
  wrap.appendChild(restartBtn);

  root.replaceChildren(wrap);
}
