// Ironwake rules engine: state, movement, arcs, dice, AI. Pure + deterministic given the seed.
import { makeRng } from './rng.js';

export const W = 80, H = 50, MAX_ROUNDS = 8, BEACON_R = 6;
export const DEG = Math.PI / 180;
export const angNorm = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const FACTIONS = {
  concord: { id: 'concord', name: 'Concord Line', short: 'CONCORD', color: '#5ec8ff', light: '#d6f3ff', dark: '#12304a',
    blurb: 'Heavy shields and massed broadside batteries. Turn side-on, strip their shields, then pour it in.' },
  cinder: { id: 'cinder', name: 'Cinder Pact', short: 'CINDER', color: '#ff6a3d', light: '#ffd9b8', dark: '#4a1a10',
    blurb: 'Shield-piercing prow lances and strike craft. Point your blades at the enemy and close fast.' },
};
export const other = (side) => (side === 'concord' ? 'cinder' : 'concord');

const wp = (id, name, arc, dice, range, kind, extra = {}) => ({ id, name, arc, dice, range, kind, ...extra });
export const CLASSES = {
  bulwark: { faction: 'concord', name: 'Bulwark', role: 'Battleship', size: 5.4, hull: 12, shields: 3, minSpd: 3, maxSpd: 9, accel: 2, turn: 20, pts: 10, flagship: true, style: 'broadside', pref: 13, caution: 0.8,
    weapons: [wp('port', 'Port Broadside', 'port', 6, 22, 'battery'), wp('stbd', 'Starboard Broadside', 'stbd', 6, 22, 'battery'), wp('prow', 'Prow Guns', 'fore', 2, 16, 'battery')] },
  vigil: { faction: 'concord', name: 'Vigil', role: 'Cruiser', size: 4.0, hull: 7, shields: 2, minSpd: 4, maxSpd: 11, accel: 3, turn: 30, pts: 6, style: 'broadside', pref: 14, caution: 1,
    weapons: [wp('port', 'Port Broadside', 'port', 4, 20, 'battery'), wp('stbd', 'Starboard Broadside', 'stbd', 4, 20, 'battery'), wp('torp', 'Torpedo Salvo', 'fore', 4, 26, 'torpedo', { flat: 4, reload: 2 })] },
  kestrel: { faction: 'concord', name: 'Kestrel', role: 'Frigate', size: 2.7, hull: 4, shields: 1, minSpd: 5, maxSpd: 14, accel: 3, turn: 40, pts: 3, style: 'fore', pref: 11, caution: 1.2, beacon: 1.6,
    weapons: [wp('prow', 'Prow Guns', 'fore', 3, 16, 'battery')] },
  pyre: { faction: 'cinder', name: 'Pyre', role: 'Lance Dreadnought', size: 5.6, hull: 12, shields: 2, minSpd: 3, maxSpd: 10, accel: 2, turn: 20, pts: 10, flagship: true, style: 'lance', pref: 18, caution: 0.8,
    weapons: [wp('lance', 'Prow Lance', 'lance', 5, 30, 'lance', { pierce: true }), wp('port', 'Port Battery', 'port', 3, 18, 'battery'), wp('stbd', 'Starboard Battery', 'stbd', 3, 18, 'battery')] },
  brand: { faction: 'cinder', name: 'Brand', role: 'Carrier', size: 4.6, hull: 8, shields: 2, minSpd: 4, maxSpd: 10, accel: 3, turn: 30, pts: 7, style: 'craft', pref: 20, caution: 1.3,
    weapons: [wp('craft', 'Strike Craft', 'any', 5, 28, 'craft', { flat: 4, reload: 2 }), wp('port', 'Port Battery', 'port', 2, 16, 'battery'), wp('stbd', 'Starboard Battery', 'stbd', 2, 16, 'battery')] },
  cinder: { faction: 'cinder', name: 'Cinder', role: 'Raider', size: 2.7, hull: 5, shields: 1, minSpd: 6, maxSpd: 15, accel: 4, turn: 40, pts: 3, style: 'lance', pref: 15, caution: 1.1, beacon: 1.6,
    weapons: [wp('lance', 'Prow Lance', 'lance', 3, 22, 'lance', { pierce: true })] },
};
const FLEETS = {
  concord: [['bulwark', 'Steadfast'], ['vigil', 'Halcyon'], ['vigil', 'Meridian'], ['kestrel', 'Swift Tern'], ['kestrel', 'Larkspur']],
  cinder: [['pyre', 'Ashen Crown'], ['brand', 'Ember Hive'], ['cinder', 'Scorch'], ['cinder', 'Hexfang'], ['cinder', 'Kindle']],
};
export const ORDERS = {
  flank: { name: 'Flank Speed', key: '1', desc: 'Extra acceleration step this move. Guns fire at +1 to the hit number.' },
  about: { name: 'Come About', key: '2', desc: 'Turn up to 3 steps at any speed, but no acceleration.' },
  lock: { name: 'Lock On', key: '3', desc: 'All guns hit 1 easier. Hold speed, gentle turns only.' },
  brace: { name: 'Brace', key: '4', desc: 'Double shields until this ship activates again. Guns roll half dice.' },
};
const CRITS = [
  { id: 'fire', text: 'FIRES ABOARD' }, { id: 'fire', text: 'FIRES ABOARD' }, { id: 'engine', text: 'ENGINES HIT' },
  { id: 'gun', text: 'BATTERY WRECKED' }, { id: 'shield', text: 'SHIELD GENERATOR' }, { id: 'mag', text: 'MAGAZINE BREACH' },
];

// ---------- setup ----------
export function newBattle(seed, playerSide) {
  const rng = makeRng(seed);
  const left = playerSide || 'concord';
  const st = { seed, rng, round: 1, playerSide, left, right: other(left), ships: [], vp: { concord: 0, cinder: 0 }, cp: { concord: 3, cinder: 3 },
    over: false, winner: null, log: [], beacons: [], terrain: null, toAct: left, activeShip: null, events: 0,
    stats: { concord: { dmg: 0, crits: 0, lost: 0 }, cinder: { dmg: 0, crits: 0, lost: 0 } } };
  genTerrain(st);
  deploy(st, left, false);
  deploy(st, st.right, true);
  st.firstThisRound = left;
  addLog(st, `Round 1. ${FACTIONS[left].name} has the initiative.`, 'sys');
  return st;
}
function genTerrain(st) {
  const r = st.rng;
  const top = r.next() < 0.5;
  const planet = { x: W / 2 + r.range(-5, 5), y: top ? 10 : H - 10, r: 5.2, hue: r.next() };
  const fields = [], nebulae = [];
  const ok = (c, list) => list.every((o) => Math.hypot(o.x - c.x, o.y - c.y) > o.r + c.r + 1.5) && Math.hypot(planet.x - c.x, planet.y - c.y) > planet.r + c.r + 2;
  for (let tries = 0; tries < 40 && fields.length < 2; tries++) {
    const a = { x: r.range(0.27, 0.42) * W, y: r.range(0.16, 0.84) * H, r: r.range(3.8, 5.2) };
    const b = { x: W - a.x, y: H - a.y, r: a.r };
    if (ok(a, fields) && ok(b, fields) && Math.hypot(a.x - b.x, a.y - b.y) > a.r * 2 + 2) { fields.push(a, b); }
  }
  for (let tries = 0; tries < 40 && nebulae.length < 2; tries++) {
    const a = { x: r.range(0.22, 0.4) * W, y: r.range(0.14, 0.86) * H, r: r.range(5.5, 7) };
    const b = { x: W - a.x, y: H - a.y, r: a.r };
    if (ok(a, fields.concat(nebulae)) && ok(b, fields.concat(nebulae))) { nebulae.push(a, b); }
  }
  st.terrain = { planet, fields, nebulae };
  const y1 = top ? H - 11 : 11;
  st.beacons = [{ x: W / 2, y: H / 2, owner: null }, { x: W * 0.31, y: y1, owner: null }, { x: W * 0.69, y: H - y1, owner: null }];
  for (const b of st.beacons) { if (Math.hypot(b.x - planet.x, b.y - planet.y) < planet.r + 4) b.y += top ? 8 : -8; }
}
function deploy(st, side, mirror) {
  const slots = [[7, 25], [9.5, 17], [9.5, 33], [12.5, 9], [12.5, 41], [13.5, 25]];
  FLEETS[side].forEach(([cls, name], i) => {
    const c = CLASSES[cls];
    let [x, y] = slots[i];
    y += st.rng.range(-1.2, 1.2);
    if (mirror) { x = W - x; y = H - y; }
    const ship = { id: `${side}-${i}`, side, cls, c, name, x, y, h: mirror ? Math.PI : 0, spd: Math.round((c.minSpd + c.maxSpd) / 2),
      hull: c.hull, shields: c.shields, alive: true, activated: false, order: null, braced: false, burning: false,
      engineDmg: 0, shieldDmg: 0, dmgDealt: 0, kills: 0,
      weapons: c.weapons.map((w) => ({ ...w, cool: 0, mod: 0, fired: false })) };
    ship.d = { x: ship.x, y: ship.y, h: ship.h, hull: ship.hull, shields: ship.shields, dead: false, flash: 0, shieldFlash: 0 };
    st.ships.push(ship);
  });
}
export function stamp(st, rec) { rec.logIdx = st.log.length; rec.vp = { ...st.vp }; return rec; }
export function addLog(st, text, kind = '') { st.log.push({ text, kind, round: st.round }); if (st.log.length > 60) st.log.shift(); }

// ---------- geometry helpers ----------
export const maxShields = (s) => Math.max(0, s.c.shields - s.shieldDmg);
export const maxSpeed = (s) => Math.max(s.c.minSpd, s.c.maxSpd - 2 * s.engineDmg);
export const inCircle = (p, c, pad = 0) => Math.hypot(p.x - c.x, p.y - c.y) < c.r + pad;
export const inNebula = (st, p) => st.terrain.nebulae.some((n) => inCircle(p, n));
export const inField = (st, p) => st.terrain.fields.some((n) => inCircle(p, n));
export const effShields = (st, s) => (inNebula(st, s) ? 0 : s.shields);
function segBlocked(st, a, b) {
  const c = st.terrain.planet; const dx = b.x - a.x, dy = b.y - a.y; const L2 = dx * dx + dy * dy || 1;
  const t = clamp(((c.x - a.x) * dx + (c.y - a.y) * dy) / L2, 0, 1);
  return Math.hypot(a.x + dx * t - c.x, a.y + dy * t - c.y) < c.r - 0.4;
}
export function arcPath(x, y, h, turn, len, n = 18) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const s = (len * i) / n;
    if (Math.abs(turn) < 1e-6) pts.push({ x: x + Math.cos(h) * s, y: y + Math.sin(h) * s, h });
    else {
      const R = len / turn; const cx = x - Math.sin(h) * R, cy = y + Math.cos(h) * R; const a = h + (turn * s) / len;
      pts.push({ x: cx + Math.sin(a) * R, y: cy - Math.cos(a) * R, h: a });
    }
  }
  return pts;
}
export function arcOK(arc, b) {
  const ab = Math.abs(b);
  if (arc === 'any') return true;
  if (arc === 'fore') return ab <= 45 * DEG;
  if (arc === 'lance') return ab <= 25 * DEG;
  if (arc === 'port') return b <= -45 * DEG && b >= -135 * DEG;
  if (arc === 'stbd') return b >= 45 * DEG && b <= 135 * DEG;
  return false;
}
export function canBear(st, pose, w, t) {
  const dx = t.x - pose.x, dy = t.y - pose.y; const d = Math.hypot(dx, dy);
  if (d > w.range) return null;
  const b = angNorm(Math.atan2(dy, dx) - pose.h);
  if (!arcOK(w.arc, b)) return null;
  if (segBlocked(st, pose, t)) return null;
  return { d, b };
}
export const weaponReady = (w) => w.cool <= 0 && !w.fired;
export function hitNumber(st, w, d, target, order) {
  let t = w.flat || (d <= w.range * 0.4 ? 3 : d <= w.range * 0.75 ? 4 : 5);
  if (inNebula(st, target) || inField(st, target)) t += 1;
  if (order === 'lock') t -= 1;
  if (order === 'flank') t += 1;
  return clamp(t, 2, 6);
}
export const diceCount = (w, order) => { const n = Math.max(1, w.dice + w.mod); return order === 'brace' ? Math.ceil(n / 2) : n; };

// Exact damage distribution for n dice hitting on t+, shields absorbing normal hits; 6s are crits (pierce, 2 dmg).
const distCache = new Map();
export function damageDist(n, t, shields, pierce) {
  const key = `${n}|${t}|${shields}|${pierce ? 1 : 0}`;
  if (distCache.has(key)) return distCache.get(key);
  const p6 = 1 / 6, pn = Math.max(0, 6 - t) / 6, pm = 1 - p6 - pn;
  let grid = [[1]]; // grid[k][c]
  for (let i = 0; i < n; i++) {
    const g = Array.from({ length: i + 2 }, () => new Array(i + 2).fill(0));
    for (let k = 0; k <= i; k++) for (let c = 0; c <= i - k; c++) {
      const p = grid[k][c] || 0; if (!p) continue;
      g[k][c] += p * pm; g[k + 1][c] += p * pn; g[k][c + 1] += p * p6;
    }
    grid = g;
  }
  const dist = new Array(3 * n + 2).fill(0);
  let exp = 0;
  for (let k = 0; k < grid.length; k++) for (let c = 0; c < grid.length; c++) {
    const p = grid[k][c] || 0; if (!p) continue;
    const dmg = (pierce ? k : Math.max(0, k - shields)) + 2 * c;
    dist[dmg] += p; exp += p * dmg;
  }
  const res = { dist, exp };
  distCache.set(key, res);
  return res;
}
export function preview(st, ship, pose, w, target, order, shieldsOverride) {
  const g = canBear(st, pose, w, target); if (!g) return null;
  const t = hitNumber(st, w, g.d, target, order);
  const n = diceCount(w, order);
  const sh = w.pierce ? 0 : shieldsOverride ?? effShields(st, target);
  const dd = damageDist(n, t, sh, w.pierce);
  let pKill = 0; for (let i = Math.max(0, target.hull); i < dd.dist.length; i++) pKill += dd.dist[i];
  if (target.hull <= 0) pKill = 1;
  return { t, n, sh, exp: dd.exp, pKill, d: g.d, b: g.b, pHit: (7 - t) / 6 };
}

// ---------- movement ----------
export function helmOptions(st, s, order) {
  const c = s.c, mx = maxSpeed(s), acc = Math.max(1, c.accel - (s.engineDmg ? 1 : 0));
  let speeds = [s.spd - acc, s.spd, s.spd + acc];
  if (order === 'flank') speeds.push(s.spd + 2 * acc);
  if (order === 'about') speeds = [s.spd - acc, s.spd];
  if (order === 'lock') speeds = [s.spd];
  const top = order === 'flank' ? mx + acc : mx;
  speeds = [...new Set(speeds.map((v) => clamp(v, c.minSpd, top)))].sort((a, b) => a - b);
  const maxStep = order === 'about' ? 3 : 2;
  const out = [];
  for (const spd of speeds) for (let step = -maxStep; step <= maxStep; step++) {
    if (order === 'lock' && Math.abs(step) > 1) continue;
    if (Math.abs(step) >= 2 && order !== 'about' && !(spd < s.spd || spd === c.minSpd)) continue;
    const path = arcPath(s.x, s.y, s.h, step * c.turn * DEG, spd);
    const end = path[path.length - 1];
    const valid = path.every((p) => p.x > 1.5 && p.x < W - 1.5 && p.y > 1.5 && p.y < H - 1.5 && !inCircle(p, st.terrain.planet, 1.8));
    const hazard = path.some((p) => inField(st, p));
    const crowd = st.ships.some((o) => o !== s && o.alive && Math.hypot(o.x - end.x, o.y - end.y) < (o.c.size + s.c.size) * 0.48);
    out.push({ spd, step, x: end.x, y: end.y, h: angNorm(end.h), path, valid: valid && !crowd, hazard });
  }
  if (!out.some((o) => o.valid)) {
    let best = null, bd = 1e9;
    for (const o of out) { const d = Math.hypot(o.x - W / 2, o.y - H / 2); if (d < bd) { bd = d; best = o; } }
    best.valid = true; best.forced = true;
    best.path.forEach((p) => { p.x = clamp(p.x, 1.6, W - 1.6); p.y = clamp(p.y, 1.6, H - 1.6); });
    best.x = clamp(best.x, 1.6, W - 1.6); best.y = clamp(best.y, 1.6, H - 1.6);
  }
  return out;
}

// ---------- activation flow ----------
export function unactivated(st, side) { return st.ships.filter((s) => s.alive && s.side === side && !s.activated); }
export function beginActivation(st, s, order) {
  st.activeShip = s;
  if (s.braced) { s.braced = false; s.shields = Math.min(s.shields, maxShields(s)); }
  s.order = null;
  s.weapons.forEach((w) => (w.fired = false));
  if (order && st.cp[s.side] > 0) {
    st.cp[s.side]--; s.order = order;
    if (order === 'brace') { s.braced = true; s.shields = Math.max(s.shields, maxShields(s) * 2); }
    addLog(st, `${s.name}: ${ORDERS[order].name.toUpperCase()}!`, s.side);
  }
}
export function commitMove(st, s, opt) {
  const from = { x: s.x, y: s.y, h: s.h };
  s.x = opt.x; s.y = opt.y; s.h = opt.h; s.spd = opt.spd;
  const rec = { type: 'move', ship: s, path: opt.path, from, hazard: null };
  if (opt.hazard) {
    const dice = [st.rng.d6(), st.rng.d6()];
    const dmg = dice.filter((d) => d <= 1).length;
    rec.hazard = { dice, dmg };
    if (dmg) { applyDamage(st, s, dmg, null); addLog(st, `${s.name} grinds through the asteroids: ${dmg} hull damage.`, 'bad'); }
    else addLog(st, `${s.name} threads the asteroid field unharmed.`, '');
  }
  return stamp(st, rec);
}
export function fireOptions(st, s) {
  const res = [];
  for (const t of st.ships) {
    if (!t.alive || t.side === s.side) continue;
    const ws = s.weapons.filter((w) => weaponReady(w) && canBear(st, s, w, t));
    if (ws.length) res.push({ target: t, weapons: ws });
  }
  return res;
}
function applyDamage(st, t, dmg, by) {
  t.hull = Math.max(0, t.hull - dmg);
  if (by) { by.dmgDealt += dmg; st.stats[by.side].dmg += dmg; }
  if (t.hull <= 0 && t.alive) {
    t.alive = false; st.stats[t.side].lost++;
    st.vp[other(t.side)] += t.c.pts;
    if (by) by.kills++;
    addLog(st, `${t.name} breaks apart! (+${t.c.pts} VP to ${FACTIONS[other(t.side)].short})`, 'kill');
    checkWipe(st);
  }
}
export function fire(st, s, target) {
  const recs = [];
  for (const w of s.weapons) {
    if (!target.alive || st.over) break;
    if (!weaponReady(w)) continue;
    const g = canBear(st, s, w, target); if (!g) continue;
    const t = hitNumber(st, w, g.d, target, s.order);
    const n = diceCount(w, s.order);
    const dice = []; for (let i = 0; i < n; i++) dice.push(st.rng.d6());
    let normal = 0, crits = 0;
    for (const d of dice) if (d >= t) { if (d === 6) crits++; else normal++; }
    const nebula = inNebula(st, target);
    const sh = w.pierce || nebula ? 0 : target.shields;
    const blocked = Math.min(normal, sh);
    if (!nebula) target.shields -= blocked;
    let dmg = normal - blocked + crits * 2;
    const critFx = [];
    for (let i = 0; i < crits; i++) {
      const cr = CRITS[st.rng.int(6)];
      critFx.push(cr.text);
      if (cr.id === 'fire') target.burning = true;
      else if (cr.id === 'engine') { target.engineDmg++; target.spd = Math.min(target.spd, maxSpeed(target)); }
      else if (cr.id === 'gun') { const gw = target.weapons[st.rng.int(target.weapons.length)]; gw.mod -= 2; }
      else if (cr.id === 'shield') { target.shieldDmg++; target.shields = Math.min(target.shields, maxShields(target)); }
      else if (cr.id === 'mag') dmg += 1;
    }
    if (crits) st.stats[s.side].crits += crits;
    w.fired = true; if (w.reload) w.cool = w.reload;
    const hullBefore = target.hull;
    const parts = [`${s.name} ${w.name} → ${target.name}: ${normal + crits} hit${normal + crits === 1 ? '' : 's'}`];
    if (blocked) parts.push(`${blocked} on shields`);
    if (dmg) parts.push(`${dmg} hull`);
    if (critFx.length) parts.push(critFx.join(', '));
    addLog(st, parts.join(' · '), dmg >= 3 ? 'heavy' : s.side);
    applyDamage(st, target, dmg, s);
    recs.push(stamp(st, { type: 'attack', ship: s, weapon: w, target, dice, t, normal, crits, blocked, dmg, critFx, hullBefore, hullAfter: target.hull, killed: !target.alive, nebula, pierce: !!w.pierce }));
  }
  return recs;
}
function checkWipe(st) {
  const a = st.ships.some((s) => s.alive && s.side === 'concord'), b = st.ships.some((s) => s.alive && s.side === 'cinder');
  if (!a || !b) { st.over = true; st.winner = a ? 'concord' : b ? 'cinder' : 'draw'; addLog(st, `${st.winner === 'draw' ? 'Mutual annihilation.' : FACTIONS[st.winner].name + ' holds the field!'}`, 'sys'); }
}
// Ends the current activation; returns a round-end record if the round rolled over.
export function endActivation(st) {
  const s = st.activeShip;
  if (s) { s.activated = true; if (s.order !== 'brace') s.order = null; }
  st.activeShip = null;
  if (st.over) return null;
  const next = other(st.toAct);
  if (unactivated(st, next).length) { st.toAct = next; return null; }
  if (unactivated(st, st.toAct).length) return null;
  return stamp(st, endRound(st));
}
function endRound(st) {
  const rec = { type: 'round', burns: [], beacons: [], round: st.round };
  for (const s of st.ships) {
    if (!s.alive || !s.burning) continue;
    const roll = st.rng.d6();
    applyDamage(st, s, 1, null);
    const out = roll >= 4; if (out) s.burning = false;
    rec.burns.push({ ship: s, out, roll, dead: !s.alive });
    addLog(st, `Fires aboard ${s.name}: 1 hull${out ? ', fires put out' : ', still burning'}.`, 'bad');
    if (st.over) return rec;
  }
  for (const b of st.beacons) {
    const near = (side) => st.ships.some((s) => s.alive && s.side === side && dist(s, b) < BEACON_R);
    const a = near('concord'), c = near('cinder');
    b.owner = a && !c ? 'concord' : c && !a ? 'cinder' : a && c ? 'contested' : null;
    if (b.owner === 'concord' || b.owner === 'cinder') { st.vp[b.owner] += 1; rec.beacons.push({ b, side: b.owner }); }
  }
  if (st.round >= MAX_ROUNDS) {
    st.over = true;
    st.winner = st.vp.concord > st.vp.cinder ? 'concord' : st.vp.cinder > st.vp.concord ? 'cinder' : 'draw';
    addLog(st, `Battle ends on points: ${st.vp.concord} – ${st.vp.cinder}.`, 'sys');
    return rec;
  }
  st.round++;
  for (const s of st.ships) {
    if (!s.alive) continue;
    s.activated = false;
    s.shields = s.braced ? Math.max(maxShields(s) * 2, 1) : maxShields(s);
    for (const w of s.weapons) { if (w.cool > 0) w.cool--; w.fired = false; }
  }
  for (const side of ['concord', 'cinder']) {
    const flag = st.ships.find((s) => s.side === side && s.c.flagship);
    st.cp[side] = 2 + (flag && flag.alive ? 1 : 0);
  }
  st.firstThisRound = st.round % 2 === 1 ? st.left : st.right;
  st.toAct = unactivated(st, st.firstThisRound).length ? st.firstThisRound : other(st.firstThisRound);
  addLog(st, `Round ${st.round}. ${FACTIONS[st.toAct].name} moves first.`, 'sys');
  return rec;
}

// ---------- AI ----------
function evalPose(st, s, o, order) {
  const pose = { x: o.x, y: o.y, h: o.h };
  const enemies = st.ships.filter((e) => e.alive && e.side !== s.side);
  let offense = 0;
  for (const w of s.weapons) {
    if (!weaponReady(w)) continue;
    let best = 0;
    for (const e of enemies) {
      const pv = preview(st, s, pose, w, e, order); if (!pv) continue;
      const v = pv.exp * (1 + 1.6 * pv.pKill) * (0.6 + e.c.pts / 10);
      if (v > best) best = v;
    }
    offense += best;
  }
  const covered = inNebula(st, pose) || inField(st, pose);
  const myShields = inNebula(st, pose) ? 0 : order === 'brace' ? maxShields(s) * 2 : maxShields(s);
  let danger = 0;
  for (const e of enemies) {
    const reach = maxSpeed(e) * 0.6;
    for (const w of e.weapons) {
      if (w.cool > 1) continue;
      const d = dist(e, pose); if (d > w.range + reach) continue;
      const b = angNorm(Math.atan2(pose.y - e.y, pose.x - e.x) - e.h);
      const arcF = arcOK(w.arc, b) ? 1 : 0.35;
      let t = w.flat || (d <= w.range * 0.4 ? 3 : d <= w.range * 0.75 ? 4 : 5); if (covered) t++;
      danger += damageDist(Math.max(1, w.dice + w.mod), Math.min(6, t), w.pierce ? 0 : myShields, w.pierce).exp * arcF * (e.activated ? 0.5 : 1);
    }
  }
  let pos = 0;
  const fx = pose.x + Math.cos(pose.h) * o.spd, fy = pose.y + Math.sin(pose.h) * o.spd;
  if (fx < 3 || fx > W - 3 || fy < 3 || fy > H - 3) pos -= 3;
  else if (fx < 9 || fx > W - 9 || fy < 9 || fy > H - 9) pos -= 0.9;
  if (inCircle({ x: fx, y: fy }, st.terrain.planet, 2)) pos -= 2;
  let near = null, nd = 1e9;
  for (const e of enemies) { const d = dist(pose, e); if (d < nd) { nd = d; near = e; } }
  if (near) {
    const b = Math.abs(angNorm(Math.atan2(near.y - pose.y, near.x - pose.x) - pose.h));
    if (s.c.style === 'broadside') pos += 1.0 * Math.max(0, 1 - Math.abs(b - Math.PI / 2) / (Math.PI / 2)) * (nd < 28 ? 1 : 0.4);
    else pos += 1.0 * Math.max(0, 1 - b / (Math.PI / 2));
    pos -= Math.abs(nd - s.c.pref) * 0.05;
  }
  const bw = s.c.beacon || 0.6;
  for (const bc of st.beacons) { const d = Math.hypot(bc.x - pose.x, bc.y - pose.y); if (d < BEACON_R - 0.5) pos += 0.8 * bw; else pos += Math.max(0, 0.25 - d * 0.008) * bw; }
  if (o.hazard) pos -= 0.9 * (s.hull <= 2 ? 3 : 1);
  if (covered) pos += 0.3;
  const score = offense - danger * 0.45 * s.c.caution * (s.hull / s.c.hull < 0.4 ? 1.6 : 1) + pos;
  return { score, offense, danger };
}
export function aiPlan(st, s) {
  const orders = [null];
  if (st.cp[s.side] > 0) orders.push('flank', 'about', 'lock', 'brace');
  let best = null;
  for (const ord of orders) {
    const opts = helmOptions(st, s, ord);
    for (const o of opts) {
      if (!o.valid) continue;
      const ev = evalPose(st, s, o, ord);
      const sc = ev.score - (ord ? 0.9 + (st.cp[s.side] <= 1 ? 0.5 : 0) : 0) + st.rng.next() * 0.2;
      if (!best || sc > best.score) best = { order: ord, opt: o, score: sc, offense: ev.offense };
    }
  }
  return best;
}
export function aiPickShip(st, side) {
  const mine = unactivated(st, side);
  let best = null;
  for (const s of mine) {
    const plan = aiPlan(st, s);
    const pri = plan.offense + (plan.offense < 0.5 ? s.c.size * 0.02 : 0);
    if (!best || pri > best.pri) best = { ship: s, plan, pri };
  }
  return best;
}
export function aiChooseTarget(st, s) {
  const opts = fireOptions(st, s);
  let best = null;
  for (const fo of opts) {
    let v = 0;
    for (const w of fo.weapons) { const pv = preview(st, s, s, w, fo.target, s.order); if (pv) v += pv.exp * (1 + 2 * pv.pKill) * (0.6 + fo.target.c.pts / 10); }
    if (!best || v > best.v) best = { target: fo.target, v };
  }
  return best ? best.target : null;
}
