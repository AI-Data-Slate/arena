import { buildShotPreview, canWeaponFireAt, getAvailableWeaponIndices } from './combat.ts';
import type { GameController } from './controller.ts';
import { getFleetDef, getShipClass } from './fleets.ts';
import { distance } from './geometry.ts';
import {
  getActiveShip,
  getCurrentLeadership,
  getCurrentSpeed,
  getEffectiveTurnDistance,
  getMaxTurns,
  getMinMove,
  getShip,
  hasMetMinMove,
  isCrippled,
} from './movement.ts';
import { renderFactionCrestSvg } from './ship-art.ts';
import type { Faction, ShipState } from './types.ts';

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function fleetCardHtml(faction: Faction, selected: boolean): string {
  const fleet = getFleetDef(faction);
  const totalPts = fleet.units.reduce((sum, u) => sum + getShipClass(u.classId).points, 0);
  const unitRows = fleet.units
    .map((u) => {
      const cls = getShipClass(u.classId);
      const star = u.id === fleet.flagship ? ' <span class="tag-flag">FLAGSHIP</span>' : '';
      return `<li><strong>${escapeHtml(u.name)}</strong>${star} — ${escapeHtml(cls.name)} (${cls.hits} hits, Spd ${cls.speed}, Shd ${cls.shields})</li>`;
    })
    .join('');

  const summary =
    faction === 'imperial'
      ? 'Heavy prow armour (6+), crushing 25u broadsides, and a prow Nova Lance.'
      : 'Faster hulls, 30u long-range batteries, dual-flank lances, agile raiders.';

  return `
    <button
      type="button"
      class="faction-card ${faction} ${selected ? 'is-selected' : ''}"
      data-testid="faction-${faction}"
      aria-pressed="${selected ? 'true' : 'false'}"
    >
      <div class="faction-card-head">
        ${renderFactionCrestSvg(faction)}
        <div>
          <span class="faction-kicker">${faction.toUpperCase()} FLEET · ${totalPts} PTS</span>
          <h2>${escapeHtml(fleet.name)}</h2>
        </div>
      </div>
      <p class="faction-summary">${escapeHtml(summary)}</p>
      <ul class="faction-roster">${unitRows}</ul>
    </button>
  `;
}

export function renderSelectScreen(ctrl: GameController, container: HTMLElement): void {
  const chosen = ctrl.selectedFaction;
  container.innerHTML = `
    <header class="top-bar frame">
      <div class="title-block">
        <h1 data-testid="game-title">Void War Rebellion</h1>
        <p class="subtitle">Tactical Fleet Skirmish · Rules v0.1</p>
      </div>
      <div class="meta-pills">
        <span class="pill">Seed: <strong>${escapeHtml(ctrl.state.seed)}</strong></span>
      </div>
    </header>
    <main class="select-layout">
      <section class="glass select-panel" data-testid="faction-select" aria-label="Choose your fleet">
        <div class="panel-header">
          <h2>Select Command</h2>
          <p class="dim">Choose a fleet to command. The opposing armada will be directed by the tactical cogitator.</p>
        </div>
        <div class="faction-grid">
          ${fleetCardHtml('imperial', chosen === 'imperial')}
          ${fleetCardHtml('traitor', chosen === 'traitor')}
        </div>
        <div class="select-actions">
          <button
            type="button"
            class="btn-primary start-btn"
            data-testid="start-battle"
            ${chosen ? '' : 'disabled'}
          >
            ${chosen ? `Deploy ${chosen === 'imperial' ? 'Imperial' : 'Traitor'} Fleet` : 'Select a Faction to Begin'}
          </button>
        </div>
      </section>
      <aside class="glass briefing-panel" aria-label="Rules quick reference">
        <h3>Tactical Briefing</h3>
        <div class="briefing-grid">
          <div><strong>Turns &amp; Victory</strong><p>Up to 6 turns. Destroy the enemy Flagship or wipe out their fleet to win immediately, or lead on Victory Points after Turn 6.</p></div>
          <div><strong>Movement &amp; Arcs</strong><p>Move straight in 1-unit steps (at least half speed). Turn 45° after moving Turn Distance. Weapons fire in Prow, Port, Starboard, or Aft 90° arcs.</p></div>
          <div><strong>Special Orders</strong><p>Test 2d6 ≤ Ld before moving: All Ahead Full (+1d6 speed, no turns/lances), Come to New Heading (+1 turn, 0 turn dist), Lock On (re-roll misses), Brace (4+ hull save).</p></div>
          <div><strong>Shields &amp; Criticals</strong><p>Lowest hit dice soak shields first (leaving Blast Markers cleared at End Phase). Unblocked 6s inflict capital criticals; 0-hit capitals hulk or explode!</p></div>
        </div>
      </aside>
    </main>
  `;

  container
    .querySelector<HTMLButtonElement>('[data-testid="faction-imperial"]')
    ?.addEventListener('click', () => ctrl.selectFaction('imperial'));
  container
    .querySelector<HTMLButtonElement>('[data-testid="faction-traitor"]')
    ?.addEventListener('click', () => ctrl.selectFaction('traitor'));
  container
    .querySelector<HTMLButtonElement>('[data-testid="start-battle"]')
    ?.addEventListener('click', () => ctrl.startBattle());
}

export function renderResultBanner(ctrl: GameController): string {
  const { result, score, endReason, turn, rolls, playerFaction } = ctrl.state;
  if (!result || !score) return '';
  const headline =
    result === 'victory'
      ? 'VICTORY ACHIEVED'
      : result === 'defeat'
        ? 'FLEET DEFEATED'
        : 'ENGAGEMENT DRAW';
  const playerVp = playerFaction === 'imperial' ? score.imperial : score.traitor;
  const aiVp = playerFaction === 'imperial' ? score.traitor : score.imperial;

  return `
    <section class="glass result-banner result-${result}" data-testid="result-screen" data-result="${result}" aria-live="polite">
      <div class="result-head">
        <div>
          <span class="result-kicker">Battle Outcome · Turn ${turn}</span>
          <h2>${headline}</h2>
          <p class="result-reason">${escapeHtml(endReason ?? '')}</p>
        </div>
        <button type="button" class="btn-primary" data-testid="restart">New Engagement</button>
      </div>
      <div class="result-stats">
        <div class="stat-box"><span>Imperial VP</span><strong>${score.imperial}</strong></div>
        <div class="stat-box"><span>Traitor VP</span><strong>${score.traitor}</strong></div>
        <div class="stat-box"><span>Margin</span><strong>${playerVp - aiVp >= 0 ? `+${playerVp - aiVp}` : playerVp - aiVp}</strong></div>
        <div class="stat-box"><span>Total d6 Rolled</span><strong>${rolls}</strong></div>
      </div>
    </section>
  `;
}

export function renderTelemetryHtml(ctrl: GameController): string {
  const state = ctrl.state;
  const active = getActiveShip(state);
  const inspected = getShip(state, ctrl.inspectedShipId) ?? active ?? state.ships[0];
  const target = getShip(state, state.targetId);

  const shipPanel = inspected ? buildUnitCardHtml(inspected, active?.id === inspected.id) : '';
  const targetPanel =
    active && target && !target.destroyed
      ? buildTargetCardHtml(ctrl, active, target)
      : `<div class="telemetry-card empty-target"><h3>Target Lock</h3><p class="dim">${
          active
            ? 'Click an enemy token on the board to acquire targeting telemetry.'
            : 'Activate one of your unactivated ships to engage.'
        }</p></div>`;

  return `${shipPanel}${targetPanel}`;
}

function buildUnitCardHtml(ship: ShipState, isActive: boolean): string {
  const cls = getShipClass(ship.classId);
  const crippled = !ship.destroyed && isCrippled(ship);
  const maxMove = getCurrentSpeed(ship);
  const minMove = getMinMove(ship);
  const maxTurns = getMaxTurns(ship);
  const turnDist = getEffectiveTurnDistance(ship);
  const ld = getCurrentLeadership(ship);

  const weaponsHtml = cls.weapons
    .map((w, idx) => {
      const disabled = ship.disabledWeapons.includes(idx);
      const fired = ship.firedWeapons.includes(idx);
      const tag = disabled ? ' [DISABLED]' : fired ? ' [FIRED]' : '';
      return `<li class="${disabled ? 'w-disabled' : fired ? 'w-fired' : ''}">
        <span>${escapeHtml(w.name)}</span>
        <span class="dim">${w.type === 'lance' ? 'Lance' : 'Bat'} ${w.strength}${ship.kind === 'squadron' ? `×${ship.hits}` : ''} · ${w.range}u · ${w.arcs.join('/')}</span>
        ${tag ? `<strong class="w-tag">${tag}</strong>` : ''}
      </li>`;
    })
    .join('');

  const critText = ship.criticals.length > 0 ? ship.criticals.join(', ') : 'None';

  return `
    <div class="telemetry-card unit-card ${ship.faction}">
      <div class="card-head">
        <div>
          <span class="card-kicker">${ship.faction.toUpperCase()} · ${cls.name}${ship.isFlagship ? ' · ★ FLAGSHIP' : ''}</span>
          <h3>${escapeHtml(ship.name)} ${isActive ? '<span class="badge-live">ACTIVE</span>' : ''}</h3>
        </div>
        ${crippled ? '<span class="badge-crit">CRIPPLED</span>' : ''}
        ${ship.destroyed ? `<span class="badge-dead">${ship.hulk ? 'HULK' : 'DESTROYED'}</span>` : ''}
      </div>
      <dl class="stat-grid">
        <div><dt>Hits</dt><dd>${ship.hits}/${ship.maxHits}</dd></div>
        <div><dt>Shields</dt><dd>${Math.max(0, cls.shields - ship.blastMarkers)}/${cls.shields} (${ship.blastMarkers} blast)</dd></div>
        <div><dt>Armour</dt><dd>P${cls.armour.prow} F${cls.armour.flank} A${cls.armour.aft}</dd></div>
        <div><dt>Ld</dt><dd>${ld}</dd></div>
        <div><dt>Speed</dt><dd>${isActive ? `${ship.moved}/${maxMove} (min ${minMove})` : `${maxMove} (min ${minMove})`}</dd></div>
        <div><dt>Turns</dt><dd>${isActive ? `${ship.turnsMade}/${maxTurns} (dist ${ship.movedSinceTurn}/${turnDist})` : `${maxTurns} (dist ${turnDist})`}</dd></div>
      </dl>
      <p class="crit-line"><strong>Criticals:</strong> ${escapeHtml(critText)}${ship.braced ? ' · <span class="badge-brace">BRACED 4+</span>' : ''}${ship.activeOrder ? ` · <span class="badge-order">${ship.activeOrder}</span>` : ''}</p>
      <ul class="weapon-list">${weaponsHtml}</ul>
    </div>
  `;
}

function buildTargetCardHtml(ctrl: GameController, shooter: ShipState, target: ShipState): string {
  const cls = getShipClass(shooter.classId);
  const tCls = getShipClass(target.classId);
  const dist = distance(shooter, target);

  const lines = cls.weapons
    .map((w, idx) => {
      const can = canWeaponFireAt(ctrl.state, shooter, idx, target);
      if (!can) {
        const reason = shooter.firedWeapons.includes(idx)
          ? 'Already fired'
          : shooter.disabledWeapons.includes(idx)
            ? 'Disabled'
            : shooter.activeOrder === 'brace'
              ? 'Braced'
              : w.type === 'lance' && shooter.activeOrder === 'all-ahead-full'
                ? 'Blocked (AAF)'
                : dist > w.range
                  ? `Out of range (${dist.toFixed(1)}/${w.range}u)`
                  : 'Out of arc';
        return `<li class="w-out"><span>${escapeHtml(w.name)}</span><span class="dim">${reason}</span></li>`;
      }
      const p = buildShotPreview(shooter, idx, target);
      const desc =
        p.weapon.type === 'lance'
          ? `${p.diceCount}d6 on ${p.hitTarget}+ (Lance)`
          : `${p.diceCount}d6 on ${p.hitTarget}+ (Col ${p.column}, ${p.aspect}${p.longRange ? ', long' : ''})`;
      return `<li class="w-ready"><span>${escapeHtml(w.name)}</span><strong>${desc}${p.rerollMisses ? ' ↻' : ''}</strong></li>`;
    })
    .join('');

  return `
    <div class="telemetry-card target-card ${target.faction}">
      <div class="card-head">
        <div>
          <span class="card-kicker">TARGET LOCK · ${dist.toFixed(1)}u</span>
          <h3>${escapeHtml(target.name)}</h3>
        </div>
        <span class="target-hp">${target.hits}/${target.maxHits} HP · ${Math.max(0, tCls.shields - target.blastMarkers)} Shd</span>
      </div>
      <ul class="weapon-list">${lines}</ul>
    </div>
  `;
}

export function buildStatusPrompt(ctrl: GameController, playerTurn: boolean): string {
  const state = ctrl.state;
  const active = getActiveShip(state);
  const target = getShip(state, state.targetId);

  if (state.screen === 'result') return 'Engagement concluded.';
  if (!playerTurn) {
    return state.phase === 'end-phase'
      ? 'Resolving End Phase fires, repairs, and shield recharge…'
      : 'Enemy armada maneuvering…';
  }
  if (!active) {
    return 'Select one of your unactivated ship tokens on the board (or fleet strip below) to activate.';
  }
  const min = getMinMove(active);
  const max = getCurrentSpeed(active);
  const minMet = hasMetMinMove(state, active);
  const weaponsReady = target ? getAvailableWeaponIndices(state, active, target).length : 0;
  const ld = getCurrentLeadership(active);
  const turnsLeft = getMaxTurns(active) - active.turnsMade;
  const turnDist = getEffectiveTurnDistance(active);

  if (active.activeOrder === 'brace') {
    return `Braced (4+ hull save; cannot fire). Move ${active.moved}/${max} (min ${min}), then End Activation.`;
  }
  if (!minMet) {
    return `Move Ahead ${min - active.moved} more unit(s) to meet minimum (${active.moved}/${min}, max ${max}). Turns: ${turnsLeft} (after ${turnDist}u). Order Ld ${ld}.`;
  }
  if (!target) {
    return `Min move complete (${active.moved}/${max}). Click an enemy token to target, or End Activation.`;
  }
  if (weaponsReady === 0) {
    return active.firedWeapons.length > 0
      ? `No remaining weapons reach ${target.name}. Pick another target or End Activation.`
      : `No unfired weapons reach ${target.name} in arc/range. Maneuver or pick another target.`;
  }
  return `Target locked: ${target.name} (${weaponsReady} weapon(s) ready). Press Fire or continue maneuvering.`;
}
