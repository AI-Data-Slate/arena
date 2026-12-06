export type Faction = 'imperial' | 'traitor';
export type UnitKind = 'capital' | 'squadron';
export type Arc = 'prow' | 'port' | 'starboard' | 'aft';
export type Aspect = 'closing' | 'abeam' | 'away';
export type WeaponType = 'battery' | 'lance';
export type SpecialOrder =
  'all_ahead_full' | 'come_to_new_heading' | 'lock_on' | 'brace_for_impact';

export type CriticalKind = 'fire' | 'engines' | 'weapons' | 'bridge' | 'hull-breach';

export type Screen = 'select' | 'battle' | 'result';
export type Phase = 'pick' | 'move' | 'shoot' | 'end-phase';
export type BattleResult = 'victory' | 'defeat' | 'draw' | null;

export interface ArmourProfile {
  prow: number;
  flank: number;
  aft: number;
}

export interface WeaponDef {
  id: string;
  name: string;
  type: WeaponType;
  strength: number;
  range: number;
  arcs: Arc[];
}

export interface ShipClassDef {
  id: string;
  name: string;
  faction: Faction;
  kind: UnitKind;
  points: number;
  hits: number;
  speed: number;
  turns: number;
  turnDistance: number;
  shields: number;
  armour: ArmourProfile;
  leadership: number;
  weapons: WeaponDef[];
}

export interface FleetUnitSpawn {
  id: string;
  name: string;
  classId: string;
  x: number;
  y: number;
  heading: number;
}

export interface FleetDef {
  faction: Faction;
  name: string;
  flagship: string;
  units: FleetUnitSpawn[];
}

export interface FleetsJson {
  version: string;
  license: string;
  board: { width: number; height: number };
  turnLimit: number;
  classes: ShipClassDef[];
  fleets: FleetDef[];
}

export interface ShipState {
  id: string;
  name: string;
  classId: string;
  className: string;
  faction: Faction;
  kind: UnitKind;
  points: number;
  isFlagship: boolean;
  x: number;
  y: number;
  heading: number;
  hits: number;
  maxHits: number;
  baseSpeed: number;
  baseTurns: number;
  baseTurnDistance: number;
  shields: number;
  blastMarkers: number;
  armour: ArmourProfile;
  baseLeadership: number;
  weapons: WeaponDef[];
  disabledWeapons: string[];
  fires: number;
  engineCrits: number;
  bridgeCrits: number;
  weaponCrits: number;
  hullBreaches: number;
  moved: number;
  activated: boolean;
  destroyed: boolean;
  isHulk: boolean;
  braced: boolean;
}

export interface ActivationState {
  shipId: string;
  orderAttempted: boolean;
  activeOrder: SpecialOrder | null;
  speedBonus: number;
  minMove: number;
  maxMove: number;
  maxTurns: number;
  turnDistance: number;
  moved: number;
  turnsMade: number;
  distSinceLastTurn: number;
  hasFired: boolean;
  firedWeapons: string[];
  hitBoardEdge: boolean;
}

export interface DieResult {
  value: number;
  label?: string;
  success?: boolean;
  rerolled?: boolean;
}

export interface RollEvent {
  title: string;
  dice: DieResult[];
  summary: string;
}

export interface LogEntry {
  turn: number;
  text: string;
  kind: 'info' | 'order' | 'combat' | 'damage' | 'system';
}

export interface ShipSnapshot {
  id: string;
  classId: string;
  faction: Faction;
  x: number;
  y: number;
  heading: number;
  hits: number;
  maxHits: number;
  shields: number;
  blastMarkers: number;
  crippled: boolean;
  destroyed: boolean;
  activated: boolean;
  moved: number;
  criticals: CriticalKind[];
}

export interface VoidWarSnapshot {
  version: 1;
  screen: Screen;
  seed: string;
  fast: boolean;
  playerFaction: Faction | null;
  aiFaction: Faction | null;
  turn: number;
  initiative: Faction | null;
  phase: Phase | null;
  activeSide: Faction | null;
  activeShipId: string | null;
  targetId: string | null;
  busy: boolean;
  result: BattleResult;
  score: { imperial: number; traitor: number } | null;
  rolls: number;
  ships: ShipSnapshot[];
  log: string[];
}
