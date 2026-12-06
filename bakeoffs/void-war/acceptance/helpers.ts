import { expect, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fleetsPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../rules/fleets.json',
);

interface FleetsData {
  fleets: Array<{
    faction: Faction;
    units: Array<{ id: string; x: number; y: number; heading: number }>;
  }>;
}

/** Deployment positions of one side, straight from rules/fleets.json. */
export function deployment(
  faction: Faction,
): Array<{ id: string; x: number; y: number; heading: number }> {
  const data = JSON.parse(readFileSync(fleetsPath, 'utf8')) as FleetsData;
  return data.fleets.find((f) => f.faction === faction)!.units;
}

// Mirrors CONTRACT.md section 3. Tests only ever READ this snapshot.
export type Faction = 'imperial' | 'traitor';

export interface ShipSnapshot {
  id: string;
  classId: string;
  faction: Faction;
  x: number;
  y: number;
  heading: number;
  hits: number;
  maxHits: number;
  blastMarkers: number;
  crippled: boolean;
  destroyed: boolean;
  activated: boolean;
  moved: number;
  criticals: string[];
}

export interface VoidWarSnapshot {
  version: 1;
  seed: string;
  screen: 'select' | 'battle' | 'result';
  playerFaction: Faction | null;
  aiFaction: Faction | null;
  turn: number;
  initiative: Faction | null;
  activeSide: Faction | null;
  activeShipId: string | null;
  phase: 'pick' | 'move' | 'shoot' | 'end-phase' | null;
  targetId: string | null;
  busy: boolean;
  ships: ShipSnapshot[];
  rolls: number;
  log: string[];
  result: 'victory' | 'defeat' | 'draw' | null;
  score: { imperial: number; traitor: number } | null;
}

export const UNIT_IDS = ['imp-bs', 'imp-cr', 'imp-esc', 'tra-bs', 'tra-cr', 'tra-esc'] as const;

export function other(f: Faction): Faction {
  return f === 'imperial' ? 'traitor' : 'imperial';
}

/** Read a deep copy of window.__voidwar. Never writes to the page. */
export async function snap(page: Page): Promise<VoidWarSnapshot> {
  const value = await page.evaluate(() => {
    const w = window as unknown as { __voidwar?: unknown };
    return w.__voidwar === undefined ? null : JSON.stringify(w.__voidwar);
  });
  if (value === null) throw new Error('window.__voidwar is not defined');
  return JSON.parse(value) as VoidWarSnapshot;
}

/** Wait until the game waits for the player or the game is over. */
export async function waitForPlayerOrEnd(page: Page, timeout = 30_000): Promise<VoidWarSnapshot> {
  await page.waitForFunction(
    () => {
      const s = (window as unknown as { __voidwar?: VoidWarSnapshot }).__voidwar;
      if (!s) return false;
      if (s.screen === 'result') return true;
      return (
        s.screen === 'battle' &&
        !s.busy &&
        s.activeSide === s.playerFaction &&
        (s.phase === 'pick' || s.phase === 'move' || s.phase === 'shoot')
      );
    },
    undefined,
    { timeout, polling: 50 },
  );
  return snap(page);
}

export async function waitNotBusy(page: Page, timeout = 15_000): Promise<VoidWarSnapshot> {
  await page.waitForFunction(
    () => {
      const s = (window as unknown as { __voidwar?: VoidWarSnapshot }).__voidwar;
      return !!s && !s.busy;
    },
    undefined,
    { timeout, polling: 50 },
  );
  return snap(page);
}

/** Collect requests that leave the page's own origin (external network at runtime). */
export function trackExternalRequests(page: Page, baseURL: string): string[] {
  const allowed = new URL(baseURL).origin;
  const external: string[] = [];
  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (new URL(url).origin !== allowed) external.push(url);
  });
  return external;
}

export function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** Load the game, pick a side, start the battle. Uses real clicks/taps. */
export async function startBattle(
  page: Page,
  faction: Faction,
  opts: { seed: string; fast?: boolean; tap?: boolean },
): Promise<VoidWarSnapshot> {
  const query = `?seed=${encodeURIComponent(opts.seed)}${opts.fast ? '&fast=1' : ''}`;
  await page.goto(query);
  await expect(page.getByTestId('faction-select')).toBeVisible();
  await press(page.getByTestId(`faction-${faction}`), opts.tap);
  await expect(page.getByTestId(`faction-${faction}`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('start-battle')).toBeEnabled();
  await press(page.getByTestId('start-battle'), opts.tap);
  await expect(page.getByTestId('board')).toBeVisible();
  return snap(page);
}

export async function press(locator: Locator, tap = false): Promise<void> {
  if (tap) await locator.tap();
  else await locator.click();
}

export function ownUnactivated(s: VoidWarSnapshot): ShipSnapshot[] {
  return s.ships.filter((u) => u.faction === s.playerFaction && !u.destroyed && !u.activated);
}

/**
 * In the `pick` phase, activate one of the player's units by clicking its token.
 * Tries the preferred ids first; falls back to any unactivated unit.
 */
export async function pickShip(
  page: Page,
  preferred: string[] = [],
  tap = false,
): Promise<VoidWarSnapshot> {
  const s = await snap(page);
  const candidates = ownUnactivated(s).sort(
    (a, b) => rank(preferred, a.id) - rank(preferred, b.id),
  );
  for (const unit of candidates) {
    const token = page.getByTestId(`ship-${unit.id}`);
    try {
      if (tap) await token.tap({ timeout: 3_000 });
      else await token.click({ timeout: 3_000 });
    } catch {
      continue; // token covered by another token; try the next one
    }
    const after = await waitNotBusy(page);
    // A covering own token may have been activated instead; any activation counts.
    if (after.activeShipId) return after;
  }
  throw new Error(`could not activate any of ${candidates.map((c) => c.id).join(', ')}`);
}

function rank(preferred: string[], id: string): number {
  const i = preferred.indexOf(id);
  return i === -1 ? preferred.length : i;
}

/** Press cmd-forward until it is disabled (or `max` steps). Returns steps taken. */
export async function moveAhead(page: Page, max = 30, tap = false): Promise<number> {
  const forward = page.getByTestId('cmd-forward');
  let steps = 0;
  while (steps < max && (await forward.isEnabled())) {
    await press(forward, tap);
    await waitNotBusy(page);
    steps += 1;
  }
  return steps;
}

/** End the active unit's activation with the keyboard (focus + Enter). */
export async function endActivationByKeyboard(page: Page): Promise<void> {
  const end = page.getByTestId('end-activation');
  await expect(end).toBeEnabled();
  await end.focus();
  await page.keyboard.press('Enter');
}

export function distance(a: ShipSnapshot, b: ShipSnapshot): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
