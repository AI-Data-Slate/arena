// Shooting resolution: batteries, lances, Lock On re-rolls (RULES 6.1-6.3).
import { batteryHit, lanceHit, planBattery, weaponsAt, weaponStrength } from './combat';
import type { Ctx } from './context';
import { applyHits } from './damage';
import { activeShip, canFireAt } from './legal';
import { immediateResult } from './victory';
import type { Ship, WeaponDef } from './types';

const ASPECT_TEXT = { abeam: 'abeam', closing: 'closing (prow)', away: 'away (aft)' } as const;

/** Roll, then (under Lock On) re-roll each miss once. Returns the final dice. */
function rollWithRerolls(
  ctx: Ctx,
  n: number,
  kind: 'battery' | 'lance',
  label: string,
  hit: (d: number) => boolean,
  lockOn: boolean,
  shooter: Ship,
): { dice: number[]; note: string } {
  const dice = ctx.roll(n, kind, label, hit, shooter.id);
  if (!lockOn) return { dice, note: '' };
  const missIdx = dice.map((d, i) => (hit(d) ? -1 : i)).filter((i) => i >= 0);
  if (missIdx.length === 0) return { dice, note: '' };
  const re = ctx.roll(
    missIdx.length,
    'reroll',
    `Lock On: re-roll ${missIdx.length} miss(es)`,
    hit,
    shooter.id,
  );
  const final = [...dice];
  missIdx.forEach((idx, k) => (final[idx] = re[k]));
  return {
    dice: final,
    note: ` (Lock On re-rolled [${missIdx.map((i) => dice[i]).join(' ')}] → [${re.join(' ')}])`,
  };
}

function fireWeapon(ctx: Ctx, shooter: Ship, target: Ship, w: WeaponDef): void {
  const act = ctx.s.activation!;
  const lockOn = act.order === 'lock-on';
  act.firedWeapons.push(w.id);
  ctx.emit({ type: 'attack', shooterId: shooter.id, targetId: target.id, weapon: w.type });
  let hits: number[];
  if (w.type === 'battery') {
    const p = planBattery(shooter, target, w, act.order);
    const shiftText = p.shifts.length ? ` +${p.shifts.length} (${p.shifts.join(', ')})` : '';
    const hit = (d: number): boolean => batteryHit(d, p.armour);
    const label = `${w.name}: FP ${p.firepower}, col ${p.column} → ${p.dice} dice, ${p.armour}+`;
    const { dice, note } = rollWithRerolls(ctx, p.dice, 'battery', label, hit, lockOn, shooter);
    hits = dice.filter(hit);
    ctx.log(
      `${shooter.name} fires ${w.name} at ${target.name}: ${ASPECT_TEXT[p.aspect]}, ` +
        `column ${p.column}${shiftText}, ${p.dice} dice vs armour ${p.armour}: [${dice.join(' ')}]${note} = ${hits.length} hit(s).`,
      'roll',
    );
  } else {
    const n = weaponStrength(shooter, w);
    const { dice, note } = rollWithRerolls(
      ctx,
      n,
      'lance',
      `${w.name}: ${n} dice, 4+`,
      lanceHit,
      lockOn,
      shooter,
    );
    hits = dice.filter(lanceHit);
    ctx.log(
      `${shooter.name} fires ${w.name} at ${target.name}: ${n} lance dice at 4+: [${dice.join(' ')}]${note} = ${hits.length} hit(s).`,
      'roll',
    );
  }
  if (hits.length === 0) {
    ctx.log(`${shooter.name}'s ${w.name} misses ${target.name}.`, 'info');
    return;
  }
  const hull = applyHits(ctx, target, hits, {
    canCrit: true,
    source: `${shooter.name}'s ${w.name}`,
  });
  if (hull === 0 && !target.destroyed) ctx.log(`${target.name} takes no hull damage.`, 'shield');
}

/**
 * Fire every unfired working weapon (or the listed ones) of the active unit that has the target
 * in arc and range. Weapons resolve one at a time; victory is checked after each (RULES 9).
 */
export function fireAt(ctx: Ctx, targetId: string, weaponIds?: string[]): void {
  const s = ctx.s;
  const chk = canFireAt(s, targetId);
  if (!chk.ok) throw new Error(chk.reason);
  const shooter = activeShip(s)!;
  const target = ctx.ship(targetId);
  let weapons = weaponsAt(shooter, target, s.activation);
  if (weaponIds) weapons = weapons.filter((w) => weaponIds.includes(w.id));
  s.activation!.fired = true;
  s.phase = 'shoot';
  for (const w of weapons) {
    if (target.destroyed || shooter.destroyed) break;
    fireWeapon(ctx, shooter, target, w);
    if (immediateResult(s)) break;
  }
}
