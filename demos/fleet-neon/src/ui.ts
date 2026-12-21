import type { GameController } from './controller';
import {
  DEFAULT_FLEETS,
  FACTION_CLASSES,
  FACTIONS,
  FLEET_POINT_LIMIT,
  FLEET_PRESETS,
  fleetPoints,
  ORDERS,
  SCENARIOS,
  SHIP_CLASSES,
} from './data';
import { canFireWeapon, getValidTargetsForWeapon } from './combat';
import type { CommandOrder, DiceRollEvent, FactionId, Ship, ShipClassId } from './types';

function esc(str: string): string {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderSpeakerSvg(muted: boolean): string {
  if (muted) {
    return `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 8h3.5L11 4.2v11.6L6.5 12H3z" fill="currentColor" stroke="none"/>
      <path d="M14 7.5l4 5M18 7.5l-4 5"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 8h3.5L11 4.2v11.6L6.5 12H3z" fill="currentColor" stroke="none"/>
    <path d="M13.8 7.2a4 4 0 0 1 0 5.6M16.2 4.8a7.2 7.2 0 0 1 0 10.4"/>
  </svg>`;
}

function renderFactionEmblemSvg(fid: FactionId): string {
  if (fid === 'solaris') {
    return `<svg class="faction-ship-svg" viewBox="0 0 76 30" width="58" height="23" aria-hidden="true">
      <polygon points="73,15 52,7 36,3 10,5 3,10 8,15 3,20 10,25 36,27 52,23" fill="#d9c89e" stroke="#d4aa52" stroke-width="1.5"/>
      <polygon points="73,15 50,10 55,15 50,20" fill="#c89b3c"/>
      <rect x="20" y="11" width="26" height="8" fill="#544b3e" stroke="#e5c678" stroke-width="1"/>
      <circle cx="32" cy="15" r="2.8" fill="#38d9c0"/>
    </svg>`;
  }
  return `<svg class="faction-ship-svg" viewBox="0 0 76 30" width="58" height="23" aria-hidden="true">
    <polygon points="73,11 46,13 55,15 46,17 73,19 42,28 8,24 16,18 4,15 16,12 8,6 42,2" fill="#2d1934" stroke="#f472b6" stroke-width="1.5"/>
    <circle cx="44" cy="15" r="3" fill="#f472b6"/>
    <circle cx="45" cy="15" r="1.4" fill="#ffffff"/>
  </svg>`;
}

function renderDieSvg(val: number, hit: boolean, crit: boolean, saved: boolean | undefined, idx: number): string {
  // 3x3 grid pip positions
  const pipMap: Record<number, [number, number][]> = {
    1: [[14, 14]],
    2: [
      [8, 8],
      [20, 20],
    ],
    3: [
      [8, 8],
      [14, 14],
      [20, 20],
    ],
    4: [
      [8, 8],
      [20, 8],
      [8, 20],
      [20, 20],
    ],
    5: [
      [8, 8],
      [20, 8],
      [14, 14],
      [8, 20],
      [20, 20],
    ],
    6: [
      [8, 7],
      [20, 7],
      [8, 14],
      [20, 14],
      [8, 21],
      [20, 21],
    ],
  };
  const cls = saved ? 'die die-saved' : crit ? 'die die-crit' : hit ? 'die die-hit' : 'die die-miss';
  const pips = (pipMap[val] ?? [])
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.5" />`)
    .join('');

  return `<span class="${cls}" style="--i:${idx}" title="${crit ? 'Natural 6 Critical Hit!' : saved ? 'Saved by Brace Armor' : hit ? 'Hit' : 'Miss'}">
    <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
      <rect x="1.5" y="1.5" width="25" height="25" rx="5" />
      ${pips}
    </svg>
  </span>`;
}

export class HudRenderer {
  private root: HTMLElement;
  private ctrl: GameController;
  private lastRollRenderedId = -1;

  constructor(root: HTMLElement, ctrl: GameController) {
    this.root = root;
    this.ctrl = ctrl;
    this.bindRootDelegates();
    this.bindFleetBuilderModal();
  }

  private bindRootDelegates(): void {
    this.root.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;
      const action = target.dataset.action;
      const val = target.dataset.value ?? '';

      this.ctrl.audio.ensureContext();

      switch (action) {
        case 'select-faction':
          this.ctrl.selectedFaction = val as FactionId;
          this.ctrl.audio.playUiClick(680);
          this.render();
          break;
        case 'select-scenario':
          this.ctrl.selectedScenarioId = val;
          this.ctrl.audio.playUiClick(640);
          this.render();
          break;
        case 'launch-battle':
          this.ctrl.startBattle({ attract: false });
          break;
        case 'launch-attract':
          this.ctrl.startBattle({ attract: true });
          break;
        case 'open-howto':
          this.openDialog('howto-dialog');
          break;
        case 'open-fleet':
          this.renderFleetBuilder();
          this.openDialog('fleet-dialog');
          break;
        case 'toggle-mute':
          this.ctrl.audio.toggleMute();
          this.render();
          break;
        case 'toggle-speed':
          this.ctrl.toggleSpeed();
          break;
        case 'use-seal-reroll':
          this.ctrl.useAdmiralSealReroll();
          break;
        case 'set-order':
          this.ctrl.setPendingOrder(val as CommandOrder);
          break;
        case 'select-ship':
          this.ctrl.selectShip(val);
          break;
        case 'select-weapon':
          this.ctrl.selectWeaponFilter(val);
          break;
        case 'fire-all':
          this.ctrl.fireAllRemainingForSelected();
          break;
        case 'end-activation':
          this.ctrl.endCurrentActivation();
          break;
        case 'rematch':
          this.ctrl.startBattle({ attract: false });
          break;
        case 'back-title':
          this.ctrl.returnToTitle();
          break;
      }
    });
  }

  private openDialog(id: string): void {
    const dlg = document.getElementById(id) as HTMLDialogElement | null;
    if (dlg && !dlg.open) {
      dlg.showModal();
    }
  }

  private bindFleetBuilderModal(): void {
    const body = document.getElementById('fleet-builder-body');
    const resetBtn = document.getElementById('fleet-reset-btn');

    body?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-fleet-op]');
      if (!btn) return;
      const op = btn.dataset.fleetOp;
      const fac = this.ctrl.selectedFaction;
      const fleet = this.ctrl.customFleets[fac];

      if (op === 'add') {
        const cid = btn.dataset.classId as ShipClassId;
        const spec = SHIP_CLASSES[cid];
        if (fleetPoints(fleet) + spec.points <= FLEET_POINT_LIMIT && fleet.length < 7) {
          fleet.push(cid);
          this.ctrl.audio.playUiClick(740);
          this.renderFleetBuilder();
          this.render();
        }
      } else if (op === 'remove') {
        const cid = btn.dataset.classId as ShipClassId;
        const idx = fleet.lastIndexOf(cid);
        if (idx >= 0 && fleet.length > 1) {
          fleet.splice(idx, 1);
          this.ctrl.audio.playUiClick(460);
          this.renderFleetBuilder();
          this.render();
        }
      } else if (op === 'preset') {
        const presetId = btn.dataset.presetId;
        const preset = FLEET_PRESETS[fac].find((p) => p.id === presetId);
        if (preset) {
          this.ctrl.customFleets[fac] = [...preset.ships];
          this.ctrl.audio.playOrderSelect();
          this.renderFleetBuilder();
          this.render();
        }
      }
    });

    resetBtn?.addEventListener('click', () => {
      const fac = this.ctrl.selectedFaction;
      this.ctrl.customFleets[fac] = [...DEFAULT_FLEETS[fac]];
      this.ctrl.audio.playOrderSelect();
      this.renderFleetBuilder();
      this.render();
    });
  }

  private renderFleetBuilder(): void {
    const body = document.getElementById('fleet-builder-body');
    const ptsEl = document.getElementById('fleet-points-readout');
    if (!body || !ptsEl) return;

    const fac = this.ctrl.selectedFaction;
    const facMeta = FACTIONS[fac];
    const fleet = this.ctrl.customFleets[fac];
    const pts = fleetPoints(fleet);
    const remaining = FLEET_POINT_LIMIT - pts;

    ptsEl.innerHTML = `<span class="pts-faction" style="color:${facMeta.accent}">${esc(facMeta.name)}</span> · <strong>${pts}</strong> / ${FLEET_POINT_LIMIT} pts · ${fleet.length} Ships`;

    const presetHtml = FLEET_PRESETS[fac]
      .map(
        (p) => `
        <button type="button" class="preset-chip" data-fleet-op="preset" data-preset-id="${p.id}">
          <strong>${esc(p.name)}</strong>
          <span>${esc(p.tagline)}</span>
        </button>`,
      )
      .join('');

    const cardsHtml = FACTION_CLASSES[fac]
      .map((cid) => {
        const spec = SHIP_CLASSES[cid];
        const count = fleet.filter((id) => id === cid).length;
        const canAdd = remaining >= spec.points && fleet.length < 7;
        const canRem = count > 0 && fleet.length > 1;
        const weaponsList = spec.weapons.map((w) => `${w.name} (${w.dice}d6)`).join(' · ');
        return `
        <div class="ship-dock-card">
          <div class="ship-dock-head">
            <div>
              <h3>${esc(spec.name)}</h3>
              <span class="ship-role">${esc(spec.role)}</span>
            </div>
            <span class="ship-cost">${spec.points} pts</span>
          </div>
          <p class="ship-blurb">${esc(spec.blurb)}</p>
          <div class="ship-stats-mini">
            <span>HULL ${spec.maxHull}</span>
            <span>SHD ${spec.maxShields}</span>
            <span>SPD ${spec.minSpeed}–${spec.maxSpeed}</span>
            <span>TURN ${spec.maxTurnDeg}°</span>
          </div>
          <div class="ship-weapons-mini">${esc(weaponsList)}</div>
          <div class="ship-dock-controls">
            <button type="button" class="qty-btn" data-fleet-op="remove" data-class-id="${cid}" ${canRem ? '' : 'disabled'}>−</button>
            <span class="qty-val">${count}</span>
            <button type="button" class="qty-btn" data-fleet-op="add" data-class-id="${cid}" ${canAdd ? '' : 'disabled'}>+</button>
          </div>
        </div>`;
      })
      .join('');

    body.innerHTML = `
      <div class="presets-row">${presetHtml}</div>
      <div class="dock-grid">${cardsHtml}</div>
    `;
  }

  render(): void {
    if (this.ctrl.screen === 'title') {
      this.renderTitleScreen();
    } else if (this.ctrl.screen === 'battle') {
      this.renderBattleHud();
    } else {
      this.renderResultScreen();
    }
  }

  private renderTitleScreen(): void {
    const fac = this.ctrl.selectedFaction;
    const scen = SCENARIOS.find((s) => s.id === this.ctrl.selectedScenarioId) ?? SCENARIOS[0]!;
    const currentFleet = this.ctrl.customFleets[fac];
    const pts = fleetPoints(currentFleet);

    const factionCards = (['solaris', 'veylan'] as FactionId[])
      .map((fid) => {
        const f = FACTIONS[fid];
        const active = fac === fid;
        return `
        <button type="button" class="choice-card ${active ? 'is-selected' : ''} faction-${fid}" data-action="select-faction" data-value="${fid}">
          <div class="choice-head">
            <div>
              <div class="choice-kicker">${active ? 'SELECTED COMMAND' : 'FACTION'}</div>
              <div class="choice-title">${esc(f.name)}</div>
            </div>
            ${renderFactionEmblemSvg(fid)}
          </div>
          <div class="choice-desc">${esc(f.doctrine)}</div>
        </button>`;
      })
      .join('');

    const scenarioBtns = SCENARIOS.map((s) => {
      const active = s.id === scen.id;
      return `
      <button type="button" class="scenario-pill ${active ? 'is-selected' : ''}" data-action="select-scenario" data-value="${s.id}">
        <strong>${esc(s.name)}</strong>
        <span>${esc(s.subtitle)}</span>
      </button>`;
    }).join('');

    this.root.innerHTML = `
      <div class="title-overlay">
        <div class="title-panel">
          <div class="title-emblem">ORBITAL WAR-TABLE · TACTICAL FLEET COMMAND</div>
          <h1 class="game-logo">IRON ECLIPSE</h1>
          <p class="game-tagline">
            Heavy warships, sweeping broadside arcs, and visible d6 combat on a live tactical star chart.
          </p>

          <div class="title-section">
            <div class="section-label">Choose Your Armada</div>
            <div class="faction-row">${factionCards}</div>
          </div>

          <div class="title-section">
            <div class="section-label">Battlefield Chart</div>
            <div class="scenario-row">${scenarioBtns}</div>
            <p class="scenario-desc">${esc(scen.description)}</p>
          </div>

          <div class="title-cta-bar">
            <button type="button" class="btn btn-primary btn-lg cta-launch" data-action="launch-battle">
              Launch Battle
            </button>
            <button type="button" class="btn btn-secondary cta-dock" data-action="open-fleet">
              Fleet Dock (${currentFleet.length} · ${pts} pts)
            </button>
            <div class="cta-subrow">
              <button type="button" class="btn btn-ghost" data-action="open-howto">
                How to Play
              </button>
              <button type="button" class="btn btn-ghost" data-action="launch-attract">
                Watch AI Clash
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderBattleHud(): void {
    const st = this.ctrl.state;
    if (!st) return;

    const sAlive = st.ships.filter((s) => s.faction === 'solaris' && !s.destroyed).length;
    const vAlive = st.ships.filter((s) => s.faction === 'veylan' && !s.destroyed).length;
    const activeShip = st.ships.find((s) => s.id === st.selectedShipId && !s.destroyed) ?? null;
    const muted = this.ctrl.audio.isMuted();

    const activeFac = FACTIONS[st.activeFaction];
    const phaseBanner = st.attractMode
      ? `AI SKIRMISH · ${activeFac.shortName} ACTIVATING`
      : st.activeFaction === st.playerFaction
        ? st.subPhase === 'plot_move'
          ? 'YOUR COMMAND · PLOT COURSE'
          : st.subPhase === 'fire_weapons'
            ? 'YOUR COMMAND · FIRE WEAPONS'
            : st.subPhase === 'moving'
              ? 'YOUR COMMAND · MANOEUVRING'
              : st.subPhase === 'animating'
                ? 'YOUR COMMAND · RESOLVING VOLLEY'
                : 'YOUR COMMAND · SELECT SHIP'
        : `ENEMY ADMIRAL · ${activeFac.shortName} MOVING`;

    // Guided first-turn tactical hint for new players
    let guideHint = '';
    if (!st.attractMode && st.activeFaction === st.playerFaction && st.turn <= 2) {
      if (st.subPhase === 'plot_move') {
        guideHint =
          'Hover inside the fan to preview future firing arcs & hit odds, pick an Order below if needed, then click to glide into position.';
      } else if (st.subPhase === 'fire_weapons') {
        guideHint =
          'Click any highlighted enemy ship on the board to roll dice and fire! Each weapon arc (Prow, Port, Starboard) fires separately.';
      } else if (st.subPhase === 'select_ship') {
        guideHint = 'Click a glowing ship on the chart to activate it (or press Tab).';
      }
    }

    // Bottom Command Dock (for player's selected ship, OR compact attract ship dossier)
    let bottomDockHtml = '';
    if (!st.attractMode && activeShip && activeShip.owner === 'player') {
      bottomDockHtml = this.renderPlayerCommandDock(activeShip, st.subPhase, st.pendingOrder);
    } else if (activeShip) {
      const spec = SHIP_CLASSES[activeShip.classId];
      bottomDockHtml = `
        <div class="command-dock compact-dock">
          <div class="ship-id-block">
            <span class="faction-dot faction-dot-${activeShip.faction}"></span>
            <strong>${esc(activeShip.name)}</strong>
            <span class="muted">${esc(spec.name)} · Hull ${activeShip.hull}/${activeShip.maxHull} · Shd ${activeShip.shields}/${activeShip.maxShields}</span>
          </div>
          <div class="order-badge">${esc(ORDERS[activeShip.order].name)}</div>
        </div>`;
    }

    // Visible Tabletop Dice Tray
    const diceHtml = st.lastRoll ? this.renderDiceTray(st.lastRoll) : '';

    // Compact tactical log (last 2 entries so left flank stays clear)
    const logHtml = st.log
      .slice(0, 2)
      .map(
        (entry) =>
          `<div class="log-line ${entry.highlight ? `log-${entry.highlight}` : ''}">
            <span class="log-turn">T${entry.turn}</span>
            <span>${esc(entry.text)}</span>
          </div>`,
      )
      .join('');

    this.root.innerHTML = `
      <header class="top-bar">
        <div class="score-block score-solaris">
          <span class="score-tag">SOLARIS</span>
          <span class="score-vp">${st.stats.solarisVp}<small>/${st.scenario.targetVp} VP</small></span>
          <span class="score-ships">${sAlive} ships</span>
        </div>

        <div class="turn-center">
          <div class="turn-kicker">TURN ${st.turn} / ${st.maxTurns} · ${esc(st.scenario.name.toUpperCase())}</div>
          <div class="turn-phase faction-text-${st.activeFaction}">${esc(phaseBanner)}</div>
        </div>

        <div class="score-block score-veylan">
          <span class="score-ships">${vAlive} ships</span>
          <span class="score-vp">${st.stats.veylanVp}<small>/${st.scenario.targetVp} VP</small></span>
          <span class="score-tag">VEYLAN</span>
        </div>

        <div class="top-tools">
          ${
            !st.attractMode
              ? `<button type="button" class="tool-btn ${this.ctrl.speedMult === 2 ? 'tool-active' : ''}" data-action="toggle-speed" title="Toggle Animation Speed">${this.ctrl.speedMult}×</button>`
              : ''
          }
          <button type="button" class="tool-btn tool-icon-btn" data-action="toggle-mute" title="Toggle Sound (M)" aria-label="${muted ? 'Unmute sound' : 'Mute sound'}">
            ${renderSpeakerSvg(muted)}
          </button>
          <button type="button" class="tool-btn" data-action="open-howto" title="Field Manual">Rules</button>
          <button type="button" class="tool-btn" data-action="back-title" title="Return to Title">Menu</button>
        </div>
      </header>

      <aside class="combat-feed" aria-live="polite">${logHtml}</aside>
      ${
        !st.attractMode
          ? `<div class="rules-legend" aria-hidden="true">CLOSE ≤285u: <strong>3+</strong> · STD: <strong>4+</strong> · LONG/COVER: <strong>5+</strong> · NAT 6: <strong>CRIT</strong> · SEALS: <strong>${st.playerSeals}</strong></div>`
          : ''
      }

      <div class="bottom-hud">
        ${diceHtml}
        ${guideHint ? `<div class="guide-ribbon">${esc(guideHint)}</div>` : ''}
        ${bottomDockHtml}
      </div>
    `;
  }

  private renderPlayerCommandDock(
    ship: Ship,
    subPhase: string,
    pendingOrder: CommandOrder,
  ): string {
    const st = this.ctrl.state!;
    const spec = SHIP_CLASSES[ship.classId];
    const readyShips = this.ctrl.getReadyShips(ship.faction).filter((s) => s.owner === 'player');

    const readyChips =
      subPhase === 'plot_move' && readyShips.length > 1
        ? `<div class="ship-switcher">${readyShips
            .map(
              (s) =>
                `<button type="button" class="ship-chip ${s.id === ship.id ? 'is-active' : ''}" data-action="select-ship" data-value="${s.id}">${esc(s.name.replace(/^(SCS|VRS)\s+/, ''))}</button>`,
            )
            .join('')}</div>`
        : '';

    let controlsHtml = '';
    if (subPhase === 'plot_move') {
      const orderBtns = (Object.keys(ORDERS) as CommandOrder[])
        .map((oid) => {
          const o = ORDERS[oid];
          const active = oid === pendingOrder;
          return `
          <button type="button" class="order-btn ${active ? 'is-selected' : ''}" data-action="set-order" data-value="${oid}" title="${esc(o.summary)}">
            <span class="order-key">${o.key}</span>
            <span class="order-name">${esc(o.short)}</span>
          </button>`;
        })
        .join('');
      controlsHtml = `
        <div class="orders-strip">${orderBtns}</div>
        <div class="order-summary">${esc(ORDERS[pendingOrder].summary)}</div>
      `;
    } else if (subPhase === 'fire_weapons') {
      const wBtns = spec.weapons
        .map((w) => {
          const ready = canFireWeapon(ship, w);
          const targets = ready ? getValidTargetsForWeapon(ship, w, st) : [];
          const cd = ship.cooldowns[w.id] ?? 0;
          const fired = ship.firedWeaponIds.includes(w.id);
          const isFilter = this.ctrl.hover.selectedWeaponId === w.id;
          const status = fired
            ? 'FIRED'
            : cd > 0
              ? `RELOAD ${cd}T`
              : targets.length > 0
                ? `${targets.length} IN ARC`
                : 'NO TARGET';
          return `
          <button type="button" class="weapon-btn ${isFilter ? 'is-selected' : ''} ${targets.length > 0 ? 'has-target' : ''}" data-action="select-weapon" data-value="${w.id}" ${targets.length === 0 ? 'disabled' : ''}>
            <span class="w-name">${esc(w.name)}</span>
            <span class="w-meta">${w.dice}d6 · ${esc(status)}</span>
          </button>`;
        })
        .join('');
      controlsHtml = `
        <div class="weapons-strip">
          ${wBtns}
          <button type="button" class="btn btn-primary btn-sm" data-action="fire-all">Fire All</button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="end-activation">Hold Fire</button>
        </div>
      `;
    }

    const critStr =
      ship.crits.length > 0
        ? `<span class="crit-pill">⚠ ${esc(ship.crits.map((c) => c.label.split(' (')[0]).join(', '))}</span>`
        : '';

    return `
      <div class="command-dock">
        <div class="dock-top">
          <div class="ship-id-block">
            <span class="faction-dot faction-dot-${ship.faction}"></span>
            <strong>${esc(ship.name)}</strong>
            <span class="muted">${esc(spec.name)}</span>
            <span class="stat-badge hull-badge">HULL ${ship.hull}/${ship.maxHull}</span>
            <span class="stat-badge shd-badge">SHD ${ship.shields}/${ship.maxShields}</span>
            ${critStr}
          </div>
          ${readyChips}
        </div>
        ${controlsHtml}
      </div>
    `;
  }

  private renderDiceTray(roll: DiceRollEvent): string {
    const isFresh = roll.id !== this.lastRollRenderedId;
    this.lastRollRenderedId = roll.id;
    const diceHtml = roll.dice
      .map((d, idx) => renderDieSvg(d.value, d.hit, d.crit, d.saved, idx))
      .join('');

    const outcomeParts: string[] = [];
    if (roll.totalShieldDmg > 0) outcomeParts.push(`−${roll.totalShieldDmg} SHD`);
    if (roll.totalHullDmg > 0) outcomeParts.push(`−${roll.totalHullDmg} HULL`);
    if (roll.critsTriggered.length > 0) outcomeParts.push(`CRIT!`);
    if (roll.destroyed) outcomeParts.push(`DESTROYED!`);
    if (outcomeParts.length === 0) outcomeParts.push('NO DAMAGE');

    const canReroll = this.ctrl.canRerollLastRoll();
    const seals = this.ctrl.state?.playerSeals ?? 0;
    const rerollBtn = canReroll
      ? `<button type="button" class="btn btn-primary btn-sm reroll-btn" data-action="use-seal-reroll" title="Spend 1 Admiral's Seal to reroll all missed dice">Reroll Misses (${seals})</button>`
      : '';

    return `
      <div class="dice-tray ${isFresh ? 'dice-fresh' : ''} dice-faction-${roll.faction}">
        <div class="dice-meta">
          <strong>${esc(roll.title)}</strong>
          <span>${esc(roll.subtitle)}</span>
        </div>
        <div class="dice-row">${diceHtml}</div>
        <div class="dice-outcome ${roll.destroyed ? 'outcome-kill' : roll.critsTriggered.length ? 'outcome-crit' : ''}">
          ${esc(outcomeParts.join(' · '))}
        </div>
        ${rerollBtn}
      </div>
    `;
  }

  private renderResultScreen(): void {
    const st = this.ctrl.state;
    if (!st) return;

    const winnerFac = st.winner === 'solaris' || st.winner === 'veylan' ? st.winner : null;
    const winnerName = !winnerFac ? 'Stalemate' : FACTIONS[winnerFac].name;
    const headline = st.attractMode
      ? !winnerFac
        ? 'MUTUAL STALEMATE'
        : `${FACTIONS[winnerFac].shortName} VICTORY`
      : !winnerFac
        ? 'SECTOR STALEMATE'
        : winnerFac === st.playerFaction
          ? 'VICTORY ACHIEVED'
          : 'FLEET DEFEATED';

    const subtitle = `${winnerName} — ${st.winReason} on Turn ${st.turn}`;

    this.root.innerHTML = `
      <div class="result-overlay">
        <div class="result-card ${st.winner ? `winner-${st.winner}` : ''}">
          <div class="result-kicker">AFTER-ACTION REPORT · ${esc(st.scenario.name.toUpperCase())}</div>
          <h1 class="result-title">${esc(headline)}</h1>
          <p class="result-subtitle">${esc(subtitle)}</p>

          <div class="aar-grid">
            <div class="aar-col aar-solaris">
              <h2>Solaris Compact</h2>
              <div class="aar-row"><span>Victory Points</span><strong>${st.stats.solarisVp}</strong></div>
              <div class="aar-row"><span>Enemy Ships Sunk</span><strong>${st.stats.solarisKills}</strong></div>
              <div class="aar-row"><span>Total Damage</span><strong>${st.stats.solarisDamage}</strong></div>
              <div class="aar-row"><span>Critical Strikes</span><strong>${st.stats.solarisCrits}</strong></div>
            </div>
            <div class="aar-col aar-veylan">
              <h2>Veylan Corsairs</h2>
              <div class="aar-row"><span>Victory Points</span><strong>${st.stats.veylanVp}</strong></div>
              <div class="aar-row"><span>Enemy Ships Sunk</span><strong>${st.stats.veylanKills}</strong></div>
              <div class="aar-row"><span>Total Damage</span><strong>${st.stats.veylanDamage}</strong></div>
              <div class="aar-row"><span>Critical Strikes</span><strong>${st.stats.veylanCrits}</strong></div>
            </div>
          </div>

          <div class="aar-footnote">Total d6 rolled on the war table: <strong>${st.stats.totalDiceRolled}</strong></div>

          ${
            st.attractMode
              ? `<div class="attract-loop-note">Next AI exhibition engagement launching shortly…</div>`
              : `<div class="result-actions">
                  <button type="button" class="btn btn-primary btn-lg" data-action="rematch">Rematch</button>
                  <button type="button" class="btn btn-secondary" data-action="back-title">Change Fleet / Chart</button>
                </div>`
          }
        </div>
      </div>
    `;
  }
}
