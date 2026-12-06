import {
  buildShotPreview,
  isAttackHit,
  markWeaponFired,
  mergeRerolls,
  partitionHitsByShields,
  resolveSingleHullHit,
} from './combat.ts';
import {
  applyCriticalEffect,
  clearAllBlastMarkers,
  resolveDestructionRoll,
  resolveFireRoll,
  resolveRepairRoll,
} from './damage.ts';
import { getShipClass } from './fleets.ts';
import {
  applyAllAheadFullBonus,
  applyOrderTest,
  getCurrentLeadership,
  getCurrentSpeed,
  getMinMove,
  getShip,
} from './movement.ts';
import type { GameState, OrderType, ShipState } from './types.ts';

export interface DieVisual {
  value: number;
  rolling: boolean;
  tone?: 'hit' | 'miss' | 'pass' | 'fail' | 'neutral';
}

export interface DiceTrayState {
  label: string;
  dice: DieVisual[];
}

export interface BoardEffect {
  id: number;
  kind: 'laser' | 'battery' | 'shield' | 'explosion';
  x1: number;
  y1: number;
  x2?: number;
  y2?: number;
  color: string;
}

export interface ResolutionHost {
  readonly state: GameState;
  isCurrentGen(gen: number): boolean;
  pushLog(line: string): void;
  addEffect(effect: Omit<BoardEffect, 'id'>): void;
  rollDice(
    count: number,
    label: string,
    gen: number,
    toneFn?: (value: number) => DieVisual['tone'],
  ): Promise<number[]>;
}

export function orderTitle(order: OrderType): string {
  switch (order) {
    case 'all-ahead-full':
      return 'All Ahead Full';
    case 'come-to-new-heading':
      return 'Come to New Heading';
    case 'lock-on':
      return 'Lock On';
    case 'brace':
      return 'Brace for Impact';
  }
}

export async function executeOrderAsync(
  host: ResolutionHost,
  ship: ShipState,
  order: OrderType,
  gen: number,
): Promise<void> {
  const ld = getCurrentLeadership(ship);
  const [d1, d2] = await host.rollDice(2, `${ship.name}: ${orderTitle(order)} (2d6 <= ${ld})`, gen);
  if (!host.isCurrentGen(gen)) return;

  const res = applyOrderTest(host.state, ship.id, order, [d1, d2]);
  host.pushLog(
    `T${host.state.turn} ${ship.name} tests ${orderTitle(order)} (${d1}+${d2}=${res.total} vs Ld ${res.leadership}): ${res.succeeded ? 'PASSED' : 'FAILED'}.`,
  );
  if (res.needsSpeedBonus) {
    const [bonus] = await host.rollDice(1, `${ship.name}: All Ahead Full Surge (+1d6 Speed)`, gen);
    if (!host.isCurrentGen(gen)) return;
    applyAllAheadFullBonus(host.state, ship.id, bonus);
    host.pushLog(
      `T${host.state.turn} ${ship.name} surges +${bonus} speed (min ${getMinMove(ship)}, max ${getCurrentSpeed(ship)}).`,
    );
  }
}

export async function resolveWeaponAsync(
  host: ResolutionHost,
  shooter: ShipState,
  weaponIndex: number,
  target: ShipState,
  gen: number,
): Promise<void> {
  markWeaponFired(shooter, weaponIndex);
  const preview = buildShotPreview(shooter, weaponIndex, target);
  host.addEffect({
    kind: preview.weapon.type === 'lance' ? 'laser' : 'battery',
    x1: shooter.x,
    y1: shooter.y,
    x2: target.x,
    y2: target.y,
    color: shooter.faction === 'imperial' ? '#ffb000' : '#ff3b30',
  });

  const label = `${shooter.name} ${preview.weapon.name} -> ${target.name} (${preview.hitTarget}+)`;
  let dice = await host.rollDice(preview.diceCount, label, gen, (d) =>
    isAttackHit(d, preview) ? 'hit' : 'miss',
  );
  if (!host.isCurrentGen(gen)) return;

  if (preview.rerollMisses) {
    const missedCount = dice.filter((d) => !isAttackHit(d, preview)).length;
    if (missedCount > 0) {
      const rerolls = await host.rollDice(
        missedCount,
        `Lock On Re-roll: ${shooter.name}`,
        gen,
        (d) => (isAttackHit(d, preview) ? 'hit' : 'miss'),
      );
      if (!host.isCurrentGen(gen)) return;
      dice = mergeRerolls(dice, rerolls, preview);
    }
  }

  const hitDice = dice.filter((d) => isAttackHit(d, preview));
  const { absorbed, hullHitDice } = partitionHitsByShields(target, hitDice);
  if (absorbed > 0) {
    host.addEffect({ kind: 'shield', x1: target.x, y1: target.y, color: '#38bdf8' });
  }

  let hullDamage = 0;
  let bracedSaves = 0;
  const critNotes: string[] = [];

  for (const hDie of hullHitDice) {
    if (target.destroyed) break;
    let braceRoll: number | undefined;
    if (target.braced) {
      [braceRoll] = await host.rollDice(1, `${target.name}: Brace Save (4+)`, gen, (d) =>
        d >= 4 ? 'pass' : 'fail',
      );
      if (!host.isCurrentGen(gen)) return;
    }

    const hullOut = resolveSingleHullHit(target, hDie, true, braceRoll);
    if (hullOut.savedByBrace) {
      bracedSaves += 1;
      continue;
    }
    hullDamage += hullOut.damageApplied;
    if (hullOut.destroyedTarget) break;

    if (hullOut.needsCriticalRoll) {
      const [critDie] = await host.rollDice(
        1,
        `Critical Hit on ${target.name} (d6)`,
        gen,
        () => 'fail',
      );
      if (!host.isCurrentGen(gen)) return;
      const critOut = applyCriticalEffect(target, critDie);
      critNotes.push(
        critOut.disabledWeaponName
          ? `${critOut.type} (${critOut.disabledWeaponName})`
          : critOut.type,
      );
      if (critOut.destroyedTarget) break;
    }
  }

  const details: string[] = [];
  if (absorbed > 0) details.push(`${absorbed} shield`);
  if (hullDamage > 0) details.push(`${hullDamage} hull`);
  if (bracedSaves > 0) details.push(`${bracedSaves} braced`);
  if (critNotes.length > 0) details.push(`crit: ${critNotes.join(', ')}`);
  const detailText = details.length > 0 ? ` (${details.join(', ')})` : '';

  host.pushLog(
    `T${host.state.turn} ${shooter.name} [${shooter.id}] fires ${preview.weapon.name} at ${target.name} [${target.id}]: ${dice.length}d6 [${dice.join(',')}] -> ${hitDice.length} hit(s)${detailText}.`,
  );

  if (target.hits === 0) {
    await resolveDestructionChainAsync(host, [target], gen);
  }
}

export async function resolveDestructionChainAsync(
  host: ResolutionHost,
  initial: ShipState[],
  gen: number,
): Promise<void> {
  const queue: ShipState[] = [...initial];
  while (queue.length > 0) {
    if (!host.isCurrentGen(gen)) return;
    const unit = queue.shift()!;
    if (unit.kind === 'squadron') {
      unit.destroyed = true;
      host.addEffect({ kind: 'explosion', x1: unit.x, y1: unit.y, color: '#ffb000' });
      host.pushLog(`T${host.state.turn} ${unit.name} [${unit.id}] squadron destroyed!`);
      continue;
    }

    const [roll] = await host.rollDice(
      1,
      `${unit.name}: Destruction Roll (1-3 Hulk, 4-6 Explode)`,
      gen,
      (d) => (d >= 4 ? 'fail' : 'neutral'),
    );
    if (!host.isCurrentGen(gen)) return;

    const res = resolveDestructionRoll(host.state, unit, roll);
    if (!res.exploded) {
      host.pushLog(
        `T${host.state.turn} ${unit.name} [${unit.id}] becomes a drifting hulk (rolled ${roll}).`,
      );
      continue;
    }

    host.addEffect({ kind: 'explosion', x1: unit.x, y1: unit.y, color: '#ff3b30' });
    host.pushLog(
      `T${host.state.turn} ${unit.name} [${unit.id}] EXPLODES (rolled ${roll})! Blast wave hits ${res.affectedIds.length} unit(s).`,
    );

    for (const victimId of res.affectedIds) {
      const victim = getShip(host.state, victimId);
      if (!victim || victim.destroyed) continue;
      const vCls = getShipClass(victim.classId);
      if (victim.blastMarkers < vCls.shields) {
        victim.blastMarkers += 1;
        host.addEffect({ kind: 'shield', x1: victim.x, y1: victim.y, color: '#38bdf8' });
        host.pushLog(`  Explosion hit absorbed by ${victim.name} shields.`);
        continue;
      }
      let braceRoll: number | undefined;
      if (victim.braced) {
        [braceRoll] = await host.rollDice(1, `${victim.name}: Brace vs Explosion (4+)`, gen, (d) =>
          d >= 4 ? 'pass' : 'fail',
        );
        if (!host.isCurrentGen(gen)) return;
      }
      const hitOut = resolveSingleHullHit(victim, 0, false, braceRoll);
      if (hitOut.savedByBrace) {
        host.pushLog(`  ${victim.name} braced against explosion (saved on ${braceRoll}).`);
      } else {
        host.pushLog(
          `  ${victim.name} suffers 1 explosion hull hit (${victim.hits}/${victim.maxHits} hits).`,
        );
        if (hitOut.destroyedTarget) queue.push(victim);
      }
    }
  }
}

export async function resolveEndPhaseStepsAsync(host: ResolutionHost, gen: number): Promise<void> {
  // 1. Fires (Imperial first, then Traitor, fleet order).
  for (const ship of host.state.ships) {
    if (ship.destroyed) continue;
    const fires = ship.criticals.filter((c) => c === 'fire').length;
    for (let i = 0; i < fires; i += 1) {
      if (ship.destroyed || !host.isCurrentGen(gen)) break;
      const [roll] = await host.rollDice(
        1,
        `End Phase Fire: ${ship.name} (4+ extinguishes)`,
        gen,
        (d) => (d >= 4 ? 'pass' : 'fail'),
      );
      if (!host.isCurrentGen(gen)) return;
      const fRes = resolveFireRoll(ship, roll);
      if (fRes.extinguished) {
        host.pushLog(`T${host.state.turn} End Phase: ${ship.name} fire extinguished (${roll}).`);
      } else {
        host.pushLog(
          `T${host.state.turn} End Phase: Fire damages ${ship.name} (${roll}, ${ship.hits}/${ship.maxHits} hits).`,
        );
        if (fRes.destroyed) {
          await resolveDestructionChainAsync(host, [ship], gen);
          if (!host.isCurrentGen(gen)) return;
        }
      }
    }
  }

  // 2. Repairs (Imperial first, then Traitor, fleet order).
  for (const ship of host.state.ships) {
    if (ship.destroyed) continue;
    const repairables = ship.criticals.filter(
      (c): c is 'engines' | 'weapons' | 'bridge' =>
        c === 'engines' || c === 'weapons' || c === 'bridge',
    );
    for (const critType of repairables) {
      if (!host.isCurrentGen(gen)) return;
      const [roll] = await host.rollDice(
        1,
        `End Phase Repair: ${ship.name} ${critType} (6 repairs)`,
        gen,
        (d) => (d === 6 ? 'pass' : 'fail'),
      );
      if (!host.isCurrentGen(gen)) return;
      const rRes = resolveRepairRoll(ship, critType, roll);
      if (rRes.repaired) {
        host.pushLog(`T${host.state.turn} End Phase: ${ship.name} repaired ${critType} (6)!`);
      } else {
        host.pushLog(
          `T${host.state.turn} End Phase: ${ship.name} ${critType} repair failed (${roll}).`,
        );
      }
    }
  }

  // 3. Clear blast markers.
  clearAllBlastMarkers(host.state);
  host.pushLog(`T${host.state.turn} End Phase: Blast markers cleared; shields restored.`);
}
