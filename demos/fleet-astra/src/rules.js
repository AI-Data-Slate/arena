export const W = 980,
  H = 590,
  GOAL = 3,
  LIMIT = 7;
export const RELAY = { x: 491, y: 291, radius: 112 };
export const SHOALS = [
  { x: 350, y: 133, rx: 74, ry: 48 },
  { x: 647, y: 460, rx: 83, ry: 50 },
];
export const FACTIONS = ["Meridian Line", "Cinder Compact"];
export const THEATRES = [
  {
    name: "Cinder Relay",
    code: "01",
    zone: "CINDER ORBIT",
    station: "CINDER RELAY",
    style: "cinder",
    route: [RELAY],
    shoals: SHOALS,
    description:
      "Outmanoeuvre the Cinder Compact in a tabletop dice duel for control of the relay.",
    briefing:
      "A fixed relay between two asteroid shoals. Win the central orbit and hold it through the end of each round.",
  },
  {
    name: "Glasswake Drift",
    code: "02",
    zone: "GLASSWAKE RINGS",
    station: "DRIFT RELAY",
    style: "drift",
    route: [
      [464, 200],
      [554, 248],
      [604, 342],
      [505, 410],
      [390, 355],
      [378, 247],
    ].map(([x, y]) => ({ x, y, radius: 106 })),
    shoals: [
      { x: 347, y: 278, rx: 57, ry: 77 },
      { x: 649, y: 166, rx: 77, ry: 40 },
      { x: 705, y: 464, rx: 51, ry: 34 },
    ],
    description:
      "Chase a drifting relay through the frozen rings. Read its next orbit and get your fleet there first.",
    briefing:
      "The relay drifts to the marked waypoint after each round scores. Anticipate its orbit or bring the enemy fleet to battle.",
    deployment: [
      [281, 345, -62],
      [245, 177, -7],
      [320, 457, -51],
      [698, 306, 137],
      [668, 402, 176],
      [628, 104, 139],
    ],
  },
];
export const nextRelay = (g) =>
  g.theatre.route[g.round % g.theatre.route.length];

export const ORDERS = {
  salvo: {
    name: "Salvo",
    icon: "salvo",
    text: "Cruise and fire a full battery.",
  },
  brace: {
    name: "Brace",
    icon: "brace",
    text: "Slow down. Restore 2 shield and fire one fewer die.",
  },
  burn: {
    name: "Burn",
    icon: "burn",
    text: "Fly farther and turn harder. Weapons offline.",
  },
};
export const COURSES = ["Port", "Ahead", "Starboard"];
export const FLEET = [
  {
    id: "M01",
    name: "Sundog",
    role: "Line cruiser",
    type: "cruiser",
    side: 0,
    hp: 9,
    shield: 4,
    speed: 78,
    helm: 48,
    bow: 2,
    beam: 5,
    bowRange: 420,
    beamRange: 386,
    x: 263,
    y: 327,
    angle: -53,
    weapon: "Broadside battery",
    blurb:
      "Five guns along each flank. Turn across a target to bring the full battery to bear.",
  },
  {
    id: "M02",
    name: "Needlewake",
    role: "Lance frigate",
    type: "frigate",
    side: 0,
    hp: 6,
    shield: 3,
    speed: 94,
    helm: 57,
    bow: 4,
    beam: 2,
    bowRange: 492,
    beamRange: 338,
    x: 219,
    y: 165,
    angle: 9,
    weapon: "Glass lance",
    blurb:
      "A long-range prow lance cuts through asteroid cover. Keep the nose on target.",
  },
  {
    id: "M03",
    name: "Kitefin",
    role: "Torpedo cutter",
    type: "cutter",
    side: 0,
    hp: 4,
    shield: 3,
    speed: 116,
    helm: 69,
    bow: 2,
    beam: 2,
    bowRange: 370,
    beamRange: 298,
    x: 308,
    y: 451,
    angle: -30,
    weapon: "Twin torpedoes",
    blurb: "Fast on the helm. Each torpedo hit from its bow deals two damage.",
  },
  {
    id: "C01",
    name: "Kilnward",
    role: "Siege cruiser",
    type: "cruiser",
    side: 1,
    hp: 10,
    shield: 2,
    speed: 74,
    helm: 46,
    bow: 2,
    beam: 5,
    bowRange: 418,
    beamRange: 382,
    x: 724,
    y: 242,
    angle: 134,
    weapon: "Cinder battery",
    blurb: "A heavy flanking battery built around a reinforced spine.",
  },
  {
    id: "C02",
    name: "Flintjaw",
    role: "Lance frigate",
    type: "frigate",
    side: 1,
    hp: 6,
    shield: 1,
    speed: 96,
    helm: 57,
    bow: 4,
    beam: 2,
    bowRange: 476,
    beamRange: 336,
    x: 644,
    y: 376,
    angle: 169,
    weapon: "Furnace lance",
    blurb: "A shield-splitting prow lance with a long reach.",
  },
  {
    id: "C03",
    name: "Redskein",
    role: "Torpedo cutter",
    type: "cutter",
    side: 1,
    hp: 4,
    shield: 1,
    speed: 118,
    helm: 70,
    bow: 2,
    beam: 2,
    bowRange: 365,
    beamRange: 296,
    x: 614,
    y: 126,
    angle: 151,
    weapon: "Ash torpedoes",
    blurb: "A quick red-hulled raider carrying a paired torpedo rack.",
  },
];
export function seeded(seed) {
  let value = 2166136261;
  for (const letter of String(seed))
    value = Math.imul(value ^ letter.charCodeAt(0), 16777619);
  return () => {
    value += 0x6d2b79f5;
    let n = Math.imul(value ^ (value >>> 15), 1 | value);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}
export const rad = (a) => (a * Math.PI) / 180;
export const norm = (a) => ((((a + 540) % 360) + 360) % 360) - 180;
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const alive = (s) => s.hull > 0;
export const inRelay = (s, g) => dist(s, g.relay) <= g.relay.radius;
export const inCover = (s, g) =>
  g.theatre.shoals.some(
    (f) => ((s.x - f.x) / f.rx) ** 2 + ((s.y - f.y) / f.ry) ** 2 <= 1,
  );
export const ready = (g, side = g.side) =>
  g.ships.filter((s) => alive(s) && s.side === side && !s.spent);
export const lookup = (g, id) => g.ships.find((s) => s.id === id);
export function battle(seed, theatreIndex = 0) {
  const theatre = THEATRES[theatreIndex] || THEATRES[0];
  return {
    seed,
    theatre,
    relay: theatre.route[0],
    random: seeded(seed),
    round: 1,
    side: 0,
    first: 0,
    signals: [0, 0],
    focus: [true, true],
    ships: FLEET.map((s, i) => {
      const [x, y, angle] = theatre.deployment?.[i] || [s.x, s.y, s.angle];
      return {
        ...s,
        x,
        y,
        angle,
        hull: s.hp,
        guard: s.shield,
        momentum: s.speed,
        spent: false,
      };
    }),
    stats: [
      { shots: 0, hits: 0, damage: 0, kills: 0 },
      { shots: 0, hits: 0, damage: 0, kills: 0 },
    ],
    log: [],
    winner: null,
    reason: "",
    last: null,
    lastSignal: null,
  };
}
export function course(g, ship, order = "salvo", helm = 0) {
  const turn = ship.helm + (order === "burn" ? 24 : 0);
  let angle = norm(ship.angle + turn * helm);
  const desired = ship.speed * { salvo: 1, brace: 0.38, burn: 1.68 }[order];
  const length = clamp(
    desired,
    ship.momentum - ship.speed * 0.73,
    ship.momentum + ship.speed * 0.73,
  );
  const bend = length * 0.32;
  const cx = ship.x + Math.cos(rad(ship.angle)) * bend;
  const cy = ship.y + Math.sin(rad(ship.angle)) * bend;
  let x = cx + Math.cos(rad(angle)) * (length - bend);
  let y = cy + Math.sin(rad(angle)) * (length - bend);
  if (x < 49 || x > W - 49) {
    x = clamp(x, 49, W - 49);
    angle = norm(180 - angle);
  }
  if (y < 49 || y > H - 62) {
    y = clamp(y, 49, H - 62);
    angle = norm(-angle);
  }
  const obstacles = [
    { ...g.relay, gap: 37 },
    ...g.ships
      .filter((s) => s !== ship && alive(s))
      .map((s) => ({ ...s, gap: 51 })),
  ];
  for (let pass = 0; pass < 2; pass++) {
    for (const o of obstacles) {
      const dx = x - o.x,
        dy = y - o.y,
        d = Math.hypot(dx, dy);
      if (d < o.gap) {
        const dir = d > 0.01 ? Math.atan2(dy, dx) : rad(ship.angle + 90);
        x = clamp(o.x + Math.cos(dir) * o.gap, 47, W - 47);
        y = clamp(o.y + Math.sin(dir) * o.gap, 47, H - 58);
      }
    }
  }
  return { x, y, angle, cx, cy, length, order, helm };
}
export function solution(g, ship, pos, target, useFocus = false) {
  if (
    !target ||
    !alive(target) ||
    target.side === ship.side ||
    pos.order === "burn"
  )
    return null;
  const distance = dist(pos, target);
  const bearing =
    (Math.atan2(target.y - pos.y, target.x - pos.x) * 180) / Math.PI;
  const off = Math.abs(norm(bearing - pos.angle));
  if (off > 143) return null;
  const fore = off <= 39,
    range = fore ? ship.bowRange : ship.beamRange;
  if (distance > range) return null;
  const lance = fore && ship.type === "frigate",
    torp = fore && ship.type === "cutter";
  const raking = Math.abs(norm(bearing + 180 - target.angle)) > 134;
  const close = distance <= 180,
    sheltered = inCover(target, g) && !lance;
  const need = clamp(
    (close ? 3 : distance <= 300 ? 4 : 5) + (sheltered ? 1 : 0),
    2,
    6,
  );
  const dice =
    Math.max(
      1,
      (fore ? ship.bow : ship.beam) +
        (raking ? 1 : 0) +
        (ship.side === 1 && close ? 1 : 0) -
        (pos.order === "brace" ? 1 : 0),
    ) + (useFocus && g.focus[ship.side] ? 2 : 0);
  const power = torp ? 2 : 1,
    chance = (7 - need) / 6;
  const weapon = lance
    ? "Lance"
    : torp
      ? "Torpedoes"
      : fore
        ? "Prow guns"
        : "Broadside";
  return {
    target: target.id,
    distance,
    need,
    dice,
    power,
    chance,
    average: dice * chance * power,
    probability: Math.round((1 - (1 - chance) ** dice) * 100),
    fore,
    lance,
    torp,
    raking,
    sheltered,
    close,
    weapon,
  };
}
export function targets(g, ship, pos, focus = false) {
  return g.ships
    .map((t) => solution(g, ship, pos, t, focus))
    .filter(Boolean)
    .sort((a, b) => targetValue(g, b) - targetValue(g, a));
}
function targetValue(g, shot) {
  const t = lookup(g, shot.target);
  return (
    shot.average +
    (shot.average / (t.hull + t.guard)) * 2.7 +
    (inRelay(t, g) ? 0.4 : 0)
  );
}
export function plan(
  g,
  ship,
  order = "salvo",
  helm = 0,
  id = null,
  focus = false,
) {
  const end = course(g, ship, order, helm),
    shots = targets(g, ship, end, focus);
  const shot = shots.find((a) => a.target === id) || shots[0] || null;
  return {
    ship: ship.id,
    order,
    helm,
    end,
    shots,
    shot,
    focus: !!(focus && shot && g.focus[ship.side]),
  };
}
export function chooseAI(g) {
  let best = null,
    high = -Infinity;
  const enemies = g.ships.filter((t) => t.side !== g.side && alive(t));
  for (const ship of ready(g)) {
    for (const order of Object.keys(ORDERS))
      for (const helm of [-1, 0, 1]) {
        const option = plan(g, ship, order, helm),
          p = option.end,
          shot = option.shot;
        const missing = ship.shield - ship.guard;
        let value = shot ? targetValue(g, shot) : 0;
        const near = dist(p, g.relay);
        value +=
          (dist(ship, g.relay) - near) / 115 +
          (inRelay(p, g) ? 2.75 : 0) -
          Math.max(0, near - 145) / 240;
        if (order === "brace") value += Math.min(2, missing) * 1.1 - 0.22;
        if (order === "burn") value -= 0.24;
        if (inCover(p, g)) value += 0.35;
        if (g.theatre.route.length > 1)
          value += (dist(ship, nextRelay(g)) - dist(p, nextRelay(g))) / 255;
        let danger = 0;
        for (const t of enemies) {
          const threat = solution(
            g,
            t,
            { ...t, order: "salvo" },
            { ...ship, ...p },
            false,
          );
          if (threat) danger += threat.average * (t.spent ? 0.45 : 1);
        }
        value -= danger * (ship.hull < 4 ? 0.2 : 0.11);
        if (p.x < 80 || p.y < 73 || p.x > W - 80 || p.y > H - 84) value -= 0.55;
        value += g.random() * 0.85;
        if (value > high) {
          best = option;
          high = value;
        }
      }
  }
  if (best?.shot && g.focus[g.side]) {
    const shot = best.shot;
    if (
      shot.power === 2 ||
      shot.need <= 4 ||
      ready(g).length === 1 ||
      g.random() < 0.38
    ) {
      best = plan(
        g,
        lookup(g, best.ship),
        best.order,
        best.helm,
        shot.target,
        true,
      );
    }
  }
  return best;
}
export function execute(g, p, recordedRolls = null) {
  const ship = lookup(g, p.ship),
    target = p.shot ? lookup(g, p.shot.target) : null;
  const before = { x: ship.x, y: ship.y, angle: ship.angle, guard: ship.guard };
  const previous = target ? { hull: target.hull, guard: target.guard } : null;
  Object.assign(ship, {
    x: p.end.x,
    y: p.end.y,
    angle: p.end.angle,
    momentum: p.end.length,
    spent: true,
  });
  if (p.order === "brace") ship.guard = Math.min(ship.shield, ship.guard + 2);
  const recovered = ship.guard - before.guard;
  if (p.focus && target) g.focus[ship.side] = false;
  const rolls = target
    ? recordedRolls
      ? [...recordedRolls]
      : Array.from(
          { length: p.shot.dice },
          () => 1 + Math.floor(g.random() * 6),
        )
    : [];
  const hits = target ? rolls.filter((v) => v >= p.shot.need).length : 0;
  const critical = rolls.filter((v) => v === 6).length >= 2;
  const damage = target ? hits * p.shot.power + Number(critical) : 0;
  const blocked = target ? Math.min(damage, target.guard) : 0;
  if (target) {
    target.guard -= blocked;
    target.hull = Math.max(0, target.hull - (damage - blocked));
    const stat = g.stats[ship.side];
    stat.shots += rolls.length;
    stat.hits += hits;
    stat.damage += blocked + (previous.hull - target.hull);
    stat.kills += Number(!alive(target));
  }
  const e = {
    ...p,
    side: ship.side,
    before,
    previous,
    target: target?.id || null,
    rolls,
    hits,
    critical,
    damage,
    blocked,
    recovered,
    hullDamage: target ? previous.hull - target.hull : 0,
    destroyed: !!target && !alive(target),
    round: g.round,
  };
  g.last = e;
  const message = target
    ? `${ship.name} → ${target.name} · ${e.destroyed ? "ship lost" : damage ? damage + " damage" : "miss"}`
    : `${ship.name} · ${p.order === "brace" ? "braced shields" : p.order === "burn" ? "full burn" : "repositioned"}`;
  g.log.unshift({
    side: ship.side,
    round: g.round,
    message,
    rolls,
    need: p.shot?.need || 0,
    hull: e.hullDamage,
    blocked,
    critical,
    weapon: p.shot?.weapon || null,
  });
  return e;
}
export function zoneCounts(g) {
  return [0, 1].map(
    (side) =>
      g.ships.filter((s) => s.side === side && alive(s) && inRelay(s, g))
        .length,
  );
}
export function advance(g) {
  const survivors = [0, 1].map((side) =>
    g.ships.filter((s) => s.side === side && alive(s)),
  );
  if (!survivors[0].length || !survivors[1].length) {
    g.winner = survivors[0].length ? 0 : 1;
    g.reason = "The opposing fleet has been swept from orbit.";
    return "result";
  }
  const next = 1 - g.side;
  if (ready(g, next).length) {
    g.side = next;
    return "next";
  }
  if (ready(g, g.side).length) return "next";
  const counts = zoneCounts(g);
  g.lastSignal = counts[0] === counts[1] ? null : counts[0] > counts[1] ? 0 : 1;
  if (g.lastSignal !== null) {
    g.signals[g.lastSignal]++;
    g.log.unshift({
      side: g.lastSignal,
      round: g.round,
      message: FACTIONS[g.lastSignal] + " captured a signal.",
    });
  }
  if (Math.max(...g.signals) >= GOAL) {
    g.winner = g.signals[0] >= GOAL ? 0 : 1;
    g.reason = "Three signals secured. The relay is under fleet control.";
    return "result";
  }
  if (g.round >= LIMIT) {
    const health = survivors.map((list) =>
      list.reduce((s, t) => s + t.hull, 0),
    );
    const margin = g.signals[0] - g.signals[1] || health[0] - health[1];
    g.winner = margin === 0 ? "draw" : margin > 0 ? 0 : 1;
    g.reason =
      g.signals[0] !== g.signals[1]
        ? "The relay window closed. Signal superiority decided the engagement."
        : margin === 0
          ? "Both fleets withdrew with equal signal and hull strength."
          : "Signal strength was tied. Surviving hull decided the engagement.";
    return "result";
  }
  g.relay = nextRelay(g);
  g.round++;
  g.first = 1 - g.first;
  g.side = g.first;
  g.focus = [true, true];
  g.ships.forEach((s) => {
    s.spent = false;
  });
  return "round";
}
