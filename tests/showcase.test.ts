import { describe, expect, it } from 'vitest';
import { adaptLeaderboard } from '../scripts/build-bakeoff.js';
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
    [{ seat: 1 }, { seat: 2 }, { seat: 3 }],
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
});
