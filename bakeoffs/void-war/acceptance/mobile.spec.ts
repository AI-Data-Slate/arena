import { expect, test } from '@playwright/test';
import { pickShip, snap, startBattle, UNIT_IDS, waitForPlayerOrEnd, waitNotBusy } from './helpers';

// Mobile acceptance (390 x 844 touch viewport, CONTRACT.md 2.5). Touch taps only.

const COMMANDS = [
  'cmd-forward',
  'cmd-turn-port',
  'cmd-turn-starboard',
  'cmd-fire',
  'end-activation',
];

test('AC8 mobile layout fits the viewport and is tappable', async ({ page }) => {
  await startBattle(page, 'traitor', { seed: '8', fast: true, tap: true });
  const vw = page.viewportSize()!.width;
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth, 'no horizontal page scroll').toBeLessThanOrEqual(vw + 1);

  const board = await page.getByTestId('board').boundingBox();
  expect(board).not.toBeNull();
  expect(board!.x).toBeGreaterThanOrEqual(-1);
  expect(board!.x + board!.width).toBeLessThanOrEqual(vw + 1);

  for (const id of UNIT_IDS) {
    const box = await page.getByTestId(`ship-${id}`).boundingBox();
    expect(box, `ship-${id} is rendered`).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    expect(cx, `ship-${id} inside the viewport width`).toBeGreaterThanOrEqual(0);
    expect(cx).toBeLessThanOrEqual(vw);
  }

  for (const id of COMMANDS) {
    const button = page.getByTestId(id);
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.width, `${id} width`).toBeGreaterThanOrEqual(32);
    expect(box.height, `${id} height`).toBeGreaterThanOrEqual(32);
  }
});

test('AC9 one full activation by touch', async ({ page }) => {
  await startBattle(page, 'imperial', { seed: '9', fast: true, tap: true });
  let s = await waitForPlayerOrEnd(page);
  expect(s.screen).toBe('battle');
  if (s.phase === 'pick') s = await pickShip(page, [], true);
  const id = s.activeShipId!;
  const forward = page.getByTestId('cmd-forward');
  await forward.scrollIntoViewIfNeeded();
  await expect(forward).toBeEnabled();
  await forward.tap();
  s = await waitNotBusy(page);
  expect(s.ships.find((u) => u.id === id)!.moved).toBeGreaterThan(0);
  const end = page.getByTestId('end-activation');
  await end.scrollIntoViewIfNeeded();
  await end.tap();
  s = await waitForPlayerOrEnd(page);
  expect(s.ships.find((u) => u.id === id)!.activated || s.turn > 1 || s.screen === 'result').toBe(
    true,
  );
  expect((await snap(page)).playerFaction).toBe('imperial');
});
