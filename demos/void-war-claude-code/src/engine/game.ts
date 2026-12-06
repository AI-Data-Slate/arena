// Game flow: setup, initiative, activations, movement, orders and the end phase (RULES 2-5, 7.3-7.4).
// Every action mutates the given state and returns the events it produced, in order.
import { Ctx } from './context';
import { classOf, fleetOf, TURN_LIMIT } from './data';
import { CRIT_NAMES, loseHit } from './damage';
import { stepFrom, turnHeading } from './geometry';
import {
  activeShip,
  canActivate,
  canEnd,
  canForward,
  canOrder,
  canTurn,
  minMoveMet,
  stepOnBoard,
} from './legal';
import { hashSeed } from './rng';
import { baseSpeed, currentLeadership } from './stats';
import { fireAt } from './shooting';
import { immediateResult, scoreResult, victoryPoints } from './victory';
import type { Faction, GameEvent, GameState, OrderKind, Ship } from './types';
import { OTHER } from './types';

export const ORDER_NAMES: Record<OrderKind, string> = {
  'all-ahead-full': 'All Ahead Full',
  'come-to-new-heading': 'Come to New Heading',
  'lock-on': 'Lock On',
  brace: 'Brace for Impact',
};

export function newGame(seed: string): GameState {
  const ships: Ship[] = [];
  for (const faction of ['imperial', 'traitor'] as const) {
    for (const u of fleetOf(faction).units) {
      const c = classOf(u.classId);
      ships.push({
        id: u.id,
        classId: u.classId,
        name: u.name,
        faction,
        x: u.x,
        y: u.y,
        heading: u.heading,
        hits: c.hits,
        maxHits: c.hits,
        blastMarkers: 0,
        destroyed: false,
        fate: null,
        activated: false,
        braced: false,
        criticals: [],
      });
    }
  }
  return {
    seed,
    rng: hashSeed(seed),
    rolls: 0,
    turn: 0,
    initiative: null,
    activeSide: null,
    phase: 'end-phase',
    activation: null,
    ships,
    log: [],
    result: null,
    resultReason: null,
    score: null,
  };
}

function cap(f: Faction): string {
  return f === 'imperial' ? 'Imperial' : 'Traitor';
}

/** Start the next turn: reset activations and roll initiative, re-rolling ties (RULES 3.1). */
function startTurn(ctx: Ctx): void {
  const s = ctx.s;
  s.turn += 1;
  for (const sh of s.ships) sh.activated = false;
  ctx.log(`══ Turn ${s.turn} of ${TURN_LIMIT} ══`, 'turn');
  ctx.emit({ type: 'turn' });
  for (;;) {
    const [imp, tra] = ctx.roll(2, 'initiative', 'Initiative: Imperial vs Traitor');
    if (imp === tra) {
      ctx.log(`Initiative tied ${imp}-${tra}: re-roll.`, 'roll');
      continue;
    }
    s.initiative = imp > tra ? 'imperial' : 'traitor';
    ctx.log(
      `Initiative: Imperial ${imp}, Traitor ${tra}. ${cap(s.initiative)} side moves first.`,
      'roll',
    );
    break;
  }
  s.activeSide = s.initiative;
  s.phase = 'pick';
}

export function beginBattle(s: GameState): GameEvent[] {
  const ctx = new Ctx(s);
  ctx.log('Battle stations. The fleets close across the void.', 'turn');
  startTurn(ctx);
  return ctx.events;
}

export function activate(s: GameState, shipId: string): GameEvent[] {
  const chk = canActivate(s, shipId);
  if (!chk.ok) throw new Error(chk.reason);
  const ctx = new Ctx(s);
  const ship = ctx.ship(shipId);
  ship.braced = false; // Brace lasts until the start of the unit's next activation.
  s.activation = {
    shipId,
    moved: 0,
    sinceTurn: 0,
    turnsMade: 0,
    orderAttempted: false,
    order: null,
    speedBonus: 0,
    fired: false,
    firedWeapons: [],
  };
  s.phase = 'move';
  ctx.log(`${cap(ship.faction)}: ${ship.name} activates.`, 'info');
  return ctx.events;
}

function step(ctx: Ctx, ship: Ship): void {
  const p = stepFrom(ship.x, ship.y, ship.heading);
  ship.x = p.x;
  ship.y = p.y;
  const act = ctx.s.activation!;
  act.moved += 1;
  act.sinceTurn += 1;
  ctx.emit({ type: 'move', shipId: ship.id });
}

export function forward(s: GameState): GameEvent[] {
  const chk = canForward(s);
  if (!chk.ok) throw new Error(chk.reason);
  const ctx = new Ctx(s);
  step(ctx, activeShip(s)!);
  return ctx.events;
}

export function turn(s: GameState, dir: 'port' | 'starboard'): GameEvent[] {
  const chk = canTurn(s);
  if (!chk.ok) throw new Error(chk.reason);
  const ctx = new Ctx(s);
  const ship = activeShip(s)!;
  ship.heading = turnHeading(ship.heading, dir);
  s.activation!.turnsMade += 1;
  s.activation!.sinceTurn = 0;
  ctx.emit({ type: 'move', shipId: ship.id });
  return ctx.events;
}

/** Attempt a special order: 2d6 <= current Leadership (RULES 5). */
export function order(s: GameState, kind: OrderKind): GameEvent[] {
  const chk = canOrder(s, kind);
  if (!chk.ok) throw new Error(chk.reason);
  const ctx = new Ctx(s);
  const ship = activeShip(s)!;
  const act = s.activation!;
  act.orderAttempted = true;
  const ld = currentLeadership(ship);
  const dice = ctx.roll(2, 'order', `${ORDER_NAMES[kind]}: 2d6 ≤ Ld ${ld}`, undefined, ship.id);
  const total = dice[0] + dice[1];
  if (total > ld) {
    ctx.log(
      `${ship.name} attempts ${ORDER_NAMES[kind]}: rolled ${total} vs Ld ${ld}, FAILED.`,
      'order',
    );
    return ctx.events;
  }
  act.order = kind;
  ctx.log(
    `${ship.name} attempts ${ORDER_NAMES[kind]}: rolled ${total} vs Ld ${ld}, success.`,
    'order',
  );
  if (kind === 'all-ahead-full') {
    const [bonus] = ctx.roll(1, 'speed', `${ship.name}: All Ahead Full bonus`, undefined, ship.id);
    act.speedBonus = bonus;
    ctx.log(
      `All Ahead Full: speed ${baseSpeed(ship)} + ${bonus}; must move at least ${baseSpeed(ship)}.`,
      'order',
    );
  } else if (kind === 'brace') {
    ship.braced = true;
    ctx.log(
      `${ship.name} braces for impact: it will not fire, hull hits are saved on 4+.`,
      'order',
    );
  }
  return ctx.events;
}

export function fire(s: GameState, targetId: string, weaponIds?: string[]): GameEvent[] {
  const ctx = new Ctx(s);
  fireAt(ctx, targetId, weaponIds);
  settleResult(ctx);
  return ctx.events;
}

/** Finish the minimum move (RULES 4.2), mark the unit activated and pass play on (RULES 3). */
export function endActivation(s: GameState): GameEvent[] {
  const chk = canEnd(s);
  if (!chk.ok) throw new Error(chk.reason);
  const ctx = new Ctx(s);
  const ship = activeShip(s)!;
  const act = s.activation!;
  if (!act.fired) {
    let auto = 0;
    while (!minMoveMet(s) && stepOnBoard(ship)) {
      step(ctx, ship);
      auto += 1;
    }
    if (auto > 0) ctx.log(`${ship.name} completes its minimum move (${auto} more).`, 'info');
  }
  ship.activated = true;
  s.activation = null;
  passPlay(ctx, ship.faction);
  return ctx.events;
}

function canStillActivate(s: GameState, side: Faction): boolean {
  return s.ships.some((x) => x.faction === side && !x.destroyed && !x.activated);
}

function passPlay(ctx: Ctx, justActed: Faction): void {
  const s = ctx.s;
  if (s.result) return;
  const other = OTHER[justActed];
  if (canStillActivate(s, other)) s.activeSide = other;
  else if (canStillActivate(s, justActed)) s.activeSide = justActed;
  else {
    endPhase(ctx);
    return;
  }
  s.phase = 'pick';
}

function fleetOrder(s: GameState): Ship[] {
  return [
    ...s.ships.filter((x) => x.faction === 'imperial'),
    ...s.ships.filter((x) => x.faction === 'traitor'),
  ];
}

/** RULES 3 step 3: fires, repairs, clear blast markers, victory check, next turn. */
function endPhase(ctx: Ctx): void {
  const s = ctx.s;
  s.phase = 'end-phase';
  s.activeSide = null;
  ctx.log(`── End phase, turn ${s.turn} ──`, 'end');
  for (const ship of fleetOrder(s)) {
    for (const crit of [...ship.criticals]) {
      if (crit.kind !== 'fire' || ship.destroyed) continue;
      const [d] = ctx.roll(1, 'fire', `${ship.name}: fire (4+ put out)`, (v) => v >= 4, ship.id);
      if (d >= 4) {
        ship.criticals.splice(ship.criticals.indexOf(crit), 1);
        ctx.log(`${ship.name}: fire put out (${d}).`, 'info');
      } else loseHit(ctx, ship, `${ship.name}: fire rages (${d})`);
    }
  }
  if (settleResult(ctx)) return;
  for (const ship of fleetOrder(s)) {
    if (ship.destroyed) continue;
    for (const crit of [...ship.criticals]) {
      if (crit.kind !== 'engines' && crit.kind !== 'weapons' && crit.kind !== 'bridge') continue;
      const [d] = ctx.roll(
        1,
        'repair',
        `${ship.name}: repair ${CRIT_NAMES[crit.kind]} (6)`,
        (v) => v === 6,
        ship.id,
      );
      if (d === 6) {
        ship.criticals.splice(ship.criticals.indexOf(crit), 1);
        ctx.log(`${ship.name}: ${CRIT_NAMES[crit.kind]} damage repaired.`, 'info');
      } else ctx.log(`${ship.name}: ${CRIT_NAMES[crit.kind]} repair fails (${d}).`, 'info');
    }
  }
  for (const ship of s.ships) ship.blastMarkers = 0;
  ctx.log('Blast markers clear; shields recharge.', 'end');
  ctx.emit({ type: 'log' });
  if (settleResult(ctx)) return;
  if (s.turn >= TURN_LIMIT) {
    const score = victoryPoints(s);
    s.score = score;
    s.result = scoreResult(score);
    s.resultReason = `Turn limit reached. Victory points: Imperial ${score.imperial}, Traitor ${score.traitor}.`;
    ctx.log(s.resultReason, 'turn');
    finish(ctx);
    return;
  }
  startTurn(ctx);
}

function finish(ctx: Ctx): void {
  const s = ctx.s;
  s.activeSide = null;
  s.activation = null;
  s.phase = 'end-phase';
  ctx.emit({ type: 'log' });
}

/** Check immediate victory (RULES 9). Returns true if the game is over. */
export function settleResult(ctx: Ctx): boolean {
  const s = ctx.s;
  if (s.result) return true;
  const r = immediateResult(s);
  if (!r) return false;
  s.result = r.result;
  s.resultReason = r.reason;
  s.score = victoryPoints(s);
  ctx.log(r.reason, 'turn');
  finish(ctx);
  return true;
}
