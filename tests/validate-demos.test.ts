import { describe, expect, it } from 'vitest';
import { validateAll } from '../scripts/validate-demos.js';

describe('demo manifest validation', () => {
  it('accepts the example manifest', async () => {
    expect(await validateAll()).toEqual([]);
  });
});
