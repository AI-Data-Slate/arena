import { isCrippled } from './movement.ts';
import type { GameState, ShipSnapshot, VoidWarSnapshot } from './types.ts';

export function buildSnapshot(state: GameState, rolling: boolean): VoidWarSnapshot {
  const ships: ShipSnapshot[] = state.ships.map((s) => ({
    id: s.id,
    classId: s.classId,
    faction: s.faction,
    x: s.x,
    y: s.y,
    heading: s.heading,
    hits: s.hits,
    maxHits: s.maxHits,
    blastMarkers: s.blastMarkers,
    crippled: isCrippled(s),
    destroyed: s.destroyed,
    activated: s.activated,
    moved: state.activeShipId === s.id ? s.moved : 0,
    criticals: [...s.criticals],
  }));

  return {
    version: 1,
    seed: state.seed,
    screen: state.screen,
    playerFaction: state.playerFaction,
    aiFaction: state.aiFaction,
    turn: state.turn,
    initiative: state.initiative,
    activeSide: state.activeSide,
    activeShipId: state.activeShipId,
    phase: state.phase,
    targetId: state.targetId,
    busy: state.busy || rolling,
    ships,
    rolls: state.rolls,
    log: [...state.log],
    result: state.result,
    score: state.score ? { ...state.score } : null,
  };
}
