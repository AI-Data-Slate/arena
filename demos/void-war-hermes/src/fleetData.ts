import rawFleets from '../../../rules/fleets.json';
import type { Faction, FleetDef, FleetsJson, ShipClassDef } from './types.ts';

export const FLEETS_DATA: FleetsJson = rawFleets as unknown as FleetsJson;

const classMap = new Map<string, ShipClassDef>(FLEETS_DATA.classes.map((c) => [c.id, c]));
const fleetMap = new Map<Faction, FleetDef>(FLEETS_DATA.fleets.map((f) => [f.faction, f]));

export function getShipClass(classId: string): ShipClassDef {
  const found = classMap.get(classId);
  if (!found) {
    throw new Error(`Unknown ship class: ${classId}`);
  }
  return found;
}

export function getFleet(faction: Faction): FleetDef {
  const found = fleetMap.get(faction);
  if (!found) {
    throw new Error(`Unknown fleet faction: ${faction}`);
  }
  return found;
}
