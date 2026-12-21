// A locally rendered souvenir with the actual engagement record.
import recordArt from "./art/record-covers.webp?inline";
import { FACTIONS, alive } from "./rules.js";
const CREAM = "#f2eddb",
  MINT = "#99dec4",
  RUST = "#fa946e",
  PAPER = "#172323";
function imageAt(url) {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Illustration unavailable"));
    i.src = url;
  });
}
export async function battleCard(g) {
  const art = await imageAt(recordArt);
  const c = document.createElement("canvas");
  c.width = 1200;
  c.height = 750;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#101819";
  ctx.fillRect(0, 0, 1200, 750);
  const txt = (t, x, y, font, color = CREAM, align = "left") => {
    ctx.font = font.replace(
      "monospace",
      '"Liberation Mono", "Courier New", monospace',
    );
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(t, x, y);
  };
  const rule = (x, y, w, color = "#4b5a50") => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, 1);
  };
  ctx.save();
  ctx.translate(32, 19);
  ctx.scale(0.63, 0.63);
  ctx.fillStyle = "#ff8d57";
  for (const d of [
    "M1 33 22 2l7 10-15 21z",
    "M19 33l14-20 15 20H36l-3-5-4 5z",
    "M1 37h47v3H1z",
  ])
    ctx.fill(new Path2D(d));
  ctx.restore();
  txt("WAKE MERIDIAN", 77, 43, "bold 25px Arial");
  txt("FLEET COMMAND", 290, 41, "12px monospace", "#a5b3a6");
  txt(
    "AFTER-ACTION CARD   /   OP. " + g.theatre.code,
    1166,
    39,
    "bold 12px monospace",
    "#d5c8a7",
    "right",
  );
  rule(30, 61, 1140);
  const x = 30,
    y = 76,
    w = 1140,
    h = 360;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const tileHeight = art.naturalHeight / 2;
  const tileY = g.theatre.style === "drift" ? tileHeight : 0;
  ctx.drawImage(art, 0, tileY, art.naturalWidth, tileHeight, x, y, w, h);
  const shades = ctx.createLinearGradient(x, y, x + w * 0.68, y);
  shades.addColorStop(0, "#071311f0");
  shades.addColorStop(0.52, "#0d1d18c4");
  shades.addColorStop(1, "#0d1d1800");
  ctx.fillStyle = shades;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.strokeStyle = "#6b7567";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  txt(
    g.theatre.name.toUpperCase() + "   /   ORBITAL ENGAGEMENT",
    64,
    127,
    "bold 14px monospace",
    "#ffaf75",
  );
  const headline =
    g.winner === "draw"
      ? ["SIGNAL", "TIED"]
      : g.winner === 0
        ? ["MERIDIAN", "VICTORY"]
        : ["CINDER", "VICTORY"];
  txt(headline[0], 58, 250, "italic bold 72px Arial");
  txt(headline[1], 58, 315, "italic bold 72px Arial");
  txt(
    "ROUND " + String(g.round).padStart(2, "0") + "   /   07",
    64,
    394,
    "bold 13px monospace",
    "#d7d9c4",
  );
  ctx.fillStyle = "#c88659";
  ctx.fillRect(30, 462, 4, 26);
  txt("Engagement record", 47, 485, "bold 30px Arial");
  const columns = [34, 313, 568, 798, 1020],
    names = [
      "FLEET",
      "RELAY SIGNALS",
      "SURVIVING SHIPS",
      "DICE HITS",
      "DAMAGE",
    ];
  names.forEach((name, i) =>
    txt(name, columns[i], 519, "bold 11px monospace", "#a4b4a8"),
  );
  for (let side = 0; side < 2; side++) {
    const cy = 531 + side * 60;
    ctx.fillStyle = side === 0 ? "#23352f" : PAPER;
    ctx.fillRect(30, cy, 1140, 53);
    const total = g.ships.filter((s) => s.side === side && alive(s)).length,
      st = g.stats[side];
    const values = [
      FACTIONS[side],
      g.signals[side] + " / 3",
      total + " / 3",
      st.hits + " / " + st.shots,
      st.damage,
    ];
    values.forEach((v, i) =>
      txt(
        String(v),
        columns[i] + (i === 0 ? 12 : 0),
        cy + 34,
        i === 0 ? "bold 22px Arial" : "bold 21px monospace",
        i === 0 ? (side === 0 ? MINT : RUST) : CREAM,
      ),
    );
  }
  rule(30, 676, 1140);
  txt(
    g.winner === "draw"
      ? "The engagement ended in a draw."
      : FACTIONS[g.winner] + " controls the relay.",
    32,
    706,
    "17px Arial",
    "#d2d9c8",
  );
  const seed = String(g.seed)
    .replace(/[\r\n\t]/g, " ")
    .slice(0, 26);
  txt(
    "CHART SEED  /  " + seed,
    1165,
    706,
    "12px monospace",
    "#b2c1ad",
    "right",
  );
  return c;
}
