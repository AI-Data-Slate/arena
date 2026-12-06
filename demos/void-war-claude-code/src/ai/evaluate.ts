// AI evaluation: expected damage of a shot and the positional value of a pose. Pure and
// deterministic; uses the same combat helpers as the rules engine.
import { inArcAndRange, planBattery, weaponStrength } from '../engine/combat';
import { fleetOf } from '../engine/data';
import { arcOf, distance, onBoard, stepFrom } from '../engine/geometry';
import { cls, isCapital, isCrippled, workingWeapons } from '../engine/stats';
import type { GameState, OrderKind, Ship, WeaponDef } from '../engine/types';

export interface ShotChoice {
  targetId: string;
  weaponIds: string[];
  value: number;
}

function hitChance(w: WeaponDef, armour: number, lockOn: boolean): number {
  const p = w.type === 'lance' ? 0.5 : armour >= 6 ? 1 / 6 : (7 - armour) / 6;
  return lockOn ? p + (1 - p) * p : p;
}

/** Points value of `hull` expected hull hits on `t`, with kill, cripple and flagship bonuses. */
function hitValue(t: Ship, hull: number): number {
  const c = cls(t);
  const per = c.points / c.hits;
  let v = Math.min(hull, t.hits) * per;
  if (hull >= t.hits) v += c.points * 0.6;
  else if (isCapital(t) && !isCrippled(t) && t.hits - hull <= Math.floor(t.maxHits / 2))
    v += c.points * 0.25;
  if (fleetOf(t.faction).flagship === t.id) v *= 1.35;
  if (t.braced) v *= 0.5;
  return v;
}

/** Expected value of firing `weapons` from `shooter` (at its pose) at `target`. */
export function shotValue(
  shooter: Ship,
  target: Ship,
  weapons: WeaponDef[],
  order: OrderKind | null,
): number {
  if (weapons.length === 0) return 0;
  let expected = 0;
  for (const w of weapons) {
    if (w.type === 'battery') {
      const p = planBattery(shooter, target, w, order);
      expected += p.dice * hitChance(w, p.armour, order === 'lock-on');
    } else expected += weaponStrength(shooter, w) * hitChance(w, 0, order === 'lock-on');
  }
  const shieldsLeft = Math.max(0, cls(target).shields - target.blastMarkers);
  const hull = Math.max(0, expected - shieldsLeft);
  return hitValue(target, hull) + expected * 0.5;
}

export function usableWeapons(
  shooter: Ship,
  order: OrderKind | null,
  fired: string[] = [],
): WeaponDef[] {
  if (order === 'brace') return [];
  return workingWeapons(shooter).filter(
    (w) => !fired.includes(w.id) && !(w.type === 'lance' && order === 'all-ahead-full'),
  );
}

/** Greedy fire plan from the shooter's pose: best target first, remaining weapons elsewhere. */
export function bestShots(
  s: GameState,
  shooter: Ship,
  order: OrderKind | null,
  fired: string[] = [],
): ShotChoice[] {
  const enemies = s.ships.filter((t) => t.faction !== shooter.faction && !t.destroyed);
  let pool = usableWeapons(shooter, order, fired);
  const plan: ShotChoice[] = [];
  while (pool.length > 0) {
    let best: ShotChoice | null = null;
    for (const t of enemies) {
      if (plan.some((p) => p.targetId === t.id)) continue;
      const ws = pool.filter((w) => inArcAndRange(shooter, t, w));
      const value = shotValue(shooter, t, ws, order);
      if (ws.length && (!best || value > best.value + 1e-9))
        best = { targetId: t.id, weaponIds: ws.map((w) => w.id), value };
    }
    if (!best) break;
    const used = best.weaponIds;
    plan.push(best);
    pool = pool.filter((w) => !used.includes(w.id));
  }
  return plan;
}

/** Range at which the unit's main weapons avoid the long-range shift. */
function preferredRange(ship: Ship): number {
  const ws = cls(ship).weapons;
  const main = ws.reduce((a, b) => (b.strength * b.range > a.strength * a.range ? b : a), ws[0]);
  return Math.max(8, main.range / 2);
}

/** How good a pose is for the next turn: closing, facing, edge room and aft exposure. */
export function positionValue(s: GameState, ship: Ship): number {
  const enemies = s.ships.filter((t) => t.faction !== ship.faction && !t.destroyed);
  if (enemies.length === 0) return 0;
  let v = 0;
  const R = preferredRange(ship);
  const nearest = enemies.reduce((a, b) =>
    distance(ship.x, ship.y, a.x, a.y) <= distance(ship.x, ship.y, b.x, b.y) ? a : b,
  );
  const d = distance(ship.x, ship.y, nearest.x, nearest.y);
  v -= 1.6 * Math.max(0, d - R);
  v -= 4 * Math.max(0, 4 - d);
  const weapons = workingWeapons(ship);
  for (const e of enemies) {
    const de = distance(ship.x, ship.y, e.x, e.y);
    if (de > 32) continue;
    const arc = arcOf(ship, e.x, e.y);
    const weight = cls(e).points / 180;
    if (weapons.some((w) => w.arcs.includes(arc))) v += 6 * weight;
    if (arc === 'aft' && de < 26) v -= 7 * weight;
    // Imperial prows are armour 6: presenting the prow to the enemy guns is worth something.
    const seen = arcOf(e, ship.x, ship.y);
    if (seen !== 'aft' && arc === 'prow' && cls(ship).armour.prow >= 6) v += 4 * weight;
  }
  // Keep sea room: penalise poses that would run off the board within a few steps.
  let p = { x: ship.x, y: ship.y };
  for (let i = 1; i <= 6; i++) {
    p = stepFrom(p.x, p.y, ship.heading);
    if (!onBoard(p.x, p.y)) {
      v -= (7 - i) * 3;
      break;
    }
  }
  return v;
}
