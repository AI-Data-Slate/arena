import type { Arc, Aspect, Heading } from './types.ts';

export interface Point {
  x: number;
  y: number;
}

const HEADING_VECTORS: Record<Heading, readonly [number, number]> = {
  0: [0, -1],
  45: [Math.SQRT1_2, -Math.SQRT1_2],
  90: [1, 0],
  135: [Math.SQRT1_2, Math.SQRT1_2],
  180: [0, 1],
  225: [-Math.SQRT1_2, Math.SQRT1_2],
  270: [-1, 0],
  315: [-Math.SQRT1_2, -Math.SQRT1_2],
};

const EPS = 1e-9;
const ANGLE_EPS = 1e-10;

export function normalizeHeading(deg: number): Heading {
  const norm = (((Math.round(deg / 45) * 45) % 360) + 360) % 360;
  return norm as Heading;
}

export function rotateHeading(heading: Heading, dir: 'port' | 'starboard'): Heading {
  return normalizeHeading(heading + (dir === 'port' ? -45 : 45));
}

export function headingVector(heading: Heading): readonly [number, number] {
  return HEADING_VECTORS[heading];
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Step 1 unit along `heading`, rejecting any step whose centre leaves [0, width] x [0, height].
 */
export function stepPosition(
  x: number,
  y: number,
  heading: Heading,
  boardWidth: number,
  boardHeight: number,
): { x: number; y: number; onBoard: boolean } {
  const [dx, dy] = headingVector(heading);
  let nx = x + dx;
  let ny = y + dy;
  if (nx < -EPS || nx > boardWidth + EPS || ny < -EPS || ny > boardHeight + EPS) {
    return { x, y, onBoard: false };
  }
  if (nx < 0) nx = 0;
  if (nx > boardWidth) nx = boardWidth;
  if (ny < 0) ny = 0;
  if (ny > boardHeight) ny = boardHeight;
  return { x: nx, y: ny, onBoard: true };
}

/**
 * Determine which quadrant arc of `from` contains `to` (RULES 1.5).
 * Boundaries 45 and 315 belong to prow; 135 and 225 belong to aft.
 */
export function arcOf(from: Point & { heading: Heading }, to: Point): Arc {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) < ANGLE_EPS && Math.abs(dy) < ANGLE_EPS) {
    return 'prow';
  }
  let bearing = (Math.atan2(dx, -dy) * 180) / Math.PI;
  bearing = ((bearing % 360) + 360) % 360;
  let rel = (((bearing - from.heading) % 360) + 360) % 360;

  // Snap exact float-ULP jitter near quadrant boundaries.
  for (const boundary of [0, 45, 135, 225, 315, 360]) {
    if (Math.abs(rel - boundary) < ANGLE_EPS) {
      rel = boundary === 360 ? 0 : boundary;
      break;
    }
  }

  if (rel <= 45 || rel >= 315) return 'prow';
  if (rel < 135) return 'starboard';
  if (rel <= 225) return 'aft';
  return 'port';
}

export interface AspectInfo {
  targetArc: Arc;
  aspect: Aspect;
  armourKey: 'prow' | 'flank' | 'aft';
  startColumn: 1 | 2;
}

/**
 * Compute target aspect, armour facing and battery starting column (RULES 1.6).
 */
export function aspectOf(target: Point & { heading: Heading }, shooter: Point): AspectInfo {
  const targetArc = arcOf(target, shooter);
  if (targetArc === 'prow') {
    return { targetArc, aspect: 'closing', armourKey: 'prow', startColumn: 2 };
  }
  if (targetArc === 'aft') {
    return { targetArc, aspect: 'away', armourKey: 'aft', startColumn: 2 };
  }
  return { targetArc, aspect: 'abeam', armourKey: 'flank', startColumn: 1 };
}
