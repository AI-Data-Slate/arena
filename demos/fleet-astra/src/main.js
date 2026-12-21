import "./style.css";
import { icon, mark } from "./icons.js";
import { titleType } from "./lettering.js";
import { portrait } from "./miniatures.js";
import { createChart, duration, MOVE_TIME, FIRE_TIME } from "./chart.js";
import { soundDesk } from "./audio.js";
import { battleCard } from "./postcard.js";
import {
  LIMIT,
  THEATRES,
  FACTIONS,
  FLEET,
  ORDERS,
  COURSES,
  battle,
  ready,
  alive,
  lookup,
  plan,
  chooseAI,
  execute,
  advance,
  zoneCounts,
} from "./rules.js";

const root = document.getElementById("root"),
  dialogs = document.getElementById("dialog-root");
const params = new URLSearchParams(location.search),
  attract = params.get("attract") === "1",
  fixedSeed = params.get("seed");
const desk = soundDesk(attract);
let lastBattle = null;
const ui = {
  zoom: false,
  rollFrame: -1,
  replay: null,
  tape: [],
  theatre: params.get("operation") === "drift" ? 1 : 0,
  screen: "title",
  g: null,
  p: null,
  event: null,
  elapsed: 0,
  watch: false,
  paused: false,
  speed: 1,
  arcs: true,
  dialog: null,
  hover: null,
  chart: null,
  phase: "plan",
  timer: 0,
  stage: -1,
  roundNotice: null,
  noticeTime: 0,
  sequence: 0,
  roundFlash: 0,
  lastTime: 0,
  visualTime: 0,
  focusBack: null,
};
const pad = (n) => String(n).padStart(2, "0");
const theatre = () => THEATRES[ui.theatre];
const sideName = (side) => (side === 0 ? "Meridian" : "Cinder");
const isHuman = () =>
  ui.screen === "battle" && !ui.watch && ui.g.side === 0 && !ui.event;
const canCommand = () => isHuman() && !ui.paused && !ui.dialog;
const state = () => ({
  screen: ui.screen,
  turn: ui.screen === "battle" ? ui.g.round : 0,
  over: ui.screen === "result",
  winner:
    ui.screen === "result"
      ? ui.g.winner === "draw"
        ? "draw"
        : FACTIONS[ui.g.winner]
      : null,
});
window.__arena = Object.freeze({
  version: 1,
  title: "Wake Meridian",
  getState: state,
});

function nav() {
  const brand = `<span class="brand-mark">${mark}</span><strong>Wake Meridian</strong>`;
  return `<header class="mast"><div class="mast-inner">${ui.screen === "title" ? `<div class="brand">${brand}</div>` : `<button class="brand" data-act="home" aria-label="Return to operations">${brand}</button>`}<span class="nav-kind">FLEET COMMAND</span><div class="nav-right"><button class="manual-nav" data-act="manual" title="Field manual (?)">${icon("book", 16)}<span>Field manual</span></button><button class="sound-nav square" data-act="sound" aria-label="${desk.muted ? "Enable sound" : "Mute sound"}" title="${desk.muted ? "Enable sound" : "Mute sound"}">${icon(desk.muted ? "mute" : "sound", 17)}</button></div></div></header>`;
}
function soundButton() {
  const b = root.querySelector("[data-act=sound]");
  if (!b) return;
  b.innerHTML = icon(desk.muted ? "mute" : "sound", 17);
  b.setAttribute("aria-label", desk.muted ? "Enable sound" : "Mute sound");
  b.title = b.getAttribute("aria-label");
}
const vesselImage = (s, cls = "") =>
  `<img class="mini-img ${cls}" src="${portrait(s)}" alt="" draggable="false">`;
const corners =
  '<b class="frame-corner tl"></b><b class="frame-corner tr"></b><b class="frame-corner bl"></b><b class="frame-corner br"></b>';
function home() {
  ui.screen = "title";
  ui.g = null;
  ui.event = null;
  ui.p = null;
  ui.chart = null;
  ui.watch = false;
  ui.paused = false;
  ui.dialog = null;
  dialogs.innerHTML = "";
  root.inert = false;
  document.body.className = "at-home theatre-" + theatre().style;
  root.innerHTML =
    nav() +
    `<main class="home"><section class="cover" aria-label="Wake Meridian"><div class="cover-art"></div>${corners}
    <div class="cover-content"><button class="eyebrow cover-kicker" data-act="theatres" title="Choose operation"><i></i> OPERATION ${theatre().code} <span>/</span> ${theatre().name.toUpperCase()} <b class="down-caret"></b></button>
    <h1 aria-label="Wake Meridian">${titleType}</h1>
    <p>${theatre().description}</p>
    <div class="actions"><button class="primary" data-act="deploy">Deploy fleet ${icon("arrow", 19)}</button><button class="secondary" data-act="watch">${icon("play", 16)} Watch battle</button></div>
    </div><div class="cover-coordinate"><span></span> ${theatre().zone} &nbsp; / &nbsp; ${ui.theatre === 0 ? "04.17" : "07.38"}</div>
  </section>
  <section class="hangar" aria-label="Deployment roster"><div class="roster-heading"><div><span class="section-marker"></span><h2>Deployment roster</h2></div><span class="roster-id">MERIDIAN LINE <b>/</b> 03 VESSELS</span></div>
    <div class="roster">${FLEET.slice(0, 3)
      .map(
        (s, i) =>
          `<button class="vessel-card" data-act="dossier" data-id="${s.id}" aria-label="Inspect ${s.name}, ${s.role}"><span class="draft-grid"></span><span class="card-copy"><small>M–0${i + 1} <em>/</em> ${s.role}</small><strong>${s.name}</strong><span class="card-weapon">${icon(["salvo", "aim", "burn"][i], 13)}${s.weapon}</span></span>${vesselImage(s)}<span class="card-enter">${icon("diagonal", 14)}</span></button>`,
      )
      .join("")}</div>
  </section><footer class="home-foot"><button class="foot-operation" data-act="theatres">${icon("radar", 15)} ${theatre().name} ${icon("chevron", 11)}</button><span class="foot-rule"></span><span>3 vs 3</span><i></i><span>7-round limit</span><i></i><span>Solo vs AI</span></footer></main>`;
  window.scrollTo(0, 0);
}
function currentSeed() {
  if (fixedSeed !== null)
    return ui.sequence === 0 ? fixedSeed : fixedSeed + " / " + ui.sequence;
  const values = new Uint32Array(1);
  window.crypto.getRandomValues(values);
  return values[0].toString(36);
}
function start(watch, fromLoop = false, replay = null) {
  if (!fromLoop) ui.sequence = 0;
  ui.replay = replay;
  ui.tape = [];
  if (replay) ui.theatre = replay.theatre;
  ui.g = battle(replay?.seed ?? currentSeed(), ui.theatre);
  ui.screen = "battle";
  ui.watch = watch;
  ui.paused = false;
  ui.dialog = null;
  ui.p = null;
  ui.event = null;
  ui.elapsed = 0;
  ui.hover = null;
  ui.roundNotice = null;
  ui.noticeTime = 0;
  ui.roundFlash = 0;
  ui.stage = -1;
  ui.timer = 0;
  ui.phase = "plan";
  ui.arcs = true;
  ui.zoom = false;
  ui.lastTime = performance.now();
  document.body.className = "in-battle theatre-" + theatre().style;
  dialogs.innerHTML = "";
  root.inert = false;
  root.innerHTML =
    nav() +
    `<main class="battle-shell"><div class="op-heading"><div class="op-name"><span class="eyebrow"><i></i> OPERATION ${theatre().code}</span><h1>${theatre().name}</h1></div>
    <p class="mission-objective">${ui.theatre === 0 ? "Secure <strong>3 signals</strong> or eliminate the opposing fleet." : "Secure <strong>3 signals</strong> from the drifting relay or destroy the enemy."}</p>
    <div class="round-badge" id="round-badge"></div><div class="transport"><button data-act="pause" id="pause" title="Pause engagement (P)" aria-label="Pause engagement">${icon("pause", 15)}</button><button id="speed" data-act="speed" aria-label="Change playback speed">${ui.speed}×</button></div></div>
  <div class="operations"><section class="table-column" aria-label="Tactical board"><div class="table-frame">
    <div class="board-strip"><span class="strip-title"><i class="live-led"></i>Tactical plot</span><div class="map-legend"><span><i class="pip mer"></i>Meridian</span><span><i class="pip cin"></i>Cinder</span></div>
    <button data-act="arcs" class="arcs-button" id="arcs-button" aria-pressed="true">${icon("radar", 14)} Arcs</button><button data-act="zoom" class="zoom-button" id="zoom-button" aria-pressed="false" title="Magnify chart and drag to pan" aria-label="Magnify chart and drag to pan">${icon("zoom", 14)}</button></div>
    <div class="chart"><canvas id="chart" aria-label="Orbital tactical chart. Select friendly ships, course markers or enemy targets. All commands are also available on the command deck."></canvas>${corners}<div id="chart-note" aria-live="polite"></div><div id="chart-inspect"></div><div id="pause-cover"></div></div>
    <div class="dice-tray" id="dice-tray" aria-live="polite"></div>
    </div><div class="rack-head"><span class="eyebrow">YOUR BATTLEGROUP</span><button class="text-button" data-act="log">${icon("log", 14)} Battle log</button></div>
    <div class="fleet-rack" id="fleet-rack"></div></section>
    <aside class="console" id="console" aria-label="Command deck"></aside>
  </div></main>`;
  ui.chart = createChart(
    document.getElementById("chart"),
    {
      click: boardClick,
      hover: (id) => {
        if (ui.hover !== id) {
          ui.hover = id;
          inspectShip();
        }
      },
    },
    theatre(),
  );
  turn(true);
  window.scrollTo(0, 0);
  if (!fromLoop) desk.play("deploy");
}
function openingPlan(s) {
  const g = ui.g,
    straight = plan(g, s);
  if (straight.shot) return straight;
  const turns = [-1, 1]
    .map((h) => plan(g, s, "salvo", h))
    .filter((p) => p.shot)
    .sort((a, b) => b.shot.average - a.shot.average);
  return turns[0] || straight;
}
function turn(first = false) {
  const g = ui.g;
  ui.event = null;
  ui.elapsed = 0;
  ui.stage = -1;
  ui.phase = "plan";
  ui.hover = null;
  if (ui.replay) {
    const cmd = ui.replay.tape[ui.tape.length];
    ui.p = plan(
      g,
      lookup(g, cmd.ship),
      cmd.order,
      cmd.helm,
      cmd.target,
      cmd.focus,
    );
    ui.timer = first ? 850 : 700;
  } else if (ui.watch || g.side === 1) {
    ui.p = chooseAI(g);
    ui.timer = first ? 1910 : ui.watch ? 1190 : 810;
  } else {
    ui.p = openingPlan(ready(g)[0]);
    ui.timer = 0;
  }
  renderBattle();
}
function commit() {
  if (ui.screen !== "battle" || ui.event || !ui.p || ui.paused || ui.dialog)
    return;
  const recorded = ui.replay?.tape[ui.tape.length];
  ui.event = execute(ui.g, ui.p, recorded?.rolls);
  ui.tape.push({
    ship: ui.p.ship,
    order: ui.p.order,
    helm: ui.p.helm,
    target: ui.p.shot?.target || null,
    focus: ui.p.focus,
    rolls: [...ui.event.rolls],
  });
  ui.elapsed = 0;
  ui.phase = "motion";
  ui.stage = 0;
  ui.hover = null;
  ui.roundNotice = null;
  ui.noticeTime = 0;
  desk.play("drive");
  renderBattle();
}
function scoreLamps(side) {
  const n = ui.g.signals[side];
  return `<span class="signal-lamps" aria-label="${n} of 3 signals">${[0, 1, 2].map((i) => `<i class="${i < n ? "lit" : ""}"></i>`).join("")}</span>`;
}
function bars(n, max, kind) {
  return `<span class="meter ${kind}" role="img" aria-label="${n} of ${max}">${Array.from({ length: max }, (_, i) => `<b class="${i < n ? "lit" : ""}"></b>`).join("")}</span>`;
}
function renderRack() {
  document.getElementById("fleet-rack").innerHTML = ui.g.ships
    .slice(0, 3)
    .map((s) => {
      const sel = ui.p?.ship === s.id,
        status = !alive(s) ? "Lost" : s.spent ? "Committed" : "Ready";
      return `<button class="rack-ship ${sel ? "selected" : ""} ${alive(s) ? "" : "dead"}" data-act="rack" data-id="${s.id}" aria-label="${s.name}, ${s.role}, ${status}">${vesselImage(s)}<span><strong>${s.name}</strong><small class="${status === "Ready" ? "ready" : ""}">${status === "Ready" ? "<i></i>" : ""}${status}</small></span><span class="rack-key">${s.id.at(-1)}</span></button>`;
    })
    .join("");
}
function targetText(p) {
  return p.shot
    ? lookup(ui.g, p.shot.target).name
    : p.order === "burn"
      ? "Weapons offline"
      : "No target in arc";
}
function selectionGroup(name, values, current, active) {
  return `<div class="seg ${name}">${values.map((b) => `<button data-act="${name}" data-id="${b.id}" aria-pressed="${String(b.id) === String(current)}" class="${String(b.id) === String(current) ? "on" : ""}" ${active ? "" : "disabled"} title="${b.title || b.text}">${icon(b.icon, 16)}<span>${b.text}</span></button>`).join("")}</div>`;
}
function renderConsole() {
  const g = ui.g,
    p = ui.p;
  if (!p) return;
  const s = lookup(g, p.ship),
    active = isHuman() && !ui.paused,
    shot = p.shot,
    t = shot ? lookup(g, shot.target) : null,
    e = ui.event;
  const side = s.side === 0 ? "mer" : "cin",
    phaseLabel = ui.replay
      ? "Replay"
      : ui.watch
        ? "Spectator"
        : s.side
          ? "Enemy activation"
          : active
            ? "Your activation"
            : "Your order";
  const chosenOrder = ORDERS[p.order];
  const status = e
    ? ui.elapsed < MOVE_TIME
      ? "Executing course"
      : !e.target
        ? "Course complete"
        : ui.elapsed < FIRE_TIME
          ? "Rolling dice"
          : ui.elapsed < 2090
            ? "Weapons firing"
            : "Salvo resolved"
    : ui.replay
      ? "Replaying order"
      : ui.watch
        ? "Admiral plotting"
        : s.side
          ? "Admiral plotting"
          : "Standing by";
  const rawOdds = shot ? 100 * (1 - (1 - shot.chance) ** shot.dice) : 0;
  const oddsLabel = rawOdds >= 99.5 ? ">99%" : Math.round(rawOdds) + "%";
  const sub =
    e && ui.stage >= 3 && t
      ? e.destroyed
        ? "Target destroyed"
        : e.damage
          ? `${e.hits} hit${e.hits === 1 ? "" : "s"} · ${e.damage} damage`
          : "All shots missed"
      : t
        ? `${shot.weapon} · ${Math.round(shot.distance)} km`
        : "Move to reposition";
  const counts = zoneCounts(g),
    orbit =
      counts[0] === counts[1]
        ? counts[0]
          ? "Contested orbit"
          : "Relay neutral"
        : counts[0] > counts[1]
          ? "Meridian leads"
          : "Cinder leads";
  const shotNote = shot
    ? [
        shot.sheltered ? "Shoal cover +1" : null,
        shot.raking ? "Stern +1 die" : null,
        shot.torp ? "2 damage / hit" : null,
        shot.lance ? "Ignores cover" : null,
        s.side === 1 && shot.close ? "Close +1 die" : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const targetControl =
    active && p.shots.length > 1
      ? `<select id="target-select" aria-label="Choose target">${p.shots.map((a) => `<option value="${a.target}" ${a.target === shot?.target ? "selected" : ""}>${lookup(g, a.target).name}</option>`).join("")}</select>`
      : `<strong>${targetText(p)}</strong>`;
  document.getElementById("console").innerHTML =
    `<div class="console-cap"><span class="eyebrow"><i></i> COMMAND DECK</span><span class="phase-chip ${side}"><b></b>${phaseLabel}</span></div>
    <div class="console-ship ${side}"><div class="draft-grid"></div><div class="ship-id">${s.id.slice(0, 1)}–${s.id.slice(1)} <b>/</b> ${s.role}</div><h2>${s.name}</h2>${vesselImage(s)}<div class="ship-meters"><div><span>HULL</span>${bars(s.hull, s.hp, "hull")}<small>${s.hull}/${s.hp}</small></div><div><span>SHIELD</span>${bars(s.guard, s.shield, "shield")}<small>${s.guard}/${s.shield}</small></div></div></div>
    <div class="command-body"><div class="command-group"><div class="group-label">Ship order</div>
    ${selectionGroup(
      "order",
      Object.entries(ORDERS).map(([id, o]) => ({
        id,
        text: o.name,
        icon: o.icon,
        title: o.text,
      })),
      p.order,
      active,
    )}
    <p class="order-help">${chosenOrder.text}</p></div>
    <div class="command-group"><div class="group-label">Plot course <span>${p.helm ? (p.helm === 1 ? "+" : "−") + (s.helm + (p.order === "burn" ? 24 : 0)) : 0}° · ${Math.round(p.end.length)} km</span></div>
    ${selectionGroup(
      "helm",
      COURSES.map((text, i) => ({
        id: i - 1,
        text,
        icon: ["port", "ahead", "starboard"][i],
      })),
      p.helm,
      active,
    )}</div>
    <div class="solution-box ${t ? "" : "no-target"}"><span class="solution-icon">${icon("aim", 22)}</span><div><small>${t ? "FIRE SOLUTION" : p.order === "burn" ? "ENGINES PRIORITISED" : "FIRE SOLUTION"}</small>${targetControl}<p>${sub}</p></div>${t && !e ? `<div class="target-chance" title="Chance of at least one hit"><b>${oddsLabel}</b><small>HIT CHANCE</small></div>` : ""}</div>
    ${shotNote ? `<div class="shot-note">${shotNote}</div>` : ""}
    <button class="focus-btn ${p.focus ? "on" : ""}" data-act="focus" aria-pressed="${p.focus}" ${!active || !g.focus[s.side] || !t ? "disabled" : ""}><span class="toggle-rail"><i></i></span><span>Fleet focus <b>+2 dice</b></span><small>${g.focus[s.side] ? "1 / RD" : "SPENT"}</small></button>
    ${active ? `<button class="primary commit" data-act="commit"><span>${p.shot ? "Commit order" : "Commit move"}</span>${icon("arrow", 18)}</button>` : `<div class="status-order ${side}"><i class="live-led"></i>${ui.paused ? "Engagement paused" : status}</div>`}
    </div><div class="signal-box"><div class="group-label">${icon("signal", 14)} Relay signals <span>FIRST TO 3</span></div>
    <div class="signal-sides"><div class="mer"><strong>Meridian</strong>${scoreLamps(0)}</div><div class="cin"><strong>Cinder</strong>${scoreLamps(1)}</div></div><p class="orbit-count">${icon("radar", 12)} ${orbit}<span>${counts[0]} – ${counts[1]} IN ORBIT</span></p></div>
    ${ui.watch && !ui.replay ? `<button class="take-command" data-act="take">${icon("helm", 14)} Take command ${icon("arrow", 14)}</button>` : ""}`;
}
const pipPoints = {
  1: [[12, 12]],
  2: [
    [7, 7],
    [17, 17],
  ],
  3: [
    [7, 7],
    [12, 12],
    [17, 17],
  ],
  4: [
    [7, 7],
    [17, 7],
    [7, 17],
    [17, 17],
  ],
  5: [
    [7, 7],
    [17, 7],
    [12, 12],
    [7, 17],
    [17, 17],
  ],
  6: [
    [7, 6],
    [17, 6],
    [7, 12],
    [17, 12],
    [7, 18],
    [17, 18],
  ],
};
function die(value, style, i) {
  return `<span class="die ${style}" role="img" style="--i:${i}" title="${value}" aria-label="Die ${value}"><svg viewBox="0 0 24 24" aria-hidden="true">${pipPoints[value].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.05"/>`).join("")}</svg></span>`;
}
function renderTray() {
  const p = ui.p,
    e = ui.event,
    shot = p?.shot;
  if (!p) return;
  const rolling = !!e && ui.stage === 1,
    rolled = !!e && ui.stage >= 2;
  const faces = shot
    ? rolled
      ? e.rolls
      : Array.from({ length: shot.dice }, (_, i) =>
          rolling ? 1 + ((i * 3 + ui.g.round) % 6) : shot.need,
        )
    : [];
  const text = shot
    ? rolled
      ? e.destroyed
        ? "Vessel destroyed"
        : e.hits === 0
          ? "Salvo missed"
          : e.critical
            ? "Critical barrage"
            : e.hits === 1
              ? "1 hit confirmed"
              : e.hits + " hits confirmed"
      : rolling
        ? "Dice in flight"
        : shot.weapon === "Torpedoes"
          ? "Torpedo run"
          : shot.weapon === "Lance"
            ? "Lance strike"
            : shot.weapon + " salvo"
    : p.order === "burn"
      ? "Full engine burn"
      : "Repositioning";
  const detail = shot
    ? rolled
      ? `${e.damage} damage · ${e.blocked} absorbed by shield`
      : `${shot.dice}d6 against ${targetText(p)}`
    : p.order === "brace"
      ? "Shields recharge on arrival."
      : "No attack on this course.";
  const odds = shot
    ? `<strong>${shot.need}<b>+</b></strong><span>TO HIT</span>`
    : `<strong>—</strong><span>HOLD FIRE</span>`;
  document.getElementById("dice-tray").innerHTML =
    `<div class="tray-name"><span class="tray-icon">${icon(shot ? "die" : "helm", 23)}</span><div><small>${shot ? (rolled ? "DICE RESULT" : rolling ? "ROLLING" : "DICE FORECAST") : "NAVIGATION"}</small><h3>${text}</h3><p>${detail}</p></div></div>
    <div class="dice-pool ${rolling ? "rolling" : ""}">${faces.map((v, i) => die(v, rolled ? (v >= shot.need ? "hit" : "miss") : "preview", i)).join("")}</div>
    <div class="hit-odds" title="${shot ? Math.round(shot.chance * 100) + "% chance per die" : "Weapons offline"}">${odds}</div>`;
}
function renderBattle() {
  if (ui.screen !== "battle") return;
  const g = ui.g;
  document.getElementById("round-badge").innerHTML =
    `<span>ROUND</span><strong>${pad(g.round)}</strong><small>/ ${pad(LIMIT)}</small>`;
  renderConsole();
  renderTray();
  renderRack();
  updateTransport();
  updateChartNote();
  inspectShip();
}
function updateTransport() {
  const pb = document.getElementById("pause");
  if (!pb) return;
  pb.innerHTML = icon(ui.paused ? "play" : "pause", 15);
  pb.title = ui.paused ? "Resume engagement (P)" : "Pause engagement (P)";
  pb.setAttribute("aria-label", pb.title);
  document.getElementById("speed").textContent = ui.speed + "×";
  const zoom = document.getElementById("zoom-button");
  zoom.setAttribute("aria-pressed", ui.zoom);
  zoom.title = ui.zoom ? "Fit entire chart" : "Magnify chart and drag to pan";
  zoom.setAttribute("aria-label", zoom.title);
  document.querySelector(".chart").classList.toggle("magnified", ui.zoom);
  const arcs = document.getElementById("arcs-button");
  arcs.setAttribute("aria-pressed", ui.arcs);
  arcs.classList.toggle("off", !ui.arcs);
  document.getElementById("pause-cover").innerHTML = ui.paused
    ? `<div class="pause-card"><span class="eyebrow">TACTICAL CLOCK</span><strong>Engagement paused</strong><button class="secondary" data-act="pause">${icon("play", 14)} Resume</button></div>`
    : "";
}
function inspectShip() {
  const box = document.getElementById("chart-inspect");
  if (!box) return;
  const s = ui.hover && lookup(ui.g, ui.hover);
  if (!s || ui.event || !canCommand()) {
    box.innerHTML = "";
    return;
  }
  const p = ui.p,
    sol = p.shots.find((x) => x.target === s.id);
  const note =
    s.side === 0
      ? s.spent
        ? "Already activated"
        : "Ready to command"
      : sol
        ? sol.weapon + " · " + sol.dice + "d6 on " + sol.need + "+"
        : "Outside the plotted arc";
  box.innerHTML = `<b class="${s.side ? "cin" : "mer"}">${s.name}</b><span>${s.hull} hull · ${s.guard} shield</span><small>${note}</small>`;
}
function updateChartNote() {
  const el = document.getElementById("chart-note");
  if (!el) return;
  if (ui.roundNotice) {
    el.innerHTML = `<div class="map-notice">${icon(ui.roundFlash ? "signal" : "helm", 13)} ${ui.roundNotice}</div>`;
  } else if (
    isHuman() &&
    ui.g.round === 1 &&
    ui.g.ships.filter((s) => s.side === 0 && s.spent).length === 0
  ) {
    el.innerHTML = `<div class="map-notice first-hint">${icon("helm", 13)} Pick a ship, plot a course, then commit.</div>`;
  } else el.innerHTML = "";
}
function notifyMap(msg, ms = 2700) {
  ui.roundNotice = msg;
  ui.noticeTime = ms;
  updateChartNote();
}
function changePlan(order, helm, id, focus) {
  if (!canCommand()) return;
  const s = lookup(ui.g, ui.p.ship);
  ui.p = plan(ui.g, s, order, helm, id, focus);
  desk.play("tap");
  renderBattle();
}
function selectShip(id) {
  if (!canCommand()) return;
  const s = lookup(ui.g, id);
  if (s.side !== 0 || !alive(s) || s.spent) return;
  ui.p = openingPlan(s);
  ui.roundNotice = null;
  desk.play("select");
  renderBattle();
}
function boardClick(t) {
  if (!canCommand()) return;
  const p = ui.p,
    s = lookup(ui.g, p.ship);
  if (t.type === "helm") {
    changePlan(p.order, t.id, p.shot?.target, p.focus);
    return;
  }
  const who = lookup(ui.g, t.id);
  if (who.side === 0) {
    if (who.spent) {
      notifyMap(who.name + " has already acted this round.");
      return;
    }
    selectShip(who.id);
    return;
  }
  if (p.shots.some((a) => a.target === who.id)) {
    changePlan(p.order, p.helm, who.id, p.focus);
    return;
  }
  const alternative = [0, -1, 1]
    .map((h) => plan(ui.g, s, p.order, h, who.id, p.focus))
    .find((q) => q.shot?.target === who.id);
  if (alternative) {
    ui.p = alternative;
    desk.play("select");
    renderBattle();
    notifyMap(
      COURSES[alternative.helm + 1] + " course lines up " + who.name + ".",
    );
  } else
    notifyMap(
      p.order === "burn"
        ? "Burn diverts weapon power to the engines."
        : who.name + " is outside your available firing arcs.",
    );
}
function endActivation() {
  const what = advance(ui.g);
  if (what === "result") {
    result();
    return;
  }
  if (what === "round") {
    const side = ui.g.lastSignal;
    ui.roundFlash = 1;
    notifyMap(
      side === null
        ? "Round " + pad(ui.g.round) + " · Relay contested or empty"
        : sideName(side) + " secured a signal · Round " + pad(ui.g.round),
      3000,
    );
    desk.play("round");
  }
  turn();
}
function result() {
  ui.screen = "result";
  ui.event = null;
  ui.p = null;
  ui.chart = null;
  ui.paused = false;
  ui.timer = 5150;
  ui.dialog = null;
  dialogs.innerHTML = "";
  root.inert = false;
  if (!ui.replay)
    lastBattle = { seed: ui.g.seed, theatre: ui.theatre, tape: [...ui.tape] };
  document.body.className = "at-result theatre-" + theatre().style;
  const g = ui.g,
    win = g.winner === 0,
    draw = g.winner === "draw",
    winner = draw ? "Both fleets" : FACTIONS[g.winner];
  const title = draw
    ? "Signal tied"
    : ui.watch
      ? win
        ? "Meridian victory"
        : "Cinder victory"
      : win
        ? "Orbit secured"
        : "Fleet withdrawn";
  const live = [0, 1].map(
    (side) => g.ships.filter((s) => s.side === side && alive(s)).length,
  );
  root.innerHTML =
    nav() +
    `<main class="home result-page"><section class="result-hero"><div class="result-art"></div>${corners}<div class="result-content"><span class="eyebrow"><i></i> AFTER-ACTION REPORT</span><span class="outcome-insignia">${win ? mark : icon(draw ? "signal" : "flag", 46)}</span><h1>${title}</h1><h3>${draw ? "Neither fleet holds the relay." : winner + " holds " + theatre().name + "."}</h3><p>${g.reason}</p><div class="actions"><button class="primary" data-act="rematch">Play again ${icon("arrow")}</button><button class="secondary" data-act="replay">${icon("play", 15)} Replay battle</button></div></div></section>
  <section class="report"><div class="roster-heading"><div><span class="section-marker"></span><h2>Engagement record</h2></div><span class="roster-id">ROUND ${pad(g.round)} / ${pad(LIMIT)}</span></div>
  <div class="report-table"><div></div><strong class="mer">Meridian Line</strong><strong class="cin">Cinder Compact</strong>${[
    ["Relay signals", g.signals],
    ["Ships remaining", live],
    ["Dice hits", g.stats.map((i) => i.hits + " / " + i.shots)],
    ["Damage dealt", g.stats.map((i) => i.damage)],
  ]
    .map(
      ([label, values]) =>
        `<span>${label}</span><b>${values[0]}</b><b>${values[1]}</b>`,
    )
    .join(
      "",
    )}</div><div class="report-actions"><button class="text-button" data-act="log">${icon("log", 15)} Battle log</button><button class="secondary" data-act="card">${icon("save", 15)} Save battle card</button><button class="secondary" data-act="next-operation">Next operation ${icon("arrow", 15)}</button></div></section></main>`;
  desk.play(win ? "victory" : "loss");
  window.scrollTo(0, 0);
}
function clockStep(now, draw = true) {
  const dt = Math.min(1200, Math.max(0, now - (ui.lastTime || now)));
  ui.lastTime = now;
  if (ui.screen === "battle") {
    const running = !ui.paused && !ui.dialog;
    if (running) ui.visualTime += dt;
    if (running) {
      const delta = dt * ui.speed;
      if (ui.noticeTime > 0) {
        ui.noticeTime -= dt;
        if (ui.noticeTime <= 0) {
          ui.roundNotice = null;
          ui.roundFlash = 0;
          updateChartNote();
        }
      }
      if (ui.event) {
        const old = ui.elapsed;
        ui.elapsed += delta;
        const e = ui.event;
        if (e.target) {
          const stage =
            ui.elapsed < MOVE_TIME
              ? 0
              : ui.elapsed < FIRE_TIME
                ? 1
                : ui.elapsed < 2110
                  ? 2
                  : 3;
          if (ui.stage !== stage) {
            ui.stage = stage;
            if (stage === 1) {
              ui.rollFrame = -1;
              desk.play("dice");
            }
            renderConsole();
            renderTray();
          }
          if (stage === 1) {
            const tick = Math.floor((ui.elapsed - MOVE_TIME) / 78);
            if (tick !== ui.rollFrame) {
              ui.rollFrame = tick;
              document
                .querySelectorAll(".rolling .die svg")
                .forEach((face, i) => {
                  const value =
                    1 + ((tick * 5 + i * 3 + e.round + i * tick) % 6);
                  face.innerHTML = pipPoints[value]
                    .map(
                      ([x, y]) =>
                        '<circle cx="' + x + '" cy="' + y + '" r="2.05"/>',
                    )
                    .join("");
                });
            }
          }
          for (let i = 0; i < e.rolls.length; i++) {
            const time =
              FIRE_TIME +
              i * Math.min(105, 565 / Math.max(1, e.rolls.length - 1));
            if (old < time && ui.elapsed >= time && i % 2 === 0)
              desk.play(
                e.shot.lance ? "lance" : e.shot.torp ? "torpedo" : "guns",
              );
          }
          if (old < 1870 && ui.elapsed >= 1870 && e.hits)
            desk.play(e.blocked ? "shield" : "impact");
          if (old < 2130 && ui.elapsed >= 2130 && e.destroyed)
            desk.play("lost");
        }
        if (ui.elapsed >= duration(e)) endActivation();
      } else if (ui.watch || ui.g.side === 1) {
        ui.timer -= delta;
        if (ui.timer <= 0) commit();
      }
    }
    if (draw && ui.screen === "battle")
      ui.chart.draw(
        {
          g: ui.g,
          p: ui.p,
          event: ui.event,
          elapsed: ui.elapsed,
          arcs: ui.arcs,
          zoom: ui.zoom,
          observe: ui.watch,
          interactive: canCommand(),
          hover: ui.hover,
        },
        ui.visualTime,
      );
  } else if (ui.screen === "result" && ui.watch && !ui.replay && !ui.dialog) {
    ui.timer -= dt;
    if (ui.timer <= 0) {
      ui.sequence++;
      ui.theatre = (ui.theatre + 1) % THEATRES.length;
      start(true, true);
    }
  }
}
function frame(now) {
  clockStep(now);
  requestAnimationFrame(frame);
}
// Keep the admirals on the tactical clock when a hidden tab suspends visual frames.
setInterval(() => {
  const now = performance.now();
  if (ui.screen !== "title" && now - ui.lastTime > 400) clockStep(now, false);
}, 250);
async function saveCard() {
  const trigger = root.querySelector('[data-act="card"]'),
    g = ui.g;
  if (!trigger || !g) return;
  trigger.disabled = true;
  trigger.textContent = "Preparing card…";
  try {
    const card = await battleCard(g);
    if (ui.screen !== "result" || ui.g !== g) return;
    const png = card.toDataURL("image/png");
    ui.focusBack = trigger;
    ui.dialog = "postcard";
    root.inert = true;
    dialogs.innerHTML = `<div class="scrim"><section class="modal postcard" role="dialog" aria-modal="true" aria-labelledby="dialog-title">${dialogHead("AFTER-ACTION RECORD", "Battle card")}<img alt="Illustrated battle report for ${theatre().name}" src="${png}"><div class="dialog-foot"><span class="keys">PNG · 1200 × 750</span><a class="primary" download="wake-meridian-${theatre().style}.png" href="${png}">${icon("save", 16)} Download card</a></div></section></div>`;
    dialogs.querySelector(".close").focus({ preventScroll: true });
  } catch {
    trigger.textContent = "Retry battle card";
  } finally {
    trigger.disabled = false;
    if (trigger.textContent === "Preparing card…")
      trigger.innerHTML = icon("save", 15) + " Save battle card";
  }
}
function dialogHead(kicker, title) {
  return `<div class="dialog-title"><div><span class="eyebrow"><i></i>${kicker}</span><h2 id="dialog-title">${title}</h2></div><button class="close square" data-act="close" aria-label="Close dialog">${icon("cross")}</button></div>`;
}
function openDialog(type, id) {
  if (!ui.dialog) ui.focusBack = document.activeElement;
  ui.dialog = type;
  root.inert = true;
  let content = "";
  if (type === "manual") {
    content =
      dialogHead("COMMAND REFERENCE", "Field manual") +
      `<div class="manual-intro"><span class="manual-symbol">${icon("signal", 26)}</span><p><strong>Win the relay.</strong> The fleet with more ships inside the relay ring at round end gains one signal. Take three signals or destroy all enemies.${ui.theatre ? " The marked waypoint shows the next relay orbit." : ""}</p></div>
    <div class="manual-grid">
    <article><span class="rule-icon">${icon("helm", 22)}</span><h3>Plot a course</h3><p>Fleets alternate ships. Each ship acts once a round. Select a ready vessel and choose Port, Ahead or Starboard. The ghost marks its final heading.</p></article>
    <article><span class="rule-icon">${icon("brace", 22)}</span><h3>Give an order</h3><p><b>Salvo</b> moves and fires. <b>Brace</b> slows, restores two shield and rolls one fewer die. <b>Burn</b> sails farther and turns harder with guns offline.</p></article>
    <article><span class="rule-icon">${icon("aim", 22)}</span><h3>Find your arc</h3><p>Click an enemy or use the target selector. Cruisers favour their sides, lances and double-damage torpedoes their bows. Stern shots add one die. Cinder adds another at close range.</p></article>
    <article><span class="rule-icon">${icon("die", 22)}</span><h3>Read the dice</h3><p>Roll at least the shown face to hit. Within 180 km hit on 3+, within 300 on 4+, farther out on 5+. Shoals raise it by one unless struck by a lance. Two sixes add one damage.</p></article>
    </div><div class="manual-focus">${icon("focus", 18)}<p><b>Fleet focus</b> adds two dice to one attack per round. Shields absorb damage before hull. After seven rounds, signal then surviving hull breaks a tie.</p></div>
    <div class="dialog-foot"><span class="keys">1–3 ship · A / S / D course · Enter commit</span><button class="primary" data-act="close">Got it ${icon("check", 16)}</button></div>`;
  } else if (type === "dossier") {
    const s = (ui.g?.ships || FLEET).find((x) => x.id === id) || FLEET[0];
    content =
      dialogHead("VESSEL DOSSIER  /  " + s.id, s.name) +
      `<div class="dossier-plate"><div class="draft-grid"></div>${vesselImage(s)}<span>${s.role}</span>${corners}</div><h3 class="dossier-weapon">${s.weapon}</h3><p class="dossier-text">${s.blurb}</p>
    <div class="dossier-stats">${[
      ["Hull", s.hp],
      ["Shield", s.shield],
      ["Cruise", s.speed + " km"],
      ["Helm", "±" + s.helm + "°"],
    ]
      .map(([n, v]) => `<div><small>${n}</small><strong>${v}</strong></div>`)
      .join("")}</div>
    <div class="dossier-ranges"><span>Prow battery <b>${s.bow}d6 · ${s.bowRange} km</b></span><span>Broadside <b>${s.beam}d6 · ${s.beamRange} km</b></span></div>
    <div class="dialog-foot"><span class="keys">${FACTIONS[s.side]}</span><button class="primary" data-act="close">Return ${icon("arrow", 16)}</button></div>`;
  } else if (type === "theatres") {
    content =
      dialogHead("TACTICAL THEATRES", "Choose operation") +
      `<div class="theatre-list">${THEATRES.map((op, i) => `<button class="theatre-choice ${op.style} ${ui.theatre === i ? "chosen" : ""}" data-act="select-theatre" data-id="${i}"><span class="op-thumb"></span><span><small>OPERATION ${op.code} · ${i ? "DRIFTING RELAY" : "FIXED RELAY"}</small><strong>${op.name}</strong><em>${op.briefing}</em></span>${icon(ui.theatre === i ? "check" : "chevron", 16)}</button>`).join("")}</div>`;
  } else if (type === "log") {
    const rows = ui.g.log.length
      ? ui.g.log
          .map(
            (l) =>
              `<li><small>R${pad(l.round)}</small><i class="pip ${l.side === 0 ? "mer" : "cin"}"></i><div><span>${l.message}</span>${l.rolls?.length ? `<div class="log-roll">${l.rolls.map((v, i) => die(v, v >= l.need ? "hit" : "miss", i)).join("")}<small>${l.need}+ · ${l.blocked} shield / ${l.hull} hull${l.critical ? " · breach" : ""}</small></div>` : ""}</div></li>`,
          )
          .join("")
      : "<li><span>Fleet deployed. Awaiting the first order.</span></li>";
    content =
      dialogHead(theatre().name.toUpperCase(), "Battle log") +
      `<ul class="log-list">${rows}</ul><div class="dialog-foot"><span class="keys">Most recent first</span><button class="primary" data-act="close">Return to chart</button></div>`;
  } else {
    content =
      dialogHead("COMMAND DECK", "Leave engagement?") +
      `<p class="leave-text">Returning to operations will end this battle.</p><div class="dialog-foot"><button class="secondary" data-act="leave">Leave battle</button><button class="primary" data-act="close">Resume</button></div>`;
  }
  dialogs.innerHTML = `<div class="scrim"><section class="modal ${type}" role="dialog" aria-modal="true" aria-labelledby="dialog-title">${content}</section></div>`;
  dialogs.querySelector(".close")?.focus({ preventScroll: true });
}
function closeDialog() {
  ui.dialog = null;
  dialogs.innerHTML = "";
  root.inert = false;
  if (ui.focusBack?.isConnected) ui.focusBack.focus({ preventScroll: true });
  ui.focusBack = null;
}
function pause() {
  if (ui.screen !== "battle" || ui.dialog) return;
  ui.paused = !ui.paused;
  desk.play("tap");
  renderBattle();
}
function handleAction(act, id) {
  if (act === "sound") {
    desk.toggle();
    soundButton();
    return;
  }
  if (act === "select-theatre" && ui.dialog === "theatres") {
    ui.theatre = Number(id) === 1 ? 1 : 0;
    closeDialog();
    desk.play("select");
    home();
    return;
  }
  if (act === "close") {
    closeDialog();
    desk.play("tap");
    return;
  }
  if (act === "leave") {
    closeDialog();
    home();
    return;
  }
  if (ui.dialog) return;
  if (
    act === "manual" ||
    act === "log" ||
    act === "dossier" ||
    act === "theatres"
  ) {
    desk.play("tap");
    openDialog(act, id);
    return;
  }
  if (act === "deploy" || act === "watch" || act === "rematch") {
    desk.unlock();
    start(act === "watch");
    return;
  }
  if (act === "replay" && ui.screen === "result" && lastBattle) {
    desk.unlock();
    start(true, false, lastBattle);
    return;
  }
  if (act === "card" && ui.screen === "result") {
    saveCard();
    return;
  }
  if (act === "next-operation") {
    ui.theatre = (ui.theatre + 1) % THEATRES.length;
    home();
    return;
  }
  if (act === "home") {
    if (ui.screen === "battle") openDialog("leave");
    else home();
    return;
  }
  if (ui.screen !== "battle") return;
  if (act === "pause") {
    pause();
    return;
  }
  if (act === "speed") {
    ui.speed = ui.speed === 1 ? 2 : 1;
    desk.play("tap");
    updateTransport();
    return;
  }
  if (act === "zoom") {
    ui.zoom = !ui.zoom;
    desk.play("tap");
    updateTransport();
    if (ui.zoom) notifyMap("Drag the magnified chart to pan.", 1800);
    return;
  }
  if (act === "arcs") {
    ui.arcs = !ui.arcs;
    desk.play("tap");
    updateTransport();
    return;
  }
  if (act === "take") {
    ui.watch = false;
    ui.paused = false;
    desk.unlock();
    if (!ui.event && ui.g.side === 0) turn();
    else renderBattle();
    return;
  }
  if (act === "rack") {
    const s = lookup(ui.g, id);
    if (canCommand() && alive(s) && !s.spent) selectShip(id);
    else openDialog("dossier", id);
    return;
  }
  if (!canCommand()) return;
  const p = ui.p;
  if (act === "commit") {
    commit();
    return;
  }
  if (act === "order") changePlan(id, p.helm, p.shot?.target, p.focus);
  if (act === "helm") changePlan(p.order, Number(id), p.shot?.target, p.focus);
  if (act === "focus" && p.shot && ui.g.focus[0])
    changePlan(p.order, p.helm, p.shot.target, !p.focus);
}
document.addEventListener("click", (ev) => {
  const button = ev.target.closest?.("[data-act]");
  if (button && !button.disabled) {
    handleAction(button.dataset.act, button.dataset.id);
    return;
  }
  if (ev.target.classList?.contains("scrim")) closeDialog();
});
document.addEventListener("change", (ev) => {
  if (ev.target.id === "target-select" && canCommand())
    changePlan(ui.p.order, ui.p.helm, ev.target.value, ui.p.focus);
});
document.addEventListener("keydown", (ev) => {
  if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
  const k = ev.key.toLowerCase();
  if (ui.dialog) {
    if (k === "escape") {
      ev.preventDefault();
      closeDialog();
    } else if (k === "tab") {
      const nodes = [
        ...dialogs.querySelectorAll(
          'button:not(:disabled),select,a[href],[tabindex="0"]',
        ),
      ];
      if (ev.shiftKey && document.activeElement === nodes[0]) {
        ev.preventDefault();
        nodes.at(-1)?.focus();
      } else if (!ev.shiftKey && document.activeElement === nodes.at(-1)) {
        ev.preventDefault();
        nodes[0]?.focus();
      }
    }
    return;
  }
  if (ev.target.tagName === "SELECT") return;
  if (k === "?") {
    ev.preventDefault();
    openDialog("manual");
    return;
  }
  if (k === "m") {
    handleAction("sound");
    return;
  }
  if (ui.screen !== "battle") return;
  if (k === "p" || k === "escape") {
    ev.preventDefault();
    pause();
    return;
  }
  if (!canCommand()) return;
  if (
    k === "enter" &&
    !document.activeElement?.matches("button,select,a[href]")
  ) {
    ev.preventDefault();
    commit();
    return;
  }
  if (["1", "2", "3"].includes(k)) selectShip("M0" + k);
  if (["a", "s", "d"].includes(k))
    handleAction("helm", String(["a", "s", "d"].indexOf(k) - 1));
  if (k === "f") handleAction("focus");
});
if (attract) start(true);
else home();
requestAnimationFrame(frame);
