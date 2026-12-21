// Ember Lanes — core rules, hex math, fleets, combat. Deterministic given an RNG.

export type Side = 'verdance' | 'meridian';
export type WeaponKind = 'lance' | 'battery' | 'torpedo' | 'turret' | 'gun';
export type Arc = 'front' | 'side' | 'any';

export interface Weapon {
  name: string;
  kind: WeaponKind;
  dice: number; // attack dice per volley (torpedo: number of torpedoes)
  damage: number; // per hit (torpedo: per surviving torpedo)
  rangeMin: number;
  rangeMax: number;
  arc: Arc;
  torpedo?: boolean;
}

export interface ShipClass {
  key: string;
  label: string;
  hull: number;
  shield: number;
  regen: number;
  mp: number;
  weapons: Weapon[];
  desc: string;
}

export interface Ship {
  id: number;
  side: Side;
  cls: string;
  name: string;
  q: number;
  r: number;
  heading: number; // 0..5
  hull: number;
  hullMax: number;
  shield: number;
  shieldMax: number;
  regen: number;
  mp: number;
  weapons: Weapon[];
  alive: boolean;
  movedHexes: number;
  // transient visual state
  flash: number; // shield hit flash timer
  hurt: number; // hull damage flash
  dead: boolean; // animation finished
}

export interface Hex {
  q: number;
  r: number;
  kind: 'open' | 'rock' | 'nebula' | 'spire' | 'moon';
}

export interface Spire {
  q: number;
  r: number;
  controller: Side | null; // null = contested/neutral
}

export interface BattleState {
  ships: Ship[];
  hexes: Map<string, Hex>;
  spires: Spire[];
  round: number;
  maxRounds: number;
  turnSide: Side; // whose orders phase it is
  over: boolean;
  winner: Side | 'draw' | null;
  log: LogEntry[];
  spireScore: { verdance: number; meridian: number };
  kills: { verdance: number; meridian: number };
  losses: { verdance: number; meridian: number };
}

export interface LogEntry {
  round: number;
  side: Side | 'system';
  text: string;
}

// ---------- RNG ----------
export function hashSeed(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- hex math (pointy-top, axial) ----------
export const HEX = 30;
export const COLS = 16;
export const ROWS = 10;

export const DIRS: Array<[number, number]> = [
  [1, 0], // E
  [0, 1], // SE
  [-1, 1], // SW
  [-1, 0], // W
  [0, -1], // NW
  [1, -1], // NE
];

export const key = (q: number, r: number) => q + ',' + r;

export function hexToPixel(q: number, r: number): { x: number; y: number } {
  return { x: HEX * Math.sqrt(3) * (q + r / 2), y: HEX * 1.5 * r };
}

export function pixelToHex(x: number, y: number): { q: number; r: number } {
  const q = (Math.sqrt(3) / 3 * x - y / 3) / HEX;
  const r = (2 / 3 * y) / HEX;
  return hexRound(q, r);
}

export function hexRound(qf: number, rf: number): { q: number; r: number } {
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q, r };
}

export function hexDist(aq: number, ar: number, bq: number, br: number): number {
  const dq = aq - bq;
  const dr = ar - br;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export function dirAngle(h: number): number {
  return (h * Math.PI) / 3;
}

export function angleBetween(ax: number, ay: number, bx: number, by: number): number {
  const a1 = Math.atan2(by - ay, bx - ax);
  return a1;
}

// minimal angle between heading direction and bearing, in degrees
export function arcAngleDeg(heading: number, from: { x: number; y: number }, to: { x: number; y: number }): number {
  const bearing = Math.atan2(to.y - from.y, to.x - from.x);
  const h = dirAngle(heading);
  let d = bearing - h;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs((d * 180) / Math.PI);
}

// hex line between two hexes (for LOS), excluding endpoints
export function hexLine(aq: number, ar: number, bq: number, br: number): Array<{ q: number; r: number }> {
  const N = hexDist(aq, ar, bq, br);
  const out: Array<{ q: number; r: number }> = [];
  if (N === 0) return out;
  const ax = aq, ay = ar, az = -aq - ar;
  const bx = bq, by = br, bz = -bq - br;
  for (let i = 1; i < N; i++) {
    const t = i / N;
    let x = ax + (bx - ax) * t;
    let y = ay + (by - ay) * t;
    let z = az + (bz - az) * t;
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    if (rx === aq && ry === ar) continue;
    if (rx === bq && ry === br) continue;
    out.push({ q: rx, r: ry });
  }
  return out;
}

// ---------- fleet definitions ----------
export const CLASSES: Record<string, ShipClass> = {
  capital: {
    key: 'capital',
    label: 'Dreadship',
    hull: 12,
    shield: 4,
    regen: 2,
    mp: 3,
    desc: 'The anvil of the line. Heavy broadsides, a bow lance.',
    weapons: [
      { name: 'Bow lance', kind: 'lance', dice: 2, damage: 3, rangeMin: 1, rangeMax: 5, arc: 'front' },
      { name: 'Port broadside', kind: 'battery', dice: 3, damage: 2, rangeMin: 1, rangeMax: 4, arc: 'side' },
      { name: 'Starboard broadside', kind: 'battery', dice: 3, damage: 2, rangeMin: 1, rangeMax: 4, arc: 'side' },
      { name: 'Turrets', kind: 'turret', dice: 2, damage: 1, rangeMin: 0, rangeMax: 2, arc: 'any' },
    ],
  },
  cruiser: {
    key: 'cruiser',
    label: 'Cruiser',
    hull: 8,
    shield: 2,
    regen: 1,
    mp: 3,
    desc: 'Line shooter. Two broadside batteries, light turrets.',
    weapons: [
      { name: 'Port battery', kind: 'battery', dice: 2, damage: 2, rangeMin: 1, rangeMax: 4, arc: 'side' },
      { name: 'Starboard battery', kind: 'battery', dice: 2, damage: 2, rangeMin: 1, rangeMax: 4, arc: 'side' },
      { name: 'Turrets', kind: 'turret', dice: 1, damage: 1, rangeMin: 0, rangeMax: 2, arc: 'any' },
    ],
  },
  frigate: {
    key: 'frigate',
    label: 'Frigate',
    hull: 5,
    shield: 1,
    regen: 1,
    mp: 4,
    desc: 'Screw and stare. Bow lance, heavy turrets.',
    weapons: [
      { name: 'Bow lance', kind: 'lance', dice: 2, damage: 1, rangeMin: 1, rangeMax: 4, arc: 'front' },
      { name: 'Turrets', kind: 'turret', dice: 2, damage: 1, rangeMin: 0, rangeMax: 2, arc: 'any' },
    ],
  },
  corvette: {
    key: 'corvette',
    label: 'Corvette',
    hull: 4,
    shield: 0,
    regen: 0,
    mp: 5,
    desc: 'Fast torpedo tube-boat. Deadly at range, frail up close.',
    weapons: [
      { name: 'Torpedo tubes', kind: 'torpedo', dice: 2, damage: 3, rangeMin: 3, rangeMax: 6, arc: 'any', torpedo: true },
      { name: 'Swift guns', kind: 'gun', dice: 1, damage: 1, rangeMin: 0, rangeMax: 2, arc: 'any' },
    ],
  },
};

export const FACTIONS: Record<Side, { name: string; short: string; color: string; accent: string; blurb: string; doctrine: string }> = {
  verdance: {
    name: 'Verdance Covenant',
    short: 'Verdance',
    color: '#5fd4a8',
    accent: '#bff5e0',
    blurb: 'Living-shield cruisade. Shimmering screens that knit themselves back between volleys; fights best locked and close.',
    doctrine: 'Doctr: screens regenerate. Close the distance, bring every broadside to bear.',
  },
  meridian: {
    name: 'Meridian Directorate',
    short: 'Meridian',
    color: '#f2a65a',
    accent: '#ffd9a8',
    blurb: 'Iron gun-ships. No screens at all, but long reach: lances and torpedoes that start the fight before the enemy can answer.',
    doctrine: 'Doctr: no screens, long reach. Kill them at range or never close.',
  },
};

export function factionShips(side: Side): Array<{ cls: string; name: string }> {
  if (side === 'verdance') {
    return [
      { cls: 'capital', name: 'LSV Lodestone' },
      { cls: 'cruiser', name: 'LSV Thornhall' },
      { cls: 'cruiser', name: 'LSV Emberfast' },
      { cls: 'frigate', name: 'LSV Gullwatch' },
      { cls: 'frigate', name: 'LSV Sable Wing' },
      { cls: 'corvette', name: 'LSV Kestrel' },
    ];
  }
  return [
    { cls: 'capital', name: 'MDS Iron Meridian' },
    { cls: 'cruiser', name: 'MDS Cold Anvil' },
    { cls: 'cruiser', name: 'MDS Grey Sweep' },
    { cls: 'frigate', name: 'MDS Spike Hound' },
    { cls: 'frigate', name: 'MDS Pale Lance' },
    { cls: 'corvette', name: 'MDS Dart' },
  ];
}

// faction stat tweaks: verdance +1 shield & +1 regen on all; meridian +1 hull, +1 dice on lances/torps at long range handled in combat
export function makeShip(side: Side, cls: string, name: string, id: number, q: number, r: number, heading: number): Ship {
  const c = CLASSES[cls];
  const shield = c.shield + (side === 'verdance' ? 1 : 0);
  const hull = c.hull + (side === 'meridian' ? 1 : 0);
  return {
    id,
    side,
    cls,
    name,
    q,
    r,
    heading,
    hull,
    hullMax: hull,
    shield,
    shieldMax: shield,
    regen: c.regen + (side === 'verdance' ? 1 : 0),
    mp: c.mp,
    weapons: c.weapons.map((w) => ({ ...w })),
    alive: true,
    movedHexes: 0,
    flash: 0,
    hurt: 0,
    dead: false,
  };
}

// ---------- board generation ----------
export function generateBoard(rng: () => number): { hexes: Map<string, Hex>; spires: Spire[] } {
  const hexes = new Map<string, Hex>();
  // rectangular board: keep hexes whose centers fall inside
  for (let r = 0; r < ROWS; r++) {
    for (let q = -ROWS; q < COLS + ROWS; q++) {
      const { x, y } = hexToPixel(q, r);
      const w = HEX * Math.sqrt(3) * (COLS - 1);
      const h = HEX * 1.5 * (ROWS - 1);
      if (x < -HEX || x > w + HEX || y < -HEX * 0.5 || y > h + HEX * 0.5) continue;
      hexes.set(key(q, r), { q, r, kind: 'open' });
    }
  }
  const spires: Spire[] = [];
  // three relay spires across the middle
  const spireSpots: Array<[number, number]> = [
    [Math.floor(COLS * 0.28), Math.floor(ROWS / 2)],
    [Math.floor(COLS * 0.5), Math.floor(ROWS / 2) - 1],
    [Math.floor(COLS * 0.72), Math.floor(ROWS / 2) + 1],
  ];
  for (const [q, r] of spireSpots) {
    // find nearest existing hex
    let best: { q: number; r: number } | null = null;
    let bd = 1e9;
    for (const h of hexes.values()) {
      const d = hexDist(q, r, h.q, h.r);
      if (d < bd) {
        bd = d;
        best = { q: h.q, r: h.r };
      }
    }
    if (best) {
      hexes.get(key(best.q, best.r))!.kind = 'spire';
      spires.push({ q: best.q, r: best.r, controller: null });
    }
  }
  // asteroid belts: two diagonal bands
  const belt = (q0: number, r0: number, dq: number, dr: number, len: number) => {
    for (let i = 0; i < len; i++) {
      const q = q0 + dq * i + (rng() < 0.5 ? 0 : 1);
      const r = r0 + dr * i;
      const h = hexes.get(key(q, r));
      if (h && h.kind === 'open' && hexDist(q, r, spireSpots[1][0], spireSpots[1][1]) > 1) h.kind = 'rock';
    }
  };
  belt(6, 1, 1, 1, 5);
  belt(9, ROWS - 2, -1, 1, 5);
  // scattered rocks
  for (let i = 0; i < 6; i++) {
    const list = [...hexes.values()].filter((h) => h.kind === 'open');
    const h = list[Math.floor(rng() * list.length)];
    if (h) h.kind = 'rock';
  }
  // nebula clouds
  const cloud = (cq: number, cr: number, n: number) => {
    let q = cq, r = cr;
    for (let i = 0; i < n; i++) {
      const h = hexes.get(key(q, r));
      if (h && h.kind === 'open') h.kind = 'nebula';
      const d = DIRS[Math.floor(rng() * 6)];
      q += d[0];
      r += d[1];
    }
  };
  cloud(3, ROWS - 3, 4);
  cloud(COLS - 5, 2, 4);
  // a dead moon near the middle spire for cover
  const mq = spireSpots[1][0] + 2;
  const mr = spireSpots[1][1];
  for (const [dq, dr] of [[0, 0], [1, 0], [0, 1], [-1, 0]] as Array<[number, number]>) {
    const h = hexes.get(key(mq + dq, mr + dr));
    if (h && h.kind === 'open') h.kind = 'moon';
  }
  return { hexes, spires };
}

export function deployment(side: Side): Array<{ q: number; r: number; heading: number }> {
  // left side faces east (0), right side faces west (3)
  if (side === 'verdance') {
    const spots: Array<[number, number]> = [
      [1, 3],
      [1, 6],
      [2, 2],
      [2, 5],
      [2, 8],
      [0, 4],
    ];
    return spots.map(([q, r]) => ({ q, r, heading: 0 }));
  }
  const spots: Array<[number, number]> = [
    [COLS - 2, 3],
    [COLS - 2, 6],
    [COLS - 3, 2],
    [COLS - 3, 5],
    [COLS - 3, 8],
    [COLS - 1, 4],
  ];
  return spots.map(([q, r]) => ({ q, r, heading: 3 }));
}

export function newBattle(seed: string, playerSide: Side): BattleState {
  const rng = mulberry32(hashSeed(seed));
  const { hexes, spires } = generateBoard(rng);
  const ships: Ship[] = [];
  let id = 0;
  const enemy: Side = playerSide === 'verdance' ? 'meridian' : 'verdance';
  for (const side of [playerSide, enemy] as Side[]) {
    const dep = deployment(side);
    const names = factionShips(side);
    for (let i = 0; i < names.length; i++) {
      let { q, r } = dep[i];
      // nudge off terrain
      let tries = 0;
      while (tries < 30) {
        const h = hexes.get(key(q, r));
        if (!h || h.kind === 'open' || h.kind === 'spire' || h.kind === 'nebula') break;
        q += 1;
        tries++;
      }
      ships.push(makeShip(side, names[i].cls, names[i].name, id++, q, r, dep[i].heading));
    }
  }
  return {
    ships,
    hexes,
    spires,
    round: 1,
    maxRounds: 8,
    turnSide: playerSide,
    over: false,
    winner: null,
    log: [{ round: 0, side: 'system', text: 'Battle joined at the Ember Lanes. Seize the relay spires or break the enemy line.' }],
    spireScore: { verdance: 0, meridian: 0 },
    kills: { verdance: 0, meridian: 0 },
    losses: { verdance: 0, meridian: 0 },
  };
}

// ---------- combat ----------
export function shipAt(b: BattleState, q: number, r: number): Ship | null {
  for (const s of b.ships) if (s.alive && s.q === q && s.r === r) return s;
  return null;
}

export function hexInfo(b: BattleState, q: number, r: number): Hex | undefined {
  return b.hexes.get(key(q, r));
}

export function losClear(b: BattleState, aq: number, ar: number, bq: number, br: number): boolean {
  const line = hexLine(aq, ar, bq, br);
  for (const h of line) {
    const info = b.hexes.get(key(h.q, h.r));
    if (info && (info.kind === 'rock' || info.kind === 'moon')) return false;
  }
  return true;
}

export interface Odds {
  weapon: Weapon;
  dice: number;
  hitOn: number; // roll 4+ etc -> threshold; >6 means impossible
  perDie: number; // probability per die
  expected: number; // expected damage
  blocked: boolean;
  intercept: number; // PD dice that may kill torpedoes (0 = none)
  note: string;
}

export function weaponOdds(b: BattleState, shooter: Ship, target: Ship, w: Weapon): Odds {
  const dist = hexDist(shooter.q, shooter.r, target.q, target.r);
  const inRange = dist >= w.rangeMin && dist <= w.rangeMax;
  const sp = hexToPixel(shooter.q, shooter.r);
  const tp = hexToPixel(target.q, target.r);
  const ang = arcAngleDeg(shooter.heading, sp, tp);
  const inArc = w.arc === 'any' || (w.arc === 'front' ? ang <= 35 : ang > 35 && ang <= 145);
  const blocked = inRange && inArc && !losClear(b, shooter.q, shooter.r, target.q, target.r);
  let dice = w.dice;
  let mods = 0;
  const notes: string[] = [];
  if (dist <= 2) {
    mods += 1;
    notes.push('close +1');
  } else if (dist >= 4) {
    mods -= 1;
    notes.push('long −1');
  }
  const th = hexInfo(b, target.q, target.r);
  if (th && th.kind === 'nebula' && !w.torpedo) {
    mods -= 1;
    notes.push('nebula −1');
  }
  if (shooter.movedHexes >= 4) {
    mods -= 1;
    notes.push('steam −1');
  }
  // meridian doctrine: +1 dice with lances/torpedoes at long range
  if (shooter.side === 'meridian' && (w.kind === 'lance' || w.torpedo) && dist >= 4) {
    dice += 1;
    notes.push('reach +1 dice');
  }
  const hitOn = 4 - mods;
  const perDie = hitOn <= 6 ? Math.max(0, (7 - Math.max(2, hitOn)) / 6) : 0;
  let intercept = 0;
  if (w.torpedo && target.alive) {
    const pd = target.weapons.find((x) => x.kind === 'turret' || x.kind === 'gun');
    if (pd && dist >= 3 && dist <= 6) intercept = pd.dice;
  }
  const survive = w.torpedo && intercept > 0 ? Math.pow(5 / 6, intercept) : 1;
  return {
    weapon: w,
    dice,
    hitOn: Math.max(2, hitOn),
    perDie: hitOn > 6 ? 0 : perDie,
    expected: dice * survive * perDie * w.damage,
    blocked: !inRange || !inArc || blocked,
    intercept,
    note: notes.join(', '),
  };
}

export function canFire(b: BattleState, shooter: Ship, target: Ship): Odds[] {
  return shooter.weapons.map((w) => weaponOdds(b, shooter, target, w)).filter((o) => !o.blocked && o.dice > 0);
}

export function inArcAndRange(b: BattleState, shooter: Ship, target: Ship, w: Weapon): boolean {
  const o = weaponOdds(b, shooter, target, w);
  return !o.blocked && o.dice > 0;
}

// resolve one weapon volley; mutates state. Returns events.
export interface VolleyResult {
  hits: number;
  crits: number;
  damage: number; // hull damage after shields
  shieldDamage: number;
  killed: boolean;
  intercepted: number;
  rolls: number[]; // raw die results
}

export function resolveVolley(b: BattleState, rng: () => number, shooter: Ship, target: Ship, w: Weapon): VolleyResult {
  const o = weaponOdds(b, shooter, target, w);
  const res: VolleyResult = { hits: 0, crits: 0, damage: 0, shieldDamage: 0, killed: false, intercepted: 0, rolls: [] };
  if (o.blocked || o.dice <= 0) return res;
  let torps = o.dice;
  if (o.intercept > 0) {
    for (let i = 0; i < o.intercept && torps > 0; i++) {
      const roll = 1 + Math.floor(rng() * 6);
      res.rolls.push(roll);
      if (roll >= 5) {
        torps--;
        res.intercepted++;
      }
    }
  }
  for (let i = 0; i < torps; i++) {
    const roll = 1 + Math.floor(rng() * 6);
    res.rolls.push(roll);
    if (roll >= o.hitOn) {
      res.hits++;
      if (roll === 6) res.crits++;
    }
  }
  let dmg = res.hits * w.damage + res.crits * w.damage; // crits deal double (extra damage)
  // shields absorb first
  const absorbed = Math.min(target.shield, dmg);
  target.shield -= absorbed;
  res.shieldDamage = absorbed;
  dmg -= absorbed;
  target.hull -= dmg;
  res.damage = dmg;
  if (target.hull <= 0) {
    target.alive = false;
    res.killed = true;
  }
  return res;
}

// ---------- movement ----------
export interface MoveStep {
  kind: 'turn' | 'move';
  q: number;
  r: number;
  heading: number;
}

export interface ReachNode {
  q: number;
  r: number;
  heading: number;
  cost: number;
  parent: string | null;
}

// BFS over (hex, heading) states. Returns map key->node and path to a chosen end hex.
export function reachable(b: BattleState, ship: Ship): Map<string, ReachNode> {
  const nodes = new Map<string, ReachNode>();
  const startKey = key(ship.q, ship.r) + '|' + ship.heading;
  nodes.set(startKey, { q: ship.q, r: ship.r, heading: ship.heading, cost: 0, parent: null });
  const queue: Array<ReachNode> = [nodes.get(startKey)!];
  const occupied = new Set<string>();
  for (const s of b.ships) if (s.alive && s.id !== ship.id) occupied.add(key(s.q, s.r));
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur.cost >= ship.mp) continue;
    // turns
    for (const dh of [1, 5]) {
      const h = (cur.heading + dh) % 6;
      const k = key(cur.q, cur.r) + '|' + h;
      if (!nodes.has(k)) {
        const n: ReachNode = { q: cur.q, r: cur.r, heading: h, cost: cur.cost + 1, parent: key(cur.q, cur.r) + '|' + cur.heading };
        nodes.set(k, n);
        queue.push(n);
      }
    }
    // move forward
    const d = DIRS[cur.heading];
    const nq = cur.q + d[0];
    const nr = cur.r + d[1];
    if (b.hexes.has(key(nq, nr)) && !occupied.has(key(nq, nr))) {
      const info = b.hexes.get(key(nq, nr))!;
      if (info.kind !== 'rock' && info.kind !== 'moon') {
        const k = key(nq, nr) + '|' + cur.heading;
        if (!nodes.has(k)) {
          const n: ReachNode = { q: nq, r: nr, heading: cur.heading, cost: cur.cost + 1, parent: key(cur.q, cur.r) + '|' + cur.heading };
          nodes.set(k, n);
          queue.push(n);
        }
      }
    }
  }
  return nodes;
}

export function pathTo(nodes: Map<string, ReachNode>, ship: Ship, q: number, r: number): MoveStep[] | null {
  // find cheapest node at (q,r)
  let best: ReachNode | null = null;
  for (const n of nodes.values()) {
    if (n.q === q && n.r === r && (!best || n.cost < best.cost)) best = n;
  }
  if (!best) return null;
  const steps: MoveStep[] = [];
  let cur: ReachNode | null = best;
  while (cur && cur.parent) {
    const p = nodes.get(cur.parent)!;
    steps.unshift({ kind: p.q === cur.q && p.r === cur.r ? 'turn' : 'move', q: cur.q, r: cur.r, heading: cur.heading });
    cur = p;
  }
  return steps;
}

export function applyMove(ship: Ship, steps: MoveStep[]): number {
  let moved = 0;
  for (const s of steps) {
    if (s.kind === 'move') moved++;
    ship.q = s.q;
    ship.r = s.r;
    ship.heading = s.heading;
  }
  ship.movedHexes = moved;
  return moved;
}

// ---------- spires ----------
export function updateSpires(b: BattleState) {
  for (const sp of b.spires) {
    let v = 0, m = 0;
    for (const s of b.ships) {
      if (!s.alive) continue;
      if (hexDist(s.q, s.r, sp.q, sp.r) <= 1) {
        if (s.side === 'verdance') v++;
        else m++;
      }
    }
    sp.controller = v > m ? 'verdance' : m > v ? 'meridian' : null;
  }
  b.spireScore = { verdance: 0, meridian: 0 };
  for (const sp of b.spires) if (sp.controller) b.spireScore[sp.controller]++;
}

export function checkVictory(b: BattleState): boolean {
  const v = b.ships.filter((s) => s.alive && s.side === 'verdance').length;
  const m = b.ships.filter((s) => s.alive && s.side === 'meridian').length;
  if (v === 0 || m === 0) {
    b.over = true;
    b.winner = v === 0 && m === 0 ? 'draw' : v === 0 ? 'meridian' : 'verdance';
    return true;
  }
  if (b.round > b.maxRounds) {
    b.over = true;
    b.winner =
      b.spireScore.verdance > b.spireScore.meridian
        ? 'verdance'
        : b.spireScore.meridian > b.spireScore.verdance
          ? 'meridian'
          : 'draw';
    return true;
  }
  return false;
}

export function sideName(side: Side | null): string {
  if (!side) return 'Draw';
  return FACTIONS[side].name;
}