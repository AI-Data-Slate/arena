import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { autoLosses, runIngest } from '../src/ingest';
import { writeSyntheticBakeoff } from '../src/synthdisk';
import { type Packet, type Verdict } from '../src/types';
import { paths, readJson, writeJson } from '../src/util';
import { tempDir } from './helpers';

function setup() {
  const root = tempDir();
  const synth = writeSyntheticBakeoff(root, {
    n: 5,
    seed: 'ingest',
    floorCount: 2,
    didNotFinish: [2],
  });
  const p = paths(root);
  const verdicts = readdirSync(p.verdicts);
  const first = readJson<Verdict>(join(p.verdicts, verdicts[0]));
  return { root, p, synth, verdicts, first };
}

describe('ingest', () => {
  it('accepts well-formed verdicts and maps A/B back to codenames', () => {
    const { p, verdicts, first } = setup();
    const ing = runIngest(p);
    expect(ing.rejected).toEqual([]);
    expect(ing.comparisons).toHaveLength(verdicts.length);
    const c = ing.comparisons.find((x) => x.pair === first.pair && x.judge === first.judge);
    expect(c?.a).toBe(first.order[0]);
    expect(c?.b).toBe(first.order[1]);
    expect(c?.overall).toBe(first.overall);
  });

  it('rejects malformed verdicts with a clear message and keeps the good ones', () => {
    const { p, verdicts, first } = setup();
    const bad = (name: string, v: unknown): void => writeJson(join(p.verdicts, name), v);
    const noAxes = structuredClone(first) as Partial<Verdict>;
    delete (noAxes.axes as Partial<Verdict['axes']>).look;
    bad('bad-missing-axis.json', noAxes);
    bad('bad-overall.json', { ...first, judge: 'j2', overall: 'left' });
    bad('bad-long-reason.json', {
      ...first,
      judge: 'j3',
      reason: Array(81).fill('word').join(' '),
    });
    bad('bad-pair.json', { ...first, judge: 'j4', pair: 'nope__nada' });
    bad('bad-extra.json', { ...first, judge: 'j5', model: 'secret' });
    bad('bad-swapped-order.json', {
      ...first,
      judge: 'j6',
      order: [first.order[1], first.order[0]],
    });
    bad('zz-duplicate.json', { ...first });
    const ing = runIngest(p);
    expect(ing.comparisons).toHaveLength(verdicts.length);
    const msg = (name: string): string =>
      ing.rejected.find((r) => r.file.endsWith(name))?.message ?? '';
    expect(msg('bad-missing-axis.json')).toMatch(/schema.*look/);
    expect(msg('bad-overall.json')).toMatch(/schema.*overall/);
    expect(msg('bad-long-reason.json')).toMatch(/81 words, the limit is 80/);
    expect(msg('bad-pair.json')).toMatch(/does not match order|not in codenames/);
    expect(msg('bad-extra.json')).toMatch(/schema.*additional/i);
    expect(msg('bad-swapped-order.json')).toMatch(/does not match the recorded packet order/);
    expect(msg('zz-duplicate.json')).toMatch(/duplicate/);
    expect(ing.rejected).toHaveLength(7);
  });

  it('rejects files that are not JSON or not an object', () => {
    const { p } = setup();
    writeFileSync(join(p.verdicts, 'garbage.json'), '{not json');
    writeJson(join(p.verdicts, 'empty.json'), {});
    const ing = runIngest(p);
    expect(ing.rejected.find((r) => r.file.endsWith('garbage.json'))?.message).toMatch(
      /cannot read JSON/,
    );
    expect(ing.rejected.find((r) => r.file.endsWith('empty.json'))?.message).toMatch(/schema/);
  });

  it('validates human ballots separately', () => {
    const { p, first } = setup();
    const ballot = {
      pair: first.pair,
      voter: 'v1',
      order: first.order,
      overall: 'A',
      axes: first.axes,
    };
    writeJson(join(p.ballots, 'one.json'), ballot);
    writeJson(join(p.ballots, 'two.json'), { ...ballot, voter: 'v2', axes: { fun: 'A' } });
    const ing = runIngest(p);
    expect(ing.comparisons.filter((c) => c.source === 'human')).toHaveLength(1);
    expect(ing.rejected.map((r) => r.file.split('/').pop())).toEqual(['two.json']);
  });

  it('checks the recorded seat order when the verdict names a seat', () => {
    const { p, first } = setup();
    const packet = readJson<Packet>(join(p.packets, `${first.pair}__seat${first.seat}.json`));
    expect(packet.order).toEqual(first.order);
  });

  it('turns did-not-finish entries into automatic losses, 3 per opponent', () => {
    const { p, synth } = setup();
    const dnf = synth.codenames[synth.entries[2].slug];
    const auto = autoLosses(p);
    expect(auto).toHaveLength(4 * 3);
    for (const c of auto) {
      expect(c.source).toBe('auto');
      const loser = c.overall === 'A' ? c.b : c.a;
      expect(loser).toBe(dnf);
    }
  });
});
