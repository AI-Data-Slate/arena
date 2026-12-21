// Ironwake rules engine. Pure and deterministic: no DOM, no Math.random.
// Every state change pushes an animation event (with a state snapshot) onto B.events.
import { makeRng } from './rng.js';

export const BW = 1700, BH = 880, MAX_ROUNDS = 8;
export const R = Math.PI / 180;
export const norm = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const ARCS = { prow: [-45, 45], port: [-135, -45], stbd: [45, 135], turret: [-135, 135] };
export const ARC_NAMES = { prow: 'prow', port: 'port', stbd: 'starboard', turret: 'turret' };
export const ORDERS = {
  none: { name: 'Steady', key: '1', desc: 'Normal move, full gunnery. Free.' },
  flank: { name: 'Flank Speed', key: '2', desc: '+50% move and a wider turn, but guns fire at half dice.' },
  lock: { name: 'Lock On', key: '3', desc: 'Re-roll every missed die, but the helm is nearly locked (turn ×0.4).' },
  brace: { name: 'Brace', key: '4', desc: 'Until its next activation this ship saves each hull hit on 4+. Guns at half dice.' },
};

export const FACTIONS = [
  { key: 'concord', name: 'Hesperan Concord', short: 'Concord', color: '#62c6ff', dark: '#15405f', accent: '#ffd98a', engine: '#7fe3ff',
    doctrine: 'Line of battle. Deep shields and crushing broadsides on slow, stubborn hulls. Get alongside and stay there.' },
  { key: 'ember', name: 'Ember Throne', short: 'Ember', color: '#ff7b4d', dark: '#5f1c12', accent: '#ffc247', engine: '#ffb347',
    doctrine: 'Prow strike. Shield-piercing lances, torpedo spreads and bomber wings on fast hulls. Hit head-on, then slip away.' },
];

// w: [name, kind, arc, dice, range]
export const CLASSES = {
  bastion: { f: 0, name: 'Bastion', role: 'Battleship', size: 3, hull: 14, sh: 3, speed: 150, turn: 26, rad: 46, flak: 2,
    w: [['Port Battery', 'battery', 'port', 6, 400], ['Starboard Battery', 'battery', 'stbd', 6, 400], ['Dorsal Lance', 'lance', 'turret', 2, 460]] },
  warden: { f: 0, name: 'Warden', role: 'Cruiser', size: 2, hull: 10, sh: 2, speed: 185, turn: 34, rad: 36, flak: 1, torps: 2, torpStr: 4,
    w: [['Port Battery', 'battery', 'port', 4, 370], ['Starboard Battery', 'battery', 'stbd', 4, 370]] },
  lantern: { f: 0, name: 'Lantern', role: 'Frigate', size: 1, hull: 5, sh: 1, speed: 240, turn: 60, rad: 24, flak: 3,
    w: [['Turret Battery', 'battery', 'turret', 3, 320]] },
  pyre: { f: 1, name: 'Pyre', role: 'Carrier', size: 3, hull: 12, sh: 2, speed: 160, turn: 30, rad: 46, flak: 2, bombers: 3,
    w: [['Prow Lance', 'lance', 'prow', 3, 500], ['Port Battery', 'battery', 'port', 3, 340], ['Starboard Battery', 'battery', 'stbd', 3, 340]] },
  talon: { f: 1, name: 'Talon', role: 'Strike Cruiser', size: 2, hull: 8, sh: 2, speed: 215, turn: 42, rad: 34, flak: 1, torps: 2, torpStr: 4,
    w: [['Prow Lance', 'lance', 'prow', 2, 440], ['Port Battery', 'battery', 'port', 2, 300], ['Starboard Battery', 'battery', 'stbd', 2, 300]] },
  cinder: { f: 1, name: 'Cinder', role: 'Raider', size: 1, hull: 3, sh: 1, speed: 280, turn: 70, rad: 22, flak: 1, torps: 1, torpStr: 3,
    w: [['Prow Battery', 'battery', 'prow', 3, 280]] },
};

// [class, name, forward offset, lateral offset]
const FLEETS = [
  [['bastion', 'Resolute', 0, 0], ['warden', 'Aldermoor', 30, -175], ['warden', 'Vigil of Dawn', 30, 175], ['lantern', 'Brightwater', 110, -310], ['lantern', 'Kestrel Lamp', 110, 310]],
  [['pyre', 'Kiln of Stars', 0, 0], ['talon', 'Ashen Vow', 40, -170], ['talon', 'Redmaw', 40, 170], ['cinder', 'Flint', 120, -310], ['cinder', 'Sear', 150, 60], ['cinder', 'Spark', 120, 310]],
];

export const FIELDS = { random: 'Uncharted', open: 'Open void', belt: 'Asteroid belt', veil: 'Veil nebula' };
function makeMap(rng, field) {
  const top = rng.next() < 0.5;
  const planet = { x: BW / 2 - 220 + rng.next() * 440, y: top ? -70 : BH + 70, r: 170 + rng.next() * 50, hue: rng.int(4), top };
  const rocks = [];
  const centres = [];
  const nC = field === 'open' ? 1 : field === 'belt' ? 4 : field === 'veil' ? 1 : 2 + rng.int(2);
  for (let c = 0; c < nC; c++) {
    let cx, cy, tries = 0;
    do { cx = BW / 2 - 240 + rng.next() * 480; cy = 150 + rng.next() * (BH - 300); tries++; }
    while (tries < 24 && (Math.hypot(cx - planet.x, cy - planet.y) < planet.r + 150 || centres.some((q) => Math.hypot(q[0] - cx, q[1] - cy) < 250)));
    centres.push([cx, cy]);
    const n = 3 + rng.int(3);
    for (let i = 0; i < n; i++) {
      const a = rng.next() * 6.283, d = i === 0 ? 0 : 42 + rng.next() * 55;
      const r = 15 + rng.next() * 20;
      const pts = [];
      for (let k = 0; k < 10; k++) pts.push(0.7 + rng.next() * 0.4);
      rocks.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, r, pts, rot: rng.next() * 6.283 });
    }
  }
  const neb = [];
  const nN = field === 'open' ? 0 : field === 'belt' ? 0 : field === 'veil' ? 3 : 1 + rng.int(2);
  for (let i = 0; i < nN; i++) neb.push({ x: BW / 2 - 330 + rng.next() * 660, y: 170 + rng.next() * (BH - 340), rx: 150 + rng.next() * 70, ry: 95 + rng.next() * 50, rot: rng.next() * 3.14, hue: rng.int(3) });
  return { planet, rocks, neb };
}

export function createBattle(seed, leftFaction = 0, field = 'random') {
  const rng = makeRng(seed);
  const B = { seed, rng, round: 1, ships: [], ord: [], oid: 1, cp: [3, 3], first: 0, turn: 0, active: null, over: false, winner: null, reason: '',
    events: [], fac: [leftFaction, 1 - leftFaction], stats: [{ dmg: 0, lost: 0, volleys: 0, best: 0 }, { dmg: 0, lost: 0, volleys: 0, best: 0 }], startHull: [0, 0] };
  B.map = makeMap(rng, field);
  B.field = field;
  for (const side of [0, 1]) {
    const f = B.fac[side];
    for (const [ck, name, fx, fy] of FLEETS[f]) {
      const c = CLASSES[ck];
      const s = { id: B.ships.length, side, fac: f, cls: ck, name, cname: c.name, role: c.role, size: c.size, hull: c.hull, maxHull: c.hull, sh: c.sh, shNow: c.sh,
        speed: c.speed, turn: c.turn, rad: c.rad, flak: c.flak, torps: c.torps || 0, torpStr: c.torpStr || 0, bombers: c.bombers || 0,
        w: c.w.map(([n, k, arc, dice, range]) => ({ n, k, arc, dice, range, fired: false, off: false })),
        x: side === 0 ? 310 + fx : BW - 310 - fx, y: side === 0 ? BH / 2 + fy : BH / 2 - fy, h: side === 0 ? 0 : Math.PI,
        alive: true, done: false, order: null, braced: false, crit: { fire: false, eng: false, shd: false }, usedTorp: false, usedBomb: false };
      B.ships.push(s);
      B.startHull[side] += s.hull;
    }
  }
  B.first = rng.int(2);
  B.turn = B.first;
  B.events.push({ type: 'round', round: 1, first: B.first, snap: snap(B) });
  return B;
}

export function snap(B) {
  return { round: B.round, cp: [B.cp[0], B.cp[1]], turn: B.turn,
    ships: B.ships.map((s) => ({ x: s.x, y: s.y, h: s.h, hull: s.hull, sh: s.shNow, alive: s.alive, fire: s.crit.fire, eng: s.crit.eng, shd: s.crit.shd,
      wpn: s.w.some((w) => w.off), braced: s.braced, done: s.done, torps: s.torps, bombers: s.bombers })),
    ord: B.ord.map((o) => ({ id: o.id, kind: o.kind, side: o.side, x: o.x, y: o.y, h: o.h, str: o.str, target: o.target })) };
}

// ---------- geometry ----------
function segDist(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const l2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1);
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t));
}
export function losBlocked(B, x0, y0, x1, y1) {
  const m = B.map;
  if (segDist(m.planet.x, m.planet.y, x0, y0, x1, y1) < m.planet.r) return true;
  for (const r of m.rocks) if (segDist(r.x, r.y, x0, y0, x1, y1) < r.r * 0.85) return true;
  return false;
}
export function inNebula(B, x, y) {
  for (const n of B.map.neb) {
    const c = Math.cos(-n.rot), s = Math.sin(-n.rot);
    const dx = x - n.x, dy = y - n.y;
    const u = (dx * c - dy * s) / n.rx, v = (dx * s + dy * c) / n.ry;
    if (u * u + v * v <= 1) return true;
  }
  return false;
}
function hitsSolid(B, x, y, pad) {
  const m = B.map;
  if (Math.hypot(x - m.planet.x, y - m.planet.y) < m.planet.r + pad) return true;
  for (const r of m.rocks) if (Math.hypot(x - r.x, y - r.y) < r.r + pad) return true;
  return false;
}

// ---------- movement ----------
export function moveLimits(s, order) {
  let max = s.speed, turn = s.turn;
  if (s.crit.eng) { max *= 0.6; turn *= 0.6; }
  const min = max * 0.4;
  if (order === 'flank') { max *= 1.5; turn *= 1.3; }
  if (order === 'lock') turn *= 0.4;
  return { min, max, turn };
}
export function poseFor(s, brgDeg, dist) {
  const a = s.h + brgDeg * R;
  const x = s.x + Math.cos(a) * dist, y = s.y + Math.sin(a) * dist;
  const cx = s.x + Math.cos(s.h) * dist * 0.5, cy = s.y + Math.sin(s.h) * dist * 0.5;
  return { x, y, cx, cy, h: Math.atan2(y - cy, x - cx), brg: brgDeg, dist };
}
export function validPose(B, s, p) {
  const m = s.rad * 0.7 + 8;
  if (p.x < m || p.x > BW - m || p.y < m || p.y > BH - m) return false;
  if (hitsSolid(B, p.x, p.y, s.rad * 0.7)) return false;
  for (const o of B.ships) if (o.alive && o !== s && Math.hypot(o.x - p.x, o.y - p.y) < (o.rad + s.rad) * 0.8) return false;
  for (let i = 1; i < 6; i++) {
    const t = i / 6, u = 1 - t;
    const x = u * u * s.x + 2 * u * t * p.cx + t * t * p.x, y = u * u * s.y + 2 * u * t * p.cy + t * t * p.y;
    if (hitsSolid(B, x, y, s.rad * 0.45)) return false;
  }
  return true;
}
export function anyValidMove(B, s, order) {
  const L = moveLimits(s, order);
  for (let bi = -4; bi <= 4; bi++) for (let di = 0; di <= 4; di++) if (validPose(B, s, poseFor(s, (L.turn * bi) / 4, L.min + ((L.max - L.min) * di) / 4))) return true;
  return false;
}
function beginActivation(B, s, order) {
  s.braced = false;
  if (order && order !== 'none' && B.cp[s.side] > 0) { B.cp[s.side]--; s.order = order; } else s.order = 'none';
  if (s.order === 'brace') s.braced = true;
  B.active = s.id;
}
export function commitMove(B, s, order, brg, dist) {
  if (order !== 'none' && B.cp[s.side] <= 0) order = 'none';
  const L = moveLimits(s, order);
  const p = poseFor(s, clamp(brg, -L.turn, L.turn), clamp(dist, L.min, L.max));
  if (!validPose(B, s, p)) return false;
  beginActivation(B, s, order);
  const ev = { type: 'move', id: s.id, order: s.order, x0: s.x, y0: s.y, h0: s.h, cx: p.cx, cy: p.cy, x1: p.x, y1: p.y, h1: p.h, dist: p.dist };
  s.x = p.x; s.y = p.y; s.h = p.h;
  ev.snap = snap(B);
  B.events.push(ev);
  return true;
}
export function emergencyTurn(B, s) {
  beginActivation(B, s, 'none');
  const want = Math.atan2(BH / 2 - s.y, BW / 2 - s.x);
  const h1 = s.h + clamp(norm(want - s.h), -Math.PI / 2, Math.PI / 2);
  const ev = { type: 'move', id: s.id, order: 'none', x0: s.x, y0: s.y, h0: s.h, cx: s.x, cy: s.y, x1: s.x, y1: s.y, h1, dist: 0, emergency: true };
  s.h = h1;
  ev.snap = snap(B);
  B.events.push(ev);
}

// ---------- gunnery ----------
export function shot(B, s, w, t, pose) {
  if (w.off || (w.fired && !(pose && pose.any))) return null;
  const px = pose ? pose.x : s.x, py = pose ? pose.y : s.y, ph = pose ? pose.h : s.h;
  const order = pose && pose.order !== undefined ? pose.order : s.order;
  const dx = t.x - px, dy = t.y - py, d = Math.hypot(dx, dy);
  if (d > w.range) return null;
  const rel = norm(Math.atan2(dy, dx) - ph) / R;
  const a = ARCS[w.arc];
  if (rel < a[0] || rel > a[1]) return null;
  if (losBlocked(B, px, py, t.x, t.y)) return null;
  const close = d <= w.range * 0.5;
  const rake = Math.abs(norm(Math.atan2(-dy, -dx) - t.h)) / R >= 135;
  const cover = inNebula(B, t.x, t.y);
  let need;
  if (w.k === 'lance') need = 4;
  else { need = close ? 3 : 4; if (t.size === 1 && !close) need++; }
  if (rake) need--;
  if (cover) need++;
  need = clamp(need, 2, 6);
  let dice = w.dice;
  if (order === 'flank' || order === 'brace') dice = Math.ceil(dice / 2);
  return { w, need, dice, d, close, rake, cover, reroll: order === 'lock', pierce: w.k === 'lance', small: t.size === 1 && !close && w.k !== 'lance' };
}
function binom(n, p) {
  let a = [1];
  for (let i = 0; i < n; i++) {
    const b = new Array(a.length + 1).fill(0);
    for (let k = 0; k < a.length; k++) { b[k] += a[k] * (1 - p); b[k + 1] += a[k] * p; }
    a = b;
  }
  return a;
}
function conv(a, b) {
  const o = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) o[i + j] += a[i] * b[j];
  return o;
}
// Everything that bears on t from s (optionally from a hypothetical pose), with exact odds.
export function volley(B, s, t, pose) {
  const shots = [];
  let bat = [1], lan = [1];
  for (const w of s.w) {
    const sh = shot(B, s, w, t, pose);
    if (!sh) continue;
    let p = (7 - sh.need) / 6;
    if (sh.reroll) p = p * (2 - p);
    sh.p = p;
    shots.push(sh);
    const d = binom(sh.dice, p);
    if (sh.pierce) lan = conv(lan, d); else bat = conv(bat, d);
  }
  if (!shots.length) return { shots, exp: 0, pKill: 0, pAny: 0 };
  const shl = t.shNow || 0;
  const bd = new Array(Math.max(1, bat.length - shl)).fill(0);
  for (let k = 0; k < bat.length; k++) bd[Math.max(0, k - shl)] += bat[k];
  let dist = conv(bd, lan);
  if (t.braced) {
    const o = new Array(dist.length).fill(0);
    for (let k = 0; k < dist.length; k++) { const b = binom(k, 0.5); for (let j = 0; j <= k; j++) o[j] += dist[k] * b[j]; }
    dist = o;
  }
  let exp = 0, pKill = 0;
  for (let k = 0; k < dist.length; k++) { exp += k * dist[k]; if (k >= t.hull) pKill += dist[k]; }
  return { shots, exp, pKill, pAny: 1 - dist[0] };
}

const CRIT_NAMES = { fire: 'FIRE ABOARD', eng: 'ENGINES HIT', wpn: 'WEAPON KNOCKED OUT', shd: 'SHIELDS DOWN', mag: 'MAGAZINE HIT' };
function applyDamage(B, t, dmg, sixes, bySide) {
  const rng = B.rng;
  const saves = [];
  if (t.braced && dmg > 0) {
    let saved = 0;
    for (let i = 0; i < dmg; i++) { const v = rng.d6(); saves.push({ v, hit: v >= 4 }); if (v >= 4) saved++; }
    dmg -= saved;
    sixes = Math.min(sixes, dmg);
  }
  const crits = [];
  t.hull -= dmg;
  for (let i = 0; i < sixes && t.hull > 0; i++) {
    const c = rng.d6();
    if (c <= 2) { t.crit.fire = true; crits.push(CRIT_NAMES.fire); }
    else if (c === 3) { t.crit.eng = true; crits.push(CRIT_NAMES.eng); }
    else if (c === 4) { const ws = t.w.filter((w) => !w.off); if (ws.length) { rng.pick(ws).off = true; crits.push(CRIT_NAMES.wpn); } }
    else if (c === 5) { t.crit.shd = true; t.shNow = 0; crits.push(CRIT_NAMES.shd); }
    else { t.hull -= 2; dmg += 2; crits.push(CRIT_NAMES.mag); }
  }
  if (bySide != null) { B.stats[bySide].dmg += dmg; if (dmg > B.stats[bySide].best) B.stats[bySide].best = dmg; }
  let killed = false;
  if (t.hull <= 0) { t.hull = 0; t.alive = false; killed = true; B.stats[t.side].lost++; }
  return { dmg, crits, saves, killed };
}
function setOver(B, winner, reason) {
  if (B.over) return;
  B.over = true; B.winner = winner; B.reason = reason; B.active = null;
  B.events.push({ type: 'over', winner, reason, snap: snap(B) });
}
function checkAnnihilation(B) {
  const a0 = B.ships.some((s) => s.alive && s.side === 0), a1 = B.ships.some((s) => s.alive && s.side === 1);
  if (a0 && a1) return;
  if (!a0 && !a1) setOver(B, 'draw', 'Both fleets are wrecks.');
  else setOver(B, a0 ? 0 : 1, 'The enemy fleet is destroyed to the last hull.');
}
export function fire(B, s, t) {
  if (B.over || !t.alive) return null;
  const v = volley(B, s, t);
  if (!v.shots.length) return null;
  const rng = B.rng;
  const groups = [];
  let dmg = 0, sixes = 0;
  for (const sh of v.shots) {
    const dice = [];
    let hits = 0, six = 0;
    for (let i = 0; i < sh.dice; i++) {
      let val = rng.d6(), rr = false;
      if (val < sh.need && sh.reroll) { val = rng.d6(); rr = true; }
      const hit = val >= sh.need;
      if (hit) { hits++; if (val === 6) six++; }
      dice.push({ v: val, hit, rr });
    }
    let blocked = 0;
    if (!sh.pierce) {
      blocked = Math.min(hits, t.shNow);
      t.shNow -= blocked;
      let left = blocked;
      for (const d of dice.filter((q) => q.hit).sort((a, b) => a.v - b.v)) { if (left-- > 0) d.blk = true; }
    }
    const d = hits - blocked;
    dmg += d;
    sixes += Math.min(d, six);
    sh.w.fired = true;
    groups.push({ n: sh.w.n, k: sh.w.k, arc: sh.w.arc, need: sh.need, dice, hits, blocked, dmg: d, close: sh.close, rake: sh.rake, cover: sh.cover, reroll: sh.reroll, small: sh.small });
  }
  const res = applyDamage(B, t, dmg, sixes, s.side);
  B.stats[s.side].volleys++;
  B.events.push({ type: 'volley', id: s.id, tid: t.id, groups, ...res, snap: snap(B) });
  if (res.killed) B.events.push({ type: 'destroyed', id: t.id, snap: snap(B) });
  checkAnnihilation(B);
  return res;
}

// ---------- ordnance ----------
export function torpTarget(B, s, pose) {
  const px = pose ? pose.x : s.x, py = pose ? pose.y : s.y, ph = pose ? pose.h : s.h;
  const c = Math.cos(ph), sn = Math.sin(ph);
  let best = null, bd = 1e9, friendD = 1e9;
  for (const t of B.ships) {
    if (!t.alive || t === s) continue;
    const dx = t.x - px, dy = t.y - py;
    const along = dx * c + dy * sn, lat = Math.abs(-dx * sn + dy * c);
    if (along < 0 || along > 540 || lat > t.rad * 0.7) continue;
    if (t.side === s.side) friendD = Math.min(friendD, along);
    else if (along < bd) { bd = along; best = t; }
  }
  if (!best || friendD < bd) return null;
  for (let k = 30; k < bd - best.rad; k += 20) if (hitsSolid(B, px + c * k, py + sn * k, 4)) return null;
  return best;
}
export function launchTorps(B, s) {
  if (B.over || s.torps <= 0 || s.usedTorp) return false;
  s.torps--; s.usedTorp = true;
  const o = { id: B.oid++, kind: 'torp', side: s.side, from: s.id, x: s.x + Math.cos(s.h) * s.rad * 0.9, y: s.y + Math.sin(s.h) * s.rad * 0.9, h: s.h, str: s.torpStr, life: 3 };
  B.ord.push(o);
  B.events.push({ type: 'launch', id: s.id, oid: o.id, kind: 'torp', snap: snap(B) });
  runOrd(B, o, 170, true);
  return true;
}
export function launchBombers(B, s, t) {
  if (B.over || s.bombers <= 0 || s.usedBomb || !t.alive) return false;
  s.bombers--; s.usedBomb = true;
  const o = { id: B.oid++, kind: 'bomber', side: s.side, from: s.id, x: s.x, y: s.y, h: Math.atan2(t.y - s.y, t.x - s.x), str: 3, life: 6, target: t.id };
  B.ord.push(o);
  B.events.push({ type: 'launch', id: s.id, oid: o.id, kind: 'bomber', tid: t.id, snap: snap(B) });
  runOrd(B, o, 190, true);
  return true;
}
function removeOrd(B, o) { o.dead = true; B.ord = B.ord.filter((q) => !q.dead); }
function runOrd(B, o, dist, first) {
  const x0 = o.x, y0 = o.y;
  let hit = null, gone = false;
  if (o.kind === 'bomber') {
    let t = B.ships[o.target];
    if (!t || !t.alive) {
      t = null;
      let bd = 1e9;
      for (const q of B.ships) if (q.alive && q.side !== o.side) { const d = Math.hypot(q.x - o.x, q.y - o.y); if (d < bd) { bd = d; t = q; } }
      if (!t) { removeOrd(B, o); B.events.push({ type: 'ordGone', oid: o.id, x: o.x, y: o.y, snap: snap(B) }); return; }
      o.target = t.id;
    }
  }
  const step = 6;
  for (let tr = 0; tr < dist; tr += step) {
    if (o.kind === 'bomber') {
      const t = B.ships[o.target];
      o.h = Math.atan2(t.y - o.y, t.x - o.x);
      o.x += Math.cos(o.h) * step; o.y += Math.sin(o.h) * step;
      if (Math.hypot(t.x - o.x, t.y - o.y) < t.rad * 0.6 + 8) { hit = t; break; }
    } else {
      o.x += Math.cos(o.h) * step; o.y += Math.sin(o.h) * step;
      if (o.x < -10 || o.x > BW + 10 || o.y < -10 || o.y > BH + 10 || hitsSolid(B, o.x, o.y, 2)) { gone = true; break; }
      for (const t of B.ships) if (t.alive && !(first && t.id === o.from) && Math.hypot(t.x - o.x, t.y - o.y) < t.rad * 0.75 + 6) { hit = t; break; }
      if (hit) break;
    }
  }
  B.events.push({ type: 'ordMove', oid: o.id, kind: o.kind, side: o.side, x0, y0, x1: o.x, y1: o.y, h: o.h, snap: snap(B) });
  if (hit) ordAttack(B, o, hit);
  else if (gone) { removeOrd(B, o); B.events.push({ type: 'ordGone', oid: o.id, x: o.x, y: o.y, snap: snap(B) }); }
}
function ordAttack(B, o, t) {
  const rng = B.rng;
  const flak = [];
  let down = 0;
  for (let i = 0; i < t.flak; i++) { const v = rng.d6(); const hit = v >= 5; flak.push({ v, hit }); if (hit) down++; }
  const n = Math.max(0, o.str - down);
  const need = o.kind === 'torp' && t.size === 1 ? 5 : 4;
  const dice = [];
  let hits = 0, six = 0;
  for (let i = 0; i < n; i++) { const v = rng.d6(); const hit = v >= need; if (hit) { hits++; if (v === 6) six++; } dice.push({ v, hit }); }
  const res = applyDamage(B, t, hits, six, t.side === o.side ? null : o.side);
  removeOrd(B, o);
  B.events.push({ type: 'ordHit', oid: o.id, kind: o.kind, side: o.side, tid: t.id, flak, need, dice, hits, down, ...res, x: o.x, y: o.y, snap: snap(B) });
  if (res.killed) B.events.push({ type: 'destroyed', id: t.id, snap: snap(B) });
  checkAnnihilation(B);
}

// ---------- turn structure ----------
const hasUndone = (B, side) => B.ships.some((q) => q.alive && q.side === side && !q.done);
export function endActivation(B, s) {
  if (s) { s.done = true; s.order = null; }
  B.active = null;
  if (B.over) return;
  const side = s ? s.side : B.turn, other = 1 - side;
  if (hasUndone(B, other)) B.turn = other;
  else if (hasUndone(B, side)) B.turn = side;
  else endRound(B);
}
export const hullFrac = (B, side) => B.ships.reduce((a, s) => a + (s.alive && s.side === side ? s.hull : 0), 0) / B.startHull[side];
function endRound(B) {
  const rng = B.rng;
  if (B.ord.length || B.ships.some((s) => s.alive && (s.crit.fire || s.crit.eng || s.crit.shd || s.w.some((w) => w.off)))) B.events.push({ type: 'endphase', snap: snap(B) });
  for (const o of [...B.ord]) {
    if (o.dead) continue;
    runOrd(B, o, o.kind === 'torp' ? 320 : 380, false);
    if (B.over) return;
    if (!o.dead && --o.life <= 0) { removeOrd(B, o); B.events.push({ type: 'ordGone', oid: o.id, x: o.x, y: o.y, snap: snap(B) }); }
  }
  for (const s of B.ships) {
    if (!s.alive) continue;
    const notes = [];
    let killed = false;
    if (s.crit.fire) {
      if (rng.d6() <= 3) { s.hull--; B.stats[1 - s.side].dmg++; notes.push('FIRE −1'); if (s.hull <= 0) { s.hull = 0; s.alive = false; killed = true; B.stats[s.side].lost++; } }
      else { s.crit.fire = false; notes.push('FIRE OUT'); }
    }
    if (!killed) {
      if (s.crit.eng && rng.d6() >= 4) { s.crit.eng = false; notes.push('ENGINES RESTORED'); }
      if (s.crit.shd && rng.d6() >= 4) { s.crit.shd = false; notes.push('SHIELDS RESTORED'); }
      for (const w of s.w) if (w.off && rng.d6() >= 4) { w.off = false; notes.push('WEAPON BACK ONLINE'); }
    }
    if (notes.length) B.events.push({ type: 'dc', id: s.id, notes, burn: notes[0] === 'FIRE −1', snap: snap(B) });
    if (killed) B.events.push({ type: 'destroyed', id: s.id, snap: snap(B) });
  }
  checkAnnihilation(B);
  if (B.over) return;
  for (const s of B.ships) { s.shNow = s.crit.shd ? 0 : s.sh; s.done = false; s.usedTorp = false; s.usedBomb = false; for (const w of s.w) w.fired = false; }
  const f0 = hullFrac(B, 0), f1 = hullFrac(B, 1);
  if (f0 <= 0.25 || f1 <= 0.25 || B.round >= MAX_ROUNDS) {
    const broke = f0 <= 0.25 || f1 <= 0.25;
    if (Math.abs(f0 - f1) < 0.015) setOver(B, 'draw', 'Both fleets limp away with honours even.');
    else setOver(B, f0 > f1 ? 0 : 1, broke ? 'The shattered enemy fleet breaks off and runs.' : 'Night falls on the battle line. The stronger fleet holds the field.');
    return;
  }
  B.round++;
  for (const side of [0, 1]) B.cp[side] = B.ships.some((s) => s.alive && s.side === side && s.size === 3) ? 3 : 2;
  B.first = 1 - B.first;
  B.turn = B.first;
  B.events.push({ type: 'round', round: B.round, first: B.first, snap: snap(B) });
}

// ---------- AI admiral ----------
function weaponExp(sh, t) {
  let p = (7 - sh.need) / 6;
  if (sh.reroll) p = p * (2 - p);
  let e = sh.dice * p;
  if (!sh.pierce) e = Math.max(e * 0.25, e - (t.shNow || 0) * 0.85);
  if (t.braced) e *= 0.5;
  return e;
}
function scorePose(B, s, p, order) {
  const foes = B.ships.filter((q) => q.alive && q.side !== s.side);
  const pose = { x: p.x, y: p.y, h: p.h, order };
  let off = 0;
  for (const w of s.w) {
    if (w.off || w.fired) continue;
    let best = 0;
    for (const t of foes) {
      const sh = shot(B, s, w, t, pose);
      if (!sh) continue;
      let e = weaponExp(sh, t);
      e *= 1 + 0.4 * (1 - t.hull / t.maxHull);
      if (e >= t.hull) e += 1.5;
      if (e > best) best = e;
    }
    off += best;
  }
  const me = { x: p.x, y: p.y, h: p.h, size: s.size, rad: s.rad };
  let thr = 0, near = 1e9, stern = 0;
  for (const e of foes) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < near) near = d;
    let dice = 0;
    for (const w of e.w) {
      if (w.off) continue;
      dice += w.dice;
      const sh = shot(B, e, w, me, { x: e.x, y: e.y, h: e.h, order: null, any: true });
      if (sh) thr += ((sh.dice * (7 - sh.need)) / 6) * 0.5;
    }
    if (!e.done && d < 430) thr += dice * 0.12;
    const rel = Math.abs(norm(Math.atan2(e.y - p.y, e.x - p.x) - p.h)) / R;
    if (rel > 135 && d < 380) stern++;
  }
  let sc = off - thr * (order === 'brace' ? 0.5 : 1) * 0.5 - stern * 0.6;
  if (off < 0.3) sc -= near / 150; else sc -= Math.max(0, near - 280) / 800;
  if (near < 110) sc -= 1;
  if (p.x < 100 || p.x > BW - 100 || p.y < 100 || p.y > BH - 100) sc -= 1.5;
  for (const o of B.ord) {
    if (o.kind !== 'torp') continue;
    if (segDist(p.x, p.y, o.x, o.y, o.x + Math.cos(o.h) * 340, o.y + Math.sin(o.h) * 340) < s.rad + 12) sc -= o.str * 0.5;
  }
  if (s.torps > 0 && !s.usedTorp && torpTarget(B, s, pose)) sc += s.torpStr * 0.4;
  if (order !== 'none') sc -= 0.45;
  return sc + B.rng.next() * 0.04;
}
function planFor(B, s) {
  const orders = ['none'];
  if (B.cp[s.side] > 0) { orders.push('flank', 'lock'); if (s.hull <= s.maxHull * 0.5) orders.push('brace'); }
  let best = null;
  for (const order of orders) {
    const L = moveLimits(s, order);
    for (let bi = -3; bi <= 3; bi++) for (let di = 0; di <= 3; di++) {
      const p = poseFor(s, (L.turn * bi) / 3, L.min + ((L.max - L.min) * di) / 3);
      if (!validPose(B, s, p)) continue;
      const sc = scorePose(B, s, p, order);
      if (!best || sc > best.sc) best = { s, order, p, sc };
    }
  }
  return best || { s, emergency: true, sc: -99 };
}
function aiFire(B, s) {
  for (let g = 0; g < 4 && !B.over; g++) {
    let best = null;
    for (const t of B.ships) {
      if (!t.alive || t.side === s.side) continue;
      const v = volley(B, s, t);
      if (!v.shots.length) continue;
      const sc = v.exp + 2.5 * v.pKill + 0.3 * (1 - t.hull / t.maxHull);
      if (!best || sc > best.sc) best = { t, sc };
    }
    if (!best) break;
    fire(B, s, best.t);
  }
  if (B.over) return;
  if (s.torps > 0 && !s.usedTorp && torpTarget(B, s)) launchTorps(B, s);
  if (B.over) return;
  if (s.bombers > 0 && !s.usedBomb) {
    let best = null;
    for (const t of B.ships) {
      if (!t.alive || t.side === s.side) continue;
      const d = Math.hypot(t.x - s.x, t.y - s.y);
      if (d > 950) continue;
      const sc = t.size * 1.2 - t.flak * 0.8 + (1 - t.hull / t.maxHull) * 2 - d / 900;
      if (!best || sc > best.sc) best = { t, sc };
    }
    if (best) launchBombers(B, s, best.t);
  }
}
export function aiTakeActivation(B, side) {
  if (B.over) return;
  const mine = B.ships.filter((s) => s.alive && s.side === side && !s.done);
  if (!mine.length) { endActivation(B, null); return; }
  let best = null;
  for (const s of mine) { const plan = planFor(B, s); if (!best || plan.sc > best.sc) best = plan; }
  const s = best.s;
  if (best.emergency) emergencyTurn(B, s); else commitMove(B, s, best.order, best.p.brg, best.p.dist);
  aiFire(B, s);
  endActivation(B, s);
}
