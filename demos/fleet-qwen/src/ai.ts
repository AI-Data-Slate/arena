// Ember Lanes — AI admiral. Deterministic (no RNG; ties broken by ship id).
import {
  BattleState,
  Ship,
  Side,
  reachable,
  pathTo,
  applyMove,
  hexDist,
  hexToPixel,
  arcAngleDeg,
  canFire,
  Odds,
  hexInfo,
  losClear,
  DIRS,
  key,
} from './rules';

export interface AIOrder {
  shipId: number;
  q: number;
  r: number;
  heading: number;
  steps: Array<{ kind: 'turn' | 'move'; q: number; r: number; heading: number }>;
  targetId: number | null;
}

const valueOf = (s: Ship): number => {
  const base = s.cls === 'capital' ? 3 : s.cls === 'cruiser' ? 2 : 1;
  return base * (1 + (s.hullMax - s.hull) / s.hullMax); // focus fire on wounded
};

function positionScore(b: BattleState, ship: Ship, q: number, r: number, heading: number): number {
  let score = 0;
  // spires: prize them
  for (const sp of b.spires) {
    const d = hexDist(q, r, sp.q, sp.r);
    if (d <= 1) score += sp.controller === ship.side ? 20 : 45;
    else if (d <= 2 && sp.controller !== enemyOf(ship.side, b)) score += 12;
  }
  // nebula: hide when hurt
  const info = hexInfo(b, q, r);
  if (info && info.kind === 'nebula' && ship.hull < ship.hullMax * 0.5) score += 10;
  // rocks give cover: adjacent rock reduces exposure a little
  for (const d of DIRS) {
    const n = hexInfo(b, q + d[0], r + d[1]);
    if (n && (n.kind === 'rock' || n.kind === 'moon')) score += 3;
  }
  // don't hug the enemy with small ships
  let nearest = 99;
  for (const s of b.ships) {
    if (!s.alive || s.side === ship.side) continue;
    nearest = Math.min(nearest, hexDist(q, r, s.q, s.r));
  }
  if (ship.cls === 'corvette' || ship.cls === 'frigate') {
    if (nearest <= 2) score -= 15;
  } else {
    if (nearest <= 1) score -= 8;
  }
  // keep board presence centered
  const cx = 8;
  const p = hexToPixel(q, r);
  score -= Math.abs(p.x - hexToPixel(cx, 4).x) * 0.15;
  return score;
}

function enemyOf(side: Side, b: BattleState): Side {
  return side === 'verdance' ? 'meridian' : 'verdance';
}

function fireScore(b: BattleState, ship: Ship, q: number, r: number, heading: number): { score: number; targetId: number | null } {
  // simulate position for firing evaluation
  const fake: Ship = { ...ship, q, r, heading, movedHexes: 0 };
  let best = 0;
  let bestT: number | null = null;
  for (const t of b.ships) {
    if (!t.alive || t.side === ship.side) continue;
    const odds: Odds[] = canFire(b, fake, t);
    if (!odds.length) continue;
    let exp = 0;
    for (const o of odds) exp += o.expected;
    let s = exp * 10 * valueOf(t);
    if (exp >= t.hull + t.shield) s += 30; // potential kill
    if (!losClear(b, q, r, t.q, t.r)) s -= 5;
    if (s > best) {
      best = s;
      bestT = t.id;
    }
  }
  return { score: best, targetId: bestT };
}

export function aiOrders(b: BattleState, side: Side): AIOrder[] {
  const orders: AIOrder[] = [];
  const ships = b.ships.filter((s) => s.alive && s.side === side).sort((a, c) => a.id - c.id);
  // order capital ships first, then cruisers, etc — line ships move first
  const rank = (s: Ship) => (s.cls === 'capital' ? 0 : s.cls === 'cruiser' ? 1 : s.cls === 'frigate' ? 2 : 3);
  ships.sort((a, c) => rank(a) - rank(c) || a.id - c.id);

  for (const ship of ships) {
    const nodes = reachable(b, ship);
    // group nodes by end hex
    let bestOrder: AIOrder = { shipId: ship.id, q: ship.q, r: ship.r, heading: ship.heading, steps: [], targetId: null };
    let bestScore = -1e9;
    const seen = new Map<string, number>();
    for (const n of nodes.values()) {
      const k = key(n.q, n.r);
      if (!seen.has(k) || seen.get(k)! < n.cost) seen.set(k, n.cost);
    }
    for (const [k, cost] of seen) {
      const [qs, rs] = k.split(',').map(Number);
      // pick cheapest node at this hex with any heading; prefer keeping current heading on ties
      let node = null;
      for (const n of nodes.values()) {
        if (n.q === qs && n.r === rs && (!node || n.cost < node.cost || (n.cost === node.cost && n.heading === ship.heading))) node = n;
      }
      if (!node) continue;
      const fire = fireScore(b, ship, qs, rs, node.heading);
      const pos = positionScore(b, ship, qs, rs, node.heading);
      // prefer moving toward enemy fire lanes: small bonus for heading facing nearest enemy
      let score = fire.score + pos - cost * 0.5;
      if (qs === ship.q && rs === ship.r && !fire.targetId) score -= 2; // staying idle is sad
      if (score > bestScore) {
        bestScore = score;
        const steps = pathTo(nodes, ship, qs, rs) ?? [];
        bestOrder = { shipId: ship.id, q: qs, r: rs, heading: node.heading, steps, targetId: fire.targetId };
      }
    }
    orders.push(bestOrder);
  }
  return orders;
}