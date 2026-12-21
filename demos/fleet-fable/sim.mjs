import { createBattle, aiTakeActivation, hullFrac } from './src/rules.js';
const dur = { round: 1.4, move: 1.0, volley: 1.9, destroyed: 1.2, launch: 0.3, ordMove: 0.5, ordHit: 1.4, ordGone: 0.2, dc: 0.6, over: 0.8 };
const tally = {};
let totT = 0, totR = 0;
const seeds = process.argv.slice(2).length ? process.argv.slice(2) : ['gate', 'show', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r'];
for (const seed of seeds) {
  const B = createBattle(seed, 0, process.env.FIELD || 'random');
  let t = 0, guard = 0, ev = 0;
  while (!B.over && guard++ < 2000) { aiTakeActivation(B, B.turn); for (const e of B.events.splice(0)) { t += dur[e.type] ?? 1; ev++; } }
  const w = B.winner === 'draw' ? 'draw' : ['concord', 'ember'][B.fac[B.winner]];
  tally[w] = (tally[w] || 0) + 1; totT += t; totR += B.round;
  console.log(seed.padEnd(6), 'winner', String(w).padEnd(8), 'round', B.round, 'events', ev, 'est sec', Math.round(t), 'hull', hullFrac(B, 0).toFixed(2), hullFrac(B, 1).toFixed(2), 'dmg', B.stats[0].dmg, B.stats[1].dmg, B.reason);
}
console.log(tally, 'avg sec', Math.round(totT / seeds.length), 'avg rounds', (totR / seeds.length).toFixed(1));
