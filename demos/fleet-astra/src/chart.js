import {
  W,
  H,
  nextRelay,
  rad,
  clamp,
  dist,
  norm,
  seeded,
  alive,
  lookup,
  course,
  zoneCounts,
} from "./rules.js";
import { sprite, enginePoints, paint } from "./miniatures.js";
import terrainUrl from "./art/relay-shoals.webp";
const terrain = new Image();
let terrainLoaded = false;
terrain.onload = () => {
  terrainLoaded = true;
};
terrain.src = terrainUrl;
const terrainReady = () => terrainLoaded && terrain.naturalWidth > 0;
const TAU = Math.PI * 2;
function terrainTile(ctx, tile, x, y, w, h = w) {
  const cell = terrain.naturalWidth / 2;
  ctx.drawImage(
    terrain,
    (tile % 2) * cell,
    Math.floor(tile / 2) * cell,
    cell,
    cell,
    x - w / 2,
    y - h / 2,
    w,
    h,
  );
}
const stellar = Array.from({ length: 20 }, (_, i) => ({
  x: 33 + ((i * 359) % 923),
  y: 26 + ((i * 151) % 538),
  phase: i * 1.47,
}));
function skyGlints(ctx, time) {
  for (const star of stellar) {
    const pulse = Math.sin(time * 0.00075 + star.phase);
    if (pulse < 0.72) continue;
    const a = (pulse - 0.72) * 1.85,
      r = a * 3.9;
    line(ctx, star.x - r, star.y, star.x + r, star.y, rgba("#d6f0d6", a), 0.7);
    line(ctx, star.x, star.y - r, star.x, star.y + r, rgba("#f6d5a3", a), 0.7);
  }
}
const FRIEND = "#88e3cc",
  FOE = "#ff9273",
  GOLD = "#e9c082";
const faction = (s) => (s.side === 0 ? FRIEND : FOE);
export const MOVE_TIME = 910,
  FIRE_TIME = 1380;
export const duration = (e) => (e?.target ? 3160 : 1510);
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return "rgba(" + [n >> 16, (n >> 8) & 255, n & 255, a].join(",") + ")";
}
function line(ctx, x, y, x2, y2, color, w = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}
function circle(ctx, x, y, r, fill, stroke, lw = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}
function poly(ctx, points, fill, stroke, lw = 1) {
  ctx.beginPath();
  points.forEach((v, i) => (i ? ctx.lineTo(...v) : ctx.moveTo(...v)));
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}
function arc(ctx, x, y, r, a, b, color, w = 1) {
  ctx.beginPath();
  ctx.arc(x, y, r, a, b);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}
function glow(ctx, x, y, r, color, alpha) {
  if (r <= 0) return;
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, rgba(color, alpha));
  grad.addColorStop(0.38, rgba(color, alpha * 0.4));
  grad.addColorStop(1, rgba(color, 0));
  circle(ctx, x, y, r, grad);
}
function label(
  ctx,
  txt,
  x,
  y,
  color = "#cedbd1",
  size = 10,
  align = "center",
  weight = 500,
) {
  ctx.font = weight + " " + size + 'px "Liberation Mono",monospace';
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(txt, x, y);
}
function rock(ctx, x, y, r, rotation, rnd) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  const n = 7 + Math.floor(rnd() * 3),
    pts = Array.from({ length: n }, (_, i) => {
      const a = (TAU * i) / n,
        k = r * (0.72 + rnd() * 0.34);
      return [Math.cos(a) * k, Math.sin(a) * k * 0.74];
    });
  ctx.save();
  ctx.translate(4, 5);
  poly(ctx, pts, "#010b0dbb");
  ctx.restore();
  const inner = pts.map(([px, py]) => [
    px * 0.59 - r * 0.12,
    py * 0.57 - r * 0.18,
  ]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      nx = (pts[i][0] + pts[j][0]) / (r * 2),
      ny = (pts[i][1] + pts[j][1]) / (r * 2);
    const light = Math.max(
      0.35,
      Math.min(1.2, 0.73 - 0.25 * nx - 0.59 * ny + rnd() * 0.11),
    );
    const k = light * 0.88;
    poly(
      ctx,
      [pts[i], pts[j], inner[j], inner[i]],
      "rgb(" +
        [Math.round(k * 141), Math.round(k * 133), Math.round(k * 112)].join(
          ",",
        ) +
        ")",
      "#263632",
      0.5,
    );
  }
  poly(ctx, inner, "#818272", "#24332f", 0.55);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    poly(
      ctx,
      [inner[i], inner[j], [-r * 0.16, -r * 0.13]],
      rgba("#202d2b", rnd() * 0.33),
    );
  }
  for (let i = 0; i < r * 0.7; i++) {
    const px = (rnd() - 0.5) * r,
      py = (rnd() - 0.5) * r * 0.6;
    circle(
      ctx,
      px,
      py,
      0.4 + rnd() * 0.85,
      rnd() > 0.5 ? "#b2a68a88" : "#28322e77",
    );
  }
  ctx.restore();
}
function staticChart(theatre) {
  const c = document.createElement("canvas");
  c.width = W * 1.6;
  c.height = H * 1.6;
  const ctx = c.getContext("2d");
  ctx.scale(1.6, 1.6);
  const r = 29,
    dx = Math.sqrt(3) * r,
    dy = r * 1.5;
  ctx.beginPath();
  for (let j = -1; j < H / dy + 2; j++)
    for (let i = -1; i < W / dx + 2; i++) {
      const x = i * dx + ((j % 2) * dx) / 2,
        y = j * dy;
      ctx.moveTo(x + r * Math.cos(-Math.PI / 2), y - r);
      for (let k = 1; k < 4; k++) {
        const a = (k * Math.PI) / 3 - Math.PI / 2;
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
    }
  ctx.strokeStyle = "rgba(144,196,181,.098)";
  ctx.lineWidth = 0.66;
  ctx.stroke();
  const rand = seeded("cinder-etched-chart");
  for (let i = 0; i < 34; i++) {
    const x = 28 + rand() * (W - 56),
      y = 29 + rand() * (H - 58);
    line(ctx, x - 2.5, y, x + 2.5, y, "#a3cbb32d", 0.7);
    line(ctx, x, y - 2.5, x, y + 2.5, "#a3cbb32d", 0.7);
  }
  for (let i = 0; i < 9; i++) {
    const x = 44 + (i * (W - 88)) / 8;
    label(ctx, String.fromCharCode(65 + i), x, 13, "#a7beb278", 8);
    line(ctx, x, 21, x, 24, "#bdd2c34a", 0.7);
  }
  for (let j = 0; j < 6; j++) {
    const y = 55 + (j * (H - 98)) / 5;
    label(ctx, "0" + (j + 1), 12, y, "#b0c2b483", 7);
    line(ctx, 21, y, 25, y, "#bdd2c350", 0.7);
  }
  theatre.shoals.forEach((f, i) => {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.beginPath();
    ctx.ellipse(0, 0, f.rx, f.ry, 0, 0, TAU);
    ctx.fillStyle = "rgba(139,142,111,.048)";
    ctx.fill();
    ctx.setLineDash([2.5, 5.5]);
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = "rgba(179,182,144,.33)";
    ctx.stroke();
    ctx.setLineDash([]);
    for (let j = 0; j < 35; j++) {
      const a = rand() * TAU,
        radius = Math.sqrt(rand());
      const anchors = [
        [-0.57, -0.15],
        [0.21, 0.26],
        [0.52, -0.39],
        [-0.13, 0.49],
      ];
      const x =
        j < 4 ? anchors[j][0] * f.rx : Math.cos(a) * radius * f.rx * 0.88;
      const y =
        j < 4 ? anchors[j][1] * f.ry : Math.sin(a) * radius * f.ry * 0.83;
      const size =
        j < 4 ? 13 + rand() * 8 : j < 12 ? 4.5 + rand() * 5 : 1 + rand() * 3;
      const spin = rand() * 0.98 - 0.49;
      if (terrainReady() && j < 14) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(spin);
        ctx.globalAlpha = 0.91;
        ctx.shadowColor = "#020b0cb3";
        ctx.shadowOffsetY = 2;
        ctx.shadowBlur = 1.5;
        const tile = theatre.style === "drift" && j % 3 !== 1 ? 3 : 1 + (j % 2);
        terrainTile(ctx, tile, 0, 0, size * 2.3, size * 1.96);
        ctx.restore();
      } else rock(ctx, x, y, size, spin, seeded("rock" + i + "/" + j));
    }
    label(
      ctx,
      "SHOAL " + String.fromCharCode(65 + i),
      0,
      -f.ry - 8,
      "#c3c7ae95",
      8,
    );
    ctx.restore();
  });
  // Range ruler, with a long and two short divisions.
  const bx = W - 122,
    by = H - 15;
  line(ctx, bx, by, bx + 100, by, "#bfcdc379", 0.9);
  for (let j = 0; j < 5; j++)
    line(ctx, bx + j * 25, by - 4, bx + j * 25, by + 1, "#bfcdc379", 0.9);
  label(ctx, "100 KM", bx + 50, by - 11, "#b5c2b2a6", 7.5);
  return c;
}
function relay(ctx, g, time) {
  const { x, y, radius: r } = g.relay,
    counts = zoneCounts(g);
  if (g.theatre.route.length > 1) {
    const next = nextRelay(g);
    ctx.save();
    ctx.setLineDash([3, 7]);
    line(ctx, x, y, next.x, next.y, "#d0b9818c", 1.2);
    ctx.setLineDash([]);
    const k = 8;
    poly(
      ctx,
      [
        [next.x, next.y - k],
        [next.x + k, next.y],
        [next.x, next.y + k],
        [next.x - k, next.y],
      ],
      "#a7976a24",
      "#cfc591c4",
      1.2,
    );
    label(ctx, "NEXT ORBIT", next.x, next.y + 16, "#d3caa7", 9);
    ctx.restore();
  }
  const color =
    counts[0] === counts[1] ? GOLD : counts[0] > counts[1] ? FRIEND : FOE;
  glow(ctx, x, y, r, color, 0.078);
  ctx.save();
  ctx.translate(x, y);
  ctx.setLineDash([5, 6]);
  arc(ctx, 0, 0, r, 0, TAU, rgba(color, 0.53), 1.1);
  ctx.setLineDash([]);
  arc(ctx, 0, 0, r - 4, 0, TAU, rgba(color, 0.12), 0.8);
  for (let i = 0; i < 12; i++) {
    const a = (i * TAU) / 12;
    line(
      ctx,
      Math.cos(a) * (r - 5),
      Math.sin(a) * (r - 5),
      Math.cos(a) * (r + 2),
      Math.sin(a) * (r + 2),
      rgba(color, i % 3 === 0 ? 0.78 : 0.27),
      i % 3 === 0 ? 1.6 : 0.8,
    );
  }
  const wave = (time * 0.00027) % 1;
  arc(
    ctx,
    0,
    0,
    15 + wave * (r - 16),
    0,
    TAU,
    rgba(color, (1 - wave) * 0.12),
    0.8,
  );
  if (terrainReady()) {
    ctx.save();
    ctx.rotate(-0.32);
    ctx.shadowColor = "#030a0bd1";
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 3;
    terrainTile(ctx, 0, 0, 0, 78, 70);
    ctx.restore();
  } else {
    ctx.save();
    ctx.rotate(-0.45);
    ctx.fillStyle = "#010a0aa6";
    ctx.fillRect(-27, 2, 61, 16);
    for (const sign of [-1, 1]) {
      ctx.fillStyle = "#858d79";
      ctx.fillRect(sign > 0 ? 6 : -29, -1.4, 23, 2.8);
      for (let j = 0; j < 2; j++) {
        const a = sign > 0 ? 13 + j * 10 : -22 - j * 10;
        ctx.fillStyle = "#243c40";
        ctx.fillRect(a, -8, 9, 16);
        ctx.strokeStyle = "#a7a284";
        ctx.lineWidth = 0.8;
        ctx.strokeRect(a + 0.2, -8, 8.7, 16);
        for (let k = 1; k < 5; k++)
          line(ctx, a, -8 + k * 3, a + 9, -8 + k * 3, "#6a8281", 0.7);
        line(ctx, a + 4.5, -8, a + 4.5, 8, "#a3a082", 0.65);
      }
    }
    const hex = (r, y = 0) =>
      Array.from({ length: 6 }, (_, i) => [
        Math.cos((i * TAU) / 6) * r,
        Math.sin((i * TAU) / 6) * r + y,
      ]);
    poly(ctx, hex(11.5, 3), "#303a36", "#202a29", 1.4);
    poly(ctx, hex(11.5), "#aaa48a", "#e2cf9d", 1.1);
    poly(ctx, hex(7.2), "#465653", "#e8c785", 1);
    circle(ctx, 0, 0, 3.9, "#f4c279", "#fff2b8", 1);
    ctx.restore();
  }
  glow(ctx, -1, -5, 10, "#ffce81", 0.48 + 0.16 * Math.sin(time * 0.002));
  const tag = g.theatre.station;
  ctx.fillStyle = "#0b1619ca";
  ctx.fillRect(-42, 31, 84, 15);
  label(ctx, tag, 0, 38.8, color, 9.4, "center", 700);
  ctx.restore();
}
function pose(ship, view) {
  const e = view.event;
  if (!e || e.ship !== ship.id) return ship;
  const u = ease(clamp(view.elapsed / MOVE_TIME, 0, 1)),
    v = 1 - u,
    b = e.before,
    p = e.end;
  return {
    ...ship,
    x: v * v * b.x + 2 * v * u * p.cx + u * u * p.x,
    y: v * v * b.y + 2 * v * u * p.cy + u * u * p.y,
    angle: norm(b.angle + norm(p.angle - b.angle) * u),
  };
}
function engineGlow(ctx, ship, state, time, strength, scale) {
  const a = rad(state.angle),
    ca = Math.cos(a),
    sa = Math.sin(a),
    color = ship.side ? "#ffad64" : "#80e9ea";
  const direction = [ca, sa * 0.9];
  for (const [x, y, z, w] of enginePoints(ship)) {
    const sx = state.x + (x * ca - y * sa) * scale,
      sy = state.y + ((x * sa + y * ca) * 0.9 - z * 0.435) * scale;
    const length = (8 + strength * 19 + Math.sin(time * 0.009 + x) * 2) * scale;
    const g = ctx.createLinearGradient(
      sx,
      sy,
      sx - direction[0] * length,
      sy - direction[1] * length,
    );
    g.addColorStop(0, rgba(color, 0.82));
    g.addColorStop(0.3, rgba(color, 0.45));
    g.addColorStop(1, rgba(color, 0));
    const ww = w * 0.39 * scale;
    poly(
      ctx,
      [
        [sx - sa * ww, sy + ca * ww],
        [sx + sa * ww, sy - ca * ww],
        [sx - direction[0] * length, sy - direction[1] * length],
      ],
      g,
    );
    glow(ctx, sx, sy, ww * 2.4, color, 0.28);
  }
}
function shipSize(ship) {
  return ship.type === "cruiser" ? 0.98 : ship.type === "frigate" ? 0.87 : 0.93;
}
function miniature(ctx, ship, p, time, drive = 0, ghost = false) {
  const scale = shipSize(ship);
  ctx.save();
  if (ghost) {
    ctx.globalAlpha = 0.3;
    ctx.filter = "sepia(.75) saturate(1.5) hue-rotate(89deg)";
  }
  engineGlow(ctx, ship, p, time, drive, scale);

  ctx.save();
  ctx.shadowColor = ghost ? "transparent" : "#010607e0";
  ctx.shadowOffsetY = ghost ? 0 : 3.4;
  ctx.shadowBlur = ghost ? 0 : 4;
  if (ghost || !paint(ctx, ship, p, scale)) {
    const img = sprite(ship, p.angle),
      w = (img.width / 1.82) * scale;
    ctx.drawImage(img, p.x - w / 2, p.y - w / 2, w, w);
  }
  ctx.restore();
  ctx.restore();
}
function wedge(ctx, p, start, end, r, color, major) {
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.arc(p.x, p.y, r, rad(p.angle + start), rad(p.angle + end));
  ctx.closePath();
  ctx.fillStyle = rgba(color, major ? 0.052 : 0.019);
  ctx.fill();
  ctx.setLineDash([4.5, 6]);
  ctx.strokeStyle = rgba(color, major ? 0.28 : 0.14);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);
}
function path(ctx, ship, p, color, w = 1.2, dash = [3, 5]) {
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(ship.x, ship.y);
  ctx.quadraticCurveTo(p.cx, p.cy, p.x, p.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
  ctx.setLineDash([]);
}
function reticle(ctx, x, y, r, color, time, active = false) {
  const offs = active ? Math.sin(time * 0.001) * 0.09 : 0;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.18 + offs;
    arc(ctx, x, y, r, a, a + 0.62, color, active ? 2 : 1.4);
    const mid = a + 0.3;
    line(
      ctx,
      x + Math.cos(mid) * (r + 1),
      y + Math.sin(mid) * (r + 1),
      x + Math.cos(mid) * (r + 4),
      y + Math.sin(mid) * (r + 4),
      color,
      1.1,
    );
  }
}
function plot(ctx, view, time) {
  const { g, p } = view;
  if (!p) return;
  const s = lookup(g, p.ship),
    color = faction(s),
    move = p.end;
  if (view.arcs && p.order !== "burn") {
    wedge(ctx, move, -39, 39, s.bowRange, color, !!p.shot?.fore);
    wedge(ctx, move, 39, 143, s.beamRange, color, !p.shot?.fore);
    wedge(ctx, move, -143, -39, s.beamRange, color, !p.shot?.fore);
  }
  if (view.interactive) {
    for (const h of [-1, 0, 1]) {
      if (h === p.helm) continue;
      const end = course(g, s, p.order, h);
      path(ctx, s, end, rgba(color, 0.46));
      circle(ctx, end.x, end.y, 11.7, "#122c2be3", rgba(color, 0.78));
      const a = rad(end.angle);
      line(
        ctx,
        end.x - Math.cos(a) * 2.8,
        end.y - Math.sin(a) * 2.8,
        end.x + Math.cos(a) * 3,
        end.y + Math.sin(a) * 3,
        color,
        1.45,
      );
      const dx = Math.cos(a) * 4,
        dy = Math.sin(a) * 4;
      poly(
        ctx,
        [
          [end.x + dx, end.y + dy],
          [end.x - dy * 0.68, end.y + dx * 0.68],
          [end.x + dy * 0.68, end.y - dx * 0.68],
        ],
        color,
      );
    }
  }
  path(ctx, s, move, rgba(color, 0.97), 2, [4, 4]);
  miniature(ctx, s, move, time, 0, true);
  reticle(
    ctx,
    move.x,
    move.y,
    s.type === "cruiser" ? 31 : 25,
    rgba(color, 0.7),
    time,
  );
  if (p.shot) {
    const t = lookup(g, p.shot.target),
      dx = t.x - move.x,
      dy = t.y - move.y,
      l = Math.hypot(dx, dy) || 1;
    ctx.setLineDash([6, 7]);
    line(
      ctx,
      move.x + (dx / l) * 23,
      move.y + (dy / l) * 23,
      t.x - (dx / l) * 30,
      t.y - (dy / l) * 30,
      rgba(GOLD, 0.72),
      1.3,
    );
    ctx.setLineDash([]);
    reticle(
      ctx,
      t.x,
      t.y,
      t.type === "cruiser" ? 51 : 39,
      rgba(GOLD, 0.87),
      time,
      true,
    );
  }
}
function hullTag(ctx, s, p, hull, guard, active, size, yOverride) {
  const color = faction(s),
    fs = clamp((size < 0.57 ? 8.15 : 10.55) / size, 9.6, 22.5);
  const y =
    yOverride ??
    clamp(
      p.y + (s.type === "cruiser" ? 45 : s.type === "frigate" ? 36 : 32),
      26,
      H - 28,
    );
  ctx.font = "600 " + fs + 'px "Liberation Mono",monospace';
  const title = s.name.toUpperCase(),
    w = ctx.measureText(title).width + 16,
    x = clamp(p.x, w / 2 + 8, W - w / 2 - 8);
  ctx.fillStyle = "rgba(8,19,21,.86)";
  ctx.fillRect(x - w / 2, y - fs * 0.73, w, fs * 1.48);
  if (active) {
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y - fs * 0.73, 2.1, fs * 1.48);
  }
  label(ctx, title, x, y + 0.4, active ? "#fff5d8" : color, fs, "center", 700);
  const width = Math.min(s.hp * 4.9, 46),
    cell = width / s.hp,
    sx = x - width / 2;
  for (let i = 0; i < s.hp; i++) {
    ctx.fillStyle = i < hull ? rgba(color, 0.88) : "#afb6ab32";
    ctx.fillRect(sx + i * cell, y + fs * 0.91, cell - 1.05, 2.4);
  }
  if (guard) {
    ctx.fillStyle = s.side ? "#f8c39d" : "#b2fcf1";
    ctx.fillRect(
      sx,
      y + fs * 0.91 + 4,
      Math.max(3, (width * guard) / s.shield),
      1,
    );
  }
  return { x, y, w, h: fs * 1.6 };
}
function wreck(ctx, s, time) {
  const scale = shipSize(s);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(rad(s.angle));
  ctx.globalAlpha = 0.51;
  ctx.filter = "grayscale(.8) brightness(.51)";
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 5.2, side * 2.8);
    ctx.rotate(side * 0.12);
    ctx.beginPath();
    ctx.rect(side === 1 ? 0 : -87, -48, 87, 96);
    ctx.clip();
    if (!paint(ctx, s, { x: 0, y: 0, angle: 0 }, scale)) {
      const img = sprite(s, 0),
        w = (img.width / 1.82) * scale;
      ctx.drawImage(img, -w / 2, -w / 2, w, w);
    }
    ctx.restore();
  }
  ctx.restore();
  const random = seeded("wreck" + s.id);
  for (let i = 0; i < 16; i++) {
    const a = random() * TAU,
      r = 12 + random() * 35,
      x = s.x + Math.cos(a) * r,
      y = s.y + Math.sin(a) * r;
    const k = random() * 2.6 + 1;
    poly(
      ctx,
      [
        [x, y - k],
        [x + k, y + 0.5],
        [x - k * 0.7, y + k * 0.5],
      ],
      i % 4 === 0 ? "#8d7150" : "#647273aa",
    );
  }
  glow(ctx, s.x + 4, s.y, 10, "#f78940", 0.21 + 0.11 * Math.sin(time * 0.004));
}
function hullFire(ctx, ship, pos, time) {
  if (ship.hull > ship.hp * 0.48) return;
  const a = rad(pos.angle),
    ca = Math.cos(a),
    sa = Math.sin(a),
    x = pos.x - ca * 10 - sa * 4,
    y = pos.y - sa * 10 + ca * 4;
  const base = time * 0.00055 + Number(ship.id.at(-1)) * 0.31;
  for (let i = 0; i < 6; i++) {
    const u = (base + i / 6) % 1,
      drift = 4 + u * 25,
      wx = x - ca * drift + Math.sin(u * 5 + i) * u * 4,
      wy = y - sa * drift - u * 7;
    circle(
      ctx,
      wx,
      wy,
      2 + u * 5,
      rgba(i % 2 ? "#697571" : "#2b3431", 0.31 * (1 - u)),
    );
  }
  glow(ctx, x, y, 8, "#ff914d", 0.6 + 0.18 * Math.sin(time * 0.018));
  circle(ctx, x, y, 1.5, "#ffd79a");
}
function weapons(ctx, view, time) {
  const { event: e, elapsed: ms, g } = view;
  if (!e) return;
  const s = lookup(g, e.ship),
    target = e.target ? lookup(g, e.target) : null;
  if (!target) {
    if (e.recovered && ms > 480) {
      const u = clamp((ms - 480) / 900, 0, 1),
        p = pose(s, view);
      arc(
        ctx,
        p.x,
        p.y,
        25 + u * 25,
        0,
        TAU,
        rgba(FRIEND, (1 - u) * 0.85),
        2.2,
      );
    }
    return;
  }
  const sc = faction(s),
    tc = faction(target),
    n = e.rolls.length;
  const sn = rad(s.angle),
    length = e.shot.lance ? 210 : e.shot.torp ? 620 : 280;
  for (let i = 0; i < n; i++) {
    const fire = FIRE_TIME + i * Math.min(105, 565 / Math.max(1, n - 1));
    const age = ms - fire;
    if (age < 0 || age > length + 490) continue;
    const hit = e.rolls[i] >= e.shot.need,
      sign = i % 2 === 0 ? 1 : -1;
    const along = e.shot.fore ? 32 : (i / Math.max(1, n - 1) - 0.5) * 51,
      side = e.shot.fore
        ? sign * 4
        : Math.sign(Math.sin(Math.atan2(target.y - s.y, target.x - s.x) - sn)) *
          11;
    const sx = s.x + Math.cos(sn) * along - Math.sin(sn) * side,
      sy = s.y + Math.sin(sn) * along + Math.cos(sn) * side;
    const tx =
        target.x + (hit ? Math.sin(i * 7 + 2) * 13 : sign * (38 + i * 2)),
      ty = target.y + (hit ? Math.cos(i * 4) * 9 : Math.cos(i * 1.8 + 1) * 32);
    const flick = 0.77 + 0.22 * Math.sin(age * 0.095),
      u = clamp(age / length, 0, 1);
    if (age < 150) glow(ctx, sx, sy, 16 * (1 - age / 150) + 3, sc, 0.95);
    if (age <= length) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (e.shot.lance) {
        const a = Math.sin(Math.PI * u) * flick;
        line(ctx, sx, sy, tx, ty, rgba(sc, a * 0.27), 9);
        line(ctx, sx, sy, tx, ty, rgba(sc, a * 0.8), 3.2);
        line(ctx, sx, sy, tx, ty, rgba("#fffbd8", a), 1.1);
      } else {
        const tail = clamp(u - (e.shot.torp ? 0.15 : 0.22), 0, 1),
          curved = (t) => (e.shot.torp ? Math.sin(Math.PI * t) * sign * 24 : 0);
        const x = mix(sx, tx, u),
          y = mix(sy, ty, u) + curved(u),
          bx = mix(sx, tx, tail),
          by = mix(sy, ty, tail) + curved(tail);
        const col = e.shot.torp ? "#ffad66" : sc,
          gradient = ctx.createLinearGradient(bx, by, x + 0.01, y + 0.01);
        gradient.addColorStop(0, rgba(col, 0));
        gradient.addColorStop(1, rgba(col, 0.91));
        line(ctx, bx, by, x, y, gradient, e.shot.torp ? 6 : 4);
        line(
          ctx,
          mix(bx, x, 0.53),
          mix(by, y, 0.53),
          x,
          y,
          "#fff3c5",
          e.shot.torp ? 2.5 : 1.7,
        );
        if (e.shot.torp) glow(ctx, x, y, 10, col, 0.82);
      }
      ctx.restore();
    } else if (hit) {
      const t = clamp((age - length) / 480, 0, 1),
        shield = e.previous.guard > i,
        col = shield ? tc : "#ffba6f";
      glow(ctx, tx, ty, (shield ? 20 : 27) * (1 - t) + 3, col, (1 - t) * 0.84);
      const source = Math.atan2(sy - target.y, sx - target.x);
      if (shield) {
        arc(
          ctx,
          target.x,
          target.y,
          27 + t * 13,
          source - 0.92,
          source + 0.92,
          rgba(col, (1 - t) * 0.95),
          2.6 * (1 - t) + 0.5,
        );
        arc(
          ctx,
          target.x,
          target.y,
          27 + t * 13 - 3,
          source - 0.68,
          source + 0.68,
          rgba("#fffce1", (1 - t) * 0.7),
          1,
        );
      }
      for (let j = 0; j < 8; j++) {
        const a = i * 1.15 + j * 2.399,
          b = (9 + (j % 3) * 6) * t;
        line(
          ctx,
          tx + Math.cos(a) * b,
          ty + Math.sin(a) * b,
          tx + Math.cos(a) * (b + 4 * (1 - t)),
          ty + Math.sin(a) * (b + 4 * (1 - t)),
          rgba(col, 1 - t),
          1.25,
        );
      }
    }
  }
  if (e.destroyed && ms > 2100) {
    const u = clamp((ms - 2100) / 990, 0, 1);
    glow(ctx, target.x, target.y, 67 * (1 - u) + 9, "#ff9649", 1 - u);
    arc(
      ctx,
      target.x,
      target.y,
      9 + u * 77,
      0,
      TAU,
      rgba("#ffc77e", (1 - u) * 0.84),
      2.5 * (1 - u) + 0.45,
    );
    const rand = seeded(target.id + "break");
    for (let i = 0; i < 32; i++) {
      const a = rand() * TAU,
        r = (21 + rand() * 64) * u,
        d = (2 + rand() * 5) * (1 - u * 0.5),
        x = target.x + Math.cos(a) * r,
        y = target.y + Math.sin(a) * r;
      line(
        ctx,
        x,
        y,
        x - Math.cos(a) * d,
        y - Math.sin(a) * d,
        rgba(i % 4 ? "#ec9b64" : "#d4d1a3", 1 - u),
        1 + rand() * 1.5,
      );
    }
  }
  if (ms > 2120) {
    const u = clamp((ms - 2120) / 860, 0, 1),
      word = e.destroyed
        ? "VESSEL LOST"
        : e.critical
          ? "CORE BREACH"
          : e.damage
            ? e.hullDamage
              ? "−" + e.hullDamage + " HULL"
              : "SHIELD −" + e.blocked
            : "SALVO MISSED";
    const len = word.length * 7.45 + 14,
      x = clamp(target.x, len / 2 + 6, W - len / 2 - 6),
      y = clamp(target.y - 40 - u * 9, 22, H - 28);
    ctx.fillStyle = "#132022e6";
    ctx.fillRect(x - len / 2, y - 10, len, 20);
    label(
      ctx,
      word,
      x,
      y + 1,
      e.damage ? "#ffba82" : "#c4d2cb",
      10.5,
      "center",
      700,
    );
  }
}
export function createChart(canvas, actions, theatre) {
  const ctx = canvas.getContext("2d");
  let map = staticChart(theatre),
    paintedTerrain = terrainReady();
  let view = null,
    factorX = 1,
    factor = 1,
    baseX = 1,
    baseY = 1;
  let hitTags = new Map();
  let zoomed = false,
    cameraX = W / 2,
    cameraY = H / 2,
    track = 1,
    drag = null,
    suppressClick = false;
  let cssW = 0,
    cssH = 0,
    dpr = 1,
    width = 0,
    height = 0,
    ox = 0,
    oy = 0;
  function dimensions() {
    const rect = canvas.getBoundingClientRect(),
      ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (!rect.width || !rect.height) return false;
    if (rect.width !== cssW || rect.height !== cssH || ratio !== dpr) {
      cssW = rect.width;
      cssH = rect.height;
      dpr = ratio;
      canvas.width = Math.round(cssW * ratio);
      canvas.height = Math.round(cssH * ratio);
      width = canvas.width;
      height = canvas.height;
      baseY = Math.min(cssH / H, (cssW / W) * 1.08);
      baseX = Math.min(cssW / W, baseY * 1.24);
    }
    return true;
  }
  function draw(v, time) {
    view = v;
    if (!v.g || !dimensions()) return;
    const actor = v.p ? lookup(v.g, v.p.ship) : null,
      subject = v.p?.shot ? lookup(v.g, v.p.shot.target) : null;
    const wantX = actor
        ? subject
          ? mix(actor.x, subject.x, 0.43)
          : actor.x
        : W / 2,
      wantY = actor
        ? subject
          ? mix(actor.y, subject.y, 0.43)
          : actor.y
        : H / 2;
    if (v.zoom !== zoomed) {
      zoomed = v.zoom;
      if (zoomed) {
        cameraX = wantX;
        cameraY = wantY;
      }
    }
    const autoTrack = v.observe && !zoomed,
      goal = zoomed ? (baseX < 0.6 ? 1.72 : 1.52) : autoTrack ? 1.095 : 1;
    track += 0.14 * (goal - track);
    if (Math.abs(track - goal) < 0.002) track = goal;
    if (autoTrack) {
      cameraX = mix(cameraX, wantX, 0.047);
      cameraY = mix(cameraY, wantY, 0.047);
    } else if (!zoomed) {
      cameraX = W / 2;
      cameraY = H / 2;
    }
    factorX = baseX * track;
    factor = baseY * track;
    const toEdge = (extent, viewSize, center, scale) =>
      extent * scale <= viewSize
        ? (viewSize - extent * scale) / 2
        : clamp(viewSize / 2 - center * scale, viewSize - extent * scale, 0);
    ox = toEdge(W, cssW, cameraX, factorX);
    oy = toEdge(H, cssH, cameraY, factor);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(factorX * dpr, 0, 0, factor * dpr, ox * dpr, oy * dpr);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (!paintedTerrain && terrainReady()) {
      map = staticChart(theatre);
      paintedTerrain = true;
    }
    ctx.drawImage(map, 0, 0, W, H);
    skyGlints(ctx, time);
    relay(ctx, v.g, time);
    for (const s of v.g.ships)
      if (!alive(s) && !(v.event?.target === s.id && v.elapsed < 2170))
        wreck(ctx, s, time);
    if (v.p && !v.event) plot(ctx, v, time);
    const list = v.g.ships.filter(
      (s) => alive(s) || (v.event?.target === s.id && v.elapsed < 2170),
    );
    const tags = [];
    list
      .sort((a, b) => a.y - b.y)
      .forEach((s) => {
        const p = pose(s, v),
          active = (v.event?.ship || v.p?.ship) === s.id,
          move = active && v.event && v.elapsed < MOVE_TIME,
          color = faction(s);
        if (move)
          path(
            ctx,
            v.event.before,
            v.event.end,
            rgba(color, 0.52),
            1.6,
            [3, 5],
          );
        const rr = s.type === "cruiser" ? 45 : s.type === "frigate" ? 36 : 29;
        arc(ctx, p.x, p.y + 2.2, rr, 0.12, Math.PI - 0.12, "#031012cf", 2.4);
        circle(
          ctx,
          p.x,
          p.y,
          rr,
          rgba(color, active ? 0.081 : 0.04),
          rgba(color, active ? 0.48 : 0.27),
          1,
        );
        arc(ctx, p.x, p.y, rr - 2, 0.26, 2.47, rgba(color, 0.19), 1.15);
        if (active)
          reticle(ctx, p.x, p.y, rr + 4, rgba(color, 0.98), time, true);
        else
          arc(
            ctx,
            p.x,
            p.y,
            rr,
            rad(p.angle) - 0.29,
            rad(p.angle) + 0.29,
            rgba(color, 0.65),
            1.45,
          );
        miniature(
          ctx,
          s,
          p,
          time,
          move ? (v.event.order === "burn" ? 1.8 : 1) : 0.16,
        );
        if (!(v.event?.target === s.id && v.elapsed < 1900))
          hullFire(ctx, s, p, time);
        const a = rad(p.angle),
          lead = rr + 10,
          ax = p.x + Math.cos(a) * lead,
          ay = p.y + Math.sin(a) * lead;
        if (active)
          poly(
            ctx,
            [
              [ax + Math.cos(a) * 4, ay + Math.sin(a) * 4],
              [
                ax - Math.cos(a) * 2.6 - Math.sin(a) * 3.8,
                ay - Math.sin(a) * 2.6 + Math.cos(a) * 3.8,
              ],
              [
                ax - Math.cos(a) * 2.6 + Math.sin(a) * 3.8,
                ay - Math.sin(a) * 2.6 - Math.cos(a) * 3.8,
              ],
            ],
            color,
          );
        const before =
          v.event?.target === s.id && v.elapsed < 1850
            ? v.event.previous
            : null;
        tags.push({
          s,
          p,
          hull: before?.hull ?? s.hull,
          guard: before?.guard ?? s.guard,
          active,
        });
      });
    const placed = [];
    hitTags.clear();
    for (const tag of tags) {
      const { s, p } = tag,
        offset = s.type === "cruiser" ? 48 : s.type === "frigate" ? 40 : 33;
      let y = clamp(p.y + offset, 24, H - 26);
      for (const other of list)
        if (
          other.id !== s.id &&
          Math.abs(other.x - p.x) < 52 &&
          Math.abs(other.y - y) < 21
        )
          y = clamp(p.y - offset, 22, H - 26);
      if (
        placed.some((b) => Math.abs(b.x - p.x) < 70 && Math.abs(b.y - y) < 20)
      )
        y = clamp(y + 20, 22, H - 26);
      placed.push({ x: p.x, y });
      hitTags.set(
        s.id,
        hullTag(ctx, s, p, tag.hull, tag.guard, tag.active, factor, y),
      );
    }
    weapons(ctx, v, time);
    if (
      v.event &&
      v.event.target &&
      v.elapsed >= MOVE_TIME &&
      v.elapsed < FIRE_TIME
    ) {
      const target = lookup(v.g, v.event.target);
      const lock = clamp(
          (v.elapsed - MOVE_TIME) / (FIRE_TIME - MOVE_TIME),
          0,
          1,
        ),
        col = faction(lookup(v.g, v.event.ship));
      reticle(
        ctx,
        target.x,
        target.y,
        34 + (1 - lock) * 16,
        rgba(col, 0.82),
        time,
        true,
      );
    }
    if (v.hover && !v.event && v.interactive) {
      const id = v.hover,
        ship = lookup(v.g, id);
      if (ship && alive(ship))
        reticle(
          ctx,
          ship.x,
          ship.y,
          ship.type === "cruiser" ? 55 : 42,
          "#f0e9c1ac",
          time,
        );
    }
  }
  function hit(ev) {
    if (!view || !view.interactive || !view.p) return null;
    const rect = canvas.getBoundingClientRect(),
      pt = {
        x: (ev.clientX - rect.left - ox) / factorX,
        y: (ev.clientY - rect.top - oy) / factor,
      };
    const player = lookup(view.g, view.p.ship);
    const nodes = [-1, 0, 1]
      .map((h) => ({ h, pos: course(view.g, player, view.p.order, h) }))
      .sort((a, b) => dist(pt, a.pos) - dist(pt, b.pos));
    if (dist(pt, nodes[0].pos) < Math.max(15, 9 / factor))
      return { type: "helm", id: nodes[0].h };
    const pad = (ev.pointerType === "touch" ? 7 : 3) / factor;
    const ships = view.g.ships
      .filter(alive)
      .map((s) => {
        const tag = hitTags.get(s.id);
        if (
          tag &&
          Math.abs(pt.x - tag.x) < tag.w / 2 + pad &&
          Math.abs(pt.y - tag.y) < tag.h / 2 + pad
        )
          return { s, d: 0 };
        const dx = pt.x - s.x,
          dy = pt.y - s.y,
          angle = rad(s.angle),
          ca = Math.cos(angle),
          sa = Math.sin(angle);
        const along = dx * ca + dy * sa,
          across = -dx * sa + dy * ca;
        const wide = s.type === "cruiser" ? 23 : 17,
          long = s.type === "cruiser" ? 73 : s.type === "frigate" ? 63 : 46;
        return {
          s,
          d: (along / (long + pad)) ** 2 + (across / (wide + pad)) ** 2,
        };
      })
      .sort((a, b) => a.d - b.d);
    if (ships[0]?.d <= 1) return { type: "ship", id: ships[0].s.id };
    return null;
  }
  canvas.addEventListener("pointerdown", (ev) => {
    if (!zoomed) return;
    suppressClick = false;
    drag = {
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
      cx: cameraX,
      cy: cameraY,
    };
    canvas.setPointerCapture?.(ev.pointerId);
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (!drag || drag.id !== ev.pointerId) return;
    const dx = ev.clientX - drag.x,
      dy = ev.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) suppressClick = true;
    if (suppressClick) {
      const halfX = cssW / (2 * factorX),
        halfY = cssH / (2 * factor);
      cameraX =
        halfX >= W / 2
          ? W / 2
          : clamp(drag.cx - dx / factorX, halfX, W - halfX);
      cameraY =
        halfY >= H / 2 ? H / 2 : clamp(drag.cy - dy / factor, halfY, H - halfY);
    }
  });
  const release = () => {
    drag = null;
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("click", (ev) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const t = hit(ev);
    if (t) actions.click(t);
  });
  canvas.addEventListener("pointermove", (ev) => {
    const t = hit(ev);
    canvas.style.cursor = drag
      ? "grabbing"
      : t
        ? "pointer"
        : zoomed
          ? "grab"
          : "crosshair";
    actions.hover(t?.type === "ship" ? t.id : null);
  });
  canvas.addEventListener("pointerleave", () => actions.hover(null));
  return { draw };
}
