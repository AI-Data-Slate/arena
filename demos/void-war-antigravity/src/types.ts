export type Faction = 'imperial' | 'traitor';
export type UnitKind = 'capital' | 'squadron';
export type ShipClassCategory = 'escort' | 'cruiser' | 'battleship';
export type Arc = 'prow' | 'port' | 'starboard' | 'aft';
export type Heading = 0 | 45 | 90 | 135 | 180 | 225 | 270 | 315;
export type Aspect = 'abeam' | 'closing' | 'away';
export type CriticalType = 'fire' | 'engines' | 'weapons' | 'bridge' | 'hull-breach';
export type OrderType = 'all-ahead-full' | 'come-to-new-heading' | 'lock-on' | 'brace';
export type WeaponType = 'battery' | 'lance';
export type ScreenMode = 'select' | 'battle' | 'result';
export type BattlePhase = 'pick' | 'move' | 'shoot' | 'end-phase';
export type BattleResult = 'victory' | 'defeat' | 'draw';

export interface WeaponDef {
  id: string;
  name: string;
  type: WeaponType;
  strength: number;
  range: number;
  arcs: Arc[];
}

export interface ArmourDef {
  prow: number;
  flank: number;
  aft: number;
}

export interface ShipClassDef {
  id: string;
  name: string;
  faction: Faction;
  kind: UnitKind;
  class: ShipClassCategory;
  points: number;
  hits: number;
  speed: number;
  turns: number;
  turnDistance: number;
  shields: number;
  armour: ArmourDef;
  leadership: number;
  weapons: WeaponDef[];
}

export interface UnitDeployDef {
  id: string;
  classId: string;
  name: string;
  x: number;
  y: number;
  heading: Heading;
}

export interface FleetDef {
  faction: Faction;
  name: string;
  flagship: string;
  units: UnitDeployDef[];
}

export interface FleetsData {
  version: string;
  license: string;
  board: { width: number; height: number };
  turnLimit: number;
  classes: ShipClassDef[];
  fleets: FleetDef[];
}

export interface ShipState {
  id: string;
  classId: string;
  name: string;
  faction: Faction;
  kind: UnitKind;
  shipClass: ShipClassCategory;
  isFlagship: boolean;
  points: number;
  x: number;
  y: number;
  heading: Heading;
  hits: number;
  maxHits: number;
  blastMarkers: number;
  destroyed: boolean;
  hulk: boolean;
  activated: boolean;
  moved: number;
  movedSinceTurn: number;
  turnsMade: number;
  orderAttempted: boolean;
  activeOrder: OrderType | null;
  speedBonus: number;
  speedBeforeBonus: number | null;
  braced: boolean;
  firedWeapons: number[];
  disabledWeapons: number[];
  criticals: CriticalType[];
}

export interface GameState {
  seed: string;
  boardWidth: number;
  boardHeight: number;
  turnLimit: number;
  screen: ScreenMode;
  playerFaction: Faction | null;
  aiFaction: Faction | null;
  turn: number;
  initiative: Faction | null;
  activeSide: Faction | null;
  activeShipId: string | null;
  phase: BattlePhase | null;
  targetId: string | null;
  busy: boolean;
  ships: ShipState[];
  rolls: number;
  log: string[];
  result: BattleResult | null;
  endReason: string | null;
  score: { imperial: number; traitor: number } | null;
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
  screen: ScreenMode;
  playerFaction: Faction | null;
  aiFaction: Faction | null;
  turn: number;
  initiative: Faction | null;
  activeSide: Faction | null;
  activeShipId: string | null;
  phase: BattlePhase | null;
  targetId: string | null;
  busy: boolean;
  ships: ShipSnapshot[];
  rolls: number;
  log: string[];
  result: BattleResult | null;
  score: { imperial: number; traitor: number } | null;
}

export interface ShotPreview {
  weaponIndex: number;
  weapon: WeaponDef;
  distance: number;
  longRange: boolean;
  aspect: Aspect;
  armour: number;
  firepower: number;
  column: number | null;
  diceCount: number;
  hitTarget: number;
  rerollMisses: boolean;
}
