import { getShipClass } from './fleets.ts';
import { distance } from './geometry.ts';
import { getAliveUnits, isCrippled, otherFaction } from './movement.ts';
import type { CriticalType, Faction, GameState, ShipState } from './types.ts';

export function mapCriticalRoll(roll: number): CriticalType {
  if (roll <= 2) return 'fire';
  if (roll === 3) return 'engines';
  if (roll === 4) return 'weapons';
  if (roll === 5) return 'bridge';
  return 'hull-breach';
}

export interface CriticalOutcome {
  type: CriticalType;
  disabledWeaponName: string | null;
  destroyedTarget: boolean;
}

export function applyCriticalEffect(target: ShipState, roll: number): CriticalOutcome {
  const type = mapCriticalRoll(roll);
  const cls = getShipClass(target.classId);
  let disabledWeaponName: string | null = null;

  if (type === 'weapons') {
    const idx = cls.weapons.findIndex((_, i) => !target.disabledWeapons.includes(i));
    if (idx !== -1) {
      target.disabledWeapons.push(idx);
      target.criticals.push('weapons');
      disabledWeaponName = cls.weapons[idx].name;
    }
  } else if (type === 'hull-breach') {
    target.criticals.push('hull-breach');
    target.hits = Math.max(0, target.hits - 1);
    if (target.hits === 0) {
      target.destroyed = true;
    }
  } else {
    target.criticals.push(type);
  }

  return {
    type,
    disabledWeaponName,
    destroyedTarget: target.hits === 0,
  };
}

/** Resolve capital ship destruction (RULES 7.5): 1-3 hulk, 4-6 explode hitting within 3. */
export function resolveDestructionRoll(
  state: GameState,
  ship: ShipState,
  roll1d6: number,
): { exploded: boolean; affectedIds: string[] } {
  ship.destroyed = true;
  if (ship.kind === 'squadron') {
    ship.hulk = false;
    return { exploded: false, affectedIds: [] };
  }
  if (roll1d6 <= 3) {
    ship.hulk = true;
    return { exploded: false, affectedIds: [] };
  }
  ship.hulk = false;
  const affectedIds = state.ships
    .filter((other) => other.id !== ship.id && !other.destroyed && distance(ship, other) <= 3)
    .map((other) => other.id);
  return { exploded: true, affectedIds };
}

export function resolveFireRoll(
  ship: ShipState,
  roll1d6: number,
): { extinguished: boolean; destroyed: boolean } {
  const fireIdx = ship.criticals.indexOf('fire');
  if (fireIdx === -1) {
    return { extinguished: false, destroyed: ship.destroyed };
  }
  if (roll1d6 >= 4) {
    ship.criticals.splice(fireIdx, 1);
    return { extinguished: true, destroyed: false };
  }
  ship.hits = Math.max(0, ship.hits - 1);
  if (ship.hits === 0) {
    ship.destroyed = true;
  }
  return { extinguished: false, destroyed: ship.hits === 0 };
}

export function resolveRepairRoll(
  ship: ShipState,
  critType: 'engines' | 'weapons' | 'bridge',
  roll1d6: number,
): { repaired: boolean; type: CriticalType } {
  const idx = ship.criticals.indexOf(critType);
  if (idx !== -1 && roll1d6 === 6) {
    ship.criticals.splice(idx, 1);
    if (critType === 'weapons' && ship.disabledWeapons.length > 0) {
      ship.disabledWeapons.shift();
    }
    return { repaired: true, type: critType };
  }
  return { repaired: false, type: critType };
}

export function clearAllBlastMarkers(state: GameState): void {
  for (const ship of state.ships) {
    ship.blastMarkers = 0;
  }
}

export function computeVictoryPoints(state: GameState): { imperial: number; traitor: number } {
  const vpForSide = (scorer: Faction): number => {
    const enemy = otherFaction(scorer);
    let total = 0;
    for (const ship of state.ships) {
      if (ship.faction !== enemy) continue;
      if (ship.destroyed) {
        total += ship.points;
      } else if (ship.kind === 'capital' && isCrippled(ship)) {
        total += Math.floor(ship.points / 2);
      } else if (ship.kind === 'squadron') {
        const lost = ship.maxHits - ship.hits;
        total += Math.floor((ship.points * lost) / 3);
      }
    }
    return total;
  };
  return {
    imperial: vpForSide('imperial'),
    traitor: vpForSide('traitor'),
  };
}

export interface VictoryEvaluation {
  ended: boolean;
  winner: Faction | 'draw' | null;
  reason: string | null;
  score: { imperial: number; traitor: number } | null;
}

export function evaluateVictory(state: GameState, isEndOfTurnLimit = false): VictoryEvaluation {
  const lostSide = (faction: Faction): boolean => {
    const flagship = state.ships.find((s) => s.faction === faction && s.isFlagship);
    if (flagship?.destroyed) return true;
    return getAliveUnits(state, faction).length === 0;
  };

  const impLost = lostSide('imperial');
  const traLost = lostSide('traitor');

  if (impLost && traLost) {
    return {
      ended: true,
      winner: 'draw',
      reason: 'Simultaneous fleet collapse',
      score: computeVictoryPoints(state),
    };
  }
  if (impLost) {
    return {
      ended: true,
      winner: 'traitor',
      reason: 'Imperial flagship lost or fleet annihilated',
      score: computeVictoryPoints(state),
    };
  }
  if (traLost) {
    return {
      ended: true,
      winner: 'imperial',
      reason: 'Traitor flagship lost or fleet annihilated',
      score: computeVictoryPoints(state),
    };
  }

  if (isEndOfTurnLimit && state.turn >= state.turnLimit) {
    const score = computeVictoryPoints(state);
    const diff = score.imperial - score.traitor;
    const winner: Faction | 'draw' = diff === 0 ? 'draw' : diff > 0 ? 'imperial' : 'traitor';
    return {
      ended: true,
      winner,
      reason: `Turn ${state.turnLimit} points decision (${score.imperial} vs ${score.traitor} VP)`,
      score,
    };
  }

  return { ended: false, winner: null, reason: null, score: null };
}
