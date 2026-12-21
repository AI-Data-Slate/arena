import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DemoManifest } from '../scripts/validate-demos.js';
import { isVotable, normalizeGates, resolveBakeoffs } from '../scripts/build-bakeoff.js';

describe('isVotable', () => {
  const m = (over: Record<string, unknown>) =>
    ({ codename: 'finch', ...over }) as unknown as DemoManifest;
  it('accepts a built contestant and rejects anchors, the broken fixture, dnf and uncodenamed entries', () => {
    expect(isVotable(m({ role: 'contestant', status: 'ok' }))).toBe(true);
    expect(isVotable(m({ status: 'ok' }))).toBe(true);
    expect(isVotable(m({ role: 'anchor', status: 'ok' }))).toBe(false);
    expect(isVotable(m({ role: 'broken', status: 'ok' }))).toBe(false);
    expect(isVotable(m({ status: 'dnf' }))).toBe(false);
    expect(isVotable(m({ codename: undefined, status: 'ok' }))).toBe(false);
  });
});

describe('normalizeGates', () => {
  it('reads the runner array shape and the object map shapes', () => {
    expect(
      normalizeGates({
        gates: [
          { name: 'build', status: 'pass' },
          { name: 'loads', status: 'fail' },
          { name: 'hook', status: 'skip' },
        ],
      }),
    ).toEqual({ build: true, loads: false });
    expect(normalizeGates({ gates: { build: true, size: { passed: false } } })).toEqual({
      build: true,
      size: false,
    });
    expect(normalizeGates({ gates: [] })).toBeUndefined();
  });
});

async function write(file: string, content: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
}

describe('resolveBakeoffs with real bake-off data', () => {
  it('uses bakeoffs/<id>/judging over fixtures and reads codenames', async () => {
    const root = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), 'arena-bakeoff-'));
    const dir = path.join(root, 'bakeoffs', 'demo-off');
    await write(path.join(dir, 'BRIEF.md'), '# Demo Off — brief\n\n**"Which is better?"**\n');
    await write(
      path.join(dir, 'judging', 'leaderboard.json'),
      '{"boards":{"agent":{"entries":[]}}}',
    );
    await write(
      path.join(dir, 'judging', 'codenames.json'),
      JSON.stringify({ 'Entry Kestrel': 'fleet-a', 'fleet-b': 'Marlin' }),
    );
    await mkdir(path.join(root, 'demos', 'fleet-a'), { recursive: true });
    await mkdir(path.join(root, 'demos', 'fleet-b'), { recursive: true });

    const build = await resolveBakeoffs(root);
    const info = build.bakeoffs.find((b) => b.id === 'demo-off');
    expect(info).toMatchObject({ fixture: false, question: 'Which is better?', status: 'current' });
    expect(build.fixtureDemos).toEqual([]);
    expect(build.codenames.get('fleet-a')).toBe('kestrel');
    expect(build.codenames.get('fleet-b')).toBe('marlin');
  });

  it('has no codenames when the real bake-off has no judging output', async () => {
    const root = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), 'arena-bakeoff-'));
    await write(path.join(root, 'bakeoffs', 'x', 'BRIEF.md'), '# X — brief\n');
    const build = await resolveBakeoffs(root);
    expect(build.codenames.size).toBe(0);
  });
});
