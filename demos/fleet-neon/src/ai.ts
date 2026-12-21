import { ORDERS, SHIP_CLASSES, WORLD_H, WORLD_W } from './data';
import { canFireWeapon, evaluateFiringOdds, getValidTargetsForWeapon } from './combat';
import { buildManoeuvrePath, dist, getMovementEnvelope, normalizeAngle } from './geometry';
import type { SeededRng } from './rng';
import type {
  BattleState,
  CommandOrder,
  FactionId,
  ManoeuvrePath,
  Ship,
  WeaponSpec,
} from './types';

export interface AiMoveDecision {
  ship: Ship;
  order: CommandOrder;
  path: ManoeuvrePath;
}

export interface AiFireAction {
  weapon: WeaponSpec;
  target: Ship;
  aimAngle?: number;
}

const CANDIDATE_ORDERS: CommandOrder[] = ['standard', 'ahead', 'hard_turn', 'lock_on', 'brace'];

/**
 * Selects which unactivated ship of `faction` to activate next, and plots its optimal order + course.
 */
export function chooseAiActivation(
  state: BattleState,
  faction: FactionId,
  rng: SeededRng,
): AiMoveDecision | null {
  const ready = state.ships.filter((s) => !s.destroyed && !s.activated && s.faction === faction);
  if (ready.length === 0) return null;

  const enemies = state.ships.filter((s) => !s.destroyed && s.faction !== faction);
  if (enemies.length === 0) return null;

  let bestOverall: { decision: AiMoveDecision; score: number } | null = null;

  for (const ship of ready) {
    const bestForShip = evaluateBestMoveForShip(ship, state, enemies, rng);
    // Slight priority boost for capitals & threatened ships so big guns seize initiative
    const spec = SHIP_CLASSES[ship.classId];
    const sizePriority = spec.size === 'capital' ? 4.5 : spec.size === 'cruiser' ? 2.0 : 0;
    const urgency = ship.shields === 0 && ship.hull < ship.maxHull * 0.65 ? 3.5 : 0;
    const total = bestForShip.score + sizePriority + urgency + rng.next() * 0.15;

    if (!bestOverall || total > bestOverall.score) {
      bestOverall = {
        decision: { ship, order: bestForShip.order, path: bestForShip.path },
        score: total,
      };
    }
  }

  return bestOverall?.decision ?? null;
}

function evaluateBestMoveForShip(
  ship: Ship,
  state: BattleState,
  enemies: Ship[],
  rng: SeededRng,
): { order: CommandOrder; path: ManoeuvrePath; score: number } {
  const spec = SHIP_CLASSES[ship.classId];
  let bestScore = -Infinity;
  let bestOrder: CommandOrder = 'standard';
  let bestPath = buildManoeuvrePath(ship, 'standard', state, spec.minSpeed, 0);

  const speedFracs = [0.05, 0.5, 0.96];
  const turnFracs = [-1.0, -0.55, 0, 0.55, 1.0];

  for (const order of CANDIDATE_ORDERS) {
    // Only consider Brace when hurt or out of shields
    if (order === 'brace' && ship.shields >= Math.ceil(ship.maxShields * 0.6) && ship.hull > ship.maxHull * 0.6) {
      continue;
    }

    const env = getMovementEnvelope(ship, order, state);

    for (const sf of speedFracs) {
      const speed = env.minSpeed + (env.maxSpeed - env.minSpeed) * sf;
      for (const tf of turnFracs) {
        const chord = env.maxChordRad * tf;
        const path = buildManoeuvrePath(ship, order, state, speed, chord);
        const score = scoreCandidatePath(ship, order, path, state, enemies) + rng.next() * 0.08;
        if (score > bestScore) {
          bestScore = score;
          bestOrder = order;
          bestPath = path;
        }
      }
    }
  }

  return { order: bestOrder, path: bestPath, score: bestScore };
}

function scoreCandidatePath(
  ship: Ship,
  order: CommandOrder,
  path: ManoeuvrePath,
  state: BattleState,
  enemies: Ship[],
): number {
  let score = 0;

  // Hard avoidance of planets and board edges
  if (path.hitsPlanet) score -= 500;
  if (path.outOfBounds) score -= 420;

  // Keep comfortable margin from edges so ships smoothly wheel back into battle
  const edgeMargin = Math.min(
    path.endX,
    WORLD_W - path.endX,
    path.endY,
    WORLD_H - path.endY,
  );
  if (edgeMargin < 145) score -= (145 - edgeMargin) * 0.35;

  // Mild asteroid caution unless bracing or desperate
  if (path.hitsAsteroid) score -= order === 'ahead' ? 14 : 7;

  // Nebula & slingshot bonuses
  if (path.inNebula) score += ship.shields < ship.maxShields ? 7 : 3.5;
  if (path.inGravityWell) score += 3;

  // Avoid overlapping friendly ships tightly
  for (const ally of state.ships) {
    if (ally.destroyed || ally.id === ship.id || ally.faction !== ship.faction) continue;
    const sep = dist(path.endX, path.endY, ally.x, ally.y);
    if (sep < 58) score -= (58 - sep) * 0.45;
  }

  // Avoid sitting directly on incoming hostile torpedo paths
  for (const ord of state.ordnance) {
    if (!ord.alive || ord.faction === ship.faction || ord.kind !== 'torpedo') continue;
    const futureX = ord.x + Math.cos(ord.angle) * ord.speed * 0.65;
    const futureY = ord.y + Math.sin(ord.angle) * ord.speed * 0.65;
    const dOrd = dist(path.endX, path.endY, futureX, futureY);
    if (dOrd < 70) score -= 18;
  }

  // Evaluate Offensive Potential from this end pose!
  const spec = SHIP_CLASSES[ship.classId];
  const ordSpec = ORDERS[order];
  let totalExpectedDmg = 0;
  let weaponsInArc = 0;

  if (ordSpec.canFire) {
    for (const w of spec.weapons) {
      if ((ship.cooldowns[w.id] ?? 0) > 0) continue;

      let bestWValue = 0;
      for (const enemy of enemies) {
        const odds = evaluateFiringOdds(ship, w, enemy, state, {
          x: path.endX,
          y: path.endY,
          angle: path.endAngle,
          order,
        });
        if (!odds.inArc || !odds.inRange || odds.blockedByPlanet) continue;

        let val = odds.expectedHits * (w.kind === 'lance' ? 5.8 : w.kind === 'bomber' ? 6.2 : 4.5);
        // Huge reward for finishing off wounded ships & killing capitals!
        if (odds.killChance > 0.35) val += odds.killChance * 26;
        if (enemy.hull <= enemy.maxHull * 0.5) val *= 1.25;
        if (enemy.shields === 0) val *= 1.18;
        if (SHIP_CLASSES[enemy.classId].size === 'capital') val *= 1.15;
        if (odds.rangeBand === 'close') val += 3.5;

        if (val > bestWValue) bestWValue = val;
      }

      if (bestWValue > 0) {
        totalExpectedDmg += bestWValue;
        weaponsInArc++;
      }
    }
  } else if (order === 'brace') {
    // Brace value scales with nearby enemy threat and low shields/hull
    const closeThreats = enemies.filter((e) => dist(path.endX, path.endY, e.x, e.y) < 480).length;
    const missingShields = ship.maxShields - ship.shields;
    score += closeThreats * 5.5 + missingShields * 4.5;
    if (ship.hull <= ship.maxHull * 0.5) score += 10;
  }

  score += totalExpectedDmg;
  if (weaponsInArc >= 2) score += 7; // Reward lining up prow + broadside or dual broadsides!

  // Positioning toward nearest enemy & center so ships keep brawling dynamically
  let nearestDist = Infinity;
  for (const e of enemies) {
    const d = dist(path.endX, path.endY, e.x, e.y);
    if (d < nearestDist) {
      nearestDist = d;
    }
  }

  // Faction doctrine preference: Solaris loves close broadsides (~240u); Veylan loves ~320u lance & flank
  const idealDist = ship.faction === 'solaris' ? 235 : 310;
  const distErr = Math.abs(nearestDist - idealDist);
  score -= distErr * 0.032;

  // Reward keeping nose oriented usefully for NEXT turn (towards center of enemy fleet)
  const avgEx = enemies.reduce((a, e) => a + e.x, 0) / enemies.length;
  const avgEy = enemies.reduce((a, e) => a + e.y, 0) / enemies.length;
  const toEnemies = Math.atan2(avgEy - path.endY, avgEx - path.endX);
  const headingDiff = Math.abs(normalizeAngle(toEnemies - path.endAngle));
  // Broadside ships like ~75-90 deg OR 0 deg; prow lance ships love 0 deg
  const hasBigLance = spec.weapons.some((w) => w.kind === 'lance' && w.dice >= 3);
  if (hasBigLance) {
    score += (Math.PI - headingDiff) * 2.4;
  } else {
    // Slight preference to stay angled forward-quarter rather than flying away
    score += (Math.PI - headingDiff) * 1.4;
  }

  // Relay Beacon control!
  for (const b of state.beacons) {
    const dBeacon = dist(path.endX, path.endY, b.x, b.y);
    const needBeacon = b.controller !== ship.faction;
    if (dBeacon <= b.radius + spec.radius) {
      score += needBeacon ? 16 : 6;
    } else if (needBeacon && dBeacon < 360) {
      score += (360 - dBeacon) * 0.025;
    }
  }

  return score;
}

/**
 * Picks all weapon fires & ordnance launches for an AI ship that has just completed its move.
 */
export function chooseAiFiringActions(ship: Ship, state: BattleState): AiFireAction[] {
  const spec = SHIP_CLASSES[ship.classId];
  if (!ORDERS[ship.order].canFire) return [];

  const actions: AiFireAction[] = [];

  for (const weapon of spec.weapons) {
    if (!canFireWeapon(ship, weapon)) continue;
    const candidates = getValidTargetsForWeapon(ship, weapon, state);
    if (candidates.length === 0) continue;

    // Pick best target
    candidates.sort((a, b) => {
      const scoreTarget = (item: { target: Ship; odds: ReturnType<typeof evaluateFiringOdds> }) => {
        let s = item.odds.expectedHits * 10;
        if (item.odds.killChance > 0.3) s += item.odds.killChance * 55;
        if (item.target.shields === 0) s += 8;
        if (item.target.hull <= item.target.maxHull * 0.5) s += 10;
        if (SHIP_CLASSES[item.target.classId].size === 'capital') s += 6;
        return s;
      };
      return scoreTarget(b) - scoreTarget(a);
    });

    const chosen = candidates[0]!;
    let aimAngle: number | undefined;
    if (weapon.kind === 'torpedo') {
      // Slight lead prediction ahead of enemy's current bow heading
      const enemySpec = SHIP_CLASSES[chosen.target.classId];
      const lead = Math.min(95, chosen.odds.distance * 0.22);
      const predX = chosen.target.x + Math.cos(chosen.target.angle) * Math.min(lead, enemySpec.minSpeed);
      const predY = chosen.target.y + Math.sin(chosen.target.angle) * Math.min(lead, enemySpec.minSpeed);
      aimAngle = Math.atan2(predY - ship.y, predX - ship.x);
    }

    actions.push({ weapon, target: chosen.target, aimAngle });
  }

  return actions;
}
