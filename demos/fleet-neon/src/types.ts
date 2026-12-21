export type FactionId = 'solaris' | 'veylan';

export type ShipClassId =
  | 'aurelia'
  | 'helios'
  | 'aegis'
  | 'cavalier'
  | 'nightveil'
  | 'scythe'
  | 'wraith'
  | 'fang';

export type WeaponArc = 'prow' | 'port' | 'starboard' | 'all';

export type WeaponKind = 'battery' | 'lance' | 'torpedo' | 'bomber';

export type CommandOrder = 'standard' | 'ahead' | 'hard_turn' | 'lock_on' | 'brace';

export type ScreenName = 'title' | 'battle' | 'result';

export type TurnSubPhase = 'select_ship' | 'plot_move' | 'moving' | 'fire_weapons' | 'animating';

export type CriticalEffectId = 'thrusters' | 'fire' | 'shields' | 'weapons' | 'magazine';

export interface Vec2 {
  x: number;
  y: number;
}

export interface WeaponSpec {
  id: string;
  name: string;
  kind: WeaponKind;
  arc: WeaponArc;
  dice: number;
  range: number;
  halfAngleDeg: number; // Half-width of arc cone
  ap?: boolean; // Armor piercing (ignores range/cover penalties; 6s deal 2 damage)
  cooldownTurns?: number; // For torpedoes & bombers
}

export interface ShipClassSpec {
  id: ShipClassId;
  faction: FactionId;
  name: string;
  role: string;
  size: 'capital' | 'cruiser' | 'escort';
  points: number;
  maxHull: number;
  maxShields: number;
  minSpeed: number;
  maxSpeed: number;
  maxTurnDeg: number;
  pdFlak: number; // Point defense rating against ordnance
  radius: number; // Tabletop base & collision radius
  length: number; // Visual length
  beam: number; // Visual width
  weapons: WeaponSpec[];
  blurb: string;
}

export interface CriticalStatus {
  id: CriticalEffectId;
  label: string;
  turnsLeft: number;
}

export interface Ship {
  id: string;
  name: string;
  classId: ShipClassId;
  faction: FactionId;
  owner: 'player' | 'ai';
  x: number;
  y: number;
  angle: number; // radians
  hull: number;
  maxHull: number;
  shields: number;
  maxShields: number;
  activated: boolean;
  destroyed: boolean;
  braced: boolean; // Active 4+ hull save until next activation
  order: CommandOrder;
  firedWeaponIds: string[];
  cooldowns: Record<string, number>;
  crits: CriticalStatus[];
  kills: number;
  damageDealt: number;
  /** Visual animation state (not part of deterministic sim) */
  flashTimer: number;
  shieldFlashTimer: number;
  shieldHitAngle: number;
  engineGlow: number;
}

export interface OrdnanceToken {
  id: string;
  kind: 'torpedo' | 'bomber';
  faction: FactionId;
  owner: 'player' | 'ai';
  sourceShipId: string;
  targetShipId: string | null; // Bombers track a target; torpedoes travel straight
  x: number;
  y: number;
  angle: number;
  speed: number;
  dice: number;
  turnsLeft: number;
  alive: boolean;
  trail: Vec2[];
}

export interface PlanetFeature {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  gravityRadius: number;
  ringed: boolean;
  palette: [string, string, string];
}

export interface AsteroidField {
  id: string;
  x: number;
  y: number;
  radius: number;
  rocks: { ox: number; oy: number; r: number; rot: number; sides: number }[];
}

export interface NebulaCloud {
  id: string;
  x: number;
  y: number;
  radius: number;
  hue: 'violet' | 'teal';
}

export interface RelayBeacon {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  controller: FactionId | null;
  vpPerTurn: number;
}

export interface ScenarioSpec {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  targetVp: number;
  maxTurns: number;
  planets: PlanetFeature[];
  asteroids: AsteroidField[];
  nebulae: NebulaCloud[];
  beacons: Omit<RelayBeacon, 'controller'>[];
  solarisSpawns: { x: number; y: number; angleDeg: number }[];
  veylanSpawns: { x: number; y: number; angleDeg: number }[];
}

export interface DieOutcome {
  value: number;
  hit: boolean;
  crit: boolean;
  saved?: boolean;
}

export interface FiringOdds {
  weapon: WeaponSpec;
  targetId: string;
  distance: number;
  inArc: boolean;
  inRange: boolean;
  blockedByPlanet: boolean;
  hasCover: boolean;
  rangeBand: 'close' | 'standard' | 'long';
  diceCount: number;
  targetNumber: number; // e.g., 3, 4, 5, 6
  expectedHits: number;
  shieldBreakChance: number;
  killChance: number;
  modifiers: string[];
}

export interface DiceRollEvent {
  id: number;
  title: string;
  subtitle: string;
  faction: FactionId;
  targetNumber: number;
  dice: DieOutcome[];
  totalShieldDmg: number;
  totalHullDmg: number;
  critsTriggered: string[];
  destroyed: boolean;
  timestamp: number;
  attackerId?: string;
  targetId?: string;
  weaponId?: string;
  rerolled?: boolean;
}

export interface CombatLogEntry {
  id: number;
  turn: number;
  faction?: FactionId;
  text: string;
  highlight?: 'crit' | 'kill' | 'objective' | 'order';
}

export interface ManoeuvrePath {
  startX: number;
  startY: number;
  startAngle: number;
  ctrlX: number;
  ctrlY: number;
  endX: number;
  endY: number;
  endAngle: number;
  distance: number;
  points: Vec2[];
  hitsPlanet: boolean;
  hitsAsteroid: boolean;
  inGravityWell: boolean;
  inNebula: boolean;
  outOfBounds: boolean;
}

export interface BattleStats {
  solarisVp: number;
  veylanVp: number;
  solarisDamage: number;
  veylanDamage: number;
  solarisKills: number;
  veylanKills: number;
  solarisCrits: number;
  veylanCrits: number;
  totalDiceRolled: number;
}

export interface BattleState {
  scenarioId: string;
  scenario: ScenarioSpec;
  playerFaction: FactionId;
  aiFaction: FactionId;
  attractMode: boolean;
  turn: number;
  maxTurns: number;
  activeFaction: FactionId;
  subPhase: TurnSubPhase;
  selectedShipId: string | null;
  pendingOrder: CommandOrder;
  ships: Ship[];
  ordnance: OrdnanceToken[];
  beacons: RelayBeacon[];
  stats: BattleStats;
  log: CombatLogEntry[];
  lastRoll: DiceRollEvent | null;
  over: boolean;
  winner: FactionId | 'draw' | null;
  winReason: string;
  playerSeals: number;
  nextEntityId: number;
}

export interface FleetPreset {
  id: string;
  name: string;
  tagline: string;
  ships: ShipClassId[];
}
