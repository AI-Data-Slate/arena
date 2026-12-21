import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assignCodenames, runCodenames } from '../src/entries';
import { findLeaks, runPackets } from '../src/packets';
import { writeSyntheticBakeoff } from '../src/synthdisk';
import { type Entry, type Packet } from '../src/types';
import { paths, readJson, writeJson } from '../src/util';
import { tempDir } from './helpers';

function readPackets(dir: string): { name: string; text: string }[] {
  return readdirSync(dir).map((name) => ({ name, text: readFileSync(join(dir, name), 'utf8') }));
}

describe('codenames', () => {
  it('assigns distinct codenames and never reassigns an existing entry', () => {
    const first = assignCodenames(['a', 'b', 'c'], {});
    expect(new Set(Object.values(first)).size).toBe(3);
    const second = assignCodenames(['a', 'b', 'c', 'd'], first);
    expect(second.a).toBe(first.a);
    expect(second.b).toBe(first.b);
    expect(second.c).toBe(first.c);
    expect(Object.values(second)).not.toContain(undefined);
    expect(new Set(Object.values(second)).size).toBe(4);
  });

  it('is idempotent on disk', () => {
    const root = tempDir();
    const p = paths(root);
    writeJson(p.entries, [{ slug: 'one' }, { slug: 'two' }]);
    const a = runCodenames(p);
    const b = runCodenames(p);
    expect(b).toEqual(a);
    writeJson(p.entries, [{ slug: 'one' }, { slug: 'two' }, { slug: 'three' }]);
    const c = runCodenames(p);
    expect(c.one).toBe(a.one);
    expect(c.two).toBe(a.two);
    expect(c.three).toBeTruthy();
  });
});

describe('packets', () => {
  const root = tempDir();
  const synth = writeSyntheticBakeoff(root, {
    n: 6,
    seed: 'packets',
    floorCount: 2,
    didNotFinish: [3],
  });
  const p = paths(root);

  it('writes 3 packets per pair of finishing entries and none for did-not-finish', () => {
    const files = readdirSync(p.packets).filter((f) => f.endsWith('.json'));
    expect(files.length).toBe(10 * 3); // 5 finishers -> 10 pairs
    const dnf = synth.codenames[synth.entries[3].slug];
    expect(files.some((f) => f.includes(dnf))).toBe(false);
    expect(existsSync(join(p.packets, 'JUDGE_PROMPT.md'))).toBe(true);
  });

  it('lists evidence and records a seeded A/B order', () => {
    const packet = readJson<Packet>(
      join(p.packets, readdirSync(p.packets).find((f) => f.endsWith('.json')) as string),
    );
    expect(packet.sides.A.codename).toBe(packet.order[0]);
    expect(packet.sides.B.codename).toBe(packet.order[1]);
    expect(packet.sides.A.shots).toHaveLength(6);
    expect(packet.sides.A.playtestShots.length).toBeGreaterThanOrEqual(8);
    expect(packet.sides.A.gates.build).toBe(true);
    expect(packet.orderSeed).toContain(packet.pair);
  });

  it('randomises the order across seats and pairs', () => {
    const packets = readdirSync(p.packets)
      .filter((f) => f.endsWith('.json'))
      .map((f) => readJson<Packet>(join(p.packets, f)));
    const firstIsAlphabetical = packets.filter((pk) => pk.order[0] < pk.order[1]).length;
    expect(firstIsAlphabetical).toBeGreaterThan(5);
    expect(firstIsAlphabetical).toBeLessThan(packets.length - 5);
  });

  it('contains codenames only: no slug, model, harness or family string anywhere', () => {
    const banned = synth.entries.flatMap((e) => [e.slug, e.model, e.harness, e.family] as string[]);
    for (const { name, text } of readPackets(p.packets)) {
      for (const b of banned) {
        expect(text.toLowerCase(), `${name} leaks "${b}"`).not.toContain(b.toLowerCase());
      }
    }
  });

  function leakInto(seed: string, edit: (pt: Record<string, unknown>, e: Entry) => void) {
    const dir = tempDir();
    const s = writeSyntheticBakeoff(dir, { n: 4, seed, floorCount: 1 });
    const cn = s.codenames[s.entries[0].slug];
    const file = join(paths(dir).evidence, cn, 'playtest.json');
    const pt = readJson<Record<string, unknown>>(file);
    edit(pt, s.entries[0]);
    writeFileSync(file, JSON.stringify(pt));
    return { dir, s };
  }

  it('blocks packets whose evidence leaks an entry name, and reports them without aborting', () => {
    const { dir, s } = leakInto('leak', (pt, e) => {
      pt.best_thing = `reminds me of ${e.model}`;
    });
    const run = runPackets(paths(dir), { seed: 'x', force: true, frames: false });
    expect(run.blocked.length).toBeGreaterThan(0);
    expect(run.blocked.every((b) => b.leaks.includes(s.entries[0].model as string))).toBe(true);
    // pairs that do not involve the leaking entry are still written
    expect(run.written.length).toBeGreaterThan(0);
  });

  it('catches a leak in a nested playtest value, not just a top-level string', () => {
    const { dir, s } = leakInto('leak-nested', (pt, e) => {
      pt.notes = { deep: [`built by ${e.harness}`] };
    });
    const run = runPackets(paths(dir), { seed: 'x', force: true, frames: false });
    expect(run.blocked.some((b) => b.leaks.includes(s.entries[0].harness as string))).toBe(true);
  });

  it('matches whole tokens: a short name inside an ordinary word is not a leak', () => {
    const entries = [{ slug: 'ern', model: 'dace' }] as Entry[];
    expect(findLeaks('I concern myself with how they decide', entries)).toEqual([]);
    expect(findLeaks('Reminds me of ERN, honestly', entries)).toEqual(['ern']);
    expect(findLeaks('dace-style combat', entries)).toEqual(['dace']);
    expect(findLeaks('a.b', [{ slug: 'a.b' }] as Entry[])).toEqual(['a.b']);
    expect(findLeaks('axb', [{ slug: 'a.b' }] as Entry[])).toEqual([]);
  });

  it('does not abort packet generation when a slug is a substring of the fixed prompt', () => {
    const dir = tempDir();
    const s = writeSyntheticBakeoff(dir, { n: 3, seed: 'short', floorCount: 1 });
    const entries = readJson<Entry[]>(paths(dir).entries);
    entries[0].slug = 'ern';
    entries[0].model = 'cis';
    writeJson(paths(dir).entries, entries);
    const codenames = readJson<Record<string, string>>(paths(dir).codenames);
    codenames.ern = codenames[s.entries[0].slug];
    delete codenames[s.entries[0].slug];
    writeJson(paths(dir).codenames, codenames);
    const run = runPackets(paths(dir), { seed: 'x', force: true, frames: false });
    expect(run.blocked).toEqual([]);
    expect(run.written.length).toBeGreaterThan(0);
  });

  it('does not write the anchor flag into packets', () => {
    for (const { text } of readPackets(p.packets).filter((x) => x.name.endsWith('.json'))) {
      expect(text).not.toContain('"anchor"');
    }
  });

  it('keeps existing packets unless forced, so recorded orders stay valid', () => {
    const before = readPackets(p.packets).map((x) => x.text);
    const run = runPackets(p, { seed: 'a-different-seed', frames: false });
    expect(run.written).toHaveLength(0);
    expect(run.kept).toHaveLength(30);
    expect(readPackets(p.packets).map((x) => x.text)).toEqual(before);
  });
});
