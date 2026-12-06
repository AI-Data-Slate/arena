// Damage: shields and blast markers, Brace saves, criticals, destruction and explosions
// (RULES 6.4, 7.1, 7.5).
import type { Ctx } from './context';
import { distance } from './geometry';
import { cls, isCapital, isCrippled } from './stats';
import type { CriticalKind, Ship } from './types';

export const CRIT_NAMES: Record<CriticalKind, string> = {
  fire: 'Fire',
  engines: 'Engines',
  weapons: 'Weapons',
  bridge: 'Bridge',
  'hull-breach': 'Hull breach',
};

export interface HitOptions {
  /** Hull hits from a 6 cause criticals (weapon hits only; not explosions). */
  canCrit: boolean;
  source: string;
}

/**
 * Apply hit dice to a target, lowest first (RULES 6.4). Each value is the die that scored the
 * hit; use 0 for hits without a die (explosions). Returns the number of hull hits taken.
 */
export function applyHits(ctx: Ctx, target: Ship, hitDice: number[], opts: HitOptions): number {
  const sorted = [...hitDice].sort((a, b) => a - b);
  const shields = cls(target).shields;
  let hull = 0;
  for (const die of sorted) {
    if (target.destroyed) break;
    if (target.blastMarkers < shields) {
      target.blastMarkers += 1;
      ctx.log(
        `${target.name}: shields absorb a hit (blast markers ${target.blastMarkers}/${shields}).`,
        'shield',
      );
      ctx.emit({ type: 'hit', shipId: target.id, absorbed: true, crit: false });
      continue;
    }
    if (target.braced) {
      const [save] = ctx.roll(
        1,
        'brace',
        `${target.name}: Brace save (4+)`,
        (d) => d >= 4,
        target.id,
      );
      if (save >= 4) {
        ctx.log(`${target.name} braces: save ${save}, hit ignored.`, 'shield');
        continue;
      }
      ctx.log(`${target.name} braces: save ${save} fails.`, 'hit');
    }
    hull += 1;
    loseHit(ctx, target, `${opts.source} hits ${target.name}'s hull`);
    const crit = opts.canCrit && die === 6 && isCapital(target) && !target.destroyed;
    ctx.emit({ type: 'hit', shipId: target.id, absorbed: false, crit });
    if (crit) critical(ctx, target);
  }
  return hull;
}

/** Remove one hit point, report crippling and resolve destruction if it reaches 0. */
export function loseHit(ctx: Ctx, ship: Ship, why: string): void {
  if (ship.destroyed) return;
  const wasCrippled = isCrippled(ship);
  ship.hits = Math.max(0, ship.hits - 1);
  const unit = isCapital(ship) ? 'hits' : 'escorts';
  ctx.log(`${why}: ${ship.hits}/${ship.maxHits} ${unit} left.`, 'hit');
  if (ship.hits === 0) destroy(ctx, ship);
  else if (!wasCrippled && isCrippled(ship)) ctx.log(`${ship.name} is CRIPPLED.`, 'crit');
}

/** RULES 7.1 critical table. */
export function critical(ctx: Ctx, ship: Ship): void {
  const [d] = ctx.roll(1, 'critical', `${ship.name}: critical`, undefined, ship.id);
  if (d <= 2) {
    ship.criticals.push({ kind: 'fire' });
    ctx.log(`Critical ${d}: FIRE aboard ${ship.name}.`, 'crit');
  } else if (d === 3) {
    ship.criticals.push({ kind: 'engines' });
    ctx.log(`Critical 3: ENGINES damaged on ${ship.name} (speed -2).`, 'crit');
  } else if (d === 4) {
    const off = ship.criticals.filter((c) => c.kind === 'weapons').map((c) => c.weaponId);
    const w = cls(ship).weapons.find((x) => !off.includes(x.id));
    if (w) {
      ship.criticals.push({ kind: 'weapons', weaponId: w.id });
      ctx.log(`Critical 4: WEAPONS: ${ship.name}'s ${w.name} is disabled.`, 'crit');
    } else {
      ctx.log(`Critical 4: WEAPONS: every weapon of ${ship.name} is already disabled.`, 'crit');
    }
  } else if (d === 5) {
    ship.criticals.push({ kind: 'bridge' });
    ctx.log(`Critical 5: BRIDGE hit on ${ship.name} (Leadership -2).`, 'crit');
  } else {
    ship.criticals.push({ kind: 'hull-breach' });
    ctx.log(`Critical 6: HULL BREACH on ${ship.name}.`, 'crit');
    loseHit(ctx, ship, `Hull breach on ${ship.name}`);
  }
}

/** RULES 7.5: squadrons are removed; capitals become hulks (1-3) or explode (4-6). */
export function destroy(ctx: Ctx, ship: Ship): void {
  ship.destroyed = true;
  ship.blastMarkers = 0;
  ship.braced = false;
  if (!isCapital(ship)) {
    ship.fate = 'removed';
    ctx.log(`${ship.name} is wiped out: squadron destroyed.`, 'kill');
    ctx.emit({ type: 'destroyed', shipId: ship.id, fate: 'removed' });
    return;
  }
  const [d] = ctx.roll(
    1,
    'destruction',
    `${ship.name}: reactor (4+ explodes)`,
    (v) => v >= 4,
    ship.id,
  );
  if (d <= 3) {
    ship.fate = 'hulk';
    ctx.log(`${ship.name} is destroyed (roll ${d}): a drifting hulk.`, 'kill');
    ctx.emit({ type: 'destroyed', shipId: ship.id, fate: 'hulk' });
    return;
  }
  ship.fate = 'exploded';
  ctx.log(`${ship.name} EXPLODES (roll ${d})! Every ship within 3 units takes a hit.`, 'kill');
  ctx.emit({ type: 'destroyed', shipId: ship.id, fate: 'exploded' });
  for (const other of ctx.s.ships) {
    if (other.id === ship.id || other.destroyed) continue;
    if (distance(ship.x, ship.y, other.x, other.y) <= 3 + 1e-9) {
      applyHits(ctx, other, [0], { canCrit: false, source: `The blast of ${ship.name}` });
    }
  }
}
