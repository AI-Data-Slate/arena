import { W, H, MAX_ROUNDS, FACTIONS, CLASSES, ORDERS, other, angNorm, newBattle, helmOptions, beginActivation, commitMove, fireOptions, fire, endActivation, aiPickShip, aiChooseTarget, unactivated, maxShields, maxSpeed, weaponReady } from './game.js';
import { initView, resize, draw, updateFx, updateCam, focusOn, fx, setTray, setBanner, toWorld, toScreen, cam, layout, tray, WCOL } from './view.js';
import { sfx, setMuted, isMuted, unlock, setQuiet } from './audio.js';

const params = new URLSearchParams(location.search);
const ATTRACT = params.get('attract') === '1';
const baseSeed = params.get('seed') || 'iw-' + Math.floor(Math.random() * 1e9).toString(36);
const $ = (id) => document.getElementById(id);

let speedMul = 1;
let st = null, mode = 'title', attractCount = 0, resultTimer = 0, aiTimer = 0, battleNo = 0;
const ui = { logShown: 0, vpShown: { concord: 0, cinder: 0 }, step: 'wait', sel: null, opts: null, hoverOpt: null, hoverTarget: null, fireOpts: null, pendingOrder: null, playerSide: null, activeShip: null, hoverExp: [], hoverShip: null };

// ---------- animation queue ----------
const Q = []; let cur = null;
const enqueue = (ev) => Q.push(ev);
const busy = () => !!cur || Q.length > 0;
function updateQueue(dt) {
  let guard = 0;
  while (guard++ < 4) {
    if (!cur && Q.length) { cur = Q.shift(); cur.t = 0; if (cur.start) cur.start(); }
    if (!cur) return;
    cur.t += dt; const k = Math.min(1, cur.t / cur.dur);
    if (cur.tick) cur.tick(k, cur.t);
    if (cur.t >= cur.dur) { const c = cur; cur = null; if (c.end) c.end(); dt = 0; continue; }
    return;
  }
}
const pace = () => (ATTRACT ? 0.85 : 1);

// ---------- presentation of rules records ----------
function reveal(rec) { if (rec && rec.logIdx != null) { ui.logShown = Math.max(ui.logShown, rec.logIdx); ui.vpShown = rec.vp; } }
function playOrder(s, order) {
  enqueue({ dur: 0.75 * pace(), start() { fx.text(s.x, s.y - s.c.size * 0.6, ORDERS[order].name.toUpperCase() + '!', '#ffe08a', 17); sfx.click(); if (order === 'brace') { s.d.shieldFlash = 1; sfx.shield(); } focusOn(s.x, s.y, 1.08); } });
}
function playMove(rec) {
  const s = rec.ship, path = rec.path;
  enqueue({ dur: 1.05 * pace(), start() { s.d.moving = true; sfx.engine(); focusOn(path[path.length >> 1].x, path[path.length >> 1].y, 1.06); },
    tick(k) {
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const f = e * (path.length - 1), i = Math.min(path.length - 2, Math.floor(f)), u = f - i, a = path[i], b = path[i + 1];
      s.d.x = a.x + (b.x - a.x) * u; s.d.y = a.y + (b.y - a.y) * u; s.d.h = a.h + angNorm(b.h - a.h) * u;
    },
    end() { const p = path[path.length - 1]; s.d.x = p.x; s.d.y = p.y; s.d.h = p.h; s.d.moving = false; if (!rec.hazard) reveal(rec); } });
  if (rec.hazard) {
    const hz = rec.hazard;
    enqueue({ dur: 1.3 * pace(), start() {
      setTray({ dice: hz.dice.map((v) => ({ v, hit: v <= 1, crit: false })), label: `${s.name.toUpperCase()} · ASTEROID FIELD`, need: 'each 1 = 1 hull damage', sub: hz.dmg ? `${hz.dmg} HULL DAMAGE` : 'CLEAR PASSAGE', t: 0, roll: 0.5, hold: 2.2, color: '#ffb347' });
      sfx.dice(2);
    }, tick(k, t) { if (t > 0.55 && !this.done) { this.done = true; if (hz.dmg) { s.d.hull = rec.hullAfter; s.d.flash = 1; fx.spark(s.x, s.y, '#ffcf80', 14, 7); fx.text(s.x, s.y, `-${hz.dmg} HULL`, '#ff7a5a'); sfx.hit(); } reveal(rec); } } });
    if (rec.dead) playExplosion(s);
  }
}
function muzzle(s, w, i, n) {
  const L = s.c.size, c = Math.cos(s.h), sn = Math.sin(s.h);
  let lx, ly;
  if (w.arc === 'port' || w.arc === 'stbd') { lx = -0.3 * L + (0.55 * L * (i % 4)) / 3; ly = (w.arc === 'port' ? -1 : 1) * 0.17 * L; }
  else if (w.arc === 'any') { lx = 0; ly = 0; }
  else { lx = 0.5 * L; ly = ((i % 3) - 1) * 0.06 * L; }
  return [s.x + c * lx - sn * ly, s.y + sn * lx + c * ly];
}
function playAttack(rec) {
  const s = rec.ship, e = rec.target, w = rec.weapon;
  const n = rec.dice.length;
  const travel = w.kind === 'torpedo' ? 0.95 : w.kind === 'craft' ? 1.05 : w.kind === 'lance' ? 0.05 : 0.32;
  const stagger = w.kind === 'lance' ? 0.2 : 0.08;
  const dur = (0.65 + n * stagger + travel + 0.45) * pace();
  // which impacts do what
  const results = rec.dice.map((v) => ({ v, hit: v >= rec.t, crit: v >= rec.t && v === 6 }));
  let shieldLeft = rec.blocked;
  const impacts = results.map((r) => { if (!r.hit) return { kind: 'miss' }; if (r.crit) return { kind: 'hull', dmg: 2, crit: true }; if (shieldLeft > 0) { shieldLeft--; return { kind: 'shield' }; } return { kind: 'hull', dmg: 1 }; });
  const sumHits = results.filter((r) => r.hit).length;
  const sub = sumHits === 0 ? 'ALL MISS' : [`${sumHits} HIT${sumHits > 1 ? 'S' : ''}`, rec.blocked ? `${rec.blocked} SHIELDED` : rec.pierce ? 'PIERCING' : rec.nebula ? 'NEBULA: NO SHIELDS' : '', `${rec.dmg} HULL`, rec.crits ? `${rec.crits} CRIT` : ''].filter(Boolean).join(' · ');
  enqueue({ dur, start() {
    setTray({ dice: results, label: `${s.name.toUpperCase()} · ${w.name.toUpperCase()} → ${e.name.toUpperCase()}`, need: `${n} dice · hit on ${rec.t}+${rec.pierce ? ' · pierces shields' : ''}`, sub, t: 0, roll: 0.55, hold: dur + 1.4, color: FACTIONS[s.side].color });
    sfx.dice(n); focusOn((s.x + e.x) / 2, (s.y + e.y) / 2, 1.14);
  }, tick(k, t) {
    if (this.launched || t < 0.62 * pace()) return;
    this.launched = true;
    let hullShown = rec.hullBefore;
    if (w.kind === 'craft') sfx.craft(); if (w.kind === 'torpedo') sfx.torp();
    impacts.forEach((im, i) => {
      const [mx, my] = muzzle(s, w, i, n);
      const L = e.c.size, ec = Math.cos(e.h), es = Math.sin(e.h);
      const ox = (Math.random() - 0.5) * 0.5 * L, oy = (Math.random() - 0.5) * 0.2 * L;
      let tx = e.x + ec * ox - es * oy, ty = e.y + es * ox + ec * oy;
      const ang = Math.atan2(ty - my, tx - mx);
      if (im.kind === 'miss') { const off = (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 2); tx += -Math.sin(ang) * off + Math.cos(ang) * 4; ty += Math.cos(ang) * off + Math.sin(ang) * 4; }
      else if (im.kind === 'shield') { tx = e.x - Math.cos(ang) * L * 0.55; ty = e.y - Math.sin(ang) * L * 0.55; }
      const onHit = () => {
        if (im.kind === 'miss') return;
        if (im.kind === 'shield') { fx.shield(e, ang + Math.PI); fx.spark(tx, ty, '#9fe6ff', 6, 6); sfx.shield(); return; }
        hullShown = Math.max(rec.hullAfter, hullShown - im.dmg); e.d.hull = hullShown; e.d.flash = 1;
        const big = w.kind === 'torpedo' || im.crit;
        fx.flash(tx, ty, big ? 2.6 : 1.3, big ? '#ffe2a0' : '#ffb070'); fx.spark(tx, ty, '#ffcf70', big ? 18 : 8, big ? 10 : 7); fx.smoke(tx, ty, 2);
        if (big) cam.shake = Math.min(1.2, cam.shake + 0.5); else cam.shake = Math.min(1, cam.shake + 0.12);
        sfx.hit();
      };
      const delay = i * stagger * pace();
      if (w.kind === 'lance') {
        setTimeoutQ(delay, () => { fx.beam(mx, my, tx, ty, 0.45, '#ff5a3c', 0.5); fx.flash(mx, my, 1.2, '#ffb090'); sfx.lance(); onHit(); });
      } else {
        const color = w.kind === 'torpedo' ? '#7affc8' : w.kind === 'craft' ? '#ff9de0' : s.side === 'concord' ? '#ffe9a0' : '#ffb080';
        fx.shot({ t: -delay, x0: mx, y0: my, x1: tx, y1: ty, dur: travel * pace(), kind: w.kind === 'torpedo' ? 'torp' : w.kind === 'craft' ? 'craft' : 'shell', color, nx: -Math.sin(ang), ny: Math.cos(ang), bend: (Math.random() - 0.5) * 14, onHit,
          onLaunch: () => { if (w.kind === 'battery') { fx.flash(mx, my, 0.9, '#fff0c0'); if (i % 2 === 0) sfx.gun(w.dice >= 4 ? 1 : 0.6); } } });
      }
    });
  }, end() {
    e.d.hull = rec.hullAfter; reveal(rec);
    if (rec.dmg) fx.text(e.x, e.y - e.c.size * 0.3, `-${rec.dmg} HULL`, '#ff7a5a', 18);
    else if (rec.blocked) fx.text(e.x, e.y - e.c.size * 0.3, 'SHIELDS HOLD', '#8fe0ff', 16);
    else fx.text(e.x, e.y - e.c.size * 0.3, 'MISSED', '#9aa6b8', 15);
    rec.critFx.forEach((c, i) => fx.text(e.x, e.y + 1.5 + i * 1.6, c, '#ffd34a', 15));
    if (rec.crits) sfx.crit();
  } });
  if (rec.killed) playExplosion(e);
}
const timers = [];
function setTimeoutQ(delay, fn) { timers.push({ t: delay, fn }); }
function updateTimers(dt) { for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const f = timers[i].fn; timers.splice(i, 1); f(); } } }
function playExplosion(s) {
  enqueue({ dur: 1.5 * pace(), start() { s.d.hull = 0; fx.explode(s); s.d.dead = true; sfx.boom(); fx.text(s.x, s.y, `${s.name.toUpperCase()} DESTROYED`, '#ffb070', 20); focusOn(s.x, s.y, 1.2); } });
}
function playRound(rr) {
  enqueue({ dur: 1.7 * pace(), start() {
    focusOn(W / 2, H / 2, 1); reveal(rr);
    for (const b of rr.burns) { const s = b.ship; s.d.hull = Math.max(0, s.d.hull - 1); s.d.flash = 1; fx.spark(s.x, s.y, '#ff8a30', 12, 6); fx.text(s.x, s.y - 1, b.out ? 'FIRE −1 · PUT OUT' : 'FIRE −1', '#ff9a40', 15); }
    for (const b of rr.beacons) fx.text(b.b.x, b.b.y - 2, `+1 VP`, FACTIONS[b.side].color, 16);
    if (!st.over) { setBanner(`ROUND ${st.round}`, `${FACTIONS[st.toAct].name} moves first`, 1.7, '#ffffff'); sfx.bell(); }
  } });
  for (const b of rr.burns) if (b.dead) playExplosion(b.ship);
}
function playEnd() {
  enqueue({ dur: 1.6, start() { const w = st.winner; setBanner(w === 'draw' ? 'DRAW' : `${FACTIONS[w].name.toUpperCase()} VICTORIOUS`, `Final score ${st.vp.concord} – ${st.vp.cinder}`, 1.6, w === 'draw' ? '#fff' : FACTIONS[w].color); }, end() { if (mode === 'battle') showResult(); } });
}

// ---------- AI ----------
const isAI = (side) => ATTRACT || mode === 'title' || side !== ui.playerSide;
function aiStep(side) {
  const pick = aiPickShip(st, side);
  if (!pick) { endActivation(st); return; }
  const s = pick.ship, plan = pick.plan;
  ui.activeShip = s;
  beginActivation(st, s, plan.order);
  enqueue({ dur: 0.35 * pace(), start() { focusOn(s.x, s.y, 1.05); } });
  if (s.order) playOrder(s, s.order);
  const mrec = commitMove(st, s, plan.opt); mrec.hullAfter = s.hull; mrec.dead = !s.alive;
  playMove(mrec);
  if (s.alive && !st.over) {
    for (let g = 0; g < 4 && !st.over; g++) {
      const tgt = aiChooseTarget(st, s); if (!tgt) break;
      const recs = fire(st, s, tgt); if (!recs.length) break;
      recs.forEach(playAttack);
    }
  }
  const rr = endActivation(st);
  enqueue({ dur: 0.3 * pace(), end() { ui.activeShip = null; } });
  if (rr) playRound(rr);
  if (st.over) playEnd();
}

// ---------- player flow ----------
function enterPlayerTurn() {
  ui.step = 'select'; ui.sel = null; ui.opts = null; ui.hoverOpt = null; ui.pendingOrder = null;
  const mine = unactivated(st, ui.playerSide);
  if (mine.length === 1) selectShip(mine[0]);
  if (tray) tray.hold = Math.min(tray.hold, tray.t + 0.25);
}
function selectShip(s) { ui.sel = s; ui.step = 'helm'; ui.pendingOrder = null; ui.opts = helmOptions(st, s, null); ui.hoverOpt = null; sfx.click(); }
function setOrder(o) {
  if (ui.step !== 'helm' || !ui.sel) return;
  if (o && ui.pendingOrder !== o && st.cp[ui.playerSide] <= 0) return;
  ui.pendingOrder = ui.pendingOrder === o ? null : o;
  ui.opts = helmOptions(st, ui.sel, ui.pendingOrder); ui.hoverOpt = null; sfx.click();
}
function commitHelm(opt) {
  const s = ui.sel;
  beginActivation(st, s, ui.pendingOrder);
  ui.activeShip = s;
  if (s.order) playOrder(s, s.order);
  const rec = commitMove(st, s, opt); rec.hullAfter = s.hull; rec.dead = !s.alive;
  playMove(rec);
  ui.step = 'firewait'; ui.opts = null; ui.hoverOpt = null;
}
function playerFire(target) {
  const recs = fire(st, ui.sel, target);
  recs.forEach(playAttack);
  ui.step = 'firewait'; ui.hoverTarget = null;
  if (st.over) { ui.step = 'wait'; playEnd(); }
}
function finishPlayerActivation() {
  if (!st || st.over) return;
  const rr = endActivation(st);
  ui.step = 'wait'; ui.sel = null; ui.activeShip = null; ui.fireOpts = null; ui.hoverTarget = null;
  if (rr) playRound(rr);
  if (st.over) playEnd();
}

// ---------- input ----------
const cv = $('cv');
let mouse = null;
function shipAt(wx, wy, filter) {
  let best = null, bd = 1e9;
  for (const s of st.ships) { if (!s.alive || !filter(s)) continue; const d = Math.hypot(s.x - wx, s.y - wy); if (d < s.c.size * 0.65 && d < bd) { bd = d; best = s; } }
  return best;
}
function updateHover() {
  if (!mouse || !st || mode !== 'battle') return;
  const [wx, wy] = toWorld(mouse.x, mouse.y);
  ui.hoverOpt = null; ui.hoverTarget = null;
  ui.hoverShip = shipAt(wx, wy, () => true);
  if (ui.step === 'helm' && ui.opts) {
    let bd = 3.2;
    for (const o of ui.opts) { if (!o.valid) continue; const d = Math.hypot(o.x - wx, o.y - wy); if (d < bd) { bd = d; ui.hoverOpt = o; } }
    const own = shipAt(wx, wy, (s) => s.side === ui.playerSide && !s.activated && s !== ui.sel);
    if (own && bd > 1) ui.hoverOpt = null;
  } else if (ui.step === 'fire' && ui.fireOpts) {
    let bd = 1e9;
    for (const fo of ui.fireOpts) { const e = fo.target; const d = Math.hypot(e.x - wx, e.y - wy); if (d < Math.max(2.2, e.c.size * 0.8) && d < bd) { bd = d; ui.hoverTarget = e; } }
  }
  cv.style.cursor = ui.hoverOpt || ui.hoverTarget || (ui.hoverShip && ui.hoverShip.side === ui.playerSide && !ui.hoverShip.activated && (ui.step === 'select' || ui.step === 'helm')) ? 'pointer' : 'default';
}
cv.addEventListener('pointermove', (ev) => { mouse = { x: ev.clientX, y: ev.clientY }; updateHover(); });
cv.addEventListener('pointerdown', (ev) => {
  unlock();
  mouse = { x: ev.clientX, y: ev.clientY }; updateHover();
  if (mode !== 'battle' || !st || busy() || st.over) return;
  if (ev.button === 2) { if (ui.step === 'helm') { ui.step = 'select'; ui.sel = null; ui.opts = null; } return; }
  const [wx, wy] = toWorld(ev.clientX, ev.clientY);
  if (ui.step === 'select' || ui.step === 'helm') {
    if (ui.step === 'helm' && ui.hoverOpt) { commitHelm(ui.hoverOpt); return; }
    const own = shipAt(wx, wy, (s) => s.side === ui.playerSide && !s.activated);
    if (own) selectShip(own);
  } else if (ui.step === 'fire' && ui.hoverTarget) playerFire(ui.hoverTarget);
});
cv.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('keydown', (e) => {
  if (e.key === 'm' || e.key === 'M') toggleMute();
  if (mode !== 'battle' || !st || busy()) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (ui.step === 'fire') finishPlayerActivation(); }
  if (e.key === 'Escape' && ui.step === 'helm') { ui.step = 'select'; ui.sel = null; ui.opts = null; }
  const ord = Object.keys(ORDERS).find((k) => ORDERS[k].key === e.key);
  if (ord) setOrder(ord);
  if (e.key === '0') setOrder(null);
});
window.addEventListener('resize', () => resize());

// ---------- HUD ----------
const SPK = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2 6h3l4-3v10l-4-3H2z"/>';
const muteIcon = () => { $('mute').innerHTML = SPK + (isMuted() ? '<path d="M11 5l4 6M15 5l-4 6" stroke="currentColor" stroke-width="1.6"/></svg>' : '<path d="M11 5.5q2 2.5 0 5M12.5 3.5q3.5 4.5 0 9" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>'); };
function toggleMute() { setMuted(!isMuted()); unlock(); muteIcon(); }
$('mute').onclick = toggleMute;
$('helpbtn').onclick = () => $('help').classList.toggle('show');
$('help').onclick = () => $('help').classList.remove('show');
$('endbtn').onclick = () => { if (!busy() && ui.step === 'fire') finishPlayerActivation(); };
$('quitbtn').onclick = () => showTitle();
$('fastbtn').onclick = () => { speedMul = speedMul === 1 ? 2 : 1; $('fastbtn').classList.toggle('on', speedMul > 1); $('fastbtn').textContent = speedMul > 1 ? '2× ▸▸' : '1× ▸'; };
const orderBtns = {};
for (const k of ['none', ...Object.keys(ORDERS)]) {
  const b = document.createElement('button'); b.className = 'ord';
  const o = ORDERS[k];
  b.innerHTML = o ? `<b>${o.key}</b> ${o.name}<small>${o.desc}</small>` : `<b>0</b> No order<small>Save command points.</small>`;
  b.onclick = () => setOrder(o ? k : null);
  $('orders').appendChild(b); orderBtns[k] = b;
}
let lastLogLen = -1, lastLogSeed = null;
function shipCard(s) {
  if (!s) return '<div class="muted">Select a ship to see its stats.</div>';
  const f = FACTIONS[s.side];
  const wl = s.weapons.map((w) => `<div class="w" style="color:${WCOL[w.kind]}"><span>${w.name}</span><span>${Math.max(1, w.dice + w.mod)}d · ${w.range}u · ${w.arc === 'lance' ? 'narrow fore' : w.arc === 'any' ? 'any arc' : w.arc === 'stbd' ? 'starboard' : w.arc}${w.pierce ? ' · pierce' : ''}${w.cool > 0 ? ' · <i>reloading</i>' : w.fired ? ' · <i>fired</i>' : ''}</span></div>`).join('');
  const st2 = [s.burning ? 'ON FIRE' : '', s.engineDmg ? 'ENGINES HIT' : '', s.shieldDmg ? 'SHIELDS DAMAGED' : '', s.braced ? 'BRACED' : '', s.activated ? 'SPENT' : ''].filter(Boolean).join(' · ');
  return `<div class="nm" style="color:${f.color}">${s.name} <small>${s.c.name}-class ${s.c.role}${s.c.flagship ? ' · Flagship' : ''}</small></div>
  <div class="row"><span>Hull <b>${s.d.dead ? 0 : s.d.hull}/${s.c.hull}</b></span><span>Shields <b>${s.shields}/${maxShields(s)}</b></span><span>Speed <b>${s.spd}</b> (${s.c.minSpd}–${maxSpeed(s)})</span><span>Turn <b>${s.c.turn}°</b></span></div>
  ${wl}${st2 ? `<div class="warn">${st2}</div>` : ''}`;
}
function hint() {
  if (mode !== 'battle') return '';
  if (st.over) return 'Battle over.';
  const lastLine = ui.logShown > 0 && st.log[ui.logShown - 1] ? st.log[ui.logShown - 1].text : '';
  if (ATTRACT) return lastLine || 'The admirals close for battle.';
  if (busy() || ui.step === 'wait' || ui.step === 'firewait') return ui.activeShip && ui.activeShip.side !== ui.playerSide ? `Enemy admiral: ${lastLine || 'manoeuvring…'}` : lastLine || '…';
  if (ui.step === 'select') return 'Your activation: click one of your glowing ships.';
  if (ui.step === 'helm') return 'Optional: pick an order. Then click a ghost chevron to move. Hard turns need you to slow down. Hover to preview arcs & damage.';
  if (ui.step === 'fire') return 'Click a red-ringed enemy to fire every gun that bears. Space / End Activation when done.';
  return '';
}
function updateHUD() {
  const inB = mode === 'battle' && st;
  $('hud').style.display = inB ? '' : 'none';
  if (!inB) return;
  const L = st.left, R = st.right;
  $('round').innerHTML = `ROUND <b>${st.round}</b>/${MAX_ROUNDS}`;
  const cpp = (side) => '◆'.repeat(st.cp[side]) + '<span class="dim">' + '◇'.repeat(Math.max(0, 3 - st.cp[side])) + '</span>';
  const vp = ui.vpShown;
  $('score').innerHTML = `<span style="color:${FACTIONS[L].color}">${FACTIONS[L].short} <b>${vp[L]}</b> <small title="Command points">${cpp(L)}</small></span> <span class="vs">VP</span> <span style="color:${FACTIONS[R].color}"><small>${cpp(R)}</small> <b>${vp[R]}</b> ${FACTIONS[R].short}</span>`;
  $('hint').textContent = hint();
  $('hint').classList.toggle('act', !ATTRACT && !busy() && st.toAct === ui.playerSide && ['select', 'helm', 'fire'].includes(ui.step));
  const show = ui.hoverShip && !ui.hoverShip.d.dead ? ui.hoverShip : ui.sel || ui.activeShip;
  $('card').innerHTML = shipCard(show);
  const canAct = !busy() && !ATTRACT && st.toAct === ui.playerSide;
  $('orders').style.display = canAct && ui.step === 'helm' ? '' : 'none';
  $('endbar').style.display = canAct && ui.step === 'fire' ? '' : 'none';
  if (ui.step === 'helm') for (const k in orderBtns) { const on = (k === 'none' && !ui.pendingOrder) || ui.pendingOrder === k; orderBtns[k].classList.toggle('on', on); orderBtns[k].disabled = k !== 'none' && st.cp[ui.playerSide] <= 0; }
  const shown = Math.min(st.log.length, ui.logShown);
  if (shown !== lastLogLen || lastLogSeed !== st) {
    lastLogLen = shown; lastLogSeed = st;
    $('log').innerHTML = st.log.slice(0, shown).slice(-7).map((l) => `<div class="l ${l.kind}">${l.text}</div>`).join('');
  }
}

// ---------- screens ----------
function startBattle(playerSide, seed) {
  battleNo++;
  Q.length = 0; cur = null; timers.length = 0; fx.clear(); setQuiet(false);
  st = newBattle(seed, playerSide);
  ui.logShown = st.log.length; ui.vpShown = { concord: 0, cinder: 0 };
  ui.playerSide = playerSide; ui.step = 'wait'; ui.sel = null; ui.opts = null; ui.activeShip = null; ui.fireOpts = null;
  mode = 'battle';
  $('title').classList.remove('show'); $('result').classList.remove('show');
  cam.z = 1.25; cam.tz = 1; focusOn(W / 2, H / 2, 1);
  setBanner('ROUND 1', `${FACTIONS[st.toAct].name} has the initiative`, 2, '#fff');
  enqueue({ dur: 1.2 });
}
function showResult() {
  mode = 'result'; ui.logShown = st.log.length; ui.vpShown = { ...st.vp };
  const w = st.winner, me = ui.playerSide;
  let head, cls;
  if (ATTRACT || !me) { head = w === 'draw' ? 'Draw' : `${FACTIONS[w].name} wins`; cls = w; }
  else if (w === me) { head = 'Victory'; cls = me; sfx.win(); } else if (w === 'draw') { head = 'Draw'; cls = 'draw'; } else { head = 'Defeat'; cls = other(me); sfx.lose(); }
  const mvp = st.ships.slice().sort((a, b) => b.dmgDealt - a.dmgDealt)[0];
  const row = (side) => { const s = st.stats[side]; const alive = st.ships.filter((x) => x.side === side && x.alive).length; return `<tr style="color:${FACTIONS[side].color}"><td>${FACTIONS[side].name}</td><td>${st.vp[side]}</td><td>${alive}/5</td><td>${s.dmg}</td><td>${s.crits}</td></tr>`; };
  $('resHead').textContent = head; $('resHead').className = 'big ' + cls;
  $('resSub').textContent = st.over && st.round >= MAX_ROUNDS && st.ships.some((s) => s.alive && s.side === 'concord') && st.ships.some((s) => s.alive && s.side === 'cinder') ? `Decided on points after ${MAX_ROUNDS} rounds.` : `Fleet destroyed in round ${st.round}.`;
  $('resTable').innerHTML = `<tr><th>Fleet</th><th>VP</th><th>Ships left</th><th>Hull dealt</th><th>Crits</th></tr>${row(st.left)}${row(st.right)}`;
  $('resMvp').innerHTML = mvp && mvp.dmgDealt ? `Ship of the battle: <b style="color:${FACTIONS[mvp.side].color}">${mvp.name}</b> — ${mvp.dmgDealt} hull dealt, ${mvp.kills} kill${mvp.kills === 1 ? '' : 's'}${mvp.alive ? '' : ' (lost)'}` : '';
  if (ATTRACT) $('resMvp').innerHTML += '<div style="margin-top:12px;color:#7f8fb0;font-size:12px;letter-spacing:2px">NEXT ENGAGEMENT IN A FEW SECONDS…</div>';
  $('resButtons').style.display = ATTRACT ? 'none' : '';
  $('result').classList.add('show');
  resultTimer = 0;
}
let titleNo = 0;
function showTitle() {
  mode = 'title'; Q.length = 0; cur = null; timers.length = 0; fx.clear(); setQuiet(true);
  st = newBattle(baseSeed + '-title', null); ui.playerSide = null; ui.step = 'wait'; ui.sel = null; ui.activeShip = null;
  $('result').classList.remove('show'); $('title').classList.add('show');
}
$('playConcord').onclick = () => { unlock(); sfx.click(); startBattle('concord', baseSeed + '-' + battleNo); };
$('playCinder').onclick = () => { unlock(); sfx.click(); startBattle('cinder', baseSeed + '-' + battleNo); };
$('rematch').onclick = () => { unlock(); startBattle(ui.playerSide || 'concord', baseSeed + '-' + battleNo); };
$('swap').onclick = () => { unlock(); startBattle(other(ui.playerSide || 'concord'), baseSeed + '-' + battleNo); };
$('toTitle').onclick = () => showTitle();
$('howBtn').onclick = () => $('help').classList.add('show');

// ---------- main loop ----------
let last = performance.now(), time = 0;
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; time += dt;
  const sdt = dt * (mode === 'battle' && !ATTRACT ? speedMul : 1);
  updateTimers(sdt);
  updateQueue(sdt);
  updateFx(sdt, st ? st.ships : []);
  if (mode === 'battle' && st && !busy() && !st.over) {
    focusOn(W / 2, H / 2, 1);
    if (isAI(st.toAct)) {
      aiTimer += dt;
      if (aiTimer > (ATTRACT ? 0.3 : 0.5)) { aiTimer = 0; aiStep(st.toAct); }
    } else {
      aiTimer = 0;
      if (ui.step === 'wait') enterPlayerTurn();
      else if (ui.step === 'firewait') {
        ui.fireOpts = ui.sel && ui.sel.alive ? fireOptions(st, ui.sel) : [];
        if (!ui.fireOpts.length) finishPlayerActivation();
        else { ui.step = 'fire'; if (tray) tray.hold = Math.min(tray.hold, tray.t + 1.2); updateHover(); }
      }
    }
  }
  if (mode === 'result' && ATTRACT) {
    resultTimer += dt;
    if (resultTimer > 5) { attractCount++; startBattle(null, baseSeed + '#' + attractCount); }
  }
  if (mode === 'title' && st) {
    if (!busy()) { if (st.over) { titleNo++; st = newBattle(baseSeed + '-title' + titleNo, null); fx.clear(); } else { aiTimer += dt; if (aiTimer > 0.4) { aiTimer = 0; aiStep(st.toAct); } } }
  }
  updateCam(dt);
  draw(st, ui, time);
  updateHUD();
  requestAnimationFrame(frame);
}

window.__arena = {
  version: 1, title: 'Ironwake',
  getState() {
    const screen = mode === 'title' ? 'title' : mode === 'result' ? 'result' : 'battle';
    return { screen, turn: st && mode !== 'title' ? st.round : 0, over: mode === 'result' || !!(st && st.over && mode !== 'title'), winner: st && st.over && mode !== 'title' ? st.winner : null };
  },
};

initView(cv);
window.__iwDebug = () => ({ st, ui, toScreen });
if (ATTRACT) { setMuted(true); $('fastbtn').style.display = 'none'; startBattle(null, baseSeed); }
else showTitle();
muteIcon();
requestAnimationFrame(frame);
