/** Seeded battle logic: no DOM, no clock. The same seed always plays out the same way. */

export type Side = 'Amber' | 'Cobalt';
export type Winner = Side | 'draw';

export interface Ship {
  id: number;
  side: Side;
  hp: number;
  maxHp: number;
}

export interface Shot {
  attacker: number;
  target: number;
  hit: boolean;
  damage: number;
}

export interface Battle {
  seed: string;
  turn: number;
  ships: Ship[];
  active: Side;
  winner: Winner | null;
  lastShot: Shot | null;
  rng: () => number;
}

export const FLEET_SIZE = 5;
export const SHIP_HP = 100;
export const MAX_TURNS = 400;

function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
}

/** mulberry32 over a hashed string seed. */
export function makeRng(seed: string): () => number {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createBattle(seed: string): Battle {
  const ships: Ship[] = [];
  for (const side of ['Amber', 'Cobalt'] as const) {
    for (let i = 0; i < FLEET_SIZE; i++) {
      ships.push({ id: ships.length, side, hp: SHIP_HP, maxHp: SHIP_HP });
    }
  }
  const rng = makeRng(seed);
  return {
    seed,
    turn: 0,
    ships,
    active: rng() < 0.5 ? 'Amber' : 'Cobalt',
    winner: null,
    lastShot: null,
    rng,
  };
}

const alive = (b: Battle, side: Side): Ship[] => b.ships.filter((s) => s.side === side && s.hp > 0);

/** Play one turn: the active side's next ship fires at the weakest enemy (ties broken by rng). */
export function stepTurn(b: Battle): void {
  if (b.winner) return;
  const mine = alive(b, b.active);
  const theirs = alive(b, b.active === 'Amber' ? 'Cobalt' : 'Amber');
  const attacker = mine[b.turn % mine.length]!;
  const weakest = Math.min(...theirs.map((s) => s.hp));
  const candidates = theirs.filter((s) => s.hp === weakest);
  const target = candidates[Math.floor(b.rng() * candidates.length)]!;
  const hit = b.rng() < 0.8;
  const damage = hit ? 8 + Math.floor(b.rng() * 9) : 0;
  target.hp = Math.max(0, target.hp - damage);
  b.lastShot = { attacker: attacker.id, target: target.id, hit, damage };
  b.turn += 1;
  if (alive(b, 'Amber').length === 0) b.winner = 'Cobalt';
  else if (alive(b, 'Cobalt').length === 0) b.winner = 'Amber';
  else if (b.turn >= MAX_TURNS) b.winner = 'draw';
  else b.active = b.active === 'Amber' ? 'Cobalt' : 'Amber';
}

/** Run a whole battle without drawing; used by tests and to size the pace. */
export function playToEnd(seed: string): Battle {
  const b = createBattle(seed);
  while (!b.winner) stepTurn(b);
  return b;
}
