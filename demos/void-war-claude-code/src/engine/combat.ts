// Shooting maths: battery table, column shifts, armour, weapon eligibility (RULES 6).
import { arcOf, aspectOf, distance } from './geometry';
import { cls, isCapital, isCrippled, workingWeapons } from './stats';
import type { Activation, Aspect, Ship, WeaponDef } from './types';

/** RULES 6.1 battery table, rows = firepower 1..16, columns 1..4. */
export const BATTERY_TABLE: readonly (readonly number[])[] = [
  [1, 1, 1, 1],
  [2, 2, 1, 1],
  [3, 3, 2, 1],
  [4, 3, 2, 1],
  [5, 4, 3, 2],
  [6, 5, 3, 2],
  [7, 6, 4, 2],
  [8, 6, 4, 2],
  [9, 7, 5, 3],
  [10, 8, 5, 3],
  [11, 9, 6, 3],
  [12, 9, 6, 3],
  [13, 10, 7, 4],
  [14, 11, 7, 4],
  [15, 12, 8, 4],
  [16, 12, 8, 4],
];

const MULT = [1, 3 / 4, 1 / 2, 1 / 4];

export function batteryDice(firepower: number, column: number): number {
  if (firepower <= 0) return 0;
  const col = Math.min(4, Math.max(1, column));
  if (firepower <= 16) return BATTERY_TABLE[firepower - 1][col - 1];
  return Math.ceil(firepower * MULT[col - 1]);
}

export function aspectColumn(aspect: Aspect): number {
  return aspect === 'abeam' ? 1 : 2;
}

export function armourFor(target: Ship, aspect: Aspect): number {
  const a = cls(target).armour;
  return aspect === 'abeam' ? a.flank : aspect === 'closing' ? a.prow : a.aft;
}

/** Battery die hits when it scores at least the armour; a 6 always hits. */
export function batteryHit(die: number, armour: number): boolean {
  return die === 6 || die >= armour;
}

export function lanceHit(die: number): boolean {
  return die >= 4;
}

/** Firepower or lance dice count: strength times escorts remaining for a squadron. */
export function weaponStrength(shooter: Ship, w: WeaponDef): number {
  return isCapital(shooter) ? w.strength : w.strength * shooter.hits;
}

export interface BatteryPlan {
  aspect: Aspect;
  armour: number;
  firepower: number;
  column: number;
  shifts: string[];
  dice: number;
  longRange: boolean;
}

/** Column and dice for a battery shot (RULES 6.1). `order` is the shooter's active order. */
export function planBattery(
  shooter: Ship,
  target: Ship,
  w: WeaponDef,
  order: Activation['order'],
): BatteryPlan {
  const aspect = aspectOf(target, shooter);
  const shifts: string[] = [];
  const dist = distance(shooter.x, shooter.y, target.x, target.y);
  const longRange = dist > w.range / 2;
  if (longRange) shifts.push('long range');
  if (!isCapital(target)) shifts.push('target squadron');
  if (isCrippled(shooter)) shifts.push('crippled');
  if (shooter.blastMarkers > 0) shifts.push('blast markers');
  if (order === 'all-ahead-full' || order === 'come-to-new-heading') shifts.push('manoeuvring');
  const column = Math.min(4, aspectColumn(aspect) + shifts.length);
  const firepower = weaponStrength(shooter, w);
  return {
    aspect,
    armour: armourFor(target, aspect),
    firepower,
    column,
    shifts,
    dice: batteryDice(firepower, column),
    longRange,
  };
}

export function inArcAndRange(shooter: Ship, target: Ship, w: WeaponDef): boolean {
  const d = distance(shooter.x, shooter.y, target.x, target.y);
  return d <= w.range + 1e-9 && w.arcs.includes(arcOf(shooter, target.x, target.y));
}

export function targetable(t: Ship): boolean {
  return !t.destroyed;
}

/** Weapons of the active unit that may fire at `target` right now (ignores minimum move). */
export function weaponsAt(shooter: Ship, target: Ship, act: Activation | null): WeaponDef[] {
  if (!targetable(target) || target.faction === shooter.faction) return [];
  if (act?.order === 'brace') return [];
  return workingWeapons(shooter).filter(
    (w) =>
      !(act?.firedWeapons.includes(w.id) ?? false) &&
      !(w.type === 'lance' && act?.order === 'all-ahead-full') &&
      inArcAndRange(shooter, target, w),
  );
}
