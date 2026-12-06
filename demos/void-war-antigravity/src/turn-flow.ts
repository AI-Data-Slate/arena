import { chooseAiOrder, chooseAiUnit, chooseAiWeaponTarget, planBestMove } from './ai.ts';
import { evaluateVictory, type VictoryEvaluation } from './damage.ts';
import { getShipClass } from './fleets.ts';
import {
  activateShip,
  completeMinimumMove,
  finalizeActivation,
  getActiveShip,
  getUnactivatedUnits,
  otherFaction,
  stepForward,
  turnShip,
} from './movement.ts';
import {
  executeOrderAsync,
  resolveEndPhaseStepsAsync,
  resolveWeaponAsync,
  type ResolutionHost,
} from './resolution.ts';
import type { Faction } from './types.ts';

export interface TurnRunnerHost extends ResolutionHost {
  readonly fast: boolean;
  setInspectedShip(id: string): void;
  notifyUI(): void;
  finishBattle(victory: VictoryEvaluation): void;
}

function pauseMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function runStartTurnAsync(host: TurnRunnerHost, gen: number): Promise<void> {
  if (!host.isCurrentGen(gen)) return;
  host.state.busy = true;
  for (const s of host.state.ships) s.activated = false;

  let impRoll = 0;
  let traRoll = 0;
  while (impRoll === traRoll) {
    const [a, b] = await host.rollDice(
      2,
      `Turn ${host.state.turn}: Initiative (Imperial vs Traitor)`,
      gen,
    );
    if (!host.isCurrentGen(gen)) return;
    impRoll = a;
    traRoll = b;
    if (impRoll === traRoll) {
      host.pushLog(`T${host.state.turn} Initiative tied (${impRoll} vs ${traRoll}); re-rolling.`);
    }
  }

  const winner: Faction = impRoll > traRoll ? 'imperial' : 'traitor';
  host.state.initiative = winner;
  host.state.activeSide = winner;
  host.state.phase = 'pick';
  host.pushLog(
    `Turn ${host.state.turn}: Initiative — Imperial ${impRoll} vs Traitor ${traRoll} (${winner.toUpperCase()} acts first).`,
  );
  await advanceTurnAsync(host, gen);
}

export async function advanceTurnAsync(host: TurnRunnerHost, gen: number): Promise<void> {
  if (!host.isCurrentGen(gen)) return;
  const impReady = getUnactivatedUnits(host.state, 'imperial');
  const traReady = getUnactivatedUnits(host.state, 'traitor');
  if (impReady.length + traReady.length === 0) {
    await runEndPhaseAsync(host, gen);
    return;
  }
  if (
    host.state.activeSide &&
    getUnactivatedUnits(host.state, host.state.activeSide).length === 0
  ) {
    host.state.activeSide = otherFaction(host.state.activeSide);
  }
  host.state.phase = 'pick';
  host.state.activeShipId = null;
  host.state.targetId = null;

  if (host.state.activeSide === host.state.aiFaction) {
    await runAiActivationAsync(host, gen);
  } else {
    host.state.busy = false;
    host.notifyUI();
  }
}

async function runAiActivationAsync(host: TurnRunnerHost, gen: number): Promise<void> {
  if (!host.isCurrentGen(gen) || !host.state.aiFaction) return;
  host.state.busy = true;
  const unit = chooseAiUnit(host.state, host.state.aiFaction);
  if (!unit) {
    await advanceTurnAsync(host, gen);
    return;
  }

  activateShip(host.state, unit.id);
  host.setInspectedShip(unit.id);
  host.notifyUI();
  await pauseMs(host.fast ? 20 : 220);
  if (!host.isCurrentGen(gen)) return;

  const order = chooseAiOrder(host.state, unit);
  if (order) {
    await executeOrderAsync(host, unit, order, gen);
    if (!host.isCurrentGen(gen)) return;
  }

  const plan = planBestMove(host.state, unit);
  for (const action of plan.actions) {
    if (!host.isCurrentGen(gen)) return;
    if (action === 'forward') stepForward(host.state, unit.id);
    else turnShip(host.state, unit.id, action);
    host.notifyUI();
    await pauseMs(host.fast ? 15 : 120);
  }
  if (!host.isCurrentGen(gen)) return;
  completeMinimumMove(host.state, unit.id);

  if (unit.activeOrder !== 'brace') {
    const cls = getShipClass(unit.classId);
    for (let wIdx = 0; wIdx < cls.weapons.length; wIdx += 1) {
      if (!host.isCurrentGen(gen)) return;
      if (unit.firedWeapons.includes(wIdx) || unit.disabledWeapons.includes(wIdx)) continue;
      const target = chooseAiWeaponTarget(host.state, unit, wIdx);
      if (!target) continue;
      host.state.phase = 'shoot';
      host.state.targetId = target.id;
      await resolveWeaponAsync(host, unit, wIdx, target, gen);
      if (!host.isCurrentGen(gen)) return;
      const victory = evaluateVictory(host.state, false);
      if (victory.ended) {
        host.finishBattle(victory);
        return;
      }
    }
  }

  if (!host.isCurrentGen(gen)) return;
  const active = getActiveShip(host.state);
  if (active) {
    host.pushLog(`T${host.state.turn} ${active.name} [${active.id}] completes activation.`);
  }
  finalizeActivation(host.state);
  await advanceTurnAsync(host, gen);
}

async function runEndPhaseAsync(host: TurnRunnerHost, gen: number): Promise<void> {
  if (!host.isCurrentGen(gen)) return;
  host.state.phase = 'end-phase';
  host.state.activeSide = null;
  host.state.activeShipId = null;
  host.state.targetId = null;
  host.state.busy = true;
  host.notifyUI();

  await resolveEndPhaseStepsAsync(host, gen);
  if (!host.isCurrentGen(gen)) return;

  const victory = evaluateVictory(host.state, true);
  if (victory.ended) {
    host.finishBattle(victory);
    return;
  }
  host.state.turn += 1;
  await runStartTurnAsync(host, gen);
}
