// Solid hull projections provide navigation ghosts while the painted miniatures supply the fleet skins.
import { rad, seeded } from "./rules.js";
import sundog from "./art/sundog.webp";
import needlewake from "./art/needlewake.webp";
import kitefin from "./art/kitefin.webp";
import kilnward from "./art/kilnward.webp";
import flintjaw from "./art/flintjaw.webp";
import redskein from "./art/redskein.webp";
const paints = {
  M01: sundog,
  M02: needlewake,
  M03: kitefin,
  C01: kilnward,
  C02: flintjaw,
  C03: redskein,
};
import atlasUrl from "./art/chart-miniatures.webp";
const atlas = new Image();
atlas.src = atlasUrl;
const plateHeights = { M01: 70, M02: 40, M03: 92, C01: 77, C02: 46, C03: 109 };
const models = new Map(),
  sprites = new Map();

const friendly = {
  frame: "#314a4d",
  inset: "#23383c",
  steel: "#82918a",
  plate: "#c8c9b4",
  light: "#eee7ca",
  accent: "#ec8856",
  teal: "#4e8e88",
  glass: "#78d6cf",
  lamp: "#ffc981",
};
const hostile = {
  frame: "#4a3837",
  inset: "#342c30",
  steel: "#927568",
  plate: "#be7358",
  light: "#e4ac80",
  accent: "#db573c",
  teal: "#75514d",
  glass: "#ffac64",
  lamp: "#ffdda1",
};
function color(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
function tint(hex, k) {
  return (
    "#" +
    color(hex)
      .map((v) =>
        Math.min(255, Math.round(v * k))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function builder() {
  const faces = [];
  function face(v, hex, edge = true) {
    const a = v[0],
      b = v[1],
      c = v[2],
      u = b.map((n, i) => n - a[i]),
      w = c.map((n, i) => n - a[i]);
    const n = [
        u[1] * w[2] - u[2] * w[1],
        u[2] * w[0] - u[0] * w[2],
        u[0] * w[1] - u[1] * w[0],
      ],
      l = Math.hypot(...n) || 1;
    faces.push({ v, colors: color(hex), n: n.map((j) => j / l), edge });
  }
  function plate(points, z, top, hex, bev = 0) {
    let area = points.reduce(
      (s, p, i) =>
        s +
        p[0] * points[(i + 1) % points.length][1] -
        p[1] * points[(i + 1) % points.length][0],
      0,
    );
    if (area < 0) points = [...points].reverse();
    const c = points.reduce(
      (s, p) => [s[0] + p[0] / points.length, s[1] + p[1] / points.length],
      [0, 0],
    );
    const bottom = points.map(([x, y]) => [x, y, z]),
      shoulder = points.map(([x, y]) => [x, y, top - bev * 0.52]);
    const lid = points.map(([x, y]) => {
      const dx = c[0] - x,
        dy = c[1] - y,
        l = Math.hypot(dx, dy) || 1;
      return [x + (dx / l) * bev, y + (dy / l) * bev, top];
    });
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      face([bottom[i], bottom[j], shoulder[j], shoulder[i]], tint(hex, 0.72));
      if (bev) face([shoulder[i], shoulder[j], lid[j], lid[i]], hex);
    }
    face(lid, hex);
  }
  function block(x, y, l, w, z, h, hex, cham = 0.9) {
    const a = x - l / 2,
      b = x + l / 2,
      c = y - w / 2,
      d = y + w / 2,
      k = Math.min(cham, l * 0.2, w * 0.22);
    plate(
      [
        [a + k, c],
        [b - k, c],
        [b, c + k],
        [b, d - k],
        [b - k, d],
        [a + k, d],
        [a, d - k],
        [a, c + k],
      ],
      z,
      z + h,
      hex,
      Math.min(k, h * 0.75),
    );
  }
  function mark(x, y, l, w, z, hex) {
    face(
      [
        [x - l / 2, y - w / 2, z],
        [x + l / 2, y - w / 2, z],
        [x + l / 2, y + w / 2, z],
        [x - l / 2, y + w / 2, z],
      ],
      hex,
      false,
    );
  }
  function stations(rows, z, h, hex, bev = 1.4, dy = 0) {
    const edges = [
      ...rows.map(([x, w]) => [x, dy - w]),
      ...rows
        .slice()
        .reverse()
        .map(([x, w]) => [x, dy + w]),
    ];
    plate(edges, z, z + h, hex, bev);
  }
  return { faces, face, plate, block, mark, stations };
}
function construct(ship) {
  const m = builder(),
    p = ship.side ? hostile : friendly,
    enemy = ship.side === 1;
  const { plate, block, mark, stations } = m;
  const rand = seeded(ship.type + "-" + ship.side),
    engines = [];
  function engine(x, y, w) {
    block(x + 5, y, 16, w + 2, -2, 7, p.frame);
    for (let i = 0; i < 4; i++)
      block(
        x + i * 2.5,
        y,
        1.15,
        w + 2.4,
        3.3,
        1.8,
        i === 0 ? p.teal : p.steel,
        0.2,
      );
    block(x - 2, y, 1.5, w * 0.8, -0.4, 4, p.glass, 0.3);
    engines.push([x - 3, y, 1, w]);
  }
  function bridge(x, y, scale) {
    block(x, y, 25 * scale, 16 * scale, 5, 5, p.frame, 2);
    block(x + 1, y, 21 * scale, 13 * scale, 10, 2.5, p.glass, 2);
    block(x + 0.7, y, 22 * scale, 14.5 * scale, 12.5, 3, p.plate, 2);
    block(x - 1.5, y, 12 * scale, 9 * scale, 15.5, 2, p.light, 1);
    block(x - 3, y, 4, 4.5, 17.5, 2.6, p.teal);
    block(x - 4, y - 0.7, 1, 1, 19.9, 5, p.steel, 0.1);
    for (const side of [-1, 1])
      for (let j = 0; j < 6; j++)
        mark(
          x - 7 * scale + j * 2.7 * scale,
          y + side * 6 * scale,
          1.3,
          0.7,
          15.53,
          p.lamp,
        );
  }
  function turret(x, y, side, z, s = 1) {
    block(x, y, 7 * s, 5.8 * s, z, 2.1 * s, p.inset);
    block(x + 0.2, y, 7.5 * s, 4.8 * s, z + 2.1 * s, 1.5 * s, p.steel);
    for (const j of [-1, 1])
      block(
        x + j * 1.5 * s,
        y + side * 3.8 * s,
        1.15 * s,
        7 * s,
        z + 1.8 * s,
        1.2 * s,
        p.light,
        0.15,
      );
  }
  function grilles(x, y, count, z, spacing = 2) {
    for (let j = 0; j < count; j++) {
      mark(x + j * spacing, y, spacing * 0.55, 4, z + 0.02, p.inset);
      mark(x + j * spacing + 0.45, y, spacing * 0.19, 3.6, z + 0.025, p.steel);
    }
  }
  if (ship.type === "cruiser") {
    const rows = enemy
      ? [
          [-62, 10],
          [-48, 20],
          [-15, 24],
          [9, 19],
          [37, 17],
          [58, 10],
          [70, 5],
        ]
      : [
          [-59, 13],
          [-48, 20],
          [-24, 21],
          [0, 16],
          [19, 18],
          [51, 11],
          [72, 4],
        ];
    stations(rows, -4, 9, p.frame, 2.4);
    for (let i = 0; i < rows.length - 1; i++) {
      const [x, w] = rows[i],
        [nx, nw] = rows[i + 1];
      for (const s of [-1, 1]) {
        plate(
          [
            [x + 0.65, s * 2.1],
            [nx - 0.6, s * 2.1],
            [nx - 0.8, s * (nw - 1.4)],
            [x + 0.65, s * (w - 1.4)],
          ],
          4.8,
          7.4 + (i % 2) * 0.35,
          [p.steel, p.plate, p.plate, p.light, p.plate, p.light][i],
          1.1,
        );
      }
    }
    for (const s of [-1, 1]) {
      plate(
        [
          [-46, s * 14],
          [-35, s * 31],
          [-9, s * 30],
          [5, s * 14],
        ],
        -0.3,
        4.7,
        p.frame,
        1.3,
      );
      stations(
        [
          [-56, 4.4],
          [-50, 6.1],
          [-19, 6],
          [-6, 3],
        ],
        0.5,
        7.4,
        p.steel,
        1.3,
        s * 26,
      );
      block(-35, s * 26, 26, 10, 7.5, 2, p.plate, 1.8);
      block(-26, s * 26, 5, 10.6, 9.4, 0.55, p.accent, 0.2);
      grilles(-47, s * 26, 4, 9.56);
      engine(-58, s * 26, 7);
      for (let i = 0; i < 4; i++)
        turret(-22 + i * 15, s * (17 - i * 0.9), s, 6.7, 0.86);
      for (let i = 0; i < 5; i++)
        mark(13 + i * 6.3, s * 10, 2.5, 1.05, 7.85, p.steel);
      block(32, s * 8.3, 7.2, 7.2, 7.8, 0.65, p.accent, 0.1);
    }
    engine(-60, -7.4, 9.5);
    engine(-60, 7.4, 9.5);
    stations(
      [
        [-44, 6.8],
        [9, 5.7],
        [49, 3.4],
        [70, 0.8],
      ],
      6,
      4.1,
      p.steel,
      1,
    );
    stations(
      [
        [-9, 3.5],
        [22, 3],
        [63, 0.8],
      ],
      10,
      1.1,
      p.accent,
      0.4,
    );
    bridge(-17, 0, 1);
    for (const s of [-1, 1]) {
      grilles(-45, s * 10.5, 5, 7.81);
      mark(41, s * 4.5, 9, 0.75, 7.85, p.frame);
    }
    if (enemy) {
      for (const s of [-1, 1])
        plate(
          [
            [-42, s * 32],
            [-13, s * 34],
            [16, s * 20],
            [-16, s * 23],
          ],
          2,
          5,
          p.accent,
          1.1,
        );
    }
  } else if (ship.type === "frigate") {
    stations(
      [
        [-54, 8],
        [-42, 14],
        [-13, 15],
        [17, 9],
        [52, 6],
        [68, 2],
      ],
      -3,
      8,
      p.frame,
      1.8,
    );
    for (const s of [-1, 1]) {
      plate(
        [
          [-51, s * 11],
          [-43, s * 21],
          [-16, s * 21],
          [14, s * 7],
          [6, s * 4.4],
        ],
        1.6,
        7.2,
        p.steel,
        1.5,
      );
      plate(
        [
          [-48, s * 12],
          [-40, s * 17.8],
          [-21, s * 17.8],
          [-2, s * 9.2],
          [-29, s * 9],
        ],
        7,
        9.1,
        p.plate,
        1,
      );
      block(-33, s * 16, 5, 5, 9.15, 0.5, p.accent);
      engine(-53, s * 15, 7);
      engine(-53, s * 4.5, 6);
      plate(
        [
          [-18, s * 8],
          [12, s * 9.5],
          [43, s * 5.8],
          [53, s * 2.7],
          [5, s * 3.4],
        ],
        4.8,
        7.7,
        p.plate,
        1.2,
      );
      block(38, s * 4.3, 45, 3.2, 6.9, 2.5, p.light, 0.65);
      block(55, s * 4.3, 17, 1.6, 9.35, 0.6, p.teal, 0.2);
      turret(-7, s * 12, s, 7.2, 0.7);
      grilles(-44, s * 11, 5, 9.16, 1.7);
    }
    block(24, 0, 75, 4.5, 5.1, 3.8, p.inset);
    block(31, 0, 58, 1.65, 8.92, 0.5, p.glass, 0.25);
    for (let i = 0; i < 7; i++)
      block(4 + i * 5.8, 0, 1.15, 4.5, 9.14, 0.55, p.steel, 0.2);
    bridge(-23, 0, 0.85);
    if (enemy)
      for (const s of [-1, 1])
        plate(
          [
            [-45, s * 21],
            [-57, s * 23],
            [-33, s * 26],
            [-8, s * 17],
          ],
          2,
          5,
          p.accent,
          1,
        );
  } else {
    stations(
      [
        [-38, 5],
        [-29, 10],
        [-4, 12],
        [22, 6],
        [41, 1.6],
      ],
      -3,
      7,
      p.frame,
      1.4,
    );
    for (const s of [-1, 1]) {
      plate(
        [
          [-33, s * 6],
          [-34, s * 24],
          [-22, s * 25],
          [15, s * 9],
          [19, s * 4],
        ],
        -0.6,
        4.8,
        p.steel,
        1.5,
      );
      plate(
        [
          [-27, s * 8],
          [-28, s * 21],
          [-22, s * 22],
          [6, s * 11],
          [8, s * 6],
        ],
        4.65,
        6.8,
        p.plate,
        1.2,
      );
      stations(
        [
          [-39, 3.4],
          [-31, 5],
          [-16, 5.5],
          [6, 3.8],
          [14, 1.7],
        ],
        1,
        6.5,
        p.plate,
        1.15,
        s * 15,
      );
      block(-13, s * 15, 5.5, 8.7, 7.5, 0.5, p.accent);
      block(-29, s * 15, 10, 6, 7.45, 0.7, p.teal);
      engine(-41, s * 15, 6.8);
      block(17, s * 6.7, 32, 4.7, 4.9, 3.3, p.frame);
      block(22, s * 6.7, 18, 3.7, 8.2, 1.4, p.accent, 0.6);
      block(32, s * 6.7, 7, 2.5, 8.23, 1.25, p.light, 0.4);
    }
    stations(
      [
        [-23, 7],
        [-6, 9],
        [17, 5],
        [40, 1.3],
      ],
      4,
      4,
      p.light,
      1.2,
    );
    block(-7, 0, 17, 8.8, 8, 3.7, p.teal, 2);
    block(-6, 0, 10.5, 6.2, 11.7, 1.2, p.glass, 1.6);
    block(14, 0, 12, 2, 8.06, 0.5, p.accent);
    engine(-39, 0, 7);
  }
  // Small service hatches break up the long dorsal plates.
  for (let i = 0; i < (ship.type === "cutter" ? 12 : 30); i++) {
    const x = -32 + rand() * 57,
      s = rand() > 0.5 ? 1 : -1,
      y = s * (4.2 + rand() * 3.3);
    mark(
      x,
      y,
      1 + rand() * 2.1,
      0.4 + rand() * 0.6,
      ship.type === "cruiser" ? 7.91 : ship.type === "frigate" ? 7.82 : 8.05,
      rand() > 0.4 ? p.steel : p.inset,
    );
  }
  return { ...m, engines };
}
function model(ship) {
  const key = ship.side + ship.type;
  if (!models.has(key)) models.set(key, construct(ship));
  return models.get(key);
}
function projectModel(ship, angle) {
  const mesh = model(ship),
    pixel = 1.82,
    size = 304;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d"),
    tilt = 0.9,
    zf = Math.sqrt(1 - tilt * tilt);
  const a = rad(angle),
    ca = Math.cos(a),
    sa = Math.sin(a);
  const project = ([x, y, z]) => {
    const vx = x * ca - y * sa,
      vy = x * sa + y * ca;
    return [vx, vy * tilt - z * zf, vy * zf + z * tilt];
  };
  ctx.translate(canvas.width / 2, canvas.height / 2 + 2);
  ctx.scale(pixel, pixel);
  const faces = [];
  for (const f of mesh.faces) {
    const normal = project(f.n);
    if (normal[2] < 0.005) continue;
    const v = f.v.map(project);
    const d = v.reduce((sum, p) => sum + p[2], 0) / v.length;
    const light =
      0.68 +
      0.37 *
        Math.max(-0.5, -normal[0] * 0.36 - normal[1] * 0.63 + normal[2] * 0.68);
    const rgb = f.colors.map((n) => Math.round(Math.min(255, n * light)));
    faces.push({ v, d, fill: "rgb(" + rgb.join(",") + ")", edge: f.edge });
  }
  faces.sort((a, b) => a.d - b.d);
  for (const f of faces) {
    ctx.beginPath();
    f.v.forEach((p, i) =>
      i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
    );
    ctx.closePath();
    ctx.fillStyle = f.fill;
    ctx.fill();
    ctx.strokeStyle = f.edge ? "rgba(26,35,34,.38)" : f.fill;
    ctx.lineWidth = f.edge ? 0.22 : 0.08;
    ctx.stroke();
  }
  return canvas;
}
export function sprite(ship, heading = 0) {
  const angle = Math.round(heading / 6) * 6,
    key = ship.side + ship.type + "/" + angle;
  if (!sprites.has(key)) {
    if (sprites.size > 410) sprites.clear();
    sprites.set(key, projectModel(ship, angle));
  }
  return sprites.get(key);
}
export function portrait(ship) {
  return paints[ship.id];
}
export function paint(ctx, ship, p, scale) {
  if (!atlas.complete || !atlas.naturalWidth) return false;
  const sw = 250,
    sh = plateHeights[ship.id],
    sx = ship.side * sw,
    sy = (Number(ship.id.at(-1)) - 1) * 122;
  const len = { cruiser: 148, frigate: 139, cutter: 99 }[ship.type] * scale;
  const h = ((len * sh) / sw) * 1.16;
  const center = {
    M01: 0.595,
    M02: 0.57,
    M03: 0.5,
    C01: 0.5,
    C02: 0.495,
    C03: 0.5,
  }[ship.id];
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(1, 0.98);
  ctx.rotate(rad(p.angle));
  ctx.drawImage(atlas, sx, sy, sw, sh, -len / 2, -h * center, len, h);
  ctx.restore();
  return true;
}
const nozzles = {
  M01: [
    [-72, -12, 0, 7],
    [-72, -1, 0, 8],
    [-72, 10, 0, 7],
  ],
  M02: [
    [-67, -5, 0, 7],
    [-67, 5, 0, 7],
  ],
  M03: [
    [-31, -4, 0, 6],
    [-31, 4, 0, 6],
  ],
  C01: [
    [-71, -10, 0, 7],
    [-74, 0, 0, 9],
    [-71, 10, 0, 7],
  ],
  C02: [
    [-67, -4, 0, 7],
    [-67, 5, 0, 7],
  ],
  C03: [
    [-49, -6, 0, 6],
    [-49, 6, 0, 6],
  ],
};
export function enginePoints(ship) {
  return atlas.complete && atlas.naturalWidth
    ? nozzles[ship.id]
    : model(ship).engines;
}
