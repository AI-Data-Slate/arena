// Movement search: every legal sequence of 1-unit steps and 45° turns for an activation,
// deduplicated by end pose (RULES 4).
import { onBoard, stepFrom, turnHeading } from '../engine/geometry';
import type { MoveLimits } from '../engine/stats';

export type MoveAction = 'forward' | 'port' | 'starboard';

export interface MoveOption {
  x: number;
  y: number;
  heading: number;
  actions: MoveAction[];
}

interface Node {
  x: number;
  y: number;
  heading: number;
  moved: number;
  since: number;
  turns: number;
  last: MoveAction | null;
  actions: MoveAction[];
}

/** Enumerate end poses reachable from a start pose under the given limits. */
export function enumerateMoves(
  start: { x: number; y: number; heading: number },
  lim: MoveLimits,
  already: { moved: number; since: number; turns: number } = { moved: 0, since: 0, turns: 0 },
): MoveOption[] {
  const ends = new Map<string, MoveOption>();
  const seen = new Set<string>();
  const stack: Node[] = [{ ...start, ...already, last: null, actions: [] }];
  while (stack.length) {
    const n = stack.pop()!;
    const key = `${n.x.toFixed(3)},${n.y.toFixed(3)},${n.heading},${n.moved},${Math.min(n.since, lim.turnDistance)},${n.turns}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const next = stepFrom(n.x, n.y, n.heading);
    const canStep = n.moved < lim.maxMove && onBoard(next.x, next.y);
    const minMet = n.moved >= lim.minMove || !onBoard(next.x, next.y);
    if (minMet) {
      const endKey = `${n.x.toFixed(3)},${n.y.toFixed(3)},${n.heading}`;
      const prev = ends.get(endKey);
      if (!prev || prev.actions.length > n.actions.length)
        ends.set(endKey, { x: n.x, y: n.y, heading: n.heading, actions: n.actions });
    }
    if (canStep)
      stack.push({
        ...n,
        x: next.x,
        y: next.y,
        moved: n.moved + 1,
        since: n.since + 1,
        last: 'forward',
        actions: [...n.actions, 'forward'],
      });
    if (n.turns < lim.turnsAllowed && n.since >= lim.turnDistance) {
      for (const dir of ['port', 'starboard'] as const) {
        // Turning straight back the other way on the spot is pointless.
        if (n.last && n.last !== 'forward' && n.last !== dir) continue;
        stack.push({
          ...n,
          heading: turnHeading(n.heading, dir),
          since: 0,
          turns: n.turns + 1,
          last: dir,
          actions: [...n.actions, dir],
        });
      }
    }
  }
  return [...ends.values()];
}
