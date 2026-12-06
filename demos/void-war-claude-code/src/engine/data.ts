// Fleet data, imported unchanged from rules/fleets.json (bundled at build time).
import raw from '../../../../rules/fleets.json';
import type { Arc, ClassDef, Faction, FleetDef, FleetsData, WeaponDef } from './types';

const ARCS: readonly string[] = ['prow', 'starboard', 'aft', 'port'];

function checkWeapon(w: WeaponDef): WeaponDef {
  for (const a of w.arcs) if (!ARCS.includes(a)) throw new Error(`bad arc ${a} on ${w.id}`);
  return w;
}

/** The JSON import is typed loosely (strings for enums); narrow it once with checks. */
function load(): FleetsData {
  const data = raw as unknown as FleetsData;
  for (const c of data.classes) c.weapons.forEach(checkWeapon);
  return data;
}

export const FLEETS: FleetsData = load();
export const BOARD_W = FLEETS.board.width;
export const BOARD_H = FLEETS.board.height;
export const TURN_LIMIT = FLEETS.turnLimit;

const classMap = new Map<string, ClassDef>(FLEETS.classes.map((c) => [c.id, c]));

export function classOf(classId: string): ClassDef {
  const c = classMap.get(classId);
  if (!c) throw new Error(`unknown class ${classId}`);
  return c;
}

export function fleetOf(faction: Faction): FleetDef {
  const f = FLEETS.fleets.find((x) => x.faction === faction);
  if (!f) throw new Error(`no fleet for ${faction}`);
  return f;
}

export function isArc(s: string): s is Arc {
  return ARCS.includes(s);
}
