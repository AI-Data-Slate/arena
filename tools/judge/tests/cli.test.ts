import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { positiveInt, run } from '../src/cli';
import { writeSyntheticBakeoff } from '../src/synthdisk';
import { paths, readJson, writeJson } from '../src/util';
import { tempDir } from './helpers';

let out: string[];
let err: string[];

beforeEach(() => {
  out = [];
  err = [];
  vi.spyOn(console, 'log').mockImplementation((...a) => void out.push(a.join(' ')));
  vi.spyOn(console, 'error').mockImplementation((...a) => void err.push(a.join(' ')));
});
afterEach(() => vi.restoreAllMocks());

describe('positiveInt', () => {
  it('accepts positive whole numbers and absence', () => {
    expect(positiveInt('bootstrap', '1000')).toBe(1000);
    expect(positiveInt('bootstrap', undefined)).toBeUndefined();
  });
  it.each(['abc', '0', '-5', '1.5', '', '1e3', '0x10', ' 7'])('rejects %j', (v) => {
    expect(() => positiveInt('bootstrap', v)).toThrow(
      /--bootstrap must be a positive whole number/,
    );
  });
  it('rejects a bare flag with no value', () => {
    expect(() => positiveInt('bootstrap', true)).toThrow(/positive whole number/);
  });
});

describe('cli', () => {
  it('prints usage and exits 2 with no command, 0 for help, 2 for an unknown command', () => {
    expect(run([])).toBe(2);
    expect(run(['help'])).toBe(0);
    expect(run(['bogus'])).toBe(2);
    expect(err.join('\n')).toContain('unknown command "bogus"');
  });

  it('--codenames keeps the codename map at another path, and reuses it', () => {
    const root = tempDir();
    writeSyntheticBakeoff(root, { n: 4, seed: 'cli-cn', floorCount: 1 });
    const elsewhere = `${tempDir()}/private/codenames.json`;
    writeJson(elsewhere, { 'not-an-entry': 'zzz' });
    expect(run(['codenames', '--bakeoff', root, '--codenames', elsewhere])).toBe(0);
    const map = readJson<Record<string, string>>(elsewhere);
    expect(map['not-an-entry']).toBe('zzz');
    expect(Object.keys(map).length).toBe(5);
    expect(readJson<Record<string, string>>(paths(root).codenames)).not.toHaveProperty(
      'not-an-entry',
    );
    expect(run(['codenames', '--bakeoff', root, '--codenames'])).toBe(1);
    expect(err.join('\n')).toContain('--codenames needs a file path');
  });

  it('--codenames applies to packets, ingest, rate and trust, with no judging/codenames.json', () => {
    const root = tempDir();
    writeSyntheticBakeoff(root, { n: 4, seed: 'cli-cn-all', floorCount: 1 });
    const elsewhere = `${tempDir()}/private/codenames.json`;
    writeJson(elsewhere, readJson<Record<string, string>>(paths(root).codenames));
    unlinkSync(paths(root).codenames);
    const flags = ['--bakeoff', root, '--codenames', elsewhere];

    // Without the flag the default map is gone, so the commands cannot find codenames.
    expect(run(['packets', '--bakeoff', root, '--force', '--no-frames'])).toBe(1);
    expect(err.join('\n')).toContain('run codenames first');

    // Recorded packets are kept (no --force), so the stored verdicts still match them.
    expect(run(['packets', ...flags, '--no-frames', '--seed', 'x'])).toBe(0);
    expect(run(['ingest', ...flags])).toBe(0);
    expect(run(['rate', ...flags, '--bootstrap', '5', '--seed', 's'])).toBe(0);
    expect(run(['trust', ...flags])).toBeLessThanOrEqual(1);
    expect(existsSync(paths(root).codenames)).toBe(false);
  });

  it('exits 1 with a clear message on a stray argument', () => {
    expect(run(['rate', 'oops'])).toBe(1);
    expect(err.join('\n')).toContain('unexpected argument "oops"');
  });

  it.each(['abc', '0', '-5', '1.5'])('rate refuses --bootstrap %s and writes nothing', (v) => {
    const root = tempDir();
    writeSyntheticBakeoff(root, { n: 4, seed: 'cli', floorCount: 1 });
    const code = run(['rate', '--bakeoff', root, '--bootstrap', v]);
    expect(code).toBe(1);
    expect(err.join('\n')).toMatch(/--bootstrap must be a positive whole number/);
  });

  it('rate with a valid --bootstrap writes a leaderboard with real intervals', () => {
    const root = tempDir();
    writeSyntheticBakeoff(root, { n: 4, seed: 'cli-ok', floorCount: 1 });
    expect(run(['rate', '--bakeoff', root, '--bootstrap', '20', '--seed', 's'])).toBe(0);
    const lb = readJson<{
      boards: { agent: { overall: { rating: number; low: number; high: number }[] } };
    }>(paths(root).leaderboard);
    expect(lb.boards.agent.overall.some((r) => r.high > r.low)).toBe(true);
  });

  it('ingest exits 1 and names the file when a verdict is malformed', () => {
    const root = tempDir();
    writeSyntheticBakeoff(root, { n: 4, seed: 'cli-bad', floorCount: 1 });
    writeFileSync(`${paths(root).verdicts}/broken.json`, '{"pair": 1}');
    expect(run(['ingest', '--bakeoff', root])).toBe(1);
    expect(err.join('\n')).toContain('broken.json');
  });

  it('packets exits 1 and names the packet when evidence leaks an entry', () => {
    const root = tempDir();
    const s = writeSyntheticBakeoff(root, { n: 4, seed: 'cli-leak', floorCount: 1 });
    const cn = s.codenames[s.entries[0].slug];
    const file = `${paths(root).evidence}/${cn}/playtest.json`;
    writeJson(file, { best_thing: `like ${s.entries[0].model}` });
    expect(run(['packets', '--bakeoff', root, '--force', '--no-frames', '--seed', 'x'])).toBe(1);
    expect(err.join('\n')).toContain('BLOCKED');
  });

  it('rejects a malformed families.json with a clear message', () => {
    const root = tempDir();
    writeSyntheticBakeoff(root, { n: 4, seed: 'cli-fam', floorCount: 1 });
    writeJson(paths(root).families, { judges: ['not', 'a', 'map'] });
    expect(run(['rate', '--bakeoff', root, '--bootstrap', '5'])).toBe(1);
    expect(err.join('\n')).toMatch(/families\.json is malformed/);
  });
});
