// Core types of the Void War rules engine. No DOM, no rendering concerns.

export type Faction = 'imperial' | 'traitor';
export type Arc = 'prow' | 'starboard' | 'aft' | 'port';
export type Aspect = 'abeam' | 'closing' | 'away';
export type WeaponType = 'battery' | 'lance';
export type UnitKind = 'capital' | 'squadron';
export type OrderKind = 'all-ahead-full' | 'come-to-new-heading' | 'lock-on' | 'brace';
export type CriticalKind = 'fire' | 'engines' | 'weapons' | 'bridge' | 'hull-breach';
export type Phase = 'pick' | 'move' | 'shoot' | 'end-phase';
export type Result = 'imperial' | 'traitor' | 'draw';

export interface WeaponDef {
  id: string;
  name: string;
  type: WeaponType;
  strength: number;
  range: number;
  arcs: Arc[];
}

export interface ClassDef {
  id: string;
  name: string;
  faction: Faction;
  kind: UnitKind;
  class: string;
  points: number;
  hits: number;
  speed: number;
  turns: number;
  turnDistance: number;
  shields: number;
  armour: { prow: number; flank: number; aft: number };
  leadership: number;
  weapons: WeaponDef[];
}

export interface UnitDef {
  id: string;
  classId: string;
  name: string;
  x: number;
  y: number;
  heading: number;
}

export interface FleetDef {
  faction: Faction;
  name: string;
  flagship: string;
  units: UnitDef[];
}

export interface FleetsData {
  board: { width: number; height: number };
  turnLimit: number;
  classes: ClassDef[];
  fleets: FleetDef[];
}

export interface Critical {
  kind: CriticalKind;
  /** For a Weapons critical: the weapon it disabled. */
  weaponId?: string;
}

export interface Ship {
  id: string;
  classId: string;
  name: string;
  faction: Faction;
  x: number;
  y: number;
  heading: number;
  hits: number;
  maxHits: number;
  blastMarkers: number;
  destroyed: boolean;
  /** How it was destroyed: removed squadron, drifting hulk or exploded capital. */
  fate: 'removed' | 'hulk' | 'exploded' | null;
  activated: boolean;
  braced: boolean;
  criticals: Critical[];
}

export interface Activation {
  shipId: string;
  moved: number;
  /** Straight units moved since the start of the activation or the last turn. */
  sinceTurn: number;
  turnsMade: number;
  orderAttempted: boolean;
  order: OrderKind | null;
  /** All Ahead Full bonus rolled on success. */
  speedBonus: number;
  fired: boolean;
  firedWeapons: string[];
}

export interface LogLine {
  text: string;
  tone: 'turn' | 'info' | 'roll' | 'hit' | 'shield' | 'crit' | 'kill' | 'order' | 'end';
}

export interface GameState {
  seed: string;
  rng: number;
  rolls: number;
  turn: number;
  initiative: Faction | null;
  activeSide: Faction | null;
  phase: Phase;
  activation: Activation | null;
  ships: Ship[];
  log: LogLine[];
  result: Result | null;
  resultReason: string | null;
  score: { imperial: number; traitor: number } | null;
  /** Test hook: if non-empty, dice are taken from here instead of the RNG (unit tests only). */
  scripted?: number[];
}

export type RollKind =
  | 'initiative'
  | 'order'
  | 'speed'
  | 'battery'
  | 'lance'
  | 'reroll'
  | 'critical'
  | 'brace'
  | 'fire'
  | 'repair'
  | 'destruction';

/** A ship's visible state at the moment an event happened (for progressive playback). */
export interface ViewFrame {
  ships: Ship[];
  turn: number;
  logLen: number;
}

export type GameEvent = ViewFrame &
  (
    | {
        type: 'roll';
        kind: RollKind;
        label: string;
        dice: number[];
        /** Per-die success flags (for colouring), same length as dice. */
        success?: boolean[];
        shipId?: string;
      }
    | { type: 'move'; shipId: string }
    | { type: 'attack'; shooterId: string; targetId: string; weapon: WeaponType }
    | { type: 'hit'; shipId: string; absorbed: boolean; crit: boolean }
    | { type: 'destroyed'; shipId: string; fate: 'removed' | 'hulk' | 'exploded' }
    | { type: 'turn' }
    | { type: 'log' }
  );

export const OTHER: Record<Faction, Faction> = { imperial: 'traitor', traitor: 'imperial' };
