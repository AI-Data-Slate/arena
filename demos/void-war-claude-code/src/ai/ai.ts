// Heuristic AI. Deterministic: it never rolls dice and breaks ties by fleet order, so a seed
// and the player's inputs fully determine the game (CONTRACT 1).
import { fleetOf } from '../engine/data';
import { activeShip } from '../engine/legal';
import {
  baseSpeed,
  cls,
  currentLeadership,
  isCrippled,
  leadershipChance,
  moveLimits,
} from '../engine/stats';
import type { Activation, GameState, OrderKind, Ship } from '../engine/types';
import { bestShots, positionValue, type ShotChoice } from './evaluate';
import { enumerateMoves, type MoveAction } from './plan';

export interface MovePlanResult {
  actions: MoveAction[];
  value: number;
}

function blankActivation(ship: Ship, order: OrderKind | null, speedBonus: number): Activation {
  return {
    shipId: ship.id,
    moved: 0,
    sinceTurn: 0,
    turnsMade: 0,
    orderAttempted: order !== null,
    order,
    speedBonus,
    fired: false,
    firedWeapons: [],
  };
}

/** Best move for `ship` under an order hypothesis; value = expected shots + position. */
export function bestMove(
  s: GameState,
  ship: Ship,
  order: OrderKind | null,
  speedBonus = 0,
  act?: Activation,
): MovePlanResult {
  const a = act ?? blankActivation(ship, order, speedBonus);
  const lim = moveLimits(ship, a);
  const options = enumerateMoves(ship, lim, {
    moved: a.moved,
    since: a.sinceTurn,
    turns: a.turnsMade,
  });
  let best: MovePlanResult = { actions: [], value: -Infinity };
  for (const o of options) {
    const ghost: Ship = { ...ship, x: o.x, y: o.y, heading: o.heading };
    const shots = bestShots(s, ghost, order, a.firedWeapons);
    let value = shots.reduce((acc, sh) => acc + sh.value, 0) + positionValue(s, ghost);
    value -= o.actions.length * 0.01; // prefer simpler manoeuvres on ties
    if (value > best.value + 1e-9) best = { actions: o.actions, value };
  }
  return best;
}

/** Defensive value of bracing: only worth it for a damaged ship within enemy reach. */
function braceBonus(s: GameState, ship: Ship): number {
  const threatened = s.ships.some(
    (e) =>
      e.faction !== ship.faction && !e.destroyed && Math.hypot(e.x - ship.x, e.y - ship.y) < 30,
  );
  if (!threatened) return 0;
  const flagship = fleetOf(ship.faction).flagship === ship.id;
  let bonus = isCrippled(ship) ? 35 : 0;
  if (flagship && ship.hits <= Math.ceil(ship.maxHits * 0.6)) bonus += 45;
  if (flagship && isCrippled(ship)) bonus += 40;
  return bonus;
}

/** Choose which unactivated unit to activate: the one with the best plan right now. */
export function chooseUnit(s: GameState): string {
  const side = s.activeSide;
  const candidates = s.ships.filter((x) => x.faction === side && !x.destroyed && !x.activated);
  let bestId = candidates[0].id;
  let bestValue = -Infinity;
  for (const ship of candidates) {
    const v = bestMove(s, ship, null).value + cls(ship).points * 0.001;
    if (v > bestValue + 1e-9) {
      bestValue = v;
      bestId = ship.id;
    }
  }
  return bestId;
}

/** Pick the special order with the best expected value (a failed order costs nothing). */
export function chooseOrder(s: GameState): OrderKind | null {
  const ship = activeShip(s);
  if (!ship) return null;
  const p = leadershipChance(currentLeadership(ship));
  const base = bestMove(s, ship, null).value;
  const hypotheses: { order: OrderKind; value: number }[] = [
    { order: 'lock-on', value: bestMove(s, ship, 'lock-on').value },
    { order: 'come-to-new-heading', value: bestMove(s, ship, 'come-to-new-heading').value },
    { order: 'all-ahead-full', value: bestMove(s, ship, 'all-ahead-full', 3).value },
    { order: 'brace', value: bestMove(s, ship, 'brace').value + braceBonus(s, ship) },
  ];
  let choice: OrderKind | null = null;
  let bestEv = base + 1; // require a real gain
  for (const h of hypotheses) {
    const ev = p * h.value + (1 - p) * base;
    if (ev > bestEv + 1e-9) {
      bestEv = ev;
      choice = h.order;
    }
  }
  if (choice === 'all-ahead-full' && baseSpeed(ship) <= 1) return null;
  return choice;
}

/** Movement for the current activation, honouring the order actually in effect. */
export function chooseMoves(s: GameState): MoveAction[] {
  const ship = activeShip(s);
  const act = s.activation;
  if (!ship || !act) return [];
  return bestMove(s, ship, act.order, act.speedBonus, act).actions;
}

/** Next group of weapons to fire, or null when nothing more can or should fire. */
export function chooseShot(s: GameState): ShotChoice | null {
  const ship = activeShip(s);
  const act = s.activation;
  if (!ship || !act || ship.destroyed) return null;
  const plan = bestShots(s, ship, act.order, act.firedWeapons);
  return plan.length ? plan[0] : null;
}
