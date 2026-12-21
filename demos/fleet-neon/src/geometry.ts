import { ORDERS, SHIP_CLASSES, WORLD_H, WORLD_W } from './data';
import type {
  BattleState,
  CommandOrder,
  ManoeuvrePath,
  Ship,
  Vec2,
  WeaponSpec,
} from './types';

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * Effective movement envelope for a ship given its current order, crits, and gravity slingshot.
 */
export function getMovementEnvelope(
  ship: Ship,
  order: CommandOrder,
  state: BattleState,
): { minSpeed: number; maxSpeed: number; maxChordRad: number; maxTurnRad: number; slingshotBonus: number } {
  const spec = SHIP_CLASSES[ship.classId];
  const ord = ORDERS[order];
  const thrusterCrit = ship.crits.some((c) => c.id === 'thrusters');
  const crippled = ship.hull <= spec.maxHull * 0.5;

  // Check if ship starts inside a planet's gravity well -> Slingshot +65u speed!
  const inGravity = state.scenario.planets.some(
    (p) => dist(ship.x, ship.y, p.x, p.y) <= p.gravityRadius,
  );
  const slingshotBonus = inGravity ? 65 : 0;

  const crippleMult = crippled ? 0.85 : 1.0;
  const minSpeed = Math.round(spec.minSpeed * ord.minSpeedMult * crippleMult);
  const maxSpeed = Math.round(spec.maxSpeed * ord.speedMult * crippleMult + slingshotBonus);

  const rawTurnDeg = spec.maxTurnDeg * ord.turnMult * (thrusterCrit ? 0.6 : 1.0);
  const maxTurnRad = clamp(rawTurnDeg, 18, 125) * DEG2RAD;
  // Chord limit chosen so quadratic Bezier end tangent matches maxTurnRad smoothly
  const maxChordRad = clamp(maxTurnRad * 0.6, 12 * DEG2RAD, 66 * DEG2RAD);

  return { minSpeed, maxSpeed, maxChordRad, maxTurnRad, slingshotBonus };
}

/**
 * Computes a smooth tangent-continuous Bezier manoeuvre curve from ship's current pose
 * to polar (distance, chordRelAngle) within its legal movement fan.
 */
export function buildManoeuvrePath(
  ship: Ship,
  order: CommandOrder,
  state: BattleState,
  targetDistance: number,
  targetChordRel: number,
): ManoeuvrePath {
  const env = getMovementEnvelope(ship, order, state);
  const d = clamp(targetDistance, env.minSpeed, env.maxSpeed);
  const chordRel = clamp(targetChordRel, -env.maxChordRad, env.maxChordRad);

  const startX = ship.x;
  const startY = ship.y;
  const startAngle = ship.angle;

  const chordAngle = startAngle + chordRel;
  const endX = startX + Math.cos(chordAngle) * d;
  const endY = startY + Math.sin(chordAngle) * d;

  // Control point straight ahead along current heading for tangent departure
  const ctrlDist = d * 0.46;
  const ctrlX = startX + Math.cos(startAngle) * ctrlDist;
  const ctrlY = startY + Math.sin(startAngle) * ctrlDist;

  const endAngle = Math.atan2(endY - ctrlY, endX - ctrlX);

  const samples = 14;
  const points: Vec2[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const u = 1 - t;
    points.push({
      x: u * u * startX + 2 * u * t * ctrlX + t * t * endX,
      y: u * u * startY + 2 * u * t * ctrlY + t * t * endY,
    });
  }

  const shipRadius = SHIP_CLASSES[ship.classId].radius * 0.75;
  let hitsPlanet = false;
  let hitsAsteroid = false;
  for (const pt of points) {
    for (const p of state.scenario.planets) {
      if (dist(pt.x, pt.y, p.x, p.y) < p.radius + shipRadius) hitsPlanet = true;
    }
    for (const a of state.scenario.asteroids) {
      if (dist(pt.x, pt.y, a.x, a.y) < a.radius * 0.88 + shipRadius * 0.5) hitsAsteroid = true;
    }
  }

  const inGravityWell = state.scenario.planets.some(
    (p) => dist(endX, endY, p.x, p.y) <= p.gravityRadius && dist(endX, endY, p.x, p.y) >= p.radius,
  );
  const inNebula = state.scenario.nebulae.some((n) => dist(endX, endY, n.x, n.y) <= n.radius);
  const margin = 42;
  const outOfBounds =
    endX < margin || endX > WORLD_W - margin || endY < margin || endY > WORLD_H - margin;

  return {
    startX,
    startY,
    startAngle,
    ctrlX,
    ctrlY,
    endX,
    endY,
    endAngle,
    distance: d,
    points,
    hitsPlanet,
    hitsAsteroid,
    inGravityWell,
    inNebula,
    outOfBounds,
  };
}

/**
 * Maps a cursor world point (wx, wy) onto the closest legal manoeuvre inside the fan.
 */
export function manoeuvreFromPoint(
  ship: Ship,
  order: CommandOrder,
  state: BattleState,
  wx: number,
  wy: number,
): ManoeuvrePath {
  const d = dist(ship.x, ship.y, wx, wy);
  const rel = normalizeAngle(Math.atan2(wy - ship.y, wx - ship.x) - ship.angle);
  return buildManoeuvrePath(ship, order, state, d, rel);
}

/**
 * Checks if a world point lies inside the interactive movement fan (with gentle padding for clicks).
 */
export function isPointNearFan(
  ship: Ship,
  order: CommandOrder,
  state: BattleState,
  wx: number,
  wy: number,
): boolean {
  const env = getMovementEnvelope(ship, order, state);
  const d = dist(ship.x, ship.y, wx, wy);
  if (d < Math.max(25, env.minSpeed - 38) || d > env.maxSpeed + 46) return false;
  const rel = Math.abs(normalizeAngle(Math.atan2(wy - ship.y, wx - ship.x) - ship.angle));
  return rel <= env.maxChordRad + 14 * DEG2RAD;
}

/**
 * Returns the center angle offset for a weapon arc relative to ship heading.
 */
export function arcCenterOffset(arc: WeaponSpec['arc']): number {
  switch (arc) {
    case 'prow':
      return 0;
    case 'port':
      return -Math.PI / 2;
    case 'starboard':
      return Math.PI / 2;
    case 'all':
      return 0;
  }
}

/**
 * Tests whether target point (tx, ty) falls inside weapon's firing arc from pose (sx, sy, sAngle).
 */
export function isInWeaponArc(
  sx: number,
  sy: number,
  sAngle: number,
  weapon: WeaponSpec,
  tx: number,
  ty: number,
): boolean {
  if (weapon.arc === 'all') return true;
  const bearing = Math.atan2(ty - sy, tx - sx);
  const arcCenter = sAngle + arcCenterOffset(weapon.arc);
  const diff = Math.abs(normalizeAngle(bearing - arcCenter));
  return diff <= weapon.halfAngleDeg * DEG2RAD + 0.025; // tiny forgiving bevel
}

/**
 * Distance from circle center (cx, cy) to segment (ax, ay)-(bx, by).
 */
export function pointToSegmentDist(
  cx: number,
  cy: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return Math.hypot(cx - ax, cy - ay);
  const t = clamp(((cx - ax) * vx + (cy - ay) * vy) / lenSq, 0, 1);
  return Math.hypot(cx - (ax + t * vx), cy - (ay + t * vy));
}

export function isBlockedByPlanet(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  state: BattleState,
): boolean {
  for (const p of state.scenario.planets) {
    if (pointToSegmentDist(p.x, p.y, ax, ay, bx, by) < p.radius * 0.94) return true;
  }
  return false;
}

export function hasLineCover(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  state: BattleState,
): boolean {
  for (const a of state.scenario.asteroids) {
    if (pointToSegmentDist(a.x, a.y, ax, ay, bx, by) < a.radius * 0.85) return true;
  }
  for (const n of state.scenario.nebulae) {
    if (dist(bx, by, n.x, n.y) <= n.radius) return true;
  }
  return false;
}
