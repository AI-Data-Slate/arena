import { describe, expect, it } from 'vitest';
import { chooseAiOrder, chooseAiUnit, chooseAiWeaponTarget, planBestMove } from './ai.ts';
import {
  batteryTableLookup,
  buildShotPreview,
  isAttackHit,
  partitionHitsByShields,
  resolveSingleHullHit,
} from './combat.ts';
import {
  applyCriticalEffect,
  clearAllBlastMarkers,
  computeVictoryPoints,
  evaluateVictory,
  resolveDestructionRoll,
  resolveFireRoll,
  resolveRepairRoll,
} from './damage.ts';
import { FLEETS_DATA, getShipClass } from './fleets.ts';
import { arcOf, distance } from './geometry.ts';
import {
  activateShip,
  applyOrderTest,
  createInitialState,
  getBaseSpeed,
  getCurrentLeadership,
  getCurrentSpeed,
  getShip,
  isCrippled,
  stepForward,
} from './movement.ts';

describe('Battery table, column shifts, lances and shields (RULES 6)', () => {
  it('matches every row of the RULES 6.1 battery table and formula above 16', () => {
    const expected = [
      [1, 1, 1, 1],
      [2, 2, 1, 1],
      [3, 3, 2, 1],
      [4, 3, 2, 1],
      [5, 4, 3, 2],
      [6, 5, 3, 2],
      [7, 6, 4, 2],
      [8, 6, 4, 2],
      [9, 7, 5, 3],
      [10, 8, 5, 3],
      [11, 9, 6, 3],
      [12, 9, 6, 3],
      [13, 10, 7, 4],
      [14, 11, 7, 4],
      [15, 12, 8, 4],
      [16, 12, 8, 4],
    ];
    for (let f = 1; f <= 16; f += 1) {
      for (let col = 1; col <= 4; col += 1) {
        expect(batteryTableLookup(f, col)).toBe(expected[f - 1][col - 1]);
      }
    }
    expect(batteryTableLookup(17, 2)).toBe(13);
    expect(batteryTableLookup(18, 4)).toBe(5);
  });

  it('replays RULES 6.5 worked example: battery fire, shields, hull hit on 6 and Engines critical', () => {
    const state = createInitialState(FLEETS_DATA, 'ex-65', 'imperial');
    const impCr = getShip(state, 'imp-cr')!;
    const traCr = getShip(state, 'tra-cr')!;

    impCr.x = 30;
    impCr.y = 28;
    impCr.heading = 90;
    traCr.x = 30;
    traCr.y = 10;
    traCr.heading = 90;

    expect(distance(impCr, traCr)).toBe(18);
    expect(arcOf(impCr, traCr)).toBe('port');
    expect(arcOf(traCr, impCr)).toBe('starboard');

    const preview = buildShotPreview(impCr, 0, traCr);
    expect(preview.aspect).toBe('abeam');
    expect(preview.longRange).toBe(true);
    expect(preview.column).toBe(2);
    expect(preview.diceCount).toBe(6);
    expect(preview.hitTarget).toBe(5);

    const hitDice = [6, 5, 3, 1, 2, 6].filter((d) => isAttackHit(d, preview));
    expect(hitDice).toEqual([6, 5, 6]);

    const { absorbed, hullHitDice } = partitionHitsByShields(traCr, hitDice);
    expect(absorbed).toBe(2);
    expect(traCr.blastMarkers).toBe(2);
    expect(hullHitDice).toEqual([6]);

    const hullOutcome = resolveSingleHullHit(traCr, hullHitDice[0], true);
    expect(hullOutcome.damageApplied).toBe(1);
    expect(hullOutcome.needsCriticalRoll).toBe(true);
    expect(traCr.hits).toBe(7);

    const crit = applyCriticalEffect(traCr, 3);
    expect(crit.type).toBe('engines');
    expect(getCurrentSpeed(traCr)).toBe(7);
  });

  it('replays RULES 6.6 worked example: squadron scaling, shields and lance', () => {
    const state = createInitialState(FLEETS_DATA, 'ex-66', 'traitor');
    const traEsc = getShip(state, 'tra-esc')!;
    const impEsc = getShip(state, 'imp-esc')!;
    const traBs = getShip(state, 'tra-bs')!;

    impEsc.x = 20;
    impEsc.y = 20;
    impEsc.heading = 90;
    traEsc.x = 30;
    traEsc.y = 20;
    traEsc.heading = 270;

    const batPreview = buildShotPreview(traEsc, 0, impEsc);
    expect(batPreview.firepower).toBe(6);
    expect(batPreview.aspect).toBe('closing');
    expect(batPreview.column).toBe(3);
    expect(batPreview.diceCount).toBe(3);
    expect(batPreview.hitTarget).toBe(5);

    const batHits = [5, 4, 6].filter((d) => isAttackHit(d, batPreview));
    const batPart = partitionHitsByShields(impEsc, batHits);
    expect(batPart.absorbed).toBe(1);
    expect(batPart.hullHitDice).toEqual([6]);
    const batHull = resolveSingleHullHit(impEsc, batPart.hullHitDice[0], true);
    expect(batHull.needsCriticalRoll).toBe(false);
    expect(impEsc.hits).toBe(2);
    expect(impEsc.blastMarkers).toBe(1);

    traBs.x = 20;
    traBs.y = 10;
    traBs.heading = 270;
    const lancePreview = buildShotPreview(traBs, 2, impEsc);
    expect(lancePreview.diceCount).toBe(2);
    expect(lancePreview.hitTarget).toBe(4);
    expect(lancePreview.column).toBeNull();

    const lanceHits = [4, 2].filter((d) => isAttackHit(d, lancePreview));
    const lancePart = partitionHitsByShields(impEsc, lanceHits);
    expect(lancePart.absorbed).toBe(0);
    resolveSingleHullHit(impEsc, lancePart.hullHitDice[0], true);
    expect(impEsc.hits).toBe(1);
  });

  it('applies all battery column shifts capped at col 4, and 6 always hits', () => {
    const state = createInitialState(FLEETS_DATA, 'col-shifts', 'imperial');
    const impBs = getShip(state, 'imp-bs')!;
    const traBs = getShip(state, 'tra-bs')!;
    impBs.x = 20;
    impBs.y = 20;
    impBs.heading = 90;
    traBs.x = 40;
    traBs.y = 20;
    traBs.heading = 270;

    impBs.hits = 6;
    impBs.blastMarkers = 1;
    impBs.activeOrder = 'come-to-new-heading';
    const preview = buildShotPreview(impBs, 2, traBs);
    expect(preview.column).toBe(4);
    expect(preview.diceCount).toBe(2);
    expect(isAttackHit(6, preview)).toBe(true);
    expect(isAttackHit(5, preview)).toBe(true);
    expect(isAttackHit(4, preview)).toBe(false);
  });
});

describe('Brace saves, Criticals, Crippling, End Phase, Destruction and Victory (RULES 7 & 9)', () => {
  it('enforces Brace for Impact saves across turns until next activation', () => {
    const state = createInitialState(FLEETS_DATA, 'brace', 'imperial');
    state.activeSide = 'imperial';
    activateShip(state, 'imp-bs');
    const bs = getShip(state, 'imp-bs')!;

    applyOrderTest(state, 'imp-bs', 'brace', [2, 2]);
    expect(bs.braced).toBe(true);
    expect(resolveSingleHullHit(bs, 5, true, 4).savedByBrace).toBe(true);
    expect(bs.hits).toBe(12);
    expect(resolveSingleHullHit(bs, 5, true, 3).savedByBrace).toBe(false);
    expect(bs.hits).toBe(11);

    bs.activated = false;
    state.phase = 'pick';
    state.activeSide = 'imperial';
    activateShip(state, 'imp-bs');
    expect(bs.braced).toBe(false);
  });

  it('applies crippling modifiers and critical effects including Weapons disabling and Bridge Ld penalty', () => {
    const state = createInitialState(FLEETS_DATA, 'crits', 'imperial');
    const bs = getShip(state, 'imp-bs')!;

    bs.hits = 6;
    expect(isCrippled(bs)).toBe(true);
    expect(getBaseSpeed(bs)).toBe(3);
    expect(getCurrentLeadership(bs)).toBe(7);

    expect(applyCriticalEffect(bs, 3).type).toBe('engines');
    expect(getBaseSpeed(bs)).toBe(2);

    const wpnCrit = applyCriticalEffect(bs, 4);
    expect(wpnCrit.type).toBe('weapons');
    expect(bs.disabledWeapons).toEqual([0]);
    expect(wpnCrit.disabledWeaponName).toBe(getShipClass(bs.classId).weapons[0].name);

    expect(applyCriticalEffect(bs, 5).type).toBe('bridge');
    expect(getCurrentLeadership(bs)).toBe(5);

    expect(applyCriticalEffect(bs, 6).type).toBe('hull-breach');
    expect(bs.hits).toBe(5);

    expect(resolveRepairRoll(bs, 'weapons', 6).repaired).toBe(true);
    expect(bs.disabledWeapons).toEqual([]);
  });

  it('resolves Fires, blast clearing, hulks, chaining explosions and victory scoring', () => {
    const state = createInitialState(FLEETS_DATA, 'boom', 'imperial');
    const impCr = getShip(state, 'imp-cr')!;
    const impBs = getShip(state, 'imp-bs')!;
    const traEsc = getShip(state, 'tra-esc')!;
    const traCr = getShip(state, 'tra-cr')!;

    applyCriticalEffect(impCr, 1);
    expect(resolveFireRoll(impCr, 3).extinguished).toBe(false);
    expect(impCr.hits).toBe(7);
    expect(resolveFireRoll(impCr, 4).extinguished).toBe(true);
    expect(impCr.criticals).toEqual([]);

    impBs.blastMarkers = 2;
    clearAllBlastMarkers(state);
    expect(impBs.blastMarkers).toBe(0);

    impCr.x = 20;
    impCr.y = 20;
    impBs.x = 22;
    impBs.y = 20;
    traEsc.x = 20;
    traEsc.y = 22.5;
    impCr.hits = 0;
    const boom = resolveDestructionRoll(state, impCr, 5);
    expect(boom.exploded).toBe(true);
    expect(boom.affectedIds).toEqual(['imp-bs', 'tra-esc']);

    // Chain explosion check
    const stateChain = createInitialState(FLEETS_DATA, 'chain', 'imperial');
    const a = getShip(stateChain, 'imp-cr')!;
    const b = getShip(stateChain, 'tra-cr')!;
    const c = getShip(stateChain, 'tra-bs')!;
    a.x = 20;
    a.y = 20;
    a.hits = 0;
    b.x = 22.5;
    b.y = 20;
    b.hits = 1;
    b.blastMarkers = 2;
    c.x = 25;
    c.y = 20;
    c.blastMarkers = 3;
    for (const s of stateChain.ships) {
      if (s.id !== a.id && s.id !== b.id && s.id !== c.id) {
        s.x = 0;
        s.y = 0;
      }
    }
    expect(resolveDestructionRoll(stateChain, a, 6).affectedIds).toEqual(['tra-cr']);
    resolveSingleHullHit(b, 0, false);
    expect(resolveDestructionRoll(stateChain, b, 5).affectedIds).toEqual(['tra-bs']);
    resolveSingleHullHit(c, 0, false);
    expect(c.hits).toBe(11);

    // Hulk + VP scoring
    traCr.hits = 0;
    expect(resolveDestructionRoll(state, traCr, 2).exploded).toBe(false);
    expect(traCr.hulk).toBe(true);

    state.turn = 6;
    impBs.hits = 6;
    impBs.destroyed = false;
    traEsc.hits = 1;
    expect(computeVictoryPoints(state)).toEqual({ imperial: 245, traitor: 360 });
    expect(evaluateVictory(state, true).winner).toBe('traitor');

    const state2 = createInitialState(FLEETS_DATA, 'flagship', 'imperial');
    getShip(state2, 'tra-bs')!.destroyed = true;
    expect(evaluateVictory(state2).winner).toBe('imperial');
    getShip(state2, 'imp-bs')!.destroyed = true;
    expect(evaluateVictory(state2).winner).toBe('draw');
  });

  it('plans AI moves and weapon targets deterministically without violating movement rules', () => {
    const state = createInitialState(FLEETS_DATA, 'ai-test', 'imperial');
    state.activeSide = 'traitor';
    const unit = chooseAiUnit(state, 'traitor')!;
    expect(unit).toBeDefined();
    const order = chooseAiOrder(state, unit);
    expect([null, 'all-ahead-full', 'come-to-new-heading', 'lock-on', 'brace']).toContain(order);
    activateShip(state, unit.id);
    const plan = planBestMove(state, unit);
    for (const act of plan.actions) {
      if (act === 'forward') stepForward(state, unit.id);
    }
    expect(unit.x).toBeGreaterThanOrEqual(0);
    expect(unit.x).toBeLessThanOrEqual(60);
    expect(chooseAiWeaponTarget(state, unit, 0)).toBeUndefined(); // Still out of range at start
  });
});
