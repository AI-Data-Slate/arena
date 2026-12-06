// Animation timings. `?fast=1` caps every animation and AI delay at 100 ms (CONTRACT 1);
// timing never affects game logic or RNG consumption.
export interface Timing {
  fast: boolean;
  roll: number; // dice tumbling, 300-1500 ms at normal speed
  settle: number; // pause on settled dice
  step: number; // one unit of movement
  attack: number;
  hit: number;
  destroyed: number;
  log: number;
  think: number; // AI "thinking" before each decision
}

export function timing(fast: boolean): Timing {
  return fast
    ? { fast, roll: 40, settle: 0, step: 0, attack: 0, hit: 0, destroyed: 0, log: 0, think: 0 }
    : {
        fast,
        roll: 560,
        settle: 260,
        step: 120,
        attack: 260,
        hit: 170,
        destroyed: 650,
        log: 30,
        think: 380,
      };
}
