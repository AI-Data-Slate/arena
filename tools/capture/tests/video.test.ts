import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, afterAll, describe, expect, it } from 'vitest';
import { ensureVideoSize, ffmpegPath } from '../src/capture.js';

const tmpRoot = process.env.TMPDIR ?? os.tmpdir();
let srcDir: string;
let dir: string | undefined;
let source: string;
let sourceSize: number;
const ffmpeg = ffmpegPath();

/** A noisy 8 s VP8 clip, big enough that a low bitrate shrinks it a lot. */
beforeAll(async () => {
  srcDir = await mkdtemp(path.join(tmpRoot, 'video-src-'));
  source = path.join(srcDir, 'src.webm');
  const made = spawnSync(
    ffmpeg,
    [
      ...['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25', '-t', '8'],
      ...['-vf', 'noise=alls=60:allf=t', '-c:v', 'libvpx', '-b:v', '4M', source],
    ],
    { stdio: 'ignore' },
  );
  expect(made.status).toBe(0);
  sourceSize = (await stat(source)).size;
}, 120_000);

afterAll(async () => {
  await rm(srcDir, { recursive: true, force: true });
});

afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function fresh(): Promise<string> {
  dir = await mkdtemp(path.join(tmpRoot, 'video-test-'));
  const file = path.join(dir, 'attract.webm');
  await copyFile(source, file);
  return file;
}

/** Duration in seconds; a clean decode of every frame proves the file is playable. */
function decodedSeconds(file: string): number {
  const decode = spawnSync(ffmpeg, ['-v', 'error', '-i', file, '-f', 'null', '-'], {
    encoding: 'utf8',
  });
  expect(decode.status).toBe(0);
  expect(decode.stderr).toBe('');
  const probe = spawnSync(ffmpeg, ['-i', file], { encoding: 'utf8' });
  const m = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(probe.stderr);
  expect(m).not.toBeNull();
  return Number(m![1]) * 3600 + Number(m![2]) * 60 + Number(m![3]);
}

describe('ffmpegPath', () => {
  it('uses the bundled binary when the package resolves', () => {
    expect(ffmpegPath(() => '/opt/bundled/ffmpeg')).toBe('/opt/bundled/ffmpeg');
  });

  it('falls back to ffmpeg on PATH when the package is missing or empty', () => {
    expect(
      ffmpegPath(() => {
        throw new Error("Cannot find module '@ffmpeg-installer/ffmpeg'");
      }),
    ).toBe('ffmpeg');
    expect(ffmpegPath(() => undefined)).toBe('ffmpeg');
  });

  it('resolves the real bundled package from the capture workspace', () => {
    expect(ffmpegPath()).not.toBe('ffmpeg');
  });
});

describe('attract video size cap', () => {
  it('leaves a recording under the cap untouched', async () => {
    const file = await fresh();
    const attempts: string[] = [];
    await ensureVideoSize(file, sourceSize + 1, { onAttempt: (b) => attempts.push(b) });
    expect(attempts).toEqual([]);
    expect((await stat(file)).size).toBe(sourceSize);
  });

  it(
    'walks the falling bitrates until one fits, keeps the length and leaves no temp file',
    { timeout: 180_000 },
    async () => {
      const file = await fresh();
      const attempts: string[] = [];
      // 3M barely shrinks the 4M clip and 200k fits, so the loop must take its second step.
      const cap = Math.floor(sourceSize / 4);
      await ensureVideoSize(file, cap, {
        bitrates: ['3M', '200k'],
        onAttempt: (b) => attempts.push(b),
      });
      expect(attempts).toEqual(['3M', '200k']);
      expect((await stat(file)).size).toBeLessThanOrEqual(cap);
      const seconds = decodedSeconds(file);
      expect(seconds).toBeGreaterThan(7.5);
      expect(seconds).toBeLessThan(8.5);
      expect(await readdir(dir!)).toEqual(['attract.webm']);
    },
  );

  it('stops at the first bitrate that fits', { timeout: 120_000 }, async () => {
    const file = await fresh();
    const attempts: string[] = [];
    await ensureVideoSize(file, Math.floor(sourceSize / 2), {
      bitrates: ['900k', '200k'],
      onAttempt: (b) => attempts.push(b),
    });
    expect(attempts).toEqual(['900k']);
  });

  it(
    'throws when no bitrate fits, keeps the original and removes the temp file',
    { timeout: 120_000 },
    async () => {
      const file = await fresh();
      await expect(ensureVideoSize(file, 1000, { bitrates: ['900k'] })).rejects.toThrow(
        /still over 8 MB/,
      );
      expect((await stat(file)).size).toBe(sourceSize);
      expect(await readdir(dir!)).toEqual(['attract.webm']);
    },
  );

  it('throws when ffmpeg is missing and keeps the original', async () => {
    const file = await fresh();
    await expect(
      ensureVideoSize(file, 1000, { ffmpeg: path.join(dir!, 'no-such-ffmpeg') }),
    ).rejects.toThrow(/ffmpeg could not shrink it/);
    expect((await stat(file)).size).toBe(sourceSize);
    expect(await readdir(dir!)).toEqual(['attract.webm']);
  });

  it('throws when ffmpeg exits non-zero and keeps the original', async () => {
    const file = await fresh();
    await expect(ensureVideoSize(file, 1000, { ffmpeg: 'false' })).rejects.toThrow(
      /ffmpeg could not shrink it/,
    );
    expect((await stat(file)).size).toBe(sourceSize);
    expect(await readdir(dir!)).toEqual(['attract.webm']);
  });
});
