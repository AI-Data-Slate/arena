import { describe, expect, it } from 'vitest';
import { isDidNotFinish, readGates } from '../src/entries';
import { paths, writeJson } from '../src/util';
import { tempDir } from './helpers';

function withGates(gates: unknown): { root: string; p: ReturnType<typeof paths> } {
  const root = tempDir();
  const p = paths(root);
  writeJson(`${p.evidence}/cod/gates.json`, { entry: 'cod', passed: null, gates });
  return { root, p };
}

describe('readGates', () => {
  it('reads the runner shape: an array of { name, status, detail }', () => {
    const { p } = withGates([
      { name: 'build', status: 'pass', detail: 'ok' },
      { name: 'loads', status: 'fail', detail: 'blank' },
      { name: 'hook', status: 'skip', detail: 'not run' },
    ]);
    expect(readGates(p, 'cod')).toEqual({ build: true, loads: false, hook: null });
  });

  it('still reads the object map shapes', () => {
    const { p } = withGates({ build: true, size: { pass: false }, hook: { passed: true } });
    expect(readGates(p, 'cod')).toEqual({ build: true, size: false, hook: true });
  });

  it('returns nothing for the anchor (empty list) and for a missing file', () => {
    const { p } = withGates([]);
    expect(readGates(p, 'cod')).toEqual({});
    expect(readGates(p, 'absent')).toEqual({});
  });

  it('marks an entry did-not-finish from a failed loads gate in the array shape', () => {
    const { p } = withGates([
      { name: 'build', status: 'pass', detail: '' },
      { name: 'loads', status: 'fail', detail: '' },
    ]);
    expect(isDidNotFinish(p, { slug: 's' } as never, 'cod')).toBe(true);
  });
});
