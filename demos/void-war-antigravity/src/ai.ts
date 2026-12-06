import { buildShotPreview, canWeaponFireAt } from './combat.ts';
import { getShipClass } from './fleets.ts';
import { arcOf, distance, rotateHeading, stepPosition } from './geometry.ts';
import {
  getAliveUnits,
  getBaseSpeed,
  getCurrentLeadership,
  getUnactivatedUnits,
  isCrippled,
  otherFaction,
} from './movement.ts';
import type { Faction, GameState, Heading, OrderType, ShipState } from './types.ts';

export type MoveAction = 'forward' | 'port' | 'starboard';

export interface AiMovePlan {
  actions: MoveAction[];
  finalX: number;
  finalY: number;
  finalHeading: Heading;
  expectedDamage: number;
  score: number;
}

interface SearchNode {
  x: number;
  y: number;
  heading: Heading;
  moved: number;
  movedSinceTurn: number;
  turnsMade: number;
  actions: MoveAction[];
}

function targetPriorityWeight(target: ShipState): number {
  const cls = getShipClass(target.classId);
  const dmgRatio = 1 - target.hits / target.maxHits;
  const flagshipBonus = target.isFlagship ? 1.5 : 1.0;
  const shieldSoaked = target.blastMarkers >= cls.shields ? 1.25 : 1.0;
  return flagshipBonus * (1 + dmgRatio * 0.7) * shieldSoaked;
}

function expectedWeaponDamage(
  shooter: ShipState,
  pose: { x: number; y: number; heading: Heading },
  weaponIndex: number,
  target: ShipState,
  order: OrderType | null,
): number {
  const savedX = shooter.x;
  const savedY = shooter.y;
  const savedHeading = shooter.heading;
  const savedOrder = shooter.activeOrder;

  shooter.x = pose.x;
  shooter.y = pose.y;
  shooter.heading = pose.heading;
  shooter.activeOrder = order;

  let expected = 0;
  const cls = getShipClass(shooter.classId);
  const weapon = cls.weapons[weaponIndex];
  const dist = distance(shooter, target);
  if (
    weapon &&
    !shooter.disabledWeapons.includes(weaponIndex) &&
    !shooter.firedWeapons.includes(weaponIndex) &&
    !(weapon.type === 'lance' && order === 'all-ahead-full') &&
    order !== 'brace' &&
    dist <= weapon.range &&
    weapon.arcs.includes(arcOf(shooter, target))
  ) {
    const preview = buildShotPreview(shooter, weaponIndex, target);
    const singleHitChance =
      preview.weapon.type === 'lance' ? 3 / 6 : Math.max(1, 7 - preview.hitTarget) / 6;
    const hitChance =
      order === 'lock-on'
        ? singleHitChance + (1 - singleHitChance) * singleHitChance
        : singleHitChance;
    expected = preview.diceCount * hitChance;
  }

  shooter.x = savedX;
  shooter.y = savedY;
  shooter.heading = savedHeading;
  shooter.activeOrder = savedOrder;
  return expected;
}

function scorePose(
  state: GameState,
  ship: ShipState,
  node: SearchNode,
  enemies: ShipState[],
  order: OrderType | null,
): { expectedDamage: number; score: number } {
  const cls = getShipClass(ship.classId);
  let totalExpected = 0;
  let weightedDamage = 0;

  if (order !== 'brace') {
    for (let wIdx = 0; wIdx < cls.weapons.length; wIdx += 1) {
      if (ship.disabledWeapons.includes(wIdx) || ship.firedWeapons.includes(wIdx)) continue;
      let bestForWeapon = 0;
      let bestWeighted = 0;
      for (const enemy of enemies) {
        const exp = expectedWeaponDamage(ship, node, wIdx, enemy, order);
        if (exp > 0) {
          const weighted = exp * targetPriorityWeight(enemy);
          if (weighted > bestWeighted) {
            bestWeighted = weighted;
            bestForWeapon = exp;
          }
        }
      }
      totalExpected += bestForWeapon;
      weightedDamage += bestWeighted;
    }
  }

  // Evaluate positioning for current/next turn: closing distance and wall avoidance.
  const flagship = enemies.find((e) => e.isFlagship) ?? enemies[0];
  let nearestDist = Infinity;
  let nearestEnemy = flagship;
  for (const enemy of enemies) {
    const d = distance(node, enemy);
    if (d < nearestDist) {
      nearestDist = d;
      nearestEnemy = enemy;
    }
  }

  // Check runway ahead so AI avoids pointing straight into a board boundary.
  let runway = 0;
  let rx = node.x;
  let ry = node.y;
  for (let i = 0; i < 8; i += 1) {
    const next = stepPosition(rx, ry, node.heading, state.boardWidth, state.boardHeight);
    if (!next.onBoard) break;
    rx = next.x;
    ry = next.y;
    runway += 1;
  }
  const minNext = Math.floor(getBaseSpeed(ship) / 2);
  const wallPenalty = runway < minNext + 1 ? -18 : runway < minNext + 3 ? -4 : 0;

  // Center control keeps broadsides open on future turns.
  const centerDist = Math.hypot(node.x - state.boardWidth / 2, node.y - state.boardHeight / 2);
  const centerBonus = -centerDist * 0.12;

  // Ideal engagement distance depends on ship armament (broadsides want 8..20, prow wants 8..22).
  const hasBroadside = cls.weapons.some(
    (w) => w.arcs.includes('port') || w.arcs.includes('starboard'),
  );
  const idealDist = hasBroadside ? 14 : 11;
  const distScore = nearestEnemy ? -Math.abs(nearestDist - idealDist) * 0.45 : 0;

  // Reward aligning strongest firing arc toward the primary target even if out of range.
  let arcAlignmentBonus = 0;
  if (nearestEnemy) {
    const arc = arcOf({ x: node.x, y: node.y, heading: node.heading }, nearestEnemy);
    if (hasBroadside && (arc === 'port' || arc === 'starboard')) {
      arcAlignmentBonus += 2.5;
    } else if (!hasBroadside && arc === 'prow') {
      arcAlignmentBonus += 3.0;
    }
    // Slight bonus for presenting prow armour to the nearest foe.
    const enemyArc = arcOf(nearestEnemy, node);
    if (arc === 'prow' && cls.armour.prow >= 5 && enemyArc !== 'aft') {
      arcAlignmentBonus += 0.6;
    }
  }

  const score =
    weightedDamage * 14 +
    distScore +
    arcAlignmentBonus +
    wallPenalty +
    centerBonus -
    node.actions.length * 0.01;

  return { expectedDamage: totalExpected, score };
}

export function planBestMove(
  state: GameState,
  ship: ShipState,
  orderOverride?: OrderType | null,
  bonusSpeedOverride?: number,
): AiMovePlan {
  const order = orderOverride === undefined ? ship.activeOrder : orderOverride;
  const enemies = getAliveUnits(state, otherFaction(ship.faction));
  const cls = getShipClass(ship.classId);

  const baseSpeed = getBaseSpeed(ship);
  const bonus = order === 'all-ahead-full' ? (bonusSpeedOverride ?? (ship.speedBonus || 3)) : 0;
  const maxMove = baseSpeed + bonus;
  const minMove = order === 'all-ahead-full' ? baseSpeed : Math.floor(baseSpeed / 2);
  const maxTurns =
    order === 'all-ahead-full' || order === 'lock-on'
      ? 0
      : cls.turns + (order === 'come-to-new-heading' ? 1 : 0);
  const turnDist = order === 'come-to-new-heading' ? 0 : cls.turnDistance;

  const start: SearchNode = {
    x: ship.x,
    y: ship.y,
    heading: ship.heading,
    moved: ship.moved,
    movedSinceTurn: ship.movedSinceTurn,
    turnsMade: ship.turnsMade,
    actions: [],
  };

  const queue: SearchNode[] = [start];
  const visited = new Set<string>();
  let best: AiMovePlan | null = null;
  let expansions = 0;

  while (queue.length > 0 && expansions < 1400) {
    const cur = queue.shift()!;
    expansions += 1;

    const key = `${Math.round(cur.x * 100)},${Math.round(cur.y * 100)},${cur.heading},${cur.turnsMade},${Math.min(cur.movedSinceTurn, turnDist)}`;
    if (visited.has(key)) continue;
    visited.add(key);

    const ahead = stepPosition(cur.x, cur.y, cur.heading, state.boardWidth, state.boardHeight);
    const minMet = cur.moved >= minMove || !ahead.onBoard;

    if (minMet) {
      const evaluated = scorePose(state, ship, cur, enemies, order);
      if (!best || evaluated.score > best.score) {
        best = {
          actions: cur.actions,
          finalX: cur.x,
          finalY: cur.y,
          finalHeading: cur.heading,
          expectedDamage: evaluated.expectedDamage,
          score: evaluated.score,
        };
      }
    }

    if (cur.moved < maxMove && ahead.onBoard) {
      queue.push({
        x: ahead.x,
        y: ahead.y,
        heading: cur.heading,
        moved: cur.moved + 1,
        movedSinceTurn: cur.movedSinceTurn + 1,
        turnsMade: cur.turnsMade,
        actions: [...cur.actions, 'forward'],
      });
    }

    if (cur.turnsMade < maxTurns && cur.movedSinceTurn >= turnDist) {
      const last = cur.actions[cur.actions.length - 1];
      for (const dir of ['port', 'starboard'] as const) {
        if ((dir === 'port' && last === 'starboard') || (dir === 'starboard' && last === 'port')) {
          continue;
        }
        queue.push({
          x: cur.x,
          y: cur.y,
          heading: rotateHeading(cur.heading, dir),
          moved: cur.moved,
          movedSinceTurn: 0,
          turnsMade: cur.turnsMade + 1,
          actions: [...cur.actions, dir],
        });
      }
    }
  }

  return (
    best ?? {
      actions: [],
      finalX: ship.x,
      finalY: ship.y,
      finalHeading: ship.heading,
      expectedDamage: 0,
      score: 0,
    }
  );
}

/** Choose which unactivated AI ship acts next (highest tactical impact first). */
export function chooseAiUnit(state: GameState, aiFaction: Faction): ShipState | undefined {
  const ready = getUnactivatedUnits(state, aiFaction);
  if (ready.length === 0) return undefined;
  if (ready.length === 1) return ready[0];

  let chosen = ready[0];
  let bestPriority = -Infinity;
  for (const unit of ready) {
    const plan = planBestMove(state, unit, null);
    const urgency = (1 - unit.hits / unit.maxHits) * 4 + (unit.isFlagship ? 1.5 : 0);
    const priority = plan.expectedDamage * 10 + urgency + plan.score * 0.1;
    if (priority > bestPriority) {
      bestPriority = priority;
      chosen = unit;
    }
  }
  return chosen;
}

/** Decide whether the AI ship should attempt a special order before moving. */
export function chooseAiOrder(state: GameState, ship: ShipState): OrderType | null {
  const ld = getCurrentLeadership(ship);
  if (ld < 6) return null; // Very low Ld is rarely worth risking unless desperate.

  const enemies = getAliveUnits(state, otherFaction(ship.faction));
  if (enemies.length === 0) return null;

  const normalPlan = planBestMove(state, ship, null);
  const nearestEnemyDist = Math.min(...enemies.map((e) => distance(ship, e)));
  const crippledOrLow = isCrippled(ship) || ship.hits <= Math.ceil(ship.maxHits * 0.45);
  const unactivatedEnemies = enemies.filter((e) => !e.activated).length;

  // 1. Brace if crippled/low under fire, or if completely out of action & enemies are near.
  if (
    crippledOrLow &&
    unactivatedEnemies > 0 &&
    nearestEnemyDist <= 28 &&
    normalPlan.expectedDamage < 2.2
  ) {
    return 'brace';
  }
  if (normalPlan.expectedDamage === 0 && nearestEnemyDist <= 26 && unactivatedEnemies > 0) {
    return 'brace';
  }

  // 2. Lock On if a strong shot is available straight ahead (no turns needed).
  const lockPlan = planBestMove(state, ship, 'lock-on');
  if (
    lockPlan.expectedDamage >= 1.1 &&
    lockPlan.expectedDamage > normalPlan.expectedDamage * 1.22 &&
    ld >= 7
  ) {
    return 'lock-on';
  }

  // 3. Come to New Heading if extra turn / zero turnDistance enables much better firing angle.
  const ctnhPlan = planBestMove(state, ship, 'come-to-new-heading');
  if (ctnhPlan.score > normalPlan.score + 5 && ld >= 7) {
    return 'come-to-new-heading';
  }

  // 4. All Ahead Full if no enemy can be hit normally and ship has clear runway ahead.
  if (normalPlan.expectedDamage < 0.15 && nearestEnemyDist > 22) {
    const base = getBaseSpeed(ship);
    let rx = ship.x;
    let ry = ship.y;
    let clear = true;
    for (let i = 0; i < base + 3; i += 1) {
      const next = stepPosition(rx, ry, ship.heading, state.boardWidth, state.boardHeight);
      if (!next.onBoard) {
        clear = false;
        break;
      }
      rx = next.x;
      ry = next.y;
    }
    if (clear) {
      const aafPlan = planBestMove(state, ship, 'all-ahead-full', 3);
      if (aafPlan.score > normalPlan.score + 1.5) {
        return 'all-ahead-full';
      }
    }
  }

  return null;
}

/** Pick the highest-value valid enemy target for an AI ship's specific weapon. */
export function chooseAiWeaponTarget(
  state: GameState,
  shooter: ShipState,
  weaponIndex: number,
): ShipState | undefined {
  const enemies = getAliveUnits(state, otherFaction(shooter.faction));
  let bestTarget: ShipState | undefined;
  let bestScore = -Infinity;

  for (const enemy of enemies) {
    if (!canWeaponFireAt(state, shooter, weaponIndex, enemy)) continue;
    const preview = buildShotPreview(shooter, weaponIndex, enemy);
    const p = preview.weapon.type === 'lance' ? 0.5 : Math.max(1, 7 - preview.hitTarget) / 6;
    const effP = preview.rerollMisses ? p + (1 - p) * p : p;
    const score = preview.diceCount * effP * targetPriorityWeight(enemy);
    if (score > bestScore) {
      bestScore = score;
      bestTarget = enemy;
    }
  }
  return bestTarget;
}
