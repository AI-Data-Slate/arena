import path from 'node:path';
import type { Browser, Page } from '@playwright/test';
import {
  DESKTOP,
  MOBILE,
  OriginGuard,
  audioProbe,
  entryUrl,
  hookProblems,
  isPainted,
  launch,
  newContext,
  readState,
  sleep,
  watchErrors,
  type ArenaState,
} from './browser.js';
import { dirSize, fileExists, runBuild } from './build.js';
import { serveStatic } from './server.js';

export const GATE_NAMES = [
  'build',
  'size',
  'loads',
  'hook',
  'offline',
  'clean',
  'attract',
  'seeded',
] as const;
export type GateName = (typeof GATE_NAMES)[number];

/** `skip` only ever follows a failed gate it depends on; it never counts as a pass. */
export type GateStatus = 'pass' | 'fail' | 'skip';

export interface GateResult {
  name: GateName;
  status: GateStatus;
  detail: string;
}

export interface Measurements {
  /** Frames per second over the first 3 s of an attract run; null if it could not run. */
  attractFps: number | null;
  /** First contentful paint of the first screen in ms; null if the browser reported none. */
  timeToFirstPaintMs: number | null;
  horizontalScroll390: { overflowPx: number; scrollWidth: number; innerWidth: number } | null;
  /** Whether an AudioContext was created and a sound source started during attract. */
  sound: { audioContextCreated: boolean; soundStarted: boolean };
}

export interface GateLimits {
  maxDistBytes: number;
  loadTimeoutMs: number;
  /** How long the clean run must stay free of errors (spec: 3 minutes). */
  cleanMs: number;
  /** How long an attract battle may take to finish (spec: 10 minutes). */
  attractTimeoutMs: number;
}

export const DEFAULT_LIMITS: GateLimits = {
  maxDistBytes: 15 * 1024 * 1024,
  loadTimeoutMs: 5_000,
  cleanMs: 180_000,
  attractTimeoutMs: 600_000,
};

export interface GateOptions {
  /** Entry directory (holds package.json) or, with `staticDir`, a directory served as is. */
  dir: string;
  /** Name written into the report; use the codename for evidence. */
  label: string;
  /** Serve `dir` directly and skip `npm run build` (used by the fixtures). */
  staticDir?: boolean;
  limits?: Partial<GateLimits>;
  log?: (line: string) => void;
}

export interface GateReport {
  entry: string;
  passed: boolean;
  gates: GateResult[];
  measurements: Measurements;
  limits: GateLimits;
}

const SEED = 'gate';

/**
 * Frames per second over 3 s. Kept as a string: tsx injects a `__name` helper into named
 * functions inside compiled callbacks, and that helper does not exist in the page.
 */
const FPS_PROBE = `new Promise((resolve) => {
  let frames = 0;
  const start = performance.now();
  const tick = () => {
    frames++;
    const elapsed = performance.now() - start;
    if (elapsed >= 3000) resolve(Math.round((frames / elapsed) * 10000) / 10);
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})`;

export async function runGates(options: GateOptions): Promise<GateReport> {
  const limits: GateLimits = { ...DEFAULT_LIMITS, ...options.limits };
  const log = options.log ?? (() => undefined);
  const results = new Map<GateName, GateResult>();
  const set = (name: GateName, status: GateStatus, detail: string): void => {
    results.set(name, { name, status, detail });
  };
  const measurements: Measurements = {
    attractFps: null,
    timeToFirstPaintMs: null,
    horizontalScroll390: null,
    sound: { audioContextCreated: false, soundStarted: false },
  };
  const finish = (): GateReport => {
    const gates = GATE_NAMES.map(
      (name) => results.get(name) ?? { name, status: 'skip' as const, detail: 'not run' },
    );
    return {
      entry: options.label,
      passed: gates.every((g) => g.status === 'pass'),
      gates,
      measurements,
      limits,
    };
  };

  // build + size
  const dist = options.staticDir ? options.dir : path.join(options.dir, 'dist');
  if (options.staticDir) {
    set('build', 'pass', 'static directory, no build step');
  } else {
    log('building...');
    const build = await runBuild(options.dir);
    if (build.ok && !(await fileExists(path.join(dist, 'index.html')))) {
      set('build', 'fail', 'build exited 0 but dist/index.html does not exist');
    } else {
      set('build', build.ok ? 'pass' : 'fail', build.detail);
    }
  }
  if (results.get('build')?.status !== 'pass') {
    for (const name of GATE_NAMES.slice(1)) set(name, 'skip', 'build failed');
    return finish();
  }
  const bytes = await dirSize(dist);
  const mb = (bytes / 1024 / 1024).toFixed(2);
  set(
    'size',
    bytes <= limits.maxDistBytes ? 'pass' : 'fail',
    `dist is ${mb} MB (limit ${(limits.maxDistBytes / 1024 / 1024).toFixed(0)} MB)`,
  );

  const server = await serveStatic(dist);
  const guard = new OriginGuard(server.origin);
  const browser = await launch();
  try {
    await browserGates({
      browser,
      server,
      guard,
      limits,
      set,
      status: (name) => results.get(name)?.status,
      measurements,
      log,
    });
  } finally {
    await browser.close();
    await server.close();
  }
  set(
    'offline',
    guard.external.length === 0 ? 'pass' : 'fail',
    guard.external.length === 0
      ? 'no request left the page origin'
      : `${guard.external.length} external request(s): ${[...new Set(guard.external)].slice(0, 3).join(', ')}`,
  );
  return finish();
}

interface Ctx {
  browser: Browser;
  server: { url: string };
  guard: OriginGuard;
  limits: GateLimits;
  set: (name: GateName, status: GateStatus, detail: string) => void;
  status: (name: GateName) => GateStatus | undefined;
  measurements: Measurements;
  log: (line: string) => void;
}

async function browserGates(ctx: Ctx): Promise<void> {
  const { browser, server, guard, limits, set, status, measurements, log } = ctx;
  const errors: string[] = [];

  // loads + hook + the reported first-screen numbers
  log('first screen...');
  const scratchCtx = await newContext(browser, guard, DESKTOP);
  const scratch = await scratchCtx.newPage();
  const firstCtx = await newContext(browser, guard, DESKTOP);
  const first = await firstCtx.newPage();
  watchErrors(first, errors);
  const started = Date.now();
  let painted = false;
  try {
    await first.goto(server.url, { waitUntil: 'domcontentloaded', timeout: limits.loadTimeoutMs });
    while (!painted && Date.now() - started < limits.loadTimeoutMs) {
      painted = await isPainted(scratch, await first.screenshot());
      if (!painted) await sleep(150);
    }
  } catch (error) {
    set('loads', 'fail', `navigation failed: ${(error as Error).message.split('\n')[0]}`);
  }
  if (!status('loads')) {
    set(
      'loads',
      painted ? 'pass' : 'fail',
      painted
        ? `painted content after ${Date.now() - started} ms`
        : `still a blank page after ${limits.loadTimeoutMs} ms`,
    );
  }
  measurements.timeToFirstPaintMs = await first
    .evaluate(() => {
      const entry = performance.getEntriesByName('first-contentful-paint')[0];
      return entry ? Math.round(entry.startTime) : null;
    })
    .catch(() => null);

  const problems = painted ? await hookProblems(first).catch((e: Error) => [e.message]) : [];
  if (!painted) set('hook', 'skip', 'first screen did not load');
  else
    set(
      'hook',
      problems.length === 0 ? 'pass' : 'fail',
      problems.length === 0 ? 'window.__arena has the expected shape' : problems.join('; '),
    );
  await firstCtx.close();
  await scratchCtx.close();

  // horizontal scroll at 390x844 (reported only)
  const mobileCtx = await newContext(browser, guard, MOBILE);
  const mobile = await mobileCtx.newPage();
  try {
    await mobile.goto(server.url, { waitUntil: 'load', timeout: limits.loadTimeoutMs });
    await sleep(500);
    measurements.horizontalScroll390 = await mobile.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    }));
  } catch {
    measurements.horizontalScroll390 = null;
  }
  await mobileCtx.close();

  // two attract runs with the same seed, in parallel
  const hookOk = status('hook') === 'pass';
  log('attract runs...');
  const attractUrl = entryUrl(server.url, { attract: '1', seed: SEED });
  const [a, b] = await Promise.all([
    attractRun({ ctx, url: attractUrl, errors, observeMs: limits.cleanMs, measure: true, hookOk }),
    hookOk
      ? attractRun({ ctx, url: attractUrl, errors, observeMs: 0, measure: false, hookOk })
      : Promise.resolve<RunOutcome>({ end: null }),
  ]);

  measurements.attractFps = a.fps ?? null;
  if (a.audio) {
    measurements.sound = {
      audioContextCreated: a.audio.contexts > 0,
      soundStarted: a.audio.started > 0,
    };
  }

  set(
    'clean',
    errors.length === 0 ? 'pass' : 'fail',
    errors.length === 0
      ? `no errors in ${Math.round(limits.cleanMs / 1000)} s of attract`
      : `${errors.length} error(s), first: ${errors[0]!.slice(0, 160)}`,
  );
  if (!hookOk) {
    set('attract', 'skip', 'hook gate did not pass');
    set('seeded', 'skip', 'hook gate did not pass');
    return;
  }
  const limitS = Math.round(limits.attractTimeoutMs / 1000);
  if (!a.end) {
    set('attract', 'fail', `over never became true within ${limitS} s`);
    set('seeded', 'skip', 'attract run did not finish');
    return;
  }
  set(
    'attract',
    'pass',
    `over after ${Math.round(a.end.afterMs / 1000)} s, winner ${a.end.winner}`,
  );
  if (!b.end) {
    set('seeded', 'fail', `second run with the same seed never finished within ${limitS} s`);
    return;
  }
  const same = a.end.winner === b.end.winner && a.end.turn === b.end.turn;
  set(
    'seeded',
    same ? 'pass' : 'fail',
    same
      ? `both runs ended turn ${a.end.turn}, winner ${a.end.winner}`
      : `run 1: turn ${a.end.turn} winner ${a.end.winner}; run 2: turn ${b.end.turn} winner ${b.end.winner}`,
  );
}

const OVER_RECORDER = `(() => {
  const timer = setInterval(() => {
    try {
      const s = window.__arena && window.__arena.getState && window.__arena.getState();
      if (s && s.over) {
        window.__gateOver = { over: true, winner: s.winner, turn: s.turn };
        clearInterval(timer);
      }
    } catch (_) {}
  }, 50);
})();`;

async function readLatchedOver(page: Page): Promise<ArenaState | null> {
  try {
    return await page.evaluate<ArenaState | null>(
      () => (window as unknown as { __gateOver?: ArenaState }).__gateOver ?? null,
    );
  } catch {
    return null;
  }
}

interface RunOutcome {
  end: { winner: string | null; turn: number; afterMs: number } | null;
  fps?: number | null;
  audio?: { contexts: number; started: number };
}

interface RunArgs {
  ctx: Ctx;
  url: string;
  errors: string[];
  observeMs: number;
  measure: boolean;
  hookOk: boolean;
}

/**
 * Open the entry in attract mode. Polls until `over` is true or the attract limit passes,
 * and keeps observing for at least `observeMs` so console errors keep being collected.
 */
async function attractRun(args: RunArgs): Promise<RunOutcome> {
  const { ctx, url, errors, observeMs, measure, hookOk } = args;
  const context = await newContext(ctx.browser, ctx.guard, DESKTOP);
  const page: Page = await context.newPage();
  watchErrors(page, errors);
  // An in-page recorder latches the first `over` state, so an entry whose attract mode loops
  // (result shown ~5 s, then a new battle) is still caught even if the host poll stalls.
  await page.addInitScript(OVER_RECORDER);
  const t0 = Date.now();
  let end: RunOutcome['end'] = null;
  let fps: number | null = null;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: ctx.limits.loadTimeoutMs });
    if (measure) {
      fps = await page.evaluate<number>(FPS_PROBE).catch(() => null);
    }
    for (;;) {
      const elapsed = Date.now() - t0;
      if (hookOk && !end) {
        const latched = await readLatchedOver(page);
        const state: ArenaState | null = latched ?? (await readState(page));
        if (state?.over) end = { winner: state.winner, turn: state.turn, afterMs: elapsed };
      }
      const done = hookOk ? end !== null : false;
      if (elapsed >= observeMs && (done || !hookOk || elapsed >= ctx.limits.attractTimeoutMs))
        break;
      await sleep(200);
    }
  } catch (error) {
    errors.push(`exception: ${(error as Error).message.split('\n')[0]}`);
  }
  const audio = measure ? await audioProbe(page) : undefined;
  await context.close();
  return { end, fps, audio };
}
