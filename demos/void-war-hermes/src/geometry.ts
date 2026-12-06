import type { Arc, Aspect, ShipState } from './types.ts';

export const BOARD_WIDTH = 60;
export const BOARD_HEIGHT = 40;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function normalizeAngle(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

/** Heading 0 is up (0, -1), increasing clockwise in 45° steps. */
export function headingVector(heading: number): { dx: number; dy: number } {
  const rad = normalizeAngle(heading) * DEG_TO_RAD;
  return {
    dx: Math.sin(rad),
    dy: -Math.cos(rad),
  };
}

export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Angle in [0, 360) from point `from` to `to` in board coordinates
 * (0 = up / -y, 90 = right / +x, 180 = down / +y, 270 = left / -x).
 */
export function bearingDeg(from: { x: number; y: number }, to: { x: number; y: number }): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return 0;
  const rad = Math.atan2(dx, -dy);
  return normalizeAngle(rad * RAD_TO_DEG);
}

/**
 * Arc of `target` relative to `origin`'s heading (RULES.md §1.5).
 * Distance 0 counts as prow.
 */
export function arcToPoint(
  origin: { x: number; y: number; heading: number },
  target: { x: number; y: number },
): Arc {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  if (Math.hypot(dx, dy) < 1e-9) {
    return 'prow';
  }
  const rel = normalizeAngle(bearingDeg(origin, target) - origin.heading);
  if (rel <= 45 || rel >= 315) return 'prow';
  if (rel > 45 && rel < 135) return 'starboard';
  if (rel >= 135 && rel <= 225) return 'aft';
  return 'port';
}

/**
 * Target aspect relative to incoming fire from `shooter` (RULES.md §1.6).
 */
export function targetAspect(
  shooter: { x: number; y: number },
  target: { x: number; y: number; heading: number },
): Aspect {
  const incomingArc = arcToPoint(target, shooter);
  if (incomingArc === 'prow') return 'closing';
  if (incomingArc === 'aft') return 'away';
  return 'abeam';
}

export function aspectArmour(ship: ShipState, aspect: Aspect): number {
  if (aspect === 'closing') return ship.armour.prow;
  if (aspect === 'away') return ship.armour.aft;
  return ship.armour.flank;
}

export function aspectBaseColumn(aspect: Aspect): number {
  return aspect === 'abeam' ? 1 : 2;
}

export function isOnBoard(
  x: number,
  y: number,
  width = BOARD_WIDTH,
  height = BOARD_HEIGHT,
): boolean {
  return x >= -1e-6 && x <= width + 1e-6 && y >= -1e-6 && y <= height + 1e-6;
}

export function clampToBoard(
  x: number,
  y: number,
  width = BOARD_WIDTH,
  height = BOARD_HEIGHT,
): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(width, Math.round(x * 1000) / 1000)),
    y: Math.max(0, Math.min(height, Math.round(y * 1000) / 1000)),
  };
}

export function stepPosition(
  x: number,
  y: number,
  heading: number,
  units = 1,
): { x: number; y: number } {
  const { dx, dy } = headingVector(heading);
  return {
    x: Math.round((x + dx * units) * 1000) / 1000,
    y: Math.round((y + dy * units) * 1000) / 1000,
  };
}

export function canStepForward(
  x: number,
  y: number,
  heading: number,
  width = BOARD_WIDTH,
  height = BOARD_HEIGHT,
): boolean {
  const next = stepPosition(x, y, heading, 1);
  return isOnBoard(next.x, next.y, width, height);
}

export function turnHeading(heading: number, dir: 'port' | 'starboard'): number {
  return normalizeAngle(heading + (dir === 'starboard' ? 45 : -45));
}
