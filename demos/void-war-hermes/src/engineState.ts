import { destroyShip, getShipCriticals, isCrippled } from './combat.ts';
import { getFleet, getShipClass } from './fleetData.ts';
import type { SeededRng } from './rng.ts';
import type {
  ActivationState,
  BattleResult,
  DieResult,
  Faction,
  LogEntry,
  Phase,
  RollEvent,
  Screen,
  ShipSnapshot,
  ShipState,
  VoidWarSnapshot,
} from './types.ts';

export function spawnFleet(faction: Faction): ShipState[] {
  const fleet = getFleet(faction);
  return fleet.units.map((u) => {
    const cls = getShipClass(u.classId);
    return {
      id: u.id,
      name: u.name,
      classId: cls.id,
      className: cls.name,
      faction,
      kind: cls.kind,
      points: cls.points,
      isFlagship: u.id === fleet.flagship,
      x: u.x,
      y: u.y,
      heading: u.heading,
      hits: cls.hits,
      maxHits: cls.hits,
      baseSpeed: cls.speed,
      baseTurns: cls.turns,
      baseTurnDistance: cls.turnDistance,
      shields: cls.shields,
      blastMarkers: 0,
      armour: { ...cls.armour },
      baseLeadership: cls.leadership,
      weapons: cls.weapons.map((w) => ({ ...w, arcs: [...w.arcs] })),
      disabledWeapons: [],
      fires: 0,
      engineCrits: 0,
      bridgeCrits: 0,
      weaponCrits: 0,
      hullBreaches: 0,
      moved: 0,
      activated: false,
      destroyed: false,
      isHulk: false,
      braced: false,
    };
  });
}

export function resolveEndPhaseRolls(
  ships: ShipState[],
  rng: SeededRng,
  addLog: (text: string, kind: LogEntry['kind']) => void,
): RollEvent[] {
  const rollEvents: RollEvent[] = [];
  const logLines: string[] = [];
  const ordered = [
    ...ships.filter((s) => s.faction === 'imperial'),
    ...ships.filter((s) => s.faction === 'traitor'),
  ];

  // 1. Fires
  for (const ship of ordered) {
    if (ship.destroyed || ship.fires === 0) continue;
    const fireDice: DieResult[] = [];
    let remainingFires = ship.fires;
    const count = ship.fires;
    for (let i = 0; i < count; i++) {
      if (ship.destroyed) break;
      const d = rng.d6();
      if (d >= 4) {
        remainingFires -= 1;
        fireDice.push({ value: d, label: 'Out', success: true });
        addLog(`${ship.name} extinguishes fire (rolled ${d}).`, 'damage');
      } else {
        fireDice.push({ value: d, label: 'Burn', success: false });
        ship.hits = Math.max(0, ship.hits - 1);
        addLog(`${ship.name} burns for 1 hull hit (rolled ${d}).`, 'damage');
        if (ship.hits === 0) {
          destroyShip(ship, ships, rng, logLines, rollEvents);
        }
      }
    }
    ship.fires = Math.max(0, remainingFires);
    if (fireDice.length > 0) {
      rollEvents.push({
        title: `${ship.name}: Fire Control (4+)`,
        dice: fireDice,
        summary: `${ship.fires} fire(s) remaining.`,
      });
    }
  }
  for (const l of logLines) addLog(l, 'damage');

  // 2. Repairs
  for (const ship of ordered) {
    if (ship.destroyed) continue;
    const repairDice: DieResult[] = [];
    const tryRepair = (count: number, label: string, onFix: () => void): void => {
      for (let i = 0; i < count; i++) {
        const d = rng.d6();
        const fixed = d === 6;
        repairDice.push({ value: d, label, success: fixed });
        if (fixed) {
          onFix();
          addLog(`${ship.name} repairs ${label} critical (rolled 6).`, 'info');
        }
      }
    };
    tryRepair(ship.engineCrits, 'Engines', () => {
      ship.engineCrits = Math.max(0, ship.engineCrits - 1);
    });
    tryRepair(ship.weaponCrits, 'Weapons', () => {
      ship.weaponCrits = Math.max(0, ship.weaponCrits - 1);
      ship.disabledWeapons.pop();
    });
    tryRepair(ship.bridgeCrits, 'Bridge', () => {
      ship.bridgeCrits = Math.max(0, ship.bridgeCrits - 1);
    });
    if (repairDice.length > 0) {
      rollEvents.push({
        title: `${ship.name}: Damage Control (6)`,
        dice: repairDice,
        summary: `${repairDice.filter((d) => d.success).length} system(s) repaired.`,
      });
    }
  }

  // 3. Clear blast markers
  for (const ship of ships) {
    ship.blastMarkers = 0;
  }

  return rollEvents;
}

export interface SnapshotSource {
  screen: Screen;
  seed: string;
  playerFaction: Faction | null;
  turn: number;
  initiative: Faction | null;
  phase: Phase;
  activeSide: Faction | null;
  activation: ActivationState | null;
  result: BattleResult;
  score: { imperial: number; traitor: number } | null;
  rolls: number;
  ships: ShipState[];
  logEntries: LogEntry[];
}

export function buildSnapshot(
  src: SnapshotSource,
  busy: boolean,
  fast: boolean,
  targetId: string | null,
): VoidWarSnapshot {
  const ships: ShipSnapshot[] = src.ships.map((s) => ({
    id: s.id,
    classId: s.classId,
    faction: s.faction,
    x: Number(s.x.toFixed(3)),
    y: Number(s.y.toFixed(3)),
    heading: s.heading,
    hits: s.hits,
    maxHits: s.maxHits,
    shields: s.shields,
    blastMarkers: s.blastMarkers,
    crippled: isCrippled(s),
    destroyed: s.destroyed,
    activated: s.activated,
    moved: src.activation && src.activation.shipId === s.id ? src.activation.moved : 0,
    criticals: getShipCriticals(s),
  }));

  const aiFaction: Faction | null =
    src.playerFaction === null ? null : src.playerFaction === 'imperial' ? 'traitor' : 'imperial';

  return {
    version: 1,
    screen: src.screen,
    seed: src.seed,
    fast,
    playerFaction: src.playerFaction,
    aiFaction,
    turn: src.screen === 'select' ? 0 : src.turn,
    initiative: src.screen === 'select' ? null : src.initiative,
    phase: src.screen === 'battle' ? src.phase : null,
    activeSide: src.screen === 'battle' && src.phase !== 'end-phase' ? src.activeSide : null,
    activeShipId: src.screen === 'battle' && src.activation ? src.activation.shipId : null,
    targetId: src.screen === 'battle' && src.activation ? targetId : null,
    busy,
    result: src.result,
    score: src.score ? { ...src.score } : null,
    rolls: src.rolls,
    ships,
    log: src.logEntries.map((e) => `[T${e.turn}] ${e.text}`),
  };
}
