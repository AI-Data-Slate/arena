import type {
  CommandOrder,
  CriticalEffectId,
  FactionId,
  FleetPreset,
  ScenarioSpec,
  ShipClassId,
  ShipClassSpec,
} from './types';

export const WORLD_W = 1680;
export const WORLD_H = 920;
export const CLOSE_RANGE = 285;
export const LONG_RANGE = 540;
export const FLEET_POINT_LIMIT = 1000;

export const FACTIONS: Record<
  FactionId,
  {
    id: FactionId;
    name: string;
    shortName: string;
    motto: string;
    doctrine: string;
    primary: string;
    secondary: string;
    accent: string;
    glow: string;
    shieldColor: string;
  }
> = {
  solaris: {
    id: 'solaris',
    name: 'Solaris Compact',
    shortName: 'SOLARIS',
    motto: 'Hold the Line, Break the Horizon',
    doctrine: 'Heavy broadside batteries, thick armor plating, and resilient regenerating shields.',
    primary: '#e5d4a6',
    secondary: '#9c7d3c',
    accent: '#38d9c0',
    glow: '#fbbf24',
    shieldColor: 'rgba(56, 217, 192, 0.72)',
  },
  veylan: {
    id: 'veylan',
    name: 'Veylan Corsairs',
    shortName: 'VEYLAN',
    motto: 'Strike from the Shadow of Suns',
    doctrine: 'High speed, tight turning arcs, armor-piercing prow lances, and heavy torpedo salvos.',
    primary: '#d44b7a',
    secondary: '#622854',
    accent: '#f472b6',
    glow: '#c084fc',
    shieldColor: 'rgba(192, 132, 252, 0.72)',
  },
};

export const ORDERS: Record<
  CommandOrder,
  {
    id: CommandOrder;
    key: string;
    name: string;
    short: string;
    summary: string;
    speedMult: number;
    minSpeedMult: number;
    turnMult: number;
    toHitMod: number;
    diceMod: number;
    ignoreCover: boolean;
    canFire: boolean;
  }
> = {
  standard: {
    id: 'standard',
    key: '1',
    name: 'Standard Cruise',
    short: 'STANDARD',
    summary: 'Balanced thrust & full weapons. Shields +1 at end of turn.',
    speedMult: 1.0,
    minSpeedMult: 1.0,
    turnMult: 1.0,
    toHitMod: 0,
    diceMod: 0,
    ignoreCover: false,
    canFire: true,
  },
  ahead: {
    id: 'ahead',
    key: '2',
    name: 'All Ahead Full',
    short: 'AHEAD FULL',
    summary: '+45% max speed, narrower turn ×0.55, gunnery +1 target number.',
    speedMult: 1.45,
    minSpeedMult: 1.25,
    turnMult: 0.55,
    toHitMod: 1,
    diceMod: 0,
    ignoreCover: false,
    canFire: true,
  },
  hard_turn: {
    id: 'hard_turn',
    key: '3',
    name: 'Burn Thrusters',
    short: 'HARD TURN',
    summary: '×1.65 turn arc to whip broadsides around; −28% speed, −1 battery die.',
    speedMult: 0.72,
    minSpeedMult: 0.75,
    turnMult: 1.65,
    toHitMod: 0,
    diceMod: -1,
    ignoreCover: false,
    canFire: true,
  },
  lock_on: {
    id: 'lock_on',
    key: '4',
    name: 'Lock On Targets',
    short: 'LOCK ON',
    summary: '−1 target number (e.g. 4+→3+) & ignores cover; −30% speed & turn.',
    speedMult: 0.7,
    minSpeedMult: 0.75,
    turnMult: 0.65,
    toHitMod: -1,
    diceMod: 0,
    ignoreCover: true,
    canFire: true,
  },
  brace: {
    id: 'brace',
    key: '5',
    name: 'Brace for Impact',
    short: 'BRACE',
    summary: 'No firing this turn. +2 Shields now & 4+ armor save vs incoming hull hits.',
    speedMult: 0.85,
    minSpeedMult: 0.85,
    turnMult: 0.85,
    toHitMod: 0,
    diceMod: 0,
    ignoreCover: false,
    canFire: false,
  },
};

export const SHIP_CLASSES: Record<ShipClassId, ShipClassSpec> = {
  // === SOLARIS COMPACT ===
  aurelia: {
    id: 'aurelia',
    faction: 'solaris',
    name: 'Aurelia Dreadnought',
    role: 'Flagship Brawler',
    size: 'capital',
    points: 320,
    maxHull: 14,
    maxShields: 4,
    minSpeed: 72,
    maxSpeed: 162,
    maxTurnDeg: 38,
    pdFlak: 2,
    radius: 38,
    length: 88,
    beam: 35,
    blurb: 'Ironclad anchor of the battleline with twin heavy broadsides and a siege prow lance.',
    weapons: [
      {
        id: 'prow_lance',
        name: 'Solar Siege Lance',
        kind: 'lance',
        arc: 'prow',
        dice: 3,
        range: 660,
        halfAngleDeg: 22,
        ap: true,
      },
      {
        id: 'port_bat',
        name: 'Port Broadside',
        kind: 'battery',
        arc: 'port',
        dice: 6,
        range: 530,
        halfAngleDeg: 44,
      },
      {
        id: 'stbd_bat',
        name: 'Starboard Broadside',
        kind: 'battery',
        arc: 'starboard',
        dice: 6,
        range: 530,
        halfAngleDeg: 44,
      },
      {
        id: 'prow_torp',
        name: 'Salvo Torpedoes',
        kind: 'torpedo',
        arc: 'prow',
        dice: 4,
        range: 640,
        halfAngleDeg: 26,
        cooldownTurns: 2,
      },
    ],
  },
  helios: {
    id: 'helios',
    faction: 'solaris',
    name: 'Helios Battlecruiser',
    role: 'Line Cruiser',
    size: 'cruiser',
    points: 220,
    maxHull: 9,
    maxShields: 3,
    minSpeed: 88,
    maxSpeed: 205,
    maxTurnDeg: 50,
    pdFlak: 2,
    radius: 31,
    length: 68,
    beam: 27,
    blurb: 'Versatile warship blending punishing macro-broadsides with reliable bow lances.',
    weapons: [
      {
        id: 'prow_lance',
        name: 'Twin Solar Lance',
        kind: 'lance',
        arc: 'prow',
        dice: 2,
        range: 610,
        halfAngleDeg: 22,
        ap: true,
      },
      {
        id: 'port_bat',
        name: 'Port Battery',
        kind: 'battery',
        arc: 'port',
        dice: 5,
        range: 500,
        halfAngleDeg: 44,
      },
      {
        id: 'stbd_bat',
        name: 'Starboard Battery',
        kind: 'battery',
        arc: 'starboard',
        dice: 5,
        range: 500,
        halfAngleDeg: 44,
      },
    ],
  },
  aegis: {
    id: 'aegis',
    faction: 'solaris',
    name: 'Aegis Fleet Carrier',
    role: 'Strike Carrier',
    size: 'cruiser',
    points: 200,
    maxHull: 8,
    maxShields: 3,
    minSpeed: 78,
    maxSpeed: 185,
    maxTurnDeg: 48,
    pdFlak: 3,
    radius: 32,
    length: 70,
    beam: 30,
    blurb: 'Launches armored Valkyrie bomber wings that bypass enemy shields completely.',
    weapons: [
      {
        id: 'bombers',
        name: 'Valkyrie Bombers',
        kind: 'bomber',
        arc: 'all',
        dice: 3,
        range: 660,
        halfAngleDeg: 180,
        cooldownTurns: 2,
      },
      {
        id: 'port_bat',
        name: 'Port Defense Guns',
        kind: 'battery',
        arc: 'port',
        dice: 3,
        range: 460,
        halfAngleDeg: 44,
      },
      {
        id: 'stbd_bat',
        name: 'Starboard Defense Guns',
        kind: 'battery',
        arc: 'starboard',
        dice: 3,
        range: 460,
        halfAngleDeg: 44,
      },
    ],
  },
  cavalier: {
    id: 'cavalier',
    faction: 'solaris',
    name: 'Cavalier Frigate',
    role: 'Escort & Scout',
    size: 'escort',
    points: 110,
    maxHull: 5,
    maxShields: 2,
    minSpeed: 110,
    maxSpeed: 270,
    maxTurnDeg: 84,
    pdFlak: 1,
    radius: 22,
    length: 45,
    beam: 19,
    blurb: 'Fast escort built to contest beacons, screen capitals, and slip torpedoes into flanks.',
    weapons: [
      {
        id: 'prow_auto',
        name: 'Prow Autocannon',
        kind: 'battery',
        arc: 'prow',
        dice: 4,
        range: 450,
        halfAngleDeg: 34,
      },
      {
        id: 'prow_torp',
        name: 'Micro-Torpedoes',
        kind: 'torpedo',
        arc: 'prow',
        dice: 3,
        range: 560,
        halfAngleDeg: 28,
        cooldownTurns: 2,
      },
    ],
  },

  // === VEYLAN CORSAIRS ===
  nightveil: {
    id: 'nightveil',
    faction: 'veylan',
    name: 'Nightveil Sovereign',
    role: 'Raider Flagship',
    size: 'capital',
    points: 310,
    maxHull: 12,
    maxShields: 4,
    minSpeed: 88,
    maxSpeed: 192,
    maxTurnDeg: 50,
    pdFlak: 2,
    radius: 36,
    length: 86,
    beam: 38,
    blurb: 'Swept-wing dreadnought armed with the devastating Eclipse Lance and Phantom bombers.',
    weapons: [
      {
        id: 'prow_lance',
        name: 'Eclipse Thermal Lance',
        kind: 'lance',
        arc: 'prow',
        dice: 4,
        range: 700,
        halfAngleDeg: 22,
        ap: true,
      },
      {
        id: 'port_bat',
        name: 'Port Plasma Array',
        kind: 'battery',
        arc: 'port',
        dice: 5,
        range: 490,
        halfAngleDeg: 44,
      },
      {
        id: 'stbd_bat',
        name: 'Starboard Plasma Array',
        kind: 'battery',
        arc: 'starboard',
        dice: 5,
        range: 490,
        halfAngleDeg: 44,
      },
      {
        id: 'bombers',
        name: 'Phantom Bombers',
        kind: 'bomber',
        arc: 'all',
        dice: 3,
        range: 660,
        halfAngleDeg: 180,
        cooldownTurns: 2,
      },
    ],
  },
  scythe: {
    id: 'scythe',
    faction: 'veylan',
    name: 'Scythe Hunter',
    role: 'Lance Cruiser',
    size: 'cruiser',
    points: 210,
    maxHull: 8,
    maxShields: 3,
    minSpeed: 102,
    maxSpeed: 235,
    maxTurnDeg: 64,
    pdFlak: 1,
    radius: 29,
    length: 66,
    beam: 29,
    blurb: 'High-speed raider that slices through armor with a long-range thermal lance.',
    weapons: [
      {
        id: 'prow_lance',
        name: 'Thermal Lance',
        kind: 'lance',
        arc: 'prow',
        dice: 3,
        range: 660,
        halfAngleDeg: 22,
        ap: true,
      },
      {
        id: 'port_bat',
        name: 'Port Rail-Battery',
        kind: 'battery',
        arc: 'port',
        dice: 4,
        range: 470,
        halfAngleDeg: 44,
      },
      {
        id: 'stbd_bat',
        name: 'Starboard Rail-Battery',
        kind: 'battery',
        arc: 'starboard',
        dice: 4,
        range: 470,
        halfAngleDeg: 44,
      },
    ],
  },
  wraith: {
    id: 'wraith',
    faction: 'veylan',
    name: 'Wraith Torpedo Cruiser',
    role: 'Ordnance Ambush',
    size: 'cruiser',
    points: 190,
    maxHull: 7,
    maxShields: 3,
    minSpeed: 102,
    maxSpeed: 240,
    maxTurnDeg: 66,
    pdFlak: 2,
    radius: 28,
    length: 62,
    beam: 26,
    blurb: 'Unleashes heavy five-warhead torpedo spreads to zone enemy capitals out of formation.',
    weapons: [
      {
        id: 'prow_torp',
        name: 'Heavy Torpedo Spread',
        kind: 'torpedo',
        arc: 'prow',
        dice: 5,
        range: 670,
        halfAngleDeg: 28,
        cooldownTurns: 2,
      },
      {
        id: 'port_bat',
        name: 'Port Plasma Guns',
        kind: 'battery',
        arc: 'port',
        dice: 4,
        range: 450,
        halfAngleDeg: 44,
      },
      {
        id: 'stbd_bat',
        name: 'Starboard Plasma Guns',
        kind: 'battery',
        arc: 'starboard',
        dice: 4,
        range: 450,
        halfAngleDeg: 44,
      },
    ],
  },
  fang: {
    id: 'fang',
    faction: 'veylan',
    name: 'Fang Corvette',
    role: 'Interceptor',
    size: 'escort',
    points: 105,
    maxHull: 4,
    maxShields: 2,
    minSpeed: 125,
    maxSpeed: 295,
    maxTurnDeg: 92,
    pdFlak: 1,
    radius: 20,
    length: 41,
    beam: 20,
    blurb: 'Razor-fast crescent raider capable of whipping around sterns for lance & torpedo runs.',
    weapons: [
      {
        id: 'prow_lance',
        name: 'Disruptor Lance',
        kind: 'lance',
        arc: 'prow',
        dice: 2,
        range: 500,
        halfAngleDeg: 28,
        ap: true,
      },
      {
        id: 'prow_torp',
        name: 'Sting Torpedoes',
        kind: 'torpedo',
        arc: 'prow',
        dice: 3,
        range: 560,
        halfAngleDeg: 30,
        cooldownTurns: 2,
      },
    ],
  },
};

export const FACTION_CLASSES: Record<FactionId, ShipClassId[]> = {
  solaris: ['aurelia', 'helios', 'aegis', 'cavalier'],
  veylan: ['nightveil', 'scythe', 'wraith', 'fang'],
};

export const DEFAULT_FLEETS: Record<FactionId, ShipClassId[]> = {
  solaris: ['aurelia', 'helios', 'aegis', 'cavalier', 'cavalier'],
  veylan: ['nightveil', 'scythe', 'wraith', 'fang', 'fang'],
};

export const FLEET_PRESETS: Record<FactionId, FleetPreset[]> = {
  solaris: [
    {
      id: 'balanced',
      name: 'Balanced Taskforce',
      tagline: '1 Dreadnought, 1 Battlecruiser, 1 Carrier, 2 Frigates (960 pts)',
      ships: ['aurelia', 'helios', 'aegis', 'cavalier', 'cavalier'],
    },
    {
      id: 'wall',
      name: 'Wall of Iron',
      tagline: '2 Dreadnoughts, 1 Battlecruiser, 1 Frigate (970 pts)',
      ships: ['aurelia', 'aurelia', 'helios', 'cavalier'],
    },
    {
      id: 'carrier_group',
      name: 'Carrier Strike Wing',
      tagline: '1 Battlecruiser, 2 Carriers, 3 Frigates (950 pts)',
      ships: ['helios', 'aegis', 'aegis', 'cavalier', 'cavalier', 'cavalier'],
    },
  ],
  veylan: [
    {
      id: 'balanced',
      name: 'Eclipse Armada',
      tagline: '1 Sovereign, 1 Hunter, 1 Torpedo Cruiser, 2 Corvettes (920 pts)',
      ships: ['nightveil', 'scythe', 'wraith', 'fang', 'fang'],
    },
    {
      id: 'lance_pack',
      name: 'Crimson Lance Line',
      tagline: '1 Sovereign, 2 Hunters, 2 Corvettes (940 pts)',
      ships: ['nightveil', 'scythe', 'scythe', 'fang', 'fang'],
    },
    {
      id: 'wolfpack',
      name: 'Torpedo Wolfpack',
      tagline: '2 Torpedo Cruisers, 1 Hunter, 3 Corvettes (905 pts)',
      ships: ['wraith', 'wraith', 'scythe', 'fang', 'fang', 'fang'],
    },
  ],
};

export const SHIP_NAMES: Record<FactionId, string[]> = {
  solaris: [
    'SCS Aurelia Prime',
    'SCS Dawnbreaker',
    'SCS Halcyon Crown',
    'SCS Valiant Spire',
    'SCS Sovereign Oath',
    'SCS Meridian Guard',
    'SCS Solstice',
    'SCS Bastion Nine',
  ],
  veylan: [
    'VRS Nightveil',
    'VRS Velvet Fang',
    'VRS Ashwind',
    'VRS Hollow Star',
    'VRS Rift Stalker',
    'VRS Sable Razor',
    'VRS Pale Eclipse',
    'VRS Dusk Choir',
  ],
};

export const CRIT_TABLE: { id: CriticalEffectId; label: string; turns: number; bonusDmg?: number }[] = [
  { id: 'thrusters', label: 'Thruster Rupture (−40% Turn)', turns: 2 },
  { id: 'fire', label: 'Deck Fire (1 Hull/Turn)', turns: 2 },
  { id: 'shields', label: 'Shields Overloaded (No Regen)', turns: 2 },
  { id: 'weapons', label: 'Gunnery Hit (−2 Battery Dice)', turns: 1 },
  { id: 'magazine', label: 'Magazine Detonation (+2 Hull!)', turns: 0, bonusDmg: 2 },
];

function makeRockCluster(seedOffset: number, radius: number, count: number) {
  const rocks: { ox: number; oy: number; r: number; rot: number; sides: number }[] = [];
  for (let i = 0; i < count; i++) {
    const a = ((i + seedOffset * 0.37) / count) * Math.PI * 2 + (i % 2) * 0.25;
    const dist = radius * (0.18 + ((i * 29 + seedOffset * 13) % 70) / 100);
    rocks.push({
      ox: Math.cos(a) * dist,
      oy: Math.sin(a) * dist,
      r: 11 + ((i * 17 + seedOffset * 7) % 14),
      rot: ((i * 43 + seedOffset * 19) % 314) / 50,
      sides: 5 + (i % 3),
    });
  }
  return rocks;
}

export const SCENARIOS: ScenarioSpec[] = [
  {
    id: 'eclipse_relay',
    name: 'Eclipse Relay',
    subtitle: 'Balanced Orbital Engagement',
    description:
      'Contest the central Relay Beacon beneath ringed moon Vespera while asteroid cover and an ion cloud frame both flanks.',
    targetVp: 120,
    maxTurns: 10,
    planets: [
      {
        id: 'vespera',
        name: 'Vespera Prime',
        x: 720,
        y: 215,
        radius: 66,
        gravityRadius: 152,
        ringed: true,
        palette: ['#8a6a4b', '#3a2c38', '#d9a773'],
      },
    ],
    asteroids: [
      { id: 'ast_1', x: 585, y: 655, radius: 74, rocks: makeRockCluster(1, 66, 9) },
      { id: 'ast_2', x: 1110, y: 295, radius: 72, rocks: makeRockCluster(4, 64, 9) },
    ],
    nebulae: [
      { id: 'neb_1', x: 1120, y: 690, radius: 132, hue: 'violet' },
      { id: 'neb_2', x: 425, y: 270, radius: 112, hue: 'teal' },
    ],
    beacons: [
      { id: 'b_center', name: 'Relay Alpha', x: 840, y: 465, radius: 105, vpPerTurn: 15 },
      { id: 'b_south', name: 'Relay Beta', x: 865, y: 745, radius: 84, vpPerTurn: 10 },
    ],
    solarisSpawns: [
      { x: 330, y: 465, angleDeg: -2 },
      { x: 375, y: 335, angleDeg: 10 },
      { x: 365, y: 595, angleDeg: -12 },
      { x: 485, y: 405, angleDeg: 5 },
      { x: 485, y: 535, angleDeg: -7 },
      { x: 245, y: 395, angleDeg: 5 },
      { x: 245, y: 545, angleDeg: -5 },
    ],
    veylanSpawns: [
      { x: 1350, y: 465, angleDeg: 182 },
      { x: 1305, y: 335, angleDeg: 168 },
      { x: 1315, y: 595, angleDeg: 192 },
      { x: 1195, y: 405, angleDeg: 175 },
      { x: 1195, y: 535, angleDeg: 187 },
      { x: 1435, y: 395, angleDeg: 175 },
      { x: 1435, y: 545, angleDeg: 185 },
    ],
  },
  {
    id: 'asteroid_gauntlet',
    name: 'The Shattered Belt',
    subtitle: 'Close-Quarters Cover Brawl',
    description:
      'Three dense debris belts split the sector into twin kill-corridors. Use cover, hard turns, and torpedoes to control both relays.',
    targetVp: 120,
    maxTurns: 10,
    planets: [],
    asteroids: [
      { id: 'ast_c', x: 840, y: 460, radius: 84, rocks: makeRockCluster(7, 74, 11) },
      { id: 'ast_nw', x: 640, y: 245, radius: 68, rocks: makeRockCluster(2, 60, 8) },
      { id: 'ast_se', x: 1040, y: 675, radius: 68, rocks: makeRockCluster(5, 60, 8) },
    ],
    nebulae: [
      { id: 'neb_ne', x: 1095, y: 240, radius: 122, hue: 'violet' },
      { id: 'neb_sw', x: 585, y: 685, radius: 122, hue: 'teal' },
    ],
    beacons: [
      { id: 'b_north', name: 'Belt North', x: 840, y: 235, radius: 95, vpPerTurn: 15 },
      { id: 'b_south', name: 'Belt South', x: 840, y: 685, radius: 95, vpPerTurn: 15 },
    ],
    solarisSpawns: [
      { x: 335, y: 460, angleDeg: 0 },
      { x: 385, y: 315, angleDeg: 8 },
      { x: 385, y: 605, angleDeg: -8 },
      { x: 495, y: 380, angleDeg: -10 },
      { x: 495, y: 540, angleDeg: 10 },
      { x: 245, y: 385, angleDeg: 0 },
      { x: 245, y: 535, angleDeg: 0 },
    ],
    veylanSpawns: [
      { x: 1345, y: 460, angleDeg: 180 },
      { x: 1295, y: 315, angleDeg: 172 },
      { x: 1295, y: 605, angleDeg: 188 },
      { x: 1185, y: 380, angleDeg: 190 },
      { x: 1185, y: 540, angleDeg: 170 },
      { x: 1435, y: 385, angleDeg: 180 },
      { x: 1435, y: 535, angleDeg: 180 },
    ],
  },
  {
    id: 'gravity_clash',
    name: 'Twin Well Corridor',
    subtitle: 'High-Speed Slingshot Duel',
    description:
      'Twin moons compress the battle into a high-velocity orbital trough around a prized Relic Beacon. Ride the gravity wells to flank.',
    targetVp: 115,
    maxTurns: 10,
    planets: [
      {
        id: 'p_north',
        name: 'Cinder IV',
        x: 830,
        y: 175,
        radius: 60,
        gravityRadius: 150,
        ringed: false,
        palette: ['#a44c3d', '#3b1922', '#f08b65'],
      },
      {
        id: 'p_south',
        name: 'Aureole VI',
        x: 850,
        y: 745,
        radius: 60,
        gravityRadius: 150,
        ringed: true,
        palette: ['#3d7a94', '#16283b', '#87d2e8'],
      },
    ],
    asteroids: [
      { id: 'ast_w', x: 585, y: 460, radius: 56, rocks: makeRockCluster(9, 48, 7) },
      { id: 'ast_e', x: 1095, y: 460, radius: 56, rocks: makeRockCluster(12, 48, 7) },
    ],
    nebulae: [
      { id: 'neb_nw', x: 455, y: 220, radius: 110, hue: 'teal' },
      { id: 'neb_se', x: 1225, y: 700, radius: 110, hue: 'violet' },
    ],
    beacons: [
      { id: 'b_relic', name: 'Relic Core', x: 840, y: 460, radius: 112, vpPerTurn: 20 },
    ],
    solarisSpawns: [
      { x: 330, y: 460, angleDeg: 0 },
      { x: 380, y: 335, angleDeg: 12 },
      { x: 380, y: 585, angleDeg: -12 },
      { x: 485, y: 365, angleDeg: 8 },
      { x: 485, y: 555, angleDeg: -8 },
      { x: 245, y: 400, angleDeg: 5 },
      { x: 245, y: 520, angleDeg: -5 },
    ],
    veylanSpawns: [
      { x: 1350, y: 460, angleDeg: 180 },
      { x: 1300, y: 335, angleDeg: 168 },
      { x: 1300, y: 585, angleDeg: 192 },
      { x: 1195, y: 365, angleDeg: 172 },
      { x: 1195, y: 555, angleDeg: 188 },
      { x: 1435, y: 400, angleDeg: 175 },
      { x: 1435, y: 520, angleDeg: 185 },
    ],
  },
];

export function fleetPoints(classes: readonly ShipClassId[]): number {
  return classes.reduce((sum, id) => sum + SHIP_CLASSES[id].points, 0);
}
