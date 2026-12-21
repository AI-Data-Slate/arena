import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';

export interface ArenaState {
  screen: string;
  turn: number;
  over: boolean;
  winner: string | null;
}

export const DESKTOP = { width: 1440, height: 900 };
export const MOBILE = { width: 390, height: 844 };

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function launch(): Promise<Browser> {
  return chromium.launch({
    headless: true,
    // Autoplay must not be blocked, or sound could never be measured.
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
}

/** Records every request that leaves the entry's own origin. */
export class OriginGuard {
  readonly external: string[] = [];
  constructor(private readonly origin: string) {}

  /**
   * Intercept every request on the context. Same-origin requests pass through; anything
   * else is recorded and answered locally with an empty 200, so a leak is both counted
   * and harmless, and does not add a second symptom (a console error) to the report.
   */
  async attach(context: BrowserContext): Promise<void> {
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (/^(data|blob|about):/.test(url)) return route.continue();
      if (new URL(url).origin === this.origin) return route.continue();
      this.external.push(url);
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'text/plain',
        body: '',
      });
    });
  }
}

/** Wraps AudioContext so a run can report whether any sound source was started. */
const AUDIO_PROBE = `(() => {
  const state = { contexts: 0, started: 0 };
  window.__arenaAudioProbe = state;
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const Native = window[name];
    if (!Native) continue;
    window[name] = class extends Native {
      constructor(...args) {
        super(...args);
        state.contexts++;
      }
      createOscillator() {
        const node = super.createOscillator();
        const start = node.start.bind(node);
        node.start = (...a) => { state.started++; return start(...a); };
        return node;
      }
      createBufferSource() {
        const node = super.createBufferSource();
        const start = node.start.bind(node);
        node.start = (...a) => { state.started++; return start(...a); };
        return node;
      }
    };
  }
})();`;

export async function newContext(
  browser: Browser,
  guard: OriginGuard,
  viewport: { width: number; height: number },
  extra: Parameters<Browser['newContext']>[0] = {},
): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport, ...extra });
  await guard.attach(context);
  await context.addInitScript(AUDIO_PROBE);
  return context;
}

/** Collects uncaught exceptions and console.error calls on a page. */
export function watchErrors(page: Page, into: string[]): void {
  page.on('pageerror', (error) => into.push(`exception: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') into.push(`console.error: ${message.text()}`);
  });
}

/** Read `window.__arena.getState()`; null when the hook is absent or throws. */
export async function readState(page: Page): Promise<ArenaState | null> {
  try {
    const value = await page.evaluate<unknown>(() => {
      const hook = (window as unknown as { __arena?: { getState?: () => unknown } }).__arena;
      return typeof hook?.getState === 'function' ? hook.getState() : null;
    });
    return value as ArenaState | null;
  } catch {
    return null;
  }
}

/** Problems with the shape of `window.__arena` and its state; empty list means valid. */
export async function hookProblems(page: Page): Promise<string[]> {
  const raw = await page.evaluate(() => {
    const hook = (window as unknown as { __arena?: Record<string, unknown> }).__arena;
    if (!hook || typeof hook !== 'object') return { missing: true } as const;
    let state: unknown;
    let threw = '';
    try {
      state = typeof hook.getState === 'function' ? (hook.getState as () => unknown)() : undefined;
    } catch (error) {
      threw = String(error);
    }
    return {
      version: hook.version,
      title: hook.title,
      hasGetState: typeof hook.getState === 'function',
      state,
      threw,
    };
  });
  if ('missing' in raw) return ['window.__arena is not defined'];
  const problems: string[] = [];
  if (raw.version !== 1) problems.push(`version is ${JSON.stringify(raw.version)}, expected 1`);
  if (typeof raw.title !== 'string') problems.push('title is not a string');
  if (!raw.hasGetState) problems.push('getState is not a function');
  if (raw.threw) problems.push(`getState threw: ${raw.threw}`);
  const s = raw.state as Partial<ArenaState> | undefined;
  if (raw.hasGetState && !raw.threw) {
    if (!s || typeof s !== 'object') problems.push('getState() did not return an object');
    else {
      if (typeof s.screen !== 'string') problems.push('state.screen is not a string');
      if (typeof s.turn !== 'number' || !Number.isFinite(s.turn))
        problems.push('state.turn is not a number');
      if (typeof s.over !== 'boolean') problems.push('state.over is not a boolean');
      if (s.winner !== null && typeof s.winner !== 'string')
        problems.push('state.winner is neither string nor null');
    }
  }
  return problems;
}

/**
 * True when the screenshot holds something other than one flat colour. Decoded in a scratch
 * page so no image library is needed: the dominant colour must cover under 99.9% of pixels.
 */
export async function isPainted(scratch: Page, png: Buffer): Promise<boolean> {
  return scratch.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 225;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const counts = new Map<number, number>();
    for (let i = 0; i < data.length; i += 4) {
      const key = ((data[i]! >> 3) << 10) | ((data[i + 1]! >> 3) << 5) | (data[i + 2]! >> 3);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const total = data.length / 4;
    return Math.max(...counts.values()) / total < 0.999;
  }, png.toString('base64'));
}

export async function audioProbe(page: Page): Promise<{ contexts: number; started: number }> {
  try {
    return await page.evaluate(
      () =>
        (window as unknown as { __arenaAudioProbe?: { contexts: number; started: number } })
          .__arenaAudioProbe ?? { contexts: 0, started: 0 },
    );
  } catch {
    return { contexts: 0, started: 0 };
  }
}

/** Entry URL with query parameters, relative to the mounted entry root. */
export function entryUrl(base: string, params: Record<string, string> = {}): string {
  const query = new URLSearchParams(params).toString();
  return query ? `${base}?${query}` : base;
}
