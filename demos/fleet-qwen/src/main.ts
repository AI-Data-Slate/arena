// Ember Lanes — game controller: screens, input, turn flow, attract mode.
import './style.css';
import {
  BattleState,
  Ship,
  Side,
  Odds,
  newBattle,
  mulberry32,
  hashSeed,
  FACTIONS,
  CLASSES,
  hexDist,
  hexToPixel,
  reachable,
  pathTo,
  applyMove,
  canFire,
  weaponOdds,
  resolveVolley,
  VolleyResult,
  updateSpires,
  checkVictory,
  shipAt,
  hexInfo,
  key,
  MoveStep,
} from './rules';
import { aiOrders, AIOrder } from './ai';
import { Renderer, UIState } from './render';
import { Audio } from './audio';

type Screen = 'title' | 'battle' | 'result';

const params = new URLSearchParams(location.search);
const ATTRACT = params.get('attract') === '1';
const FIXED_SEED = params.get('seed');
let seedStr = FIXED_SEED || String(Math.floor(Math.random() * 1e9));
let attractCount = 0;

const audio = new Audio();
audio.muted = ATTRACT;

const app = document.getElementById('app')!;

interface ShipOrder {
  q: number;
  r: number;
  heading: number;
  steps: MoveStep[] | null;
  targetId: number | null;
}

const game = {
  screen: 'title' as Screen,
  battle: null as BattleState | null,
  rng: mulberry32(1),
  phase: 'idle' as 'idle' | 'orders' | 'resolving' | 'ai',
  selectedId: null as number | null,
  inspectId: null as number | null,
  orders: new Map<number, ShipOrder>(),
  reach: null as Map<string, any> | null,
  pathSteps: null as MoveStep[] | null,
  hoverHex: null as { q: number; r: number } | null,
  previewTargetId: null as number | null,
  playerSide: 'verdance' as Side,
  busy: false,
  resultInfo: null as { winner: Side | 'draw' | null; text: string } | null,
  guided: !ATTRACT,
};

const renderer = new Renderer(document.createElement('canvas'), seedStr);
let canvasEl: HTMLCanvasElement;

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
const pace = (ms: number) => (ATTRACT ? ms * 1.4 : ms);

// ---------------- DOM helpers ----------------
function el(tag: string, cls: string, html = ''): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

function fmtOdds(o: Odds): string {
  const pct = Math.round(o.perDie * 100);
  return `${o.dice}d6 · hit ${o.hitOn}+ (${pct}%)`;
}

// ---------------- title screen ----------------
function showTitle() {
  game.screen = 'title';
  game.battle = null;
  game.phase = 'idle';
  app.innerHTML = '';
  renderer.canvas.className = 'title-bg';
  app.appendChild(renderer.canvas);
  resize();
  const wrap = el('div', 'title-wrap');
  wrap.appendChild(el('div', 'title-kicker', 'A TABLETOP FLEET DUEL'));
  const h = el('h1', 'title-name', 'EMBER LANES');
  wrap.appendChild(h);
  wrap.appendChild(el('p', 'title-sub', 'Two fleets. Three relay spires. Eight turns of burning lane.'));
  const cards = el('div', 'faction-cards');
  for (const side of ['verdance', 'meridian'] as Side[]) {
    const f = FACTIONS[side];
    const card = el('button', 'faction-card' + (game.playerSide === side ? ' picked' : ''));
    card.style.setProperty('--fc', f.color);
    card.innerHTML = `
      <div class="fc-name" style="color:${f.color}">${f.name}</div>
      <div class="fc-blurb">${f.blurb}</div>
      <div class="fc-doctr">${f.doctrine}</div>`;
    card.onclick = () => {
      game.playerSide = side;
      audio.ensure();
      audio.click();
      showTitle();
    };
    cards.appendChild(card);
  }
  wrap.appendChild(cards);
  const btns = el('div', 'title-btns');
  const begin = el('button', 'btn primary', 'BEGIN THE BATTLE');
  begin.onclick = () => {
    audio.ensure();
    audio.setMuted(audio.muted);
    audio.click();
    startBattle();
  };
  const how = el('button', 'btn', 'HOW TO PLAY');
  how.onclick = () => {
    audio.ensure();
    audio.click();
    showHowTo();
  };
  btns.appendChild(begin);
  btns.appendChild(how);
  wrap.appendChild(btns);
  const meta = el('div', 'title-meta', `seed: ${seedStr}${FIXED_SEED ? '' : ' (random each visit — set ?seed= to fix)'}`);
  wrap.appendChild(meta);
  app.appendChild(wrap);
  const help = el('button', 'btn small corner-help', 'RULES');
  help.onclick = () => showHowTo();
  app.appendChild(help);
  const mute = muteButton();
  app.appendChild(mute);
}

function showHowTo() {
  const ov = el('div', 'overlay');
  const panel = el('div', 'howto');
  panel.innerHTML = `
    <h2>How to play — Ember Lanes</h2>
    <p><b>The situation.</b> You command one fleet of heavy ships against an AI admiral.
    Hold the three <span class="hl">relay spires</span> or break the enemy line. After 8 turns,
    the side controlling more spires wins. Lose every ship and you lose early.</p>
    <p><b>Orders, each turn.</b> Click one of your ships. Blue hexes are where it can go:
    ships are heavy — every 60° turn costs 1 of its movement, and so does each hex of straight flight.
    Click a blue hex to commit a course, or click the ship again to hold. Then click an enemy to
    assign fire lanes, or press NEXT / END TURN.</p>
    <p><b>Facing &amp; arcs.</b> Bow <span class="hl">lances</span> fire only ahead (narrow cone).
    <span class="hl">Broadside batteries</span> fire only from the sides — to bring them to bear you must
    turn, which costs the move you needed. <span class="hl">Turrets</span> fire anywhere at close range.
    Asteroids and the dead moon block fire; nebulae hide ships (−1 to be hit).</p>
    <p><b>Dice on the table.</b> Every gun rolls visible dice. Hit on 4+, modified: +1 at close range,
    −1 at long range, −1 if the target sits in a nebula, −1 if you steamed 4+ hexes this turn.
    A natural 6 is a <span class="crit">CRITICAL</span> — double damage. Odds are shown before you commit.</p>
    <p><b>Torpedoes.</b> Corvettes fire torpedoes at range 3–6: 3 damage each, no nebula cover,
    but point-defense turrets roll to shoot them down first (5+ each).</p>
    <p><b>Keys.</b> N — next ship · Space — end turn · M — mute · H — rules · Esc — deselect.</p>
    <button class="btn primary" id="howto-close">UNDERSTOOD</button>`;
  ov.appendChild(panel);
  app.appendChild(ov);
  (panel.querySelector('#howto-close') as HTMLElement).onclick = () => {
    audio.click();
    ov.remove();
    if (game.screen === 'title') showTitle();
  };
}

function muteButton(extra = 'corner-mute'): HTMLElement {
  const b = el('button', 'btn small ' + extra, audio.muted ? '🔇 SOUND OFF' : '🔊 SOUND ON');
  b.onclick = () => {
    audio.ensure();
    audio.setMuted(!audio.muted);
    b.textContent = audio.muted ? '🔇 SOUND OFF' : '🔊 SOUND ON';
  };
  return b;
}

// ---------------- battle setup ----------------
function startBattle(seed?: string) {
  if (seed) seedStr = seed;
  game.battle = newBattle(seedStr, game.playerSide);
  game.rng = mulberry32(hashSeed(seedStr + 'combat'));
  game.orders.clear();
  game.selectedId = null;
  game.reach = null;
  game.pathSteps = null;
  game.phase = 'orders';
  game.screen = 'battle';
  game.busy = false;
  renderer.rockShapes.clear();
  buildBattleDOM();
  autoSelectFirst();
  if (ATTRACT) {
    runAttractBattle();
  } else {
    log('system', `Engagement begins — your orders, Admiral of the ${FACTIONS[game.playerSide].short}.`);
  }
}

function buildBattleDOM() {
  app.innerHTML = '';
  canvasEl = renderer.canvas;
  canvasEl.id = 'board';
  app.appendChild(canvasEl);

  const top = el('div', 'topbar');
  top.innerHTML = `<span class="tb-title">EMBER LANES</span>
    <span class="tb-round" id="tb-round"></span>
    <span class="tb-spires" id="tb-spires"></span>
    <span class="tb-spacer"></span>`;
  const helpB = el('button', 'btn small', 'RULES (H)');
  helpB.onclick = () => showHowTo();
  top.appendChild(helpB);
  top.appendChild(muteButton('mute-inline'));
  const menuB = el('button', 'btn small', 'MENU');
  menuB.onclick = () => {
    audio.click();
    showTitle();
  };
  top.appendChild(menuB);
  app.appendChild(top);

  const side = el('div', 'sidepanel');
  side.id = 'sidepanel';
  app.appendChild(side);

  const bottom = el('div', 'bottombar');
  bottom.innerHTML = `<span class="hint" id="hint"></span>`;
  const nextB = el('button', 'btn', 'NEXT SHIP (N)');
  nextB.id = 'btn-next';
  nextB.onclick = () => {
    audio.click();
    cycleShip();
  };
  const endB = el('button', 'btn primary', 'END TURN (SPACE)');
  endB.id = 'btn-end';
  endB.onclick = () => {
    audio.click();
    endTurn();
  };
  bottom.appendChild(nextB);
  bottom.appendChild(endB);
  app.appendChild(bottom);

  const logBox = el('div', 'logbox');
  logBox.id = 'logbox';
  app.appendChild(logBox);

  resize();
}

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.resize(w, h, w > 900 ? 0.62 : 1);
}
window.addEventListener('resize', resize);

// ---------------- selection & input ----------------
function ownShips(): Ship[] {
  return game.battle!.ships.filter((s) => s.alive && s.side === game.playerSide);
}

function autoSelectFirst() {
  const first = ownShips()[0];
  if (first) selectShip(first.id);
}

function selectShip(id: number | null) {
  game.selectedId = id;
  game.inspectId = null;
  game.previewTargetId = null;
  if (id == null) {
    game.reach = null;
    game.pathSteps = null;
    return;
  }
  const ship = game.battle!.ships.find((s) => s.id === id)!;
  const ord = game.orders.get(id);
  game.reach = reachable(game.battle!, ord ? withOrderPos(ship, ord) : ship);
  game.pathSteps = null;
  if (ord) game.previewTargetId = ord.targetId;
}

function withOrderPos(ship: Ship, ord: { q: number; r: number; heading: number }): Ship {
  return { ...ship, q: ord.q, r: ord.r, heading: ord.heading };
}

function cycleShip() {
  const ships = ownShips();
  if (!ships.length) return;
  const idx = ships.findIndex((s) => s.id === game.selectedId);
  const next = ships[(idx + 1) % ships.length];
  selectShip(next.id);
  audio.click();
}

function setOrder(ship: Ship, q: number, r: number) {
  if (q === ship.q && r === ship.r) {
    game.orders.delete(ship.id);
    game.reach = reachable(game.battle!, ship);
    game.pathSteps = null;
    return;
  }
  const nodes = reachable(game.battle!, ship);
  const steps = pathTo(nodes, ship, q, r);
  if (!steps) return;
  const end = steps[steps.length - 1];
  game.orders.set(ship.id, { q, r, heading: end.heading, steps, targetId: game.orders.get(ship.id)?.targetId ?? null });
  audio.click();
  // auto-advance to next ship without an order
  const nextUn = ownShips().find((s) => !game.orders.has(s.id) && s.id !== ship.id);
  if (nextUn) selectShip(nextUn.id);
  else selectShip(ship.id);
}

function setTarget(ship: Ship, targetId: number) {
  const target = game.battle!.ships.find((s) => s.id === targetId);
  if (!target || !target.alive) return;
  const pos = game.orders.get(ship.id) ? withOrderPos(ship, game.orders.get(ship.id)!) : ship;
  const odds = canFire(game.battle!, pos, target);
  if (!odds.length) {
    log('system', `${ship.name}: no guns bear on ${target.name} from there — turn or close.`);
    return;
  }
  const ord = game.orders.get(ship.id) ?? { q: ship.q, r: ship.r, heading: ship.heading, steps: null, targetId: null };
  ord.targetId = targetId;
  game.orders.set(ship.id, ord);
  game.previewTargetId = targetId;
  audio.click();
}

function onClick(e: MouseEvent) {
  if (game.screen !== 'battle' || !game.battle || ATTRACT || game.busy || game.phase !== 'orders') return;
  const rect = canvasEl.getBoundingClientRect();
  const hx = renderer.toHex(e.clientX - rect.left, e.clientY - rect.top);
  const b = game.battle;
  const clicked = shipAt(b, hx.q, hx.r);
  if (clicked && clicked.side === game.playerSide) {
    if (game.selectedId === clicked.id && game.orders.has(clicked.id)) {
      // second click on ordered ship: hold in place
      setOrder(clicked, clicked.q, clicked.r);
    } else {
      selectShip(clicked.id);
      audio.click();
    }
    return;
  }
  if (clicked && clicked.side !== game.playerSide) {
    if (game.selectedId != null) {
      const ship = b.ships.find((s) => s.id === game.selectedId)!;
      if (ship.alive) setTarget(ship, clicked.id);
    } else {
      game.inspectId = clicked.id; // inspect enemy stats
      game.reach = null;
      game.pathSteps = null;
      refreshHUD();
    }
    return;
  }
  // empty hex: move order if reachable
  if (game.selectedId != null) {
    const ship = b.ships.find((s) => s.id === game.selectedId)!;
    if (!ship.alive || ship.side !== game.playerSide) return;
    if (game.reach) {
      for (const n of game.reach.values()) {
        if (n.q === hx.q && n.r === hx.r) {
          setOrder(ship, hx.q, hx.r);
          return;
        }
      }
    }
    selectShip(null);
  }
}

canvasSetup();
function canvasSetup() {
  // canvas is created in buildBattleDOM; attach listeners via delegation on app
  app.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id === 'board') onClick(e as MouseEvent);
  });
  app.addEventListener('mousemove', (e) => {
    if (game.screen !== 'battle' || !game.battle || (e.target as HTMLElement).id !== 'board') return;
    const rect = canvasEl.getBoundingClientRect();
    game.hoverHex = renderer.toHex(e.clientX - rect.left, e.clientY - rect.top);
    updatePreview();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'm' || e.key === 'M') {
      audio.ensure();
      audio.setMuted(!audio.muted);
      const b = document.querySelector('.corner-mute');
      if (b) b.textContent = audio.muted ? '🔇 SOUND OFF' : '🔊 SOUND ON';
    }
    if (e.key === 'h' || e.key === 'H') showHowTo();
    if (game.screen !== 'battle' || ATTRACT) return;
    if (e.key === 'n' || e.key === 'N') cycleShip();
    if (e.key === ' ') {
      e.preventDefault();
      endTurn();
    }
    if (e.key === 'Escape') selectShip(null);
  });
}

function updatePreview() {
  if (!game.battle || game.selectedId == null) return;
  const ship = game.battle.ships.find((s) => s.id === game.selectedId);
  if (!ship || !ship.alive) return;
  const h = game.hoverHex;
  if (!h) return;
  // path preview
  if (game.reach) {
    for (const n of game.reach.values()) {
      if (n.q === h.q && n.r === h.r) {
        game.pathSteps = pathTo(game.reach, withOrderPos(ship, game.orders.get(ship.id) ?? { q: ship.q, r: ship.r, heading: ship.heading, steps: null, targetId: null }), h.q, h.r);
        return;
      }
    }
  }
  game.pathSteps = null;
}

// ---------------- turn resolution ----------------
function log(side: Side | 'system', text: string) {
  game.battle!.log.push({ round: game.battle!.round, side, text });
  renderLog();
}

function renderLog() {
  const box = document.getElementById('logbox');
  if (!box || !game.battle) return;
  const entries = game.battle.log.slice(-7);
  box.innerHTML = entries
    .map((e) => {
      const col = e.side === 'system' ? '#8fa0c0' : FACTIONS[e.side].color;
      return `<div class="log-entry" style="color:${col}"><span class="log-r">R${e.round}</span> ${e.text}</div>`;
    })
    .join('');
}

async function endTurn() {
  if (game.phase !== 'orders' || game.busy || !game.battle || game.battle.over) return;
  game.busy = true;
  game.phase = 'resolving';
  selectShip(null);
  // commit player courses (animated)
  const moverIds = [...game.orders.keys()];
  if (moverIds.length) {
    for (const id of moverIds) {
      const ord = game.orders.get(id)!;
      const ship = game.battle!.ships.find((s) => s.id === id);
      if (ship && ship.alive && ord.steps && ord.steps.length) ghost.set(id, { q: ord.q, r: ord.r, heading: ord.heading });
    }
    await sleep(pace(420));
    for (const id of moverIds) {
      const ord = game.orders.get(id)!;
      const ship = game.battle!.ships.find((s) => s.id === id);
      if (ship && ship.alive && ord.steps) applyMove(ship, ord.steps);
      ghost.delete(id);
    }
    refreshHUD();
  }
  await resolveSide(game.playerSide);
  if (game.battle.over) return finishBattle();
  // AI turn
  game.phase = 'ai';
  await aiTurn();
  if (game.battle.over) return finishBattle();
  // round end
  updateSpires(game.battle);
  const sc = game.battle.spireScore;
  log('system', `Round ${game.battle.round} ends — spires held: Verdance ${sc.verdance}, Meridian ${sc.meridian}.`);
  game.battle.round++;
  if (checkVictory(game.battle)) return finishBattle();
  // regen for the side about to act
  for (const s of game.battle.ships) {
    if (s.alive && s.side === game.playerSide) s.shield = Math.min(s.shieldMax, s.shield + s.regen);
  }
  game.orders.clear();
  game.phase = 'orders';
  game.busy = false;
  autoSelectFirst();
  refreshHUD();
}

async function resolveSide(side: Side) {
  const b = game.battle!;
  const orders = side === game.playerSide && !ATTRACT ? game.orders : pendingAIOrders;
  // gather volleys deterministically (fixed order: ship id, weapon order)
  interface Volley {
    shooter: Ship;
    target: Ship;
    wIndex: number;
    result: VolleyResult;
    odds: Odds;
  }
  const volleys: Volley[] = [];
  const ships = b.ships.filter((s) => s.alive && s.side === side).sort((a, c) => a.id - c.id);
  for (const ship of ships) {
    const ord = orders.get(ship.id);
    if (!ord || ord.targetId == null) continue;
    const target = b.ships.find((t) => t.id === ord.targetId);
    if (!target || !target.alive) continue;
    const pos = withOrderPos(ship, ord);
    for (let wi = 0; wi < ship.weapons.length; wi++) {
      const w = ship.weapons[wi];
      const odds = weaponOdds(b, pos, target, w);
      if (odds.blocked || odds.dice <= 0) continue;
      volleys.push({ shooter: ship, target, wIndex: wi, result: null as any, odds });
    }
  }
  // apply moves first (both sides move before firing? — player moved during orders; AI moves here)
  // roll everything now (deterministic), then animate
  for (const v of volleys) {
    v.result = resolveVolley(b, game.rng, v.shooter, v.target, v.odds.weapon);
  }
  // animate in order
  for (const v of volleys) {
    await animateVolley(v);
    if (b.over) break;
  }
  if (!b.over) checkVictory(b);
  refreshHUD();
}

// placeholder to satisfy typing; replaced below
let pendingAIOrders: Map<number, { q: number; r: number; heading: number; targetId: number | null }> = new Map();

async function animateVolley(v: { shooter: Ship; target: Ship; wIndex: number; result: VolleyResult; odds: Odds }) {
  const b = game.battle!;
  const { shooter, target, result, odds } = v;
  const w = shooter.weapons[v.wIndex];
  const a = renderer.toScreen(shooter.q, shooter.r);
  const t = renderer.toScreen(target.q, target.r);
  const fac = FACTIONS[shooter.side];
  if (w.kind === 'lance') {
    const bx = a.x + Math.cos((shooter.heading * Math.PI) / 3) * HEX_LEN();
    const by = a.y + Math.sin((shooter.heading * Math.PI) / 3) * HEX_LEN();
    renderer.spawnBeam(bx, by, t.x, t.y, fac.accent, 4);
    audio.laser();
  } else if (w.torpedo) {
    audio.torpedo();
    for (let i = 0; i < odds.dice; i++) {
      renderer.spawnTorp(a.x, a.y, t.x + (Math.random() - 0.5) * 10, t.y + (Math.random() - 0.5) * 10, '#ffb454');
    }
    await sleep(pace(500));
  } else {
    renderer.spawnTracers(a.x, a.y, t.x, t.y, w.kind === 'battery' ? fac.color : '#cfe3ff', w.kind === 'battery' ? 6 : 3);
    audio.pulse();
    await sleep(pace(180));
  }
  // dice
  const hitOn = odds.hitOn;
  const rolls = result.rolls.map((roll, i) => ({
    roll,
    hit: roll >= hitOn && i >= result.intercepted,
    crit: roll === 6 && i >= result.intercepted,
    intercept: i < result.intercepted,
  }));
  renderer.spawnDice(t.x, t.y, rolls);
  audio.dice();
  await sleep(pace(420));
  // damage application visuals
  if (result.shieldDamage > 0) {
    target.flash = 0.5;
    audio.shieldHit();
  }
  if (result.damage > 0) {
    target.hurt = 0.8;
    renderer.spawnExplosion(t.x, t.y, result.damage >= 3, fac.color);
    audio.explosion(result.damage >= 3);
  }
  if (result.intercepted > 0) {
    log(shooter.side, `${target.name}'s turrets shoot down ${result.intercepted} torpedo${result.intercepted > 1 ? 's' : ''}.`);
  }
  if (result.killed) {
    renderer.spawnWreck(t.x, t.y, target.heading, FACTIONS[target.side].color);
    audio.explosion(true);
    b.kills[shooter.side]++;
    b.losses[target.side]++;
    log(shooter.side, `${target.name} breaks up and burns!`);
    if (checkVictory(b)) {
      await sleep(pace(600));
      return;
    }
  } else if (result.crits > 0) {
    log(shooter.side, `${shooter.name}'s guns score a CRITICAL on ${target.name}!`);
  }
  await sleep(pace(260));
}

function HEX_LEN() {
  return 30 * renderer.scale * 0.9;
}

async function aiTurn() {
  const b = game.battle!;
  const aiSide: Side = game.playerSide === 'verdance' ? 'meridian' : 'verdance';
  const orders = aiOrders(b, aiSide);
  pendingAIOrders = new Map();
  game.phase = 'ai';
  // animate moves ship by ship
  for (const ord of orders) {
    const ship = b.ships.find((s) => s.id === ord.shipId)!;
    if (!ship.alive) continue;
    pendingAIOrders.set(ord.shipId, { q: ord.q, r: ord.r, heading: ord.heading, targetId: ord.targetId });
    if (ord.steps.length) {
      // ghost preview then commit
      ghost.set(ord.shipId, { q: ord.q, r: ord.r, heading: ord.heading });
      await sleep(pace(420));
      applyMove(ship, ord.steps);
      ghost.delete(ord.shipId);
      refreshHUD();
    }
  }
  await sleep(pace(300));
  await resolveSide(aiSide);
  pendingAIOrders = new Map();
}

const ghost = new Map<number, { q: number; r: number; heading: number }>();

function finishBattle() {
  const b = game.battle!;
  game.busy = false;
  game.phase = 'idle';
  if (!b.winner) updateSpires(b), checkVictory(b);
  game.screen = 'result';
  game.resultInfo = { winner: b.winner, text: resultText(b) };
  showResult();
  refreshArena();
}

function resultText(b: BattleState): string {
  const w = b.winner;
  if (!w) return 'The lanes go dark with nothing decided.';
  const annihilated = b.ships.filter((s) => s.alive && s.side === (w === 'verdance' ? 'meridian' : 'verdance')).length === 0;
  if (annihilated) return `${FACTIONS[w].name} broke the enemy line — the opposing fleet is gone.`;
  return `${FACTIONS[w].name} holds the relay spires when the eighth turn closes.`;
}

function showResult() {
  const b = game.battle!;
  const ov = el('div', 'overlay result');
  const w = b.winner;
  const youWin = w === game.playerSide;
  const panel = el('div', 'result-panel');
  panel.style.setProperty('--rc', w ? FACTIONS[w].color : '#9aa7c9');
  panel.innerHTML = `
    <div class="result-kicker">${ATTRACT ? 'ATTRACT MODE' : youWin ? 'VICTORY' : w === 'draw' ? 'DRAW' : 'DEFEAT'}</div>
    <h2 style="color:${w ? FACTIONS[w].color : '#9aa7c9'}">${w ? FACTIONS[w].name.toUpperCase() + ' PREVAILS' : 'NEITHER FLEET PREVAILS'}</h2>
    <p class="result-text">${game.resultInfo!.text}</p>
    <div class="result-stats">
      <div>Turns fought: <b>${b.round}</b></div>
      <div>Spires — Verdance <b style="color:${FACTIONS.verdance.color}">${b.spireScore.verdance}</b> · Meridian <b style="color:${FACTIONS.meridian.color}">${b.spireScore.meridian}</b></div>
      <div>Ships destroyed — Verdance <b>${b.kills.verdance}</b> · Meridian <b>${b.kills.meridian}</b></div>
      <div>Ships lost — Verdance <b>${b.losses.verdance}</b> · Meridian <b>${b.losses.meridian}</b></div>
    </div>`;
  if (!ATTRACT) {
    const btns = el('div', 'result-btns');
    const rematch = el('button', 'btn primary', 'REMATCH');
    rematch.onclick = () => {
      audio.click();
      startBattle(String(Math.floor(Math.random() * 1e9)));
    };
    const same = el('button', 'btn', 'SAME SEED');
    same.onclick = () => {
      audio.click();
      startBattle(seedStr);
    };
    const menu = el('button', 'btn', 'MENU');
    menu.onclick = () => {
      audio.click();
      showTitle();
    };
    btns.appendChild(rematch);
    btns.appendChild(same);
    btns.appendChild(menu);
    panel.appendChild(btns);
  }
  ov.appendChild(panel);
  app.appendChild(ov);
}

// ---------------- attract mode ----------------
async function runAttractBattle() {
  try {
    // AI commands both fleets
    game.playerSide = game.playerSide; // keep
    let rounds = 0;
    while (!game.battle!.over && rounds < 40) {
      rounds++;
      // player-side fleet is AI-driven too
      const orders = aiOrders(game.battle!, game.playerSide);
      pendingAIOrders = new Map();
      for (const ord of orders) {
        const ship = game.battle!.ships.find((s) => s.id === ord.shipId)!;
        if (!ship.alive) continue;
        pendingAIOrders.set(ord.shipId, { q: ord.q, r: ord.r, heading: ord.heading, targetId: ord.targetId });
        if (ord.steps.length) {
          ghost.set(ord.shipId, { q: ord.q, r: ord.r, heading: ord.heading });
          await sleep(pace(350));
          applyMove(ship, ord.steps);
          ghost.delete(ord.shipId);
        }
      }
      await resolveSide(game.playerSide);
      if (game.battle!.over) break;
      const aiSide: Side = game.playerSide === 'verdance' ? 'meridian' : 'verdance';
      const orders2 = aiOrders(game.battle!, aiSide);
      pendingAIOrders = new Map();
      for (const ord of orders2) {
        const ship = game.battle!.ships.find((s) => s.id === ord.shipId)!;
        if (!ship.alive) continue;
        pendingAIOrders.set(ord.shipId, { q: ord.q, r: ord.r, heading: ord.heading, targetId: ord.targetId });
        if (ord.steps.length) {
          ghost.set(ord.shipId, { q: ord.q, r: ord.r, heading: ord.heading });
          await sleep(pace(350));
          applyMove(ship, ord.steps);
          ghost.delete(ord.shipId);
        }
      }
      await resolveSide(aiSide);
      if (game.battle!.over) break;
      updateSpires(game.battle);
      game.battle.round++;
      if (checkVictory(game.battle)) break;
      for (const s of game.battle.ships) {
        if (s.alive && s.side === game.playerSide) s.shield = Math.min(s.shieldMax, s.shield + s.regen);
      }
      refreshHUD();
      await sleep(pace(400));
    }
    finishBattle();
    await sleep(5000);
    attractCount++;
    startBattle((FIXED_SEED || seedStr) + '#a' + attractCount);
    runAttractBattle();
  } catch (err) {
    // never let attract throw to console
    try {
      finishBattle();
    } catch {}
  }
}

// ---------------- HUD ----------------
function refreshHUD() {
  if (game.screen !== 'battle' || !game.battle) return;
  const b = game.battle;
  const roundEl = document.getElementById('tb-round');
  const spiresEl = document.getElementById('tb-spires');
  const hintEl = document.getElementById('hint');
  const endBtn = document.getElementById('btn-end') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('btn-next') as HTMLButtonElement | null;
  if (roundEl) roundEl.textContent = `TURN ${Math.min(b.round, b.maxRounds)}/${b.maxRounds}`;
  if (spiresEl) {
    updateSpires(b);
    spiresEl.innerHTML = `<span style="color:${FACTIONS.verdance.color}">◆${b.spireScore.verdance}</span> spires <span style="color:${FACTIONS.meridian.color}">${b.spireScore.meridian}◆</span>`;
  }
  if (hintEl) {
    if (game.phase === 'orders') {
      const ship = game.selectedId != null ? b.ships.find((s) => s.id === game.selectedId) : null;
      if (ship && ship.alive && ship.side === game.playerSide) {
        const ord = game.orders.get(ship.id);
        hintEl.textContent = ord
          ? `${ship.name}: course set. Click an enemy to assign fire lanes, or NEXT.`
          : `${ship.name}: click a blue hex to set a course, or click the ship to hold.`;
      } else {
        hintEl.textContent = 'Click one of your ships to order it.';
      }
    } else if (game.phase === 'ai') {
      hintEl.textContent = 'The enemy admiral is moving…';
    } else if (game.phase === 'resolving') {
      hintEl.textContent = 'Volleys answering…';
    }
  }
  if (endBtn) endBtn.disabled = game.phase !== 'orders' || game.busy;
  if (nextBtn) nextBtn.disabled = game.phase !== 'orders' || game.busy;
  renderSidePanel();
  renderLog();
  refreshArena();
}

function renderSidePanel() {
  const panel = document.getElementById('sidepanel');
  if (!panel || !game.battle) return;
  const b = game.battle;
  const ship =
    game.selectedId != null
      ? b.ships.find((s) => s.id === game.selectedId)
      : game.inspectId != null
        ? b.ships.find((s) => s.id === game.inspectId)
        : null;
  let html = '';
  if (ship && ship.alive && ship.side === game.playerSide) {
    const ord = game.orders.get(ship.id);
    const fac = FACTIONS[ship.side];
    html += `<div class="sp-head" style="color:${fac.color}">${ship.name}</div>
      <div class="sp-sub">${CLASSES[ship.cls].label} · movement ${ship.mp}${ord ? ' · course set' : ''}</div>
      <div class="sp-bars">
        <div class="bar"><span>HULL</span><div class="bar-track"><div class="bar-fill hull" style="width:${(ship.hull / ship.hullMax) * 100}%"></div></div><b>${ship.hull}/${ship.hullMax}</b></div>
        ${ship.shieldMax > 0 ? `<div class="bar"><span>SCREEN</span><div class="bar-track"><div class="bar-fill shield" style="width:${(ship.shield / ship.shieldMax) * 100}%"></div></div><b>${ship.shield}/${ship.shieldMax}</b></div>` : '<div class="sp-sub">No screens — bare hull.</div>'}
      </div>
      <div class="sp-weapons">`;
    const pos = ord ? withOrderPos(ship, ord) : ship;
    for (const w of ship.weapons) {
      html += `<div class="w-row"><b>${w.name}</b> <span class="w-kind">${w.kind}</span> ${w.dice}d6 · dmg ${w.damage} · r${w.rangeMin}–${w.rangeMax} · ${w.arc}</div>`;
    }
    html += `</div>`;
    // target odds
    const tid = ord?.targetId ?? game.previewTargetId;
    if (tid != null) {
      const target = b.ships.find((s) => s.id === tid && s.alive);
      if (target) {
        html += `<div class="sp-target" style="color:${FACTIONS[target.side].color}">→ ${target.name}</div><div class="sp-bars">
          <div class="bar"><span>HULL</span><div class="bar-track"><div class="bar-fill enemyhull" style="width:${(target.hull / target.hullMax) * 100}%"></div></div><b>${target.hull}/${target.hullMax}</b></div>
          ${target.shieldMax > 0 ? `<div class="bar"><span>SCREEN</span><div class="bar-track"><div class="bar-fill enemieshield" style="width:${(target.shield / target.shieldMax) * 100}%"></div></div><b>${target.shield}/${target.shieldMax}</b></div>` : ''}
        </div><div class="sp-weapons">`;
        for (const w of ship.weapons) {
          const o = weaponOdds(b, pos, target, w);
          if (o.blocked) {
            html += `<div class="w-row dim"><b>${w.name}</b> — ${o.dice === 0 ? 'no dice' : distNote(b, pos, target, w)}</div>`;
          } else {
            html += `<div class="w-row fire"><b>${w.name}</b> — ${fmtOdds(o)}${o.intercept ? ` · PD shoots ${o.intercept} torp` : ''}${o.note ? ` · ${o.note}` : ''}</div>`;
          }
        }
        html += `</div>`;
      }
    }
  } else if (ship && ship.alive) {
    const fac = FACTIONS[ship.side];
    html += `<div class="sp-head" style="color:${fac.color}">${ship.name} <span class="sp-enemy">(enemy)</span></div>
      <div class="sp-sub">${CLASSES[ship.cls].label} · movement ${ship.mp}</div>
      <div class="sp-bars">
        <div class="bar"><span>HULL</span><div class="bar-track"><div class="bar-fill enemyhull" style="width:${(ship.hull / ship.hullMax) * 100}%"></div></div><b>${ship.hull}/${ship.hullMax}</b></div>
        ${ship.shieldMax > 0 ? `<div class="bar"><span>SCREEN</span><div class="bar-track"><div class="bar-fill enemieshield" style="width:${(ship.shield / ship.shieldMax) * 100}%"></div></div><b>${ship.shield}/${ship.shieldMax}</b></div>` : ''}
      </div>
      <div class="sp-weapons">`;
    for (const w of ship.weapons) {
      html += `<div class="w-row"><b>${w.name}</b> <span class="w-kind">${w.kind}</span> ${w.dice}d6 · dmg ${w.damage} · r${w.rangeMin}–${w.rangeMax} · ${w.arc}</div>`;
    }
    html += `</div>`;
  } else {
    html += `<div class="sp-head">ORDERS</div><div class="sp-sub">Click your ship, set a course, assign fire lanes.</div>`;
  }
  // order summary
  html += `<div class="sp-orders">`;
  for (const s of ownShips()) {
    const ord = game.orders.get(s.id);
    const sel = game.selectedId === s.id ? ' sel' : '';
    const tgt = ord?.targetId != null ? b.ships.find((t) => t.id === ord.targetId)?.name ?? '—' : '—';
    html += `<div class="o-row${sel}" data-id="${s.id}"><span>${s.name}</span><span>${ord ? '⛶ course' : 'hold'}</span><span>→ ${tgt}</span></div>`;
  }
  html += `</div>`;
  panel.innerHTML = html;
  panel.querySelectorAll('.o-row').forEach((r) => {
    r.addEventListener('click', () => {
      const id = Number((r as HTMLElement).dataset.id);
      selectShip(id);
      refreshHUD();
    });
  });
}

function distNote(b: BattleState, pos: Ship, target: Ship, w: { rangeMin: number; rangeMax: number; arc: string }): string {
  const d = hexDist(pos.q, pos.r, target.q, target.r);
  if (d < w.rangeMin) return `too close (${d})`;
  if (d > w.rangeMax) return `too far (${d})`;
  return 'no line of fire';
}

// ---------------- arena hook ----------------
function refreshArena() {
  const hook = (window as any).__arena;
  if (!hook) return;
  hook._state = {
    screen: game.screen,
    turn: (game.screen === 'battle' || game.screen === 'result') && game.battle ? game.battle.round : 0,
    over: game.screen === 'result' || (game.battle?.over ?? false),
    winner: game.battle?.winner ?? null,
  };
}

(window as any).__arena = {
  version: 1,
  title: 'Ember Lanes',
  getState() {
    const s = (window as any).__arena._state;
    return s || { screen: 'title', turn: 0, over: false, winner: null };
  },
};

// ---------------- boot ----------------
function boot() {
  refreshArena();
  if (ATTRACT) {
    startBattle();
  } else {
    showTitle();
  }
  // main loop
  let last = performance.now();
  function frame(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const ui: UIState = {
      selectedId: game.selectedId,
      hoverHex: game.hoverHex,
      reach: game.reach as any,
      pathSteps: game.pathSteps as any,
      targetId: game.previewTargetId,
      previewOdds: [],
      orders: mergeOrders(),
      phaseHint: '',
      attract: ATTRACT,
    };
    renderer.draw(game.battle, ui, dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function mergeOrders(): Map<number, { q: number; r: number; heading: number }> {
  const m = new Map<number, { q: number; r: number; heading: number }>();
  for (const [id, o] of game.orders) m.set(id, { q: o.q, r: o.r, heading: o.heading });
  for (const [id, o] of pendingAIOrders) m.set(id, { q: o.q, r: o.r, heading: o.heading });
  for (const [id, o] of ghost) m.set(id, { q: o.q, r: o.r, heading: o.heading });
  return m;
}

// ghost positions override in renderer via orders map already; also refresh HUD periodically during anims
setInterval(() => {
  if (game.screen === 'battle') refreshHUD();
}, 500);

boot();