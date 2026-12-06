// Derived ship statistics: crippled, current speed, Leadership and working weapons.
import { classOf } from './data';
import type { Activation, ClassDef, CriticalKind, Ship, WeaponDef } from './types';

export function cls(ship: Ship): ClassDef {
  return classOf(ship.classId);
}

export function isCapital(ship: Ship): boolean {
  return cls(ship).kind === 'capital';
}

export function countCrits(ship: Ship, kind: CriticalKind): number {
  return ship.criticals.filter((c) => c.kind === kind).length;
}

/** RULES 7.2: capital ships at hits <= floor(maxHits / 2). Squadrons never cripple. */
export function isCrippled(ship: Ship): boolean {
  return !ship.destroyed && isCapital(ship) && ship.hits <= Math.floor(ship.maxHits / 2);
}

/** RULES 4.4 steps 1-2 (before any All Ahead Full bonus). */
export function baseSpeed(ship: Ship): number {
  let speed = Math.max(1, cls(ship).speed - 2 * countCrits(ship, 'engines'));
  if (isCrippled(ship)) speed = Math.max(1, Math.floor(speed / 2));
  return speed;
}

/** RULES 5: Leadership minus 1 if crippled, minus 2 per Bridge critical, minimum 2. */
export function currentLeadership(ship: Ship): number {
  const ld = cls(ship).leadership - (isCrippled(ship) ? 1 : 0) - 2 * countCrits(ship, 'bridge');
  return Math.max(2, ld);
}

export function disabledWeapons(ship: Ship): string[] {
  return ship.criticals.filter((c) => c.kind === 'weapons' && c.weaponId).map((c) => c.weaponId!);
}

export function workingWeapons(ship: Ship): WeaponDef[] {
  const off = disabledWeapons(ship);
  return cls(ship).weapons.filter((w) => !off.includes(w.id));
}

export interface MoveLimits {
  minMove: number;
  maxMove: number;
  turnsAllowed: number;
  turnDistance: number;
}

/** Movement limits for the active unit given its order (RULES 4, 5). */
export function moveLimits(ship: Ship, act: Activation): MoveLimits {
  const c = cls(ship);
  const speed = baseSpeed(ship);
  let minMove = Math.floor(speed / 2);
  let turnsAllowed = c.turns;
  let turnDistance = c.turnDistance;
  if (act.order === 'all-ahead-full') {
    minMove = speed;
    turnsAllowed = 0;
  } else if (act.order === 'come-to-new-heading') {
    turnsAllowed = c.turns + 1;
    turnDistance = 0;
  } else if (act.order === 'lock-on') {
    turnsAllowed = 0;
  }
  return { minMove, maxMove: speed + act.speedBonus, turnsAllowed, turnDistance };
}

/** Probability that 2d6 <= ld. */
export function leadershipChance(ld: number): number {
  let ok = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b <= ld) ok++;
  return ok / 36;
}
