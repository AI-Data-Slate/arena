import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { adaptLeaderboard, judgeTally } from '../scripts/build-bakeoff.js';
import { pickShowcase, type DemoManifest } from '../site/src/data.js';
import { tallyText } from '../site/src/leaderboard.js';

const demo = (slug: string, over: Partial<DemoManifest> = {}): DemoManifest =>
  ({ slug, id: slug, title: slug.toUpperCase(), ...over }) as DemoManifest;

describe('pickShowcase', () => {
  const entries = [
    demo('anchor', { role: 'anchor' }),
    demo('blank', { role: 'broken', status: 'dnf' }),
    demo('a'),
    demo('unfinished', { status: 'dnf' }),
    demo('b'),
  ];
  it('picks every contestant that built and never an anchor, the fixture or a dnf', () => {
    const picked = new Set(
      Array.from({ length: 100 }, (_, i) => pickShowcase(entries, () => i / 100)?.slug),
    );
    expect([...picked].sort()).toEqual(['a', 'b']);
  });
  it('picks nothing rather than an anchor', () => {
    expect(pickShowcase(entries.slice(0, 2))).toBeUndefined();
  });
});

describe('adaptLeaderboard wording', () => {
  const manifests = [
    demo('legacy', { title: 'Old Game (v1 anchor)', role: 'anchor' }),
    demo('blank', { role: 'broken', status: 'dnf' }),
    demo('small', { title: 'Small Game' }),
  ];
  const codenames = new Map([
    ['legacy', 'sturgeon'],
    ['blank', 'bream'],
    ['small', 'barbel'],
  ]);
  const floor = { passed: false, message: 'raw', floor: ['sturgeon'], bottom: ['barbel'] };
  const board = adaptLeaderboard(
    'x',
    { published: false, floor, boards: { agent: { comparisons: 8 } } },
    null,
    manifests,
    codenames,
    { judged: 3, automatic: 5, missing: 1, judges: 3, dnf: 1 },
  );

  it('names entries by title and role, not codename', () => {
    for (const text of [board.withheld ?? '', board.trust.floor_check.detail]) {
      expect(text).toContain('Old Game (the v1 anchor)');
      expect(text).toContain('Small Game');
      expect(text).not.toMatch(/sturgeon|barbel/);
    }
  });
  it('separates judged verdicts, automatic losses and missing ones', () => {
    expect(tallyText(board.boards.agent)).toBe(
      '3 judged verdicts from three agent judges, 5 automatic losses for the entry that did not finish, 1 verdict missing',
    );
  });

  it('states no breakdown that does not account for the board', () => {
    for (const counts of [
      { judged: 12, automatic: 0, missing: 0, judges: 3, dnf: 0 },
      { judged: 12, automatic: 0, missing: -3, judges: 3, dnf: 0 },
    ]) {
      const off = adaptLeaderboard(
        'x',
        { published: false, floor, boards: { agent: { comparisons: 8 } } },
        null,
        manifests,
        codenames,
        counts,
      );
      expect(tallyText(off.boards.agent)).toBe('8 pairwise verdicts');
    }
  });
  it('never renders an empty name in the floor detail', () => {
    const odd = adaptLeaderboard(
      'x',
      { published: false, floor: { ...floor, bottom: ['sturgeon'] } },
      null,
      manifests,
      codenames,
    );
    expect(odd.trust.floor_check.detail).toBe(
      'the expected entries are not at the bottom of the board',
    );
  });
});

describe('judgeTally', () => {
  const real = path.resolve('bakeoffs/fleet-command');
  const made: string[] = [];
  afterEach(async () => {
    for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true });
  });
  async function copy(): Promise<{ dir: string; verdicts: string; first: string }> {
    const dir = await mkdtemp(path.join(tmpdir(), 'tally-'));
    made.push(dir);
    for (const sub of ['judging', 'evidence'])
      await cp(path.join(real, sub), path.join(dir, sub), {
        recursive: true,
        filter: (src) => !/\.(?:png|jpe?g|webm|webp)$/.test(src),
      });
    const verdicts = path.join(dir, 'judging', 'verdicts');
    const first = (await readdir(verdicts)).sort()[0] ?? '';
    return { dir, verdicts, first };
  }

  it('counts the published run', () => {
    expect(judgeTally(real)).toEqual({ judged: 44, automatic: 18, missing: 1, judges: 3, dnf: 1 });
  });
  it('does not count a rejected verdict file or an extra seat', async () => {
    const { dir, verdicts, first } = await copy();
    const verdict = JSON.parse(await readFile(path.join(verdicts, first), 'utf8')) as object;
    await writeFile(path.join(verdicts, 'junk.json'), '{"seat":1}');
    await writeFile(path.join(verdicts, 'extra.json'), JSON.stringify({ ...verdict, seat: 4 }));
    expect(judgeTally(dir)).toMatchObject({ judged: 44, missing: 1, judges: 3 });
  });
  it('reports a missing verdict', async () => {
    const { dir, verdicts, first } = await copy();
    await rm(path.join(verdicts, first));
    expect(judgeTally(dir)).toMatchObject({ judged: 43, missing: 2 });
  });
  it('is null without judging inputs', () => {
    expect(judgeTally(path.join(real, 'nowhere'))).toBeNull();
  });
});

describe('tallyText', () => {
  it('does not call ties between unfinished entries losses', () => {
    const tally = { judged: 2, automatic: 9, missing: 0, judges: 1, dnf: 2 };
    expect(tallyText({ verdicts: 11, tally, entries: [], matrix: { ids: [], cells: [] } })).toBe(
      '2 judged verdicts from one agent judge, 9 automatic results for the 2 entries that did not finish',
    );
  });
});
