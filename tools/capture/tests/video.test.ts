import { spawnSync } from 'node:child_process';
import { mkdtemp, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ensureVideoSize, ffmpegPath } from '../src/capture.js';

describe('attract video size cap', () => {
  it('re-encodes an oversize recording with the bundled ffmpeg', { timeout: 120_000 }, async () => {
    const dir = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), 'video-test-'));
    const file = path.join(dir, 'attract.webm');
    const made = spawnSync(
      ffmpegPath(),
      [
        ...['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25', '-t', '8'],
        ...['-vf', 'noise=alls=60:allf=t', '-c:v', 'libvpx', '-b:v', '4M', file],
      ],
      { stdio: 'ignore' },
    );
    expect(made.status).toBe(0);
    const before = (await stat(file)).size;
    const cap = Math.floor(before / 2);
    await ensureVideoSize(file, cap);
    expect((await stat(file)).size).toBeLessThanOrEqual(cap);
  });
});
