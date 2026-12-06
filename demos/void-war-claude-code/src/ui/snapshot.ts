// window.__voidwar: a fresh read-only copy of the game state on every read (CONTRACT 3).
import { isCrippled } from '../engine/stats';
import type { Faction, GameState } from '../engine/types';

export interface ShipSnapshot {
  id: string;
  classId: string;
  faction: Faction;
  x: number;
  y: number;
  heading: number;
  hits: number;
  maxHits: number;
  blastMarkers: number;
  crippled: boolean;
  destroyed: boolean;
  activated: boolean;
  moved: number;
  criticals: string[];
}

export interface VoidWarSnapshot {
  version: 1;
  seed: string;
  screen: 'select' | 'battle' | 'result';
  playerFaction: Faction | null;
  aiFaction: Faction | null;
  turn: number;
  initiative: Faction | null;
  activeSide: Faction | null;
  activeShipId: string | null;
  phase: 'pick' | 'move' | 'shoot' | 'end-phase' | null;
  targetId: string | null;
  busy: boolean;
  ships: ShipSnapshot[];
  rolls: number;
  log: string[];
  result: 'victory' | 'defeat' | 'draw' | null;
  score: { imperial: number; traitor: number } | null;
}

export interface SnapshotSource {
  seed: string;
  screen: 'select' | 'battle' | 'result';
  player: Faction | null;
  state: GameState | null;
  busy: boolean;
  targetId: string | null;
}

export function playerResult(s: GameState, player: Faction): 'victory' | 'defeat' | 'draw' | null {
  if (!s.result) return null;
  if (s.result === 'draw') return 'draw';
  return s.result === player ? 'victory' : 'defeat';
}

export function buildSnapshot(src: SnapshotSource): VoidWarSnapshot {
  const s = src.state;
  const inBattle = src.screen !== 'select' && s !== null && src.player !== null;
  const ai: Faction | null = src.player
    ? src.player === 'imperial'
      ? 'traitor'
      : 'imperial'
    : null;
  const ships: ShipSnapshot[] = (s?.ships ?? []).map((sh) => ({
    id: sh.id,
    classId: sh.classId,
    faction: sh.faction,
    x: sh.x,
    y: sh.y,
    heading: sh.heading,
    hits: sh.hits,
    maxHits: sh.maxHits,
    blastMarkers: sh.blastMarkers,
    crippled: isCrippled(sh),
    destroyed: sh.destroyed,
    activated: sh.activated,
    moved: s?.activation?.shipId === sh.id ? s.activation.moved : 0,
    criticals: sh.criticals.map((c) => c.kind),
  }));
  const over = src.screen === 'result' || (s?.result ?? null) !== null;
  return {
    version: 1,
    seed: src.seed,
    screen: src.screen,
    playerFaction: inBattle ? src.player : null,
    aiFaction: inBattle ? ai : null,
    turn: inBattle && s ? s.turn : 0,
    initiative: inBattle && s ? s.initiative : null,
    activeSide: inBattle && s && !over ? s.activeSide : null,
    activeShipId: inBattle && s ? (s.activation?.shipId ?? null) : null,
    phase: src.screen === 'battle' && s ? s.phase : null,
    targetId: src.targetId,
    busy: src.busy,
    ships,
    rolls: s?.rolls ?? 0,
    log: (s?.log ?? []).map((l) => l.text),
    result: inBattle && s && src.player ? playerResult(s, src.player) : null,
    score: s?.score ?? null,
  };
}
