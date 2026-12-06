import { describe, expect, it } from 'vitest';
import { FLEETS_DATA } from './fleets.ts';
import { arcOf, aspectOf, stepPosition } from './geometry.ts';
import {
  activateShip,
  applyAllAheadFullBonus,
  applyOrderTest,
  canAttemptOrder,
  canStepForward,
  canTurnShip,
  completeMinimumMove,
  createInitialState,
  getCurrentSpeed,
  getMinMove,
  getShip,
  hasMetMinMove,
  stepForward,
  turnShip,
} from './movement.ts';
import { canWeaponFireAt, buildShotPreview, mergeRerolls } from './combat.ts';
import { createRng, rollManyD6 } from './rng.ts';

describe('Geometry: arcs, boundaries, aspect and steps (RULES 1)', () => {
  it('classifies exact quadrant boundaries per RULES 1.5', () => {
    const origin = { x: 20, y: 20, heading: 0 as const };
    expect(arcOf(origin, { x: 20, y: 10 })).toBe('prow');
    expect(arcOf(origin, { x: 30, y: 10 })).toBe('prow'); // 45 deg
    expect(arcOf(origin, { x: 10, y: 10 })).toBe('prow'); // 315 deg
    expect(arcOf(origin, { x: 20, y: 20 })).toBe('prow'); // coinciding centres
    expect(arcOf(origin, { x: 30, y: 11 })).toBe('starboard');
    expect(arcOf(origin, { x: 30, y: 20 })).toBe('starboard'); // 90 deg
    expect(arcOf(origin, { x: 30, y: 30 })).toBe('aft'); // 135 deg
    expect(arcOf(origin, { x: 20, y: 30 })).toBe('aft'); // 180 deg
    expect(arcOf(origin, { x: 10, y: 30 })).toBe('aft'); // 225 deg
    expect(arcOf(origin, { x: 10, y: 20 })).toBe('port'); // 270 deg
    expect(arcOf(origin, { x: 10, y: 11 })).toBe('port');
  });

  it('computes relative arcs and aspect across rotated headings (RULES 1.5 & 1.6)', () => {
    const target = { x: 30, y: 20, heading: 90 as const };
    expect(aspectOf(target, { x: 30, y: 10 })).toEqual({
      targetArc: 'port',
      aspect: 'abeam',
      armourKey: 'flank',
      startColumn: 1,
    });
    expect(aspectOf(target, { x: 40, y: 20 })).toEqual({
      targetArc: 'prow',
      aspect: 'closing',
      armourKey: 'prow',
      startColumn: 2,
    });
    expect(aspectOf(target, { x: 20, y: 20 })).toEqual({
      targetArc: 'aft',
      aspect: 'away',
      armourKey: 'aft',
      startColumn: 2,
    });
  });

  it('moves 1 unit along 8 compass headings and rejects leaving board bounds', () => {
    expect(stepPosition(10, 10, 0, 60, 40)).toEqual({ x: 10, y: 9, onBoard: true });

    const diag = stepPosition(10, 10, 45, 60, 40);
    expect(diag.onBoard).toBe(true);
    expect(diag.x).toBeCloseTo(10 + Math.SQRT1_2, 10);
    expect(diag.y).toBeCloseTo(10 - Math.SQRT1_2, 10);

    const offLeft = stepPosition(0, 20, 270, 60, 40);
    expect(offLeft.onBoard).toBe(false);
    expect(offLeft.x).toBe(0);

    expect(stepPosition(30, 40, 180, 60, 40).onBoard).toBe(false);
  });
});

describe('Leadership, Special Orders, Movement and Turns (RULES 4, 5, 6.7)', () => {
  it('replays RULES 6.7 Leadership example and Lock On rerolls', () => {
    const state = createInitialState(FLEETS_DATA, 'ex-67', 'imperial');
    state.activeSide = 'imperial';
    activateShip(state, 'imp-bs');

    const fail = applyOrderTest(state, 'imp-bs', 'lock-on', [5, 4]);
    expect(fail.leadership).toBe(8);
    expect(fail.total).toBe(9);
    expect(fail.succeeded).toBe(false);
    expect(canAttemptOrder(state, getShip(state, 'imp-bs')!)).toBe(false);

    const state2 = createInitialState(FLEETS_DATA, 'ex-67b', 'imperial');
    state2.activeSide = 'imperial';
    activateShip(state2, 'imp-bs');
    expect(applyOrderTest(state2, 'imp-bs', 'lock-on', [3, 4]).succeeded).toBe(true);
    const bs = getShip(state2, 'imp-bs')!;
    for (let i = 0; i < 3; i += 1) stepForward(state2, 'imp-bs');
    expect(canTurnShip(state2, bs)).toBe(false);

    const traBs = getShip(state2, 'tra-bs')!;
    const preview = buildShotPreview(bs, 3, traBs);
    expect(mergeRerolls([2, 5, 1], [6, 4], preview)).toEqual([6, 5, 4]);
  });

  it('enforces All Ahead Full speed bonus, minMove, no turns and no lances', () => {
    const state = createInitialState(FLEETS_DATA, 'aaf', 'imperial');
    state.activeSide = 'imperial';
    activateShip(state, 'imp-cr');
    const cr = getShip(state, 'imp-cr')!;

    const order = applyOrderTest(state, 'imp-cr', 'all-ahead-full', [3, 4]);
    expect(order.succeeded).toBe(true);
    expect(order.needsSpeedBonus).toBe(true);
    applyAllAheadFullBonus(state, 'imp-cr', 5);

    expect(getMinMove(cr)).toBe(7);
    expect(getCurrentSpeed(cr)).toBe(12);
    expect(canTurnShip(state, cr)).toBe(false);

    const traCr = getShip(state, 'tra-cr')!;
    traCr.x = cr.x + 15;
    traCr.y = cr.y;
    for (let i = 0; i < 7; i += 1) stepForward(state, 'imp-cr');
    expect(hasMetMinMove(state, cr)).toBe(true);
    expect(canWeaponFireAt(state, cr, 2, traCr)).toBe(false);
  });

  it('enforces Come to New Heading extra turn and turnDistance = 0', () => {
    const state = createInitialState(FLEETS_DATA, 'ctnh', 'imperial');
    state.activeSide = 'imperial';
    activateShip(state, 'imp-bs');
    const bs = getShip(state, 'imp-bs')!;

    expect(canTurnShip(state, bs)).toBe(false);
    applyOrderTest(state, 'imp-bs', 'come-to-new-heading', [2, 3]);
    expect(canTurnShip(state, bs)).toBe(true);
    expect(turnShip(state, 'imp-bs', 'port')).toBe(true);
    expect(bs.heading).toBe(45);
    expect(canTurnShip(state, bs)).toBe(true);
    expect(turnShip(state, 'imp-bs', 'port')).toBe(true);
    expect(bs.heading).toBe(0);
    expect(canTurnShip(state, bs)).toBe(false);
  });

  it('waives minMove at the board edge', () => {
    const state = createInitialState(FLEETS_DATA, 'edge', 'imperial');
    state.activeSide = 'imperial';
    activateShip(state, 'imp-bs');
    const bs = getShip(state, 'imp-bs')!;
    bs.x = 59;
    bs.y = 20;
    bs.heading = 90;
    expect(stepForward(state, 'imp-bs')).toBe(true);
    expect(canStepForward(state, bs)).toBe(false);
    expect(hasMetMinMove(state, bs)).toBe(true);
    expect(completeMinimumMove(state, 'imp-bs')).toBe(0);
  });

  it('produces deterministic sequences from the seeded RNG', () => {
    const r1 = rollManyD6(createRng('seed-check-99'), 20);
    const r2 = rollManyD6(createRng('seed-check-99'), 20);
    const r3 = rollManyD6(createRng('seed-check-100'), 20);
    expect(r1).toEqual(r2);
    expect(r1).not.toEqual(r3);
  });
});
