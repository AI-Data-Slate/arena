import { expect, test, type Page } from '@playwright/test';
import {
  deployment,
  distance,
  endActivationByKeyboard,
  moveAhead,
  other,
  pickShip,
  snap,
  startBattle,
  trackExternalRequests,
  trackPageErrors,
  UNIT_IDS,
  waitForPlayerOrEnd,
  waitNotBusy,
  type Faction,
  type VoidWarSnapshot,
} from './helpers';

// Desktop acceptance tests. Real pointer/keyboard input only; window.__voidwar is read-only.

test('AC1 loads: title, faction select, snapshot, no external requests', async ({
  page,
  baseURL,
}) => {
  const external = trackExternalRequests(page, baseURL!);
  const errors = trackPageErrors(page);
  await page.goto('?seed=1');
  await expect(page.getByTestId('game-title')).toHaveText(/Void War Rebellion/);
  await expect(page).toHaveTitle(/Void War Rebellion/);
  await expect(page.getByTestId('faction-select')).toBeVisible();
  await expect(page.getByTestId('faction-imperial')).toBeVisible();
  await expect(page.getByTestId('faction-traitor')).toBeVisible();
  await expect(page.getByTestId('start-battle')).toBeDisabled();
  const s = await snap(page);
  expect(s.version).toBe(1);
  expect(s.screen).toBe('select');
  expect(s.seed).toBe('1');
  await page.waitForLoadState('networkidle');
  expect(external, 'no external network requests at runtime').toEqual([]);
  expect(errors, 'no uncaught page errors').toEqual([]);
});

for (const faction of ['imperial', 'traitor'] as const) {
  test(`AC2 faction ${faction} is selectable and the battle starts`, async ({ page }) => {
    const s = await startBattle(page, faction, { seed: '42', fast: true });
    expect(s.screen).toBe('battle');
    expect(s.playerFaction).toBe(faction);
    expect(s.aiFaction).toBe(other(faction));
    expect(s.turn).toBe(1);
    expect(s.ships.map((u) => u.id).sort()).toEqual([...UNIT_IDS].sort());
    for (const id of UNIT_IDS) {
      const token = page.getByTestId(`ship-${id}`);
      await expect(token).toBeVisible();
      await expect(token).toHaveAttribute(
        'data-faction',
        id.startsWith('imp') ? 'imperial' : 'traitor',
      );
      await expect(token).toHaveAttribute('data-destroyed', 'false');
    }
    await expect(page.getByTestId('turn-counter')).toContainText('Turn 1');
    await expect(page.getByTestId('dice-tray')).toBeVisible();
    await expect(page.getByTestId('combat-log')).toBeVisible();
  });
}

/** Play the player's side: activate, steam ahead, shoot the nearest enemy that a weapon reaches. */
async function moveAndTryFire(
  page: Page,
  preferred: string[],
): Promise<'fired' | 'moved' | 'over'> {
  let s = await waitForPlayerOrEnd(page);
  if (s.screen === 'result') return 'over';
  if (s.phase === 'pick') s = await pickShip(page, preferred);
  const id = s.activeShipId!;
  const before = s.ships.find((u) => u.id === id)!;
  const steps = await moveAhead(page);
  s = await snap(page);
  const after = s.ships.find((u) => u.id === id)!;
  if (steps > 0) {
    expect(after.moved).toBeGreaterThan(0);
    expect(distance(before, after)).toBeGreaterThan(0.5);
  }
  const enemies = s.ships
    .filter((u) => u.faction !== s.playerFaction && !u.destroyed)
    .sort((a, b) => distance(after, a) - distance(after, b));
  for (const enemy of enemies) {
    try {
      await page.getByTestId(`ship-${enemy.id}`).click({ timeout: 3_000 });
    } catch {
      continue;
    }
    await waitNotBusy(page);
    const fire = page.getByTestId('cmd-fire');
    if (!(await fire.isEnabled())) continue;
    const { rolls: rollsBefore, log: logBefore0 } = await snap(page);
    const logBefore = logBefore0.length;
    await fire.click();
    await expect(
      page.locator('[data-testid="dice-tray"] [data-testid="die"]').first(),
    ).toBeVisible();
    const done = await waitNotBusy(page);
    expect(done.rolls).toBeGreaterThan(rollsBefore);
    expect(done.log.length).toBeGreaterThan(logBefore);
    const dice = page.locator('[data-testid="dice-tray"] [data-testid="die"]');
    expect(await dice.count()).toBeGreaterThan(0);
    for (const value of await dice.evaluateAll((els) =>
      els.map((e) => e.getAttribute('data-value')),
    )) {
      expect(['1', '2', '3', '4', '5', '6']).toContain(value);
    }
    await expect(page.getByTestId('log-entry').first()).toBeVisible();
    if (done.screen === 'battle' && done.activeShipId)
      await page.getByTestId('end-activation').click();
    return 'fired';
  }
  await page.getByTestId('end-activation').click();
  return 'moved';
}

for (const faction of ['imperial', 'traitor'] as const) {
  test(`AC3 a ${faction} ship can move and fire, with dice and a log entry`, async ({ page }) => {
    await startBattle(page, faction, { seed: '11', fast: true });
    const prefix = faction === 'imperial' ? 'imp' : 'tra';
    let fired = false;
    for (let i = 0; i < 18 && !fired; i++) {
      const outcome = await moveAndTryFire(page, [`${prefix}-bs`, `${prefix}-cr`, `${prefix}-esc`]);
      if (outcome === 'over') break;
      fired = outcome === 'fired';
    }
    expect(fired, 'the player fired at least once').toBe(true);
  });
}

test('AC4 dice visibly animate, then settle on d6 values', async ({ page }) => {
  // Normal speed. Turn 1 opens with the initiative roll, which must show in the dice tray.
  await startBattle(page, 'traitor', { seed: '5' });
  await expect(
    page.locator('[data-testid="dice-tray"] [data-testid="die"][data-rolling="true"]').first(),
  ).toBeVisible();
  await expect(page.locator('[data-testid="die"][data-rolling="true"]')).toHaveCount(0, {
    timeout: 5_000,
  });
  const values = await page
    .locator('[data-testid="dice-tray"] [data-testid="die"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-value')));
  expect(values.length).toBeGreaterThan(0);
  for (const v of values) expect(['1', '2', '3', '4', '5', '6']).toContain(v);
});

test('AC5 the AI takes its activation without player input', async ({ page }) => {
  await startBattle(page, 'traitor', { seed: '3', fast: true });
  const aiStart = deployment('imperial');
  let s = await waitForPlayerOrEnd(page);
  if (s.ships.every((u) => u.faction !== 'imperial' || !u.activated)) {
    // The player had the initiative: take one activation so the AI gets its turn.
    if (s.phase === 'pick') s = await pickShip(page);
    await page.getByTestId('end-activation').click();
    s = await waitForPlayerOrEnd(page);
  }
  const aiActed = s.ships.filter((u) => u.faction === 'imperial' && u.activated);
  expect(aiActed.length, 'at least one AI unit activated').toBeGreaterThan(0);
  const movedAway = aiActed.some((u) => {
    const origin = aiStart.find((o) => o.id === u.id)!;
    return Math.hypot(u.x - origin.x, u.y - origin.y) > 0.5;
  });
  expect(movedAway, 'an AI unit moved (minimum move is mandatory)').toBe(true);
  expect(s.log.length).toBeGreaterThan(0);
});

/** Passive player: activate each unit and end at once (auto minimum move). */
async function playPassive(
  page: Page,
  maxActions: number,
  stopAtTurn = 99,
): Promise<VoidWarSnapshot> {
  let actions = 0;
  for (;;) {
    const s = await waitForPlayerOrEnd(page);
    if (s.screen === 'result' || s.turn >= stopAtTurn) return s;
    if (actions >= maxActions) throw new Error(`no result within ${maxActions} player actions`);
    if (s.phase === 'pick') await pickShip(page);
    else await endActivationByKeyboard(page);
    actions += 1;
  }
}

test('AC6 a seeded game reaches a result by turn 6, then restarts', async ({ page }) => {
  await startBattle(page, 'imperial', { seed: '2026', fast: true });
  const s = await playPassive(page, 60);
  expect(s.screen).toBe('result');
  expect(s.turn).toBeLessThanOrEqual(6);
  expect(['victory', 'defeat', 'draw']).toContain(s.result);
  const screen = page.getByTestId('result-screen');
  await expect(screen).toBeVisible();
  await expect(screen).toHaveAttribute('data-result', s.result!);
  await page.getByTestId('restart').click();
  await expect(page.getByTestId('faction-select')).toBeVisible();
  expect((await snap(page)).screen).toBe('select');
});

test('AC7 the same seed and inputs replay identically', async ({ page }) => {
  const run = async (
    faction: Faction,
  ): Promise<Pick<VoidWarSnapshot, 'ships' | 'log' | 'rolls'>> => {
    await startBattle(page, faction, { seed: 'replay-777', fast: true });
    const s = await playPassive(page, 40, 3);
    return { ships: s.ships, log: s.log, rolls: s.rolls };
  };
  const first = await run('imperial');
  const second = await run('imperial');
  expect(first.rolls).toBeGreaterThan(0);
  expect(second).toEqual(first);
});
