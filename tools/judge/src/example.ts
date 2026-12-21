/**
 * Regenerates tools/judge/example/: a synthetic bakeoff (evidence, packets, verdicts) and the
 * leaderboard and trust report computed from it. Run with `npm run --workspace @arena/judge example`.
 */
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRate } from './rate';
import { writeSyntheticBakeoff } from './synthdisk';
import { runTrust } from './trust';
import { paths } from './util';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'example');
rmSync(root, { recursive: true, force: true });

// 5 contestants, the anchor, the broken fixture and one entry that did not finish.
writeSyntheticBakeoff(root, {
  n: 8,
  seed: 'example',
  floorCount: 2,
  didNotFinish: [4],
  judges: [
    { id: 'judge-anthropic', family: 'anthropic', positionBias: 0.1, selfPref: 0.4 },
    { id: 'judge-openai', family: 'openai', selfPref: 0.4 },
    { id: 'judge-google', family: 'google', noise: 1.3 },
  ],
  humanVotes: 0,
});

const p = paths(root);
runRate(p, { seed: 'example', bootstrap: 1000, reveal: true });
runTrust(p);
console.log(`example written to ${root}`);
