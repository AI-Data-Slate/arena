import { chooseAiActivation, chooseAiFiringActions, type AiFireAction } from './ai';
import { SoundEngine } from './audio';
import {
  addLog,
  advanceEndOfTurn,
  canFireWeapon,
  checkVictoryConditions,
  createBattleState,
  evaluateFiringOdds,
  getValidTargetsForWeapon,
  launchOrdnance,
  rerollMissedDice,
  resolveDirectFire,
  stepOrdnance,
} from './combat';
import { DEFAULT_FLEETS, FACTIONS, ORDERS, SCENARIOS, SHIP_CLASSES } from './data';
import { clamp, dist, isPointNearFan, manoeuvreFromPoint } from './geometry';
import { BattleRenderer, findShipAtWorldPoint, type HoverPreviewState } from './renderer';
import { SeededRng } from './rng';
import type {
  BattleState,
  CommandOrder,
  FactionId,
  ManoeuvrePath,
  ScreenName,
  Ship,
  ShipClassId,
  WeaponSpec,
} from './types';

interface ActiveMoveAnim {
  ship: Ship;
  path: ManoeuvrePath;
  elapsed: number;
  duration: number;
  onComplete: () => void;
}

interface ScheduledStep {
  delay: number;
  run: () => void;
}

export class GameController {
  public screen: ScreenName = 'title';
  public state: BattleState | null = null;
  public renderer: BattleRenderer;
  public audio: SoundEngine;

  // User config persisted across rematches
  public selectedFaction: FactionId = 'solaris';
  public selectedScenarioId: string = SCENARIOS[0]!.id;
  public customFleets: Record<FactionId, ShipClassId[]> = {
    solaris: [...DEFAULT_FLEETS.solaris],
    veylan: [...DEFAULT_FLEETS.veylan],
  };

  public attractMode: boolean;
  public baseSeed: string;
  public speedMult: 1 | 2 = 1;
  private attractLoopIndex = 0;
  private simRng: SeededRng;
  private pendingAutoFinishShip: Ship | null = null;

  public hover: HoverPreviewState = {
    worldX: 0,
    worldY: 0,
    hoveredShipId: null,
    movePreview: null,
    hoveredTargetOdds: null,
    selectedWeaponId: null,
  };

  private moveAnim: ActiveMoveAnim | null = null;
  private queue: ScheduledStep[] = [];
  private resultAutoRestartTimer = 0;
  private onUiUpdate: () => void;
  private rafId = 0;
  private lastTs = 0;

  constructor(
    canvas: HTMLCanvasElement,
    options: { attractMode: boolean; seed: string; onUiUpdate: () => void },
  ) {
    this.attractMode = options.attractMode;
    this.baseSeed = options.seed;
    this.simRng = new SeededRng(options.seed);
    this.onUiUpdate = options.onUiUpdate;
    this.renderer = new BattleRenderer(canvas);
    this.audio = new SoundEngine(options.attractMode); // HARNESS: sound starts muted in attract mode

    this.renderer.resize();
    window.addEventListener('resize', () => this.renderer.resize());
  }

  start(): void {
    if (this.attractMode) {
      this.startBattle({ attract: true });
    } else {
      this.screen = 'title';
      this.onUiUpdate();
    }
    this.lastTs = performance.now();
    const tick = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.update(dt);
      this.renderer.render(this.state, this.hover, this.selectedScenarioId);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy(): void {
    cancelAnimationFrame(this.rafId);
  }

  getArenaState(): { screen: string; turn: number; over: boolean; winner: string | null } {
    if (!this.state || this.screen === 'title') {
      return { screen: 'title', turn: 0, over: false, winner: null };
    }
    return {
      screen: this.screen,
      turn: this.state.turn,
      over: this.state.over,
      winner: this.state.winner,
    };
  }

  startBattle(opts?: { attract?: boolean; seedOverride?: string; scenarioId?: string }): void {
    const isAttract = opts?.attract ?? false;
    this.attractMode = isAttract;
    const scenarioId = opts?.scenarioId ?? this.selectedScenarioId;
    const seedStr = opts?.seedOverride ?? (isAttract ? (this.attractLoopIndex === 0 ? this.baseSeed : `${this.baseSeed}-${this.attractLoopIndex}`) : `${this.baseSeed}-${Date.now()}`);
    this.simRng = new SeededRng(seedStr);

    this.queue = [];
    this.moveAnim = null;
    this.pendingAutoFinishShip = null;
    this.resultAutoRestartTimer = 0;
    if (isAttract) this.speedMult = 1;
    this.renderer.clearEffects();

    const solarisFleet = isAttract ? [...DEFAULT_FLEETS.solaris] : [...this.customFleets.solaris];
    const veylanFleet = isAttract ? [...DEFAULT_FLEETS.veylan] : [...this.customFleets.veylan];

    this.state = createBattleState({
      scenarioId,
      playerFaction: this.selectedFaction,
      solarisFleet,
      veylanFleet,
      attractMode: isAttract,
    });
    this.screen = 'battle';
    this.hover.movePreview = null;
    this.hover.hoveredTargetOdds = null;
    this.hover.selectedWeaponId = null;

    if (!isAttract) {
      this.audio.playOrderSelect();
      // Auto-select the player's flagship on Turn 1 for zero-friction immediate board control!
      const firstReady = this.getReadyShips(this.state.activeFaction)[0];
      if (firstReady && firstReady.owner === 'player') {
        this.selectShip(firstReady.id);
      }
    } else {
      this.schedule(0.55, () => this.runAiStep());
    }
    this.onUiUpdate();
  }

  returnToTitle(): void {
    this.attractMode = false;
    this.queue = [];
    this.moveAnim = null;
    this.state = null;
    this.screen = 'title';
    this.renderer.clearEffects();
    this.onUiUpdate();
  }

  toggleSpeed(): void {
    if (this.attractMode) return;
    this.speedMult = this.speedMult === 1 ? 2 : 1;
    this.audio.playUiClick(this.speedMult === 2 ? 780 : 540);
    this.onUiUpdate();
  }

  canRerollLastRoll(): boolean {
    const st = this.state;
    if (!st || st.attractMode || st.over || st.playerSeals <= 0) return false;
    if (st.activeFaction !== st.playerFaction) return false;
    const roll = st.lastRoll;
    if (!roll || roll.rerolled || roll.faction !== st.playerFaction || !roll.attackerId) return false;
    if (st.selectedShipId && roll.attackerId !== st.selectedShipId) return false;
    const tgt = st.ships.find((s) => s.id === roll.targetId && !s.destroyed);
    if (!tgt) return false;
    return roll.dice.some((d) => !d.hit);
  }

  useAdmiralSealReroll(): void {
    const st = this.state;
    if (!st || !this.canRerollLastRoll()) return;

    const result = rerollMissedDice(st, this.simRng);
    if (!result) return;

    this.audio.playOrderSelect();
    this.audio.playDiceRoll(result.newHits + result.newMisses, result.addedCrits.length > 0);
    if (result.destroyed) {
      this.audio.playExplosion(SHIP_CLASSES[result.target.classId].size === 'capital');
    } else if (result.addedHullDmg > 0) {
      this.audio.playExplosion(false);
    } else if (result.addedShieldDmg > 0) {
      this.audio.playShieldHit();
    }

    this.renderer.spawnFloatingText(
      result.attacker.x,
      result.attacker.y - 38,
      "ADMIRAL'S SEAL REROLL!",
      '#fde047',
      1.1,
    );
    this.renderer.spawnWeaponFireVfx(
      result.attacker,
      result.weapon,
      result.target,
      result.newHits,
      result.newMisses,
      result.addedShieldDmg,
      result.addedHullDmg,
      result.destroyed,
      result.addedCrits,
    );

    if (st.over) {
      this.handleBattleEnd();
      return;
    }

    // If we were in the post-last-shot reroll grace window, smoothly conclude after a crisp beat
    if (this.pendingAutoFinishShip) {
      const finishing = this.pendingAutoFinishShip;
      this.pendingAutoFinishShip = null;
      this.queue = [];
      this.schedule(0.75, () => this.finishShipActivation(finishing));
    }
    this.onUiUpdate();
  }

  private schedule(delay: number, run: () => void): void {
    const mult = this.attractMode ? 1 : this.speedMult;
    this.queue.push({ delay: delay / mult, run });
  }

  private update(dt: number): void {
    this.renderer.update(dt, this.state);

    // Handle active smooth ship manoeuvre animation
    if (this.moveAnim) {
      this.moveAnim.elapsed += dt;
      const rawT = clamp(this.moveAnim.elapsed / this.moveAnim.duration, 0, 1);
      // Smooth ease-in-out
      const t = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
      const p = this.moveAnim.path;
      const u = 1 - t;
      this.moveAnim.ship.x = u * u * p.startX + 2 * u * t * p.ctrlX + t * t * p.endX;
      this.moveAnim.ship.y = u * u * p.startY + 2 * u * t * p.ctrlY + t * t * p.endY;

      // Exact Bezier tangent heading along curve
      const dtx = 2 * u * (p.ctrlX - p.startX) + 2 * t * (p.endX - p.ctrlX);
      const dty = 2 * u * (p.ctrlY - p.startY) + 2 * t * (p.endY - p.ctrlY);
      if (Math.hypot(dtx, dty) > 1e-4) {
        this.moveAnim.ship.angle = Math.atan2(dty, dtx);
      }
      this.moveAnim.ship.engineGlow = 0.5 + Math.sin(rawT * Math.PI) * 1.1;

      if (rawT >= 1) {
        const done = this.moveAnim;
        this.moveAnim = null;
        done.ship.x = p.endX;
        done.ship.y = p.endY;
        done.ship.angle = p.endAngle;
        done.ship.engineGlow = 0.4;
        done.onComplete();
      }
      return;
    }

    // Drain timed animation/AI action queue one item at a time
    if (this.queue.length > 0) {
      const head = this.queue[0]!;
      head.delay -= dt;
      if (head.delay <= 0) {
        this.queue.shift();
        head.run();
      }
    }

    // Attract mode auto-restart after showing Result screen for ~5.5 seconds
    if (this.screen === 'result' && this.attractMode && this.resultAutoRestartTimer > 0) {
      this.resultAutoRestartTimer -= dt;
      if (this.resultAutoRestartTimer <= 0) {
        this.attractLoopIndex += 1;
        const nextScenario = SCENARIOS[this.attractLoopIndex % SCENARIOS.length]!.id;
        this.startBattle({ attract: true, scenarioId: nextScenario });
      }
    }
  }

  // =========================================================================
  // PLAYER INTERACTION API
  // =========================================================================

  getReadyShips(faction: FactionId): Ship[] {
    if (!this.state) return [];
    return this.state.ships.filter((s) => !s.destroyed && !s.activated && s.faction === faction);
  }

  selectShip(shipId: string): void {
    const st = this.state;
    if (!st || st.over || this.moveAnim) return;
    if (st.subPhase !== 'select_ship' && st.subPhase !== 'plot_move') return;
    const ship = st.ships.find((s) => s.id === shipId && !s.destroyed && !s.activated && s.owner === 'player' && s.faction === st.activeFaction);
    if (!ship) return;

    st.selectedShipId = ship.id;
    st.pendingOrder = 'standard';
    st.subPhase = 'plot_move';
    this.hover.selectedWeaponId = null;
    this.hover.movePreview = null;
    this.audio.playUiClick(660);
    this.onUiUpdate();
  }

  cycleReadyShip(): void {
    const st = this.state;
    if (!st || st.over || this.moveAnim) return;
    if (st.subPhase !== 'select_ship' && st.subPhase !== 'plot_move') return;
    const ready = this.getReadyShips(st.activeFaction).filter((s) => s.owner === 'player');
    if (ready.length === 0) return;
    const idx = ready.findIndex((s) => s.id === st.selectedShipId);
    const next = ready[(idx + 1) % ready.length]!;
    this.selectShip(next.id);
  }

  setPendingOrder(order: CommandOrder): void {
    const st = this.state;
    if (!st || st.over || st.subPhase !== 'plot_move' || !st.selectedShipId) return;
    st.pendingOrder = order;
    this.audio.playOrderSelect();
    // Refresh move preview if cursor is already hovering
    const ship = st.ships.find((s) => s.id === st.selectedShipId);
    if (ship && this.hover.movePreview) {
      this.hover.movePreview = manoeuvreFromPoint(ship, order, st, this.hover.worldX, this.hover.worldY);
    }
    this.onUiUpdate();
  }

  selectWeaponFilter(weaponId: string | null): void {
    this.hover.selectedWeaponId = this.hover.selectedWeaponId === weaponId ? null : weaponId;
    this.audio.playUiClick(740);
    this.onUiUpdate();
  }

  handlePointerMove(clientX: number, clientY: number): void {
    const st = this.state;
    if (!st || this.screen !== 'battle') return;
    const w = this.renderer.screenToWorld(clientX, clientY);
    this.hover.worldX = w.x;
    this.hover.worldY = w.y;

    const hovered = findShipAtWorldPoint(st, w.x, w.y);
    this.hover.hoveredShipId = hovered?.id ?? null;

    const activeShip = st.ships.find((s) => s.id === st.selectedShipId && !s.destroyed) ?? null;

    if (activeShip && activeShip.owner === 'player' && st.subPhase === 'plot_move') {
      if (isPointNearFan(activeShip, st.pendingOrder, st, w.x, w.y)) {
        this.hover.movePreview = manoeuvreFromPoint(activeShip, st.pendingOrder, st, w.x, w.y);
      } else {
        this.hover.movePreview = null;
      }
      this.hover.hoveredTargetOdds = null;
    } else if (activeShip && activeShip.owner === 'player' && st.subPhase === 'fire_weapons') {
      this.hover.movePreview = null;
      if (hovered && hovered.faction !== activeShip.faction) {
        const spec = SHIP_CLASSES[activeShip.classId];
        const list: { weapon: WeaponSpec; odds: ReturnType<typeof evaluateFiringOdds> }[] = [];
        for (const wp of spec.weapons) {
          if (!canFireWeapon(activeShip, wp)) continue;
          if (this.hover.selectedWeaponId && this.hover.selectedWeaponId !== wp.id) continue;
          const odds = evaluateFiringOdds(activeShip, wp, hovered, st);
          if (odds.inRange && odds.inArc && !odds.blockedByPlanet) {
            list.push({ weapon: wp, odds });
          }
        }
        this.hover.hoveredTargetOdds = list.length > 0 ? list : null;
      } else {
        this.hover.hoveredTargetOdds = null;
      }
    } else {
      this.hover.movePreview = null;
      this.hover.hoveredTargetOdds = null;
    }
  }

  handlePointerClick(clientX: number, clientY: number): void {
    const st = this.state;
    if (!st || this.screen !== 'battle' || st.over || this.moveAnim || this.queue.length > 0) return;
    if (this.attractMode) return;

    this.audio.ensureContext();
    const w = this.renderer.screenToWorld(clientX, clientY);
    this.handlePointerMove(clientX, clientY);

    const activeShip = st.ships.find((s) => s.id === st.selectedShipId && !s.destroyed) ?? null;

    // 1. Selecting / switching friendly unactivated ships
    if (st.subPhase === 'select_ship' || st.subPhase === 'plot_move') {
      const clickedAlly = findShipAtWorldPoint(
        st,
        w.x,
        w.y,
        (s) => s.owner === 'player' && s.faction === st.activeFaction && !s.activated,
      );
      if (clickedAlly && clickedAlly.id !== st.selectedShipId) {
        this.selectShip(clickedAlly.id);
        return;
      }

      // Commit manoeuvre if clicked inside movement fan
      if (activeShip && st.subPhase === 'plot_move' && isPointNearFan(activeShip, st.pendingOrder, st, w.x, w.y)) {
        const path = manoeuvreFromPoint(activeShip, st.pendingOrder, st, w.x, w.y);
        if (path.hitsPlanet || path.outOfBounds) {
          this.renderer.spawnFloatingText(path.endX, path.endY - 16, 'COURSE BLOCKED', '#f87171', 0.95);
          this.audio.playUiClick(240);
          return;
        }
        this.executeShipMovement(activeShip, st.pendingOrder, path, () => {
          this.enterPlayerFirePhase(activeShip);
        });
        return;
      }
    }

    // 2. Firing weapons at clicked enemy target
    if (activeShip && activeShip.owner === 'player' && st.subPhase === 'fire_weapons') {
      const clickedEnemy = findShipAtWorldPoint(st, w.x, w.y, (s) => s.faction !== activeShip.faction);
      if (!clickedEnemy) return;

      const spec = SHIP_CLASSES[activeShip.classId];
      const matching = spec.weapons.filter((wp) => {
        if (!canFireWeapon(activeShip, wp)) return false;
        if (this.hover.selectedWeaponId && this.hover.selectedWeaponId !== wp.id) return false;
        const odds = evaluateFiringOdds(activeShip, wp, clickedEnemy, st);
        return odds.inRange && odds.inArc && !odds.blockedByPlanet;
      });

      if (matching.length === 0) {
        this.renderer.spawnFloatingText(clickedEnemy.x, clickedEnemy.y - 24, 'OUT OF ARC / RANGE', '#94a3b8', 0.9);
        this.audio.playUiClick(240);
        return;
      }

      const chosenWeapon = matching[0]!;
      this.executeWeaponAction(activeShip, chosenWeapon, clickedEnemy);
      this.hover.selectedWeaponId = null;
      this.hover.hoveredTargetOdds = null;

      if (st.over) {
        this.handleBattleEnd();
        return;
      }

      // Check if any further firing options remain on this ship
      const stillCanFire = this.hasAnyValidShots(activeShip);
      if (!stillCanFire) {
        st.subPhase = 'animating';
        const grace = this.canRerollLastRoll() ? 2.4 : 0.65;
        this.pendingAutoFinishShip = this.canRerollLastRoll() ? activeShip : null;
        this.onUiUpdate();
        this.schedule(grace, () => {
          this.pendingAutoFinishShip = null;
          this.finishShipActivation(activeShip);
        });
      } else {
        this.onUiUpdate();
      }
    }
  }

  /** Player clicks "Fire All" quick salvo button to fire all remaining in-arc weapons at best targets. */
  fireAllRemainingForSelected(): void {
    const st = this.state;
    if (!st || st.over || st.subPhase !== 'fire_weapons' || !st.selectedShipId) return;
    const ship = st.ships.find((s) => s.id === st.selectedShipId && !s.destroyed);
    if (!ship || ship.owner !== 'player') return;

    const actions = chooseAiFiringActions(ship, st);
    if (actions.length === 0) {
      this.finishShipActivation(ship);
      return;
    }

    st.subPhase = 'animating';
    this.onUiUpdate();
    this.runSequentialFiring(ship, actions, () => this.finishShipActivation(ship));
  }

  endCurrentActivation(): void {
    const st = this.state;
    if (!st || st.over || !st.selectedShipId || this.moveAnim) return;
    if (st.subPhase !== 'fire_weapons') return;
    const ship = st.ships.find((s) => s.id === st.selectedShipId);
    if (!ship || ship.owner !== 'player') return;
    this.audio.playUiClick(480);
    this.finishShipActivation(ship);
  }

  // =========================================================================
  // SHARED MOVEMENT & COMBAT EXECUTION
  // =========================================================================

  private executeShipMovement(
    ship: Ship,
    order: CommandOrder,
    path: ManoeuvrePath,
    afterMove: () => void,
  ): void {
    const st = this.state;
    if (!st) return;

    ship.order = order;
    ship.braced = order === 'brace';
    st.subPhase = 'moving';
    this.hover.movePreview = null;

    if (order === 'brace') {
      ship.shields = Math.min(ship.maxShields, ship.shields + 2);
      this.renderer.spawnFloatingText(ship.x, ship.y - 34, 'BRACE! +2 SHD · 4+ SAVE', '#38d9c0', 1.05);
      addLog(st, `${ship.name} braces for impact (+2 Shields, 4+ armor save).`, ship.faction, 'order');
    } else if (order !== 'standard') {
      this.renderer.spawnFloatingText(ship.x, ship.y - 34, `${ORDERS[order].short}!`, '#fde047', 1.05);
      addLog(st, `${ship.name} executes ${ORDERS[order].name}!`, ship.faction, 'order');
    }

    // Check starting gravity slingshot bonus
    const inStartWell = st.scenario.planets.some((p) => dist(ship.x, ship.y, p.x, p.y) <= p.gravityRadius);
    if (inStartWell) {
      this.renderer.spawnFloatingText(ship.x, ship.y - 52, 'SLINGSHOT +65u!', '#f59e0b', 0.95);
    }

    this.audio.playEngineMove();
    this.renderer.spawnWakeTrail(path.points, ship.faction);
    this.onUiUpdate();

    this.moveAnim = {
      ship,
      path,
      elapsed: 0,
      duration: this.attractMode ? 0.56 : 0.64 / this.speedMult,
      onComplete: () => {
        // Asteroid navigation hazard check (safe if bracing or lock_on cautious speed)
        if (path.hitsAsteroid && order !== 'brace' && order !== 'lock_on') {
          const hazardRoll = this.simRng.d6();
          if (hazardRoll <= 2) {
            if (ship.shields > 0) {
              ship.shields = Math.max(0, ship.shields - 1);
              this.renderer.spawnShieldRipple(ship, ship.x + 20, ship.y);
              this.renderer.spawnFloatingText(ship.x, ship.y - 28, 'ASTEROID GRAZE −1 SHD', '#fbbf24', 0.95);
            } else {
              ship.hull = Math.max(1, ship.hull - 1);
              this.renderer.spawnImpactBurst(ship.x, ship.y, '#fb923c', 10);
              this.renderer.spawnFloatingText(ship.x, ship.y - 28, 'ASTEROID HIT −1 HULL', '#fb923c', 0.95);
            }
            addLog(st, `${ship.name} takes asteroid impact transit damage!`, ship.faction);
          }
        }
        afterMove();
      },
    };
  }

  private enterPlayerFirePhase(ship: Ship): void {
    const st = this.state;
    if (!st) return;

    if (!ORDERS[ship.order].canFire || !this.hasAnyValidShots(ship)) {
      if (ORDERS[ship.order].canFire) {
        this.renderer.spawnFloatingText(ship.x, ship.y - 28, 'NO TARGETS IN ARC', '#94a3b8', 0.9);
      }
      st.subPhase = 'animating';
      this.onUiUpdate();
      this.schedule(0.42, () => this.finishShipActivation(ship));
      return;
    }

    st.subPhase = 'fire_weapons';
    this.onUiUpdate();
  }

  private hasAnyValidShots(ship: Ship): boolean {
    const st = this.state;
    if (!st || ship.destroyed) return false;
    const spec = SHIP_CLASSES[ship.classId];
    return spec.weapons.some((w) => getValidTargetsForWeapon(ship, w, st).length > 0);
  }

  private executeWeaponAction(
    attacker: Ship,
    weapon: WeaponSpec,
    target: Ship,
    aimAngle?: number,
  ): void {
    const st = this.state;
    if (!st || attacker.destroyed || target.destroyed) return;

    if (weapon.kind === 'torpedo' || weapon.kind === 'bomber') {
      launchOrdnance(attacker, weapon, target, st, aimAngle);
      this.audio.playTorpedo();
      this.renderer.spawnFloatingText(
        attacker.x,
        attacker.y - 32,
        weapon.kind === 'bomber' ? 'BOMBERS LAUNCHED!' : 'TORPEDOES AWAY!',
        weapon.kind === 'bomber' ? FACTIONS[attacker.faction].accent : '#fb923c',
        0.95,
      );
      // Immediate small launch burst step so ordnance leaps cleanly off the bow!
      const immediateImpacts = stepOrdnance(st, this.simRng, 0.32);
      this.visualizeOrdnanceImpacts(immediateImpacts);
      this.onUiUpdate();
      return;
    }

    const roll = resolveDirectFire(attacker, weapon, target, st, this.simRng);
    const hits = roll.dice.filter((d) => d.hit && !d.saved).length;
    const misses = roll.dice.length - hits;
    const hasCrit = roll.critsTriggered.length > 0;

    if (weapon.kind === 'lance') this.audio.playLance();
    else this.audio.playBroadside(roll.dice.length);
    this.audio.playDiceRoll(roll.dice.length, hasCrit);

    if (roll.destroyed) {
      this.audio.playExplosion(SHIP_CLASSES[target.classId].size === 'capital');
    } else if (roll.totalShieldDmg > 0 && roll.totalHullDmg === 0) {
      this.audio.playShieldHit();
    } else if (roll.totalHullDmg > 0) {
      this.audio.playExplosion(false);
    }

    this.renderer.spawnWeaponFireVfx(
      attacker,
      weapon,
      target,
      hits,
      misses,
      roll.totalShieldDmg,
      roll.totalHullDmg,
      roll.destroyed,
      roll.critsTriggered,
    );
    this.onUiUpdate();
  }

  private visualizeOrdnanceImpacts(impacts: ReturnType<typeof stepOrdnance>): void {
    for (const imp of impacts) {
      if (imp.pdShotDown > 0) {
        this.renderer.spawnFlakBurst(imp.target, imp.token.x, imp.token.y, imp.pdShotDown);
      }
      if (imp.rollEvent) {
        this.audio.playDiceRoll(imp.rollEvent.dice.length, imp.rollEvent.critsTriggered.length > 0);
        if (imp.rollEvent.destroyed) {
          this.audio.playExplosion(SHIP_CLASSES[imp.target.classId].size === 'capital');
        } else if (imp.rollEvent.totalHullDmg > 0) {
          this.audio.playExplosion(false);
        } else if (imp.rollEvent.totalShieldDmg > 0) {
          this.audio.playShieldHit();
        }
        this.renderer.applyHitFeedback(
          imp.target,
          imp.token.x,
          imp.token.y,
          imp.rollEvent.totalShieldDmg,
          imp.rollEvent.totalHullDmg,
          imp.rollEvent.destroyed,
          imp.rollEvent.critsTriggered,
          '#fb923c',
        );
      }
    }
  }

  private runSequentialFiring(ship: Ship, actions: AiFireAction[], onDone: () => void): void {
    const st = this.state;
    if (!st) return;

    const valid = actions.filter((a) => !a.target.destroyed);
    if (valid.length === 0 || ship.destroyed || st.over) {
      onDone();
      return;
    }

    const first = valid[0]!;
    const rest = valid.slice(1);
    this.executeWeaponAction(ship, first.weapon, first.target, first.aimAngle);

    if (st.over) {
      this.handleBattleEnd();
      return;
    }

    const beat = this.attractMode ? 0.56 : 0.62;
    if (rest.length > 0) {
      this.schedule(beat, () => this.runSequentialFiring(ship, rest, onDone));
    } else {
      this.schedule(beat, onDone);
    }
  }

  private finishShipActivation(ship: Ship): void {
    const st = this.state;
    if (!st) return;

    ship.activated = true;
    this.pendingAutoFinishShip = null;
    st.selectedShipId = null;
    st.pendingOrder = 'standard';
    this.hover.selectedWeaponId = null;
    this.hover.hoveredTargetOdds = null;

    checkVictoryConditions(st);
    if (st.over) {
      this.handleBattleEnd();
      return;
    }

    // Alternate to the other faction if it has ready ships; otherwise keep going if current has ready ships
    const otherFaction: FactionId = st.activeFaction === 'solaris' ? 'veylan' : 'solaris';
    const otherReady = this.getReadyShips(otherFaction);
    const sameReady = this.getReadyShips(st.activeFaction);

    if (otherReady.length > 0) {
      st.activeFaction = otherFaction;
      this.beginNextActivation();
    } else if (sameReady.length > 0) {
      this.beginNextActivation();
    } else {
      // End of Turn: resolve ordnance movement, beacon scoring, shield recharge!
      st.subPhase = 'animating';
      this.onUiUpdate();
      this.schedule(this.attractMode ? 0.45 : 0.55, () => {
        const prevTurn = st.turn;
        const impacts = advanceEndOfTurn(st, this.simRng);
        this.visualizeOrdnanceImpacts(impacts);
        if (st.over) {
          this.handleBattleEnd();
          return;
        }
        if (st.turn > prevTurn) {
          this.renderer.spawnFloatingText(840, 120, `TURN ${st.turn} · SHIELDS RECHARGED`, '#f3d796', 1.25);
        }
        this.beginNextActivation();
      });
    }
  }

  private beginNextActivation(): void {
    const st = this.state;
    if (!st || st.over) return;

    const ready = this.getReadyShips(st.activeFaction);
    if (ready.length === 0) return;

    const isAiTurn = st.attractMode || ready[0]!.owner === 'ai';
    if (isAiTurn) {
      st.subPhase = 'animating';
      this.onUiUpdate();
      this.schedule(this.attractMode ? 0.36 : 0.45, () => this.runAiStep());
    } else {
      st.subPhase = 'select_ship';
      // Conveniently pre-select the first ready player ship so the movement fan is immediately live!
      this.selectShip(ready[0]!.id);
    }
  }

  private runAiStep(): void {
    const st = this.state;
    if (!st || st.over) return;

    const decision = chooseAiActivation(st, st.activeFaction, this.simRng);
    if (!decision) {
      const fallback = this.getReadyShips(st.activeFaction)[0];
      if (fallback) this.finishShipActivation(fallback);
      return;
    }

    st.selectedShipId = decision.ship.id;
    st.pendingOrder = decision.order;
    this.onUiUpdate();

    this.executeShipMovement(decision.ship, decision.order, decision.path, () => {
      if (st.over) {
        this.handleBattleEnd();
        return;
      }
      const actions = chooseAiFiringActions(decision.ship, st);
      if (actions.length === 0) {
        this.schedule(0.32, () => this.finishShipActivation(decision.ship));
      } else {
        this.schedule(0.26, () => {
          this.runSequentialFiring(decision.ship, actions, () =>
            this.finishShipActivation(decision.ship),
          );
        });
      }
    });
  }

  private handleBattleEnd(): void {
    const st = this.state;
    if (!st) return;
    this.queue = [];
    this.moveAnim = null;
    this.screen = 'result';
    if (!this.attractMode) {
      this.audio.playFanfare(st.winner === st.playerFaction);
    } else {
      // HARNESS: show result for ~5 seconds then start another battle
      this.resultAutoRestartTimer = 5.5;
    }
    this.onUiUpdate();
  }
}
