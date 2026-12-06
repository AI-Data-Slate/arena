import { describe, expect, it } from 'vitest';
import { Ctx } from './context';
import { applyHits, critical, destroy } from './damage';
import { fire } from './game';
import { baseSpeed, currentLeadership, isCrippled } from './stats';
import { game, makeActive, parkAll, place, script, ship } from './testkit';

describe('worked example 6.5: battery fire, shields, critical', () => {
  it('Dominion port broadside at the Severance', () => {
    const s = game();
    parkAll(s);
    place(s, 'tra-cr', 30, 20, 0);
    place(s, 'imp-cr', 48, 20, 0);
    makeActive(s, 'imp-cr');
    script(s, 6, 5, 3, 1, 2, 6, 3);
    fire(s, 'tra-cr', ['port-broadside']);
    const sev = ship(s, 'tra-cr');
    expect(sev.blastMarkers).toBe(2);
    expect(sev.hits).toBe(7);
    expect(sev.criticals).toEqual([{ kind: 'engines' }]);
    expect(baseSpeed(sev)).toBe(7);
    expect(s.rolls).toBe(7);
    expect(s.log.some((l) => l.text.includes('Oathbreaker') && l.text.includes('3 hit(s)'))).toBe(
      true,
    );
  });
});

describe('worked example 6.6: squadrons and lances', () => {
  it('Hexfang battery then Malice lance on the Sentinels', () => {
    const s = game();
    parkAll(s);
    place(s, 'imp-esc', 30, 20, 0);
    place(s, 'tra-esc', 30, 10, 180);
    makeActive(s, 'tra-esc');
    script(s, 5, 4, 6);
    fire(s, 'imp-esc');
    const sent = ship(s, 'imp-esc');
    expect(sent.blastMarkers).toBe(1);
    expect(sent.hits).toBe(2);
    expect(sent.criticals).toEqual([]); // squadrons never suffer criticals

    place(s, 'tra-bs', 40, 20, 0); // Sentinels in the Malice's port arc
    makeActive(s, 'tra-bs');
    script(s, 4, 2);
    fire(s, 'imp-esc', ['port-lance']);
    expect(sent.hits).toBe(1);
  });
});

describe('shields and blast markers (RULES 6.4)', () => {
  it('absorb the lowest dice first so sixes reach the hull', () => {
    const s = game();
    const t = ship(s, 'tra-bs'); // shields 3
    const ctx = new Ctx(s);
    script(s, 1); // critical roll: fire
    const hull = applyHits(ctx, t, [6, 5, 5, 6], { canCrit: true, source: 'test' });
    expect(hull).toBe(1);
    expect(t.blastMarkers).toBe(3);
    expect(t.hits).toBe(11);
    expect(t.criticals).toEqual([{ kind: 'fire' }]);
  });

  it('hull hits from dice below 6 cause no critical', () => {
    const s = game();
    const t = ship(s, 'tra-cr');
    t.blastMarkers = 2;
    applyHits(new Ctx(s), t, [5, 4], { canCrit: true, source: 'test' });
    expect(t.hits).toBe(6);
    expect(t.criticals).toEqual([]);
    expect(s.rolls).toBe(0);
  });

  it('Brace for Impact saves hull hits on 4+', () => {
    const s = game();
    const t = ship(s, 'tra-cr');
    t.blastMarkers = 2;
    t.braced = true;
    script(s, 4, 3, 2); // save, fail -> crit roll? die 5 so no crit
    applyHits(new Ctx(s), t, [5, 5], { canCrit: true, source: 'test' });
    expect(t.hits).toBe(7);
  });
});

describe('criticals (RULES 7.1)', () => {
  const roll = (d: number) => {
    const s = game();
    const t = ship(s, 'imp-bs');
    script(s, d);
    critical(new Ctx(s), t);
    return t;
  };
  it('applies the d6 table', () => {
    expect(roll(1).criticals).toEqual([{ kind: 'fire' }]);
    expect(roll(2).criticals).toEqual([{ kind: 'fire' }]);
    const eng = roll(3);
    expect(baseSpeed(eng)).toBe(4);
    expect(roll(4).criticals).toEqual([{ kind: 'weapons', weaponId: 'port-broadside' }]);
    expect(currentLeadership(roll(5))).toBe(6);
    const breach = roll(6);
    expect(breach.hits).toBe(11);
    expect(breach.criticals).toEqual([{ kind: 'hull-breach' }]);
  });
  it('Weapons disables the next weapon not yet disabled; Engines and Bridge stack with minimums', () => {
    const s = game();
    const t = ship(s, 'imp-cr');
    script(s, 4, 4, 3, 3, 3, 5, 5, 5, 5);
    const ctx = new Ctx(s);
    critical(ctx, t);
    critical(ctx, t);
    expect(t.criticals.map((c) => c.weaponId)).toEqual(['port-broadside', 'starboard-broadside']);
    for (let i = 0; i < 3; i++) critical(ctx, t);
    expect(baseSpeed(t)).toBe(1); // 7 - 6
    for (let i = 0; i < 4; i++) critical(ctx, t);
    expect(currentLeadership(t)).toBe(2);
  });
});

describe('crippling (RULES 7.2)', () => {
  it('is hits <= floor(max / 2) and halves speed, -1 Ld', () => {
    const s = game();
    const bs = ship(s, 'imp-bs');
    bs.hits = 7;
    expect(isCrippled(bs)).toBe(false);
    bs.hits = 6;
    expect(isCrippled(bs)).toBe(true);
    expect(baseSpeed(bs)).toBe(3);
    expect(currentLeadership(bs)).toBe(7);
    const esc = ship(s, 'imp-esc');
    esc.hits = 1;
    expect(isCrippled(esc)).toBe(false);
  });
});

describe('destruction (RULES 7.5)', () => {
  it('squadrons are removed without a roll', () => {
    const s = game();
    const esc = ship(s, 'tra-esc');
    destroy(new Ctx(s), esc);
    expect(esc).toMatchObject({ destroyed: true, fate: 'removed' });
    expect(s.rolls).toBe(0);
  });
  it('capitals become hulks on 1-3', () => {
    const s = game();
    script(s, 3);
    const cr = ship(s, 'tra-cr');
    destroy(new Ctx(s), cr);
    expect(cr.fate).toBe('hulk');
  });
  it('explosions on 4-6 hit every other unit within 3, and can chain', () => {
    const s = game();
    parkAll(s);
    const a = place(s, 'tra-cr', 30, 20, 0);
    const b = place(s, 'imp-cr', 32, 20, 0);
    const c = place(s, 'tra-esc', 34.5, 20, 0); // 4.5 from a, 2.5 from b
    const far = place(s, 'imp-bs', 30, 24, 0); // 4 away: untouched
    b.hits = 1;
    b.blastMarkers = 2;
    c.blastMarkers = 1;
    script(s, 5, 6); // a explodes, then b explodes
    destroy(new Ctx(s), a);
    expect(a.fate).toBe('exploded');
    expect(b.fate).toBe('exploded');
    expect(c.hits).toBe(2);
    expect(far.hits).toBe(12);
  });
});
