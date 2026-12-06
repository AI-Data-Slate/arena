import rawFleets from '../../../rules/fleets.json';
import type { FleetDef, FleetsData, ShipClassDef } from './types.ts';

export const FLEETS_DATA: FleetsData = rawFleets as FleetsData;

const CLASS_MAP = new Map<string, ShipClassDef>(FLEETS_DATA.classes.map((c) => [c.id, c]));

export function getShipClass(classId: string): ShipClassDef {
  const found = CLASS_MAP.get(classId);
  if (!found) {
    throw new Error(`Unknown ship class: ${classId}`);
  }
  return found;
}

export function getFleetDef(faction: 'imperial' | 'traitor'): FleetDef {
  const fleet = FLEETS_DATA.fleets.find((f) => f.faction === faction);
  if (!fleet) {
    throw new Error(`Missing fleet definition for faction: ${faction}`);
  }
  return fleet;
}
