import { describe, expect, it } from 'vitest';
import { createValidator, validateAll, type DemoManifest } from '../scripts/validate-demos.js';

function manifest(overrides: Partial<DemoManifest> = {}): DemoManifest {
  return {
    title: 'Void War',
    slug: 'example',
    family: 'void-war',
    model: 'model-a',
    harness: 'Hermes',
    route: 'smart-v2',
    date: '2026-12-05',
    prompt_ref: 'PLAN.md#what-this-is',
    receipts: {
      wall_minutes: 12,
      tokens_in: 1000,
      tokens_out: 500,
      cost_usd: 0.42,
      transcript_ref: 'kanban:t_1',
      nudges: [],
    },
    scores: {},
    tags: ['bakeoff:void-war', 'shot:shots/example.png'],
    ...overrides,
  };
}

describe('demo manifest validation', () => {
  it('accepts the example manifest', async () => {
    expect(await validateAll()).toEqual([]);
  });

  it('accepts relative and https prompt references', () => {
    const validate = createValidator();
    expect(validate(manifest())).toBe(true);
    expect(validate(manifest({ prompt_ref: 'https://example.org/prompt.md' }))).toBe(true);
  });

  it('rejects script prompt references and unsafe shot tag paths', () => {
    const validate = createValidator();
    expect(validate(manifest({ prompt_ref: 'javascript:alert(1)' }))).toBe(false);
    expect(validate(manifest({ tags: ['shot:https://evil.example/x.png'] }))).toBe(false);
  });
});
