import { describe, expect, it } from 'vitest';
import { activate, beginBattle, endActivation, forward, newGame, order, turn } from './game';
import { canFireAt, canForward, canOrder, canTurn, limits } from './legal';
import { currentLeadership } from './stats';
import { game, place, script, ship } from './testkit';
import { immediateResult, victoryPoints } from './victory';
import { autoplay } from '../ai/autoplay';

describe('setup and initiative (RULES 2, 3)', () => {
  it('deploys the preset fleets', () => {
    const s = newGame('x');
    expect(s.ships.map((x) => x.id)).toEqual([
      'imp-bs',
      'imp-cr',
      'imp-esc',
      'tra-bs',
      'tra-cr',
      'tra-esc',
    ]);
    expect(ship(s, 'imp-bs')).toMatchObject({ x: 6, y: 20, heading: 90, hits: 12 });
    expect(ship(s, 'tra-esc')).toMatchObject({ x: 52, y: 10, heading: 270, hits: 3 });
  });

  it('re-rolls initiative ties; the higher roll goes first', () => {
    const s = newGame('x');
    script(s, 4, 4, 2, 5);
    beginBattle(s);
    expect(s.turn).toBe(1);
    expect(s.initiative).toBe('traitor');
    expect(s.activeSide).toBe('traitor');
    expect(s.rolls).toBe(4);
  });

  it('alternates activations, then lets the remaining side finish', () => {
    const s = game();
    ship(s, 'tra-cr').destroyed = true;
    ship(s, 'tra-esc').destroyed = true;
    activate(s, 'imp-bs');
    endActivation(s);
    expect(s.activeSide).toBe('traitor');
    activate(s, 'tra-bs');
    endActivation(s);
    expect(s.activeSide).toBe('imperial');
    activate(s, 'imp-cr');
    endActivation(s);
    expect(s.activeSide).toBe('imperial');
    expect(s.phase).toBe('pick');
  });
});

describe('movement (RULES 4)', () => {
  it('enforces min and max move and auto-completes the minimum', () => {
    const s = game();
    activate(s, 'imp-cr'); // speed 7: min 3
    expect(limits(s)).toMatchObject({ minMove: 3, maxMove: 7 });
    forward(s);
    endActivation(s);
    expect(ship(s, 'imp-cr').x).toBe(11);
  });

  it('stops at full speed', () => {
    const s = game();
    activate(s, 'imp-bs');
    for (let i = 0; i < 6; i++) forward(s);
    expect(canForward(s)).toMatchObject({ ok: false });
    expect(ship(s, 'imp-bs').x).toBe(12);
  });

  it('waives the minimum at the board edge', () => {
    const s = game();
    place(s, 'imp-cr', 58.5, 20, 90);
    activate(s, 'imp-cr');
    forward(s);
    expect(canForward(s).ok).toBe(false);
    ship(s, 'tra-cr').x = 59;
    ship(s, 'tra-cr').y = 25;
    expect(canFireAt(s, 'tra-cr').ok).toBe(true); // min (3) waived after 1 step
    endActivation(s);
    expect(ship(s, 'imp-cr').x).toBe(59.5);
  });

  it('needs turnDistance straight before each turn and respects the turn limit', () => {
    const s = game();
    activate(s, 'imp-bs'); // 1 turn, turnDistance 3
    forward(s);
    forward(s);
    expect(canTurn(s)).toMatchObject({ ok: false });
    forward(s);
    turn(s, 'port');
    expect(ship(s, 'imp-bs').heading).toBe(45);
    forward(s);
    forward(s);
    forward(s);
    expect(canTurn(s)).toMatchObject({ ok: false });
  });

  it('escorts can turn twice without moving (turnDistance 0)', () => {
    const s = game();
    activate(s, 'imp-esc');
    turn(s, 'starboard');
    turn(s, 'starboard');
    expect(ship(s, 'imp-esc').heading).toBe(180);
    expect(canTurn(s).ok).toBe(false);
  });
});

describe('special orders and Leadership (RULES 5, worked example 6.7)', () => {
  it('Bastion (Ld 8) fails Lock On on 9, succeeds on 7', () => {
    const s = game();
    activate(s, 'imp-bs');
    script(s, 5, 4);
    order(s, 'lock-on');
    expect(s.activation!.order).toBeNull();
    expect(canOrder(s).ok).toBe(false); // cannot try again
    const s2 = game();
    activate(s2, 'imp-bs');
    script(s2, 3, 4);
    order(s2, 'lock-on');
    expect(s2.activation!.order).toBe('lock-on');
    forward(s2);
    forward(s2);
    forward(s2);
    expect(canTurn(s2).ok).toBe(false);
  });

  it('Leadership drops by 1 when crippled and 2 per Bridge critical, minimum 2', () => {
    const s = game();
    const bs = ship(s, 'imp-bs');
    bs.hits = 6;
    bs.criticals.push({ kind: 'bridge' });
    expect(currentLeadership(bs)).toBe(5);
    bs.criticals.push({ kind: 'bridge' }, { kind: 'bridge' });
    expect(currentLeadership(bs)).toBe(2);
  });

  it('All Ahead Full adds 1d6 speed, the minimum becomes full speed, no turns', () => {
    const s = game();
    activate(s, 'imp-cr');
    script(s, 2, 3, 4);
    order(s, 'all-ahead-full');
    expect(limits(s)).toMatchObject({ minMove: 7, maxMove: 11, turnsAllowed: 0 });
  });

  it('Come to New Heading gives an extra turn with no turn distance', () => {
    const s = game();
    activate(s, 'imp-bs');
    script(s, 1, 1);
    order(s, 'come-to-new-heading');
    turn(s, 'port');
    turn(s, 'port');
    expect(ship(s, 'imp-bs').heading).toBe(0);
    expect(canTurn(s).ok).toBe(false);
  });

  it('Brace for Impact forbids firing and lasts until the next activation', () => {
    const s = game();
    place(s, 'tra-cr', 6, 10, 0);
    activate(s, 'imp-bs');
    script(s, 1, 1);
    order(s, 'brace');
    expect(ship(s, 'imp-bs').braced).toBe(true);
    for (let i = 0; i < 3; i++) forward(s);
    expect(canFireAt(s, 'tra-cr')).toMatchObject({ ok: false });
    endActivation(s);
    expect(ship(s, 'imp-bs').braced).toBe(true);
  });
});

describe('end phase (RULES 3, 7.3, 7.4)', () => {
  it('rolls fires and repairs, then clears blast markers', () => {
    const s = game();
    for (const x of s.ships) if (x.id !== 'imp-bs' && x.id !== 'tra-bs') x.activated = true;
    const bs = ship(s, 'imp-bs');
    bs.criticals.push(
      { kind: 'fire' },
      { kind: 'fire' },
      { kind: 'engines' },
      { kind: 'hull-breach' },
    );
    ship(s, 'tra-bs').blastMarkers = 2;
    activate(s, 'imp-bs');
    endActivation(s);
    activate(s, 'tra-bs');
    // fire 1: 4 (out), fire 2: 2 (lose 1 hit), engines repair: 6, then initiative 3 vs 5.
    script(s, 4, 2, 6, 3, 5);
    endActivation(s);
    expect(bs.hits).toBe(11);
    expect(bs.criticals).toEqual([{ kind: 'fire' }, { kind: 'hull-breach' }]);
    expect(ship(s, 'tra-bs').blastMarkers).toBe(0);
    expect(s.turn).toBe(2);
  });
});

describe('victory (RULES 9)', () => {
  it('flagship destroyed, annihilation and simultaneous draw', () => {
    const s = game();
    expect(immediateResult(s)).toBeNull();
    ship(s, 'tra-bs').destroyed = true;
    expect(immediateResult(s)?.result).toBe('imperial');
    ship(s, 'imp-bs').destroyed = true;
    expect(immediateResult(s)?.result).toBe('draw');
    const s2 = game();
    ['imp-cr', 'imp-esc'].forEach((id) => (ship(s2, id).destroyed = true));
    expect(immediateResult(s2)).toBeNull();
  });

  it('turn-limit scoring: full, half for crippled, per escort lost', () => {
    const s = game();
    ship(s, 'tra-cr').destroyed = true; // 185
    ship(s, 'tra-bs').hits = 6; // crippled: 180
    ship(s, 'tra-esc').hits = 1; // 2 lost: floor(90 * 2 / 3) = 60
    ship(s, 'imp-bs').hits = 7; // damaged, not crippled: 0
    ship(s, 'imp-esc').hits = 2; // floor(90 / 3) = 30
    expect(victoryPoints(s)).toEqual({ imperial: 425, traitor: 30 });
  });
});

describe('determinism', () => {
  it('the same seed replays the same AI game exactly', () => {
    const run = () => {
      const s = newGame('replay');
      beginBattle(s);
      autoplay(s);
      return { log: s.log, ships: s.ships, rolls: s.rolls };
    };
    const a = run();
    expect(a.log.length).toBeGreaterThan(20);
    expect(run()).toEqual(a);
  });
});
