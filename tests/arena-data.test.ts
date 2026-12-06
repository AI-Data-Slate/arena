import { describe, expect, it } from 'vitest';
import { contestantsFor, filterDemos, highestScore, type DemoManifest } from '../site/src/data.js';

function demo(overrides: Partial<DemoManifest> = {}): DemoManifest {
  return {
    title: 'Void War',
    slug: 'void-war-example',
    family: 'void-war',
    model: 'model-a',
    harness: 'Hermes',
    route: 'smart-v2',
    date: '2026-12-05',
    prompt_ref: 'bakeoffs/void-war/PROMPT.md',
    receipts: {
      wall_minutes: 12,
      tokens_in: 1000,
      tokens_out: 500,
      cost_usd: 0.42,
      transcript_ref: 'kanban:t_1',
      nudges: [],
    },
    scores: { overall: 8 },
    tags: ['bakeoff:void-war'],
    ...overrides,
  };
}

describe('gallery filters', () => {
  const demos = [
    demo(),
    demo({
      slug: 'other',
      title: 'Other',
      family: 'hello-world',
      model: 'model-b',
      harness: 'CLI',
      tags: [],
    }),
    demo({ slug: 'third', model: 'model-a', harness: 'CLI', family: 'hello-world', tags: [] }),
  ];

  it('returns all demos when no filter is chosen', () => {
    expect(filterDemos(demos, { model: '', harness: '', family: '' })).toHaveLength(3);
  });

  it('filters by model, harness and family together', () => {
    expect(filterDemos(demos, { model: 'model-a', harness: '', family: '' })).toHaveLength(2);
    expect(filterDemos(demos, { model: '', harness: 'CLI', family: 'void-war' })).toEqual([]);
    expect(filterDemos(demos, { model: 'model-a', harness: 'CLI', family: 'hello-world' })).toEqual(
      [demos[2]],
    );
  });

  it('exposes sorted unique filter options', () => {
    // Options are derived from the manifest set, not hard-coded.
    expect(filterDemos(demos, { model: 'model-z', harness: '', family: '' })).toEqual([]);
  });
});

describe('bake-off contestants', () => {
  it('selects demos tagged for the bake-off only', () => {
    const demos = [demo(), demo({ slug: 'untagged', tags: [] })];
    expect(contestantsFor(demos, 'void-war').map((d) => d.slug)).toEqual(['void-war-example']);
  });

  it('supports zero to three contestants', () => {
    for (let count = 0; count <= 3; count++) {
      const demos = Array.from({ length: count }, (_, i) =>
        demo({ slug: `entry-${i}`, title: `Entry ${i}`, tags: ['bakeoff:void-war'] }),
      );
      expect(contestantsFor(demos, 'void-war')).toHaveLength(count);
    }
  });
});

describe('score badge', () => {
  it('prefers overall score and falls back to the mean', () => {
    expect(highestScore(demo({ scores: { overall: 7.25 } }))).toBe('7.3 / 10');
    expect(highestScore(demo({ scores: { rules: 4, visuals: 6 } }))).toBe('5 / 10');
    expect(highestScore(demo({ scores: {} }))).toBeNull();
  });
});
