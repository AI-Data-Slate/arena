import { describe, expect, it } from 'vitest';
import {
  contestantsFor,
  filterDemos,
  filterOptions,
  highestScore,
  resetFilters,
  type DemoManifest,
} from '../site/src/data.js';
import { promptUrl, safeHref, shotUrl } from '../site/src/url.js';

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

  it('exposes sorted unique filter options and resets filters', () => {
    expect(filterOptions(demos, 'model')).toEqual(['model-a', 'model-b']);
    expect(filterOptions(demos, 'harness')).toEqual(['CLI', 'Hermes']);
    expect(resetFilters().filters).toEqual({ model: '', harness: '', family: '' });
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

  it('ignores a non-finite overall score', () => {
    expect(highestScore(demo({ scores: { overall: Number.NaN, rules: 4, visuals: 6 } }))).toBe(
      '5 / 10',
    );
  });
});

describe('manifest URLs', () => {
  it('resolves relative prompt refs to source blob URLs', () => {
    expect(promptUrl('PLAN.md#what-this-is')).toBe(
      'https://github.com/AI-Data-Slate/arena/blob/main/PLAN.md#what-this-is',
    );
    expect(promptUrl('bakeoffs/void-war/PROMPT.md')).toBe(
      'https://github.com/AI-Data-Slate/arena/blob/main/bakeoffs/void-war/PROMPT.md',
    );
  });

  it('keeps https prompt refs and rejects unsafe refs', () => {
    const https = 'https://example.org/prompt.md';
    expect(promptUrl(https)).toBe(https);
    expect(promptUrl('javascript:alert(1)')).toBe('#');
    expect(promptUrl('data:text/html,<b>x</b>')).toBe('#');
  });

  it('only builds shot URLs from safe relative paths', () => {
    expect(shotUrl('/arena/', 'shots/example.png')).toBe('/arena/shots/example.png');
    expect(shotUrl('/arena', 'https://evil.example/x.png')).toBeNull();
    expect(shotUrl('/arena/', 'javascript:alert(1)')).toBeNull();
  });

  it('never turns a manifest string into a script href', () => {
    expect(safeHref('javascript:alert(1)')).toBe('#');
    expect(safeHref('data:text/html,x')).toBe('#');
    expect(safeHref('/arena/demo/example/')).toBe('/arena/demo/example/');
    expect(safeHref('https://github.com/AI-Data-Slate/arena')).toBe(
      'https://github.com/AI-Data-Slate/arena',
    );
  });

  it('rejects protocol-relative URLs', () => {
    expect(safeHref('//evil.example/x')).toBe('#');
    expect(safeHref('///evil.example/x')).toBe('#');
    expect(safeHref('/arena/demo/example/')).toBe('/arena/demo/example/');
    expect(safeHref('#section')).toBe('#section');
  });
});
