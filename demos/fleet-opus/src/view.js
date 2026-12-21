// Canvas renderer + visual effects. Visual randomness uses Math.random (never affects the battle).
import { W, H, FACTIONS, BEACON_R, DEG, maxShields, preview, weaponReady, ORDERS } from './game.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const cam = { s0: 10, ox: 0, oy: 0, z: 1, fx: W / 2, fy: H / 2, tz: 1, tfx: W / 2, tfy: H / 2, shake: 0, S: 10, cx: 0, cy: 0, shx: 0, shy: 0 };
export const layout = { top: 54, bottom: 128, mobile: false };
let cv, ctx, dpr = 1, vw = 0, vh = 0, bg = null;

export function initView(canvas) { cv = canvas; ctx = cv.getContext('2d'); resize(); }
export function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1); vw = window.innerWidth; vh = window.innerHeight;
  cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr); cv.style.width = vw + 'px'; cv.style.height = vh + 'px';
  layout.mobile = vw < 760;
  layout.top = layout.mobile ? 44 : 54; layout.bottom = layout.mobile ? 210 : 132;
  const availW = vw - 20, availH = vh - layout.top - layout.bottom - 10;
  cam.s0 = Math.max(2, Math.min(availW / W, availH / H));
  cam.ox = (vw - W * cam.s0) / 2; cam.oy = layout.top + 5 + (availH - H * cam.s0) / 2;
  bg = makeBackground();
}
function makeBackground() {
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(vw * dpr)); c.height = Math.max(1, Math.round(vh * dpr));
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  const gr = g.createRadialGradient(vw * 0.5, vh * 0.45, 50, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.8);
  gr.addColorStop(0, '#0d1530'); gr.addColorStop(0.6, '#070b1a'); gr.addColorStop(1, '#020309');
  g.fillStyle = gr; g.fillRect(0, 0, vw, vh);
  for (let i = 0; i < 5; i++) {
    const x = Math.random() * vw, y = Math.random() * vh, r = 150 + Math.random() * 300;
    const cg = g.createRadialGradient(x, y, 0, x, y, r);
    const hue = [220, 260, 190, 300, 20][i];
    cg.addColorStop(0, `hsla(${hue},70%,45%,0.07)`); cg.addColorStop(1, 'hsla(0,0%,0%,0)');
    g.fillStyle = cg; g.fillRect(0, 0, vw, vh);
  }
  const n = Math.round((vw * vh) / 1800);
  for (let i = 0; i < n; i++) {
    const x = Math.random() * vw, y = Math.random() * vh, b = Math.random();
    g.fillStyle = `rgba(${200 + b * 55},${200 + b * 55},255,${0.15 + b * 0.6})`;
    const r = b > 0.97 ? 1.6 : b > 0.85 ? 1.1 : 0.6;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  return c;
}
export function updateCam(dt) {
  const k = 1 - Math.exp(-dt * 2.6);
  cam.z += (cam.tz - cam.z) * k; cam.fx += (cam.tfx - cam.fx) * k; cam.fy += (cam.tfy - cam.fy) * k;
  cam.shake = Math.max(0, cam.shake - dt * 2.2);
  cam.S = cam.s0 * cam.z; cam.cx = cam.ox + (W / 2) * cam.s0; cam.cy = cam.oy + (H / 2) * cam.s0;
  cam.shx = (Math.random() - 0.5) * cam.shake * 10; cam.shy = (Math.random() - 0.5) * cam.shake * 10;
}
export function focusOn(x, y, z) {
  cam.tz = z; const hw = W / 2 - W / (2 * z), hh = H / 2 - H / (2 * z);
  cam.tfx = clamp(x, W / 2 - hw, W / 2 + hw); cam.tfy = clamp(y, H / 2 - hh, H / 2 + hh);
}
export const toScreen = (x, y) => [cam.cx + (x - cam.fx) * cam.S + cam.shx, cam.cy + (y - cam.fy) * cam.S + cam.shy];
export const toWorld = (sx, sy) => [(sx - cam.cx - cam.shx) / cam.S + cam.fx, (sy - cam.cy - cam.shy) / cam.S + cam.fy];

// ---------- ship art ----------
const SHAPES = {
  bulwark: [[0.5, 0], [0.38, 0.05], [0.22, 0.09], [0.14, 0.15], [-0.08, 0.16], [-0.14, 0.2], [-0.36, 0.2], [-0.4, 0.14], [-0.5, 0.13]],
  vigil: [[0.5, 0], [0.3, 0.06], [0.08, 0.11], [-0.18, 0.13], [-0.3, 0.19], [-0.46, 0.19], [-0.5, 0.1]],
  kestrel: [[0.5, 0], [0.16, 0.1], [-0.18, 0.16], [-0.34, 0.3], [-0.5, 0.3], [-0.42, 0.1], [-0.5, 0.06]],
  pyre: [[0.18, 0], [0.5, 0.05], [0.47, 0.12], [0.22, 0.15], [0.0, 0.2], [-0.24, 0.24], [-0.4, 0.2], [-0.5, 0.12]],
  brand: [[0.5, 0], [0.44, 0.08], [0.22, 0.2], [-0.2, 0.24], [-0.36, 0.28], [-0.5, 0.22], [-0.46, 0.08]],
  cinder: [[0.5, 0.02], [0.18, 0.08], [0.02, 0.32], [-0.14, 0.3], [-0.12, 0.12], [-0.5, 0.1], [-0.42, 0]],
};
const FULL = {};
for (const k in SHAPES) { const h = SHAPES[k]; FULL[k] = h.concat(h.slice().reverse().map(([x, y]) => [x, -y])); }
const PAL = {
  concord: { a: '#dfe8f0', b: '#7d93a8', c: '#2c3d50', line: '#0d1a28', glow: '#7fe3ff', trim: '#5ec8ff' },
  cinder: { a: '#b46a50', b: '#5e2a1e', c: '#251009', line: '#120604', glow: '#ffb050', trim: '#ff6a3d' },
};
function hullPath(cls) { const p = FULL[cls]; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.closePath(); }
function drawHull(s, L, px, t, opt = {}) {
  const pal = PAL[s.side];
  const lw = px / L;
  hullPath(s.cls);
  if (opt.ghost) { ctx.strokeStyle = opt.ghost; ctx.lineWidth = lw * 1.5; ctx.setLineDash([lw * 4, lw * 3]); ctx.stroke(); ctx.setLineDash([]); return; }
  const g = ctx.createLinearGradient(0, -0.3, 0, 0.3);
  g.addColorStop(0, opt.dark ? '#3a3a40' : pal.a); g.addColorStop(0.45, opt.dark ? '#26262a' : pal.b); g.addColorStop(1, opt.dark ? '#101012' : pal.c);
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = pal.line; ctx.lineWidth = lw * 1.2; ctx.stroke();
  // plating
  ctx.save(); ctx.scale(0.72, 0.62); hullPath(s.cls); ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.lineWidth = lw; ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-0.42, -0.015, 0.75, 0.03);
  if (opt.dark) return;
  // details per class
  const trim = pal.trim;
  if (s.cls === 'bulwark' || s.cls === 'vigil') {
    ctx.fillStyle = pal.c; ctx.fillRect(-0.32, -0.07, 0.16, 0.14);
    ctx.fillStyle = trim; ctx.fillRect(-0.3, -0.02, 0.04, 0.04);
    ctx.fillStyle = '#1b2633';
    const xs = s.cls === 'bulwark' ? [0.18, 0.06, -0.06] : [0.12, -0.02];
    for (const x of xs) for (const y of [-0.105, 0.105]) { ctx.beginPath(); ctx.arc(x, y, 0.028, 0, 6.3); ctx.fill(); ctx.strokeStyle = trim; ctx.lineWidth = lw; ctx.stroke(); }
  } else if (s.cls === 'pyre' || s.cls === 'cinder') {
    const k = 0.5 + 0.5 * Math.sin(t * 6 + s.x);
    ctx.fillStyle = `rgba(255,${120 + k * 80},60,${0.6 + 0.4 * k})`;
    ctx.beginPath(); ctx.arc(s.cls === 'pyre' ? 0.26 : 0.3, 0, 0.035, 0, 6.3); ctx.fill();
    ctx.strokeStyle = trim; ctx.lineWidth = lw * 1.2; ctx.beginPath(); ctx.moveTo(-0.3, 0); ctx.lineTo(0.15, 0); ctx.stroke();
  } else if (s.cls === 'brand') {
    ctx.strokeStyle = trim; ctx.lineWidth = lw * 1.5;
    for (const y of [-0.15, 0.15]) { ctx.beginPath(); ctx.moveTo(-0.28, y); ctx.lineTo(0.18, y * 0.7); ctx.stroke(); }
    ctx.fillStyle = pal.c; ctx.fillRect(-0.36, -0.06, 0.14, 0.12);
  } else if (s.cls === 'kestrel') {
    ctx.fillStyle = trim; ctx.fillRect(-0.12, -0.02, 0.2, 0.04);
  }
  // engines
  const eng = s.c.size > 4 ? [-0.08, 0, 0.08] : [0];
  const fl = 0.7 + Math.random() * 0.3;
  ctx.globalCompositeOperation = 'lighter';
  for (const y of eng) {
    const gg = ctx.createRadialGradient(-0.5, y, 0, -0.5, y, 0.12 * fl * (opt.moving ? 1.6 : 1));
    gg.addColorStop(0, '#ffffff'); gg.addColorStop(0.3, pal.glow); gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(-0.5, y, 0.14 * (opt.moving ? 1.6 : 1), 0, 6.3); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

// ---------- effects ----------
const parts = [], shots = [], beams = [], texts = [], wrecks = [];
export let tray = null; export let banner = null;
export function setTray(t) { tray = t; }
export function setBanner(text, sub, dur = 1.6, color = '#fff') { banner = { text, sub, t: 0, dur, color }; }
export const fx = {
  spark(x, y, color, n = 10, sp = 8) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, v = sp * (0.3 + Math.random()); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.3 + Math.random() * 0.4, size: 0.15 + Math.random() * 0.2, color, add: true }); } },
  smoke(x, y, n = 1, col = 'rgba(70,70,80,') { for (let i = 0; i < n; i++) parts.push({ x: x + (Math.random() - 0.5) * 0.6, y: y + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 1.2, vy: (Math.random() - 0.5) * 1.2, life: 0, max: 1.2 + Math.random(), size: 0.5 + Math.random() * 0.6, grow: 1.2, color: col, smoke: true }); },
  flash(x, y, r, color) { parts.push({ x, y, vx: 0, vy: 0, life: 0, max: 0.35, size: r, color, add: true, flash: true }); },
  ring(x, y, r0, r1, dur, color, w = 0.3) { parts.push({ x, y, vx: 0, vy: 0, life: 0, max: dur, size: r0, r1, color, ring: true, w }); },
  text(x, y, str, color = '#fff', size = 15) { let yy = y; for (let k = 0; k < 6; k++) { if (texts.some((t) => t.life < 0.9 && Math.abs(t.x - x) < 6 && Math.abs(t.y - yy) < 1.5)) yy += 1.7; else break; } texts.push({ x, y: yy, str, color, size, life: 0, max: 2 }); },
  shot(o) { shots.push({ t: 0, ...o }); },
  beam(x0, y0, x1, y1, dur, color, w) { beams.push({ x0, y0, x1, y1, t: 0, dur, color, w }); },
  shield(s, ang) { s.d.shieldFlash = 1; s.d.shieldAng = ang; },
  explode(s) {
    const { x, y, h } = s.d; const L = s.c.size;
    fx.flash(x, y, L * 1.4, '#fff3d0'); fx.ring(x, y, 0.5, L * 3.2, 1.1, 'rgba(255,200,140,', 0.5); fx.ring(x, y, 0.3, L * 2, 0.7, 'rgba(255,255,255,', 0.25);
    fx.spark(x, y, '#ffcf70', 40, 16); fx.spark(x, y, PAL[s.side].trim, 20, 10);
    for (let i = 0; i < 12; i++) fx.smoke(x + (Math.random() - 0.5) * L, y + (Math.random() - 0.5) * L, 1, 'rgba(90,70,60,');
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.3, v = 3 + Math.random() * 8; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 1.5 + Math.random(), size: 0.15 + Math.random() * 0.25, color: '#555', debris: true, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10 }); }
    const cut = (Math.random() - 0.5) * 0.2;
    const edge = []; for (let i = 0; i <= 6; i++) edge.push([cut + (Math.random() - 0.5) * 0.08, -0.4 + (i * 0.8) / 6]);
    const dir = [Math.cos(h), Math.sin(h)];
    wrecks.push({ s, x, y, h, cut, edge, front: true, vx: dir[0] * 0.8 + (Math.random() - 0.5), vy: dir[1] * 0.8 + (Math.random() - 0.5), vh: (Math.random() - 0.5) * 0.5, t: 0 });
    wrecks.push({ s, x, y, h, cut, edge, front: false, vx: -dir[0] * 0.6 + (Math.random() - 0.5), vy: -dir[1] * 0.6 + (Math.random() - 0.5), vh: (Math.random() - 0.5) * 0.5, t: 0 });
    cam.shake = Math.min(1.4, cam.shake + 1.1);
  },
  clear() { parts.length = shots.length = beams.length = texts.length = wrecks.length = 0; tray = null; banner = null; },
};
export function updateFx(dt, ships) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life += dt; if (p.life >= p.max) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 1.5; p.vy *= 1 - dt * 1.5; if (p.grow) p.size += p.grow * dt; if (p.vr) p.rot += p.vr * dt;
  }
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]; s.t += dt;
    if (s.t >= 0 && !s.launched) { s.launched = true; if (s.onLaunch) s.onLaunch(); }
    if (s.t >= s.dur) { shots.splice(i, 1); if (s.onHit) s.onHit(); }
  }
  for (let i = beams.length - 1; i >= 0; i--) { beams[i].t += dt; if (beams[i].t >= beams[i].dur) beams.splice(i, 1); }
  for (let i = texts.length - 1; i >= 0; i--) { const t = texts[i]; t.life += dt; if (t.life >= t.max) texts.splice(i, 1); }
  for (const w of wrecks) { w.t += dt; const f = Math.exp(-w.t * 0.25); w.x += w.vx * dt * f; w.y += w.vy * dt * f; w.h += w.vh * dt * f; if (w.t < 6 && Math.random() < dt * 6) fx.smoke(w.x, w.y, 1, 'rgba(80,60,50,'); }
  if (tray) tray.t += dt;
  if (banner) { banner.t += dt; if (banner.t > banner.dur) banner = null; }
  for (const s of ships) {
    s.d.flash = Math.max(0, s.d.flash - dt * 3); s.d.shieldFlash = Math.max(0, s.d.shieldFlash - dt * 2.2);
    if (s.d.dead) continue;
    const frac = s.d.hull / s.c.hull;
    if (frac < 0.6 && Math.random() < dt * (frac < 0.35 ? 10 : 4)) fx.smoke(s.d.x - Math.cos(s.d.h) * s.c.size * 0.3, s.d.y - Math.sin(s.d.h) * s.c.size * 0.3, 1);
    if ((s.burning || frac < 0.35) && Math.random() < dt * 8) parts.push({ x: s.d.x + (Math.random() - 0.5) * s.c.size * 0.5, y: s.d.y + (Math.random() - 0.5) * s.c.size * 0.3, vx: 0, vy: 0, life: 0, max: 0.4, size: 0.25 + Math.random() * 0.3, color: '#ff8a30', add: true, flash: true });
    if (s.d.moving && Math.random() < dt * 30) { const L = s.c.size; parts.push({ x: s.d.x - Math.cos(s.d.h) * L * 0.5, y: s.d.y - Math.sin(s.d.h) * L * 0.5, vx: -Math.cos(s.d.h) * 2, vy: -Math.sin(s.d.h) * 2, life: 0, max: 0.6, size: 0.25, color: PAL[s.side].glow, add: true, flash: true }); }
  }
}

// ---------- world drawing ----------
function drawMat(px, t) {
  ctx.save();
  ctx.shadowColor = 'rgba(80,140,255,0.25)'; ctx.shadowBlur = 30;
  ctx.fillStyle = 'rgba(8,14,30,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  ctx.strokeStyle = 'rgba(120,170,255,0.06)'; ctx.lineWidth = px;
  ctx.beginPath();
  for (let x = 5; x < W; x += 5) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = 5; y < H; y += 5) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(140,190,255,0.35)'; ctx.lineWidth = px * 1.5; ctx.strokeRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(140,190,255,0.5)'; ctx.lineWidth = px * 3;
  const c = 3; ctx.beginPath();
  for (const [x, y, dx, dy] of [[0, 0, 1, 1], [W, 0, -1, 1], [0, H, 1, -1], [W, H, -1, -1]]) { ctx.moveTo(x + dx * c, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * c); }
  ctx.stroke();
}
let rockCache = null;
function rocksFor(st) {
  if (rockCache && rockCache.st === st.terrain) return rockCache.rocks;
  const rocks = [];
  for (const f of st.terrain.fields) {
    const n = Math.round(f.r * 3.2);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.3, r = Math.sqrt(Math.random()) * f.r * 0.92, sz = 0.3 + Math.random() * 0.9;
      const pts = []; const k = 6 + Math.floor(Math.random() * 4);
      for (let j = 0; j < k; j++) { const aa = (j / k) * 6.283; const rr = sz * (0.65 + Math.random() * 0.45); pts.push([Math.cos(aa) * rr, Math.sin(aa) * rr]); }
      rocks.push({ x: f.x + Math.cos(a) * r, y: f.y + Math.sin(a) * r, pts, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, shade: 0.5 + Math.random() * 0.5 });
    }
  }
  rockCache = { st: st.terrain, rocks };
  return rocks;
}
function drawTerrain(st, t, px) {
  const T = st.terrain;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [i, n] of T.nebulae.entries()) {
    for (let k = 0; k < 4; k++) {
      const a = t * 0.05 * (k % 2 ? 1 : -1) + k * 1.7 + i;
      const x = n.x + Math.cos(a) * n.r * 0.25, y = n.y + Math.sin(a) * n.r * 0.25;
      const g = ctx.createRadialGradient(x, y, 0, x, y, n.r * (0.8 + k * 0.1));
      const hue = [285, 200, 320, 250][k];
      g.addColorStop(0, `hsla(${hue},80%,55%,0.16)`); g.addColorStop(0.6, `hsla(${hue},80%,45%,0.07)`); g.addColorStop(1, 'hsla(0,0%,0%,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, n.r * 1.1, 0, 6.3); ctx.fill();
    }
  }
  ctx.restore();
  for (const n of T.nebulae) { ctx.strokeStyle = 'rgba(200,140,255,0.18)'; ctx.lineWidth = px; ctx.setLineDash([px * 6, px * 6]); ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); }
  // planet
  const p = T.planet;
  const hue = 20 + p.hue * 200;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.strokeStyle = `hsla(${hue},40%,70%,0.35)`; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.8, p.r * 0.5, -0.35, Math.PI, Math.PI * 2); ctx.stroke();
  const atm = ctx.createRadialGradient(0, 0, p.r * 0.9, 0, 0, p.r * 1.35);
  atm.addColorStop(0, `hsla(${hue},80%,60%,0.35)`); atm.addColorStop(1, 'hsla(0,0%,0%,0)');
  ctx.fillStyle = atm; ctx.beginPath(); ctx.arc(0, 0, p.r * 1.35, 0, 6.3); ctx.fill();
  const body = ctx.createRadialGradient(-p.r * 0.4, -p.r * 0.4, p.r * 0.1, 0, 0, p.r);
  body.addColorStop(0, `hsl(${hue},45%,62%)`); body.addColorStop(0.55, `hsl(${hue + 15},40%,34%)`); body.addColorStop(1, `hsl(${hue + 25},45%,10%)`);
  ctx.fillStyle = body; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, 6.3); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.globalAlpha = 0.18; ctx.strokeStyle = `hsl(${hue - 10},50%,80%)`;
  for (let i = -3; i <= 3; i++) { ctx.lineWidth = 0.35 + (i % 2) * 0.3; ctx.beginPath(); ctx.ellipse(0, i * p.r * 0.28, p.r * 1.2, p.r * 0.08, 0.15, 0, 6.3); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = `hsla(${hue},60%,80%,0.6)`; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.8, p.r * 0.5, -0.35, 0, Math.PI); ctx.stroke();
  ctx.restore();
  // asteroid fields
  for (const f of T.fields) { ctx.strokeStyle = 'rgba(200,170,120,0.22)'; ctx.lineWidth = px; ctx.setLineDash([px * 3, px * 5]); ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); }
  for (const r of rocksFor(st)) {
    ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.rot + t * r.vr);
    ctx.beginPath(); r.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    const g = ctx.createLinearGradient(-0.8, -0.8, 0.8, 0.8);
    g.addColorStop(0, `rgba(${170 * r.shade},${150 * r.shade},${130 * r.shade},1)`); g.addColorStop(1, '#1c1814');
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = px; ctx.stroke();
    ctx.restore();
  }
  // beacons
  for (const b of st.beacons) {
    const col = b.owner === 'concord' ? FACTIONS.concord.color : b.owner === 'cinder' ? FACTIONS.cinder.color : b.owner === 'contested' ? '#ffffff' : '#9aa6b8';
    ctx.strokeStyle = col; ctx.globalAlpha = 0.25; ctx.lineWidth = px * 1.2; ctx.setLineDash([px * 2, px * 4]);
    ctx.beginPath(); ctx.arc(b.x, b.y, BEACON_R, 0, 6.3); ctx.stroke(); ctx.setLineDash([]);
    const k = (t * 0.6) % 1; ctx.globalAlpha = 0.5 * (1 - k); ctx.beginPath(); ctx.arc(b.x, b.y, 0.6 + k * 2.5, 0, 6.3); ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = col;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(t * 0.8); ctx.beginPath(); ctx.moveTo(0, -0.8); ctx.lineTo(0.55, 0); ctx.lineTo(0, 0.8); ctx.lineTo(-0.55, 0); ctx.closePath(); ctx.fill(); ctx.restore();
  }
}
function wedge(x, y, h, arc, range, color, alpha) {
  let a0, a1;
  if (arc === 'fore') { a0 = -45; a1 = 45; } else if (arc === 'lance') { a0 = -25; a1 = 25; } else if (arc === 'port') { a0 = -135; a1 = -45; } else if (arc === 'stbd') { a0 = 45; a1 = 135; } else { a0 = -180; a1 = 180; }
  ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, range, h + a0 * DEG, h + a1 * DEG); ctx.closePath();
  ctx.fillStyle = color; ctx.globalAlpha = alpha; ctx.fill(); ctx.globalAlpha = Math.min(1, alpha * 3.5); ctx.strokeStyle = color; ctx.stroke(); ctx.globalAlpha = 1;
}
const DMG_PTS = [[0.18, 0.04], [-0.12, -0.07], [0.04, 0.08], [-0.3, 0.05], [0.28, -0.025], [-0.22, -0.1], [0.1, -0.07], [-0.38, -0.04], [-0.02, 0.0], [-0.42, 0.08]];
const WCOL = { battery: '#ffd36e', lance: '#ff5a3c', torpedo: '#7affc8', craft: '#ff9de0' };
function drawArcs(st, s, pose, px, alpha) {
  ctx.lineWidth = px;
  for (const w of s.weapons) { if (!weaponReady(w) && alpha > 0.05) continue; wedge(pose.x, pose.y, pose.h, w.arc, w.range, WCOL[w.kind], w.arc === 'any' ? alpha * 0.35 : alpha); }
}
function drawPreviews(st, ui, t, px) {
  const hs = ui.hoverShip;
  if (hs && hs.alive && ui.playerSide && hs !== ui.sel && hs !== ui.hoverTarget) drawArcs(st, hs, hs, px, 0.05);
  const s = ui.sel;
  if (!s || !s.alive) return;
  if (ui.step === 'helm' && ui.opts) {
    const hov = ui.hoverOpt;
    drawArcs(st, s, hov || s, px, hov ? 0.09 : 0.04);
    ctx.strokeStyle = 'rgba(160,220,255,0.13)'; ctx.lineWidth = px * 1.2;
    for (const o of ui.opts) { if (!o.valid || o === hov) continue; ctx.beginPath(); o.path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); }
    for (const o of ui.opts) {
      if (!o.valid) continue;
      const isH = o === hov;
      if (isH) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = px * 2.5; ctx.beginPath(); o.path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.setLineDash([px * 6, px * 4]); ctx.stroke(); ctx.setLineDash([]); }
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.h);
      const col = o.hazard ? '#ffb347' : o.spd > s.spd ? '#8dffb0' : o.spd < s.spd ? '#b9a6ff' : '#9fe6ff';
      ctx.fillStyle = col; ctx.globalAlpha = isH ? 1 : 0.85;
      const r = isH ? 0.95 : 0.62;
      ctx.beginPath(); ctx.moveTo(r * 1.4, 0); ctx.lineTo(-r, r); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r, -r); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = px; ctx.stroke();
      ctx.globalAlpha = 1;
      if (isH) { const L = s.c.size; ctx.scale(L, L); drawHull(s, L, px, t, { ghost: 'rgba(255,255,255,0.85)' }); }
      ctx.restore();
    }
    if (hov) {
      for (const e of st.ships) {
        if (!e.alive || e.side === s.side) continue;
        let tot = 0, any = false;
        for (const w of s.weapons) { if (!weaponReady(w)) continue; const pv = preview(st, s, hov, w, e, ui.pendingOrder); if (pv) { tot += pv.exp; any = true; } }
        if (any) { ctx.strokeStyle = '#ffd36e'; ctx.globalAlpha = 0.6; ctx.lineWidth = px * 1.5; ctx.setLineDash([px * 3, px * 3]); ctx.beginPath(); ctx.moveTo(hov.x, hov.y); ctx.lineTo(e.x, e.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; ui.hoverExp.push({ e, tot }); }
      }
    }
  } else if (ui.step === 'fire') {
    drawArcs(st, s, s, px, 0.06);
    for (const fo of ui.fireOpts || []) {
      const e = fo.target; const isH = ui.hoverTarget === e;
      ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = px * (isH ? 3 : 2); ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 6);
      const r = e.c.size * 0.75; ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, 6.3); ctx.stroke();
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + t; ctx.beginPath(); ctx.moveTo(e.x + Math.cos(a) * r * 0.8, e.y + Math.sin(a) * r * 0.8); ctx.lineTo(e.x + Math.cos(a) * r * 1.3, e.y + Math.sin(a) * r * 1.3); ctx.stroke(); }
      ctx.globalAlpha = 1;
      if (isH) { ctx.strokeStyle = '#ffd36e'; ctx.setLineDash([px * 4, px * 3]); ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); ctx.stroke(); ctx.setLineDash([]); }
    }
  }
}
function drawShips(st, ui, t, px) {
  for (const w of wrecks) {
    const s = w.s, L = s.c.size;
    ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(w.h); ctx.scale(L, L);
    ctx.beginPath();
    if (w.front) { ctx.moveTo(0.7, -0.5); ctx.lineTo(0.7, 0.5); } else { ctx.moveTo(-0.7, -0.5); ctx.lineTo(-0.7, 0.5); }
    for (let i = w.edge.length - 1; i >= 0; i--) ctx.lineTo(w.edge[i][0], w.edge[i][1] * 1.25);
    ctx.closePath(); ctx.clip();
    ctx.globalAlpha = 0.85; drawHull(s, L, px, t, { dark: true });
    const k = Math.max(0, 1 - w.t / 5);
    if (k > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(255,140,40,${k})`; ctx.lineWidth = 0.06; ctx.beginPath(); w.edge.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.globalCompositeOperation = 'source-over'; }
    ctx.restore();
  }
  for (const s of st.ships) {
    if (s.d.dead) continue;
    const L = s.c.size, d = s.d;
    const mine = ui.playerSide === s.side;
    if (ui.step === 'select' && mine && s.alive && !s.activated) {
      ctx.strokeStyle = FACTIONS[s.side].color; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 5); ctx.lineWidth = px * 2;
      ctx.beginPath(); ctx.arc(d.x, d.y, L * 0.7, 0, 6.3); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (ui.sel === s || ui.activeShip === s) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = px * 2; ctx.setLineDash([px * 5, px * 4]); ctx.lineDashOffset = -t * 20;
      ctx.beginPath(); ctx.arc(d.x, d.y, L * 0.72, 0, 6.3); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    }
    ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.h);
    // shadow on the mat
    ctx.save(); ctx.translate(0.5, 0.7); ctx.scale(L, L); hullPath(s.cls); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill(); ctx.restore();
    ctx.scale(L, L);
    ctx.globalAlpha = s.activated && !d.moving && st.activeShip !== s ? 0.8 : 1;
    drawHull(s, L, px, t, { moving: d.moving });
    const dmg = 1 - d.hull / s.c.hull;
    if (dmg > 0.05) {
      const n = Math.min(7, Math.ceil(dmg * 7)), base = (parseInt(s.id.split('-')[1], 10) || 0) * 3;
      for (let i = 0; i < n; i++) {
        const [hx, hy] = DMG_PTS[(i + base) % DMG_PTS.length];
        ctx.fillStyle = 'rgba(12,8,6,0.8)'; ctx.beginPath(); ctx.arc(hx, hy, 0.055, 0, 6.3); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,${110 + Math.random() * 90},40,${0.45 + Math.random() * 0.5})`; ctx.beginPath(); ctx.arc(hx, hy, 0.024, 0, 6.3); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    if (d.flash > 0) { ctx.globalCompositeOperation = 'lighter'; hullPath(s.cls); ctx.fillStyle = `rgba(255,220,180,${d.flash * 0.6})`; ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (d.shieldFlash > 0 || s.braced) {
      const k = Math.max(d.shieldFlash, s.braced ? 0.25 + 0.1 * Math.sin(t * 4) : 0);
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.h); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, 0, L * 0.3, 0, 0, L * 0.68);
      const c = s.side === 'concord' ? '120,220,255' : '255,170,90';
      g.addColorStop(0, `rgba(${c},0)`); g.addColorStop(0.8, `rgba(${c},${0.25 * k})`); g.addColorStop(1, `rgba(${c},${0.9 * k})`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, L * 0.68, L * 0.4, 0, 0, 6.3); ctx.fill();
      if (d.shieldFlash > 0) { const a = (d.shieldAng || 0) - d.h; ctx.strokeStyle = `rgba(255,255,255,${d.shieldFlash})`; ctx.lineWidth = 0.18; ctx.beginPath(); ctx.ellipse(0, 0, L * 0.68, L * 0.4, 0, a - 0.6, a + 0.6); ctx.stroke(); }
      ctx.restore();
    }
  }
}
function drawFx(px) {
  for (const b of beams) {
    const k = b.t / b.dur, a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const [w, al] of [[b.w * 3.5, 0.15], [b.w * 1.8, 0.35], [b.w * 0.6, 1]]) { ctx.strokeStyle = al === 1 ? '#fff6e0' : b.color; ctx.globalAlpha = a * al; ctx.lineWidth = w * (0.8 + Math.random() * 0.4); ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke(); }
    ctx.restore();
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const s of shots) {
    if (s.t < 0) continue;
    const k = Math.min(1, s.t / s.dur);
    if (s.kind === 'craft') {
      const mx = (s.x0 + s.x1) / 2 + s.nx * s.bend, my = (s.y0 + s.y1) / 2 + s.ny * s.bend;
      const q = (u) => [(1 - u) * (1 - u) * s.x0 + 2 * (1 - u) * u * mx + u * u * s.x1, (1 - u) * (1 - u) * s.y0 + 2 * (1 - u) * u * my + u * u * s.y1];
      const [x, y] = q(k), [x2, y2] = q(Math.max(0, k - 0.04));
      const a = Math.atan2(y - y2, x - x2);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = s.color; ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.moveTo(0.45, 0); ctx.lineTo(-0.3, 0.25); ctx.lineTo(-0.3, -0.25); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.strokeStyle = s.color; ctx.globalAlpha = 0.4; ctx.lineWidth = px * 1.5; ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x, y); ctx.stroke();
      continue;
    }
    const x = s.x0 + (s.x1 - s.x0) * k, y = s.y0 + (s.y1 - s.y0) * k;
    const tl = s.kind === 'torp' ? 0.12 : 0.06;
    const k2 = Math.max(0, k - tl), x2 = s.x0 + (s.x1 - s.x0) * k2, y2 = s.y0 + (s.y1 - s.y0) * k2;
    ctx.globalAlpha = 1; ctx.strokeStyle = s.color; ctx.lineWidth = s.kind === 'torp' ? 0.35 : 0.18; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, s.kind === 'torp' ? 0.3 : 0.12, 0, 6.3); ctx.fill();
  }
  for (const p of parts) {
    const k = p.life / p.max;
    if (p.ring) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = p.color + (1 - k) + ')'; ctx.lineWidth = p.w * (1 - k) + px; ctx.beginPath(); ctx.arc(p.x, p.y, p.size + (p.r1 - p.size) * Math.sqrt(k), 0, 6.3); ctx.stroke(); continue; }
    if (p.smoke) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = p.color + 0.35 * (1 - k) + ')'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.3); ctx.fill(); continue; }
    if (p.debris) { ctx.globalCompositeOperation = 'source-over'; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = '#6a6460'; ctx.globalAlpha = 1 - k; ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size); ctx.restore(); ctx.globalAlpha = 1; continue; }
    ctx.globalCompositeOperation = 'lighter';
    if (p.flash) { const r = p.size * (0.6 + k); const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, p.color); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = 1 - k; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.3); ctx.fill(); ctx.globalAlpha = 1; continue; }
    ctx.globalAlpha = 1 - k; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.3); ctx.fill(); ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ---------- screen-space overlays ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function drawLabels(st, ui, t) {
  const S = cam.S;
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const s of st.ships) {
    if (s.d.dead) continue;
    const [x, y] = toScreen(s.d.x, s.d.y + s.c.size * 0.42);
    const col = FACTIONS[s.side].color;
    const fs = Math.max(9, Math.min(12, S * 0.95));
    ctx.font = `600 ${fs}px "Trebuchet MS", sans-serif`;
    ctx.globalAlpha = s.activated && st.activeShip !== s ? 0.55 : 1;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(s.name.toUpperCase(), x + 1, y + 1);
    ctx.fillStyle = col; ctx.fillText(s.name.toUpperCase(), x, y);
    const n = s.c.hull, bw = Math.max(2.5, Math.min(5, S * 0.4)), tw = n * (bw + 1);
    for (let i = 0; i < n; i++) { ctx.fillStyle = i < s.d.hull ? (s.d.hull / n < 0.35 ? '#ff5a4a' : s.d.hull / n < 0.6 ? '#ffc04a' : '#7dff9a') : 'rgba(255,255,255,0.15)'; ctx.fillRect(x - tw / 2 + i * (bw + 1), y + fs + 2, bw, 4); }
    const ms = maxShields(s) * (s.braced ? 2 : 1);
    for (let i = 0; i < Math.max(ms, s.shields); i++) { ctx.fillStyle = i < s.shields ? '#7fd8ff' : 'rgba(127,216,255,0.2)'; ctx.beginPath(); ctx.arc(x - (Math.max(ms, s.shields) - 1) * 4 + i * 8, y + fs + 11, 2.6, 0, 6.3); ctx.fill(); }
    if (s.burning) { ctx.fillStyle = '#ff8a30'; ctx.fillText('▲ FIRE', x, y + fs + 15); }
    ctx.globalAlpha = 1;
  }
  for (const tx of texts) {
    const k = tx.life / tx.max; const [x, y] = toScreen(tx.x, tx.y);
    ctx.globalAlpha = k < 0.8 ? 1 : (1 - k) / 0.2; ctx.font = `800 ${tx.size}px "Trebuchet MS", sans-serif`;
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillText(tx.str, x + 1.5, y - k * 30 + 1.5); ctx.fillStyle = tx.color; ctx.fillText(tx.str, x, y - k * 30);
    ctx.globalAlpha = 1;
  }
  // beacon VP tags
  ctx.font = '600 10px sans-serif';
  for (const b of st.beacons) { const [x, y] = toScreen(b.x, b.y + 1.2); ctx.fillStyle = 'rgba(200,210,230,0.6)'; ctx.fillText('BEACON', x, y); }
}
function drawTooltip(st, ui) {
  const lines = [];
  let anchor = null;
  if (ui.step === 'helm' && ui.hoverOpt) {
    const o = ui.hoverOpt, s = ui.sel;
    const turn = o.step === 0 ? 'straight' : `${Math.abs(o.step * s.c.turn)}° ${o.step < 0 ? 'port' : 'starboard'}`;
    lines.push([`Speed ${o.spd} (${o.spd > s.spd ? 'accelerate' : o.spd < s.spd ? 'slow' : 'hold'}) · ${turn}`, '#fff']);
    if (o.hazard) lines.push(['Asteroids: roll 2 dice, each 1 = 1 hull', '#ffb347']);
    if (o.forced) lines.push(['Edge of the battle area!', '#ff7070']);
    if (ui.hoverExp.length) for (const h of ui.hoverExp) lines.push([`${h.e.name}: ≈${h.tot.toFixed(1)} hull dmg`, '#ffd36e']);
    else lines.push(['No targets from here', '#8892a6']);
    anchor = toScreen(o.x, o.y);
  } else if (ui.step === 'fire' && ui.hoverTarget) {
    const s = ui.sel, e = ui.hoverTarget;
    const rng = Math.hypot(e.x - s.x, e.y - s.y);
    lines.push([`Fire on ${e.name} (${e.c.role}) · range ${rng.toFixed(0)}u`, '#fff']);
    let tot = 0, pk = 0;
    for (const w of s.weapons) {
      if (!weaponReady(w)) continue; const pv = preview(st, s, s, w, e, s.order); if (!pv) continue;
      tot += pv.exp; pk = Math.max(pk, pv.pKill);
      lines.push([`${w.name}: ${pv.n} dice, hit on ${pv.t}+${w.pierce ? ' · pierces' : pv.sh ? ` · vs ${pv.sh} shield` : ''} → ≈${pv.exp.toFixed(1)}`, WCOL[w.kind]]);
    }
    lines.push([`Expected ${tot.toFixed(1)} hull · best single-gun kill chance ${(pk * 100).toFixed(0)}%`, '#ff8f7a']);
    anchor = toScreen(e.x, e.y);
  }
  if (!lines.length) return;
  ctx.font = '600 12px "Trebuchet MS", sans-serif';
  const w = Math.max(...lines.map((l) => ctx.measureText(l[0]).width)) + 18, h = lines.length * 16 + 10;
  let x = anchor[0] + 24, y = anchor[1] - h / 2;
  if (x + w > vw - 8) x = anchor[0] - 24 - w;
  y = clamp(y, layout.top + 4, vh - layout.bottom - h - 4);
  rr(x, y, w, h, 6); ctx.fillStyle = 'rgba(6,10,22,0.9)'; ctx.fill(); ctx.strokeStyle = 'rgba(140,190,255,0.4)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  lines.forEach(([l, c], i) => { ctx.fillStyle = c; ctx.fillText(l, x + 9, y + 6 + i * 16); });
}
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
function drawDie(x, y, sz, v, style, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  rr(-sz / 2, -sz / 2, sz, sz, sz * 0.18);
  const fill = style === 'crit' ? '#ffd34a' : style === 'hit' ? '#f4f6fb' : style === 'miss' ? '#2a2f3c' : '#dfe4ee';
  if (style === 'crit') { ctx.shadowColor = '#ffcc33'; ctx.shadowBlur = 16; }
  else if (style === 'hit') { ctx.shadowColor = 'rgba(160,220,255,0.8)'; ctx.shadowBlur = 10; }
  ctx.fillStyle = fill; ctx.fill(); ctx.shadowBlur = 0;
  ctx.strokeStyle = style === 'miss' ? '#444b5c' : 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = style === 'miss' ? '#5a6275' : style === 'crit' ? '#7a2a00' : '#111826';
  for (const [px, py] of PIPS[v]) { ctx.beginPath(); ctx.arc(px * sz * 0.24, py * sz * 0.24, sz * 0.085, 0, 6.3); ctx.fill(); }
  ctx.restore();
}
function drawTray() {
  if (!tray) return;
  const k = tray.t;
  if (k > tray.hold) return;
  const n = tray.dice.length, sz = layout.mobile ? 24 : 32, gap = sz * 0.35;
  const w = Math.max(n * (sz + gap) + 40, 340), h = sz + 62;
  const x = vw / 2 - w / 2, y = layout.mobile ? vh - layout.bottom + 6 : vh - h - 12;
  const fade = k > tray.hold - 0.3 ? (tray.hold - k) / 0.3 : Math.min(1, k * 8);
  ctx.globalAlpha = fade;
  rr(x, y, w, h, 10); ctx.fillStyle = 'rgba(14,20,36,0.94)'; ctx.fill(); ctx.strokeStyle = tray.color; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.font = '700 12px "Trebuchet MS", sans-serif';
  ctx.fillStyle = tray.color; ctx.fillText(tray.label, vw / 2, y + 7);
  const rolling = k < tray.roll;
  tray.dice.forEach((d, i) => {
    const dx = vw / 2 - ((n - 1) * (sz + gap)) / 2 + i * (sz + gap), dy = y + 22 + sz / 2;
    if (rolling) drawDie(dx + (Math.random() - 0.5) * 4, dy + (Math.random() - 0.5) * 4, sz, 1 + Math.floor(Math.random() * 6), 'roll', (Math.random() - 0.5) * 0.8);
    else { const pop = Math.max(0, 1 - (k - tray.roll) * 6); drawDie(dx, dy - pop * 6, sz * (1 + pop * 0.15), d.v, d.crit ? 'crit' : d.hit ? 'hit' : 'miss', 0); }
  });
  ctx.font = '600 12px "Trebuchet MS", sans-serif';
  ctx.fillStyle = rolling ? '#8fa0bd' : '#ffffff';
  ctx.fillText(rolling ? tray.need : tray.sub, vw / 2, y + sz + 30);
  ctx.globalAlpha = 1;
}
function drawBanner() {
  if (!banner) return;
  const k = banner.t / banner.dur; const a = k < 0.15 ? k / 0.15 : k > 0.75 ? (1 - k) / 0.25 : 1;
  const y = layout.top + (vh - layout.top - layout.bottom) * 0.42;
  ctx.globalAlpha = a * 0.7; const g = ctx.createLinearGradient(0, 0, vw, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, y - 40, vw, 84);
  ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 ${layout.mobile ? 26 : 40}px "Trebuchet MS", sans-serif`; ctx.fillStyle = banner.color;
  ctx.fillText(banner.text, vw / 2 + (1 - Math.min(1, k * 4)) * 40, y - 6);
  if (banner.sub) { ctx.font = '600 14px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#c8d4ea'; ctx.fillText(banner.sub, vw / 2, y + 26); }
  ctx.globalAlpha = 1;
}
export function draw(st, ui, t) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(bg, 0, 0, vw, vh);
  if (!st) return;
  const S = cam.S;
  ctx.setTransform(dpr * S, 0, 0, dpr * S, dpr * (cam.cx - cam.fx * S + cam.shx), dpr * (cam.cy - cam.fy * S + cam.shy));
  const px = 1 / S;
  ui.hoverExp = [];
  drawMat(px, t);
  drawTerrain(st, t, px);
  drawPreviews(st, ui, t, px);
  drawShips(st, ui, t, px);
  drawFx(px);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawLabels(st, ui, t);
  drawTooltip(st, ui);
  drawTray();
  drawBanner();
}
export { WCOL, ORDERS };
