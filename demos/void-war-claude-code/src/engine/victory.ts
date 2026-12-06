// Victory conditions and turn-limit scoring (RULES 9).
import { fleetOf } from './data';
import { cls, isCapital, isCrippled } from './stats';
import type { Faction, GameState, Result, Ship } from './types';

export function sideLost(s: GameState, side: Faction): string | null {
  const flagship = s.ships.find((x) => x.id === fleetOf(side).flagship);
  if (flagship?.destroyed) return `${flagship.name}, the ${side} flagship, is destroyed`;
  if (s.ships.filter((x) => x.faction === side).every((x) => x.destroyed))
    return `the ${side} fleet is annihilated`;
  return null;
}

/** Immediate victory check (RULES 9.1-9.3). Returns null if the battle goes on. */
export function immediateResult(s: GameState): { result: Result; reason: string } | null {
  const imp = sideLost(s, 'imperial');
  const tra = sideLost(s, 'traitor');
  if (imp && tra) return { result: 'draw', reason: `Mutual destruction: ${imp}; ${tra}.` };
  if (imp) return { result: 'traitor', reason: `Traitor victory: ${imp}.` };
  if (tra) return { result: 'imperial', reason: `Imperial victory: ${tra}.` };
  return null;
}

/** Victory points one enemy unit is worth to the side that damaged it (RULES 9.4). */
export function unitVP(ship: Ship): number {
  const pts = cls(ship).points;
  if (ship.destroyed) return pts;
  if (isCapital(ship)) return isCrippled(ship) ? Math.floor(pts / 2) : 0;
  return Math.floor((pts * (ship.maxHits - ship.hits)) / 3);
}

export function victoryPoints(s: GameState): { imperial: number; traitor: number } {
  const sum = (side: Faction): number =>
    s.ships.filter((x) => x.faction !== side).reduce((acc, x) => acc + unitVP(x), 0);
  return { imperial: sum('imperial'), traitor: sum('traitor') };
}

export function scoreResult(score: { imperial: number; traitor: number }): Result {
  if (score.imperial > score.traitor) return 'imperial';
  if (score.traitor > score.imperial) return 'traitor';
  return 'draw';
}
