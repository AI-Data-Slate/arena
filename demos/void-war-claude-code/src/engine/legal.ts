// Legality checks for every player/AI action, each with a human-readable reason when illegal.
import { weaponsAt } from './combat';
import { onBoard, stepFrom } from './geometry';
import { moveLimits, type MoveLimits } from './stats';
import type { Activation, GameState, OrderKind, Ship } from './types';

export type Check = { ok: true } | { ok: false; reason: string };
const OK: Check = { ok: true };
const no = (reason: string): Check => ({ ok: false, reason });

export function shipById(s: GameState, id: string): Ship | undefined {
  return s.ships.find((x) => x.id === id);
}

export function activeShip(s: GameState): Ship | null {
  return s.activation ? (shipById(s, s.activation.shipId) ?? null) : null;
}

export function limits(s: GameState): MoveLimits | null {
  const ship = activeShip(s);
  return ship && s.activation ? moveLimits(ship, s.activation) : null;
}

export function stepOnBoard(ship: Ship): boolean {
  const p = stepFrom(ship.x, ship.y, ship.heading);
  return onBoard(p.x, p.y);
}

/** RULES 4.1-4.2: minimum move reached, or waived because the board edge blocks the next step. */
export function minMoveMet(s: GameState): boolean {
  const ship = activeShip(s);
  const lim = limits(s);
  if (!ship || !lim || !s.activation) return false;
  return s.activation.moved >= lim.minMove || !stepOnBoard(ship);
}

function activeCheck(s: GameState): { ship: Ship; act: Activation; lim: MoveLimits } | Check {
  if (s.result) return no('The battle is over.');
  const ship = activeShip(s);
  const lim = limits(s);
  if (!ship || !s.activation || !lim) return no('No ship is active.');
  return { ship, act: s.activation, lim };
}

function isCheck(x: unknown): x is Check {
  return typeof x === 'object' && x !== null && 'ok' in x;
}

export function canActivate(s: GameState, shipId: string): Check {
  if (s.result) return no('The battle is over.');
  if (s.phase !== 'pick') return no('A ship is already active.');
  const ship = shipById(s, shipId);
  if (!ship || ship.destroyed) return no('That ship is destroyed.');
  if (ship.faction !== s.activeSide) return no('Not that side’s activation.');
  if (ship.activated) return no('That ship has already activated this turn.');
  return OK;
}

export function canForward(s: GameState): Check {
  const a = activeCheck(s);
  if (isCheck(a)) return a;
  if (a.act.fired) return no('Ships cannot move after firing.');
  if (a.act.moved >= a.lim.maxMove) return no(`Full speed reached (${a.lim.maxMove}).`);
  if (!stepOnBoard(a.ship)) return no('The board edge blocks the way.');
  return OK;
}

export function canTurn(s: GameState): Check {
  const a = activeCheck(s);
  if (isCheck(a)) return a;
  if (a.act.fired) return no('Ships cannot turn after firing.');
  if (a.act.order === 'all-ahead-full') return no('All Ahead Full: no turns allowed.');
  if (a.act.order === 'lock-on') return no('Lock On: no turns allowed.');
  if (a.act.turnsMade >= a.lim.turnsAllowed)
    return no(`Turn limit reached (${a.lim.turnsAllowed}).`);
  if (a.act.sinceTurn < a.lim.turnDistance)
    return no(`Move ${a.lim.turnDistance - a.act.sinceTurn} more straight before turning.`);
  return OK;
}

export function canOrder(s: GameState, _kind?: OrderKind): Check {
  const a = activeCheck(s);
  if (isCheck(a)) return a;
  if (a.act.orderAttempted) return no('Only one order per activation.');
  if (a.act.moved > 0 || a.act.turnsMade > 0) return no('Orders must be given before moving.');
  if (a.act.fired) return no('Already fired.');
  return OK;
}

export function canFireAt(s: GameState, targetId: string | null): Check {
  const a = activeCheck(s);
  if (isCheck(a)) return a;
  if (a.act.order === 'brace') return no('Braced ships cannot fire.');
  if (!targetId) return no('Select an enemy ship as the target.');
  const target = shipById(s, targetId);
  if (!target || target.destroyed) return no('Target is destroyed.');
  if (!minMoveMet(s)) return no(`Move at least ${a.lim.minMove} before firing.`);
  if (weaponsAt(a.ship, target, a.act).length === 0)
    return no('No unfired weapon has the target in arc and range.');
  return OK;
}

export function canEnd(s: GameState): Check {
  const a = activeCheck(s);
  return isCheck(a) ? a : OK;
}
