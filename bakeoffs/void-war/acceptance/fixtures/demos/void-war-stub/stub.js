// Acceptance-suite fixture: the smallest page that satisfies bakeoffs/void-war/CONTRACT.md.
// Simplified rules (no orders, criticals, crippling, explosions); the AI only flies straight.
// It exists to prove the acceptance suite itself works. It is not a contestant build.

const params = new URLSearchParams(location.search);
const seed = params.get('seed') || String(Math.floor(Math.random() * 1e9));
const fast = params.get('fast') === '1';
const ANIM_MS = fast ? 40 : 450;

const W = 60;
const H = 40;
const COLUMN = [1, 0.75, 0.5, 0.25];
const UNITS = [
  {
    id: 'imp-bs',
    faction: 'imperial',
    pts: 360,
    hits: 12,
    speed: 6,
    turns: 1,
    td: 3,
    shields: 3,
    arm: [6, 5, 4],
    sq: false,
    x: 6,
    y: 20,
    h: 90,
    weapons: [
      ['battery', 12, 25, ['port']],
      ['battery', 12, 25, ['starboard']],
      ['battery', 6, 30, ['prow', 'port', 'starboard']],
      ['lance', 3, 30, ['prow']],
    ],
  },
  {
    id: 'imp-cr',
    faction: 'imperial',
    pts: 180,
    hits: 8,
    speed: 7,
    turns: 1,
    td: 2,
    shields: 2,
    arm: [6, 5, 4],
    sq: false,
    x: 8,
    y: 12,
    h: 90,
    weapons: [
      ['battery', 8, 25, ['port']],
      ['battery', 8, 25, ['starboard']],
      ['lance', 1, 20, ['prow']],
    ],
  },
  {
    id: 'imp-esc',
    faction: 'imperial',
    pts: 90,
    hits: 3,
    speed: 10,
    turns: 2,
    td: 0,
    shields: 1,
    arm: [5, 5, 5],
    sq: true,
    x: 8,
    y: 30,
    h: 90,
    weapons: [['battery', 2, 20, ['prow', 'port', 'starboard']]],
  },
  {
    id: 'tra-bs',
    faction: 'traitor',
    pts: 360,
    hits: 12,
    speed: 7,
    turns: 1,
    td: 3,
    shields: 3,
    arm: [5, 5, 4],
    sq: false,
    x: 54,
    y: 20,
    h: 270,
    weapons: [
      ['battery', 10, 30, ['port']],
      ['battery', 10, 30, ['starboard']],
      ['lance', 2, 30, ['port']],
      ['lance', 2, 30, ['starboard']],
    ],
  },
  {
    id: 'tra-cr',
    faction: 'traitor',
    pts: 185,
    hits: 8,
    speed: 9,
    turns: 1,
    td: 2,
    shields: 2,
    arm: [5, 5, 4],
    sq: false,
    x: 52,
    y: 28,
    h: 270,
    weapons: [
      ['battery', 6, 30, ['port']],
      ['battery', 6, 30, ['starboard']],
      ['battery', 4, 30, ['prow']],
    ],
  },
  {
    id: 'tra-esc',
    faction: 'traitor',
    pts: 90,
    hits: 3,
    speed: 12,
    turns: 2,
    td: 0,
    shields: 1,
    arm: [4, 4, 4],
    sq: true,
    x: 52,
    y: 10,
    h: 270,
    weapons: [['battery', 2, 25, ['prow']]],
  },
];
const FLAGSHIP = { imperial: 'imp-bs', traitor: 'tra-bs' };

function makeRng(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let rng = makeRng(seed);
let s = freshState(null);
let tray = [];
let rolling = false;
let chosen = null;

function freshState(playerFaction) {
  return {
    screen: playerFaction ? 'battle' : 'select',
    playerFaction,
    aiFaction: playerFaction ? other(playerFaction) : null,
    turn: playerFaction ? 1 : 0,
    initiative: null,
    activeSide: null,
    activeShipId: null,
    phase: playerFaction ? 'pick' : null,
    targetId: null,
    busy: false,
    rolls: 0,
    log: [],
    result: null,
    score: null,
    ships: UNITS.map((u) => ({
      ...u,
      maxHits: u.hits,
      blast: 0,
      destroyed: false,
      activated: false,
      moved: 0,
      since: 0,
      turned: 0,
      fired: [],
    })),
  };
}

function other(f) {
  return f === 'imperial' ? 'traitor' : 'imperial';
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ship = (id) => s.ships.find((u) => u.id === id);
const active = () => (s.activeShipId ? ship(s.activeShipId) : null);
const alive = (f) => s.ships.filter((u) => u.faction === f && !u.destroyed);

Object.defineProperty(window, '__voidwar', {
  get: () =>
    JSON.parse(
      JSON.stringify({
        version: 1,
        seed,
        screen: s.screen,
        playerFaction: s.playerFaction,
        aiFaction: s.aiFaction,
        turn: s.turn,
        initiative: s.initiative,
        activeSide: s.activeSide,
        activeShipId: s.activeShipId,
        phase: s.phase,
        targetId: s.targetId,
        busy: s.busy || rolling,
        rolls: s.rolls,
        log: s.log,
        result: s.result,
        score: s.score,
        ships: s.ships.map((u) => ({
          id: u.id,
          classId: u.id,
          faction: u.faction,
          x: u.x,
          y: u.y,
          heading: u.h,
          hits: u.hits,
          maxHits: u.maxHits,
          blastMarkers: u.blast,
          crippled: false,
          destroyed: u.destroyed,
          activated: u.activated,
          moved: u.moved,
          criticals: [],
        })),
      }),
    ),
});

async function roll(n) {
  const values = Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));
  s.rolls += n;
  rolling = true;
  tray = values.map(() => 1 + Math.floor(Math.random() * 6)); // animation faces only
  render();
  await sleep(ANIM_MS);
  tray = values;
  rolling = false;
  render();
  return values;
}

function arcOf(from, to) {
  if (from.x === to.x && from.y === to.y) return 'prow';
  const bearing = ((Math.atan2(to.x - from.x, -(to.y - from.y)) * 180) / Math.PI + 360) % 360;
  const r = (bearing - from.h + 360) % 360;
  if (r <= 45 || r >= 315) return 'prow';
  if (r < 135) return 'starboard';
  if (r <= 225) return 'aft';
  return 'port';
}

const minMove = (u) => Math.floor(u.speed / 2);
function stepTarget(u) {
  const rad = (u.h * Math.PI) / 180;
  return { x: +(u.x + Math.sin(rad)).toFixed(4), y: +(u.y - Math.cos(rad)).toFixed(4) };
}
function canStep(u) {
  const p = stepTarget(u);
  return u.fired.length === 0 && u.moved < u.speed && p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H;
}
function step(u) {
  Object.assign(u, stepTarget(u));
  u.moved += 1;
  u.since += 1;
}
function minDone(u) {
  return u.moved >= minMove(u) || !canStepIgnoringSpeed(u);
}
function canStepIgnoringSpeed(u) {
  const p = stepTarget(u);
  return p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H;
}
function canTurn(u) {
  return u.fired.length === 0 && u.turned < u.turns && u.since >= u.td;
}

function weaponsAt(u, t) {
  if (!t || t.destroyed || t.faction === u.faction || !minDone(u)) return [];
  const d = Math.hypot(t.x - u.x, t.y - u.y);
  return u.weapons
    .map((w, i) => i)
    .filter(
      (i) => !u.fired.includes(i) && d <= u.weapons[i][2] && u.weapons[i][3].includes(arcOf(u, t)),
    );
}

async function fire(u, t) {
  s.phase = 'shoot';
  for (const i of weaponsAt(u, t)) {
    const [type, strength, range] = u.weapons[i];
    u.fired.push(i);
    const power = strength * (u.sq ? u.hits : 1);
    const aspect = arcOf(t, u);
    const armour = aspect === 'prow' ? t.arm[0] : aspect === 'aft' ? t.arm[2] : t.arm[1];
    let dice = power;
    let need = 4;
    if (type === 'battery') {
      let col = aspect === 'port' || aspect === 'starboard' ? 0 : 1;
      if (Math.hypot(t.x - u.x, t.y - u.y) > range / 2) col += 1;
      if (t.sq) col += 1;
      dice = Math.ceil(power * COLUMN[Math.min(col, 3)]);
      need = armour;
    }
    const hits = (await roll(dice)).filter((v) => v >= need || v === 6).sort((a, b) => a - b);
    let hull = 0;
    for (let h = 0; h < hits.length; h++) {
      if (t.blast < t.shields) t.blast += 1;
      else {
        t.hits = Math.max(0, t.hits - 1);
        hull += 1;
      }
    }
    s.log.push(
      `T${s.turn} ${u.id} ${type} -> ${t.id}: ${dice} dice, ${hits.length} hits, ${hull} hull`,
    );
    if (t.hits === 0) {
      t.destroyed = true;
      s.log.push(`T${s.turn} ${t.id} destroyed`);
    }
    if (checkVictory()) return;
    if (t.destroyed) break;
  }
}

function checkVictory() {
  const lost = (f) => ship(FLAGSHIP[f]).destroyed || alive(f).length === 0;
  const imp = lost('imperial');
  const tra = lost('traitor');
  if (!imp && !tra) return false;
  finish(imp && tra ? null : imp ? 'traitor' : 'imperial');
  return true;
}

function finish(winner) {
  s.screen = 'result';
  s.phase = null;
  s.activeSide = null;
  s.activeShipId = null;
  s.busy = false;
  s.result = winner === null ? 'draw' : winner === s.playerFaction ? 'victory' : 'defeat';
  render();
}

async function startTurn() {
  s.busy = true;
  s.ships.forEach((u) => (u.activated = false));
  let a = 0;
  let b = 0;
  while (a === b) [a, b] = await roll(2);
  s.initiative = a > b ? 'imperial' : 'traitor';
  s.log.push(`Turn ${s.turn}: initiative ${s.initiative} (${a} v ${b})`);
  s.activeSide = s.initiative;
  s.phase = 'pick';
  s.busy = false;
  await advance();
}

async function advance() {
  if (s.screen !== 'battle') return;
  const ready = (f) => alive(f).filter((u) => !u.activated);
  if (ready('imperial').length + ready('traitor').length === 0) return endPhase();
  if (ready(s.activeSide).length === 0) s.activeSide = other(s.activeSide);
  s.phase = 'pick';
  if (s.activeSide === s.aiFaction) await aiActivation(ready(s.aiFaction)[0]);
  else render();
}

function activate(u) {
  Object.assign(u, { moved: 0, since: 0, turned: 0, fired: [] });
  s.activeShipId = u.id;
  s.phase = 'move';
  s.targetId = null;
}

async function endActivation() {
  const u = active();
  while (!minDone(u) && u.fired.length === 0) step(u);
  u.activated = true;
  u.moved = 0;
  s.activeShipId = null;
  s.targetId = null;
  s.activeSide = other(s.activeSide);
  await advance();
}

async function aiActivation(u) {
  s.busy = true;
  activate(u);
  render();
  await sleep(fast ? 20 : 300);
  while (canStep(u)) step(u);
  render();
  const enemies = alive(s.playerFaction).sort(
    (p, q) => Math.hypot(p.x - u.x, p.y - u.y) - Math.hypot(q.x - u.x, q.y - u.y),
  );
  for (const t of enemies) {
    if (s.screen === 'battle' && weaponsAt(u, t).length > 0) await fire(u, t);
  }
  if (s.screen !== 'battle') return;
  s.busy = false;
  await endActivation();
}

async function endPhase() {
  s.phase = 'end-phase';
  s.activeSide = null;
  s.ships.forEach((u) => (u.blast = 0));
  if (s.turn >= 6) {
    const vp = (f) =>
      s.ships
        .filter((u) => u.faction === other(f))
        .reduce(
          (sum, u) =>
            sum + (u.destroyed ? u.pts : u.sq ? Math.floor((u.pts * (u.maxHits - u.hits)) / 3) : 0),
          0,
        );
    s.score = { imperial: vp('imperial'), traitor: vp('traitor') };
    const diff = s.score.imperial - s.score.traitor;
    return finish(diff === 0 ? null : diff > 0 ? 'imperial' : 'traitor');
  }
  s.turn += 1;
  await startTurn();
}

function playerTurn() {
  return s.screen === 'battle' && !s.busy && !rolling && s.activeSide === s.playerFaction;
}

async function onShip(id) {
  if (!playerTurn()) return;
  const u = ship(id);
  if (s.phase === 'pick' && u.faction === s.playerFaction && !u.activated && !u.destroyed)
    activate(u);
  else if (active() && u.faction !== s.playerFaction && !u.destroyed) s.targetId = id;
  render();
}

async function command(name) {
  const u = active();
  if (!playerTurn() || !u) return;
  if (name === 'cmd-forward' && canStep(u)) step(u);
  if (name === 'cmd-turn-port' && canTurn(u))
    Object.assign(u, { h: (u.h + 315) % 360, turned: u.turned + 1, since: 0 });
  if (name === 'cmd-turn-starboard' && canTurn(u))
    Object.assign(u, { h: (u.h + 45) % 360, turned: u.turned + 1, since: 0 });
  if (name === 'cmd-fire' && weaponsAt(u, ship(s.targetId)).length > 0) {
    s.busy = true;
    await fire(u, ship(s.targetId));
    if (s.screen === 'battle') s.busy = false;
  }
  if (name === 'end-activation') return endActivation();
  render();
}

function el(tag, attrs = {}, text = '') {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'onclick') node.addEventListener('click', v);
    else if (v !== false && v !== undefined) node.setAttribute(k, v === true ? '' : String(v));
  }
  if (text) node.textContent = text;
  return node;
}

function render() {
  const app = document.getElementById('app');
  app.replaceChildren(
    el('h1', { 'data-testid': 'game-title' }, 'Void War Rebellion'),
    el('p', {}, `Seed ${seed}`),
  );
  if (s.screen === 'select') {
    const box = el('section', { 'data-testid': 'faction-select' });
    for (const f of ['imperial', 'traitor']) {
      box.append(
        el(
          'button',
          {
            'data-testid': `faction-${f}`,
            'aria-pressed': chosen === f ? 'true' : 'false',
            onclick: () => {
              chosen = f;
              render();
            },
          },
          f,
        ),
      );
    }
    box.append(
      el(
        'button',
        { 'data-testid': 'start-battle', disabled: !chosen, onclick: () => start() },
        'Start battle',
      ),
    );
    app.append(box);
    return;
  }
  const u = active();
  const mine = playerTurn() && u;
  app.append(
    el('div', { 'data-testid': 'turn-counter' }, `Turn ${s.turn} / 6 - ${s.activeSide ?? ''}`),
  );
  const board = el('div', { id: 'board', 'data-testid': 'board' });
  for (const t of s.ships.filter((x) => !x.destroyed)) {
    const top =
      (s.phase === 'pick' && t.faction === s.playerFaction && !t.activated) ||
      (mine && t.faction !== s.playerFaction);
    const token = el(
      'button',
      {
        class: `ship ${t.faction}${top ? ' top' : ''}`,
        'data-testid': `ship-${t.id}`,
        'data-faction': t.faction,
        'data-destroyed': 'false',
        style: `left:${(t.x / W) * 100}%;top:${(t.y / H) * 100}%`,
        onclick: () => onShip(t.id),
      },
      t.id.split('-')[1],
    );
    board.append(token);
  }
  app.append(board);
  const cmds = [
    ['cmd-forward', mine && canStep(u)],
    ['cmd-turn-port', mine && canTurn(u)],
    ['cmd-turn-starboard', mine && canTurn(u)],
    ['cmd-fire', mine && weaponsAt(u, ship(s.targetId)).length > 0],
    ['end-activation', !!mine],
    ['order-all-ahead-full', false],
    ['order-come-to-new-heading', false],
    ['order-lock-on', false],
    ['order-brace', false],
  ];
  const bar = el('div');
  for (const [id, enabled] of cmds)
    bar.append(
      el(
        'button',
        { 'data-testid': id, disabled: !enabled, onclick: () => command(id) },
        id.replace(/^(cmd|order)-/, ''),
      ),
    );
  app.append(bar);
  const trayEl = el('div', { id: 'tray', 'data-testid': 'dice-tray' });
  for (const v of tray)
    trayEl.append(
      el(
        'span',
        {
          class: 'die',
          'data-testid': 'die',
          'data-value': v,
          'data-rolling': rolling ? 'true' : 'false',
        },
        String(v),
      ),
    );
  app.append(trayEl);
  const log = el('div', { id: 'log', 'data-testid': 'combat-log' });
  for (const line of s.log) log.append(el('div', { 'data-testid': 'log-entry' }, line));
  app.append(log);
  if (s.screen === 'result') {
    const res = el(
      'section',
      { 'data-testid': 'result-screen', 'data-result': s.result },
      `Result: ${s.result}`,
    );
    res.append(
      el(
        'button',
        {
          'data-testid': 'restart',
          onclick: () => {
            s = freshState(null);
            chosen = null;
            tray = [];
            render();
          },
        },
        'Restart',
      ),
    );
    app.append(res);
  }
}

function start() {
  if (!chosen) return;
  rng = makeRng(seed);
  s = freshState(chosen);
  tray = [];
  render();
  void startTurn();
}

render();
