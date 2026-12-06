import { describe, expect, it } from 'vitest';
import { chooseAiOrder, chooseAiShip, chooseAiShot, planAiMovement } from './ai.ts';
import {
  canWeaponTarget,
  computeVictoryScores,
  evaluateVictory,
  getWeaponFireInfo,
} from './combat.ts';
import { GameEngine } from './engine.ts';
import {
  arcToPoint,
  canStepForward,
  distance,
  stepPosition,
  targetAspect,
  turnHeading,
} from './geometry.ts';
import { SeededRng } from './rng.ts';

describe('SeededRng', () => {
  it('produces identical deterministic sequences for the same seed', () => {
    const a = new SeededRng('void-war-test');
    const b = new SeededRng('void-war-test');
    const seqA = Array.from({ length: 20 }, () => a.d6());
    const seqB = Array.from({ length: 20 }, () => b.d6());
    expect(seqA).toEqual(seqB);
    expect(a.rolls).toBe(20);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
    }
  });

  it('produces different sequences for different seeds', () => {
    const a = new SeededRng('seed-alpha');
    const b = new SeededRng('seed-beta');
    const seqA = Array.from({ length: 16 }, () => a.d6());
    const seqB = Array.from({ length: 16 }, () => b.d6());
    expect(seqA).not.toEqual(seqB);
  });
});

describe('geometry', () => {
  it('steps forward along heading and respects board bounds', () => {
    expect(stepPosition(10, 20, 90, 5)).toEqual({ x: 15, y: 20 });
    expect(stepPosition(10, 20, 0, 5)).toEqual({ x: 10, y: 15 });
    expect(canStepForward(59.5, 20, 90)).toBe(false);
    expect(canStepForward(30, 20, 90)).toBe(true);
  });

  it('turns in 45-degree increments', () => {
    expect(turnHeading(0, 'port')).toBe(315);
    expect(turnHeading(0, 'starboard')).toBe(45);
    expect(turnHeading(315, 'starboard')).toBe(0);
  });

  it('classifies firing arcs and target aspects accurately', () => {
    expect(arcToPoint({ x: 10, y: 20, heading: 90 }, { x: 25, y: 20 })).toBe('prow');
    expect(arcToPoint({ x: 10, y: 20, heading: 90 }, { x: 10, y: 10 })).toBe('port');
    expect(arcToPoint({ x: 10, y: 20, heading: 90 }, { x: 10, y: 30 })).toBe('starboard');
    expect(arcToPoint({ x: 10, y: 20, heading: 90 }, { x: 2, y: 20 })).toBe('aft');

    // Target facing straight toward shooter -> closing
    expect(targetAspect({ x: 10, y: 20 }, { x: 30, y: 20, heading: 270 })).toBe('closing');
    // Target facing perpendicular -> abeam
    expect(targetAspect({ x: 10, y: 20 }, { x: 30, y: 20, heading: 0 })).toBe('abeam');
    // Target facing away -> away
    expect(targetAspect({ x: 10, y: 20 }, { x: 30, y: 20, heading: 90 })).toBe('away');
  });
});

describe('GameEngine rules & flow', () => {
  it('starts on select screen and transitions cleanly to battle on startBattle', () => {
    const engine = new GameEngine('unit-1');
    const pre = engine.getSnapshot(false, true, null);
    expect(pre.screen).toBe('select');
    expect(pre.turn).toBe(0);
    expect(pre.phase).toBeNull();
    expect(pre.ships).toHaveLength(0);

    const initEvents = engine.startBattle('imperial');
    expect(initEvents.length).toBeGreaterThanOrEqual(1);
    const snap = engine.getSnapshot(false, true, null);
    expect(snap.screen).toBe('battle');
    expect(snap.turn).toBe(1);
    expect(snap.phase).toBe('pick');
    expect(snap.ships).toHaveLength(6);
    expect(snap.rolls).toBeGreaterThanOrEqual(2);
  });

  it('enforces minimum move before firing and auto-completes minimum move on endActivation', () => {
    const engine = new GameEngine('move-seed');
    engine.startBattle('imperial');
    const side = engine.activeSide!;
    const ship = engine.getUnactivatedShips(side)[0]!;
    const startX = ship.x;
    const startY = ship.y;

    expect(engine.pickShip(ship.id)).toBe(true);
    expect(engine.canActiveShipFire()).toBe(false);

    // Ending activation immediately auto-completes minimum move
    const outcome = engine.endActivation();
    expect(outcome.ok).toBe(true);
    expect(ship.activated).toBe(true);
    const movedDist = distance({ x: startX, y: startY }, ship);
    expect(movedDist).toBeGreaterThanOrEqual(Math.floor(ship.baseSpeed / 2) - 0.01);
  });

  it('handles special orders and lock-on/brace constraints', () => {
    const engine = new GameEngine('order-seed-42');
    engine.startBattle('imperial');
    const side = engine.activeSide!;
    const ship = engine.getUnactivatedShips(side)[0]!;
    expect(engine.pickShip(ship.id)).toBe(true);
    expect(engine.canAttemptOrder()).toBe(true);

    const res = engine.attemptOrder('brace_for_impact');
    expect(res.ok).toBe(true);
    expect(res.rollEvents.length).toBe(1);
    // Only one order attempt per activation
    expect(engine.canAttemptOrder()).toBe(false);
  });

  it('computes gunnery info and lance 4+ hit targets', () => {
    const engine = new GameEngine('combat-seed');
    engine.startBattle('imperial');
    const impBs = engine.getShip('imp-bs')!;
    const traBs = engine.getShip('tra-bs')!;
    // Place them within 20 units facing each other
    impBs.x = 20;
    impBs.y = 20;
    impBs.heading = 90;
    traBs.x = 35;
    traBs.y = 20;
    traBs.heading = 270;

    const lance = impBs.weapons.find((w) => w.type === 'lance')!;
    expect(canWeaponTarget(impBs, lance, traBs, null)).toBe(true);
    const lanceInfo = getWeaponFireInfo(impBs, lance, traBs, null);
    expect(lanceInfo.hitTarget).toBe(4);
    expect(lanceInfo.diceCount).toBe(lance.strength);
  });

  it('evaluates victory when all enemy ships are destroyed or turn limit reached', () => {
    const engine = new GameEngine('victory-seed');
    engine.startBattle('imperial');
    for (const s of engine.ships) {
      if (s.faction === 'traitor') {
        s.hits = 0;
        s.destroyed = true;
      }
    }
    expect(evaluateVictory(engine.ships, 'imperial', false)).toBe('victory');
    const scores = computeVictoryScores(engine.ships);
    expect(scores.imperial).toBeGreaterThan(scores.traitor);
  });
});

describe('AI determinism', () => {
  function runFullAiBattle(seed: string) {
    const engine = new GameEngine(seed);
    engine.startBattle('imperial');
    let safety = 0;
    while (engine.screen === 'battle' && safety < 200) {
      safety += 1;
      const ship = chooseAiShip(engine);
      if (!ship) break;
      engine.pickShip(ship.id);
      const order = chooseAiOrder(engine, ship);
      if (order && engine.canAttemptOrder()) {
        engine.attemptOrder(order);
      }
      for (const step of planAiMovement(engine)) {
        if (step.type === 'move') engine.moveForward();
        else engine.turnShip(step.direction);
      }
      let shot = chooseAiShot(engine);
      while (shot && engine.screen === 'battle') {
        engine.fireWeapon(shot.weaponId, shot.targetId);
        shot = chooseAiShot(engine);
      }
      if (engine.screen === 'battle') {
        engine.endActivation();
      }
    }
    return engine.getSnapshot(false, true, null);
  }

  it('reaches a terminal result by turn 6 and replays identically for the same seed', () => {
    const runA = runFullAiBattle('replay-seed-99');
    const runB = runFullAiBattle('replay-seed-99');
    expect(runA.screen).toBe('result');
    expect(runA.turn).toBeLessThanOrEqual(6);
    expect(['victory', 'defeat', 'draw']).toContain(runA.result);
    expect(runA).toEqual(runB);
  });
});
