import { describe, expect, it } from 'vitest';
import { BATTERY_TABLE, batteryDice, batteryHit, lanceHit, planBattery, weaponsAt } from './combat';
import { classOf } from './data';
import { fire } from './game';
import { game, makeActive, parkAll, place, script, ship } from './testkit';

const weapon = (classId: string, id: string) => classOf(classId).weapons.find((w) => w.id === id)!;

describe('battery table (RULES 6.1)', () => {
  it('matches ceil(F x m) for every row', () => {
    const m = [1, 3 / 4, 1 / 2, 1 / 4];
    BATTERY_TABLE.forEach((row, i) =>
      row.forEach((dice, c) => expect(dice).toBe(Math.ceil((i + 1) * m[c]))),
    );
  });

  it('reads spot values and extends above 16', () => {
    expect(batteryDice(8, 2)).toBe(6);
    expect(batteryDice(6, 3)).toBe(3);
    expect(batteryDice(12, 1)).toBe(12);
    expect(batteryDice(12, 4)).toBe(3);
    expect(batteryDice(18, 2)).toBe(14);
    expect(batteryDice(18, 4)).toBe(5);
    expect(batteryDice(5, 7)).toBe(2); // columns above 4 count as 4
  });

  it('hits on armour or better, and a 6 always hits', () => {
    expect(batteryHit(5, 5)).toBe(true);
    expect(batteryHit(4, 5)).toBe(false);
    expect(batteryHit(6, 6)).toBe(true);
    expect(batteryHit(6, 7)).toBe(true);
  });
});

describe('column shifts', () => {
  it('worked example 6.5: abeam + long range = column 2, 6 dice vs 5', () => {
    const s = game();
    const target = place(s, 'tra-cr', 30, 20, 0);
    const shooter = place(s, 'imp-cr', 48, 20, 0);
    const p = planBattery(shooter, target, weapon('dominion-cruiser', 'port-broadside'), null);
    expect(p).toMatchObject({ aspect: 'abeam', column: 2, dice: 6, armour: 5, longRange: true });
  });

  it('worked example 6.6: closing + squadron target = column 3, 3 dice', () => {
    const s = game();
    const target = place(s, 'imp-esc', 30, 20, 0);
    const shooter = place(s, 'tra-esc', 30, 10, 180);
    const p = planBattery(shooter, target, weapon('hexfang-raiders', 'battery'), null);
    expect(p).toMatchObject({ aspect: 'closing', column: 3, firepower: 6, dice: 3, armour: 5 });
  });

  it('adds crippled, blast markers and manoeuvring orders, capped at column 4', () => {
    const s = game();
    const target = place(s, 'tra-bs', 30, 20, 0);
    const shooter = place(s, 'imp-bs', 40, 20, 0); // abeam, short range
    const w = weapon('bastion-battleship', 'port-broadside');
    expect(planBattery(shooter, target, w, null).column).toBe(1);
    shooter.hits = 6; // crippled
    expect(planBattery(shooter, target, w, null).column).toBe(2);
    shooter.blastMarkers = 1;
    expect(planBattery(shooter, target, w, null).column).toBe(3);
    expect(planBattery(shooter, target, w, 'come-to-new-heading').column).toBe(4);
    expect(planBattery(shooter, target, w, 'all-ahead-full').shifts).toHaveLength(3);
    shooter.x = 55; // long range too: still column 4
    expect(planBattery(shooter, target, w, 'all-ahead-full').column).toBe(4);
  });

  it('squadron firepower scales with escorts remaining', () => {
    const s = game();
    const target = place(s, 'tra-bs', 30, 20, 0);
    const esc = place(s, 'imp-esc', 40, 20, 270);
    const w = weapon('sentinel-frigates', 'battery');
    expect(planBattery(esc, target, w, null).firepower).toBe(6);
    esc.hits = 1;
    expect(planBattery(esc, target, w, null).firepower).toBe(2);
  });
});

describe('weapon eligibility', () => {
  it('needs arc and range; lances cannot fire under All Ahead Full; disabled weapons cannot fire', () => {
    const s = game();
    const shooter = place(s, 'imp-cr', 30, 20, 0);
    const target = place(s, 'tra-cr', 30, 5, 0); // dead ahead, 15 away
    const act = makeActive(s, 'imp-cr');
    expect(weaponsAt(shooter, target, act).map((w) => w.id)).toEqual(['prow-lance']);
    act.order = 'all-ahead-full';
    expect(weaponsAt(shooter, target, act)).toEqual([]);
    act.order = null;
    target.y = -1 + 20 - 21; // 21 away: beyond lance range 20
    expect(weaponsAt(shooter, target, act)).toEqual([]);
    place(s, 'tra-cr', 10, 20, 0); // port, 20 away
    expect(weaponsAt(shooter, ship(s, 'tra-cr'), act).map((w) => w.id)).toEqual(['port-broadside']);
    shooter.criticals.push({ kind: 'weapons', weaponId: 'port-broadside' });
    expect(weaponsAt(shooter, ship(s, 'tra-cr'), act)).toEqual([]);
  });
});

describe('lances (RULES 6.2)', () => {
  it('hit on 4+ regardless of armour and ignore column shifts', () => {
    expect(lanceHit(3)).toBe(false);
    expect(lanceHit(4)).toBe(true);
    const s = game();
    parkAll(s);
    const target = place(s, 'imp-bs', 30, 20, 0);
    place(s, 'tra-bs', 45, 20, 0); // target is in Malice's port arc; Malice abeam of target
    const shooter = ship(s, 'tra-bs');
    shooter.hits = 5; // crippled: battery would shift, lance does not
    shooter.blastMarkers = 2;
    makeActive(s, 'tra-bs');
    // Port battery (10 FP, col 1 + long? 15 <= 15 no, crippled, blast = col 3 -> 5 dice), then 2 lance dice.
    script(s, 1, 1, 1, 1, 1, 4, 5);
    fire(s, 'imp-bs');
    expect(s.rolls).toBe(7);
    expect(target.blastMarkers).toBe(2);
    expect(target.hits).toBe(12);
  });
});
