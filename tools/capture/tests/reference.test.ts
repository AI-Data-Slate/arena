import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHOT_FILES } from '../src/capture.js';
import { GATE_NAMES, runGates } from '../src/gates.js';
import { repoRoot } from '../src/paths.js';

const entry = path.join(repoRoot, 'demos/fleet-reference');
const tsx = createRequire(path.join(repoRoot, 'package.json')).resolve('tsx/cli');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

// One file, run in order: the first test builds dist/, the others reuse it.
describe('fleet-reference against the real tools', { timeout: 300_000 }, () => {
  it('passes every gate', async () => {
    const report = await runGates({
      dir: entry,
      label: 'reference',
      // The 3-minute watch is shortened; the battle still has to finish at its real pace.
      limits: { cleanMs: 5_000, attractTimeoutMs: 150_000 },
    });
    expect(report.gates.map((g) => `${g.name}:${g.status}`)).toEqual(
      GATE_NAMES.map((name) => `${name}:pass`),
    );
    expect(report.measurements.attractFps).toBeGreaterThan(10);
    expect(report.measurements.horizontalScroll390?.overflowPx).toBe(0);
  });

  it('capture writes video, poster and six shots, and nothing carries the slug', async () => {
    const out = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), 'capture-'));
    const result = spawnSync(
      process.execPath,
      [
        tsx,
        path.join(repoRoot, 'tools/capture/src/capture-cli.ts'),
        'fleet-reference',
        '--out',
        out,
        '--codename',
        'kestrel',
        '--skip-build',
        '--duration',
        '12',
        '--result-timeout',
        '150',
      ],
      { encoding: 'utf8' },
    );
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stdout).not.toContain('fleet-reference');
    const video = await stat(path.join(out, 'attract.webm'));
    expect(video.size).toBeGreaterThan(1_000);
    expect(video.size).toBeLessThanOrEqual(8 * 1024 * 1024);
    for (const file of ['poster.png', ...SHOT_FILES.map((f) => `shots/${f}`)]) {
      const head = (await readFile(path.join(out, file))).subarray(0, 4);
      expect(head.equals(PNG), file).toBe(true);
    }
    const files = [...(await readdir(out)), ...(await readdir(path.join(out, 'shots')))];
    for (const name of files) expect(name).not.toContain('fleet-reference');
    const needle = Buffer.from('fleet-reference');
    for (const file of ['attract.webm', 'poster.png', ...SHOT_FILES.map((f) => `shots/${f}`)]) {
      expect((await readFile(path.join(out, file))).includes(needle), file).toBe(false);
    }
  });

  it('shot.mjs works from inside the entry directory with no arguments', async () => {
    // The only flags are timing overrides so the test does not wait a full minute.
    const result = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'tools/capture/bin/shot.mjs'),
        '--skip-build',
        '--early-seconds',
        '2',
        '--late-seconds',
        '4',
      ],
      { cwd: entry, encoding: 'utf8' },
    );
    expect(result.status, result.stdout + result.stderr).toBe(0);
    for (const file of ['title', 'attract-10s', 'attract-60s', 'mobile']) {
      const head = (await readFile(path.join(entry, 'shots', `${file}.png`))).subarray(0, 4);
      expect(head.equals(PNG), file).toBe(true);
    }
  });
});
