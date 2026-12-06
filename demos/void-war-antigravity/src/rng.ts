export type RngFn = () => number;

/**
 * Deterministic seeded PRNG combining FNV-1a string hashing and Mulberry32.
 * All game dice and AI decisions pull exclusively from this generator.
 */
export function createRng(seed: string): RngFn {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roll a single 6-sided die (1..6) using the provided RNG. */
export function rollD6(rng: RngFn): number {
  return 1 + Math.floor(rng() * 6);
}

/** Roll N 6-sided dice using the provided RNG. */
export function rollManyD6(rng: RngFn, count: number): number[] {
  const results: number[] = [];
  for (let i = 0; i < count; i += 1) {
    results.push(rollD6(rng));
  }
  return results;
}

/** Generate a fallback seed when none is supplied via ?seed=. */
export function generateFallbackSeed(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `vw-${num}`;
}
