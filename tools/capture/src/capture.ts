import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { copyFile, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { MOBILE, OriginGuard, entryUrl, launch, newContext, readState, sleep } from './browser.js';
import { serveStatic } from './server.js';

export const VIDEO_SIZE = { width: 1280, height: 720 };
export const MAX_VIDEO_BYTES = 8 * 1024 * 1024;
const SHOW_SEED = 'show';

export interface CaptureOptions {
  /** Built `dist/` directory of the entry. */
  dist: string;
  outDir: string;
  /** Length of the attract recording; the spec value is 60. */
  durationS?: number;
  /** How long to wait for the result screen to appear. */
  resultTimeoutMs?: number;
  log?: (line: string) => void;
}

export const SHOT_FILES = [
  'title.png',
  'attract-10s.png',
  'attract-30s.png',
  'attract-60s.png',
  'result.png',
  'mobile.png',
] as const;

/**
 * Evidence from a built entry: `attract.webm`, `poster.png` and `shots/<six>.png`.
 * Marks are scaled with `durationS` (10/30/60 and the 20 s poster at the spec length).
 */
export async function captureEvidence(options: CaptureOptions): Promise<void> {
  const durationS = options.durationS ?? 60;
  const log = options.log ?? (() => undefined);
  const shots = path.join(options.outDir, 'shots');
  await mkdir(shots, { recursive: true });
  const videoDir = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), 'arena-video-'));
  const server = await serveStatic(options.dist);
  const guard = new OriginGuard(server.origin);
  const browser = await launch();
  try {
    const attractUrl = entryUrl(server.url, { attract: '1', seed: SHOW_SEED });
    log('recording attract run, first screen, mobile and result in parallel...');
    await Promise.all([
      recordAttract({
        browser,
        guard,
        url: attractUrl,
        shots,
        videoDir,
        durationS,
        out: options.outDir,
      }),
      shotFirstScreen(browser, guard, server.url, path.join(shots, 'title.png')),
      shotMobile(browser, guard, server.url, path.join(shots, 'mobile.png')),
      shotResult(
        browser,
        guard,
        attractUrl,
        path.join(shots, 'result.png'),
        options.resultTimeoutMs ?? 600_000,
      ),
    ]);
  } finally {
    await browser.close();
    await server.close();
    await rm(videoDir, { recursive: true, force: true });
  }
  await ensureVideoSize(path.join(options.outDir, 'attract.webm'));
}

interface RecordArgs {
  browser: Browser;
  guard: OriginGuard;
  url: string;
  shots: string;
  videoDir: string;
  durationS: number;
  out: string;
}

async function recordAttract(args: RecordArgs): Promise<void> {
  const context = await newContext(args.browser, args.guard, VIDEO_SIZE, {
    recordVideo: { dir: args.videoDir, size: VIDEO_SIZE },
  });
  const page = await context.newPage();
  await page.goto(args.url, { waitUntil: 'load' });
  const t0 = Date.now();
  const marks: Array<[number, string[]]> = [
    [10, ['attract-10s.png']],
    [20, ['poster']],
    [30, ['attract-30s.png']],
    [60, ['attract-60s.png']],
  ];
  for (const [second, names] of marks) {
    const at = t0 + (second / 60) * args.durationS * 1000;
    await sleep(Math.max(0, at - Date.now()));
    for (const name of names) {
      const file =
        name === 'poster' ? path.join(args.out, 'poster.png') : path.join(args.shots, name);
      await page.screenshot({ path: file });
    }
  }
  const video = page.video();
  await context.close();
  if (!video) throw new Error('no video was recorded');
  await copyFile(await video.path(), path.join(args.out, 'attract.webm'));
}

async function shotFirstScreen(
  browser: Browser,
  guard: OriginGuard,
  url: string,
  file: string,
): Promise<void> {
  const context = await newContext(browser, guard, VIDEO_SIZE);
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await sleep(1_000);
  await page.screenshot({ path: file });
  await context.close();
}

async function shotMobile(
  browser: Browser,
  guard: OriginGuard,
  url: string,
  file: string,
): Promise<void> {
  const context = await newContext(browser, guard, MOBILE);
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await sleep(1_000);
  await page.screenshot({ path: file });
  await context.close();
}

/** Same seed as the recording, so the result is the one the video leads up to. */
async function shotResult(
  browser: Browser,
  guard: OriginGuard,
  url: string,
  file: string,
  timeoutMs: number,
): Promise<void> {
  const context = await newContext(browser, guard, VIDEO_SIZE);
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'load' });
  const ok = await waitForOver(page, timeoutMs);
  if (!ok)
    throw new Error(`the attract battle did not finish within ${Math.round(timeoutMs / 1000)} s`);
  await sleep(600);
  await page.screenshot({ path: file });
  await context.close();
}

export async function waitForOver(page: Page, timeoutMs: number): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if ((await readState(page))?.over) return true;
    await sleep(150);
  }
  return false;
}

/** Where the bundled ffmpeg path comes from; replaced in tests. */
export type BundledFfmpeg = () => string | undefined;

const bundledFfmpeg: BundledFfmpeg = () =>
  (createRequire(import.meta.url)('@ffmpeg-installer/ffmpeg') as { path?: string }).path;

/** The bundled ffmpeg from `@ffmpeg-installer/ffmpeg` (a runtime dependency), else `ffmpeg` on PATH. */
export function ffmpegPath(bundled: BundledFfmpeg = bundledFfmpeg): string {
  try {
    const found = bundled();
    if (found) return found;
  } catch {
    // not installed: fall back to PATH
  }
  return 'ffmpeg';
}

export interface EnsureVideoOptions {
  /** ffmpeg binary; default `ffmpegPath()`. */
  ffmpeg?: string;
  /** Falling bitrates to try, in order. */
  bitrates?: string[];
  /** Called with each bitrate tried, for tests. */
  onAttempt?: (bitrate: string) => void;
}

/**
 * Playwright records VP8 at a bitrate that can reach 13-17 MB per minute, so a recording over
 * the cap is re-encoded (same size and length) at falling bitrates until it fits. The original
 * file is only replaced by an output that fits, and the temporary file is always removed.
 */
export async function ensureVideoSize(
  file: string,
  maxBytes = MAX_VIDEO_BYTES,
  opts: EnsureVideoOptions = {},
): Promise<void> {
  if ((await stat(file)).size <= maxBytes) return;
  const ffmpeg = opts.ffmpeg ?? ffmpegPath();
  const tmp = `${file}.small.webm`;
  try {
    for (const bitrate of opts.bitrates ?? ['900k', '600k', '400k', '250k']) {
      opts.onAttempt?.(bitrate);
      const code = await new Promise<number | null>((resolve) => {
        const child = spawn(
          ffmpeg,
          ['-y', '-i', file, '-c:v', 'libvpx', '-b:v', bitrate, '-maxrate', bitrate, '-an', tmp],
          { stdio: 'ignore' },
        );
        child.on('error', () => resolve(null));
        child.on('exit', resolve);
      });
      if (code !== 0) throw new Error('attract.webm is over 8 MB and ffmpeg could not shrink it');
      if ((await stat(tmp)).size <= maxBytes) {
        await copyFile(tmp, file);
        return;
      }
    }
    throw new Error('attract.webm is still over 8 MB after re-encoding');
  } finally {
    await rm(tmp, { force: true });
  }
}
