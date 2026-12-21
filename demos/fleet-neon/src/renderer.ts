import { FACTIONS, SCENARIOS, SHIP_CLASSES, WORLD_H, WORLD_W } from './data';
import { canFireWeapon, evaluateFiringOdds } from './combat';
import {
  arcCenterOffset,
  clamp,
  DEG2RAD,
  dist,
  getMovementEnvelope,
} from './geometry';
import type {
  BattleState,
  CommandOrder,
  FiringOdds,
  ManoeuvrePath,
  OrdnanceToken,
  PlanetFeature,
  Ship,
  Vec2,
  WeaponSpec,
} from './types';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  glow?: boolean;
  shape?: 'dot' | 'shard' | 'ring';
  rot?: number;
  vrot?: number;
}

interface BeamEffect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  coreColor: string;
  width: number;
  life: number;
  maxLife: number;
}

interface ArcFlashEffect {
  x: number;
  y: number;
  startAngle: number;
  endAngle: number;
  range: number;
  color: string;
  life: number;
  maxLife: number;
}

interface WakeTrail {
  points: Vec2[];
  color: string;
  life: number;
  maxLife: number;
}

interface ProjectileEffect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  delay: number;
  duration: number;
  elapsed: number;
  size: number;
  onArrive?: () => void;
  arrived: boolean;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface HoverPreviewState {
  worldX: number;
  worldY: number;
  hoveredShipId: string | null;
  movePreview: ManoeuvrePath | null;
  hoveredTargetOdds: { weapon: WeaponSpec; odds: FiringOdds }[] | null;
  selectedWeaponId: string | null;
}

export interface CameraTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export class BattleRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private bgCache: HTMLCanvasElement | null = null;
  private bgScenarioId: string | null = null;

  private particles: Particle[] = [];
  private beams: BeamEffect[] = [];
  private projectiles: ProjectileEffect[] = [];
  private texts: FloatingText[] = [];
  private arcFlashes: ArcFlashEffect[] = [];
  private wakes: WakeTrail[] = [];
  private shakeTimer = 0;
  private shakeMagnitude = 0;
  private elapsed = 0;

  public camera: CameraTransform = { scale: 1, offsetX: 0, offsetY: 0, width: 1440, height: 900 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || window.innerWidth));
    const h = Math.max(240, Math.round(rect.height || window.innerHeight));
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Reserve crisp framing padding around the 1680x920 widescreen war table
    const padTop = w < 640 ? 60 : 52;
    const padBottom = w < 640 ? 126 : 102;
    const padSide = w < 640 ? 6 : 14;

    const availW = Math.max(200, w - padSide * 2);
    const availH = Math.max(160, h - padTop - padBottom);
    const scale = Math.min(availW / WORLD_W, availH / WORLD_H);
    const offsetX = (w - WORLD_W * scale) * 0.5;
    const offsetY = padTop + (availH - WORLD_H * scale) * 0.5;

    this.camera = { scale, offsetX, offsetY, width: w, height: h };
  }

  screenToWorld(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.camera.offsetX) / this.camera.scale,
      y: (sy - this.camera.offsetY) / this.camera.scale,
    };
  }

  clearEffects(): void {
    this.particles = [];
    this.beams = [];
    this.projectiles = [];
    this.texts = [];
    this.arcFlashes = [];
    this.wakes = [];
    this.shakeTimer = 0;
  }

  spawnWakeTrail(points: Vec2[], faction: Ship['faction']): void {
    this.wakes.push({
      points: points.map((p) => ({ ...p })),
      color: FACTIONS[faction].accent,
      life: 2.2,
      maxLife: 2.2,
    });
  }

  addShake(magnitude: number, duration = 0.28): void {
    this.shakeMagnitude = Math.max(this.shakeMagnitude, magnitude);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  spawnFloatingText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.texts.push({
      x,
      y,
      vy: -34,
      text,
      color,
      life: 1.55,
      maxLife: 1.55,
      scale,
    });
  }

  spawnShieldRipple(ship: Ship, fromX: number, fromY: number): void {
    ship.shieldFlashTimer = 0.55;
    ship.shieldHitAngle = Math.atan2(fromY - ship.y, fromX - ship.x);
    const col = FACTIONS[ship.faction].accent;
    for (let i = 0; i < 10; i++) {
      const a = ship.shieldHitAngle + (Math.random() - 0.5) * 1.3;
      const sp = 45 + Math.random() * 80;
      const r = SHIP_CLASSES[ship.classId].radius + 6;
      this.particles.push({
        x: ship.x + Math.cos(a) * r,
        y: ship.y + Math.sin(a) * r,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        size: 2.5 + Math.random() * 2,
        color: col,
        glow: true,
        shape: 'dot',
      });
    }
  }

  spawnImpactBurst(x: number, y: number, color: string, count = 16): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 35 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.35 + Math.random() * 0.45,
        maxLife: 0.8,
        size: 2 + Math.random() * 3.5,
        color: i % 3 === 0 ? '#fff7d6' : color,
        glow: true,
        shape: i % 2 === 0 ? 'shard' : 'dot',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10,
      });
    }
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.36,
      maxLife: 0.36,
      size: 8,
      color,
      glow: true,
      shape: 'ring',
    });
  }

  spawnShipExplosion(ship: Ship): void {
    const isCap = SHIP_CLASSES[ship.classId].size === 'capital';
    const count = isCap ? 58 : 34;
    this.addShake(isCap ? 11 : 6.5, isCap ? 0.55 : 0.35);

    const colors = ['#fffbeb', '#fbbf24', '#f97316', '#ef4444', FACTIONS[ship.faction].accent];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 25 + Math.random() * (isCap ? 210 : 150);
      this.particles.push({
        x: ship.x + (Math.random() - 0.5) * 18,
        y: ship.y + (Math.random() - 0.5) * 18,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.65 + Math.random() * 0.85,
        maxLife: 1.5,
        size: 2.5 + Math.random() * (isCap ? 6 : 4),
        color: colors[i % colors.length]!,
        glow: i % 2 === 0,
        shape: i % 3 === 0 ? 'shard' : 'dot',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
      });
    }
    // Dual expanding shockwave rings
    this.particles.push({
      x: ship.x,
      y: ship.y,
      vx: 0,
      vy: 0,
      life: 0.68,
      maxLife: 0.68,
      size: isCap ? 26 : 18,
      color: '#fde68a',
      glow: true,
      shape: 'ring',
    });
    this.particles.push({
      x: ship.x,
      y: ship.y,
      vx: 0,
      vy: 0,
      life: 0.9,
      maxLife: 0.9,
      size: isCap ? 14 : 10,
      color: FACTIONS[ship.faction].accent,
      glow: true,
      shape: 'ring',
    });
  }

  spawnWeaponFireVfx(
    attacker: Ship,
    weapon: WeaponSpec,
    target: Ship,
    hits: number,
    misses: number,
    shieldDmg: number,
    hullDmg: number,
    destroyed: boolean,
    crits: string[],
  ): void {
    const spec = SHIP_CLASSES[attacker.classId];
    const cos = Math.cos(attacker.angle);
    const sin = Math.sin(attacker.angle);

    // Compute weapon mount origin on hull
    let ox = attacker.x + cos * (spec.length * 0.42);
    let oy = attacker.y + sin * (spec.length * 0.42);
    if (weapon.arc === 'port') {
      ox = attacker.x + sin * (spec.beam * 0.48);
      oy = attacker.y - cos * (spec.beam * 0.48);
    } else if (weapon.arc === 'starboard') {
      ox = attacker.x - sin * (spec.beam * 0.48);
      oy = attacker.y + cos * (spec.beam * 0.48);
    }

    const facColor = attacker.faction === 'solaris' ? '#fbbf24' : '#f472b6';
    const coreColor = attacker.faction === 'solaris' ? '#fffbeb' : '#fdf2f8';

    // Briefly flash the weapon's firing arc cone so broadsides & lances read unmistakably on the war table
    if (weapon.arc !== 'all') {
      const center = attacker.angle + arcCenterOffset(weapon.arc);
      const half = weapon.halfAngleDeg * DEG2RAD;
      this.arcFlashes.push({
        x: attacker.x,
        y: attacker.y,
        startAngle: center - half,
        endAngle: center + half,
        range: Math.min(weapon.range, dist(attacker.x, attacker.y, target.x, target.y) + 60),
        color: weapon.kind === 'lance' ? '#fbbf24' : FACTIONS[attacker.faction].accent,
        life: 0.55,
        maxLife: 0.55,
      });
    }

    if (weapon.kind === 'lance') {
      this.beams.push({
        x1: ox,
        y1: oy,
        x2: target.x + (hits === 0 ? (Math.random() - 0.5) * 42 : 0),
        y2: target.y + (hits === 0 ? (Math.random() - 0.5) * 42 : 0),
        color: attacker.faction === 'solaris' ? '#f59e0b' : '#ec4899',
        coreColor,
        width: spec.size === 'capital' ? 9 : 6.5,
        life: 0.62,
        maxLife: 0.62,
      });
      this.spawnImpactBurst(ox, oy, facColor, 8);
      this.applyHitFeedback(target, ox, oy, shieldDmg, hullDmg, destroyed, crits, facColor);
      return;
    }

    // Macro-battery multi-shell salvo with bright hull muzzle flashes!
    const totalBolts = Math.min(8, Math.max(2, hits + misses));
    let triggeredFeedback = false;
    for (let i = 0; i < totalBolts; i++) {
      const isHit = i < hits;
      const along = ((i / Math.max(1, totalBolts - 1)) - 0.5) * (spec.length * 0.45);
      const sx = ox + cos * along;
      const sy = oy + sin * along;
      // Muzzle flash spark at firing gun mount
      this.particles.push({
        x: sx,
        y: sy,
        vx: (Math.random() - 0.5) * 30,
        vy: (Math.random() - 0.5) * 30,
        life: 0.16 + i * 0.03,
        maxLife: 0.28,
        size: spec.size === 'capital' ? 5.5 : 4,
        color: '#fffbeb',
        glow: true,
        shape: 'dot',
      });
      const spread = isHit ? 14 : 52;
      const tx = target.x + (Math.random() - 0.5) * spread + (isHit ? 0 : (Math.random() > 0.5 ? 24 : -24));
      const ty = target.y + (Math.random() - 0.5) * spread + (isHit ? 0 : (Math.random() > 0.5 ? 24 : -24));

      const isFeedbackBolt = !triggeredFeedback && (isHit || i === totalBolts - 1);
      if (isFeedbackBolt) triggeredFeedback = true;

      this.projectiles.push({
        x1: sx,
        y1: sy,
        x2: tx,
        y2: ty,
        color: facColor,
        delay: i * 0.048,
        duration: 0.24,
        elapsed: 0,
        size: spec.size === 'capital' ? 4.2 : 3.2,
        arrived: false,
        onArrive: isFeedbackBolt
          ? () => this.applyHitFeedback(target, ox, oy, shieldDmg, hullDmg, destroyed, crits, facColor)
          : () => {
              if (isHit) this.spawnImpactBurst(tx, ty, facColor, 5);
            },
      });
    }
  }

  public applyHitFeedback(
    target: Ship,
    fromX: number,
    fromY: number,
    shieldDmg: number,
    hullDmg: number,
    destroyed: boolean,
    crits: string[],
    color: string,
  ): void {
    if (shieldDmg > 0) {
      this.spawnShieldRipple(target, fromX, fromY);
      this.spawnFloatingText(target.x, target.y - 26, `−${shieldDmg} SHD`, '#38d9c0', 0.95);
    }
    if (hullDmg > 0) {
      target.flashTimer = 0.34;
      this.spawnImpactBurst(target.x, target.y, '#fb923c', 16);
      this.addShake(hullDmg >= 3 ? 6 : 3, 0.22);
      this.spawnFloatingText(
        target.x,
        target.y - (shieldDmg > 0 ? 46 : 26),
        `−${hullDmg} HULL`,
        '#fb923c',
        1.1,
      );
    }
    if (crits.length > 0 && !destroyed) {
      this.spawnFloatingText(target.x, target.y - 64, `CRIT! ${crits[0]!.split(' (')[0]}`, '#fde047', 1.15);
    }
    if (destroyed) {
      this.spawnShipExplosion(target);
      this.spawnFloatingText(target.x, target.y - 40, 'DESTROYED!', '#f87171', 1.35);
    } else if (shieldDmg === 0 && hullDmg === 0) {
      this.spawnFloatingText(target.x, target.y - 24, 'MISS', '#94a3b8', 0.85);
    } else if (color) {
      // subtle extra spark
    }
  }

  spawnFlakBurst(defender: Ship, targetX: number, targetY: number, shotDown: number): void {
    for (let i = 0; i < 4; i++) {
      this.beams.push({
        x1: defender.x + (Math.random() - 0.5) * 18,
        y1: defender.y + (Math.random() - 0.5) * 18,
        x2: targetX + (Math.random() - 0.5) * 26,
        y2: targetY + (Math.random() - 0.5) * 26,
        color: '#38bdf8',
        coreColor: '#ffffff',
        width: 2.5,
        life: 0.26,
        maxLife: 0.26,
      });
    }
    if (shotDown > 0) {
      this.spawnFloatingText(defender.x, defender.y - 34, `FLAK −${shotDown}`, '#7dd3fc', 0.92);
    }
  }

  update(dt: number, state: BattleState | null): void {
    this.elapsed += dt;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer === 0) this.shakeMagnitude = 0;
    }

    // Update ships visual timers & crippled embers
    if (state) {
      for (const s of state.ships) {
        if (s.flashTimer > 0) s.flashTimer = Math.max(0, s.flashTimer - dt);
        if (s.shieldFlashTimer > 0) s.shieldFlashTimer = Math.max(0, s.shieldFlashTimer - dt);
        if (!s.destroyed && s.hull <= s.maxHull * 0.5 && Math.random() < dt * 7) {
          this.particles.push({
            x: s.x + (Math.random() - 0.5) * 22,
            y: s.y + (Math.random() - 0.5) * 22,
            vx: (Math.random() - 0.5) * 20,
            vy: (Math.random() - 0.5) * 20 - 8,
            life: 0.5 + Math.random() * 0.4,
            maxLife: 0.9,
            size: 1.8 + Math.random() * 2,
            color: Math.random() > 0.35 ? '#fb923c' : '#fde047',
            glow: true,
            shape: 'dot',
          });
        }
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.shape === 'ring') {
        p.size += dt * 115;
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        if (p.rot !== undefined && p.vrot !== undefined) p.rot += p.vrot * dt;
      }
    }

    // Update beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i]!;
      b.life -= dt;
      if (b.life <= 0) this.beams.splice(i, 1);
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i]!;
      pr.elapsed += dt;
      if (pr.elapsed >= pr.delay + pr.duration) {
        if (!pr.arrived) {
          pr.arrived = true;
          pr.onArrive?.();
        }
        this.projectiles.splice(i, 1);
      }
    }

    // Update floating texts
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const ft = this.texts[i]!;
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= 0.95;
      if (ft.life <= 0) this.texts.splice(i, 1);
    }

    // Update firing-arc flashes & motion wakes
    for (let i = this.arcFlashes.length - 1; i >= 0; i--) {
      this.arcFlashes[i]!.life -= dt;
      if (this.arcFlashes[i]!.life <= 0) this.arcFlashes.splice(i, 1);
    }
    for (let i = this.wakes.length - 1; i >= 0; i--) {
      this.wakes[i]!.life -= dt;
      if (this.wakes[i]!.life <= 0) this.wakes.splice(i, 1);
    }
  }

  private ensureBackgroundCache(state: BattleState | null): void {
    const scenId = state?.scenarioId ?? 'title';
    if (this.bgCache && this.bgScenarioId === scenId) return;

    const c = document.createElement('canvas');
    c.width = WORLD_W;
    c.height = WORLD_H;
    const g = c.getContext('2d')!;

    // Deep abyssal star-chart backdrop
    const bgGrad = g.createRadialGradient(WORLD_W * 0.5, WORLD_H * 0.48, 80, WORLD_W * 0.5, WORLD_H * 0.5, WORLD_W * 0.72);
    bgGrad.addColorStop(0, '#0f1b2e');
    bgGrad.addColorStop(0.55, '#09111f');
    bgGrad.addColorStop(1, '#040811');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, WORLD_W, WORLD_H);

    // Soft distant galactic dust washes
    const washes = [
      { x: 340, y: 260, r: 420, c: 'rgba(42, 92, 130, 0.14)' },
      { x: 1240, y: 740, r: 440, c: 'rgba(116, 40, 96, 0.15)' },
      { x: 820, y: 480, r: 360, c: 'rgba(205, 165, 92, 0.06)' },
    ];
    for (const w of washes) {
      const rg = g.createRadialGradient(w.x, w.y, 10, w.x, w.y, w.r);
      rg.addColorStop(0, w.c);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // Deterministic decorative starfield
    let s = 133791;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const starColors = ['#e2e8f0', '#fef3c7', '#bae6fd', '#fbcfe8', '#ffffff'];
    for (let i = 0; i < 360; i++) {
      const x = rand() * WORLD_W;
      const y = rand() * WORLD_H;
      const r = rand() < 0.85 ? 0.6 + rand() * 1.1 : 1.7 + rand() * 1.2;
      const alpha = 0.22 + rand() * 0.68;
      g.fillStyle = starColors[Math.floor(rand() * starColors.length)]!;
      g.globalAlpha = alpha;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      if (r > 2.2) {
        // Subtle star cross glint
        g.strokeStyle = 'rgba(255,250,230,0.4)';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(x - 6, y);
        g.lineTo(x + 6, y);
        g.moveTo(x, y - 6);
        g.lineTo(x, y + 6);
        g.stroke();
      }
    }
    g.globalAlpha = 1;

    // Brass Astrolabe Tabletop War-Chart Grid & Rings
    g.strokeStyle = 'rgba(212, 180, 114, 0.08)';
    g.lineWidth = 1;
    const step = 160;
    for (let x = step; x < WORLD_W; x += step) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, WORLD_H);
      g.stroke();
    }
    for (let y = step; y < WORLD_H; y += step) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(WORLD_W, y);
      g.stroke();
    }

    // Concentric astrolabe range rings around center
    g.strokeStyle = 'rgba(212, 180, 114, 0.11)';
    g.setLineDash([6, 10]);
    for (const r of [220, 420, 620]) {
      g.beginPath();
      g.arc(WORLD_W * 0.5, WORLD_H * 0.5, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.setLineDash([]);

    // Sector coordinate markings along bezel
    g.fillStyle = 'rgba(212, 180, 114, 0.34)';
    g.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
    for (let i = 0; i < cols.length; i++) {
      g.fillText(`${cols[i]}0`, i * step + 10, 18);
    }
    for (let j = 1; j <= 5; j++) {
      g.fillText(`0${j}`, 10, j * step + 14);
    }

    // Outer brass war-table chart border
    g.strokeStyle = 'rgba(212, 180, 114, 0.38)';
    g.lineWidth = 2;
    g.strokeRect(4, 4, WORLD_W - 8, WORLD_H - 8);
    g.strokeStyle = 'rgba(212, 180, 114, 0.16)';
    g.lineWidth = 1;
    g.strokeRect(12, 12, WORLD_W - 24, WORLD_H - 24);

    // Corner brass brackets
    const bLen = 28;
    g.strokeStyle = 'rgba(232, 199, 130, 0.7)';
    g.lineWidth = 2.5;
    for (const [cx, cy, dx, dy] of [
      [4, 4, 1, 1],
      [WORLD_W - 4, 4, -1, 1],
      [4, WORLD_H - 4, 1, -1],
      [WORLD_W - 4, WORLD_H - 4, -1, -1],
    ] as const) {
      g.beginPath();
      g.moveTo(cx + dx * bLen, cy);
      g.lineTo(cx, cy);
      g.lineTo(cx, cy + dy * bLen);
      g.stroke();
    }

    this.bgCache = c;
    this.bgScenarioId = scenId;
  }

  render(state: BattleState | null, hover: HoverPreviewState | null, titleScenarioId?: string): void {
    const ctx = this.ctx;
    const { scale, offsetX, offsetY, width, height } = this.camera;

    // Outer war-table deep starfield frame (eliminates flat dead black bars)
    const outerGrad = ctx.createRadialGradient(width * 0.5, height * 0.5, 100, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
    outerGrad.addColorStop(0, '#0a1324');
    outerGrad.addColorStop(1, '#03060d');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(0, 0, width, height);

    this.ensureBackgroundCache(state);

    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0) {
      const decay = this.shakeTimer / 0.4;
      sx = (Math.random() - 0.5) * this.shakeMagnitude * Math.min(1, decay);
      sy = (Math.random() - 0.5) * this.shakeMagnitude * Math.min(1, decay);
    }

    ctx.save();
    ctx.translate(offsetX + sx, offsetY + sy);
    ctx.scale(scale, scale);

    // 1. Star-chart tabletop base
    if (this.bgCache) {
      ctx.drawImage(this.bgCache, 0, 0);
    }

    if (!state) {
      this.renderTitleBackdropScene(ctx, titleScenarioId);
      ctx.restore();
      return;
    }

    // 2. Terrain: Nebulae -> Relay Beacons -> Asteroids -> Planets
    for (const n of state.scenario.nebulae) this.drawNebula(ctx, n);
    for (const b of state.beacons) this.drawBeacon(ctx, b);
    for (const a of state.scenario.asteroids) this.drawAsteroidField(ctx, a);
    for (const p of state.scenario.planets) this.drawPlanet(ctx, p);

    // 2.5 Motion Wakes & Firing Arc Flashes
    this.drawWakesAndArcFlashes(ctx);

    // 3. Movement Fan & Ghost Preview (when player is plotting a manoeuvre)
    const selectedShip = state.ships.find((s) => s.id === state.selectedShipId && !s.destroyed) ?? null;
    if (selectedShip && state.subPhase === 'plot_move' && selectedShip.owner === 'player') {
      this.drawMovementFanAndPreview(ctx, selectedShip, state.pendingOrder, state, hover);
    }

    // 4. Firing Arcs (during fire_weapons phase) or Enemy Threat Arcs (when inspecting enemy ship!)
    if (selectedShip && state.subPhase === 'fire_weapons') {
      this.drawActiveFiringArcs(ctx, selectedShip, state, hover);
    } else if (!state.attractMode && hover?.hoveredShipId && !hover.movePreview) {
      const inspected = state.ships.find((s) => s.id === hover.hoveredShipId && !s.destroyed);
      if (inspected && inspected.faction !== state.playerFaction) {
        this.drawEnemyThreatArcs(ctx, inspected);
      }
    }

    // 5. Destroyed Ship Wrecks (under live ships)
    for (const s of state.ships) {
      if (s.destroyed) this.drawShipWreck(ctx, s);
    }

    // 6. Active Ships (miniatures on tabletop bases!)
    for (const s of state.ships) {
      if (!s.destroyed) {
        const isSelected = s.id === state.selectedShipId;
        const isHovered = hover?.hoveredShipId === s.id;
        this.drawShip(ctx, s, isSelected, isHovered, state);
      }
    }

    // 7. Ordnance Tokens (Torpedoes & Bombers)
    for (const ord of state.ordnance) {
      if (ord.alive) this.drawOrdnance(ctx, ord);
    }

    // 8. Firing Solution Reticles & Hover Odds Callouts (or Ship Intel Card on inspect)
    if (selectedShip && state.subPhase === 'fire_weapons' && hover?.hoveredTargetOdds && hover.hoveredTargetOdds.length > 0) {
      const target = state.ships.find((s) => s.id === hover.hoveredShipId && !s.destroyed);
      if (target) {
        this.drawFiringSolutionReticle(ctx, selectedShip, target, hover.hoveredTargetOdds);
      }
    } else if (!state.attractMode && hover?.hoveredShipId && !hover.movePreview) {
      const inspected = state.ships.find((s) => s.id === hover.hoveredShipId && !s.destroyed);
      if (inspected) {
        this.drawShipInspectTooltip(ctx, inspected);
      }
    }

    // 9. Beams, Projectiles, Particles, Floating Combat Callouts
    this.drawBeams(ctx);
    this.drawProjectiles(ctx);
    this.drawParticles(ctx);
    this.drawFloatingTexts(ctx);

    ctx.restore();
  }

  private renderTitleBackdropScene(ctx: CanvasRenderingContext2D, titleScenarioId?: string): void {
    // Showcase each scenario's signature celestial landmarks in the visible outer wings framing the title console!
    const t = this.elapsed;
    const scen = SCENARIOS.find((s) => s.id === titleScenarioId) ?? SCENARIOS[0]!;

    // Flanking nebulae in outer corners
    const wingNebulae = [
      { id: 'tn1', x: 1445, y: 215, radius: 165, hue: 'violet' as const },
      { id: 'tn2', x: 235, y: 745, radius: 155, hue: 'teal' as const },
    ];
    for (const n of wingNebulae) this.drawNebula(ctx, n);

    // Scenario-specific landmarks framed outside the central title card
    if (scen.id === 'eclipse_relay') {
      this.drawPlanet(ctx, {
        ...scen.planets[0]!,
        x: 235,
        y: 205,
        radius: 82,
        gravityRadius: 175,
      });
      this.drawAsteroidField(ctx, { ...scen.asteroids[0]!, x: 1455, y: 745 });
    } else if (scen.id === 'asteroid_gauntlet') {
      this.drawAsteroidField(ctx, { ...scen.asteroids[0]!, x: 240, y: 215 });
      this.drawAsteroidField(ctx, { ...scen.asteroids[1]!, x: 1445, y: 735 });
      this.drawBeacon(ctx, { ...scen.beacons[0]!, x: 1445, y: 215, controller: null });
    } else {
      this.drawPlanet(ctx, {
        ...scen.planets[0]!,
        x: 235,
        y: 205,
        radius: 76,
        gravityRadius: 165,
      });
      this.drawPlanet(ctx, {
        ...scen.planets[1]!,
        x: 1450,
        y: 730,
        radius: 76,
        gravityRadius: 165,
      });
    }

    // Flanking Solaris (left) & Veylan (right) armadas visible outside the glass command deck
    const demoShips: { classId: Ship['classId']; faction: Ship['faction']; x: number; y: number; a: number; scale: number }[] = [
      { classId: 'aurelia', faction: 'solaris', x: 195 + Math.sin(t * 0.35) * 14, y: 465, a: 0.06, scale: 1.28 },
      { classId: 'helios', faction: 'solaris', x: 145 + Math.cos(t * 0.4) * 12, y: 635, a: -0.12, scale: 1.2 },
      { classId: 'aegis', faction: 'solaris', x: 155 + Math.sin(t * 0.3 + 1) * 12, y: 315, a: 0.14, scale: 1.18 },
      { classId: 'cavalier', faction: 'solaris', x: 305 + Math.cos(t * 0.5) * 16, y: 545, a: -0.02, scale: 1.18 },
      { classId: 'nightveil', faction: 'veylan', x: 1485 - Math.sin(t * 0.35) * 14, y: 455, a: Math.PI - 0.06, scale: 1.28 },
      { classId: 'scythe', faction: 'veylan', x: 1535 - Math.cos(t * 0.4) * 12, y: 630, a: Math.PI + 0.12, scale: 1.2 },
      { classId: 'wraith', faction: 'veylan', x: 1525 - Math.sin(t * 0.3 + 1) * 12, y: 310, a: Math.PI - 0.14, scale: 1.18 },
      { classId: 'fang', faction: 'veylan', x: 1375 - Math.cos(t * 0.5) * 16, y: 540, a: Math.PI + 0.02, scale: 1.18 },
    ];
    for (const ds of demoShips) {
      const spec = SHIP_CLASSES[ds.classId];
      const fac = FACTIONS[ds.faction];
      ctx.save();
      ctx.translate(ds.x, ds.y);
      ctx.scale(ds.scale, ds.scale);
      ctx.strokeStyle = `${fac.accent}66`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, spec.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(ds.a);
      this.drawShipHullGeometry(ctx, ds.classId, ds.faction, spec, false, 0.9);
      ctx.restore();
    }

    // Subtle ceremonial lance exchange glimmer in the distance
    const phase = (t * 0.35) % 1;
    if (phase < 0.25) {
      const alpha = Math.sin((phase / 0.25) * Math.PI) * 0.52;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(1435, 455);
      ctx.lineTo(245, 465);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawEnemyThreatArcs(ctx: CanvasRenderingContext2D, enemy: Ship): void {
    const spec = SHIP_CLASSES[enemy.classId];
    ctx.save();
    for (const w of spec.weapons) {
      if (w.arc === 'all') continue;
      const center = enemy.angle + arcCenterOffset(w.arc);
      const half = w.halfAngleDeg * DEG2RAD;
      ctx.fillStyle = w.kind === 'lance' ? 'rgba(248, 113, 113, 0.09)' : 'rgba(244, 114, 182, 0.06)';
      ctx.strokeStyle = w.kind === 'lance' ? 'rgba(248, 113, 113, 0.42)' : 'rgba(244, 114, 182, 0.32)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(enemy.x, enemy.y);
      ctx.arc(enemy.x, enemy.y, w.range, center - half, center + half);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawWakesAndArcFlashes(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const w of this.wakes) {
      if (w.points.length < 2) continue;
      const alpha = clamp(w.life / w.maxLife, 0, 1) * 0.36;
      ctx.strokeStyle = w.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      w.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    }

    for (const f of this.arcFlashes) {
      const alpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.globalAlpha = alpha * 0.14;
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.arc(f.x, f.y, f.range, f.startAngle, f.endAngle);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = alpha * 0.45;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawNebula(ctx: CanvasRenderingContext2D, n: BattleState['scenario']['nebulae'][number]): void {
    ctx.save();
    const base = n.hue === 'violet' ? [168, 85, 247] : [45, 212, 191];
    const pulse = 0.94 + Math.sin(this.elapsed * 0.8 + n.x * 0.01) * 0.06;

    for (let i = 0; i < 3; i++) {
      const ox = Math.cos(i * 2.1 + 0.5) * (n.radius * 0.26);
      const oy = Math.sin(i * 2.1 + 0.5) * (n.radius * 0.22);
      const r = n.radius * (0.72 + i * 0.12) * pulse;
      const rg = ctx.createRadialGradient(n.x + ox, n.y + oy, 10, n.x + ox, n.y + oy, r);
      rg.addColorStop(0, `rgba(${base[0]}, ${base[1]}, ${base[2]}, 0.22)`);
      rg.addColorStop(0.6, `rgba(${base[0]}, ${base[1]}, ${base[2]}, 0.09)`);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(n.x + ox, n.y + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = `rgba(${base[0]}, ${base[1]}, ${base[2]}, 0.34)`;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = `rgba(${base[0]}, ${base[1]}, ${base[2]}, 0.72)`;
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ION NEBULA · COVER / +2 SHD', n.x, n.y + n.radius - 12);
    ctx.restore();
  }

  private drawAsteroidField(ctx: CanvasRenderingContext2D, a: BattleState['scenario']['asteroids'][number]): void {
    ctx.save();
    // Subtle dust field perimeter
    const rg = ctx.createRadialGradient(a.x, a.y, 12, a.x, a.y, a.radius * 1.15);
    rg.addColorStop(0, 'rgba(148, 134, 118, 0.14)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.radius * 1.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(203, 184, 152, 0.25)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Faceted rocky asteroids
    for (const r of a.rocks) {
      const rx = a.x + r.ox;
      const ry = a.y + r.oy;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(r.rot + this.elapsed * 0.04);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      for (let i = 0; i < r.sides; i++) {
        const ang = (i / r.sides) * Math.PI * 2;
        const rad = r.r * (0.78 + ((i * 31) % 35) / 100);
        const px = Math.cos(ang) * rad + 4;
        const py = Math.sin(ang) * rad + 5;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Rock body
      const grad = ctx.createLinearGradient(-r.r, -r.r, r.r, r.r);
      grad.addColorStop(0, '#9a8e80');
      grad.addColorStop(0.55, '#59524c');
      grad.addColorStop(1, '#2b2827');
      ctx.fillStyle = grad;
      ctx.strokeStyle = 'rgba(235, 222, 200, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < r.sides; i++) {
        const ang = (i / r.sides) * Math.PI * 2;
        const rad = r.r * (0.78 + ((i * 31) % 35) / 100);
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(220, 204, 178, 0.68)';
    ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ASTEROIDS · COVER', a.x, a.y + a.radius + 14);
    ctx.restore();
  }

  private drawPlanet(ctx: CanvasRenderingContext2D, p: PlanetFeature): void {
    ctx.save();
    // Gravity well ring
    ctx.strokeStyle = 'rgba(232, 193, 122, 0.25)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.gravityRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Gravity well tint
    const gravGrad = ctx.createRadialGradient(p.x, p.y, p.radius, p.x, p.y, p.gravityRadius);
    gravGrad.addColorStop(0, 'rgba(232, 193, 122, 0.14)');
    gravGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gravGrad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.gravityRadius, 0, Math.PI * 2);
    ctx.fill();

    // Back half of planetary rings
    if (p.ringed) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-0.32);
      ctx.strokeStyle = 'rgba(225, 196, 152, 0.38)';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.85, p.radius * 0.5, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 232, 195, 0.24)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 2.1, p.radius * 0.58, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Planet sphere with sunlit terminator
    const sphere = ctx.createRadialGradient(
      p.x - p.radius * 0.35,
      p.y - p.radius * 0.35,
      p.radius * 0.12,
      p.x,
      p.y,
      p.radius,
    );
    sphere.addColorStop(0, p.palette[2]);
    sphere.addColorStop(0.55, p.palette[0]);
    sphere.addColorStop(1, p.palette[1]);

    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();

    // Subtle atmospheric cloud bands clipped to sphere
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 8;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(p.x - 6, p.y + i * 20, p.radius * 1.15, p.radius * 0.35, -0.32, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Atmospheric rim glow
    ctx.strokeStyle = p.palette[2];
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius + 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Front half of planetary rings
    if (p.ringed) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(-0.32);
      ctx.strokeStyle = 'rgba(235, 206, 162, 0.58)';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.85, p.radius * 0.5, 0, 0, Math.PI);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 240, 210, 0.38)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 2.1, p.radius * 0.58, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(240, 214, 168, 0.78)';
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${p.name.toUpperCase()} · GRAVITY SLINGSHOT`, p.x, p.y + p.gravityRadius + 14);
    ctx.restore();
  }

  private drawBeacon(ctx: CanvasRenderingContext2D, b: BattleState['beacons'][number]): void {
    ctx.save();
    const color =
      b.controller === 'solaris'
        ? '#38d9c0'
        : b.controller === 'veylan'
          ? '#f472b6'
          : '#e5c07b';

    // Capture radius ring
    const rg = ctx.createRadialGradient(b.x, b.y, 6, b.x, b.y, b.radius);
    rg.addColorStop(0, `${color}28`);
    rg.addColorStop(1, `${color}00`);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Pulsing scan wave
    const pulseR = ((this.elapsed * 32) % b.radius);
    ctx.globalAlpha = (1 - pulseR / b.radius) * 0.35;
    ctx.beginPath();
    ctx.arc(b.x, b.y, pulseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Rotating orbital relay miniature
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(this.elapsed * 0.6);
    ctx.strokeStyle = color;
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.cos(a) * 14;
      const py = Math.sin(a) * 14;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Solar panels
    ctx.fillStyle = `${color}88`;
    ctx.fillRect(-22, -3, 8, 6);
    ctx.fillRect(14, -3, 8, 6);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = color;
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    const ownerTag = b.controller ? ` · ${FACTIONS[b.controller].shortName}` : '';
    ctx.fillText(`${b.name.toUpperCase()} (+${b.vpPerTurn} VP${ownerTag})`, b.x, b.y + b.radius + 15);
    ctx.restore();
  }

  private drawMovementFanAndPreview(
    ctx: CanvasRenderingContext2D,
    ship: Ship,
    order: CommandOrder,
    state: BattleState,
    hover: HoverPreviewState | null,
  ): void {
    const env = getMovementEnvelope(ship, order, state);
    const a1 = ship.angle - env.maxChordRad;
    const a2 = ship.angle + env.maxChordRad;
    const fac = FACTIONS[ship.faction];

    ctx.save();
    // Annular movement fan
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, env.maxSpeed, a1, a2);
    ctx.arc(ship.x, ship.y, env.minSpeed, a2, a1, true);
    ctx.closePath();

    const fanGrad = ctx.createRadialGradient(ship.x, ship.y, env.minSpeed, ship.x, ship.y, env.maxSpeed);
    fanGrad.addColorStop(0, `${fac.accent}10`);
    fanGrad.addColorStop(1, `${fac.accent}24`);
    ctx.fillStyle = fanGrad;
    ctx.fill();

    ctx.strokeStyle = `${fac.accent}95`;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Protractor center line & speed tick arc
    const midSpeed = (env.minSpeed + env.maxSpeed) * 0.5;
    ctx.strokeStyle = `${fac.accent}42`;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, midSpeed, a1, a2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ship.x + Math.cos(ship.angle) * env.minSpeed, ship.y + Math.sin(ship.angle) * env.minSpeed);
    ctx.lineTo(ship.x + Math.cos(ship.angle) * env.maxSpeed, ship.y + Math.sin(ship.angle) * env.maxSpeed);
    ctx.stroke();
    ctx.setLineDash([]);

    // Live hovered path preview + future firing arcs + live enemy target odds!
    const preview = hover?.movePreview;
    if (preview) {
      const blocked = preview.hitsPlanet || preview.outOfBounds;
      const pathColor = blocked ? '#f87171' : preview.hitsAsteroid ? '#fbbf24' : fac.accent;

      // Projected firing arcs from ghost destination
      if (!blocked && order !== 'brace') {
        this.drawGhostFiringArcs(ctx, ship, preview.endX, preview.endY, preview.endAngle, order, state);
      }

      // Curved Bezier spline
      ctx.strokeStyle = pathColor;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      preview.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Ghost ship miniature at destination
      const spec = SHIP_CLASSES[ship.classId];
      ctx.save();
      ctx.translate(preview.endX, preview.endY);
      ctx.rotate(preview.endAngle);
      ctx.globalAlpha = 0.52;
      this.drawShipHullGeometry(ctx, ship.classId, ship.faction, spec, false, 0.3);
      ctx.restore();

      // Heading chevron at destination
      ctx.strokeStyle = pathColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(preview.endX, preview.endY, spec.radius * 0.9, 0, Math.PI * 2);
      ctx.stroke();

      // Status pill near cursor destination
      let badge = `${Math.round(preview.distance)}u`;
      if (preview.hitsPlanet) badge = 'PLANET COLLISION';
      else if (preview.outOfBounds) badge = 'OUT OF SECTOR';
      else if (preview.hitsAsteroid) badge += ' · ASTEROID HAZARD';
      else if (preview.inGravityWell) badge += ' · SLINGSHOT WELL';
      else if (preview.inNebula) badge += ' · NEBULA COVER';

      this.drawPillLabel(ctx, preview.endX, preview.endY + spec.radius + 18, badge, blocked ? '#ef4444' : '#e5d4a6');
    }

    ctx.restore();
  }

  private drawGhostFiringArcs(
    ctx: CanvasRenderingContext2D,
    ship: Ship,
    gx: number,
    gy: number,
    gAngle: number,
    order: CommandOrder,
    state: BattleState,
  ): void {
    const spec = SHIP_CLASSES[ship.classId];
    for (const w of spec.weapons) {
      if ((ship.cooldowns[w.id] ?? 0) > 0) continue;
      if (w.arc === 'all') continue;
      const center = gAngle + arcCenterOffset(w.arc);
      const half = w.halfAngleDeg * DEG2RAD;
      const isLance = w.kind === 'lance';
      const isTorp = w.kind === 'torpedo';
      const fill = isLance
        ? 'rgba(251, 191, 36, 0.08)'
        : isTorp
          ? 'rgba(249, 115, 22, 0.05)'
          : 'rgba(56, 217, 192, 0.07)';
      const stroke = isLance
        ? 'rgba(251, 191, 36, 0.38)'
        : isTorp
          ? 'rgba(249, 115, 22, 0.25)'
          : 'rgba(56, 217, 192, 0.34)';

      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.arc(gx, gy, w.range, center - half, center + half);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Highlight every enemy ship that will be in arc from this ghost position!
    for (const enemy of state.ships) {
      if (enemy.destroyed || enemy.faction === ship.faction) continue;
      const hits: FiringOdds[] = [];
      for (const w of spec.weapons) {
        if ((ship.cooldowns[w.id] ?? 0) > 0) continue;
        const odds = evaluateFiringOdds(ship, w, enemy, state, { x: gx, y: gy, angle: gAngle, order });
        if (odds.inArc && odds.inRange && !odds.blockedByPlanet) hits.push(odds);
      }
      if (hits.length > 0) {
        const best = hits[0]!;
        const totalDice = hits.reduce((acc, h) => acc + h.diceCount, 0);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(enemy.x, enemy.y);
        ctx.stroke();
        ctx.setLineDash([]);

        const eSpec = SHIP_CLASSES[enemy.classId];
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(enemy.x, enemy.y, eSpec.radius + 9, 0, Math.PI * 2);
        ctx.stroke();

        const label =
          hits.length > 1
            ? `${hits.length} ARCS · ${totalDice}d6 (${best.targetNumber}+)`
            : `${best.diceCount}d6 · ${best.targetNumber}+${best.rangeBand === 'close' ? ' CLOSE' : ''}`;
        this.drawPillLabel(ctx, enemy.x, enemy.y - eSpec.radius - 16, label, '#fbbf24');
      }
    }
  }

  private drawActiveFiringArcs(
    ctx: CanvasRenderingContext2D,
    ship: Ship,
    state: BattleState,
    hover: HoverPreviewState | null,
  ): void {
    const spec = SHIP_CLASSES[ship.classId];
    ctx.save();
    for (const w of spec.weapons) {
      if (!canFireWeapon(ship, w)) continue;
      if (hover?.selectedWeaponId && hover.selectedWeaponId !== w.id) continue;

      if (w.arc === 'all') {
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.45)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(ship.x, ship.y, w.range, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }

      const center = ship.angle + arcCenterOffset(w.arc);
      const half = w.halfAngleDeg * DEG2RAD;
      const isLance = w.kind === 'lance';
      const isTorp = w.kind === 'torpedo';
      const fill = isLance
        ? 'rgba(251, 191, 36, 0.11)'
        : isTorp
          ? 'rgba(249, 115, 22, 0.08)'
          : 'rgba(56, 217, 192, 0.10)';
      const stroke = isLance
        ? 'rgba(251, 191, 36, 0.58)'
        : isTorp
          ? 'rgba(249, 115, 22, 0.46)'
          : 'rgba(56, 217, 192, 0.52)';

      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ship.x, ship.y);
      ctx.arc(ship.x, ship.y, w.range, center - half, center + half);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Close-range marker line inside battery arcs
      if (w.kind === 'battery') {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.arc(ship.x, ship.y, 270, center - half, center + half);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Highlight every targetable enemy ship with pulsing target brackets
    for (const enemy of state.ships) {
      if (enemy.destroyed || enemy.faction === ship.faction) continue;
      let matching = 0;
      let bestTargetNum = 6;
      for (const w of spec.weapons) {
        if (!canFireWeapon(ship, w)) continue;
        if (hover?.selectedWeaponId && hover.selectedWeaponId !== w.id) continue;
        const odds = evaluateFiringOdds(ship, w, enemy, state);
        if (odds.inArc && odds.inRange && !odds.blockedByPlanet) {
          matching++;
          bestTargetNum = Math.min(bestTargetNum, odds.targetNumber);
        }
      }
      if (matching > 0) {
        const eSpec = SHIP_CLASSES[enemy.classId];
        const pulse = 1 + Math.sin(this.elapsed * 5.5) * 0.08;
        const r = (eSpec.radius + 11) * pulse;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.4;
        for (let k = 0; k < 4; k++) {
          const a = k * (Math.PI / 2) + Math.PI / 4;
          ctx.beginPath();
          ctx.arc(enemy.x, enemy.y, r, a - 0.32, a + 0.32);
          ctx.stroke();
        }
        if (hover?.hoveredShipId !== enemy.id) {
          this.drawPillLabel(
            ctx,
            enemy.x,
            enemy.y - eSpec.radius - 18,
            `CLICK TO FIRE · ${bestTargetNum}+`,
            '#fbbf24',
          );
        }
      }
    }
    ctx.restore();
  }

  private drawFiringSolutionReticle(
    ctx: CanvasRenderingContext2D,
    attacker: Ship,
    target: Ship,
    list: { weapon: WeaponSpec; odds: FiringOdds }[],
  ): void {
    const primary = list[0]!;
    ctx.save();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(attacker.x, attacker.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const eSpec = SHIP_CLASSES[target.classId];
    const killPct = Math.round(primary.odds.killChance * 100);
    const shdPct = Math.round(primary.odds.shieldBreakChance * 100);
    const extra =
      killPct >= 25
        ? ` · ${killPct}% KILL`
        : shdPct >= 40 && target.shields > 0
          ? ` · ${shdPct}% SHD BREAK`
          : ` · ~${primary.odds.expectedHits.toFixed(1)} HITS`;
    const text = `${primary.weapon.name.toUpperCase()} · ${primary.odds.diceCount}d6 (${primary.odds.targetNumber}+)${extra}`;
    this.drawPillLabel(ctx, target.x, target.y - eSpec.radius - 22, text, '#fde047');
    ctx.restore();
  }

  private drawShipWreck(ctx: CanvasRenderingContext2D, ship: Ship): void {
    const spec = SHIP_CLASSES[ship.classId];
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle + 0.15);
    ctx.globalAlpha = 0.42;

    // Broken dark silhouette
    ctx.fillStyle = '#1e2430';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(spec.length * 0.45, 0);
    ctx.lineTo(0, spec.beam * 0.44);
    ctx.lineTo(-spec.length * 0.4, spec.beam * 0.28);
    ctx.lineTo(-spec.length * 0.22, -spec.beam * 0.15);
    ctx.lineTo(-spec.length * 0.42, -spec.beam * 0.32);
    ctx.lineTo(spec.length * 0.1, -spec.beam * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dim ember core
    const flicker = 0.4 + Math.sin(this.elapsed * 3 + ship.x) * 0.25;
    ctx.fillStyle = `rgba(251, 146, 60, ${flicker})`;
    ctx.beginPath();
    ctx.arc(-4, 2, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawShip(
    ctx: CanvasRenderingContext2D,
    ship: Ship,
    isSelected: boolean,
    isHovered: boolean,
    state: BattleState,
  ): void {
    const spec = SHIP_CLASSES[ship.classId];
    const fac = FACTIONS[ship.faction];
    const isReadyTurn =
      !ship.activated && ship.faction === state.activeFaction && state.subPhase === 'select_ship';

    ctx.save();
    ctx.translate(ship.x, ship.y);

    // 1. Tabletop Miniature Acrylic Base Ring + Firing Arc Ticks
    ctx.save();
    // Base translucent disc
    ctx.fillStyle = isSelected
      ? `${fac.accent}24`
      : ship.activated
        ? 'rgba(15, 23, 42, 0.35)'
        : 'rgba(15, 23, 42, 0.56)';
    ctx.beginPath();
    ctx.arc(0, 0, spec.radius, 0, Math.PI * 2);
    ctx.fill();

    // Base rim ring
    ctx.strokeStyle = isSelected
      ? '#fde047'
      : isHovered
        ? '#ffffff'
        : ship.activated
          ? 'rgba(148, 163, 184, 0.35)'
          : fac.accent;
    ctx.lineWidth = isSelected ? 2.6 : isReadyTurn ? 2.1 : 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, spec.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Pulsing outer readiness halo when awaiting selection
    if (isReadyTurn && !state.attractMode && ship.owner === 'player') {
      const pulse = 0.45 + Math.sin(this.elapsed * 4.2) * 0.3;
      ctx.strokeStyle = `rgba(253, 224, 71, ${pulse})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, spec.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Engraved tabletop arc notches + bow heading chevron on the base ring
    ctx.save();
    ctx.rotate(ship.angle);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
    ctx.lineWidth = 1.2;
    for (const deg of [-132, -48, -22, 22, 48, 132]) {
      const rad = deg * DEG2RAD;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rad) * (spec.radius - 5), Math.sin(rad) * (spec.radius - 5));
      ctx.lineTo(Math.cos(rad) * (spec.radius + 1), Math.sin(rad) * (spec.radius + 1));
      ctx.stroke();
    }
    // Crisp bow chevron on rim so facing is readable at a glance
    ctx.fillStyle = fac.accent;
    ctx.beginPath();
    ctx.moveTo(spec.radius + 4, 0);
    ctx.lineTo(spec.radius - 2, -3.5);
    ctx.lineTo(spec.radius - 2, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.restore();

    // 2. Braced Fortified Shield Barrier Halo
    if (ship.braced) {
      ctx.strokeStyle = '#38d9c0';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, spec.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3. Soft tabletop drop shadow beneath hull (miniature elevation feel!)
    ctx.save();
    ctx.translate(6, 9);
    ctx.rotate(ship.angle);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 0, spec.length * 0.48, spec.beam * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 4. Sculptural Ship Miniature Geometry
    ctx.save();
    ctx.rotate(ship.angle);
    const crippled = ship.hull <= ship.maxHull * 0.5;
    this.drawShipHullGeometry(ctx, ship.classId, ship.faction, spec, crippled, ship.engineGlow);

    // Hit flash overlay
    if (ship.flashTimer > 0) {
      ctx.globalAlpha = clamp(ship.flashTimer * 2.5, 0, 0.75);
      ctx.fillStyle = '#fff7ed';
      ctx.beginPath();
      ctx.ellipse(0, 0, spec.length * 0.48, spec.beam * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flickering electrical crit arcs on ships suffering active Critical Damage
    if (ship.crits.length > 0 && Math.sin(this.elapsed * 22 + ship.x) > 0.15) {
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-spec.length * 0.2, -spec.beam * 0.25);
      ctx.lineTo(0, -spec.beam * 0.05);
      ctx.lineTo(-spec.length * 0.06, spec.beam * 0.12);
      ctx.lineTo(spec.length * 0.16, spec.beam * 0.28);
      ctx.stroke();
    }
    ctx.restore();

    // 5. Passive Subtle Shield Shimmer + Impact Shield Flare
    if (ship.shields > 0) {
      ctx.save();
      ctx.strokeStyle = fac.accent;
      ctx.globalAlpha = 0.16 + (ship.shields / ship.maxShields) * 0.16;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, spec.radius + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (ship.shieldFlashTimer > 0) {
      ctx.save();
      const alpha = clamp(ship.shieldFlashTimer * 1.8, 0, 0.9);
      ctx.strokeStyle = fac.accent;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, spec.radius + 4, ship.shieldHitAngle - 1.0, ship.shieldHitAngle + 1.0);
      ctx.stroke();
      ctx.fillStyle = `${fac.accent}35`;
      ctx.beginPath();
      ctx.arc(0, 0, spec.radius + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Compact Crisp Tabletop Stat Bar (Hull + Shield Pips + Name)
    this.drawShipTacticalPlate(ctx, ship, spec.radius, isSelected || isHovered);

    ctx.restore();
  }

  private drawShipHullGeometry(
    ctx: CanvasRenderingContext2D,
    classId: Ship['classId'],
    faction: Ship['faction'],
    spec: (typeof SHIP_CLASSES)[Ship['classId']],
    crippled: boolean,
    enginePower: number,
  ): void {
    const L = spec.length * 0.5;
    const B = spec.beam * 0.5;
    const flicker = 0.8 + Math.sin(this.elapsed * 18 + L) * 0.2;

    if (faction === 'solaris') {
      // Engine thruster plumes (warm amber-cyan)
      const plumeLen = (10 + enginePower * 14) * flicker;
      const engineYs =
        classId === 'aurelia'
          ? [-B * 0.55, -B * 0.2, B * 0.2, B * 0.55]
          : classId === 'aegis'
            ? [-B * 0.62, B * 0.62]
            : classId === 'helios'
              ? [-B * 0.4, 0, B * 0.4]
              : [-B * 0.35, B * 0.35];

      for (const ey of engineYs) {
        const eg = ctx.createLinearGradient(-L, ey, -L - plumeLen, ey);
        eg.addColorStop(0, '#fffbeb');
        eg.addColorStop(0.4, '#38d9c0');
        eg.addColorStop(1, 'rgba(56, 217, 192, 0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.moveTo(-L + 2, ey - 3.2);
        ctx.lineTo(-L - plumeLen, ey);
        ctx.lineTo(-L + 2, ey + 3.2);
        ctx.closePath();
        ctx.fill();
      }

      // Hull base shading (ivory-steel + burnished brass)
      const hullGrad = ctx.createLinearGradient(0, -B, 0, B);
      hullGrad.addColorStop(0, '#f3ead3');
      hullGrad.addColorStop(0.5, '#c8b896');
      hullGrad.addColorStop(1, '#7c6e54');

      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = '#d4aa52';
      ctx.lineWidth = 1.4;

      if (classId === 'aegis') {
        // Twin-hull catamaran carrier with glowing hangar bay
        ctx.beginPath();
        ctx.moveTo(L * 0.92, -B * 0.35);
        ctx.lineTo(L * 0.4, -B);
        ctx.lineTo(-L * 0.92, -B * 0.88);
        ctx.lineTo(-L, -B * 0.3);
        ctx.lineTo(-L * 0.6, -B * 0.26);
        ctx.lineTo(-L * 0.6, B * 0.26);
        ctx.lineTo(-L, B * 0.3);
        ctx.lineTo(-L * 0.92, B * 0.88);
        ctx.lineTo(L * 0.4, B);
        ctx.lineTo(L * 0.92, B * 0.35);
        ctx.lineTo(L * 0.55, B * 0.25);
        ctx.lineTo(L * 0.55, -B * 0.25);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing turquoise flight deck runway
        ctx.fillStyle = '#0f2936';
        ctx.fillRect(-L * 0.55, -B * 0.24, L * 1.08, B * 0.48);
        ctx.strokeStyle = '#38d9c0';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(-L * 0.45, 0);
        ctx.lineTo(L * 0.48, 0);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Armored wedge dreadnought / battlecruiser / frigate
        ctx.beginPath();
        ctx.moveTo(L * 1.04, 0); // Armored prow ram
        ctx.lineTo(L * 0.58, -B * 0.55);
        ctx.lineTo(L * 0.12, -B * 0.96); // Broadside gun shoulder
        ctx.lineTo(-L * 0.72, -B * 0.88);
        ctx.lineTo(-L, -B * 0.52);
        ctx.lineTo(-L * 0.86, 0);
        ctx.lineTo(-L, B * 0.52);
        ctx.lineTo(-L * 0.72, B * 0.88);
        ctx.lineTo(L * 0.12, B * 0.96);
        ctx.lineTo(L * 0.58, B * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Armored golden prow trim
        ctx.fillStyle = '#c89b3c';
        ctx.beginPath();
        ctx.moveTo(L * 1.04, 0);
        ctx.lineTo(L * 0.52, -B * 0.32);
        ctx.lineTo(L * 0.62, 0);
        ctx.lineTo(L * 0.52, B * 0.32);
        ctx.closePath();
        ctx.fill();

        // Dorsal armored spine & citadel bridge tower
        ctx.fillStyle = '#5c5243';
        ctx.strokeStyle = '#e5c678';
        ctx.lineWidth = 1;
        ctx.fillRect(-L * 0.52, -B * 0.26, L * 0.96, B * 0.52);
        ctx.strokeRect(-L * 0.52, -B * 0.26, L * 0.96, B * 0.52);

        // Glowing bridge crown & broadside battery turrets
        ctx.fillStyle = '#38d9c0';
        ctx.beginPath();
        ctx.arc(-L * 0.12, 0, Math.max(2.4, B * 0.22), 0, Math.PI * 2);
        ctx.fill();

        if (classId === 'aurelia' || classId === 'helios') {
          ctx.fillStyle = '#fef3c7';
          for (const gx of [-L * 0.32, 0, L * 0.26]) {
            ctx.fillRect(gx - 2, -B * 0.82, 4, 3);
            ctx.fillRect(gx - 2, B * 0.82 - 3, 4, 3);
          }
        }
      }
    } else {
      // === VEYLAN CORSAIRS: Swept obsidian & crimson-violet crescent blades ===
      const plumeLen = (12 + enginePower * 16) * flicker;
      const engineYs = classId === 'nightveil' ? [-B * 0.42, 0, B * 0.42] : [-B * 0.32, B * 0.32];
      for (const ey of engineYs) {
        const eg = ctx.createLinearGradient(-L * 0.75, ey, -L * 0.75 - plumeLen, ey);
        eg.addColorStop(0, '#fdf2f8');
        eg.addColorStop(0.4, '#c084fc');
        eg.addColorStop(1, 'rgba(192, 132, 252, 0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.moveTo(-L * 0.72, ey - 3);
        ctx.lineTo(-L * 0.75 - plumeLen, ey);
        ctx.lineTo(-L * 0.72, ey + 3);
        ctx.closePath();
        ctx.fill();
      }

      const hullGrad = ctx.createLinearGradient(0, -B, 0, B);
      hullGrad.addColorStop(0, '#432544');
      hullGrad.addColorStop(0.5, '#26182c');
      hullGrad.addColorStop(1, '#120a18');

      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = '#e85d92';
      ctx.lineWidth = 1.45;

      // Swept forward crescent pincer silhouette!
      ctx.beginPath();
      ctx.moveTo(L * 1.08, -B * 0.26); // Port razor prow blade
      ctx.lineTo(L * 0.28, -B * 0.14);
      ctx.lineTo(L * 0.52, 0); // Central lance emitter crystal
      ctx.lineTo(L * 0.28, B * 0.14);
      ctx.lineTo(L * 1.08, B * 0.26); // Starboard razor prow blade
      ctx.lineTo(L * 0.15, B * 0.98); // Swept outer wing
      ctx.lineTo(-L * 0.85, B * 0.72);
      ctx.lineTo(-L * 0.62, B * 0.24);
      ctx.lineTo(-L * 0.96, 0);
      ctx.lineTo(-L * 0.62, -B * 0.24);
      ctx.lineTo(-L * 0.85, -B * 0.72);
      ctx.lineTo(L * 0.15, -B * 0.98);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crimson-violet glowing wing veins
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-L * 0.45, -B * 0.42);
      ctx.lineTo(L * 0.22, -B * 0.62);
      ctx.moveTo(-L * 0.45, B * 0.42);
      ctx.lineTo(L * 0.22, B * 0.62);
      ctx.stroke();

      // Glowing thermal lance core crystal
      ctx.fillStyle = classId === 'wraith' ? '#fb923c' : '#f472b6';
      ctx.beginPath();
      ctx.arc(L * 0.24, 0, Math.max(2.6, B * 0.22), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(L * 0.28, 0, Math.max(1.2, B * 0.1), 0, Math.PI * 2);
      ctx.fill();
    }

    // Visible molten hull breach scar when crippled!
    if (crippled) {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-L * 0.15, -B * 0.25);
      ctx.lineTo(L * 0.08, B * 0.05);
      ctx.lineTo(-L * 0.05, B * 0.3);
      ctx.stroke();
    }
  }

  private drawShipTacticalPlate(
    ctx: CanvasRenderingContext2D,
    ship: Ship,
    radius: number,
    emphasized: boolean,
  ): void {
    const barW = Math.max(40, radius * 1.55);
    const y0 = radius + 8;

    // Hull & Shield pips
    const hullFrac = ship.hull / ship.maxHull;
    const hullColor = hullFrac > 0.5 ? '#4ade80' : hullFrac > 0.25 ? '#fbbf24' : '#f87171';

    ctx.fillStyle = 'rgba(6, 11, 22, 0.85)';
    ctx.fillRect(-barW * 0.5 - 1, y0 - 1, barW + 2, 11);

    // Shield pips (top 4px)
    const shdGap = 2;
    const shdPipW = (barW - shdGap * (ship.maxShields - 1)) / Math.max(1, ship.maxShields);
    for (let i = 0; i < ship.maxShields; i++) {
      ctx.fillStyle = i < ship.shields ? '#38d9c0' : 'rgba(56, 217, 192, 0.16)';
      ctx.fillRect(-barW * 0.5 + i * (shdPipW + shdGap), y0, shdPipW, 3.5);
    }

    // Hull bar (bottom 4.5px)
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(-barW * 0.5, y0 + 5, barW, 4);
    ctx.fillStyle = hullColor;
    ctx.fillRect(-barW * 0.5, y0 + 5, barW * hullFrac, 4);

    // Ship name & crit icon
    ctx.font = emphasized
      ? '700 11px system-ui, -apple-system, sans-serif'
      : '600 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = emphasized ? '#fef08a' : ship.activated ? '#94a3b8' : '#e2e8f0';
    const shortName = ship.name.replace(/^(SCS|VRS)\s+/, '');
    const critBadge = ship.crits.length > 0 ? ' ⚠' : '';
    ctx.fillText(`${shortName}${critBadge}`, 0, y0 + 21);
  }

  private drawOrdnance(ctx: CanvasRenderingContext2D, ord: OrdnanceToken): void {
    ctx.save();
    const color = ord.kind === 'torpedo' ? '#fb923c' : FACTIONS[ord.faction].accent;

    // Glowing contrail
    if (ord.trail.length > 1) {
      ctx.strokeStyle = `${color}88`;
      ctx.lineWidth = ord.kind === 'torpedo' ? 2.4 : 1.6;
      ctx.beginPath();
      ord.trail.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    }

    ctx.translate(ord.x, ord.y);
    ctx.rotate(ord.angle);

    if (ord.kind === 'torpedo') {
      // 3-missile V-salvo
      for (const [ox, oy] of [
        [6, 0],
        [-3, -6],
        [-3, 6],
      ] as const) {
        ctx.fillStyle = '#fffbeb';
        ctx.fillRect(ox - 4, oy - 1.4, 8, 2.8);
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(ox - 5, oy, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // 3-craft strike bomber wing
      for (const [ox, oy] of [
        [7, 0],
        [-4, -8],
        [-4, 8],
      ] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(ox + 5, oy);
        ctx.lineTo(ox - 4, oy - 3.5);
        ctx.lineTo(ox - 2, oy);
        ctx.lineTo(ox - 4, oy + 3.5);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();

    // Small count badge
    ctx.save();
    ctx.fillStyle = 'rgba(6, 11, 22, 0.82)';
    ctx.fillRect(ord.x - 16, ord.y - 24, 32, 13);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(ord.x - 16, ord.y - 24, 32, 13);
    ctx.fillStyle = color;
    ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${ord.dice}d6`, ord.x, ord.y - 14);
    ctx.restore();
  }

  private drawBeams(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineCap = 'round';
    for (const b of this.beams) {
      const alpha = clamp(b.life / b.maxLife, 0, 1);
      // Outer bloom
      ctx.globalAlpha = alpha * 0.4;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * 2.4;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      // Main beam
      ctx.globalAlpha = alpha * 0.9;
      ctx.lineWidth = b.width;
      ctx.stroke();

      // White-hot core
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.coreColor;
      ctx.lineWidth = b.width * 0.38;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.lineCap = 'round';
    for (const pr of this.projectiles) {
      if (pr.elapsed < pr.delay) continue;
      const t = clamp((pr.elapsed - pr.delay) / pr.duration, 0, 1);
      const tTail = clamp(t - 0.22, 0, 1);
      const hx = pr.x1 + (pr.x2 - pr.x1) * t;
      const hy = pr.y1 + (pr.y2 - pr.y1) * t;
      const tx = pr.x1 + (pr.x2 - pr.x1) * tTail;
      const ty = pr.y1 + (pr.y2 - pr.y1) * tTail;

      ctx.strokeStyle = pr.color;
      ctx.lineWidth = pr.size;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(hx, hy, pr.size * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const p of this.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot ?? 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size, -p.size * 0.4, p.size * 2, p.size * 0.8);
        ctx.restore();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    for (const ft of this.texts) {
      const alpha = clamp(ft.life / (ft.maxLife * 0.55), 0, 1);
      ctx.globalAlpha = alpha;
      const px = Math.round(13 * ft.scale);
      ctx.font = `800 ${px}px system-ui, -apple-system, sans-serif`;
      ctx.strokeStyle = 'rgba(4, 8, 17, 0.9)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  private drawShipInspectTooltip(ctx: CanvasRenderingContext2D, ship: Ship): void {
    const spec = SHIP_CLASSES[ship.classId];
    const fac = FACTIONS[ship.faction];
    const lines = [
      `${ship.name} · ${spec.name}`,
      `HULL ${ship.hull}/${ship.maxHull} · SHD ${ship.shields}/${ship.maxShields} · SPD ${spec.minSpeed}-${spec.maxSpeed} · TURN ${spec.maxTurnDeg}° · PD ${spec.pdFlak}`,
      spec.weapons.map((w) => `${w.arc.toUpperCase()} ${w.dice}d6`).join(' | '),
    ];
    if (ship.crits.length > 0) {
      lines.push(`CRIT: ${ship.crits.map((c) => c.label).join(', ')}`);
    } else if (ship.braced) {
      lines.push('BRACED: 4+ Armor Save Active');
    }

    ctx.save();
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = maxW + 22;
    const boxH = lines.length * 16 + 14;
    const bx = clamp(ship.x - boxW * 0.5, 16, WORLD_W - boxW - 16);
    const by =
      ship.y - spec.radius - boxH - 18 > 16
        ? ship.y - spec.radius - boxH - 18
        : ship.y + spec.radius + 34;

    ctx.fillStyle = 'rgba(7, 13, 26, 0.94)';
    ctx.strokeStyle = fac.accent;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? '#f8fafc' : idx === 1 ? fac.accent : idx === 3 ? '#fde047' : '#94a3b8';
      ctx.font =
        idx === 0
          ? '700 11.5px system-ui, -apple-system, sans-serif'
          : '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(line, bx + 11, by + 18 + idx * 16);
    });
    ctx.restore();
  }

  private drawPillLabel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    color: string,
  ): void {
    ctx.save();
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const w = ctx.measureText(text).width + 14;
    const rx = clamp(x, w * 0.5 + 12, WORLD_W - w * 0.5 - 12);
    const ry = clamp(y, 24, WORLD_H - 18);

    ctx.fillStyle = 'rgba(6, 12, 24, 0.9)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(rx - w * 0.5, ry - 11, w, 20, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(text, rx, ry + 3);
    ctx.restore();
  }
}

export function findShipAtWorldPoint(
  state: BattleState,
  wx: number,
  wy: number,
  filter?: (s: Ship) => boolean,
): Ship | null {
  let best: Ship | null = null;
  let bestD = Infinity;
  for (const s of state.ships) {
    if (s.destroyed) continue;
    if (filter && !filter(s)) continue;
    const r = SHIP_CLASSES[s.classId].radius + 14;
    const d = dist(wx, wy, s.x, s.y);
    if (d <= r && d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}
