// Ember Lanes — canvas renderer: board, ships, effects, dice.
import {
  BattleState,
  Ship,
  Hex,
  HEX,
  COLS,
  ROWS,
  hexToPixel,
  pixelToHex,
  key,
  FACTIONS,
  Side,
  DIRS,
  mulberry32,
  hashSeed,
  ReachNode,
} from './rules';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  kind: 'spark' | 'smoke' | 'frag';
  rot?: number;
  vr?: number;
  pts?: number[];
}

interface Beam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  max: number;
  color: string;
  width: number;
}

interface Tracer {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  t: number;
  speed: number;
  color: string;
}

interface Torp {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  t: number;
  color: string;
  trail: Array<{ x: number; y: number; a: number }>;
}

interface DiePop {
  x: number;
  y: number;
  roll: number;
  hit: boolean;
  crit: boolean;
  intercept: boolean;
  t: number;
  delay: number;
}

interface Flash {
  x: number;
  y: number;
  life: number;
  max: number;
  r: number;
  color: string;
}

export interface UIState {
  selectedId: number | null;
  hoverHex: { q: number; r: number } | null;
  reach: Map<string, ReachNode> | null;
  pathSteps: Array<{ kind: 'turn' | 'move'; q: number; r: number; heading: number }> | null;
  targetId: number | null;
  previewOdds: Array<{ name: string; dice: number; hitOn: number; perDie: number; intercept: number; torpedo: boolean }>;
  orders: Map<number, { q: number; r: number; heading: number }>; // committed orders this phase (ghost ships)
  phaseHint: string;
  attract: boolean;
}

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  scale = 1;
  ox = 0;
  oy = 0;
  shake = 0;
  stars: Array<{ x: number; y: number; s: number; a: number; tw: number }> = [];
  rockShapes: Map<string, number[]> = new Map();
  particles: Particle[] = [];
  beams: Beam[] = [];
  tracers: Tracer[] = [];
  torps: Torp[] = [];
  dice: DiePop[] = [];
  flashes: Flash[] = [];
  time = 0;
  private w = 0;
  private h = 0;

  constructor(canvas: HTMLCanvasElement, seed: string) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const rng = mulberry32(hashSeed(seed + 'deco'));
    for (let i = 0; i < 220; i++) {
      this.stars.push({ x: rng(), y: rng(), s: rng() * 1.6 + 0.3, a: rng() * 0.7 + 0.15, tw: rng() * 6.28 });
    }
    // rock shapes per hex key (filled lazily)
    this._rng = rng;
  }
  private _rng: () => number;

  resize(w: number, h: number, boardLeftFrac = 0.5) {
    this.w = w;
    this.h = h;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const boardW = HEX * Math.sqrt(3) * (COLS + 1);
    const boardH = HEX * 1.5 * (ROWS + 1);
    const availW = w * (w > 900 ? boardLeftFrac + 0.08 : 0.96);
    const availH = h * (w > 700 ? 0.92 : 0.62);
    this.scale = Math.min(availW / boardW, availH / boardH);
    this.scale = Math.max(0.45, Math.min(1.15, this.scale));
    this.ox = w * boardLeftFrac * 0.5 + (w * (w > 900 ? boardLeftFrac : 1) - boardW * this.scale) / 2 - HEX * Math.sqrt(3) * 0.5;
    this.oy = (h * (w > 700 ? 0.94 : 0.6) - boardH * this.scale) / 2 + HEX;
    if (w <= 700) this.oy = h * 0.06 + HEX;
  }

  toScreen(q: number, r: number): { x: number; y: number } {
    const p = hexToPixel(q, r);
    return { x: this.ox + p.x * this.scale, y: this.oy + p.y * this.scale };
  }

  toHex(sx: number, sy: number): { q: number; r: number } {
    return pixelToHex((sx - this.ox) / this.scale, (sy - this.oy) / this.scale);
  }

  // ------- effects spawners -------
  spawnBeam(x1: number, y1: number, x2: number, y2: number, color: string, width = 3) {
    this.beams.push({ x1, y1, x2, y2, life: 0.35, max: 0.35, color, width });
  }
  spawnTracers(x1: number, y1: number, x2: number, y2: number, color: string, n = 5) {
    for (let i = 0; i < n; i++) {
      this.tracers.push({ x1, y1, x2, y2, t: -i * 0.06, speed: 2.6, color });
    }
  }
  spawnTorp(x1: number, y1: number, x2: number, y2: number, color: string) {
    this.torps.push({ x1, y1, x2, y2, t: 0, color, trail: [] });
  }
  spawnExplosion(x: number, y: number, big: boolean, color: string) {
    this.flashes.push({ x, y, life: big ? 0.5 : 0.3, max: big ? 0.5 : 0.3, r: big ? HEX * 2.4 : HEX * 1.1, color: '#fff3d6' });
    const n = big ? 46 : 16;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (big ? 90 : 50) * (0.3 + Math.random());
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.5 + Math.random() * 0.6,
        max: 1.1,
        size: big ? 2 + Math.random() * 3 : 1 + Math.random() * 2,
        color: Math.random() < 0.5 ? color : '#ffb454',
        kind: 'spark',
      });
    }
    for (let i = 0; i < (big ? 14 : 5); i++) {
      const a = Math.random() * Math.PI * 2;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * 20,
        vy: Math.sin(a) * 20 - 10,
        life: 0.9 + Math.random() * 0.8,
        max: 1.7,
        size: 6 + Math.random() * 10,
        color: 'rgba(120,110,100,0.5)',
        kind: 'smoke',
      });
    }
    this.shake = Math.min(14, this.shake + (big ? 10 : 3));
  }
  spawnWreck(x: number, y: number, heading: number, color: string) {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const pts: number[] = [];
      const n = 3 + Math.floor(Math.random() * 3);
      for (let j = 0; j < n; j++) {
        const rr = 4 + Math.random() * 9;
        const aa = (j / n) * Math.PI * 2;
        pts.push(Math.cos(aa) * rr, Math.sin(aa) * rr);
      }
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * (30 + Math.random() * 50),
        vy: Math.sin(a) * (30 + Math.random() * 50),
        life: 1.6 + Math.random(),
        max: 2.6,
        size: 1,
        color,
        kind: 'frag',
        rot: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 4,
        pts,
      });
    }
    this.spawnExplosion(x, y, true, color);
  }
  spawnDice(x: number, y: number, rolls: Array<{ roll: number; hit: boolean; crit: boolean; intercept?: boolean }>) {
    rolls.forEach((r, i) => {
      this.dice.push({ x: x + (i - (rolls.length - 1) / 2) * 18, y: y - 26, roll: r.roll, hit: r.hit, crit: r.crit, intercept: !!r.intercept, t: 0, delay: i * 0.09 });
    });
  }

  // ------- main draw -------
  draw(b: BattleState | null, ui: UIState | null, dt: number) {
    this.time += dt;
    const ctx = this.ctx;
    const { w, h } = this;
    ctx.save();
    // background
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#05070f');
    grad.addColorStop(0.55, '#0a0e1d');
    grad.addColorStop(1, '#070a14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // stars
    for (const s of this.stars) {
      const tw = 0.6 + 0.4 * Math.sin(this.time * 1.3 + s.tw);
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = '#cfe3ff';
      ctx.fillRect(s.x * w, s.y * h, s.s, s.s);
    }
    ctx.globalAlpha = 1;

    // nebula drift — richer backdrop when no battle is on the table
    if (!b) {
      const blobs = [
        { x: 0.22 * w, y: 0.3 * h, r: 0.5 * Math.min(w, h), c: '46,140,120' },
        { x: 0.78 * w, y: 0.65 * h, r: 0.55 * Math.min(w, h), c: '190,110,50' },
        { x: 0.55 * w, y: 0.15 * h, r: 0.4 * Math.min(w, h), c: '90,80,160' },
      ];
      for (let i = 0; i < blobs.length; i++) {
        const bl = blobs[i];
        const dx = Math.sin(this.time * 0.05 + i * 2.1) * 18;
        const g = ctx.createRadialGradient(bl.x + dx, bl.y, 0, bl.x + dx, bl.y, bl.r);
        g.addColorStop(0, `rgba(${bl.c},0.16)`);
        g.addColorStop(1, `rgba(${bl.c},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }

    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= Math.pow(0.001, dt);
      if (this.shake < 0.2) this.shake = 0;
    }

    if (b) {
      this.drawBoard(b, ui);
      this.drawShips(b, ui);
      this.drawEffects(dt);
    }
    ctx.restore();
  }

  private hexPath(q: number, r: number, inset = 0) {
    const p = this.toScreen(q, r);
    const s = (HEX - inset) * this.scale;
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 30);
      const x = p.x + s * Math.cos(a);
      const y = p.y + s * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  private drawBoard(b: BattleState, ui: UIState | null) {
    const ctx = this.ctx;
    // hex cells
    for (const hx of b.hexes.values()) {
      this.hexPath(hx.q, hx.r, 1);
      ctx.fillStyle = 'rgba(30,40,66,0.35)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,120,180,0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // nebulae
    for (const hx of b.hexes.values()) {
      if (hx.kind !== 'nebula') continue;
      const p = this.toScreen(hx.q, hx.r);
      const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, HEX * 1.6 * this.scale);
      const pulse = 0.5 + 0.12 * Math.sin(this.time * 1.7 + hx.q);
      g.addColorStop(0, `rgba(150,90,220,${0.34 * pulse})`);
      g.addColorStop(0.6, `rgba(90,60,180,${0.2 * pulse})`);
      g.addColorStop(1, 'rgba(60,40,140,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, HEX * 1.6 * this.scale, 0, 7);
      ctx.fill();
    }
    // rocks & moon
    for (const hx of b.hexes.values()) {
      if (hx.kind !== 'rock' && hx.kind !== 'moon') continue;
      let shape = this.rockShapes.get(key(hx.q, hx.r));
      if (!shape) {
        shape = [];
        const n = 7 + Math.floor(this._rng() * 4);
        for (let i = 0; i < n; i++) shape.push(0.55 + this._rng() * 0.45);
        this.rockShapes.set(key(hx.q, hx.r), shape);
      }
      const p = this.toScreen(hx.q, hx.r);
      const base = (hx.kind === 'moon' ? HEX * 0.85 : HEX * 0.62) * this.scale;
      ctx.beginPath();
      const n = shape.length;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.3;
        const rr = base * shape[i];
        const x = p.x + Math.cos(a) * rr;
        const y = p.y + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(p.x - base, p.y - base, p.x + base, p.y + base);
      if (hx.kind === 'moon') {
        g.addColorStop(0, '#8b93a8');
        g.addColorStop(1, '#3a4152');
      } else {
        g.addColorStop(0, '#6d6a63');
        g.addColorStop(1, '#33312d');
      }
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.stroke();
      // craters
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.arc(p.x + base * 0.25, p.y - base * 0.15, base * 0.18, 0, 7);
      ctx.arc(p.x - base * 0.3, p.y + base * 0.3, base * 0.13, 0, 7);
      ctx.fill();
    }
    // spires
    for (const sp of b.spires) {
      const p = this.toScreen(sp.q, sp.r);
      const s = this.scale;
      const c = sp.controller ? FACTIONS[sp.controller].color : '#9aa7c9';
      // control pulse ring
      const pr = ((this.time * 0.7) % 1);
      ctx.strokeStyle = c;
      ctx.globalAlpha = (1 - pr) * 0.5;
      ctx.lineWidth = 2;
      this.hexPath(sp.q, sp.r, 4 - pr * 10);
      ctx.stroke();
      ctx.globalAlpha = 1;
      // obelisk
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - HEX * 0.95 * s);
      ctx.lineTo(p.x + HEX * 0.34 * s, p.y + HEX * 0.5 * s);
      ctx.lineTo(p.x - HEX * 0.34 * s, p.y + HEX * 0.5 * s);
      ctx.closePath();
      const g = ctx.createLinearGradient(p.x, p.y - HEX * s, p.x, p.y + HEX * 0.5 * s);
      g.addColorStop(0, '#dfe8ff');
      g.addColorStop(1, '#4a5570');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,14,25,0.6)';
      ctx.stroke();
      // glow tip
      ctx.fillStyle = c;
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(this.time * 3);
      ctx.beginPath();
      ctx.arc(p.x, p.y - HEX * 0.95 * s, 3.4 * s, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // reach highlight + path
    if (ui && ui.reach && ui.selectedId != null) {
      const ship = b.ships.find((s) => s.id === ui.selectedId);
      if (ship && ship.alive) {
        for (const n of ui.reach.values()) {
          const info = b.hexes.get(key(n.q, n.r));
          if (!info) continue;
          const occupied = b.ships.some((s) => s.alive && s.id !== ship.id && s.q === n.q && s.r === n.r);
          if (occupied || info.kind === 'rock' || info.kind === 'moon') continue;
          this.hexPath(n.q, n.r, 3);
          ctx.fillStyle = n.cost === 0 ? 'rgba(120,200,255,0.10)' : 'rgba(120,200,255,0.16)';
          ctx.fill();
        }
        if (ui.pathSteps && ui.pathSteps.length) {
          const pts = [{ x: this.toScreen(ship.q, ship.r).x, y: this.toScreen(ship.q, ship.r).y }];
          for (const st of ui.pathSteps) pts.push(this.toScreen(st.q, st.r));
          ctx.strokeStyle = 'rgba(140,220,255,0.85)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.stroke();
          ctx.setLineDash([]);
          const last = pts[pts.length - 1];
          ctx.fillStyle = 'rgba(140,220,255,0.9)';
          ctx.beginPath();
          ctx.arc(last.x, last.y, 4, 0, 7);
          ctx.fill();
        }
      }
    }
    // ghost orders (AI or committed)
    if (ui && ui.orders) {
      for (const [id, ord] of ui.orders) {
        const ship = b.ships.find((s) => s.id === id);
        if (!ship || !ship.alive) continue;
        if (ship.q === ord.q && ship.r === ord.r) continue;
        ctx.globalAlpha = 0.35;
        this.drawShipShape(ship, this.toScreen(ord.q, ord.r), ord.heading, 0.8);
        ctx.globalAlpha = 1;
      }
    }
    // targeting line from selected ship to target
    if (ui && ui.selectedId != null && ui.targetId != null) {
      const ship = b.ships.find((s) => s.id === ui.selectedId);
      const target = b.ships.find((s) => s.id === ui.targetId && s.alive);
      if (ship && target && ship.alive) {
        const a = this.toScreen(ship.q, ship.r);
        const t = this.toScreen(target.q, target.r);
        ctx.strokeStyle = 'rgba(255,120,110,0.8)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
        ctx.setLineDash([]);
        // arc cone preview
        const col = FACTIONS[ship.side].color;
        ctx.globalAlpha = 0.10;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        const range = Math.max(...ship.weapons.map((w) => w.rangeMax)) * HEX * this.scale;
        const ha = (ship.heading * Math.PI) / 3;
        ctx.arc(a.x, a.y, range, ha - Math.PI / 3, ha + Math.PI / 3);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    // hover hex
    if (ui && ui.hoverHex && b.hexes.has(key(ui.hoverHex.q, ui.hoverHex.r))) {
      this.hexPath(ui.hoverHex.q, ui.hoverHex.r, 2);
      ctx.strokeStyle = 'rgba(200,225,255,0.5)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  private drawShips(b: BattleState, ui: UIState | null) {
    const ctx = this.ctx;
    for (const ship of b.ships) {
      if (!ship.alive) {
        if (!ship.dead) ship.dead = false;
        continue;
      }
      const p = this.toScreen(ship.q, ship.r);
      const sel = ui && ui.selectedId === ship.id;
      const ordered = ui && ui.orders && ui.orders.has(ship.id);
      // selection ring
      if (sel) {
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, HEX * 0.95 * this.scale, 0, 7);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
      if (ordered && !sel) {
        ctx.strokeStyle = FACTIONS[ship.side].color;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, HEX * 0.85 * this.scale, 0, 7);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // target ring
      if (ui && ui.targetId === ship.id) {
        ctx.strokeStyle = '#ff7a6d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, HEX * 1.0 * this.scale, this.time * 2, this.time * 2 + 1.4);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p.x, p.y, HEX * 1.0 * this.scale, this.time * 2 + Math.PI, this.time * 2 + Math.PI + 1.4);
        ctx.stroke();
      }
      this.drawShipShape(ship, p, ship.heading, 1);
      // shield flash
      if (ship.flash > 0) {
        ctx.globalAlpha = Math.min(1, ship.flash * 2);
        ctx.strokeStyle = ship.side === 'verdance' ? '#8ff5d2' : '#9fc4ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, HEX * 0.8 * this.scale, 0, 7);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ship.flash -= 0.016;
      }
      if (ship.hurt > 0) {
        ctx.globalAlpha = Math.min(1, ship.hurt);
        ctx.fillStyle = 'rgba(255,80,60,0.5)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, HEX * 0.6 * this.scale, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 1;
        ship.hurt -= 0.03;
      }
      // bars
      this.drawBars(ship, p);
    }
  }

  private drawBars(ship: Ship, p: { x: number; y: number }) {
    const ctx = this.ctx;
    const s = this.scale;
    const bw = HEX * 1.3 * s;
    const bh = 4 * s;
    const x = p.x - bw / 2;
    const y = p.y - HEX * 1.15 * s;
    // hull
    ctx.fillStyle = 'rgba(8,12,20,0.75)';
    ctx.fillRect(x - 1, y - 1, bw + 2, bh + 2 + (ship.shieldMax > 0 ? bh + 2 : 0));
    const hpf = Math.max(0, ship.hull / ship.hullMax);
    ctx.fillStyle = hpf > 0.5 ? '#7dd06f' : hpf > 0.25 ? '#e8c34a' : '#e5533c';
    ctx.fillRect(x, y, bw * hpf, bh);
    if (ship.shieldMax > 0) {
      const spf = Math.max(0, ship.shield / ship.shieldMax);
      ctx.fillStyle = ship.side === 'verdance' ? '#67e8c0' : '#7fb2ff';
      ctx.fillRect(x, y + bh + 2, bw * spf, bh);
    }
  }

  private drawShipShape(ship: Ship, p: { x: number; y: number }, heading: number, alpha: number) {
    const ctx = this.ctx;
    const s = this.scale;
    const fac = FACTIONS[ship.side];
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate((heading * Math.PI) / 3);
    ctx.globalAlpha = alpha;
    const L = HEX * s;
    // engine glow
    const eg = ctx.createRadialGradient(-L * 0.75, 0, 1, -L * 0.75, 0, L * 0.5);
    eg.addColorStop(0, fac.color);
    eg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = eg;
    ctx.globalAlpha = alpha * (0.5 + 0.2 * Math.sin(this.time * 6 + ship.id));
    ctx.beginPath();
    ctx.arc(-L * 0.75, 0, L * 0.5, 0, 7);
    ctx.fill();
    ctx.globalAlpha = alpha;

    const body = ctx.createLinearGradient(0, -L * 0.5, 0, L * 0.5);
    body.addColorStop(0, this.lighten(fac.color, 0.25));
    body.addColorStop(0.5, fac.color);
    body.addColorStop(1, this.darken(fac.color, 0.35));
    ctx.fillStyle = body;
    ctx.strokeStyle = 'rgba(8,12,22,0.85)';
    ctx.lineWidth = 1.4;

    if (ship.cls === 'capital') {
      ctx.beginPath();
      ctx.moveTo(L * 0.95, 0);
      ctx.lineTo(L * 0.45, -L * 0.42);
      ctx.lineTo(-L * 0.7, -L * 0.42);
      ctx.lineTo(-L * 0.85, -L * 0.2);
      ctx.lineTo(-L * 0.85, L * 0.2);
      ctx.lineTo(-L * 0.7, L * 0.42);
      ctx.lineTo(L * 0.45, L * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // battery pods
      ctx.fillStyle = this.darken(fac.color, 0.15);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(-L * 0.15, side * L * 0.42 - (side < 0 ? L * 0.18 : 0), L * 0.5, L * 0.18, 3);
        ctx.fill();
        ctx.stroke();
      }
      // lance tip
      ctx.strokeStyle = fac.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(L * 0.55, 0);
      ctx.lineTo(L * 0.95, 0);
      ctx.stroke();
    } else if (ship.cls === 'cruiser') {
      ctx.beginPath();
      ctx.moveTo(L * 0.8, 0);
      ctx.lineTo(L * 0.25, -L * 0.38);
      ctx.lineTo(-L * 0.65, -L * 0.3);
      ctx.lineTo(-L * 0.75, 0);
      ctx.lineTo(-L * 0.65, L * 0.3);
      ctx.lineTo(L * 0.25, L * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = this.darken(fac.color, 0.15);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(-L * 0.2, side * L * 0.34 - (side < 0 ? L * 0.12 : 0), L * 0.4, L * 0.12, 3);
        ctx.fill();
      }
    } else if (ship.cls === 'frigate') {
      ctx.beginPath();
      ctx.moveTo(L * 0.85, 0);
      ctx.lineTo(L * 0.1, -L * 0.3);
      ctx.lineTo(-L * 0.6, -L * 0.22);
      ctx.lineTo(-L * 0.7, 0);
      ctx.lineTo(-L * 0.6, L * 0.22);
      ctx.lineTo(L * 0.1, L * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = fac.accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(L * 0.5, 0);
      ctx.lineTo(L * 0.85, 0);
      ctx.stroke();
    } else {
      // corvette
      ctx.beginPath();
      ctx.moveTo(L * 0.75, 0);
      ctx.lineTo(0, -L * 0.26);
      ctx.lineTo(-L * 0.55, -L * 0.18);
      ctx.lineTo(-L * 0.6, 0);
      ctx.lineTo(-L * 0.55, L * 0.18);
      ctx.lineTo(0, L * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#20242f';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(L * 0.15, side * L * 0.14, L * 0.09, 0, 7);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private lighten(hex: string, f: number): string {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, ((n >> 16) & 255) + 255 * f) | 0;
    const g = Math.min(255, ((n >> 8) & 255) + 255 * f) | 0;
    const b = Math.min(255, (n & 255) + 255 * f) | 0;
    return `rgb(${r},${g},${b})`;
  }
  private darken(hex: string, f: number): string {
    const n = parseInt(hex.slice(1), 16);
    const r = ((n >> 16) & 255) * (1 - f) | 0;
    const g = ((n >> 8) & 255) * (1 - f) | 0;
    const b = (n & 255) * (1 - f) | 0;
    return `rgb(${r},${g},${b})`;
  }

  private drawEffects(dt: number) {
    const ctx = this.ctx;
    const s = this.scale;
    // beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const bm = this.beams[i];
      bm.life -= dt;
      if (bm.life <= 0) {
        this.beams.splice(i, 1);
        continue;
      }
      const a = bm.life / bm.max;
      ctx.globalAlpha = a;
      ctx.strokeStyle = bm.color;
      ctx.lineWidth = bm.width * (0.5 + a);
      ctx.shadowColor = bm.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
    // tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.t += dt * t.speed;
      if (t.t > 1) {
        this.tracers.splice(i, 1);
        continue;
      }
      if (t.t < 0) continue;
      const x = t.x1 + (t.x2 - t.x1) * t.t;
      const y = t.y1 + (t.y2 - t.y1) * t.t;
      ctx.fillStyle = t.color;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, 2.4 * s, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - (t.x2 - t.x1) * 0.06, y - (t.y2 - t.y1) * 0.06);
      ctx.strokeStyle = t.color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // torpedoes
    for (let i = this.torps.length - 1; i >= 0; i--) {
      const tp = this.torps[i];
      tp.t += dt * 0.9;
      const x = tp.x1 + (tp.x2 - tp.x1) * tp.t;
      const y = tp.y1 + (tp.y2 - tp.y1) * tp.t;
      tp.trail.push({ x, y, a: 1 });
      if (tp.trail.length > 14) tp.trail.shift();
      for (const seg of tp.trail) {
        seg.a -= dt * 1.4;
        if (seg.a > 0) {
          ctx.globalAlpha = seg.a * 0.5;
          ctx.fillStyle = '#ffb454';
          ctx.beginPath();
          ctx.arc(seg.x, seg.y, 2.2 * s, 0, 7);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (tp.t >= 1) {
        this.spawnExplosion(tp.x2, tp.y2, false, tp.color);
        this.torps.splice(i, 1);
        continue;
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x, y, 3 * s, 0, 7);
      ctx.fill();
      ctx.fillStyle = tp.color;
      ctx.beginPath();
      ctx.arc(x, y, 1.8 * s, 0, 7);
      ctx.fill();
    }
    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - dt * 1.5;
      p.vy *= 1 - dt * 1.5;
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      if (p.kind === 'frag') {
        p.rot! += p.vr! * dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot!);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        const pts = p.pts!;
        ctx.moveTo(pts[0], pts[1]);
        for (let j = 2; j < pts.length; j += 2) ctx.lineTo(pts[j], pts[j + 1]);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'smoke') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, 7);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    }
    // flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.flashes.splice(i, 1);
        continue;
      }
      const a = f.life / f.max;
      ctx.globalAlpha = a * 0.9;
      const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, f.r * (1.3 - a * 0.5) * s);
      g.addColorStop(0, f.color);
      g.addColorStop(0.4, 'rgba(255,170,80,0.8)');
      g.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r * (1.3 - a * 0.5) * s, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // dice
    for (let i = this.dice.length - 1; i >= 0; i--) {
      const d = this.dice[i];
      d.t += dt;
      if (d.t < d.delay) continue;
      const local = d.t - d.delay;
      if (local > 1.6) {
        this.dice.splice(i, 1);
        continue;
      }
      const pop = Math.min(1, local / 0.18);
      const size = Math.max(0, 15 * s * (0.6 + 0.4 * pop) * (local > 1.2 ? 1 - (local - 1.2) / 0.4 : 1));
      if (size < 0.5) continue;
      const y = d.y - (1 - pop) * 10 - Math.sin(Math.min(local, 0.5) * Math.PI) * 6;
      ctx.save();
      ctx.translate(d.x, y);
      ctx.globalAlpha = Math.min(1, pop * 2) * (local > 1.2 ? Math.max(0, 1 - (local - 1.2) / 0.4) : 1);
      ctx.fillStyle = d.crit ? '#ffd76a' : d.hit ? '#eef4ff' : '#5a6478';
      ctx.beginPath();
      ctx.roundRect(-size / 2, -size / 2, size, size, 3 * s);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,14,22,0.8)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // pips
      ctx.fillStyle = d.crit ? '#7a4a00' : d.hit ? '#1c2740' : '#c6cede';
      const pips: Record<number, Array<[number, number]>> = {
        1: [[0, 0]],
        2: [[-0.22, -0.22], [0.22, 0.22]],
        3: [[-0.22, -0.22], [0, 0], [0.22, 0.22]],
        4: [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]],
        5: [[-0.22, -0.22], [0.22, -0.22], [0, 0], [-0.22, 0.22], [0.22, 0.22]],
        6: [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0], [0.22, 0], [-0.22, 0.22], [0.22, 0.22]],
      };
      for (const [px, py] of pips[d.roll] || pips[1]) {
        ctx.beginPath();
        ctx.arc(px * size, py * size, size * 0.09, 0, 7);
        ctx.fill();
      }
      if (d.crit) {
        ctx.fillStyle = '#ffd76a';
        ctx.font = `bold ${9 * s}px system-ui`;
        ctx.textAlign = 'center';
        ctx.fillText('CRIT', 0, -size * 0.75);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}