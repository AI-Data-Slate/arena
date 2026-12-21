import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GATE_NAMES, runGates, type GateName } from '../src/gates.js';
import { repoRoot } from '../src/paths.js';

const fixtures = path.join(repoRoot, 'tools/capture/fixtures');
const fast = { cleanMs: 2_500, attractTimeoutMs: 4_000, loadTimeoutMs: 2_000 };
const run = (name: string) =>
  runGates({ dir: path.join(fixtures, name), label: name, staticDir: true, limits: fast });

/** Each broken fixture, the one gate it breaks, and gates that cannot run once that one fails. */
const broken: Array<[string, GateName, GateName[]]> = [
  ['blank', 'loads', ['hook', 'attract', 'seeded']],
  ['no-hook', 'hook', ['attract', 'seeded']],
  ['external', 'offline', []],
  ['console-error', 'clean', []],
  ['attract-never-ends', 'attract', ['seeded']],
  ['unseeded', 'seeded', []],
];

describe('gate fixtures', () => {
  it.concurrent('the working fixture passes every gate', { timeout: 60_000 }, async () => {
    const report = await run('ok');
    expect(report.gates.map((g) => `${g.name}:${g.status}`)).toEqual(
      GATE_NAMES.map((name) => `${name}:pass`),
    );
    expect(report.passed).toBe(true);
    expect(report.measurements.timeToFirstPaintMs).not.toBeNull();
    expect(report.measurements.horizontalScroll390).not.toBeNull();
  });

  it.concurrent(
    'a looping attract with short result windows passes every gate',
    { timeout: 60_000 },
    async () => {
      const report = await run('loops');
      expect(report.gates.map((g) => `${g.name}:${g.status}`)).toEqual(
        GATE_NAMES.map((name) => `${name}:pass`),
      );
    },
  );

  for (const [name, gate, skipped] of broken) {
    it.concurrent(`${name} fails ${gate} and nothing else`, { timeout: 60_000 }, async () => {
      const report = await run(name);
      const failed = report.gates.filter((g) => g.status === 'fail').map((g) => g.name);
      expect(failed).toEqual([gate]);
      expect(report.gates.filter((g) => g.status === 'skip').map((g) => g.name)).toEqual(skipped);
      expect(report.passed).toBe(false);
    });
  }

  it('the CLI exits 0 when every gate passes and 1 when one fails, and writes gates.json', async () => {
    const tsx = createRequire(path.join(repoRoot, 'package.json')).resolve('tsx/cli');
    const cli = path.join(repoRoot, 'tools/capture/src/gates-cli.ts');
    const out = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), 'gates-cli-'));
    const args = ['--clean-seconds', '1', '--attract-timeout', '4', '--load-timeout', '2'];
    const call = (fixture: string, codename: string) =>
      spawnSync(
        process.execPath,
        [
          tsx,
          cli,
          '--static',
          path.join(fixtures, fixture),
          '--out',
          path.join(out, codename),
          '--codename',
          codename,
          ...args,
        ],
        { encoding: 'utf8' },
      );
    const good = call('ok', 'kestrel');
    expect(good.status, good.stdout + good.stderr).toBe(0);
    const bad = call('blank', 'heron');
    expect(bad.status, bad.stdout + bad.stderr).toBe(1);
    const written = JSON.parse(await readFile(path.join(out, 'heron', 'gates.json'), 'utf8')) as {
      entry: string;
      passed: boolean;
      gates: Array<{ name: string; status: string }>;
    };
    expect(written.entry).toBe('heron');
    expect(written.passed).toBe(false);
    expect(written.gates.find((g) => g.name === 'loads')?.status).toBe('fail');
  }, 60_000);
});
