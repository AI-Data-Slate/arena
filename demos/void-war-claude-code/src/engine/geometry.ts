// Board geometry: headings, steps, bearings, arcs and aspect (RULES 1.3 to 1.6).
import { BOARD_H, BOARD_W } from './data';
import type { Arc, Aspect } from './types';

const EPS = 1e-9;

export function normDeg(d: number): number {
  const r = d % 360;
  return r < 0 ? r + 360 : r;
}

/** Snap float noise (e.g. cos(90°) = 6e-17) without rounding real positions to a grid. */
function clean(v: number): number {
  const r = Math.round(v * 1e9) / 1e9;
  return Object.is(r, -0) ? 0 : r;
}

export function stepFrom(x: number, y: number, heading: number): { x: number; y: number } {
  const rad = (heading * Math.PI) / 180;
  return { x: clean(x + Math.sin(rad)), y: clean(y - Math.cos(rad)) };
}

export function onBoard(x: number, y: number): boolean {
  return x >= -EPS && x <= BOARD_W + EPS && y >= -EPS && y <= BOARD_H + EPS;
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/** Compass bearing from A to P, 0 = up, clockwise, in [0, 360). */
export function bearing(ax: number, ay: number, px: number, py: number): number {
  const deg = (Math.atan2(px - ax, -(py - ay)) * 180) / Math.PI;
  return normDeg(clean(deg));
}

export function arcOfBearing(rel: number): Arc {
  const r = normDeg(rel);
  if (r <= 45 || r >= 315) return 'prow';
  if (r < 135) return 'starboard';
  if (r <= 225) return 'aft';
  return 'port';
}

export interface Pose {
  x: number;
  y: number;
  heading: number;
}

/** Which arc of unit A contains point P (RULES 1.5). Coincident centres count as prow. */
export function arcOf(a: Pose, px: number, py: number): Arc {
  if (distance(a.x, a.y, px, py) < EPS) return 'prow';
  return arcOfBearing(bearing(a.x, a.y, px, py) - a.heading);
}

/** Aspect of a shot: which arc of the target contains the shooter (RULES 1.6). */
export function aspectOf(target: Pose, shooter: { x: number; y: number }): Aspect {
  const arc = arcOf(target, shooter.x, shooter.y);
  if (arc === 'prow') return 'closing';
  if (arc === 'aft') return 'away';
  return 'abeam';
}

export function turnHeading(heading: number, dir: 'port' | 'starboard'): number {
  return normDeg(heading + (dir === 'port' ? -45 : 45));
}
