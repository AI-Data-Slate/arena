// Canvas view: star map, miniatures, previews and all the fireworks. Visual randomness only.
import { BW, BH, R, ARCS, FACTIONS, ORDERS, norm } from './rules.js';

export const V = { W: 0, H: 0, dpr: 1, cam: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, s: 1, rot: false }, ships: [], ord: [], parts: [], beams: [], shells: [], rings: [],
  floats: [], debris: [], flares: [], shake: 0, time: 0, bg: null, B: null, focus: null };
export const hooks = { tray: () => {}, settle: () => {}, log: () => {}, sync: () => {}, sfx: () => {}, banner: () => {} };
let canvas, ctx;
const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
const TAU = Math.PI * 2;

export function initView(cv) { canvas = cv; ctx = cv.getContext('2d'); }
export function setBattle(B) {
  V.B = B;
  V.ships = B.ships.map((s) => ({ x: s.x, y: s.y, h: s.h, hull: s.hull, sh: s.shNow, alive: true, fire: false, eng: false, shd: false, wpn: false, braced: false, done: false, torps: s.torps, bombers: s.bombers, thrust: 0, flash: 0 }));
  V.wrecks = [];
  V.ord = []; V.parts = []; V.beams = []; V.shells = []; V.rings = []; V.floats = []; V.debris = []; V.flares = []; V.shake = 0; V.focus = null;
  V.round = 1; V.cp = [3, 3];
  buildBg();
}
export function applySnap(sn) {
  for (let i = 0; i < sn.ships.length; i++) Object.assign(V.ships[i], sn.ships[i]);
  V.ord = sn.ord.map((o) => ({ ...o }));
  V.round = sn.round; V.cp = sn.cp;
}
export function resize(ins) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = window.innerWidth, H = window.innerHeight;
  V.W = W; V.H = H; V.dpr = dpr;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const aw = W - ins.l - ins.r, ah = H - ins.t - ins.b;
  const rot = H > W * 1.1;
  const cx = ins.l + aw / 2, cy = ins.t + ah / 2;
  const c = V.cam;
  c.rot = rot;
  if (!rot) { const s = Math.min(aw / BW, ah / BH); c.s = s; c.a = s; c.b = 0; c.c = 0; c.d = s; c.e = cx - (BW / 2) * s; c.f = cy - (BH / 2) * s; }
  else { const s = Math.min(aw / BH, ah / BW); c.s = s; c.a = 0; c.b = -s; c.c = s; c.d = 0; c.e = cx - (BH / 2) * s; c.f = cy + (BW / 2) * s; }
  if (V.B) buildBg();
}
export const w2s = (x, y) => { const c = V.cam; return [c.a * x + c.c * y + c.e, c.b * x + c.d * y + c.f]; };
export const s2w = (sx, sy) => { const c = V.cam; return c.rot ? [(c.f - sy) / c.s, (sx - c.e) / c.s] : [(sx - c.e) / c.s, (sy - c.f) / c.s]; };
function worldT(g, sx = 0, sy = 0) { const c = V.cam, d = V.dpr; g.setTransform(d * c.a, d * c.b, d * c.c, d * c.d, d * (c.e + sx), d * (c.f + sy)); }

// ---------- static background ----------
const PLANETS = [['#4aa3c7', '#0b2233', '#8fe0ff'], ['#c98455', '#2e1509', '#ffc9a0'], ['#9a7fd0', '#1b1030', '#d6c2ff'], ['#a5b86a', '#1c2410', '#e4f5b0']];
const NEBS = [[150, 90, 255], [60, 190, 200], [255, 90, 150]];
function buildBg() {
  const B = V.B;
  if (!canvas.width) return;
  const bg = V.bg || (V.bg = document.createElement('canvas'));
  bg.width = canvas.width; bg.height = canvas.height;
  const g = bg.getContext('2d');
  let seed = 0;
  for (const ch of String(B.seed)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rr = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  const gr = g.createRadialGradient(V.W * 0.5, V.H * 0.45, 50, V.W * 0.5, V.H * 0.5, Math.max(V.W, V.H) * 0.8);
  gr.addColorStop(0, '#0c1424'); gr.addColorStop(1, '#03050a');
  g.fillStyle = gr; g.fillRect(0, 0, V.W, V.H);
  for (let i = 0; i < 420; i++) {
    const x = rr() * V.W, y = rr() * V.H, m = rr();
    g.globalAlpha = 0.25 + rr() * 0.7;
    g.fillStyle = m > 0.93 ? '#ffd9a8' : m > 0.86 ? '#a8d4ff' : '#ffffff';
    const sz = m > 0.97 ? 1.8 : rr() < 0.25 ? 1.2 : 0.7;
    g.beginPath(); g.arc(x, y, sz, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  worldT(g);
  // nebulae
  g.globalCompositeOperation = 'lighter';
  for (const n of B.map.neb) {
    const col = NEBS[n.hue];
    g.save(); g.translate(n.x, n.y); g.rotate(n.rot);
    for (let i = 0; i < 16; i++) {
      const a = rr() * TAU, d = Math.sqrt(rr()) * 0.7;
      const x = Math.cos(a) * d * n.rx, y = Math.sin(a) * d * n.ry, r = 50 + rr() * 80;
      const q = g.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0.13)`); q.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    g.restore();
  }
  g.globalCompositeOperation = 'source-over';
  // table: plate, grid, frame
  g.fillStyle = 'rgba(40,70,120,0.10)'; g.fillRect(0, 0, BW, BH);
  g.lineWidth = 1;
  for (let x = 100; x < BW; x += 100) { g.strokeStyle = x % 400 === 0 ? 'rgba(130,180,240,0.13)' : 'rgba(130,180,240,0.055)'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, BH); g.stroke(); }
  for (let y = 100; y < BH; y += 100) { g.strokeStyle = y % 500 === 0 ? 'rgba(130,180,240,0.13)' : 'rgba(130,180,240,0.055)'; g.beginPath(); g.moveTo(0, y); g.lineTo(BW, y); g.stroke(); }
  g.strokeStyle = 'rgba(130,180,240,0.4)'; g.lineWidth = 2; g.strokeRect(0, 0, BW, BH);
  g.strokeStyle = 'rgba(255,217,138,0.8)'; g.lineWidth = 4;
  for (const [x, y, dx, dy] of [[0, 0, 1, 1], [BW, 0, -1, 1], [0, BH, 1, -1], [BW, BH, -1, -1]]) { g.beginPath(); g.moveTo(x + dx * 46, y); g.lineTo(x, y); g.lineTo(x, y + dy * 46); g.stroke(); }
  for (let x = 100; x < BW; x += 100) { g.fillStyle = 'rgba(130,180,240,0.5)'; g.fillRect(x - 1, 0, 2, x % 400 === 0 ? 14 : 7); g.fillRect(x - 1, BH - (x % 400 === 0 ? 14 : 7), 2, x % 400 === 0 ? 14 : 7); }
  for (const n of B.map.neb) {
    const col = NEBS[n.hue];
    g.save(); g.translate(n.x, n.y); g.rotate(n.rot);
    g.setLineDash([10, 10]); g.lineWidth = 1.5; g.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},0.4)`;
    g.beginPath(); g.ellipse(0, 0, n.rx, n.ry, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    g.restore();
  }
  // planet
  const p = B.map.planet, pc = PLANETS[p.hue];
  const at = g.createRadialGradient(p.x, p.y, p.r * 0.95, p.x, p.y, p.r * 1.16);
  at.addColorStop(0, pc[2] + '66'); at.addColorStop(1, pc[2] + '00');
  g.fillStyle = at; g.beginPath(); g.arc(p.x, p.y, p.r * 1.16, 0, TAU); g.fill();
  const pg = g.createRadialGradient(p.x - p.r * 0.45, p.y + (p.top ? 0.55 : -0.55) * p.r, p.r * 0.1, p.x, p.y, p.r);
  pg.addColorStop(0, pc[0]); pg.addColorStop(1, pc[1]);
  g.fillStyle = pg; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill();
  g.save(); g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.clip();
  for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(255,255,255,${0.02 + rr() * 0.06})`; const yy = p.y - p.r + rr() * p.r * 2; g.beginPath(); g.ellipse(p.x, yy, p.r * 1.2, 6 + rr() * 16, rr() * 0.2 - 0.1, 0, TAU); g.fill(); }
  g.restore();
  // asteroids
  for (const r of B.map.rocks) {
    g.save(); g.translate(r.x, r.y);
    const q = g.createLinearGradient(-r.r, -r.r, r.r, r.r);
    q.addColorStop(0, '#9a8c7e'); q.addColorStop(1, '#2a2420');
    g.fillStyle = q; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 2;
    g.beginPath();
    for (let k = 0; k < r.pts.length; k++) { const a = r.rot + (k / r.pts.length) * TAU, d = r.r * r.pts[k]; if (k) g.lineTo(Math.cos(a) * d, Math.sin(a) * d); else g.moveTo(Math.cos(a) * d, Math.sin(a) * d); }
    g.closePath(); g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 8 * V.dpr; g.fill(); g.shadowBlur = 0; g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(rnd2(rr) * r.r * 0.45, rnd2(rr) * r.r * 0.45, r.r * (0.1 + rr() * 0.12), 0, TAU); g.fill(); }
    g.restore();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}
const rnd2 = (rr) => rr() * 2 - 1;

// ---------- ship art ----------
const SHAPES = {
  bastion: { o: [[1.22, 0], [1.08, 0.1], [0.82, 0.14], [0.72, 0.3], [0.22, 0.34], [0.12, 0.44], [-0.5, 0.44], [-0.6, 0.3], [-0.95, 0.36], [-1.1, 0.2], [-1.1, 0]], tur: [[0.5, 0], [0.05, 0], [-0.4, 0]], eng: [[-1.1, 0.11, 0.13], [-1.1, -0.11, 0.13], [-0.97, 0.3, 0.08], [-0.97, -0.3, 0.08]], ports: [-0.4, -0.2, 0, 0.35, 0.55] },
  warden: { o: [[1.15, 0], [1.12, 0.22], [0.86, 0.26], [0.76, 0.14], [0.3, 0.2], [0.2, 0.38], [-0.55, 0.38], [-0.7, 0.22], [-1.0, 0.27], [-1.06, 0]], tur: [[0.5, 0], [-0.25, 0]], eng: [[-1.05, 0.13, 0.13], [-1.05, -0.13, 0.13]], ports: [-0.45, -0.2, 0.05] },
  lantern: { o: [[1.12, 0], [0.7, 0.16], [0.2, 0.22], [0.0, 0.42], [-0.6, 0.44], [-0.7, 0.22], [-1.0, 0.2], [-1.0, 0]], tur: [[0.15, 0]], eng: [[-1.0, 0.1, 0.15], [-1.0, -0.1, 0.15]], ports: [] },
  pyre: { o: [[0.45, 0], [1.25, 0.17], [1.2, 0.32], [0.55, 0.38], [0.2, 0.54], [-0.6, 0.58], [-0.9, 0.38], [-1.1, 0.3], [-1.0, 0]], tur: [[0.1, 0], [-0.5, 0]], eng: [[-1.05, 0.16, 0.14], [-1.05, -0.16, 0.14], [-1.0, 0, 0.1]], ports: [-0.3, -0.05], deck: true },
  talon: { o: [[1.3, 0], [0.6, 0.14], [0.3, 0.2], [-0.2, 0.62], [-0.78, 0.72], [-0.55, 0.3], [-0.95, 0.2], [-1.0, 0]], tur: [[0.15, 0]], eng: [[-1.0, 0.1, 0.14], [-1.0, -0.1, 0.14]], ports: [] },
  cinder: { o: [[1.2, 0], [0.3, 0.2], [-0.5, 0.64], [-0.92, 0.6], [-0.55, 0.2], [-0.9, 0]], tur: [], eng: [[-0.85, 0, 0.2]], ports: [] },
};
const PAINT = [['#d5e3f0', '#6f869c', '#2a3a4c', '#0a141e'], ['#f0916c', '#93301f', '#3a100b', '#160504']];
function hullPath(g, sh, u, k = 1) {
  g.beginPath();
  const o = sh.o;
  g.moveTo(o[0][0] * u * k, o[0][1] * u * k);
  for (let i = 1; i < o.length; i++) g.lineTo(o[i][0] * u * k, o[i][1] * u * k);
  for (let i = o.length - 1; i >= 0; i--) g.lineTo(o[i][0] * u * k, -o[i][1] * u * k);
  g.closePath();
}
function drawHull(g, s, alpha = 1, ghostCol = null) {
  const sh = SHAPES[s.cls], u = s.rad * 1.08, f = FACTIONS[s.fac], P = PAINT[s.fac];
  if (ghostCol) { hullPath(g, sh, u); g.strokeStyle = ghostCol; g.lineWidth = 2; g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]); g.globalAlpha = 0.12; g.fillStyle = ghostCol; g.fill(); g.globalAlpha = 1; return; }
  g.globalAlpha = alpha;
  // engines
  g.globalCompositeOperation = 'lighter';
  for (const [ex, ey, er] of sh.eng) {
    const fl = 1 + 0.15 * Math.sin(V.time * 30 + ex * 9 + s.id) + (s._thrust || 0) * 0.9;
    const r = er * u * 2.2 * fl;
    const q = g.createRadialGradient(ex * u - r * 0.3, ey * u, 0, ex * u - r * 0.3, ey * u, r);
    q.addColorStop(0, '#ffffff'); q.addColorStop(0.3, f.engine); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q; g.beginPath(); g.ellipse(ex * u - r * 0.5, ey * u, r * 1.4, r * 0.7, 0, 0, TAU); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  hullPath(g, sh, u);
  const q = g.createLinearGradient(0, -u * 0.6, 0, u * 0.6);
  q.addColorStop(0, P[0]); q.addColorStop(0.45, P[1]); q.addColorStop(1, P[2]);
  g.shadowColor = 'rgba(0,0,0,0.75)'; g.shadowBlur = 10 * V.dpr * V.cam.s; g.shadowOffsetX = 4 * V.dpr * V.cam.s; g.shadowOffsetY = 5 * V.dpr * V.cam.s;
  g.fillStyle = q; g.fill();
  g.shadowBlur = 0; g.shadowOffsetX = 0; g.shadowOffsetY = 0; g.shadowColor = 'transparent';
  g.strokeStyle = P[3]; g.lineWidth = 1.6; g.stroke();
  hullPath(g, sh, u, 0.62); g.fillStyle = s.fac === 0 ? 'rgba(20,34,50,0.55)' : 'rgba(30,6,4,0.55)'; g.fill();
  g.strokeStyle = s.fac === 0 ? 'rgba(220,235,250,0.35)' : 'rgba(255,170,120,0.35)'; g.lineWidth = 0.8; g.stroke();
  if (sh.deck) { g.fillStyle = 'rgba(255,194,71,0.5)'; g.fillRect(0.55 * u, 0.2 * u, 0.6 * u, 0.04 * u); g.fillRect(0.55 * u, -0.24 * u, 0.6 * u, 0.04 * u); }
  g.strokeStyle = f.accent; g.globalAlpha = alpha * 0.85; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(0.85 * u, 0); g.lineTo(-0.85 * u, 0); g.stroke();
  g.globalAlpha = alpha;
  const edge = (px) => { const o = sh.o; for (let i = 0; i < o.length - 1; i++) { if ((o[i][0] >= px && o[i + 1][0] <= px)) { const t = (o[i][0] - px) / ((o[i][0] - o[i + 1][0]) || 1); return o[i][1] + (o[i + 1][1] - o[i][1]) * t; } } return 0.3; };
  g.fillStyle = '#0b0f16';
  for (const px of sh.ports) { const ey = edge(px); for (const sg of [1, -1]) { g.fillRect(px * u - 2.2, sg * ey * u - (sg > 0 ? 4.5 : 0), 4.4, 4.5); } }
  for (const [tx, ty] of sh.tur) {
    g.fillStyle = '#131b26'; g.strokeStyle = f.accent; g.lineWidth = 1;
    g.beginPath(); g.arc(tx * u, ty * u, 0.085 * u + 1.5, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(tx * u, ty * u); g.lineTo(tx * u + 0.2 * u, ty * u); g.stroke();
  }
  g.fillStyle = '#fff6d0'; g.fillRect(-0.62 * u, -1.2, 0.12 * u, 2.4);
  g.globalAlpha = 1;
}

// ---------- fx primitives ----------
function spark(x, y, n, col, spd, life, size, add = true) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = spd * (0.25 + Math.random() * 0.75);
    V.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.5 + Math.random() * 0.5), max: life, size: size * (0.5 + Math.random()), col, add });
  }
}
function ring(x, y, r, vr, life, col, w = 3) { V.rings.push({ x, y, r, vr, life, max: life, col, w }); }
function flash(x, y, r, life) { V.rings.push({ x, y, r, vr: r * 0.6, life, max: life, flash: true }); }
function float(x, y, text, col, size = 15, delay = 0, dy = 0) { V.floats.push({ x, y, text, col, size, life: 1.9 + delay, max: 1.9, delay, dy }); }
export function explode(x, y, size) {
  flash(x, y, 60 * size, 0.5);
  spark(x, y, 26 * size, '#ffd27a', 230 * Math.sqrt(size), 1.0, 3.2);
  spark(x, y, 18 * size, '#ff6a2a', 130 * Math.sqrt(size), 1.4, 5);
  spark(x, y, 10 * size, '#444048', 60, 2.4, 9, false);
  ring(x, y, 12, 260 * Math.sqrt(size), 0.7, '#ffe2b0', 4);
}
function wreck(d, s) {
  const f = FACTIONS[s.fac];
  for (let i = 0; i < 4 + s.size * 2; i++) {
    const pts = [];
    const n = 4 + Math.floor(Math.random() * 3), r = s.rad * (0.18 + Math.random() * 0.3);
    for (let k = 0; k < n; k++) { const a = (k / n) * TAU; pts.push([Math.cos(a) * r * (0.5 + Math.random() * 0.7), Math.sin(a) * r * (0.5 + Math.random() * 0.7)]); }
    V.debris.push({ x: d.x + rnd(s.rad * 0.5), y: d.y + rnd(s.rad * 0.4), vx: rnd(40), vy: rnd(40), rot: Math.random() * TAU, vr: rnd(2.5), pts, col: i % 3 ? PAINT[s.fac][1] : f.dark, life: 9, max: 9 });
  }
}
function gunOrigin(d, s, arc, j = 0) {
  const c = Math.cos(d.h), sn = Math.sin(d.h);
  if (arc === 'port') return [d.x + sn * s.rad * 0.38 + c * j, d.y - c * s.rad * 0.38 + sn * j];
  if (arc === 'stbd') return [d.x - sn * s.rad * 0.38 + c * j, d.y + c * s.rad * 0.38 + sn * j];
  if (arc === 'prow') return [d.x + c * s.rad * 0.95, d.y + sn * s.rad * 0.95];
  return [d.x + c * s.rad * 0.3, d.y + sn * s.rad * 0.3];
}

// ---------- event playback ----------
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
export function beginEvent(ev) {
  const B = V.B;
  ev.time = 0; ev.acts = []; ev.dur = 0.5; ev.upd = null;
  const at = (t, fn) => ev.acts.push({ t, fn, done: false });
  const sync = () => { applySnap(ev.snap); hooks.sync(); };
  switch (ev.type) {
    case 'round':
      ev.dur = 1.5;
      at(0, () => { sync(); hooks.banner('ROUND ' + ev.round, FACTIONS[B.fac[ev.first]].name + ' has the initiative'); hooks.sfx('round'); });
      if (ev.round === 1) { ev.dur = 2.3; V.ships.forEach((d, i) => { d.warp = 1; at(0.15 + i * 0.13, () => { d.warp = 0.999; flash(d.x, d.y, B.ships[i].rad * 2.2, 0.55); ring(d.x, d.y, 6, 150, 0.5, FACTIONS[B.ships[i].fac].color, 3); spark(d.x, d.y, 10, FACTIONS[B.ships[i].fac].engine, 120, 0.6, 2.4); if (i % 3 === 0) hooks.sfx('torp'); }); }); }
      break;
    case 'move': {
      const d = V.ships[ev.id], s = B.ships[ev.id];
      ev.dur = ev.dist > 0 ? 0.65 + ev.dist / 480 : 0.7;
      at(0, () => { V.focus = { a: ev.id, b: null }; hooks.sfx('move'); if (ev.order !== 'none') { float(ev.x0, ev.y0 - s.rad - 16, ORDERS[ev.order].name.toUpperCase(), '#ffd98a', 14); hooks.log(`<b>${s.name}</b>: ${ORDERS[ev.order].name}`, 'ord' + s.side); } if (ev.emergency) float(ev.x0, ev.y0 - s.rad - 16, 'EMERGENCY TURN', '#ffd98a', 13); });
      ev.upd = (k) => {
        const t = ease(k), u = 1 - t;
        d.x = u * u * ev.x0 + 2 * u * t * ev.cx + t * t * ev.x1;
        d.y = u * u * ev.y0 + 2 * u * t * ev.cy + t * t * ev.y1;
        if (ev.dist > 0) { const tx = 2 * u * (ev.cx - ev.x0) + 2 * t * (ev.x1 - ev.cx), ty = 2 * u * (ev.cy - ev.y0) + 2 * t * (ev.y1 - ev.cy); d.h = Math.atan2(ty, tx); }
        else d.h = ev.h0 + norm(ev.h1 - ev.h0) * t;
        d.thrust = Math.sin(k * Math.PI);
        if (Math.random() < 0.6) { const bx = d.x - Math.cos(d.h) * s.rad, by = d.y - Math.sin(d.h) * s.rad; V.parts.push({ x: bx + rnd(4), y: by + rnd(4), vx: -Math.cos(d.h) * 30 + rnd(8), vy: -Math.sin(d.h) * 30 + rnd(8), life: 0.7, max: 0.7, size: 2.4 + s.size, col: FACTIONS[s.fac].engine, add: true }); }
      };
      at(ev.dur, () => { sync(); d.thrust = 0; });
      break;
    }
    case 'volley': {
      const s = B.ships[ev.id], t = B.ships[ev.tid], d = V.ships[ev.id], td = V.ships[ev.tid];
      const roll = 0.62, gap = 0.3, impact = roll + (ev.groups.length - 1) * gap + 0.42;
      ev.dur = impact + 0.85;
      at(0, () => { V.focus = { a: ev.id, b: ev.tid }; hooks.tray(ev); hooks.sfx('dice'); });
      at(roll, () => hooks.settle(ev));
      ev.groups.forEach((gp, gi) => at(roll + gi * gap, () => {
        const ang = Math.atan2(td.y - d.y, td.x - d.x);
        if (gp.k === 'lance') {
          const [ox, oy] = gunOrigin(d, s, gp.arc);
          const hit = gp.hits > 0;
          const ex = hit ? td.x + rnd(t.rad * 0.25) : td.x + Math.cos(ang) * 160 - Math.sin(ang) * (t.rad + 22) * (Math.random() < 0.5 ? 1 : -1);
          const ey = hit ? td.y + rnd(t.rad * 0.25) : td.y + Math.sin(ang) * 160 + Math.cos(ang) * (t.rad + 22) * (Math.random() < 0.5 ? 1 : -1);
          V.beams.push({ x0: ox, y0: oy, x1: ex, y1: ey, life: 0.5, max: 0.5, col: s.fac === 0 ? '#8fe6ff' : '#ff5533', w: 3 + gp.hits * 1.6 });
          hooks.sfx('lance'); flash(ox, oy, 20, 0.4);
          if (hit) { spark(ex, ey, 14, '#ffffff', 160, 0.5, 2.6); flash(ex, ey, 26, 0.3); }
        } else {
          hooks.sfx('battery', gp.dice.length);
          gp.dice.forEach((die, j) => {
            const [ox, oy] = gunOrigin(d, s, gp.arc, rnd(s.rad * 0.6));
            let ex, ey, kind;
            if (die.hit && die.blk) { const r = t.rad * 1.2; ex = td.x - Math.cos(ang + rnd(0.5)) * r; ey = td.y - Math.sin(ang + rnd(0.5)) * r; kind = 'shield'; }
            else if (die.hit) { ex = td.x + rnd(t.rad * 0.4); ey = td.y + rnd(t.rad * 0.4); kind = 'hull'; }
            else { const side = (Math.random() < 0.5 ? 1 : -1) * (t.rad + 8 + Math.random() * 26); ex = td.x + Math.cos(ang) * 130 - Math.sin(ang) * side; ey = td.y + Math.sin(ang) * 130 + Math.cos(ang) * side; kind = 'miss'; }
            V.shells.push({ x0: ox, y0: oy, x1: ex, y1: ey, t: -j * 0.045, dur: 0.3, col: s.fac === 0 ? '#bfe9ff' : '#ffc27a', kind, tid: ev.tid });
            spark(ox, oy, 2, '#ffe6b0', 50, 0.25, 2.6);
          });
        }
      }));
      at(impact, () => {
        const sync2 = () => { applySnap(ev.snap); hooks.sync(); };
        sync2();
        const blocked = ev.groups.reduce((a, g) => a + g.blocked, 0), hits = ev.groups.reduce((a, g) => a + g.hits, 0);
        let row = 0;
        const say = (txt, col, size) => { float(td.x, td.y - t.rad - 14, txt, col, size, row * 0.16, row * 19); row++; };
        if (blocked) { V.flares.push({ id: ev.tid, ang: Math.atan2(d.y - td.y, d.x - td.x), life: 0.7, max: 0.7 }); hooks.sfx('shield'); say('SHIELDS ABSORB ' + blocked, '#7fe3ff', 13); }
        if (ev.dmg > 0) { say('−' + ev.dmg + ' HULL', '#ff8a5a', 19); hooks.sfx('hit'); V.shake = Math.min(12, 3 + ev.dmg * 2); td.flash = 1; spark(td.x, td.y, 8 + ev.dmg * 6, '#ffb060', 150, 0.8, 3); }
        else if (!hits) say('MISS', '#9fb0c4', 13);
        const saved = ev.saves.filter((q) => q.hit).length;
        if (saved) say('BRACED: ' + saved + ' SAVED', '#ffd98a', 13);
        for (const c of ev.crits) say('CRIT: ' + c, '#ffe14a', 14);
        if (ev.crits.length) hooks.sfx('alarm');
        hooks.log(`<b>${s.name}</b> › ${t.name}: ${hits} hit${hits === 1 ? '' : 's'}${blocked ? ', ' + blocked + ' on shields' : ''}, <b>${ev.dmg} dmg</b>${ev.crits.length ? ' · ' + ev.crits.join(', ') : ''}`, 'v' + s.side);
      });
      break;
    }
    case 'destroyed': {
      const s = B.ships[ev.id], d = V.ships[ev.id];
      ev.dur = 0.95 + s.size * 0.25;
      at(0, () => { explode(d.x, d.y, s.size); hooks.sfx('boom'); V.shake = 7 + s.size * 4; float(d.x, d.y + s.rad + 8, s.name.toUpperCase() + ' DESTROYED', '#ffffff', 17, 0.1, -30); });
      at(0.16, () => { wreck(d, s); V.wrecks.push({ cls: s.cls, fac: s.fac, rad: s.rad, x: d.x, y: d.y, h: d.h }); applySnap(ev.snap); hooks.sync(); hooks.log(`<b>${s.name}</b> (${s.role}) is destroyed!`, 'kill'); });
      at(0.42, () => { if (s.size > 1) explode(d.x + rnd(20), d.y + rnd(20), s.size * 0.7); });
      at(0.7, () => { if (s.size > 2) explode(d.x + rnd(26), d.y + rnd(26), 1.4); });
      break;
    }
    case 'launch': {
      const s = B.ships[ev.id], d = V.ships[ev.id];
      ev.dur = 0.4;
      at(0, () => { applySnap(ev.snap); hooks.sync(); hooks.sfx('torp'); float(d.x, d.y - s.rad - 16, ev.kind === 'torp' ? 'TORPEDOES AWAY' : 'BOMBERS AWAY', '#ffd98a', 13); hooks.log(`<b>${s.name}</b> launches ${ev.kind === 'torp' ? 'a torpedo spread' : 'a bomber wing at ' + B.ships[ev.tid].name}`, 'ord' + s.side); });
      break;
    }
    case 'ordMove': {
      const dist = Math.hypot(ev.x1 - ev.x0, ev.y1 - ev.y0);
      ev.dur = 0.2 + dist / 700;
      ev.upd = (k) => {
        const o = V.ord.find((q) => q.id === ev.oid);
        if (!o) return;
        o.x = ev.x0 + (ev.x1 - ev.x0) * k; o.y = ev.y0 + (ev.y1 - ev.y0) * k; o.h = Math.atan2(ev.y1 - ev.y0, ev.x1 - ev.x0) || ev.h;
        V.parts.push({ x: o.x + rnd(5), y: o.y + rnd(5), vx: rnd(10), vy: rnd(10), life: 0.5, max: 0.5, size: 2.2, col: ev.side != null && B.fac[ev.side] === 0 ? '#8fd8ff' : '#ffb060', add: true });
      };
      at(ev.dur, () => { applySnap(ev.snap); });
      break;
    }
    case 'ordHit': {
      const t = B.ships[ev.tid], td = V.ships[ev.tid];
      ev.dur = 1.75;
      at(0, () => { V.focus = { a: null, b: ev.tid }; hooks.tray(ev); hooks.sfx('dice'); });
      at(0.55, () => hooks.settle(ev));
      at(0.7, () => {
        applySnap(ev.snap); hooks.sync();
        let row = 0;
        const say = (txt, col, size) => { float(td.x, td.y - t.rad - 14, txt, col, size, row * 0.16, row * 19); row++; };
        if (ev.down) say('FLAK DOWNS ' + ev.down, '#7fe3ff', 13);
        if (ev.dmg > 0) { say('−' + ev.dmg + ' HULL', '#ff8a5a', 19); hooks.sfx('hit'); V.shake = 4 + ev.dmg * 2; for (let i = 0; i < Math.min(4, ev.dmg); i++) explode(td.x + rnd(t.rad * 0.5), td.y + rnd(t.rad * 0.5), 0.45); }
        else say(ev.kind === 'torp' ? 'TORPEDOES MISS' : 'BOMBERS MISS', '#9fb0c4', 13);
        for (const c of ev.crits) say('CRIT: ' + c, '#ffe14a', 14);
        hooks.log(`${ev.kind === 'torp' ? 'Torpedoes' : 'Bombers'} strike <b>${t.name}</b>: <b>${ev.dmg} dmg</b>${ev.crits.length ? ' · ' + ev.crits.join(', ') : ''}`, 'v' + ev.side);
      });
      break;
    }
    case 'ordGone':
      ev.dur = 0.25;
      at(0, () => { applySnap(ev.snap); spark(ev.x, ev.y, 8, '#9fb0c4', 60, 0.5, 2); });
      break;
    case 'dc': {
      const s = B.ships[ev.id], d = V.ships[ev.id];
      ev.dur = 0.75;
      at(0, () => { applySnap(ev.snap); hooks.sync(); ev.notes.forEach((n, i) => float(d.x, d.y - s.rad - 14, n, n.startsWith('FIRE −') ? '#ff8a5a' : '#9df0b0', 13, i * 0.16, i * 17)); if (ev.burn) { spark(d.x, d.y, 14, '#ff8a3a', 90, 0.8, 3); hooks.sfx('hit'); } hooks.log(`<b>${s.name}</b>: ${ev.notes.join(', ').toLowerCase()}`, 'dc'); });
      break;
    }
    case 'endphase':
      ev.dur = 0.9;
      at(0, () => { hooks.banner('END OF ROUND', 'Ordnance runs · damage control · shields recharge'); });
      break;
    case 'over':
      ev.dur = 1.3;
      at(0, () => { applySnap(ev.snap); hooks.sync(); V.focus = null; });
      break;
    default: break;
  }
}
export function tickEvent(ev, dt) {
  ev.time += dt;
  if (ev.upd) ev.upd(Math.min(1, ev.time / ev.dur));
  for (const a of ev.acts) if (!a.done && ev.time >= a.t) { a.done = true; a.fn(); }
  return ev.time >= ev.dur;
}

export function updateFx(dt) {
  V.time += dt;
  const B = V.B;
  for (const p of V.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 1.6 * dt; p.vy *= 1 - 1.6 * dt; p.life -= dt; }
  if (V.parts.length > 1100) V.parts.splice(0, V.parts.length - 1100);
  V.parts = V.parts.filter((p) => p.life > 0);
  for (const b of V.beams) b.life -= dt;
  V.beams = V.beams.filter((b) => b.life > 0);
  for (const s of V.shells) {
    const before = s.t;
    s.t += dt;
    if (before < s.dur && s.t >= s.dur) {
      if (s.kind === 'hull') spark(s.x1, s.y1, 7, '#ffcf80', 120, 0.5, 2.4);
      else if (s.kind === 'shield') { spark(s.x1, s.y1, 5, '#8fe6ff', 70, 0.4, 2.2); ring(s.x1, s.y1, 3, 50, 0.3, '#8fe6ff', 2); }
    }
  }
  V.shells = V.shells.filter((s) => s.t < s.dur + (s.kind === 'miss' ? 0.25 : 0));
  for (const r of V.rings) { r.r += r.vr * dt; r.life -= dt; }
  V.rings = V.rings.filter((r) => r.life > 0);
  for (const f of V.floats) f.life -= dt;
  V.floats = V.floats.filter((f) => f.life > 0);
  for (const d of V.debris) { d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= 1 - 0.5 * dt; d.vy *= 1 - 0.5 * dt; d.rot += d.vr * dt; d.life -= dt; }
  V.debris = V.debris.filter((d) => d.life > 0);
  for (const f of V.flares) f.life -= dt;
  V.flares = V.flares.filter((f) => f.life > 0);
  V.shake *= Math.pow(0.02, dt);
  if (B) for (let i = 0; i < V.ships.length; i++) {
    const d = V.ships[i], s = B.ships[i];
    if (!d.alive) continue;
    if (d.flash > 0) d.flash = Math.max(0, d.flash - dt * 3);
    if (d.warp > 0 && d.warp < 1) d.warp = Math.max(0, d.warp - dt * 2.5);
    if (d.fire && Math.random() < dt * 22) V.parts.push({ x: d.x + rnd(s.rad * 0.4), y: d.y + rnd(s.rad * 0.3), vx: rnd(14), vy: -18 + rnd(10), life: 0.8, max: 0.8, size: 4, col: Math.random() < 0.5 ? '#ff7a2a' : '#ffd060', add: true });
    if (d.hull <= s.maxHull * 0.5 && Math.random() < dt * (d.hull <= s.maxHull * 0.25 ? 14 : 6)) V.parts.push({ x: d.x + rnd(s.rad * 0.4), y: d.y + rnd(s.rad * 0.3), vx: rnd(8), vy: -10 + rnd(6), life: 1.6, max: 1.6, size: 6, col: '#4a4850', add: false });
  }
}

// ---------- frame ----------
function sector(g, x, y, r0, r1, a0, a1) { g.beginPath(); g.arc(x, y, r1, a0, a1); if (r0 > 0) g.arc(x, y, r0, a1, a0, true); else g.lineTo(x, y); g.closePath(); }
function drawArcs(g, s, x, y, h, alpha, all) {
  for (const w of s.w) {
    if (w.off || (w.fired && !all)) continue;
    const a = ARCS[w.arc], col = w.k === 'lance' ? '200,140,255' : '255,200,90';
    sector(g, x, y, 0, w.range, h + a[0] * R, h + a[1] * R);
    g.fillStyle = `rgba(${col},${0.05 * alpha})`; g.fill();
    g.strokeStyle = `rgba(${col},${0.4 * alpha})`; g.lineWidth = 1.2; g.stroke();
    if (w.k !== 'lance') { g.setLineDash([5, 7]); g.beginPath(); g.arc(x, y, w.range * 0.5, h + a[0] * R, h + a[1] * R); g.strokeStyle = `rgba(${col},${0.35 * alpha})`; g.stroke(); g.setLineDash([]); }
  }
}
function label(g, sx, sy, lines, col, bg = 'rgba(6,10,18,0.82)') {
  g.font = '700 12px system-ui, sans-serif';
  let w = 0;
  for (const l of lines) w = Math.max(w, g.measureText(l).width);
  const h = lines.length * 14 + 6;
  const x = Math.max(4, Math.min(V.W - w - 14, sx - w / 2 - 6)), y = Math.max(4, sy - h);
  g.fillStyle = bg; g.strokeStyle = col; g.lineWidth = 1;
  g.beginPath(); g.rect(x, y, w + 12, h); g.fill(); g.stroke();
  g.fillStyle = col; g.textAlign = 'left'; g.textBaseline = 'top';
  lines.forEach((l, i) => { g.fillStyle = i === 0 ? col : '#c9d6e6'; g.fillText(l, x + 6, y + 4 + i * 14); });
}

export function draw(ui) {
  const B = V.B, g = ctx;
  if (!B || !V.bg) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(V.bg, 0, 0);
  const shx = V.shake > 0.3 ? rnd(V.shake) : 0, shy = V.shake > 0.3 ? rnd(V.shake) : 0;
  worldT(g, shx, shy);
  const cs = V.cam.s;
  // previews under the ships
  if (ui.sel != null && V.ships[ui.sel].alive) {
    const s = B.ships[ui.sel], d = V.ships[ui.sel];
    if (ui.limits) {
      const L = ui.limits;
      sector(g, d.x, d.y, L.min, L.max, d.h - L.turn * R, d.h + L.turn * R);
      g.fillStyle = 'rgba(110,200,255,0.13)'; g.fill();
      g.strokeStyle = 'rgba(140,215,255,0.75)'; g.lineWidth = 1.6; g.setLineDash([8, 6]); g.stroke(); g.setLineDash([]);
      if (ui.ghost) {
        const p = ui.ghost.pose, ok = ui.ghost.valid;
        drawArcs(g, s, p.x, p.y, p.h, 0.9);
        g.strokeStyle = ok ? 'rgba(255,255,255,0.8)' : 'rgba(255,90,90,0.8)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(d.x, d.y); g.quadraticCurveTo(p.cx, p.cy, p.x, p.y); g.stroke();
        g.save(); g.translate(p.x, p.y); g.rotate(p.h); drawHull(g, s, 1, ok ? '#ffffff' : '#ff5a5a'); g.restore();
      } else drawArcs(g, s, d.x, d.y, d.h, 0.7);
    } else drawArcs(g, s, d.x, d.y, d.h, 0.8);
  }
  if (ui.hoverId != null && ui.hoverId !== ui.sel && V.ships[ui.hoverId].alive && !ui.ghost) { const d = V.ships[ui.hoverId]; drawArcs(g, B.ships[ui.hoverId], d.x, d.y, d.h, 0.55, true); }
  if (ui.sel == null && V.focus && V.focus.a != null && V.focus.b != null && V.ships[V.focus.a].alive) { const d = V.ships[V.focus.a]; drawArcs(g, B.ships[V.focus.a], d.x, d.y, d.h, 0.45, true); }
  // torpedo tracks and ordnance
  for (const o of V.ord) {
    const col = B.fac[o.side] === 0 ? '120,210,255' : '255,150,80';
    if (o.kind === 'torp') {
      g.setLineDash([4, 8]); g.strokeStyle = `rgba(${col},0.55)`; g.lineWidth = 2;
      g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(o.x + Math.cos(o.h) * 320, o.y + Math.sin(o.h) * 320); g.stroke(); g.setLineDash([]);
    } else if (o.target != null && V.ships[o.target].alive) {
      const t = V.ships[o.target];
      g.setLineDash([2, 7]); g.strokeStyle = `rgba(${col},0.45)`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(t.x, t.y); g.stroke(); g.setLineDash([]);
    }
    g.save(); g.translate(o.x, o.y); g.rotate(o.h);
    for (let i = 0; i < o.str; i++) {
      const oy = (i - (o.str - 1) / 2) * 7, ox = o.kind === 'bomber' ? -Math.abs(i - (o.str - 1) / 2) * 8 : 0;
      g.fillStyle = `rgb(${col})`; g.strokeStyle = '#fff'; g.lineWidth = 0.8;
      g.beginPath();
      if (o.kind === 'torp') { g.moveTo(ox + 9, oy); g.lineTo(ox - 5, oy - 2); g.lineTo(ox - 5, oy + 2); }
      else { g.moveTo(ox + 8, oy); g.lineTo(ox - 5, oy - 5); g.lineTo(ox - 2, oy); g.lineTo(ox - 5, oy + 5); }
      g.closePath(); g.fill(); g.stroke();
    }
    g.restore();
  }
  for (const w of V.wrecks) {
    g.save(); g.translate(w.x, w.y); g.rotate(w.h); hullPath(g, SHAPES[w.cls], w.rad * 1.08);
    g.globalAlpha = 0.6; g.fillStyle = '#10131a'; g.fill(); g.strokeStyle = w.fac === 0 ? '#35546f' : '#6b3024'; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]);
    g.globalAlpha = 0.35 + 0.25 * Math.sin(V.time * 3 + w.x); g.fillStyle = '#ff7a2a'; g.beginPath(); g.arc(w.rad * 0.2, 0, 3, 0, TAU); g.arc(-w.rad * 0.4, w.rad * 0.1, 2.2, 0, TAU); g.fill();
    g.globalAlpha = 1; g.restore();
  }
  // debris
  for (const d of V.debris) {
    g.save(); g.translate(d.x, d.y); g.rotate(d.rot); g.globalAlpha = Math.min(1, d.life / 3);
    g.fillStyle = d.col; g.strokeStyle = '#0a0a0a'; g.lineWidth = 1;
    g.beginPath(); d.pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
  g.globalAlpha = 1;
  // ships
  for (let i = 0; i < V.ships.length; i++) {
    const d = V.ships[i], s = B.ships[i];
    if (!d.alive || d.warp >= 1) continue;
    const f = FACTIONS[s.fac];
    const canAct = ui.pulse === s.side && !d.done;
    const sel = ui.sel === i, foc = V.focus && (V.focus.a === i || V.focus.b === i);
    // base
    g.save(); g.translate(d.x, d.y); g.rotate(d.h);
    const br = s.rad * 1.3;
    g.beginPath(); g.arc(0, 0, br, 0, TAU);
    g.fillStyle = sel ? 'rgba(255,255,255,0.08)' : 'rgba(10,16,28,0.35)'; g.fill();
    g.lineWidth = sel ? 3 : 2;
    g.strokeStyle = sel ? '#ffffff' : f.color; g.globalAlpha = d.done && !sel ? 0.3 : 0.85; g.stroke();
    for (const a of [45, 135, -45, -135]) { g.beginPath(); g.moveTo(Math.cos(a * R) * br * 0.86, Math.sin(a * R) * br * 0.86); g.lineTo(Math.cos(a * R) * br * 1.06, Math.sin(a * R) * br * 1.06); g.stroke(); }
    g.beginPath(); g.moveTo(br + 9, 0); g.lineTo(br + 1, -5); g.lineTo(br + 1, 5); g.closePath(); g.fillStyle = sel ? '#fff' : f.color; g.fill();
    g.globalAlpha = 1;
    if (canAct && !sel) { const k = 0.5 + 0.5 * Math.sin(V.time * 4 + i); g.beginPath(); g.arc(0, 0, br + 5 + k * 5, 0, TAU); g.strokeStyle = `rgba(255,255,255,${0.25 + k * 0.45})`; g.lineWidth = 2; g.stroke(); }
    if (d.braced) { g.strokeStyle = 'rgba(255,217,138,0.9)'; g.lineWidth = 2; g.beginPath(); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + 0.52; const x = Math.cos(a) * br * 1.14, y = Math.sin(a) * br * 1.14; if (k) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); g.stroke(); }
    if (d.sh > 0) { g.beginPath(); g.ellipse(0, 0, s.rad * 1.2, s.rad * 0.92, 0, 0, TAU); g.strokeStyle = `rgba(120,220,255,${0.13 + 0.05 * d.sh})`; g.lineWidth = 1.5; g.stroke(); }
    s._thrust = d.thrust + (d.warp || 0) * 2;
    drawHull(g, s, 1 - (d.warp || 0) * 0.8);
    if (d.flash > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = d.flash * 0.7; hullPath(g, SHAPES[s.cls], s.rad * 1.08); g.fillStyle = '#ffd0a0'; g.fill(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    g.restore();
    if (foc && V.focus.b === i) { g.strokeStyle = 'rgba(255,90,70,0.9)'; g.lineWidth = 2; const rr = s.rad * 1.5; for (let k = 0; k < 4; k++) { const a = V.time * 1.5 + (k * Math.PI) / 2; g.beginPath(); g.arc(d.x, d.y, rr, a, a + 0.6); g.stroke(); } }
  }
  for (const fl of V.flares) {
    const d = V.ships[fl.id], s = B.ships[fl.id], k = fl.life / fl.max;
    g.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 3; j++) { g.beginPath(); g.arc(d.x, d.y, s.rad * (1.22 + j * 0.08 * (1 - k)), fl.ang - 1.0, fl.ang + 1.0); g.strokeStyle = `rgba(110,225,255,${k * (0.9 - j * 0.25)})`; g.lineWidth = 5 - j * 1.3; g.stroke(); }
    g.beginPath(); g.arc(d.x, d.y, s.rad * 1.24, 0, TAU); g.strokeStyle = `rgba(110,225,255,${k * 0.35})`; g.lineWidth = 2; g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  // target reticles (fire phase)
  for (const t of ui.targets) {
    const d = V.ships[t.id], s = B.ships[t.id], hot = ui.hoverId === t.id;
    g.strokeStyle = hot ? '#ffffff' : 'rgba(255,200,90,0.95)'; g.lineWidth = hot ? 3 : 2;
    const rr = s.rad * 1.5 + Math.sin(V.time * 5) * 2;
    for (let k = 0; k < 4; k++) { const a = -V.time * 1.2 + (k * Math.PI) / 2; g.beginPath(); g.arc(d.x, d.y, rr, a, a + 0.75); g.stroke(); }
  }
  // weapons fire
  g.globalCompositeOperation = 'lighter';
  for (const b of V.beams) {
    const k = b.life / b.max, w = b.w * (0.6 + 0.4 * Math.sin(V.time * 90)) * k;
    g.strokeStyle = b.col; g.globalAlpha = 0.35 * k; g.lineWidth = w * 4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(b.x0, b.y0); g.lineTo(b.x1, b.y1); g.stroke();
    g.globalAlpha = k; g.lineWidth = w * 1.6; g.stroke();
    g.strokeStyle = '#ffffff'; g.lineWidth = w * 0.6; g.stroke();
  }
  g.globalAlpha = 1; g.lineCap = 'butt';
  for (const s of V.shells) {
    if (s.t < 0) continue;
    const k = Math.min(1.25, s.t / s.dur), k0 = Math.max(0, k - 0.22);
    const x = s.x0 + (s.x1 - s.x0) * k, y = s.y0 + (s.y1 - s.y0) * k;
    g.strokeStyle = s.col; g.lineWidth = 2.6; g.globalAlpha = s.t > s.dur ? Math.max(0, 1 - (s.t - s.dur) / 0.25) : 1;
    g.beginPath(); g.moveTo(s.x0 + (s.x1 - s.x0) * k0, s.y0 + (s.y1 - s.y0) * k0); g.lineTo(x, y); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 2.2, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
  for (const p of V.parts) { if (!p.add) continue; const k = p.life / p.max; g.globalAlpha = k; g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + k * 0.6), 0, TAU); g.fill(); }
  for (const r of V.rings) {
    const k = r.life / r.max;
    if (r.flash) { const q = g.createRadialGradient(r.x, r.y, 0, r.x, r.y, r.r); q.addColorStop(0, `rgba(255,255,255,${k})`); q.addColorStop(0.4, `rgba(255,180,80,${k * 0.7})`); q.addColorStop(1, 'rgba(255,80,20,0)'); g.globalAlpha = 1; g.fillStyle = q; g.beginPath(); g.arc(r.x, r.y, r.r, 0, TAU); g.fill(); }
    else { g.globalAlpha = k; g.strokeStyle = r.col; g.lineWidth = r.w * k + 0.5; g.beginPath(); g.arc(r.x, r.y, r.r, 0, TAU); g.stroke(); }
  }
  g.globalCompositeOperation = 'source-over';
  for (const p of V.parts) { if (p.add) continue; const k = p.life / p.max; g.globalAlpha = k * 0.5; g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, p.size * (1.6 - k * 0.8), 0, TAU); g.fill(); }
  g.globalAlpha = 1;

  // ---------- screen space ----------
  g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  const small = V.W < 700;
  for (let i = 0; i < V.ships.length; i++) {
    const d = V.ships[i], s = B.ships[i];
    if (!d.alive || d.warp > 0) continue;
    const [sx, sy0] = w2s(d.x, d.y);
    const sy = sy0 + s.rad * 1.3 * cs + 7;
    const seg = small ? 3 : 5, w = s.maxHull * seg;
    const ratio = d.hull / s.maxHull;
    g.fillStyle = 'rgba(4,8,14,0.8)'; g.fillRect(sx - w / 2 - 2, sy - 2, w + 3, 9);
    for (let k = 0; k < s.maxHull; k++) { g.fillStyle = k < d.hull ? (ratio > 0.5 ? '#6ee08a' : ratio > 0.25 ? '#ffc247' : '#ff5a4a') : 'rgba(255,255,255,0.12)'; g.fillRect(sx - w / 2 + k * seg, sy, seg - 1, 5); }
    for (let k = 0; k < s.sh; k++) { g.beginPath(); g.arc(sx - w / 2 + 3 + k * 8, sy - 6, 2.6, 0, TAU); g.fillStyle = k < d.sh ? '#7fe3ff' : 'rgba(127,227,255,0.18)'; g.fill(); }
    const tags = [];
    if (d.fire) tags.push(['FIRE', '#ff7a3a']); if (d.eng) tags.push(['ENG', '#ffc247']); if (d.shd) tags.push(['SHD', '#7fe3ff']); if (d.wpn) tags.push(['WPN', '#ff9ad0']);
    g.font = '700 9px system-ui, sans-serif'; g.textBaseline = 'top'; g.textAlign = 'left';
    let tx = sx - w / 2;
    for (const [txt, col] of tags) { const tw = g.measureText(txt).width + 6; g.fillStyle = 'rgba(4,8,14,0.85)'; g.fillRect(tx, sy + 8, tw, 12); g.fillStyle = col; g.fillText(txt, tx + 3, sy + 10); tx += tw + 2; }
    if (!small && (s.size > 1 || ui.sel === i || ui.hoverId === i)) { g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(4,8,14,0.7)'; const nm = s.name.toUpperCase(); const tw = g.measureText(nm).width; const ny = sy0 - s.rad * 1.3 * cs - 19; g.fillRect(sx - tw / 2 - 4, ny - 2, tw + 8, 15); g.fillStyle = FACTIONS[s.fac].color; g.fillText(nm, sx, ny); }
  }
  // odds labels
  for (const t of ui.targets) { const d = V.ships[t.id], s = B.ships[t.id]; const [sx, sy] = w2s(d.x, d.y); label(g, sx, sy - s.rad * 1.5 * cs - 22, t.head ? [t.head] : [`≈ ${t.exp.toFixed(1)} dmg`, t.txt], ui.hoverId === t.id ? '#ffffff' : '#ffc85a'); }
  if (ui.ghost && ui.ghost.vs) for (const t of ui.ghost.vs) {
    const d = V.ships[t.id], s = B.ships[t.id];
    const [sx, sy] = w2s(d.x, d.y), [gx, gy] = w2s(ui.ghost.pose.x, ui.ghost.pose.y);
    g.strokeStyle = 'rgba(255,200,90,0.55)'; g.lineWidth = 1.2; g.setLineDash([3, 5]); g.beginPath(); g.moveTo(gx, gy); g.lineTo(sx, sy); g.stroke(); g.setLineDash([]);
    label(g, sx, sy - s.rad * 1.5 * cs - 22, [`≈ ${t.exp.toFixed(1)} dmg`, t.txt], '#ffc85a');
  }
  if (ui.ghost && !ui.ghost.valid) { const [gx, gy] = w2s(ui.ghost.pose.x, ui.ghost.pose.y); label(g, gx, gy - 30, ['BLOCKED'], '#ff6a6a'); }
  for (const f of V.floats) {
    if (f.life > f.max) continue;
    const k = f.life / f.max;
    const [sx, sy] = w2s(f.x, f.y);
    g.font = `800 ${small ? Math.round(f.size * 0.8) : f.size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.globalAlpha = Math.min(1, k * 2.5);
    const yy = sy - (1 - k) * 40 - (f.dy || 0);
    g.lineWidth = 4; g.strokeStyle = 'rgba(3,6,12,0.9)'; g.strokeText(f.text, sx, yy);
    g.fillStyle = f.col; g.fillText(f.text, sx, yy);
  }
  g.globalAlpha = 1;
}
