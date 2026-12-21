import { createBattle, aiTakeActivation, commitMove, emergencyTurn, anyValidMove, fire, volley, launchTorps, launchBombers, endActivation, moveLimits, poseFor, validPose,
  torpTarget, FIELDS, FACTIONS, ORDERS, CLASSES, ARC_NAMES, hullFrac, R, norm, clamp, MAX_ROUNDS } from './rules.js';
import { V, initView, setBattle, resize, draw, beginEvent, tickEvent, updateFx, hooks, s2w, w2s } from './render.js';
import { sfx, setMuted, isMuted, unlock } from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const ATTRACT = params.get('attract') === '1';
const baseSeed = params.get('seed') || Math.random().toString(36).slice(2, 8);
let battleN = 0, demoN = 0;
const G = { screen: 'title', B: null, human: [false, false], queue: [], cur: null, phase: 'idle', sel: null, order: 'none', hover: null, hoverId: null, pendingPt: null, touch: false,
  speed: Math.max(1, Math.min(12, +params.get('speed') || 1)), demo: false, auto: false, pFaction: 0, field: 'random', timer: 0, shownOver: false, bomber: false, canMove: true, tray: null, trayT: 0, bannerT: 0 };

const sideKey = (B, side) => FACTIONS[B.fac[side]].key;
window.__arena = {
  version: 1, title: 'Ironwake',
  getState() {
    const B = G.B, inB = (G.screen === 'battle' || G.screen === 'result') && B;
    const over = G.screen === 'result';
    return { screen: G.screen, turn: inB ? B.round : 0, over, winner: over && B ? (B.winner === 'draw' ? 'draw' : sideKey(B, B.winner)) : null };
  },
};

const canvas = $('c');
initView(canvas);
const humanSide = () => (G.human[0] ? 0 : G.human[1] ? 1 : null);
function insets() {
  const small = window.innerWidth < 900;
  if (G.screen === 'title') return { t: 8, b: 8, l: 8, r: 8 };
  return small ? { t: 78, b: 232, l: 4, r: 4 } : { t: 50, b: 146, l: 8, r: 8 };
}
function doResize() { resize(insets()); }
window.addEventListener('resize', doResize);

// ---------- battle lifecycle ----------
function startBattle({ human, leftFaction, demo, seed, auto }) {
  G.B = createBattle(seed, leftFaction, human[0] || human[1] ? G.field : 'random');
  G.human = human; G.demo = !!demo; G.auto = !!auto; G.queue = []; G.cur = null; G.phase = 'idle'; G.sel = null; G.order = 'none'; G.shownOver = false; G.bomber = false; G.pendingPt = null;
  G.tray = null; $('log').innerHTML = '';
  setBattle(G.B);
  doResize();
  refresh(); renderTray();
}
function nextSeed() { const s = battleN === 0 ? baseSeed : baseSeed + '#' + battleN; battleN++; return s; }
function showTitle() {
  G.screen = 'title';
  $('title').classList.remove('hidden'); $('hud').classList.add('hidden'); $('result').classList.add('hidden'); $('tip').classList.add('hidden');
  startBattle({ human: [false, false], leftFaction: demoN % 2, demo: true, seed: baseSeed + '~' + demoN++ });
  renderFacs();
}
function beginGame(spectate) {
  G.screen = 'battle';
  $('title').classList.add('hidden'); $('result').classList.add('hidden'); $('hud').classList.remove('hidden');
  startBattle({ human: spectate ? [false, false] : [true, false], leftFaction: spectate ? battleN % 2 : G.pFaction, seed: nextSeed(), auto: spectate });
}
function showResult() {
  const B = G.B, hs = humanSide();
  G.screen = 'result';
  const draw = B.winner === 'draw';
  const wf = draw ? null : FACTIONS[B.fac[B.winner]];
  const t = $('resTitle');
  if (hs == null) { t.textContent = draw ? 'DRAW' : wf.short.toUpperCase() + ' WINS'; t.style.color = draw ? '#fff' : wf.color; }
  else if (draw) { t.textContent = 'DRAW'; t.style.color = '#fff'; }
  else if (B.winner === hs) { t.textContent = 'VICTORY'; t.style.color = '#ffd98a'; sfx('win'); }
  else { t.textContent = 'DEFEAT'; t.style.color = '#ff6a5a'; sfx('lose'); }
  $('resWhy').textContent = (draw ? '' : wf.name + ' — ') + B.reason;
  const f = [FACTIONS[B.fac[0]], FACTIONS[B.fac[1]]];
  const row = (l, a, b) => `<tr><td>${l}</td><td>${a}</td><td>${b}</td></tr>`;
  $('resStats').innerHTML = `<tr><th></th><th style="color:${f[0].color}">${f[0].name}${hs === 0 ? ' (you)' : ''}</th><th style="color:${f[1].color}">${f[1].name}${hs === 1 ? ' (you)' : ''}</th></tr>` +
    row('Fleet strength left', Math.round(hullFrac(B, 0) * 100) + '%', Math.round(hullFrac(B, 1) * 100) + '%') +
    row('Ships lost', B.stats[0].lost, B.stats[1].lost) + row('Hull damage dealt', B.stats[0].dmg, B.stats[1].dmg) +
    row('Volleys fired', B.stats[0].volleys, B.stats[1].volleys) + row('Best single strike', B.stats[0].best, B.stats[1].best);
  $('resFoot').textContent = `Battle ended in round ${B.round} · ${FIELDS[B.field]} · seed “${B.seed}”` + (G.auto ? ' · next battle starts shortly' : '');
  $('btnSwap').classList.toggle('hidden', hs == null);
  $('result').classList.remove('hidden'); $('tip').classList.add('hidden');
  G.timer = 5.2;
}

// ---------- flow ----------
function advance() {
  const B = G.B;
  if (B.over) {
    if (!G.shownOver) { G.shownOver = true; if (G.demo) G.timer = 3.5; else showResult(); }
    return;
  }
  if (G.phase === 'busy') {
    if (B.active != null && !B.ships[B.active].alive) { endActivation(B, B.ships[B.active]); G.phase = 'idle'; G.sel = null; G.bomber = false; return; }
    if (B.active != null && G.human[B.ships[B.active].side]) { G.phase = 'fire'; if (!autoEnd()) refresh(); return; }
    G.phase = 'idle';
  }
  if (G.phase === 'fire' || G.phase === 'select') return;
  const side = B.turn;
  if (G.human[side]) {
    G.phase = 'select'; G.order = 'none'; G.pendingPt = null;
    const first = B.ships.find((s) => s.alive && s.side === side && !s.done);
    select(first ? first.id : null, true);
    return;
  }
  refresh();
  aiTakeActivation(B, side);
}
function select(id, quiet) {
  G.sel = id; G.order = 'none'; G.pendingPt = null;
  if (id != null) G.canMove = anyValidMove(G.B, G.B.ships[id], 'none');
  if (!quiet) sfx('click');
  refresh();
}
function setOrder(o) {
  const B = G.B, hs = humanSide();
  if (G.phase !== 'select' || G.sel == null) return;
  if (o !== 'none' && B.cp[hs] <= 0) { sfx('deny'); return; }
  G.order = o; G.canMove = anyValidMove(B, B.ships[G.sel], o); G.pendingPt = null;
  sfx('click'); refresh();
}
function afterAction() { G.phase = 'busy'; G.pendingPt = null; $('tip').classList.add('hidden'); refresh(); }
function doEnd() {
  const B = G.B;
  if (G.phase !== 'fire' || B.active == null) return;
  endActivation(B, B.ships[B.active]);
  G.phase = 'idle'; G.sel = null; G.bomber = false;
  refresh();
}
function targetsFor(s) {
  const B = G.B, out = [];
  for (const t of B.ships) {
    if (!t.alive || t.side === s.side) continue;
    const v = volley(B, s, t);
    if (v.shots.length) out.push({ id: t.id, exp: v.exp, txt: v.shots.map((q) => `${q.dice}d ${q.need}+`).join('  ') + (v.pKill > 0.005 ? `  kill ${Math.round(v.pKill * 100)}%` : ''), v });
  }
  return out;
}
function torpWorth(s) {
  const B = G.B;
  if (s.torps <= 0 || s.usedTorp) return false;
  return B.ships.some((t) => t.alive && t.side !== s.side && Math.hypot(t.x - s.x, t.y - s.y) < 760 && Math.abs(norm(Math.atan2(t.y - s.y, t.x - s.x) - s.h)) < 28 * R);
}
function autoEnd() {
  const s = G.B.ships[G.B.active];
  if (targetsFor(s).length || torpWorth(s) || (s.bombers > 0 && !s.usedBomb)) return false;
  doEnd();
  return true;
}
function ghostFor(s) {
  const pt = G.touch ? G.pendingPt : G.hover;
  if (!pt) return null;
  const B = G.B, L = moveLimits(s, G.order);
  const brg = clamp(norm(Math.atan2(pt[1] - s.y, pt[0] - s.x) - s.h) / R, -L.turn, L.turn);
  const a = s.h + brg * R;
  const dist = clamp((pt[0] - s.x) * Math.cos(a) + (pt[1] - s.y) * Math.sin(a), L.min, L.max);
  let pose = poseFor(s, brg, dist);
  let valid = validPose(B, s, pose);
  if (!valid) {
    // snap to the nearest legal position so the helm never feels stuck
    let bd = 1e9;
    for (let bi = -8; bi <= 8; bi++) for (let di = 0; di <= 6; di++) {
      const p2 = poseFor(s, (L.turn * bi) / 8, L.min + ((L.max - L.min) * di) / 6);
      const q = Math.hypot(p2.x - pose.x, p2.y - pose.y);
      if (q < bd && validPose(B, s, p2)) { bd = q; pose = p2; valid = true; }
    }
  }
  const vs = [];
  if (valid) for (const t of B.ships) {
    if (!t.alive || t.side === s.side) continue;
    const v = volley(B, s, t, { x: pose.x, y: pose.y, h: pose.h, order: G.order });
    if (v.shots.length) vs.push({ id: t.id, exp: v.exp, txt: v.shots.map((q) => `${q.dice}d ${q.need}+`).join('  ') });
  }
  return { pose, valid, vs };
}
function uiState() {
  const B = G.B, hs = humanSide();
  const ui = { sel: null, ghost: null, targets: [], hoverId: G.hoverId, pulse: null, limits: null };
  if (G.screen !== 'battle' || hs == null || G.cur || G.queue.length || B.over) return ui;
  if (G.phase === 'select') {
    ui.pulse = hs;
    if (G.sel != null) { const s = B.ships[G.sel]; ui.sel = G.sel; ui.limits = moveLimits(s, G.order); if (G.canMove) ui.ghost = ghostFor(s); }
  } else if (G.phase === 'fire' && B.active != null) {
    ui.sel = B.active;
    ui.targets = G.bomber ? B.ships.filter((t) => t.alive && t.side !== hs).map((t) => ({ id: t.id, exp: 0, txt: '', head: 'SEND BOMBERS · flak ' + t.flak })) : targetsFor(B.ships[B.active]);
  }
  return ui;
}

// ---------- input ----------
function shipAt(pt) {
  if (!pt || !G.B) return null;
  let best = null, bd = 1e9;
  for (let i = 0; i < V.ships.length; i++) { const d = V.ships[i]; if (!d.alive) continue; const q = Math.hypot(d.x - pt[0], d.y - pt[1]); if (q < G.B.ships[i].rad * 1.15 + 6 && q < bd) { bd = q; best = i; } }
  return best;
}
function updateHover(e) {
  G.hover = s2w(e.clientX, e.clientY);
  G.hoverId = shipAt(G.hover);
  const tip = $('tip');
  if (G.hoverId == null || G.screen !== 'battle' || G.touch) { tip.classList.add('hidden'); return; }
  const B = G.B, s = B.ships[G.hoverId], d = V.ships[G.hoverId], f = FACTIONS[s.fac];
  let h = `<b style="color:${f.color}">${s.name}</b> <span class="dim">${s.cname}-class ${s.role}</span><br>Hull ${d.hull}/${s.maxHull} · Shields ${d.sh}/${s.sh} · Flak ${s.flak} · Speed ${s.speed}`;
  h += '<br><span class="dim">' + s.w.map((w) => `${w.n} ${w.dice}d (${ARC_NAMES[w.arc]}, ${w.range})`).join('<br>') + '</span>';
  if (G.phase === 'fire' && B.active != null && !G.cur && s.side !== B.ships[B.active].side && !G.bomber) {
    const v = volley(B, B.ships[B.active], s);
    if (v.shots.length) {
      h += '<hr style="border-color:#334">' + v.shots.map((q) => `<div class="o"><b>${q.w.n}</b>: ${q.dice} dice, hit on <b>${q.need}+</b> <span class="dim">${[q.close && 'close range', q.rake && 'raking −1', q.cover && 'nebula +1', q.small && 'small target +1', q.reroll && 're-roll misses', q.pierce && 'ignores shields'].filter(Boolean).join(', ')}</span></div>`).join('');
      h += `<div class="sum">Shields soak ${s.shNow} · expect <b>${v.exp.toFixed(1)}</b> damage · ${Math.round(v.pAny * 100)}% to hurt · ${Math.round(v.pKill * 100)}% to kill${s.braced ? ' · braced' : ''}</div><b>Click to fire</b>`;
    } else h += '<div class="sum">No weapon bears on this ship.</div>';
  }
  tip.innerHTML = h;
  tip.classList.remove('hidden');
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  tip.style.left = Math.max(4, Math.min(window.innerWidth - tw - 4, e.clientX + 18)) + 'px';
  tip.style.top = Math.max(4, Math.min(window.innerHeight - th - 4, e.clientY + 18)) + 'px';
}
canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') G.touch = false; updateHover(e); });
canvas.addEventListener('pointerleave', () => { G.hover = null; G.hoverId = null; $('tip').classList.add('hidden'); });
canvas.addEventListener('pointerdown', (e) => {
  G.touch = e.pointerType !== 'mouse';
  unlock();
  updateHover(e);
  const B = G.B, hs = humanSide();
  if (!B || G.screen !== 'battle' || hs == null || G.cur || G.queue.length || B.over || B.turn !== hs) return;
  const hsShip = G.hoverId != null ? B.ships[G.hoverId] : null;
  if (G.phase === 'select') {
    if (hsShip && hsShip.side === hs && !hsShip.done && hsShip.id !== G.sel) { select(hsShip.id); return; }
    if (G.sel == null) return;
    const s = B.ships[G.sel];
    if (!G.canMove) { emergencyTurn(B, s); afterAction(); return; }
    if (G.touch) { G.pendingPt = G.hover; refresh(); return; }
    confirmMove();
  } else if (G.phase === 'fire' && B.active != null) {
    const s = B.ships[B.active];
    if (!hsShip || hsShip.side === hs) return;
    if (G.bomber) { if (launchBombers(B, s, hsShip)) { G.bomber = false; afterAction(); } return; }
    if (volley(B, s, hsShip).shots.length) { fire(B, s, hsShip); afterAction(); } else sfx('deny');
  }
});
function confirmMove() {
  const B = G.B;
  if (G.phase !== 'select' || G.sel == null) return;
  const s = B.ships[G.sel], g = ghostFor(s);
  if (!g || !g.valid) { sfx('deny'); return; }
  if (commitMove(B, s, G.order, g.pose.brg, g.pose.dist)) afterAction();
}
function act(a) {
  const B = G.B;
  if (!B || G.cur || G.queue.length) return;
  if (a.startsWith('o:')) return setOrder(a.slice(2));
  if (a === 'confirm') return confirmMove();
  if (G.phase !== 'fire' || B.active == null) return;
  const s = B.ships[B.active];
  if (a === 'end') { sfx('click'); doEnd(); }
  else if (a === 'torp') { if (launchTorps(B, s)) afterAction(); else sfx('deny'); }
  else if (a === 'bomb') { if (s.bombers > 0 && !s.usedBomb) { G.bomber = !G.bomber; sfx('click'); refresh(); } }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b) { unlock(); act(b.dataset.act); return; }
  const r = e.target.closest('[data-ship]');
  if (r && G.phase === 'select') { const s = G.B.ships[+r.dataset.ship]; if (s.alive && s.side === humanSide() && !s.done) select(s.id); }
});
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'm') toggleMute();
  else if (k === 'h') $('help').classList.toggle('hidden');
  else if (k === 'escape') { $('help').classList.add('hidden'); G.bomber = false; refresh(); }
  if (G.screen !== 'battle') return;
  if (k === ' ' || k === 'enter') { e.preventDefault(); act('end'); }
  else if (k >= '1' && k <= '4') act('o:' + ['none', 'flank', 'lock', 'brace'][+k - 1]);
  else if (k === 't') act('torp');
  else if (k === 'b') act('bomb');
  else if (k === 'tab' && G.phase === 'select') {
    e.preventDefault();
    const hs = humanSide(), list = G.B.ships.filter((s) => s.alive && s.side === hs && !s.done);
    if (list.length) select(list[(list.findIndex((s) => s.id === G.sel) + 1) % list.length].id);
  }
});
function toggleMute() { setMuted(!isMuted()); sfx('click'); syncMute(); }
function syncMute() { $('btnMute').textContent = isMuted() ? 'MUTED' : 'SND'; $('btnMute').classList.toggle('on', !isMuted()); $('btnMute2').textContent = 'SOUND: ' + (isMuted() ? 'OFF' : 'ON'); }
$('btnMute').onclick = toggleMute; $('btnMute2').onclick = toggleMute;
$('btnHelp').onclick = () => $('help').classList.remove('hidden');
$('btnHow').onclick = () => $('help').classList.remove('hidden');
$('btnHelpClose').onclick = () => $('help').classList.add('hidden');
$('btnSpeed').onclick = () => { G.speed = G.speed === 1 ? 2 : G.speed === 2 ? 3 : 1; $('btnSpeed').textContent = G.speed + 'x'; };
$('btnQuit').onclick = () => showTitle();
$('btnStart').onclick = () => { unlock(); sfx('click'); beginGame(false); let seen = false; try { seen = !!localStorage.getItem('iw-seen'); localStorage.setItem('iw-seen', '1'); } catch (e) { /* storage unavailable */ } if (!seen) $('help').classList.remove('hidden'); };
$('btnWatch').onclick = () => { unlock(); beginGame(true); };
$('btnRematch').onclick = () => beginGame(humanSide() == null);
$('btnSwap').onclick = () => { G.pFaction = 1 - G.pFaction; beginGame(false); };
$('btnTitle').onclick = () => showTitle();

// ---------- HUD ----------
function renderFacs() {
  $('facs').innerHTML = FACTIONS.map((f, i) => {
    const ships = Object.values(CLASSES).filter((c) => c.f === i).map((c) => c.name + ' ' + c.role.toLowerCase()).join(' · ');
    return `<div class="fac ${G.pFaction === i ? 'sel' : ''}" data-fac="${i}"><h3 style="color:${f.color}">${f.name}</h3><p>${f.doctrine}</p><small>${ships}</small></div>`;
  }).join('');
  $('fields').innerHTML = '<span>BATTLEFIELD</span>' + Object.entries(FIELDS).map(([k, n]) => `<button data-field="${k}" class="${G.field === k ? 'on' : ''}">${n}</button>`).join('');
  $('foot').textContent = `You command the fleet on the left. Seed “${baseSeed}” — add ?seed=anything to the address to replay a battle, ?attract=1 to watch.`;
}
$('fields').addEventListener('click', (e) => { const c = e.target.closest('[data-field]'); if (c) { G.field = c.dataset.field; sfx('click'); renderFacs(); } });
$('facs').addEventListener('click', (e) => { const c = e.target.closest('[data-fac]'); if (c) { G.pFaction = +c.dataset.fac; sfx('click'); renderFacs(); } });
function barHtml(d, s) {
  const ratio = d.hull / s.maxHull;
  let h = `<div class="bar ${ratio > 0.5 ? '' : ratio > 0.25 ? 'mid' : 'low'}">`;
  for (let k = 0; k < s.maxHull; k++) h += `<b class="${k < d.hull ? 'h' : ''}"></b>`;
  for (let k = 0; k < s.sh; k++) h += `<b class="s ${k < d.sh ? 'on' : ''}"></b>`;
  return h + '</div>';
}
function tagsHtml(d) {
  return (d.fire ? '<span class="tag" style="color:#ff7a3a">FIRE</span>' : '') + (d.eng ? '<span class="tag" style="color:#ffc247">ENGINES</span>' : '') + (d.shd ? '<span class="tag" style="color:#7fe3ff">SHIELDS DOWN</span>' : '') +
    (d.wpn ? '<span class="tag" style="color:#ff9ad0">WEAPON OUT</span>' : '') + (d.braced ? '<span class="tag" style="color:#ffd98a">BRACED</span>' : '');
}
function refresh() {
  const B = G.B;
  if (!B || G.screen === 'title') return;
  const hs = humanSide();
  $('roundInfo').textContent = `ROUND ${V.round} / ${MAX_ROUNDS}`;
  const cps = hs == null ? 0 : hs;
  const cpMax = 3;
  let pips = '';
  for (let i = 0; i < cpMax; i++) pips += `<i class="${i < V.cp[cps] ? 'f' : ''}"></i>`;
  $('cpInfo').innerHTML = (hs == null ? FACTIONS[B.fac[0]].short + ' orders' : 'ORDERS') + pips;
  const tf = FACTIONS[B.fac[B.turn]];
  $('turnInfo').innerHTML = B.over ? 'BATTLE OVER' : `<span style="color:${tf.color}">${hs == null ? tf.short.toUpperCase() : B.turn === hs ? 'YOUR' : 'ENEMY'} ACTIVATION</span>`;
  for (const side of [0, 1]) {
    const f = FACTIONS[B.fac[side]];
    let h = `<h4 style="color:${f.color}">${f.name}${hs === side ? ' · you' : ''}</h4>`;
    for (const s of B.ships) {
      if (s.side !== side) continue;
      const d = V.ships[s.id];
      h += `<div class="rs ${d.alive ? '' : 'dead'} ${d.done ? 'done' : ''} ${G.sel === s.id || B.active === s.id ? 'sel' : ''}" style="border-left-color:${f.color}" data-ship="${s.id}"><div class="nm">${s.name}<span>${s.role}</span></div>${d.alive ? barHtml(d, s) + tagsHtml(d) : ''}</div>`;
    }
    $(side === 0 ? 'rosterL' : 'rosterR').innerHTML = h;
  }
  renderCard();
  // hint
  let hint = '';
  if (hs == null) hint = 'Two AI admirals are fighting this one out. Sit back — or press MENU to take command yourself.';
  else if (B.over) hint = '';
  else if (G.phase === 'select') hint = G.sel == null ? 'Your activation: pick a ship with a pulsing base.' : !G.canMove ? 'No room to manoeuvre — click anywhere for an emergency turn.' : G.touch ? 'Tap inside the blue fan to place the ghost, then press CONFIRM MOVE.' : 'Choose an order if you want one, then click inside the blue fan to move. Tab or click picks another ship.';
  else if (G.phase === 'fire') hint = G.bomber ? 'Bomber wing ready: click any enemy ship to send them after it.' : 'Click a marked enemy to fire every weapon that bears — hover it for exact odds. Space ends this activation.';
  else hint = B.turn === hs ? 'Resolving…' : 'The enemy admiral is manoeuvring — watch their arcs.';
  $('hint').textContent = hint;
  $('hint').classList.toggle('hidden', !hint);
}
function renderCard() {
  const B = G.B, hs = humanSide(), card = $('card');
  const id = G.phase === 'fire' ? B.active : G.sel != null ? G.sel : V.focus && V.focus.a != null ? V.focus.a : null;
  if (id == null) { card.innerHTML = '<div class="info"><div class="lbl">Fleet command</div><div class="stats">Awaiting orders…</div></div>'; return; }
  const s = B.ships[id], d = V.ships[id], f = FACTIONS[s.fac];
  let h = `<div class="info"><h3 style="color:${f.color}">${s.name}<span>${s.cname}-class ${s.role}</span></h3>${barHtml(d, s)}
    <div class="stats">Hull ${d.hull}/${s.maxHull} · Shields ${d.sh}/${s.sh} · Move ${Math.round(s.speed * 0.4)}–${s.speed} · Helm ±${s.turn}° · Flak ${s.flak}${s.torps || CLASSES[s.cls].torps ? ' · Torpedo spreads ' + d.torps : ''}${CLASSES[s.cls].bombers ? ' · Bomber wings ' + d.bombers : ''} ${tagsHtml(d)}</div>
    <div class="wl">${s.w.map((w) => `<span class="${w.off ? 'off' : ''}"><b>${w.n}</b> ${w.dice} dice · ${ARC_NAMES[w.arc]} · range ${w.range}${w.k === 'lance' ? ' · ignores shields' : ''}</span>`).join('<br>')}</div></div>`;
  if (hs != null && s.side === hs && !B.over) {
    h += '<div class="acts">';
    if (G.phase === 'select') {
      h += `<div class="lbl">Order — ${B.cp[hs]} of 3 left this round</div><div class="row">` + Object.entries(ORDERS).map(([k, o]) => `<button data-act="o:${k}" class="${G.order === k ? 'on' : ''}" ${k !== 'none' && B.cp[hs] <= 0 ? 'disabled' : ''} title="${o.desc}">${o.key} ${o.name}</button>`).join('') + '</div>';
      h += `<div class="od">${ORDERS[G.order].desc}</div>`;
      if (G.touch) h += `<div class="row"><button class="primary" data-act="confirm" ${G.pendingPt ? '' : 'disabled'}>CONFIRM MOVE</button></div>`;
    } else if (G.phase === 'fire' || G.phase === 'busy') {
      const busy = G.phase === 'busy';
      h += `<div class="lbl">Gunnery — ${s.w.filter((w) => !w.fired && !w.off).length} weapon system(s) ready</div><div class="row">`;
      if (CLASSES[s.cls].torps) h += `<button data-act="torp" ${busy || s.torps <= 0 || s.usedTorp ? 'disabled' : ''} title="Launch a spread straight ahead. Ignores shields. Hits the first ship it meets.">T Torpedoes (${s.torps})</button>`;
      if (CLASSES[s.cls].bombers) h += `<button data-act="bomb" class="${G.bomber ? 'on' : ''}" ${busy || s.bombers <= 0 || s.usedBomb ? 'disabled' : ''} title="Launch a bomber wing at any enemy ship.">B Bombers (${s.bombers})</button>`;
      h += `<button class="primary" data-act="end" ${busy ? 'disabled' : ''}>END ACTIVATION</button></div>`;
      h += `<div class="od">${G.bomber ? 'Pick the bombers’ target on the map.' : 'Click a marked target on the map to fire everything that bears on it.'}</div>`;
    }
    h += '</div>';
  }
  card.innerHTML = h;
}
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
function dieHtml(v, cls) { let h = `<span class="die ${cls}">`; for (let i = 0; i < 9; i++) h += `<i class="${PIPS[v].includes(i) ? 'p' : ''}"></i>`; return h + '</span>'; }
function diceRow(dice, rolling) {
  return dice.map((d) => (rolling ? dieHtml(1 + Math.floor(Math.random() * 6), 'roll') : dieHtml(d.v, (d.blk ? 'blk' : d.hit ? (d.v === 6 ? 'six' : 'hit') : '') + (d.rr ? ' rr' : '')))).join('');
}
function renderTray() {
  const T = G.tray, el = $('tray');
  if (!T) { el.innerHTML = '<div class="idle">Dice tray · every roll lands here<br>gold = hit · blue = stopped by shields<br>white six = critical</div>'; return; }
  const B = G.B, ev = T.ev, rolling = T.rolling;
  const t = B.ships[ev.tid], tf = FACTIONS[t.fac];
  let h = '';
  if (ev.type === 'volley') {
    const s = B.ships[ev.id], sf = FACTIONS[s.fac];
    h += `<div class="th"><span style="color:${sf.color}">${s.name}</span> fires on <span style="color:${tf.color}">${t.name}</span></div>`;
    for (const g of ev.groups) {
      const mods = [g.close && 'close', g.rake && 'rake', g.cover && 'nebula', g.small && 'small', g.reroll && 're-roll'].filter(Boolean).join(', ');
      h += `<div class="tl">${g.n}${mods ? ' · ' + mods : ''}<span>${g.need}+ to hit</span></div><div class="dice">${diceRow(g.dice, rolling)}${rolling ? '' : `<span class="res">${g.hits} hit${g.hits === 1 ? '' : 's'}${g.blocked ? ' − ' + g.blocked + ' shield' : ''}</span>`}</div>`;
    }
  } else {
    h += `<div class="th">${ev.kind === 'torp' ? 'Torpedoes' : 'Bombers'} strike <span style="color:${tf.color}">${t.name}</span></div>`;
    if (ev.flak.length) h += `<div class="tl">Flak defence<span>5+ downs one</span></div><div class="dice">${diceRow(ev.flak, rolling)}${rolling ? '' : `<span class="res">${ev.down} shot down</span>`}</div>`;
    h += `<div class="tl">Attack run<span>${ev.need}+ to hit</span></div><div class="dice">${ev.dice.length ? diceRow(ev.dice, rolling) : '<span class="res">none got through</span>'}</div>`;
  }
  if (!rolling) {
    if (ev.saves && ev.saves.length) h += `<div class="tl">Brace saves<span>4+ saves</span></div><div class="dice">${diceRow(ev.saves, false)}</div>`;
    h += `<div class="tt">${ev.dmg > 0 ? ev.dmg + ' HULL DAMAGE' : 'NO DAMAGE'}${ev.crits.length ? ' · ' + ev.crits.join(' · ') : ''}${ev.killed ? ' · DESTROYED' : ''}</div>`;
  }
  el.innerHTML = h;
}
hooks.tray = (ev) => { G.tray = { ev, rolling: true }; G.trayT = 0; renderTray(); };
hooks.settle = (ev) => { if (G.tray && G.tray.ev === ev) { G.tray.rolling = false; renderTray(); } };
hooks.log = (html, cls) => { const el = $('log'); const d = document.createElement('div'); d.className = cls || ''; d.innerHTML = html; el.prepend(d); while (el.children.length > 9) el.lastChild.remove(); };
hooks.sync = () => refresh();
hooks.sfx = (n, k) => sfx(n, k);
hooks.banner = (a, b) => { const el = $('banner'); el.querySelector('h2').textContent = a; el.querySelector('p').textContent = b; el.classList.add('show'); G.bannerT = 1.25; };

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const raw = Math.max(0, (now - last) / 1000);
  last = now;
  const dtL = Math.min(0.25, raw), dtV = Math.min(0.05, raw);
  const B = G.B;
  if (B) {
    let sp = G.demo ? 1.2 : G.auto ? 1.15 * G.speed : G.speed;
    if (G.cur && G.cur.type === 'destroyed' && B.ships[G.cur.id].size === 3) sp *= 0.6; // let a dying flagship linger
    const paused = G.screen === 'battle' && humanSide() != null && !$('help').classList.contains('hidden');
    if (!paused && G.cur && tickEvent(G.cur, dtL * sp)) G.cur = null;
    if (!paused && !G.cur) {
      if (!G.queue.length && B.events.length) G.queue.push(...B.events.splice(0));
      if (!G.queue.length && !(G.screen === 'result')) { advance(); if (B.events.length) G.queue.push(...B.events.splice(0)); }
      if (G.queue.length) { G.cur = G.queue.shift(); beginEvent(G.cur); }
    }
    if (G.tray && G.tray.rolling) { G.trayT += dtL; if (G.trayT > 0.07) { G.trayT = 0; renderTray(); } }
    if (G.bannerT > 0) { G.bannerT -= dtL * sp; if (G.bannerT <= 0) $('banner').classList.remove('show'); }
    if (G.B === B && B.over && G.shownOver && (G.demo || (G.screen === 'result' && G.auto))) {
      G.timer -= dtL;
      if (G.timer <= 0) { if (G.demo) startBattle({ human: [false, false], leftFaction: demoN % 2, demo: true, seed: baseSeed + '~' + demoN++ }); else beginGame(true); }
    }
    updateFx(dtV);
    draw(uiState());
  }
  requestAnimationFrame(frame);
}

setMuted(ATTRACT);
syncMute();
if (ATTRACT) beginGame(true); else showTitle();
requestAnimationFrame(frame);

// Dev hook for the smoke test (no effect on play).
window.__dbg = () => {
  const B = G.B;
  const d = { screen: G.screen, phase: G.phase, sel: G.sel, busy: !!(G.cur || G.queue.length), aim: null, target: null };
  if (B && G.phase === 'select' && G.sel != null) { const s = B.ships[G.sel]; const L = moveLimits(s, G.order); const foe = B.ships.find((t) => t.alive && t.side !== s.side); const a0 = Math.atan2(foe.y - s.y, foe.x - s.x); d.aim = w2s(clamp(s.x + Math.cos(a0) * L.max * 0.9, 60, 1640), clamp(s.y + Math.sin(a0) * L.max * 0.9, 60, 820)); d.canMove = G.canMove; }
  if (B && G.phase === 'fire' && B.active != null) { const t = targetsFor(B.ships[B.active])[0]; if (t) d.target = w2s(B.ships[t.id].x, B.ships[t.id].y); }
  d.bomber = G.bomber; if (B) { const f = B.ships.find((t) => t.alive && t.side === 1); if (f) d.foe = w2s(f.x, f.y); }
  return d;
};
