import { getAvailableWeaponIndices } from './combat.ts';
import { evaluateVictory, type VictoryEvaluation } from './damage.ts';
import { FLEETS_DATA } from './fleets.ts';
import {
  activateShip,
  canAttemptOrder,
  canStepForward,
  canTurnShip,
  completeMinimumMove,
  createInitialState,
  finalizeActivation,
  getActiveShip,
  getShip,
  stepForward,
  turnShip,
} from './movement.ts';
import {
  executeOrderAsync,
  resolveWeaponAsync,
  type BoardEffect,
  type DiceTrayState,
  type DieVisual,
} from './resolution.ts';
import { createRng, rollManyD6, type RngFn } from './rng.ts';
import { buildSnapshot } from './snapshot.ts';
import { advanceTurnAsync, runStartTurnAsync, type TurnRunnerHost } from './turn-flow.ts';
import type { Faction, GameState, OrderType, VoidWarSnapshot } from './types.ts';

export type { BoardEffect, DiceTrayState, DieVisual };

export interface ControllerOptions {
  seed: string;
  fast: boolean;
  onUpdate: () => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export class GameController implements TurnRunnerHost {
  public state: GameState;
  public selectedFaction: Faction | null = null;
  public inspectedShipId: string | null = null;
  public diceTray: DiceTrayState = { label: 'Awaiting Orders', dice: [] };
  public effects: BoardEffect[] = [];

  public readonly fast: boolean;
  private readonly seed: string;
  private readonly onUpdate: () => void;
  private rng: RngFn;
  private rolling = false;
  private generation = 0;
  private nextEffectId = 1;

  constructor(opts: ControllerOptions) {
    this.seed = opts.seed;
    this.fast = opts.fast;
    this.onUpdate = opts.onUpdate;
    this.rng = createRng(this.seed);
    this.state = createInitialState(FLEETS_DATA, this.seed, null);
    Object.defineProperty(window, '__voidwar', {
      configurable: true,
      get: (): VoidWarSnapshot => buildSnapshot(this.state, this.rolling),
    });
  }

  public isCurrentGen(gen: number): boolean {
    return gen === this.generation && this.state.screen === 'battle';
  }

  public pushLog(line: string): void {
    this.state.log.push(line);
  }

  public setInspectedShip(id: string): void {
    this.inspectedShipId = id;
  }

  public notifyUI(): void {
    this.notify();
  }

  public addEffect(effect: Omit<BoardEffect, 'id'>): void {
    const id = this.nextEffectId;
    this.nextEffectId += 1;
    this.effects.push({ id, ...effect });
    this.notify();
    const gen = this.generation;
    window.setTimeout(
      () => {
        if (gen !== this.generation) return;
        this.effects = this.effects.filter((e) => e.id !== id);
        this.notify();
      },
      this.fast ? 45 : 400,
    );
  }

  public async rollDice(
    count: number,
    label: string,
    gen: number,
    toneFn?: (value: number) => DieVisual['tone'],
  ): Promise<number[]> {
    const values = rollManyD6(this.rng, count);
    this.state.rolls += count;
    this.rolling = true;
    this.diceTray = {
      label,
      dice: values.map((_, idx) => ({
        value: ((idx * 2 + 1) % 6) + 1,
        rolling: true,
        tone: 'neutral',
      })),
    };
    this.notify();

    await sleep(this.fast ? 35 : 480);
    if (gen !== this.generation) return values;

    this.rolling = false;
    this.diceTray = {
      label,
      dice: values.map((v) => ({
        value: v,
        rolling: false,
        tone: toneFn ? toneFn(v) : 'neutral',
      })),
    };
    this.notify();
    return values;
  }

  public isPlayerTurn(): boolean {
    return (
      this.state.screen === 'battle' &&
      !this.state.busy &&
      !this.rolling &&
      this.state.activeSide === this.state.playerFaction
    );
  }

  public selectFaction(faction: Faction): void {
    if (this.state.screen !== 'select') return;
    this.selectedFaction = faction;
    this.notify();
  }

  public startBattle(): void {
    if (this.state.screen !== 'select' || !this.selectedFaction) return;
    this.generation += 1;
    const gen = this.generation;
    this.rng = createRng(this.seed);
    this.rolling = false;
    this.effects = [];
    this.diceTray = { label: 'Initiative Roll', dice: [] };
    this.state = createInitialState(FLEETS_DATA, this.seed, this.selectedFaction);
    this.inspectedShipId =
      this.state.ships.find((s) => s.faction === this.selectedFaction)?.id ?? null;
    this.state.busy = true;
    this.notify();
    void runStartTurnAsync(this, gen);
  }

  public restart(): void {
    this.generation += 1;
    this.rolling = false;
    this.effects = [];
    this.selectedFaction = null;
    this.inspectedShipId = null;
    this.diceTray = { label: 'Awaiting Orders', dice: [] };
    this.rng = createRng(this.seed);
    this.state = createInitialState(FLEETS_DATA, this.seed, null);
    this.notify();
  }

  public clickShip(shipId: string): void {
    if (this.state.screen !== 'battle') return;
    const ship = getShip(this.state, shipId);
    if (!ship) return;

    this.inspectedShipId = ship.id;
    if (!this.isPlayerTurn()) {
      this.notify();
      return;
    }

    if (
      this.state.phase === 'pick' &&
      ship.faction === this.state.playerFaction &&
      !ship.destroyed &&
      !ship.activated
    ) {
      activateShip(this.state, ship.id);
      this.notify();
      return;
    }

    if (this.state.activeShipId && ship.faction !== this.state.playerFaction && !ship.destroyed) {
      this.state.targetId = ship.id;
    }
    this.notify();
  }

  public commandForward(): void {
    const active = getActiveShip(this.state);
    if (!this.isPlayerTurn() || !active) return;
    if (stepForward(this.state, active.id)) this.notify();
  }

  public commandTurn(dir: 'port' | 'starboard'): void {
    const active = getActiveShip(this.state);
    if (!this.isPlayerTurn() || !active) return;
    if (turnShip(this.state, active.id, dir)) this.notify();
  }

  public async commandOrder(order: OrderType): Promise<void> {
    const active = getActiveShip(this.state);
    if (!this.isPlayerTurn() || !active || !canAttemptOrder(this.state, active)) return;
    const gen = this.generation;
    this.state.busy = true;
    this.notify();
    await executeOrderAsync(this, active, order, gen);
    if (this.isCurrentGen(gen)) {
      this.state.busy = false;
      this.notify();
    }
  }

  public async commandFire(): Promise<void> {
    const active = getActiveShip(this.state);
    const target = getShip(this.state, this.state.targetId);
    if (!this.isPlayerTurn() || !active || !target) return;
    const available = getAvailableWeaponIndices(this.state, active, target);
    if (available.length === 0) return;

    const gen = this.generation;
    this.state.busy = true;
    this.state.phase = 'shoot';
    this.notify();

    for (const wIdx of available) {
      if (!this.isCurrentGen(gen) || target.destroyed) break;
      await resolveWeaponAsync(this, active, wIdx, target, gen);
      if (!this.isCurrentGen(gen)) return;
      const victory = evaluateVictory(this.state, false);
      if (victory.ended) {
        this.finishBattle(victory);
        return;
      }
    }

    if (this.isCurrentGen(gen)) {
      this.state.busy = false;
      this.notify();
    }
  }

  public async commandEndActivation(): Promise<void> {
    const active = getActiveShip(this.state);
    if (!this.isPlayerTurn() || !active) return;
    const gen = this.generation;
    this.state.busy = true;
    const autoSteps = completeMinimumMove(this.state, active.id);
    if (autoSteps > 0) {
      this.pushLog(
        `T${this.state.turn} ${active.name} completes mandatory ${autoSteps}-unit minimum move.`,
      );
    }
    finalizeActivation(this.state);
    await advanceTurnAsync(this, gen);
  }

  public canPlayerStep(): boolean {
    const active = getActiveShip(this.state);
    return this.isPlayerTurn() && !!active && canStepForward(this.state, active);
  }

  public canPlayerTurn(): boolean {
    const active = getActiveShip(this.state);
    return this.isPlayerTurn() && !!active && canTurnShip(this.state, active);
  }

  public canPlayerOrder(): boolean {
    const active = getActiveShip(this.state);
    return this.isPlayerTurn() && !!active && canAttemptOrder(this.state, active);
  }

  public canPlayerFire(): boolean {
    const active = getActiveShip(this.state);
    const target = getShip(this.state, this.state.targetId);
    return (
      this.isPlayerTurn() &&
      !!active &&
      !!target &&
      getAvailableWeaponIndices(this.state, active, target).length > 0
    );
  }

  public finishBattle(victory: VictoryEvaluation): void {
    this.state.screen = 'result';
    this.state.phase = null;
    this.state.activeSide = null;
    this.state.activeShipId = null;
    this.state.targetId = null;
    this.state.busy = false;
    this.rolling = false;
    this.state.score = victory.score;
    this.state.endReason = victory.reason;
    this.state.result =
      victory.winner === 'draw'
        ? 'draw'
        : victory.winner === this.state.playerFaction
          ? 'victory'
          : 'defeat';
    this.pushLog(
      `Battle concluded: ${(this.state.result ?? 'draw').toUpperCase()} — ${victory.reason ?? ''}`,
    );
    this.notify();
  }

  private notify(): void {
    this.onUpdate();
  }
}
