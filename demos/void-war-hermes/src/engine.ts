import {
  canWeaponTarget,
  computeVictoryScores,
  evaluateVictory,
  getEffectiveLeadership,
  getEffectiveSpeed,
  resolveWeaponFire,
} from './combat.ts';
import { buildSnapshot, resolveEndPhaseRolls, spawnFleet } from './engineState.ts';
import { FLEETS_DATA } from './fleetData.ts';
import { canStepForward, stepPosition, turnHeading } from './geometry.ts';
import { SeededRng } from './rng.ts';
import type {
  ActivationState,
  BattleResult,
  Faction,
  LogEntry,
  Phase,
  RollEvent,
  Screen,
  ShipState,
  SpecialOrder,
  VoidWarSnapshot,
} from './types.ts';

export interface ActionOutcome {
  ok: boolean;
  rollEvents: RollEvent[];
}

export class GameEngine {
  public seed: string;
  public rng: SeededRng;
  public screen: Screen = 'select';
  public playerFaction: Faction | null = null;
  public turn = 0;
  public initiative: Faction | null = null;
  public activeSide: Faction | null = null;
  public phase: Phase = 'pick';
  public ships: ShipState[] = [];
  public activation: ActivationState | null = null;
  public selectedShipId: string | null = null;
  public logEntries: LogEntry[] = [];
  public lastRollEvents: RollEvent[] = [];
  public result: BattleResult = null;
  public score: { imperial: number; traitor: number } | null = null;

  constructor(seed: string) {
    this.seed = seed;
    this.rng = new SeededRng(seed);
  }

  public reset(newSeed?: string): void {
    if (newSeed !== undefined) {
      this.seed = newSeed;
    }
    this.rng = new SeededRng(this.seed);
    this.screen = 'select';
    this.playerFaction = null;
    this.turn = 0;
    this.initiative = null;
    this.activeSide = null;
    this.phase = 'pick';
    this.ships = [];
    this.activation = null;
    this.selectedShipId = null;
    this.logEntries = [];
    this.lastRollEvents = [];
    this.result = null;
    this.score = null;
  }

  public startBattle(faction: Faction): RollEvent[] {
    this.rng = new SeededRng(this.seed);
    this.playerFaction = faction;
    this.turn = 1;
    this.ships = [...spawnFleet('imperial'), ...spawnFleet('traitor')];
    this.activation = null;
    this.selectedShipId = null;
    this.logEntries = [];
    this.result = null;
    this.score = null;
    this.screen = 'battle';
    this.phase = 'pick';

    this.addLog(
      `Battle joined. You command the ${faction === 'imperial' ? 'Imperial Battle Group Resolute' : 'Traitor Raid Fleet Ashen Crown'}.`,
      'system',
    );
    const events = this.rollInitiative();
    this.lastRollEvents = events;
    return events;
  }

  public getShip(id: string): ShipState | undefined {
    return this.ships.find((s) => s.id === id);
  }

  public getActiveShip(): ShipState | null {
    if (!this.activation) return null;
    return this.getShip(this.activation.shipId) ?? null;
  }

  public getUnactivatedShips(faction: Faction): ShipState[] {
    return this.ships.filter((s) => s.faction === faction && !s.destroyed && !s.activated);
  }

  public getValidTargetsForShip(shipId: string): string[] {
    const ship = this.getShip(shipId);
    if (!ship || ship.destroyed) return [];
    const act = this.activation?.shipId === shipId ? this.activation : null;
    const ids = new Set<string>();
    for (const w of ship.weapons) {
      for (const target of this.ships) {
        if (canWeaponTarget(ship, w, target, act)) {
          ids.add(target.id);
        }
      }
    }
    return [...ids];
  }

  public canActiveShipFire(): boolean {
    const ship = this.getActiveShip();
    if (!ship || !this.activation) return false;
    if (ship.braced || this.activation.activeOrder === 'brace_for_impact') return false;
    if (this.activation.moved < this.activation.minMove && !this.activation.hitBoardEdge) {
      return false;
    }
    return this.getValidTargetsForShip(ship.id).length > 0;
  }

  public canActiveShipMoveForward(): boolean {
    const ship = this.getActiveShip();
    if (!ship || !this.activation) return false;
    if (this.phase !== 'move' || this.activation.hasFired) return false;
    if (this.activation.moved >= this.activation.maxMove) return false;
    return canStepForward(ship.x, ship.y, ship.heading);
  }

  public canActiveShipTurn(): boolean {
    const ship = this.getActiveShip();
    if (!ship || !this.activation) return false;
    if (this.phase !== 'move' || this.activation.hasFired) return false;
    if (this.activation.turnsMade >= this.activation.maxTurns) return false;
    return this.activation.distSinceLastTurn >= this.activation.turnDistance;
  }

  public canAttemptOrder(): boolean {
    const ship = this.getActiveShip();
    if (!ship || !this.activation) return false;
    return (
      this.phase === 'move' &&
      !this.activation.orderAttempted &&
      this.activation.moved === 0 &&
      this.activation.turnsMade === 0 &&
      !this.activation.hasFired
    );
  }

  public pickShip(shipId: string): boolean {
    if (this.screen !== 'battle' || this.phase !== 'pick' || !this.activeSide) return false;
    const ship = this.getShip(shipId);
    if (!ship || ship.faction !== this.activeSide || ship.destroyed || ship.activated) return false;

    ship.braced = false;
    const speed = getEffectiveSpeed(ship, 0);
    this.activation = {
      shipId: ship.id,
      orderAttempted: false,
      activeOrder: null,
      speedBonus: 0,
      minMove: Math.floor(speed / 2),
      maxMove: speed,
      maxTurns: ship.baseTurns,
      turnDistance: ship.baseTurnDistance,
      moved: 0,
      turnsMade: 0,
      distSinceLastTurn: 0,
      hasFired: false,
      firedWeapons: [],
      hitBoardEdge: !canStepForward(ship.x, ship.y, ship.heading),
    };
    this.selectedShipId = ship.id;
    this.phase = 'move';
    this.addLog(
      `${ship.name} activates (speed ${speed}, min move ${Math.floor(speed / 2)}).`,
      'info',
    );
    return true;
  }

  public attemptOrder(order: SpecialOrder): ActionOutcome & { succeeded: boolean } {
    const ship = this.getActiveShip();
    if (!ship || !this.activation || !this.canAttemptOrder()) {
      return { ok: false, succeeded: false, rollEvents: [] };
    }

    this.activation.orderAttempted = true;
    const ld = getEffectiveLeadership(ship);
    const d1 = this.rng.d6();
    const d2 = this.rng.d6();
    const total = d1 + d2;
    const succeeded = total <= ld;

    const label = order.replaceAll('_', ' ');
    const rollEvents: RollEvent[] = [
      {
        title: `${ship.name}: ${label} (Ld ${ld})`,
        dice: [
          { value: d1, success: succeeded },
          { value: d2, success: succeeded },
        ],
        summary: `Rolled ${d1} + ${d2} = ${total} vs Ld ${ld}: ${succeeded ? 'SUCCESS' : 'FAILED'}.`,
      },
    ];

    if (!succeeded) {
      this.addLog(`${ship.name} failed ${label} (${total} > Ld ${ld}).`, 'order');
      this.lastRollEvents = rollEvents;
      return { ok: true, succeeded: false, rollEvents };
    }

    this.activation.activeOrder = order;
    if (order === 'all_ahead_full') {
      const bonus = this.rng.d6();
      const baseSpd = getEffectiveSpeed(ship, 0);
      this.activation.speedBonus = bonus;
      this.activation.minMove = baseSpd;
      this.activation.maxMove = baseSpd + bonus;
      this.activation.maxTurns = 0;
      rollEvents.push({
        title: `${ship.name}: All Ahead Full Bonus`,
        dice: [{ value: bonus, label: `+${bonus}`, success: true }],
        summary: `Speed +${bonus} (min ${baseSpd}, max ${baseSpd + bonus}).`,
      });
      this.addLog(`${ship.name} executes All Ahead Full (+${bonus} speed, no turns).`, 'order');
    } else if (order === 'come_to_new_heading') {
      this.activation.maxTurns += 1;
      this.activation.turnDistance = 0;
      this.addLog(`${ship.name} executes Come to New Heading (+1 turn, 0 turn distance).`, 'order');
    } else if (order === 'lock_on') {
      this.activation.maxTurns = 0;
      this.addLog(`${ship.name} executes Lock On (re-roll misses, no turns).`, 'order');
    } else if (order === 'brace_for_impact') {
      ship.braced = true;
      this.addLog(`${ship.name} Braces for Impact (4+ hull saves, cannot fire).`, 'order');
    }

    this.lastRollEvents = rollEvents;
    return { ok: true, succeeded: true, rollEvents };
  }

  public moveForward(): boolean {
    const ship = this.getActiveShip();
    if (!ship || !this.activation || !this.canActiveShipMoveForward()) return false;

    const next = stepPosition(ship.x, ship.y, ship.heading);
    ship.x = next.x;
    ship.y = next.y;
    this.activation.moved += 1;
    this.activation.distSinceLastTurn += 1;
    ship.moved = this.activation.moved;
    if (!canStepForward(ship.x, ship.y, ship.heading)) {
      this.activation.hitBoardEdge = true;
    }
    return true;
  }

  public turnShip(direction: 'port' | 'starboard'): boolean {
    const ship = this.getActiveShip();
    if (!ship || !this.activation || !this.canActiveShipTurn()) return false;

    ship.heading = turnHeading(ship.heading, direction);
    this.activation.turnsMade += 1;
    this.activation.distSinceLastTurn = 0;
    this.activation.hitBoardEdge = !canStepForward(ship.x, ship.y, ship.heading);
    return true;
  }

  public fireWeapon(weaponId: string, targetId: string): ActionOutcome {
    const ship = this.getActiveShip();
    const target = this.getShip(targetId);
    if (!ship || !target || !this.activation || this.screen !== 'battle') {
      return { ok: false, rollEvents: [] };
    }
    if (this.activation.moved < this.activation.minMove && !this.activation.hitBoardEdge) {
      return { ok: false, rollEvents: [] };
    }
    const weapon = ship.weapons.find((w) => w.id === weaponId);
    if (!weapon || !canWeaponTarget(ship, weapon, target, this.activation)) {
      return { ok: false, rollEvents: [] };
    }

    this.phase = 'shoot';
    this.activation.hasFired = true;
    this.activation.firedWeapons.push(weapon.id);

    const res = resolveWeaponFire(ship, weapon, target, this.activation, this.ships, this.rng);
    for (const line of res.logLines) {
      this.addLog(line, 'combat');
    }
    this.lastRollEvents = res.rollEvents;

    this.checkAndApplyVictory(false);
    return { ok: true, rollEvents: res.rollEvents };
  }

  public endActivation(): ActionOutcome {
    const ship = this.getActiveShip();
    if (!ship || !this.activation || this.screen !== 'battle') {
      return { ok: false, rollEvents: [] };
    }

    while (
      this.activation.moved < this.activation.minMove &&
      canStepForward(ship.x, ship.y, ship.heading)
    ) {
      const next = stepPosition(ship.x, ship.y, ship.heading);
      ship.x = next.x;
      ship.y = next.y;
      this.activation.moved += 1;
      this.activation.distSinceLastTurn += 1;
      ship.moved = this.activation.moved;
    }

    ship.activated = true;
    this.addLog(
      `${ship.name} ends activation at (${ship.x.toFixed(1)}, ${ship.y.toFixed(1)}).`,
      'info',
    );
    this.activation = null;
    this.selectedShipId = null;

    const otherSide: Faction = this.activeSide === 'imperial' ? 'traitor' : 'imperial';
    const otherRem = this.getUnactivatedShips(otherSide);
    const sameRem = this.activeSide ? this.getUnactivatedShips(this.activeSide) : [];

    if (otherRem.length > 0) {
      this.activeSide = otherSide;
      this.phase = 'pick';
      return { ok: true, rollEvents: [] };
    }
    if (sameRem.length > 0) {
      this.phase = 'pick';
      return { ok: true, rollEvents: [] };
    }

    const endEvents = this.runEndPhase();
    this.lastRollEvents = endEvents;
    return { ok: true, rollEvents: endEvents };
  }

  private rollInitiative(): RollEvent[] {
    const events: RollEvent[] = [];
    let imp = 0;
    let tra = 0;
    while (imp === tra) {
      imp = this.rng.d6();
      tra = this.rng.d6();
      events.push({
        title: `Turn ${this.turn} Initiative`,
        dice: [
          { value: imp, label: 'Imp', success: imp > tra },
          { value: tra, label: 'Tra', success: tra > imp },
        ],
        summary:
          imp === tra ? `Tied ${imp}-${tra}, re-rolling.` : `Imperial ${imp} vs Traitor ${tra}.`,
      });
    }
    const winner: Faction = imp > tra ? 'imperial' : 'traitor';
    this.initiative = winner;
    this.activeSide = winner;
    this.addLog(
      `Turn ${this.turn} Initiative: Imperial ${imp} vs Traitor ${tra} — ${winner === 'imperial' ? 'Imperial' : 'Traitor'} acts first.`,
      'system',
    );
    return events;
  }

  private runEndPhase(): RollEvent[] {
    this.phase = 'end-phase';
    const rollEvents = resolveEndPhaseRolls(this.ships, this.rng, (text, kind) => {
      this.addLog(text, kind);
    });
    this.addLog(`End of Turn ${this.turn}: shields recharged, blast markers cleared.`, 'system');

    const turnLimitReached = this.turn >= FLEETS_DATA.turnLimit;
    if (this.checkAndApplyVictory(turnLimitReached)) {
      return rollEvents;
    }

    this.turn += 1;
    for (const ship of this.ships) {
      ship.activated = false;
      ship.moved = 0;
    }
    this.phase = 'pick';
    const initEvents = this.rollInitiative();
    return [...rollEvents, ...initEvents];
  }

  private checkAndApplyVictory(turnLimitReached: boolean): boolean {
    if (!this.playerFaction) return false;
    const outcome = evaluateVictory(this.ships, this.playerFaction, turnLimitReached);
    if (!outcome) return false;
    this.result = outcome;
    this.score = computeVictoryScores(this.ships);
    this.screen = 'result';
    this.activeSide = null;
    this.activation = null;
    this.selectedShipId = null;
    this.addLog(
      `Battle concluded: ${outcome.toUpperCase()} (Imperial ${this.score.imperial} pts — Traitor ${this.score.traitor} pts).`,
      'system',
    );
    return true;
  }

  private addLog(text: string, kind: LogEntry['kind']): void {
    this.logEntries.push({ turn: this.turn, text, kind });
  }

  public getSnapshot(busy: boolean, fast = false, targetId: string | null = null): VoidWarSnapshot {
    return buildSnapshot(
      {
        screen: this.screen,
        seed: this.seed,
        playerFaction: this.playerFaction,
        turn: this.turn,
        initiative: this.initiative,
        phase: this.phase,
        activeSide: this.activeSide,
        activation: this.activation,
        result: this.result,
        score: this.score,
        rolls: this.rng.rolls,
        ships: this.ships,
        logEntries: this.logEntries,
      },
      busy,
      fast,
      targetId,
    );
  }
}
