import './style.css';
import { chooseAiOrder, chooseAiShip, chooseAiShot, planAiMovement } from './ai.ts';
import { type BeamEffect, renderBoard } from './board.ts';
import { canWeaponTarget } from './combat.ts';
import { GameEngine } from './engine.ts';
import { FLEETS_DATA } from './fleetData.ts';
import { type BattleHudRefs, mountBattleHud } from './hud.ts';
import type { Faction, RollEvent, SpecialOrder, VoidWarSnapshot } from './types.ts';
import {
  renderDiceTray,
  renderFactionSelect,
  renderResultScreen,
  renderShipInspector,
  type UiCallbacks,
} from './ui.ts';

declare global {
  interface Window {
    readonly __voidwar?: VoidWarSnapshot;
  }
}

const params = new URLSearchParams(window.location.search);
const initialSeed = params.get('seed') ?? 'void-war-1';
const fastMode = params.get('fast') === '1' || params.get('fast') === 'true';

const engine = new GameEngine(initialSeed);
const rootEl = document.getElementById('app');
if (!rootEl) {
  throw new Error('Missing #app root element');
}
const appRoot: HTMLElement = rootEl;

let chosenFaction: Faction | null = null;
let busy = false;
let diceRolling = false;
let selectedWeaponId: string | null = null;
let selectedTargetId: string | null = null;
let activeBeam: BeamEffect | null = null;
let aiRunToken = 0;

let hud: BattleHudRefs | null = null;

Object.defineProperty(window, '__voidwar', {
  configurable: true,
  enumerable: true,
  get: () => engine.getSnapshot(busy, fastMode, selectedTargetId),
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function animateRolls(events: RollEvent[], beam: BeamEffect | null = null): Promise<void> {
  if (events.length === 0) return;
  const prevBusy = busy;
  busy = true;
  diceRolling = true;
  activeBeam = beam;
  render();
  await delay(fastMode ? 25 : 320);
  diceRolling = false;
  activeBeam = null;
  busy = prevBusy;
  render();
}

function syncWeaponAndTargetSelection(): void {
  const ship = engine.getActiveShip();
  if (!ship || !engine.activation) {
    selectedWeaponId = null;
    selectedTargetId = null;
    return;
  }
  if (selectedTargetId) {
    const currentTarget = engine.getShip(selectedTargetId);
    if (!currentTarget || currentTarget.destroyed || currentTarget.faction === ship.faction) {
      selectedTargetId = null;
    }
  }
  if (!selectedWeaponId || !ship.weapons.some((w) => w.id === selectedWeaponId)) {
    selectedWeaponId = ship.weapons[0]?.id ?? null;
  }
}

function getWeaponsForSelectedTarget(): string[] {
  const ship = engine.getActiveShip();
  const act = engine.activation;
  if (!ship || !act || !selectedTargetId || !engine.canActiveShipFire()) return [];
  const target = engine.getShip(selectedTargetId);
  if (!target || target.destroyed || target.faction === ship.faction) return [];
  return ship.weapons.filter((w) => canWeaponTarget(ship, w, target, act)).map((w) => w.id);
}

async function runAiLoop(): Promise<void> {
  const token = ++aiRunToken;
  while (
    token === aiRunToken &&
    engine.screen === 'battle' &&
    engine.playerFaction !== null &&
    engine.activeSide !== engine.playerFaction
  ) {
    busy = true;
    render();

    const aiShip = chooseAiShip(engine);
    if (!aiShip) break;
    engine.pickShip(aiShip.id);
    render();
    await delay(fastMode ? 5 : 140);
    if (token !== aiRunToken) return;

    const order = chooseAiOrder(engine, aiShip);
    if (order && engine.canAttemptOrder()) {
      const ordRes = engine.attemptOrder(order);
      await animateRolls(ordRes.rollEvents);
      if (token !== aiRunToken) return;
    }

    const movePlan = planAiMovement(engine);
    for (const step of movePlan) {
      if (token !== aiRunToken) return;
      if (step.type === 'move') {
        engine.moveForward();
      } else {
        engine.turnShip(step.direction);
      }
      render();
      await delay(fastMode ? 2 : 70);
    }

    let shot = chooseAiShot(engine);
    while (shot && engine.screen === 'battle') {
      if (token !== aiRunToken) return;
      const shooter = engine.getActiveShip();
      const target = engine.getShip(shot.targetId);
      const weapon = shooter?.weapons.find((w) => w.id === shot!.weaponId);
      const res = engine.fireWeapon(shot.weaponId, shot.targetId);
      const beam: BeamEffect | null =
        shooter && target && weapon
          ? {
              fromX: shooter.x,
              fromY: shooter.y,
              toX: target.x,
              toY: target.y,
              kind: weapon.type,
            }
          : null;
      await animateRolls(res.rollEvents, beam);
      if (token !== aiRunToken) return;
      if (engine.screen !== 'battle') break;
      shot = chooseAiShot(engine);
    }

    if (engine.screen === 'battle') {
      const endRes = engine.endActivation();
      if (endRes.rollEvents.length > 0) {
        await animateRolls(endRes.rollEvents);
      }
      if (token !== aiRunToken) return;
    }
  }

  if (token === aiRunToken) {
    busy = false;
    syncWeaponAndTargetSelection();
    render();
  }
}

function handleShipClick(shipId: string): void {
  if (busy || engine.screen !== 'battle' || engine.activeSide !== engine.playerFaction) return;
  const ship = engine.getShip(shipId);
  if (!ship || ship.destroyed) return;

  if (engine.phase === 'pick' && ship.faction === engine.playerFaction && !ship.activated) {
    if (engine.pickShip(shipId)) {
      syncWeaponAndTargetSelection();
      render();
    }
    return;
  }

  if (ship.faction !== engine.playerFaction && engine.activation) {
    selectedTargetId = shipId;
    syncWeaponAndTargetSelection();
    render();
  }
}

const cb: UiCallbacks = {
  onChooseFaction(faction: Faction) {
    chosenFaction = faction;
    render();
  },
  onStartBattle() {
    if (!chosenFaction) return;
    hud = null;
    const initEvents = engine.startBattle(chosenFaction);
    void (async () => {
      await animateRolls(initEvents);
      if (engine.activeSide !== engine.playerFaction) {
        await runAiLoop();
      }
    })();
  },
  onMoveForward() {
    if (busy || engine.activeSide !== engine.playerFaction) return;
    if (engine.moveForward()) {
      syncWeaponAndTargetSelection();
      render();
    }
  },
  onTurnLeft() {
    if (busy || engine.activeSide !== engine.playerFaction) return;
    if (engine.turnShip('port')) {
      syncWeaponAndTargetSelection();
      render();
    }
  },
  onTurnRight() {
    if (busy || engine.activeSide !== engine.playerFaction) return;
    if (engine.turnShip('starboard')) {
      syncWeaponAndTargetSelection();
      render();
    }
  },
  onFire() {
    if (busy || engine.activeSide !== engine.playerFaction) return;
    const active = engine.getActiveShip();
    if (!active || !selectedTargetId || !engine.canActiveShipFire()) return;
    const weaponIds = getWeaponsForSelectedTarget();
    if (weaponIds.length === 0) return;
    const target = engine.getShip(selectedTargetId);
    if (!target || target.destroyed) return;
    const allRollEvents: RollEvent[] = [];
    let lastBeam: BeamEffect | null = null;
    for (const weaponId of weaponIds) {
      if (target.destroyed || engine.screen !== 'battle') break;
      const weapon = active.weapons.find((w) => w.id === weaponId);
      const res = engine.fireWeapon(weaponId, target.id);
      if (res.ok) {
        allRollEvents.push(...res.rollEvents);
        if (weapon) {
          lastBeam = {
            fromX: active.x,
            fromY: active.y,
            toX: target.x,
            toY: target.y,
            kind: weapon.type,
          };
        }
      }
    }
    if (allRollEvents.length === 0) return;
    void (async () => {
      await animateRolls(allRollEvents, lastBeam);
      syncWeaponAndTargetSelection();
      render();
    })();
  },
  onEndActivation() {
    if (busy || engine.activeSide !== engine.playerFaction) return;
    if (engine.phase !== 'move' && engine.phase !== 'shoot') return;
    const res = engine.endActivation();
    if (!res.ok) return;
    selectedWeaponId = null;
    selectedTargetId = null;
    void (async () => {
      if (res.rollEvents.length > 0) {
        await animateRolls(res.rollEvents);
      } else {
        render();
      }
      if (engine.screen === 'battle' && engine.activeSide !== engine.playerFaction) {
        await runAiLoop();
      }
    })();
  },
  onAttemptOrder(order: SpecialOrder) {
    if (busy || engine.activeSide !== engine.playerFaction) return;
    const res = engine.attemptOrder(order);
    if (!res.ok) return;
    void (async () => {
      await animateRolls(res.rollEvents);
      syncWeaponAndTargetSelection();
      render();
    })();
  },
  onSelectWeapon(weaponId: string) {
    selectedWeaponId = weaponId;
    syncWeaponAndTargetSelection();
    render();
  },
  onRestart() {
    aiRunToken += 1;
    busy = false;
    diceRolling = false;
    activeBeam = null;
    hud = null;
    chosenFaction = null;
    selectedWeaponId = null;
    selectedTargetId = null;
    engine.reset(initialSeed);
    render();
  },
};

function render(): void {
  if (engine.screen === 'select') {
    hud = null;
    renderFactionSelect(appRoot, chosenFaction, engine.seed, cb);
    return;
  }
  if (engine.screen === 'result') {
    hud = null;
    renderResultScreen(appRoot, engine, cb);
    return;
  }
  if (!hud) {
    hud = mountBattleHud(appRoot, cb);
  }

  hud.turnCounterEl.textContent = `Turn ${engine.turn} / ${FLEETS_DATA.turnLimit}`;
  const sideLabel = engine.activeSide === 'imperial' ? 'Imperial' : 'Traitor';
  const phaseMap: Record<string, string> = {
    pick: 'Pick Ship',
    move: 'Move',
    shoot: 'Shoot',
    'end-phase': 'End Phase',
  };
  hud.phaseIndicatorEl.textContent = `${sideLabel} · ${phaseMap[engine.phase] ?? engine.phase}`;

  const isPlayerTurn = !busy && engine.activeSide === engine.playerFaction;
  hud.cmdMoveBtn.disabled = !(isPlayerTurn && engine.canActiveShipMoveForward());
  hud.cmdLeftBtn.disabled = !(isPlayerTurn && engine.canActiveShipTurn());
  hud.cmdRightBtn.disabled = !(isPlayerTurn && engine.canActiveShipTurn());
  hud.cmdFireBtn.disabled = !(isPlayerTurn && getWeaponsForSelectedTarget().length > 0);
  hud.cmdEndBtn.disabled = !(isPlayerTurn && (engine.phase === 'move' || engine.phase === 'shoot'));
  const canOrder = isPlayerTurn && engine.canAttemptOrder();
  for (const ob of hud.orderBtns) {
    ob.btn.disabled = !canOrder;
  }

  renderBoard(hud.boardWrapEl, {
    engine,
    selectedTargetId,
    selectedWeaponId,
    beam: activeBeam,
    onShipClick: handleShipClick,
  });
  renderShipInspector(
    hud.inspectorEl,
    engine,
    engine.getActiveShip(),
    selectedWeaponId,
    selectedTargetId,
    cb,
  );
  renderDiceTray(hud.diceTrayEl, engine.lastRollEvents, diceRolling);
  hud.logEl.replaceChildren(
    ...engine.logEntries
      .slice(-24)
      .reverse()
      .map((e) => {
        const row = document.createElement('div');
        row.className = 'log-line';
        row.setAttribute('data-testid', 'log-entry');
        row.textContent = `[T${e.turn}] ${e.text}`;
        return row;
      }),
  );
}

window.addEventListener('keydown', (ev) => {
  if (busy || engine.screen !== 'battle' || engine.activeSide !== engine.playerFaction) return;
  const activeTag = document.activeElement?.tagName.toLowerCase();
  if (activeTag === 'button' || activeTag === 'input') return;
  if (ev.key === 'Enter' || ev.key === ' ') {
    if (engine.phase === 'move' || engine.phase === 'shoot') {
      ev.preventDefault();
      cb.onEndActivation();
    }
  } else if (ev.key === 'ArrowUp' || ev.key === 'w' || ev.key === 'W') {
    ev.preventDefault();
    cb.onMoveForward();
  } else if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'A') {
    ev.preventDefault();
    cb.onTurnLeft();
  } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'D') {
    ev.preventDefault();
    cb.onTurnRight();
  } else if (ev.key === 'f' || ev.key === 'F') {
    ev.preventDefault();
    cb.onFire();
  }
});

render();
