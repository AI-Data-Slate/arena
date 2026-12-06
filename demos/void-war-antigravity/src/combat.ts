import { getShipClass } from './fleets.ts';
import { arcOf, aspectOf, distance } from './geometry.ts';
import { hasMetMinMove, isCrippled } from './movement.ts';
import type { GameState, ShipState, ShotPreview, WeaponDef } from './types.ts';

const BATTERY_TABLE: ReadonlyArray<readonly [number, number, number, number]> = [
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

const COLUMN_NUMERATORS = [4, 3, 2, 1] as const;

export function batteryTableLookup(firepower: number, column: number): number {
  const clampedCol = Math.max(1, Math.min(4, column));
  if (firepower <= 0) return 0;
  if (firepower <= 16) {
    return BATTERY_TABLE[firepower - 1][clampedCol - 1];
  }
  const num = COLUMN_NUMERATORS[clampedCol - 1];
  return Math.ceil((firepower * num) / 4);
}

export function getBatteryColumn(
  shooter: ShipState,
  target: ShipState,
  weapon: WeaponDef,
  dist: number,
): { column: number; aspect: 'abeam' | 'closing' | 'away'; armour: number } {
  const info = aspectOf(target, shooter);
  const targetCls = getShipClass(target.classId);
  const armour = targetCls.armour[info.armourKey];

  let column: number = info.startColumn;
  if (dist > weapon.range / 2) column += 1;
  if (target.kind === 'squadron') column += 1;
  if (isCrippled(shooter)) column += 1;
  if (shooter.blastMarkers > 0) column += 1;
  if (shooter.activeOrder === 'all-ahead-full' || shooter.activeOrder === 'come-to-new-heading') {
    column += 1;
  }

  return {
    column: Math.min(4, column),
    aspect: info.aspect,
    armour,
  };
}

export function canWeaponFireAt(
  state: GameState,
  shooter: ShipState,
  weaponIndex: number,
  target: ShipState | undefined,
): boolean {
  if (!target || shooter.destroyed || target.destroyed) return false;
  if (shooter.faction === target.faction) return false;
  if (shooter.activeOrder === 'brace') return false;
  if (!hasMetMinMove(state, shooter)) return false;
  if (shooter.firedWeapons.includes(weaponIndex)) return false;
  if (shooter.disabledWeapons.includes(weaponIndex)) return false;

  const cls = getShipClass(shooter.classId);
  const weapon = cls.weapons[weaponIndex];
  if (!weapon) return false;
  if (weapon.type === 'lance' && shooter.activeOrder === 'all-ahead-full') return false;

  const dist = distance(shooter, target);
  if (dist > weapon.range) return false;

  const arc = arcOf(shooter, target);
  return weapon.arcs.includes(arc);
}

export function getAvailableWeaponIndices(
  state: GameState,
  shooter: ShipState,
  target: ShipState | undefined,
): number[] {
  if (!target) return [];
  const cls = getShipClass(shooter.classId);
  const indices: number[] = [];
  for (let i = 0; i < cls.weapons.length; i += 1) {
    if (canWeaponFireAt(state, shooter, i, target)) {
      indices.push(i);
    }
  }
  return indices;
}

export function buildShotPreview(
  shooter: ShipState,
  weaponIndex: number,
  target: ShipState,
): ShotPreview {
  const shooterCls = getShipClass(shooter.classId);
  const weapon = shooterCls.weapons[weaponIndex];
  if (!weapon) {
    throw new Error(`Invalid weapon index ${weaponIndex} on ${shooter.id}`);
  }
  const dist = distance(shooter, target);
  const longRange = dist > weapon.range / 2;
  const firepower = weapon.strength * (shooter.kind === 'squadron' ? shooter.hits : 1);
  const info = aspectOf(target, shooter);
  const targetCls = getShipClass(target.classId);
  const armour = targetCls.armour[info.armourKey];

  if (weapon.type === 'lance') {
    return {
      weaponIndex,
      weapon,
      distance: dist,
      longRange,
      aspect: info.aspect,
      armour,
      firepower,
      column: null,
      diceCount: firepower,
      hitTarget: 4,
      rerollMisses: shooter.activeOrder === 'lock-on',
    };
  }

  const col = getBatteryColumn(shooter, target, weapon, dist);
  return {
    weaponIndex,
    weapon,
    distance: dist,
    longRange,
    aspect: col.aspect,
    armour: col.armour,
    firepower,
    column: col.column,
    diceCount: batteryTableLookup(firepower, col.column),
    hitTarget: col.armour,
    rerollMisses: shooter.activeOrder === 'lock-on',
  };
}

export function isAttackHit(dieValue: number, preview: ShotPreview): boolean {
  if (preview.weapon.type === 'lance') {
    return dieValue >= 4;
  }
  return dieValue >= preview.hitTarget || dieValue === 6;
}

export function mergeRerolls(
  initialDice: number[],
  rerollDice: number[],
  preview: ShotPreview,
): number[] {
  let cursor = 0;
  return initialDice.map((d) => {
    if (isAttackHit(d, preview)) return d;
    const replacement = rerollDice[cursor];
    cursor += 1;
    return replacement ?? d;
  });
}

export function markWeaponFired(shooter: ShipState, weaponIndex: number): void {
  if (!shooter.firedWeapons.includes(weaponIndex)) {
    shooter.firedWeapons.push(weaponIndex);
  }
}

/** Partition hit dice into shields vs hull-reaching dice, sorted ascending (RULES 6.4). */
export function partitionHitsByShields(
  target: ShipState,
  hitDice: number[],
): { absorbed: number; hullHitDice: number[] } {
  const cls = getShipClass(target.classId);
  const sorted = [...hitDice].sort((a, b) => a - b);
  let absorbed = 0;
  const hullHitDice: number[] = [];
  for (const die of sorted) {
    if (target.blastMarkers < cls.shields) {
      target.blastMarkers += 1;
      absorbed += 1;
    } else {
      hullHitDice.push(die);
    }
  }
  return { absorbed, hullHitDice };
}

export interface HullHitOutcome {
  savedByBrace: boolean;
  damageApplied: number;
  needsCriticalRoll: boolean;
  destroyedTarget: boolean;
}

/** Resolve one hit reaching the hull (RULES 6.4). */
export function resolveSingleHullHit(
  target: ShipState,
  hitDieValue: number,
  isWeaponHit: boolean,
  braceSaveRoll?: number,
): HullHitOutcome {
  if (target.destroyed || target.hits <= 0) {
    return {
      savedByBrace: false,
      damageApplied: 0,
      needsCriticalRoll: false,
      destroyedTarget: target.destroyed,
    };
  }
  if (target.braced && braceSaveRoll !== undefined && braceSaveRoll >= 4) {
    return {
      savedByBrace: true,
      damageApplied: 0,
      needsCriticalRoll: false,
      destroyedTarget: false,
    };
  }

  target.hits = Math.max(0, target.hits - 1);
  if (target.hits === 0) {
    target.destroyed = true;
    return {
      savedByBrace: false,
      damageApplied: 1,
      needsCriticalRoll: false,
      destroyedTarget: true,
    };
  }

  return {
    savedByBrace: false,
    damageApplied: 1,
    needsCriticalRoll: isWeaponHit && hitDieValue === 6 && target.kind === 'capital',
    destroyedTarget: false,
  };
}
