import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runPackets, loadPackets } from './packets';
import { AXES, type Axis, type Verdict } from './types';
import {
  type Subject,
  type SynthOptions,
  type Synthetic,
  generateSynthetic,
  simulateJudgment,
} from './synth';
import { makeRng, paths, writeJson } from './util';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const SHOTS = ['first-screen', 'attract-10s', 'attract-30s', 'attract-60s', 'result', 'mobile'];

export interface DiskOptions extends SynthOptions {
  /** Entry indices that did not finish: no packets, automatic losses. */
  didNotFinish?: number[];
}

/**
 * Write a complete synthetic bakeoff directory: entries, codenames, evidence, packets and
 * simulated verdicts that respect each packet's recorded A/B order. Returns the ground truth.
 */
export function writeSyntheticBakeoff(root: string, opts: DiskOptions): Synthetic {
  const synth = generateSynthetic(opts);
  const p = paths(root);
  const dnf = new Set(opts.didNotFinish ?? []);
  const entries = synth.entries.map((e, i) =>
    dnf.has(i) ? { ...e, status: 'did-not-finish' as const } : e,
  );
  writeJson(p.entries, entries);
  writeJson(p.codenames, synth.codenames);
  writeJson(p.families, synth.families);

  entries.forEach((e, i) => {
    const cn = synth.codenames[e.slug];
    const ev = join(p.evidence, cn);
    mkdirSync(join(ev, 'shots'), { recursive: true });
    mkdirSync(join(ev, 'playtest'), { recursive: true });
    const finished = !dnf.has(i);
    writeJson(join(ev, 'gates.json'), {
      gates: {
        build: finished,
        size: finished,
        loads: finished,
        hook: finished,
        offline: finished,
        clean: finished,
        attract: finished,
        seeded: finished,
      },
      measurements: { fps: finished ? 58 : null, firstPaintMs: finished ? 420 : null },
    });
    if (!finished) return;
    for (const s of SHOTS) writeFileSync(join(ev, 'shots', `${s}.png`), PNG_1X1);
    for (let k = 1; k <= 8; k++)
      writeFileSync(join(ev, 'playtest', `play-${String(k).padStart(2, '0')}.png`), PNG_1X1);
    writeJson(join(ev, 'playtest.json'), {
      codename: cn,
      minutes_played: 15,
      reached_battle: true,
      finished_a_battle: true,
      understood_controls_after_minutes: 2.5,
      softlocks: [],
      bugs: [],
      moments: [{ minute: 6, shot: 'play-06.png', note: 'a ship fires and the shot lands' }],
      what_the_game_is: 'A synthetic fleet battle used to exercise the judging tool.',
      best_thing: 'clear turns',
      worst_thing: 'placeholder art',
      axes: Object.fromEntries(AXES.map((a) => [a, 4])),
    });
  });

  runPackets(p, { seed: `${opts.seed}:packets`, frames: false });

  const subjects = new Map<string, Subject>(
    synth.entries.map((e, i) => [
      synth.codenames[e.slug],
      {
        codename: synth.codenames[e.slug],
        strength: synth.truth[synth.codenames[e.slug]],
        axes: synth.axisTruth[synth.codenames[e.slug]] as Record<Axis, number>,
        family: synth.families.entries[e.slug] ?? String(i),
      },
    ]),
  );
  const rng = makeRng(`${opts.seed}:verdicts`);
  for (const pk of loadPackets(p)) {
    const spec = synth.judges[(pk.seat - 1) % synth.judges.length];
    const a = subjects.get(pk.order[0]) as Subject;
    const b = subjects.get(pk.order[1]) as Subject;
    const j = simulateJudgment(rng, spec, a, b, opts.tieRate);
    const verdict: Verdict = {
      pair: pk.pair,
      judge: spec.id,
      seat: pk.seat,
      order: pk.order,
      overall: j.overall,
      axes: j.axes,
      reason: 'Synthetic verdict drawn from the generator; no model was called.',
    };
    writeJson(join(p.verdicts, `${pk.pair}__seat${pk.seat}.json`), verdict);
  }
  return synth;
}
