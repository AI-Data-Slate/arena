import { getShipClass } from './fleets.ts';
import { rotateHeading, stepPosition } from './geometry.ts';
import type { Faction, FleetsData, GameState, OrderType, ShipState } from './types.ts';

export function otherFaction(faction: Faction): Faction {
  return faction === 'imperial' ? 'traitor' : 'imperial';
}

export function createShipState(
  unit: FleetsData['fleets'][number]['units'][number],
  flagshipId: string,
): ShipState {
  const cls = getShipClass(unit.classId);
  return {
    id: unit.id,
    classId: unit.classId,
    name: unit.name,
    faction: cls.faction,
    kind: cls.kind,
    shipClass: cls.class,
    isFlagship: unit.id === flagshipId,
    points: cls.points,
    x: unit.x,
    y: unit.y,
    heading: unit.heading,
    hits: cls.hits,
    maxHits: cls.hits,
    blastMarkers: 0,
    destroyed: false,
    hulk: false,
    activated: false,
    moved: 0,
    movedSinceTurn: 0,
    turnsMade: 0,
    orderAttempted: false,
    activeOrder: null,
    speedBonus: 0,
    speedBeforeBonus: null,
    braced: false,
    firedWeapons: [],
    disabledWeapons: [],
    criticals: [],
  };
}

export function createInitialState(
  fleetsData: FleetsData,
  seed: string,
  playerFaction: Faction | null,
): GameState {
  const imperial = fleetsData.fleets.find((f) => f.faction === 'imperial');
  const traitor = fleetsData.fleets.find((f) => f.faction === 'traitor');
  if (!imperial || !traitor) {
    throw new Error('Both imperial and traitor fleets must exist in fleets.json');
  }
  const ships: ShipState[] = [
    ...imperial.units.map((u) => createShipState(u, imperial.flagship)),
    ...traitor.units.map((u) => createShipState(u, traitor.flagship)),
  ];

  return {
    seed,
    boardWidth: fleetsData.board.width,
    boardHeight: fleetsData.board.height,
    turnLimit: fleetsData.turnLimit,
    screen: playerFaction ? 'battle' : 'select',
    playerFaction,
    aiFaction: playerFaction ? otherFaction(playerFaction) : null,
    turn: playerFaction ? 1 : 0,
    initiative: null,
    activeSide: null,
    activeShipId: null,
    phase: playerFaction ? 'pick' : null,
    targetId: null,
    busy: false,
    ships,
    rolls: 0,
    log: [],
    result: null,
    endReason: null,
    score: null,
  };
}

export function getShip(state: GameState, id: string | null): ShipState | undefined {
  if (!id) return undefined;
  return state.ships.find((s) => s.id === id);
}

export function getActiveShip(state: GameState): ShipState | undefined {
  return getShip(state, state.activeShipId);
}

export function isCrippled(ship: ShipState): boolean {
  if (ship.kind !== 'capital') return false;
  return ship.hits <= Math.floor(ship.maxHits / 2);
}

export function countCriticals(ship: ShipState, type: ShipState['criticals'][number]): number {
  let n = 0;
  for (const c of ship.criticals) {
    if (c === type) n += 1;
  }
  return n;
}

/** Speed before All Ahead Full d6 bonus (RULES 4.4). */
export function getBaseSpeed(ship: ShipState): number {
  const cls = getShipClass(ship.classId);
  const enginesCrits = countCriticals(ship, 'engines');
  let speed = Math.max(1, cls.speed - 2 * enginesCrits);
  if (isCrippled(ship)) {
    speed = Math.max(1, Math.floor(speed / 2));
  }
  return speed;
}

/** Maximum movement distance for the ship's current activation (RULES 4.4, 5). */
export function getCurrentSpeed(ship: ShipState): number {
  const base = getBaseSpeed(ship);
  if (ship.activeOrder === 'all-ahead-full') {
    return base + ship.speedBonus;
  }
  return base;
}

/** Minimum mandatory straight movement (RULES 4.1, 5). */
export function getMinMove(ship: ShipState): number {
  if (ship.activeOrder === 'all-ahead-full') {
    return ship.speedBeforeBonus ?? getBaseSpeed(ship);
  }
  return Math.floor(getBaseSpeed(ship) / 2);
}

/** Current Leadership with crippled and Bridge critical modifiers (RULES 5). */
export function getCurrentLeadership(ship: ShipState): number {
  const cls = getShipClass(ship.classId);
  const crippledMod = isCrippled(ship) ? 1 : 0;
  const bridgeMod = 2 * countCriticals(ship, 'bridge');
  return Math.max(2, cls.leadership - crippledMod - bridgeMod);
}

export function getMaxTurns(ship: ShipState): number {
  if (ship.activeOrder === 'all-ahead-full' || ship.activeOrder === 'lock-on') {
    return 0;
  }
  const cls = getShipClass(ship.classId);
  return cls.turns + (ship.activeOrder === 'come-to-new-heading' ? 1 : 0);
}

export function getEffectiveTurnDistance(ship: ShipState): number {
  if (ship.activeOrder === 'come-to-new-heading') return 0;
  return getShipClass(ship.classId).turnDistance;
}

export function hasMetMinMove(state: GameState, ship: ShipState): boolean {
  if (ship.moved >= getMinMove(ship)) return true;
  const next = stepPosition(ship.x, ship.y, ship.heading, state.boardWidth, state.boardHeight);
  return !next.onBoard;
}

export function canStepForward(state: GameState, ship: ShipState): boolean {
  if (ship.destroyed || ship.activated) return false;
  if (state.activeShipId !== ship.id || state.phase !== 'move') return false;
  if (ship.firedWeapons.length > 0) return false;
  if (ship.moved >= getCurrentSpeed(ship)) return false;
  const next = stepPosition(ship.x, ship.y, ship.heading, state.boardWidth, state.boardHeight);
  return next.onBoard;
}

export function canTurnShip(state: GameState, ship: ShipState): boolean {
  if (ship.destroyed || ship.activated) return false;
  if (state.activeShipId !== ship.id || state.phase !== 'move') return false;
  if (ship.firedWeapons.length > 0) return false;
  if (ship.turnsMade >= getMaxTurns(ship)) return false;
  return ship.movedSinceTurn >= getEffectiveTurnDistance(ship);
}

export function canAttemptOrder(state: GameState, ship: ShipState): boolean {
  if (ship.destroyed || ship.activated) return false;
  if (state.activeShipId !== ship.id || state.phase !== 'move') return false;
  return (
    ship.moved === 0 &&
    ship.turnsMade === 0 &&
    !ship.orderAttempted &&
    ship.firedWeapons.length === 0
  );
}

export function activateShip(state: GameState, shipId: string): boolean {
  const ship = getShip(state, shipId);
  if (!ship || ship.destroyed || ship.activated) return false;
  if (state.phase !== 'pick' || ship.faction !== state.activeSide) return false;

  ship.moved = 0;
  ship.movedSinceTurn = 0;
  ship.turnsMade = 0;
  ship.orderAttempted = false;
  ship.activeOrder = null;
  ship.speedBonus = 0;
  ship.speedBeforeBonus = null;
  ship.braced = false; // Brace lasts until the start of the unit's next activation (RULES 5).
  ship.firedWeapons = [];

  state.activeShipId = ship.id;
  state.phase = 'move';
  state.targetId = null;
  return true;
}

export function applyOrderTest(
  state: GameState,
  shipId: string,
  order: OrderType,
  dice2d6: [number, number],
): { succeeded: boolean; total: number; leadership: number; needsSpeedBonus: boolean } {
  const ship = getShip(state, shipId);
  if (!ship || !canAttemptOrder(state, ship)) {
    throw new Error(`Ship ${shipId} cannot attempt order ${order}`);
  }
  const leadership = getCurrentLeadership(ship);
  const total = dice2d6[0] + dice2d6[1];
  const succeeded = total <= leadership;
  ship.orderAttempted = true;
  if (succeeded) {
    ship.activeOrder = order;
    if (order === 'brace') {
      ship.braced = true;
    } else if (order === 'all-ahead-full') {
      ship.speedBeforeBonus = getBaseSpeed(ship);
    }
  }
  return {
    succeeded,
    total,
    leadership,
    needsSpeedBonus: succeeded && order === 'all-ahead-full',
  };
}

export function applyAllAheadFullBonus(state: GameState, shipId: string, bonusD6: number): void {
  const ship = getShip(state, shipId);
  if (!ship || ship.activeOrder !== 'all-ahead-full') {
    throw new Error(`Ship ${shipId} is not under All Ahead Full`);
  }
  ship.speedBonus = bonusD6;
}

export function stepForward(state: GameState, shipId: string): boolean {
  const ship = getShip(state, shipId);
  if (!ship || !canStepForward(state, ship)) return false;
  const next = stepPosition(ship.x, ship.y, ship.heading, state.boardWidth, state.boardHeight);
  if (!next.onBoard) return false;
  ship.x = next.x;
  ship.y = next.y;
  ship.moved += 1;
  ship.movedSinceTurn += 1;
  return true;
}

export function turnShip(state: GameState, shipId: string, dir: 'port' | 'starboard'): boolean {
  const ship = getShip(state, shipId);
  if (!ship || !canTurnShip(state, ship)) return false;
  ship.heading = rotateHeading(ship.heading, dir);
  ship.turnsMade += 1;
  ship.movedSinceTurn = 0;
  return true;
}

/** Auto-complete mandatory minimum move if the unit has not fired yet (RULES 4.2). */
export function completeMinimumMove(state: GameState, shipId: string): number {
  const ship = getShip(state, shipId);
  if (!ship || ship.firedWeapons.length > 0) return 0;
  let steps = 0;
  while (!hasMetMinMove(state, ship)) {
    if (!stepForward(state, ship.id)) break;
    steps += 1;
  }
  return steps;
}

export function finalizeActivation(state: GameState): void {
  const ship = getActiveShip(state);
  if (ship) {
    ship.activated = true;
    ship.moved = 0;
    ship.movedSinceTurn = 0;
    ship.turnsMade = 0;
    ship.activeOrder = null;
    ship.speedBonus = 0;
    ship.speedBeforeBonus = null;
  }
  state.activeShipId = null;
  state.targetId = null;
  if (state.activeSide) {
    state.activeSide = otherFaction(state.activeSide);
  }
}

export function getUnactivatedUnits(state: GameState, faction: Faction): ShipState[] {
  return state.ships.filter((s) => s.faction === faction && !s.destroyed && !s.activated);
}

export function getAliveUnits(state: GameState, faction: Faction): ShipState[] {
  return state.ships.filter((s) => s.faction === faction && !s.destroyed);
}
