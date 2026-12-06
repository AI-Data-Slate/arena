import { canWeaponTarget, getWeaponFireInfo, isCrippled } from './combat.ts';
import type { GameEngine } from './engine.ts';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  canStepForward,
  distance,
  stepPosition,
  turnHeading,
} from './geometry.ts';
import type { ShipState, SpecialOrder } from './types.ts';

export type AiAction =
  | { type: 'pick'; shipId: string }
  | { type: 'order'; order: SpecialOrder }
  | { type: 'move' }
  | { type: 'turn'; direction: 'port' | 'starboard' }
  | { type: 'fire'; weaponId: string; targetId: string }
  | { type: 'end' };

interface MovePlan {
  actions: Array<{ type: 'move' } | { type: 'turn'; direction: 'port' | 'starboard' }>;
  x: number;
  y: number;
  heading: number;
  score: number;
}

function expectedDamageAt(
  ship: ShipState,
  x: number,
  y: number,
  heading: number,
  enemies: ShipState[],
): number {
  const probe: ShipState = { ...ship, x, y, heading };
  let total = 0;
  for (const w of ship.weapons) {
    if (ship.disabledWeapons.includes(w.id)) continue;
    let bestW = 0;
    for (const enemy of enemies) {
      if (!canWeaponTarget(probe, w, enemy, null)) continue;
      const info = getWeaponFireInfo(probe, w, enemy, null);
      const hitProb = (7 - info.hitTarget) / 6;
      const priority = (enemy.isFlagship ? 1.45 : 1) * (enemy.hits <= 3 ? 1.25 : 1);
      const val = info.diceCount * hitProb * priority;
      if (val > bestW) bestW = val;
    }
    total += bestW;
  }
  return total;
}

function scorePose(
  ship: ShipState,
  x: number,
  y: number,
  heading: number,
  enemies: ShipState[],
): number {
  const dmg = expectedDamageAt(ship, x, y, heading, enemies);
  let nearestDist = 999;
  for (const e of enemies) {
    const d = distance({ x, y }, e);
    if (d < nearestDist) nearestDist = d;
  }
  const edgeMargin = Math.min(x, BOARD_WIDTH - x, y, BOARD_HEIGHT - y);
  const edgePenalty = edgeMargin < 4 ? (4 - edgeMargin) * 1.5 : 0;
  const rangeBonus = nearestDist <= 22 ? 2.5 : -nearestDist * 0.08;
  return dmg * 4 + rangeBonus - edgePenalty;
}

export function chooseAiShip(engine: GameEngine): ShipState | null {
  if (!engine.activeSide) return null;
  const candidates = engine.getUnactivatedShips(engine.activeSide);
  if (candidates.length === 0) return null;
  const enemies = engine.ships.filter((s) => s.faction !== engine.activeSide && !s.destroyed);
  if (enemies.length === 0) return candidates[0] ?? null;

  let best = candidates[0]!;
  let bestScore = -1e9;
  for (const ship of candidates) {
    const immediateDmg = expectedDamageAt(ship, ship.x, ship.y, ship.heading, enemies);
    const score = immediateDmg * 3 + (ship.isFlagship ? 1.2 : 0) + ship.points * 0.002;
    if (score > bestScore) {
      bestScore = score;
      best = ship;
    }
  }
  return best;
}

export function chooseAiOrder(engine: GameEngine, ship: ShipState): SpecialOrder | null {
  const enemies = engine.ships.filter((s) => s.faction !== ship.faction && !s.destroyed);
  if (enemies.length === 0) return null;

  let nearest = 999;
  for (const e of enemies) {
    const d = distance(ship, e);
    if (d < nearest) nearest = d;
  }

  if (isCrippled(ship) && ship.hits <= 3 && nearest <= 22) {
    return 'brace_for_impact';
  }
  if (nearest > 28) {
    return 'all_ahead_full';
  }
  const currentDmg = expectedDamageAt(ship, ship.x, ship.y, ship.heading, enemies);
  if (currentDmg >= 2.2) {
    return 'lock_on';
  }
  return null;
}

export function planAiMovement(
  engine: GameEngine,
): Array<{ type: 'move' } | { type: 'turn'; direction: 'port' | 'starboard' }> {
  const ship = engine.getActiveShip();
  const act = engine.activation;
  if (!ship || !act) return [];
  const enemies = engine.ships.filter((s) => s.faction !== ship.faction && !s.destroyed);
  if (enemies.length === 0) return [];

  const plans: MovePlan[] = [];

  const dfs = (
    x: number,
    y: number,
    heading: number,
    moved: number,
    turnsMade: number,
    distSinceTurn: number,
    actions: Array<{ type: 'move' } | { type: 'turn'; direction: 'port' | 'starboard' }>,
  ): void => {
    const canStep = moved < act.maxMove && canStepForward(x, y, heading);
    if (moved >= act.minMove || !canStep) {
      plans.push({
        actions: [...actions],
        x,
        y,
        heading,
        score: scorePose(ship, x, y, heading, enemies),
      });
    }

    if (turnsMade < act.maxTurns && distSinceTurn >= act.turnDistance) {
      for (const dir of ['port', 'starboard'] as const) {
        const nh = turnHeading(heading, dir);
        const nextActions = [...actions, { type: 'turn' as const, direction: dir }];
        const canStepAfter = moved < act.maxMove && canStepForward(x, y, nh);
        if (moved >= act.minMove || !canStepAfter) {
          plans.push({
            actions: nextActions,
            x,
            y,
            heading: nh,
            score: scorePose(ship, x, y, nh, enemies),
          });
        }
        if (canStepAfter) {
          const np = stepPosition(x, y, nh);
          dfs(np.x, np.y, nh, moved + 1, turnsMade + 1, 1, [...nextActions, { type: 'move' }]);
        }
      }
    }

    if (canStep) {
      const np = stepPosition(x, y, heading);
      dfs(np.x, np.y, heading, moved + 1, turnsMade, distSinceTurn + 1, [
        ...actions,
        { type: 'move' },
      ]);
    }
  };

  dfs(ship.x, ship.y, ship.heading, act.moved, act.turnsMade, act.distSinceLastTurn, []);

  if (plans.length === 0) return [];
  let best = plans[0]!;
  for (const p of plans) {
    if (p.score > best.score) {
      best = p;
    }
  }
  return best.actions;
}

export function chooseAiShot(engine: GameEngine): { weaponId: string; targetId: string } | null {
  const ship = engine.getActiveShip();
  const act = engine.activation;
  if (!ship || !act || !engine.canActiveShipFire()) return null;
  const enemies = engine.ships.filter((s) => s.faction !== ship.faction && !s.destroyed);

  for (const w of ship.weapons) {
    let bestTarget: ShipState | null = null;
    let bestScore = -1e9;
    for (const enemy of enemies) {
      if (!canWeaponTarget(ship, w, enemy, act)) continue;
      const info = getWeaponFireInfo(ship, w, enemy, act);
      const hitProb = (7 - info.hitTarget) / 6;
      const score =
        info.diceCount * hitProb * (enemy.isFlagship ? 1.5 : 1) * (enemy.hits <= 3 ? 1.3 : 1);
      if (score > bestScore) {
        bestScore = score;
        bestTarget = enemy;
      }
    }
    if (bestTarget) {
      return { weaponId: w.id, targetId: bestTarget.id };
    }
  }
  return null;
}
