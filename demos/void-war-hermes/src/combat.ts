import { arcToPoint, aspectArmour, aspectBaseColumn, distance, targetAspect } from './geometry.ts';
import type { SeededRng } from './rng.ts';
import type {
  ActivationState,
  Aspect,
  BattleResult,
  CriticalKind,
  DieResult,
  Faction,
  RollEvent,
  ShipState,
  WeaponDef,
} from './types.ts';

export interface WeaponFireInfo {
  dist: number;
  longRange: boolean;
  aspect: Aspect;
  armour: number;
  column: number;
  firepower: number;
  diceCount: number;
  hitTarget: number;
}

export interface CombatResolution {
  rollEvents: RollEvent[];
  logLines: string[];
  hitsScored: number;
  hullDamage: number;
  targetDestroyed: boolean;
}

export function isCrippled(ship: ShipState): boolean {
  return ship.kind === 'capital' && !ship.destroyed && ship.hits <= Math.floor(ship.maxHits / 2);
}

export function getEffectiveSpeed(ship: ShipState, speedBonus = 0): number {
  let speed = Math.max(1, ship.baseSpeed - ship.engineCrits * 2);
  if (isCrippled(ship)) {
    speed = Math.max(1, Math.floor(speed / 2));
  }
  return speed + speedBonus;
}

export function getEffectiveLeadership(ship: ShipState): number {
  const crippledPenalty = isCrippled(ship) ? 1 : 0;
  return Math.max(2, ship.baseLeadership - crippledPenalty - ship.bridgeCrits * 2);
}

export function getShipCriticals(ship: ShipState): CriticalKind[] {
  const crits: CriticalKind[] = [];
  for (let i = 0; i < ship.fires; i++) crits.push('fire');
  for (let i = 0; i < ship.engineCrits; i++) crits.push('engines');
  for (let i = 0; i < ship.weaponCrits; i++) crits.push('weapons');
  for (let i = 0; i < ship.bridgeCrits; i++) crits.push('bridge');
  for (let i = 0; i < ship.hullBreaches; i++) crits.push('hull-breach');
  return crits;
}

export function batteryDiceCount(firepower: number, column: number): number {
  const col = Math.min(4, Math.max(1, column));
  const multipliers: readonly number[] = [1, 0.75, 0.5, 0.25];
  const m = multipliers[col - 1] ?? 0.25;
  return Math.max(1, Math.ceil(firepower * m));
}

export function canWeaponFire(
  shooter: ShipState,
  weapon: WeaponDef,
  activation: ActivationState | null,
): boolean {
  if (shooter.destroyed || shooter.isHulk || shooter.braced) return false;
  if (shooter.disabledWeapons.includes(weapon.id)) return false;
  if (activation) {
    if (activation.firedWeapons.includes(weapon.id)) return false;
    if (activation.activeOrder === 'brace_for_impact') return false;
    if (activation.activeOrder === 'all_ahead_full' && weapon.type === 'lance') return false;
  }
  return true;
}

export function canWeaponTarget(
  shooter: ShipState,
  weapon: WeaponDef,
  target: ShipState,
  activation: ActivationState | null,
): boolean {
  if (!canWeaponFire(shooter, weapon, activation)) return false;
  if (target.destroyed || target.isHulk || target.faction === shooter.faction) return false;
  const dist = distance(shooter, target);
  if (dist > weapon.range + 1e-6) return false;
  const arc = arcToPoint(shooter, target);
  return weapon.arcs.includes(arc);
}

export function getWeaponFireInfo(
  shooter: ShipState,
  weapon: WeaponDef,
  target: ShipState,
  activation: ActivationState | null,
): WeaponFireInfo {
  const dist = distance(shooter, target);
  const longRange = dist > weapon.range / 2;
  const aspect = targetAspect(shooter, target);
  const armour = aspectArmour(target, aspect);
  const firepower = shooter.kind === 'squadron' ? weapon.strength * shooter.hits : weapon.strength;

  if (weapon.type === 'lance') {
    return {
      dist,
      longRange,
      aspect,
      armour,
      column: 1,
      firepower,
      diceCount: firepower,
      hitTarget: 4,
    };
  }

  let column = aspectBaseColumn(aspect);
  if (longRange) column += 1;
  if (target.kind === 'squadron') column += 1;
  if (isCrippled(shooter)) column += 1;
  if (shooter.blastMarkers > 0) column += 1;
  if (
    activation &&
    (activation.activeOrder === 'all_ahead_full' ||
      activation.activeOrder === 'come_to_new_heading')
  ) {
    column += 1;
  }
  column = Math.min(4, column);

  return {
    dist,
    longRange,
    aspect,
    armour,
    column,
    firepower,
    diceCount: batteryDiceCount(firepower, column),
    hitTarget: Math.min(6, armour),
  };
}

export function destroyShip(
  ship: ShipState,
  allShips: ShipState[],
  rng: SeededRng,
  logLines: string[],
  rollEvents: RollEvent[],
): void {
  if (ship.destroyed) return;
  ship.destroyed = true;
  ship.hits = 0;

  if (ship.kind === 'squadron') {
    logLines.push(`${ship.name} squadron destroyed and removed from the void.`);
    return;
  }

  const d = rng.d6();
  if (d <= 3) {
    ship.isHulk = true;
    rollEvents.push({
      title: `${ship.name} Fate`,
      dice: [{ value: d, label: 'Hulk', success: false }],
      summary: `Rolled ${d}: ${ship.name} becomes a drifting hulk.`,
    });
    logLines.push(`${ship.name} destroyed (rolled ${d}) — drifting hulk.`);
    return;
  }

  ship.isHulk = false;
  rollEvents.push({
    title: `${ship.name} Catastrophic Explosion`,
    dice: [{ value: d, label: 'Explode', success: true }],
    summary: `Rolled ${d}: ${ship.name} explodes!`,
  });
  logLines.push(`${ship.name} explodes (rolled ${d})!`);

  const affected = allShips.filter(
    (other) => !other.destroyed && other.id !== ship.id && distance(ship, other) <= 3 + 1e-6,
  );
  for (const other of affected) {
    logLines.push(`Explosion blast strikes ${other.name}.`);
    applyHitsToTarget(other, [1], false, allShips, rng, logLines, rollEvents);
  }
}

export function applyHitsToTarget(
  target: ShipState,
  hitDiceValues: number[],
  allowCritical: boolean,
  allShips: ShipState[],
  rng: SeededRng,
  logLines: string[],
  rollEvents: RollEvent[],
): number {
  const sorted = [...hitDiceValues].sort((a, b) => a - b);
  let hullDamage = 0;
  const braceDice: DieResult[] = [];
  const critDice: DieResult[] = [];

  for (const dieVal of sorted) {
    if (target.destroyed) break;

    if (target.blastMarkers < target.shields) {
      target.blastMarkers += 1;
      continue;
    }

    if (target.braced) {
      const save = rng.d6();
      const saved = save >= 4;
      braceDice.push({ value: save, label: saved ? 'Saved' : 'Failed', success: saved });
      if (saved) continue;
    }

    target.hits = Math.max(0, target.hits - 1);
    hullDamage += 1;

    if (dieVal === 6 && allowCritical && target.kind === 'capital' && target.hits > 0) {
      const critRoll = rng.d6();
      let critLabel = 'Fire';
      if (critRoll <= 2) {
        target.fires += 1;
        critLabel = 'Fire';
        logLines.push(`Critical (${critRoll}): Fire breaks out aboard ${target.name}.`);
      } else if (critRoll === 3) {
        target.engineCrits += 1;
        critLabel = 'Engines';
        logLines.push(`Critical (${critRoll}): ${target.name} engines damaged (speed -2).`);
      } else if (critRoll === 4) {
        const activeWeapon = target.weapons.find((w) => !target.disabledWeapons.includes(w.id));
        critLabel = 'Weapons';
        if (activeWeapon) {
          target.disabledWeapons.push(activeWeapon.id);
          target.weaponCrits += 1;
          logLines.push(`Critical (${critRoll}): ${target.name} ${activeWeapon.name} disabled.`);
        } else {
          logLines.push(`Critical (${critRoll}): ${target.name} weapons already disabled.`);
        }
      } else if (critRoll === 5) {
        target.bridgeCrits += 1;
        critLabel = 'Bridge';
        logLines.push(`Critical (${critRoll}): ${target.name} bridge struck (Ld -2).`);
      } else {
        target.hullBreaches += 1;
        target.hits = Math.max(0, target.hits - 1);
        hullDamage += 1;
        critLabel = 'Breach';
        logLines.push(`Critical (${critRoll}): Hull breach on ${target.name} (-1 extra hit).`);
      }
      critDice.push({ value: critRoll, label: critLabel, success: true });
    }

    if (target.hits === 0 && !target.destroyed) {
      destroyShip(target, allShips, rng, logLines, rollEvents);
    }
  }

  if (braceDice.length > 0) {
    const savedCount = braceDice.filter((d) => d.success).length;
    rollEvents.push({
      title: `${target.name} Brace Saves (4+)`,
      dice: braceDice,
      summary: `Braced: ${savedCount}/${braceDice.length} hull hits ignored.`,
    });
  }

  if (critDice.length > 0) {
    rollEvents.push({
      title: `${target.name} Critical Table`,
      dice: critDice,
      summary: `${critDice.length} critical hit(s) resolved.`,
    });
  }

  return hullDamage;
}

export function resolveWeaponFire(
  shooter: ShipState,
  weapon: WeaponDef,
  target: ShipState,
  activation: ActivationState | null,
  allShips: ShipState[],
  rng: SeededRng,
): CombatResolution {
  const info = getWeaponFireInfo(shooter, weapon, target, activation);
  const initialRolls = rng.rollD6(info.diceCount);
  const lockOn = activation?.activeOrder === 'lock_on';

  const dice: DieResult[] = [];
  const hitValues: number[] = [];

  for (const val of initialRolls) {
    const isHit = val >= info.hitTarget || val === 6;
    if (isHit) {
      dice.push({ value: val, success: true });
      hitValues.push(val);
    } else if (lockOn) {
      const reroll = rng.d6();
      const rerollHit = reroll >= info.hitTarget || reroll === 6;
      dice.push({ value: reroll, success: rerollHit, rerolled: true });
      if (rerollHit) hitValues.push(reroll);
    } else {
      dice.push({ value: val, success: false });
    }
  }

  const rollEvents: RollEvent[] = [];
  const logLines: string[] = [];
  const colNote = weapon.type === 'battery' ? `Col ${info.column}, ${info.aspect}` : 'Lance 4+';

  rollEvents.push({
    title: `${shooter.name}: ${weapon.name} (${colNote})`,
    dice,
    summary: `${hitValues.length} hit(s) on ${info.hitTarget}+ vs ${target.name}`,
  });

  const prevBlasts = target.blastMarkers;
  const hullDamage = applyHitsToTarget(
    target,
    hitValues,
    true,
    allShips,
    rng,
    logLines,
    rollEvents,
  );
  const shieldsSoaked = target.blastMarkers - prevBlasts;

  logLines.unshift(
    `${shooter.name} fires ${weapon.name} at ${target.name} (${colNote}): ${hitValues.length} hit(s), ${shieldsSoaked} shield, ${hullDamage} hull.`,
  );

  return {
    rollEvents,
    logLines,
    hitsScored: hitValues.length,
    hullDamage,
    targetDestroyed: target.destroyed,
  };
}

export function computeVictoryScores(ships: ShipState[]): { imperial: number; traitor: number } {
  let imperial = 0;
  let traitor = 0;

  for (const ship of ships) {
    let awarded = 0;
    if (ship.destroyed) {
      awarded = ship.points;
    } else if (ship.kind === 'capital' && isCrippled(ship)) {
      awarded = Math.floor(ship.points / 2);
    } else if (ship.kind === 'squadron' && ship.hits < ship.maxHits) {
      const lost = ship.maxHits - ship.hits;
      awarded = Math.floor((ship.points * lost) / 3);
    }
    if (ship.faction === 'traitor') {
      imperial += awarded;
    } else {
      traitor += awarded;
    }
  }

  return { imperial, traitor };
}

export function evaluateVictory(
  ships: ShipState[],
  playerFaction: Faction,
  turnLimitReached: boolean,
): BattleResult {
  const impShips = ships.filter((s) => s.faction === 'imperial');
  const traShips = ships.filter((s) => s.faction === 'traitor');

  const impFlagDead = impShips.some((s) => s.isFlagship && s.destroyed);
  const traFlagDead = traShips.some((s) => s.isFlagship && s.destroyed);
  const impWiped = impShips.every((s) => s.destroyed);
  const traWiped = traShips.every((s) => s.destroyed);

  const impLost = impFlagDead || impWiped;
  const traLost = traFlagDead || traWiped;

  if (impLost && traLost) return 'draw';
  if (impLost) return playerFaction === 'traitor' ? 'victory' : 'defeat';
  if (traLost) return playerFaction === 'imperial' ? 'victory' : 'defeat';

  if (!turnLimitReached) return null;

  const scores = computeVictoryScores(ships);
  if (scores.imperial === scores.traitor) return 'draw';
  const winner: Faction = scores.imperial > scores.traitor ? 'imperial' : 'traitor';
  return winner === playerFaction ? 'victory' : 'defeat';
}
