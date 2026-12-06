import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { bakeoffId, SLUG_PATTERN, stubInDist } from '../scripts/build-all.js';

const dist = path.resolve('/tmp/arena/dist');

describe('bake-off tag ids', () => {
  it('extracts lowercase slug ids from bakeoff tags', () => {
    expect(bakeoffId('bakeoff:void-war')).toBe('void-war');
    expect(bakeoffId('bakeoff:a1-b2-c3')).toBe('a1-b2-c3');
    expect(bakeoffId('shot:shots/example.png')).toBeNull();
  });

  it('rejects ids that could escape the stub directory or are not slugs', () => {
    for (const tag of [
      'bakeoff:',
      'bakeoff:../evil',
      'bakeoff:..',
      'bakeoff:VOID',
      'bakeoff:two_words',
      'bakeoff:void--war',
      'bakeoff:void-war/extra',
      'bakeoff://evil.example',
    ]) {
      expect(bakeoffId(tag), tag).toBeNull();
    }
  });

  it('matches the schema slug pattern exactly', () => {
    expect(SLUG_PATTERN.test('void-war')).toBe(true);
    expect(SLUG_PATTERN.test('../evil')).toBe(false);
  });
});

describe('stub paths', () => {
  it('keeps ordinary stubs inside dist/', () => {
    expect(stubInDist(dist, 'bakeoff', 'void-war', 'index.html')).toBe(
      path.join(dist, 'bakeoff', 'void-war', 'index.html'),
    );
    expect(stubInDist(dist, 'demo', 'example', 'index.html')).toBe(
      path.join(dist, 'demo', 'example', 'index.html'),
    );
  });

  it('refuses a resolved path that escapes dist/', () => {
    expect(() => stubInDist(dist, 'bakeoff', '../../evil', 'index.html')).toThrow(/outside dist\//);
    expect(() => stubInDist(dist, 'demo', '/etc/passwd')).not.toThrow();
  });
});
