import {
  CLOSE_RANGE,
  CRIT_TABLE,
  FACTIONS,
  LONG_RANGE,
  ORDERS,
  SCENARIOS,
  SHIP_CLASSES,
  SHIP_NAMES,
  WORLD_H,
  WORLD_W,
} from './data';
import {
  clamp,
  DEG2RAD,
  dist,
  hasLineCover,
  isBlockedByPlanet,
  isInWeaponArc,
  pointToSegmentDist,
} from './geometry';
import type { SeededRng } from './rng';
import type {
  BattleState,
  CommandOrder,
  DiceRollEvent,
  DieOutcome,
  FactionId,
  FiringOdds,
  OrdnanceToken,
  Ship,
  ShipClassId,
  WeaponSpec,
} from './types';

export function createBattleState(params: {
  scenarioId: string;
  playerFaction: FactionId;
  solarisFleet: ShipClassId[];
  veylanFleet: ShipClassId[];
  attractMode: boolean;
}): BattleState {
  const scenario = SCENARIOS.find((s) => s.id === params.scenarioId) ?? SCENARIOS[0]!;
  const aiFaction: FactionId = params.playerFaction === 'solaris' ? 'veylan' : 'solaris';

  let nextId = 1;
  const ships: Ship[] = [];

  const spawnFaction = (faction: FactionId, classes: ShipClassId[]) => {
    const spawns = faction === 'solaris' ? scenario.solarisSpawns : scenario.veylanSpawns;
    const names = SHIP_NAMES[faction];
    const owner: 'player' | 'ai' =
      params.attractMode ? 'ai' : faction === params.playerFaction ? 'player' : 'ai';

    classes.forEach((classId, idx) => {
      const spec = SHIP_CLASSES[classId];
      const sp = spawns[idx % spawns.length]!;
      const offsetRow = Math.floor(idx / spawns.length);
      const jitterX = offsetRow * (faction === 'solaris' ? -70 : 70);
      ships.push({
        id: `ship_${nextId++}`,
        name: names[idx % names.length]!,
        classId,
        faction,
        owner,
        x: clamp(sp.x + jitterX, 90, WORLD_W - 90),
        y: clamp(sp.y, 90, WORLD_H - 90),
        angle: sp.angleDeg * DEG2RAD,
        hull: spec.maxHull,
        maxHull: spec.maxHull,
        shields: spec.maxShields,
        maxShields: spec.maxShields,
        activated: false,
        destroyed: false,
        braced: false,
        order: 'standard',
        firedWeaponIds: [],
        cooldowns: {},
        crits: [],
        kills: 0,
        damageDealt: 0,
        flashTimer: 0,
        shieldFlashTimer: 0,
        shieldHitAngle: 0,
        engineGlow: 0.4,
      });
    });
  };

  spawnFaction('solaris', params.solarisFleet);
  spawnFaction('veylan', params.veylanFleet);

  const startingFaction: FactionId = params.attractMode ? 'solaris' : params.playerFaction;

  return {
    scenarioId: scenario.id,
    scenario,
    playerFaction: params.playerFaction,
    aiFaction,
    attractMode: params.attractMode,
    turn: 1,
    maxTurns: scenario.maxTurns,
    activeFaction: startingFaction,
    subPhase: 'select_ship',
    selectedShipId: null,
    pendingOrder: 'standard',
    ships,
    ordnance: [],
    beacons: scenario.beacons.map((b) => ({ ...b, controller: null })),
    stats: {
      solarisVp: 0,
      veylanVp: 0,
      solarisDamage: 0,
      veylanDamage: 0,
      solarisKills: 0,
      veylanKills: 0,
      solarisCrits: 0,
      veylanCrits: 0,
      totalDiceRolled: 0,
    },
    log: [
      {
        id: nextId++,
        turn: 1,
        text: `Engagement joined at ${scenario.name}. First to ${scenario.targetVp} VP or total fleet rout wins.`,
        highlight: 'objective',
      },
    ],
    lastRoll: null,
    over: false,
    winner: null,
    winReason: '',
    playerSeals: 2,
    nextEntityId: nextId,
  };
}

export function addLog(
  state: BattleState,
  text: string,
  faction?: FactionId,
  highlight?: 'crit' | 'kill' | 'objective' | 'order',
): void {
  state.log.unshift({
    id: state.nextEntityId++,
    turn: state.turn,
    faction,
    text,
    highlight,
  });
  if (state.log.length > 36) state.log.length = 36;
}

/**
 * Exact firing solution & probability calculation used identically by UI hover preview,
 * AI evaluation, and actual combat resolution.
 */
export function evaluateFiringOdds(
  attacker: Ship,
  weapon: WeaponSpec,
  target: Ship,
  state: BattleState,
  overridePose?: { x: number; y: number; angle: number; order?: CommandOrder },
): FiringOdds {
  const sx = overridePose ? overridePose.x : attacker.x;
  const sy = overridePose ? overridePose.y : attacker.y;
  const sAngle = overridePose ? overridePose.angle : attacker.angle;
  const order = overridePose?.order ?? attacker.order;
  const ordSpec = ORDERS[order];

  const d = dist(sx, sy, target.x, target.y);
  const inRange = d <= weapon.range;
  const inArc = isInWeaponArc(sx, sy, sAngle, weapon, target.x, target.y);
  const blockedByPlanet =
    weapon.kind !== 'bomber' && isBlockedByPlanet(sx, sy, target.x, target.y, state);
  const hasCover =
    weapon.kind !== 'bomber' && !ordSpec.ignoreCover && hasLineCover(sx, sy, target.x, target.y, state);

  const rangeBand: 'close' | 'standard' | 'long' =
    d <= CLOSE_RANGE ? 'close' : d > LONG_RANGE ? 'long' : 'standard';

  const modifiers: string[] = [];
  let targetNumber = 4;

  if (weapon.kind === 'lance' || weapon.ap) {
    // Lances pierce armor & ignore range/cover degradation; close range still rewards bold pilots
    if (rangeBand === 'close') {
      targetNumber = 3;
      modifiers.push('Close 3+');
    } else {
      modifiers.push('AP Lance 4+');
    }
  } else if (weapon.kind === 'battery') {
    if (rangeBand === 'close') {
      targetNumber -= 1;
      modifiers.push('Close −1');
    } else if (rangeBand === 'long') {
      targetNumber += 1;
      modifiers.push('Long +1');
    }
    if (hasCover) {
      targetNumber += 1;
      modifiers.push('Cover +1');
    }
  } else if (weapon.kind === 'torpedo') {
    targetNumber = 4;
    modifiers.push('Torpedo Salvo');
  } else if (weapon.kind === 'bomber') {
    targetNumber = 4;
    modifiers.push('Bypass Shields');
  }

  if (ordSpec.toHitMod !== 0 && (weapon.kind === 'battery' || weapon.kind === 'lance')) {
    targetNumber += ordSpec.toHitMod;
    modifiers.push(ordSpec.toHitMod < 0 ? 'Lock On −1' : 'Full Ahead +1');
  }
  if (ordSpec.ignoreCover && hasCover) {
    modifiers.push('Lock Ignores Cover');
  }

  targetNumber = clamp(targetNumber, 2, 6);

  const weaponCrit = attacker.crits.some((c) => c.id === 'weapons');
  let diceCount = weapon.dice;
  if (weapon.kind === 'battery') {
    diceCount += ordSpec.diceMod;
    if (weaponCrit) {
      diceCount -= 2;
      modifiers.push('Gunnery Crit −2d6');
    }
  }
  // Crippled ships lose 1 die on primary batteries (minimum 1)
  if (attacker.hull <= attacker.maxHull * 0.5 && weapon.kind === 'battery' && weapon.dice >= 4) {
    diceCount -= 1;
    modifiers.push('Crippled −1d6');
  }
  diceCount = Math.max(1, diceCount);

  const pHit = (7 - targetNumber) / 6;
  const expectedHits = diceCount * pHit;

  // Binomial P(X >= k) helper
  const probAtLeast = (n: number, p: number, k: number): number => {
    if (k <= 0) return 1;
    if (k > n) return 0;
    let sum = 0;
    let comb = 1;
    for (let i = 0; i < k; i++) {
      sum += comb * Math.pow(p, i) * Math.pow(1 - p, n - i);
      comb = (comb * (n - i)) / (i + 1);
    }
    return clamp(1 - sum, 0, 1);
  };

  const shieldBreakChance =
    weapon.kind === 'bomber' || target.shields === 0
      ? 0
      : probAtLeast(diceCount, pHit, target.shields);

  // Approximate effective damage needed to destroy target (accounting for shields & brace)
  const effectiveHull = target.braced ? Math.ceil(target.hull * 1.8) : target.hull;
  const hitsToKill = (weapon.kind === 'bomber' ? 0 : target.shields) + effectiveHull;
  const killChance = probAtLeast(diceCount, pHit, hitsToKill);

  return {
    weapon,
    targetId: target.id,
    distance: Math.round(d),
    inArc,
    inRange,
    blockedByPlanet,
    hasCover,
    rangeBand,
    diceCount,
    targetNumber,
    expectedHits,
    shieldBreakChance,
    killChance,
    modifiers,
  };
}

export function canFireWeapon(ship: Ship, weapon: WeaponSpec): boolean {
  if (ship.destroyed) return false;
  if (!ORDERS[ship.order].canFire) return false;
  if (ship.firedWeaponIds.includes(weapon.id)) return false;
  if ((ship.cooldowns[weapon.id] ?? 0) > 0) return false;
  return true;
}

export function getValidTargetsForWeapon(
  ship: Ship,
  weapon: WeaponSpec,
  state: BattleState,
): { target: Ship; odds: FiringOdds }[] {
  if (!canFireWeapon(ship, weapon)) return [];
  const res: { target: Ship; odds: FiringOdds }[] = [];
  for (const other of state.ships) {
    if (other.destroyed || other.faction === ship.faction) continue;
    const odds = evaluateFiringOdds(ship, weapon, other, state);
    if (odds.inRange && odds.inArc && !odds.blockedByPlanet) {
      res.push({ target: other, odds });
    }
  }
  return res;
}

/**
 * Resolves a direct-fire weapon (Battery or Lance) using deterministic simRng.
 */
export function resolveDirectFire(
  attacker: Ship,
  weapon: WeaponSpec,
  target: Ship,
  state: BattleState,
  rng: SeededRng,
): DiceRollEvent {
  const odds = evaluateFiringOdds(attacker, weapon, target, state);
  attacker.firedWeaponIds.push(weapon.id);

  const dice: DieOutcome[] = [];
  let shieldDmg = 0;
  let hullDmg = 0;
  const critsTriggered: string[] = [];

  for (let i = 0; i < odds.diceCount; i++) {
    const val = rng.d6();
    state.stats.totalDiceRolled++;
    const hit = val >= odds.targetNumber;
    const crit = hit && val === 6;

    if (!hit) {
      dice.push({ value: val, hit: false, crit: false });
      continue;
    }

    // Shields absorb first (1 shield per hit; crits trigger on unshielded hull)
    if (target.shields > 0) {
      target.shields = Math.max(0, target.shields - 1);
      shieldDmg += 1;
      dice.push({ value: val, hit: true, crit: false });
    } else {
      // Brace armor save: 4+ saves hull hit!
      if (target.braced && rng.d6() >= 4) {
        dice.push({ value: val, hit: true, crit: false, saved: true });
        continue;
      }
      const dmg = crit && weapon.ap ? 2 : 1;
      hullDmg += dmg;
      target.hull = Math.max(0, target.hull - dmg);
      dice.push({ value: val, hit: true, crit });

      if (crit && target.hull > 0) {
        const critRoll = rng.pick(CRIT_TABLE);
        if (critRoll.bonusDmg) {
          hullDmg += critRoll.bonusDmg;
          target.hull = Math.max(0, target.hull - critRoll.bonusDmg);
        } else {
          const existing = target.crits.find((c) => c.id === critRoll.id);
          if (existing) existing.turnsLeft = Math.max(existing.turnsLeft, critRoll.turns);
          else target.crits.push({ id: critRoll.id, label: critRoll.label, turnsLeft: critRoll.turns });
        }
        critsTriggered.push(critRoll.label);
        if (attacker.faction === 'solaris') state.stats.solarisCrits++;
        else state.stats.veylanCrits++;
      }
    }
  }

  const totalDmg = shieldDmg + hullDmg;
  attacker.damageDealt += totalDmg;
  if (attacker.faction === 'solaris') state.stats.solarisDamage += totalDmg;
  else state.stats.veylanDamage += totalDmg;

  let destroyed = false;
  if (target.hull <= 0 && !target.destroyed) {
    target.destroyed = true;
    destroyed = true;
    attacker.kills += 1;
    if (attacker.faction === 'solaris') {
      state.stats.solarisKills++;
      state.stats.solarisVp += SHIP_CLASSES[target.classId].size === 'capital' ? 30 : SHIP_CLASSES[target.classId].size === 'cruiser' ? 20 : 12;
    } else {
      state.stats.veylanKills++;
      state.stats.veylanVp += SHIP_CLASSES[target.classId].size === 'capital' ? 30 : SHIP_CLASSES[target.classId].size === 'cruiser' ? 20 : 12;
    }
  }

  const rollEvent: DiceRollEvent = {
    id: state.nextEntityId++,
    title: `${attacker.name} · ${weapon.name}`,
    subtitle: `vs ${target.name} · Need ${odds.targetNumber}+ (${odds.modifiers.join(', ') || 'Standard'})`,
    faction: attacker.faction,
    targetNumber: odds.targetNumber,
    dice,
    totalShieldDmg: shieldDmg,
    totalHullDmg: hullDmg,
    critsTriggered,
    destroyed,
    timestamp: Date.now(),
    attackerId: attacker.id,
    targetId: target.id,
    weaponId: weapon.id,
    rerolled: false,
  };

  state.lastRoll = rollEvent;

  if (destroyed) {
    addLog(
      state,
      `${attacker.name} obliterates ${target.name} with ${weapon.name}!`,
      attacker.faction,
      'kill',
    );
  } else if (critsTriggered.length > 0) {
    addLog(
      state,
      `${attacker.name} hits ${target.name} (−${shieldDmg} SHD, −${hullDmg} HULL) — CRIT: ${critsTriggered[0]}!`,
      attacker.faction,
      'crit',
    );
  } else if (totalDmg > 0) {
    addLog(
      state,
      `${attacker.name} fires ${weapon.name} at ${target.name}: ${shieldDmg ? `−${shieldDmg} SHD ` : ''}${hullDmg ? `−${hullDmg} HULL` : ''}.`,
      attacker.faction,
    );
  } else {
    addLog(state, `${attacker.name}'s ${weapon.name} volley misses ${target.name}.`, attacker.faction);
  }

  checkVictoryConditions(state);
  return rollEvent;
}

/**
 * Spends 1 Admiral's Command Seal to reroll all missed dice from the most recent player volley.
 */
export function rerollMissedDice(
  state: BattleState,
  rng: SeededRng,
): {
  attacker: Ship;
  target: Ship;
  weapon: WeaponSpec;
  addedShieldDmg: number;
  addedHullDmg: number;
  addedCrits: string[];
  newHits: number;
  newMisses: number;
  destroyed: boolean;
} | null {
  const prev = state.lastRoll;
  if (!prev || prev.rerolled || state.playerSeals <= 0 || state.over) return null;
  if (!prev.attackerId || !prev.targetId || !prev.weaponId) return null;

  const attacker = state.ships.find((s) => s.id === prev.attackerId && !s.destroyed);
  const target = state.ships.find((s) => s.id === prev.targetId && !s.destroyed);
  if (!attacker || !target) return null;
  const weapon = SHIP_CLASSES[attacker.classId].weapons.find((w) => w.id === prev.weaponId);
  if (!weapon) return null;

  const missCount = prev.dice.filter((d) => !d.hit).length;
  if (missCount === 0) return null;

  state.playerSeals -= 1;
  let addedShieldDmg = 0;
  let addedHullDmg = 0;
  const addedCrits: string[] = [];
  let newHits = 0;
  let newMisses = 0;

  const updatedDice: DieOutcome[] = prev.dice.map((d) => {
    if (d.hit) return d;
    const val = rng.d6();
    state.stats.totalDiceRolled++;
    const hit = val >= prev.targetNumber;
    const crit = hit && val === 6;
    if (!hit) {
      newMisses++;
      return { value: val, hit: false, crit: false };
    }
    newHits++;
    if (target.shields > 0) {
      target.shields = Math.max(0, target.shields - 1);
      addedShieldDmg += 1;
      return { value: val, hit: true, crit: false };
    }
    if (target.braced && rng.d6() >= 4) {
      return { value: val, hit: true, crit: false, saved: true };
    }
    const dmg = crit && weapon.ap ? 2 : 1;
    addedHullDmg += dmg;
    target.hull = Math.max(0, target.hull - dmg);
    if (crit && target.hull > 0) {
      const critRoll = rng.pick(CRIT_TABLE);
      if (critRoll.bonusDmg) {
        addedHullDmg += critRoll.bonusDmg;
        target.hull = Math.max(0, target.hull - critRoll.bonusDmg);
      } else {
        const existing = target.crits.find((c) => c.id === critRoll.id);
        if (existing) existing.turnsLeft = Math.max(existing.turnsLeft, critRoll.turns);
        else target.crits.push({ id: critRoll.id, label: critRoll.label, turnsLeft: critRoll.turns });
      }
      addedCrits.push(critRoll.label);
      if (attacker.faction === 'solaris') state.stats.solarisCrits++;
      else state.stats.veylanCrits++;
    }
    return { value: val, hit: true, crit };
  });

  const deltaDmg = addedShieldDmg + addedHullDmg;
  attacker.damageDealt += deltaDmg;
  if (attacker.faction === 'solaris') state.stats.solarisDamage += deltaDmg;
  else state.stats.veylanDamage += deltaDmg;

  let destroyed = false;
  if (target.hull <= 0 && !target.destroyed) {
    target.destroyed = true;
    destroyed = true;
    attacker.kills += 1;
    const killVp =
      SHIP_CLASSES[target.classId].size === 'capital'
        ? 30
        : SHIP_CLASSES[target.classId].size === 'cruiser'
          ? 20
          : 12;
    if (attacker.faction === 'solaris') {
      state.stats.solarisKills++;
      state.stats.solarisVp += killVp;
    } else {
      state.stats.veylanKills++;
      state.stats.veylanVp += killVp;
    }
  }

  state.lastRoll = {
    ...prev,
    id: state.nextEntityId++,
    subtitle: `${prev.subtitle} · SEAL REROLLED`,
    dice: updatedDice,
    totalShieldDmg: prev.totalShieldDmg + addedShieldDmg,
    totalHullDmg: prev.totalHullDmg + addedHullDmg,
    critsTriggered: [...prev.critsTriggered, ...addedCrits],
    destroyed: prev.destroyed || destroyed,
    rerolled: true,
    timestamp: Date.now(),
  };

  addLog(
    state,
    `Admiral's Seal! ${attacker.name} rerolls ${missCount} missed dice (+${addedShieldDmg} SHD, +${addedHullDmg} HULL)${destroyed ? ` — ${target.name} DESTROYED!` : ''}`,
    attacker.faction,
    destroyed ? 'kill' : addedCrits.length ? 'crit' : 'order',
  );
  checkVictoryConditions(state);

  return {
    attacker,
    target,
    weapon,
    addedShieldDmg,
    addedHullDmg,
    addedCrits,
    newHits,
    newMisses,
    destroyed,
  };
}

/**
 * Launches a persistent Torpedo Salvo or Bomber Wing onto the tabletop.
 */
export function launchOrdnance(
  attacker: Ship,
  weapon: WeaponSpec,
  target: Ship,
  state: BattleState,
  aimAngleOverride?: number,
): OrdnanceToken {
  attacker.firedWeaponIds.push(weapon.id);
  attacker.cooldowns[weapon.id] = weapon.cooldownTurns ?? 2;

  const angle = aimAngleOverride ?? Math.atan2(target.y - attacker.y, target.x - attacker.x);
  const spawnDist = SHIP_CLASSES[attacker.classId].radius + 14;
  const sx = attacker.x + Math.cos(angle) * spawnDist;
  const sy = attacker.y + Math.sin(angle) * spawnDist;

  const token: OrdnanceToken = {
    id: `ord_${state.nextEntityId++}`,
    kind: weapon.kind === 'bomber' ? 'bomber' : 'torpedo',
    faction: attacker.faction,
    owner: attacker.owner,
    sourceShipId: attacker.id,
    targetShipId: weapon.kind === 'bomber' ? target.id : null,
    x: sx,
    y: sy,
    angle,
    speed: weapon.kind === 'bomber' ? 245 : 275,
    dice: weapon.dice,
    turnsLeft: 3,
    alive: true,
    trail: [{ x: sx, y: sy }],
  };

  state.ordnance.push(token);
  addLog(
    state,
    `${attacker.name} launches ${weapon.name} (${weapon.dice}d6) toward ${target.name}!`,
    attacker.faction,
    'order',
  );
  return token;
}

export interface OrdnanceImpact {
  token: OrdnanceToken;
  target: Ship;
  pdShotDown: number;
  rollEvent: DiceRollEvent | null;
}

/**
 * Advances all active Torpedoes and Bombers at the end of a turn (or initial boost).
 * Returns impacts so the renderer & audio engine can stage fireworks!
 */
export function stepOrdnance(
  state: BattleState,
  rng: SeededRng,
  stepFraction = 1.0,
): OrdnanceImpact[] {
  const impacts: OrdnanceImpact[] = [];

  for (const ord of state.ordnance) {
    if (!ord.alive) continue;

    // Bombers steer toward their assigned target (or nearest enemy if original sank)
    if (ord.kind === 'bomber') {
      let tgt = state.ships.find((s) => s.id === ord.targetShipId && !s.destroyed);
      if (!tgt) {
        const enemies = state.ships.filter((s) => !s.destroyed && s.faction !== ord.faction);
        enemies.sort((a, b) => dist(ord.x, ord.y, a.x, a.y) - dist(ord.x, ord.y, b.x, b.y));
        tgt = enemies[0];
        ord.targetShipId = tgt?.id ?? null;
      }
      if (tgt) {
        ord.angle = Math.atan2(tgt.y - ord.y, tgt.x - ord.x);
      }
    }

    const moveDist = ord.speed * stepFraction;
    const prevX = ord.x;
    const prevY = ord.y;
    const nextX = ord.x + Math.cos(ord.angle) * moveDist;
    const nextY = ord.y + Math.sin(ord.angle) * moveDist;

    // Check planet collision for torpedoes
    if (ord.kind === 'torpedo') {
      const hitPlanet = state.scenario.planets.some(
        (p) => pointToSegmentDist(p.x, p.y, prevX, prevY, nextX, nextY) < p.radius,
      );
      if (hitPlanet) {
        ord.alive = false;
        continue;
      }
    }

    // Check enemy ship contact along flight segment
    let hitShip: Ship | null = null;
    let bestT = Infinity;
    for (const s of state.ships) {
      if (s.destroyed || s.faction === ord.faction) continue;
      const r = SHIP_CLASSES[s.classId].radius + 14;
      if (pointToSegmentDist(s.x, s.y, prevX, prevY, nextX, nextY) <= r) {
        const dToStart = dist(prevX, prevY, s.x, s.y);
        if (dToStart < bestT) {
          bestT = dToStart;
          hitShip = s;
        }
      }
    }

    if (hitShip) {
      ord.x = hitShip.x;
      ord.y = hitShip.y;
      ord.trail.push({ x: ord.x, y: ord.y });
      ord.alive = false;

      // Point Defense Flak interception!
      const pdRating = SHIP_CLASSES[hitShip.classId].pdFlak;
      let pdShotDown = 0;
      for (let i = 0; i < pdRating; i++) {
        if (rng.d6() >= 5) pdShotDown++;
      }
      const survivingDice = Math.max(0, ord.dice - pdShotDown);
      if (survivingDice === 0) {
        addLog(
          state,
          `${hitShip.name}'s Point Defense flak destroys incoming ${ord.kind === 'bomber' ? 'bombers' : 'torpedoes'}!`,
          hitShip.faction,
        );
        impacts.push({ token: ord, target: hitShip, pdShotDown, rollEvent: null });
        continue;
      }

      const dice: DieOutcome[] = [];
      let shieldDmg = 0;
      let hullDmg = 0;
      const critsTriggered: string[] = [];

      for (let i = 0; i < survivingDice; i++) {
        const val = rng.d6();
        state.stats.totalDiceRolled++;
        const hit = val >= 4;
        const crit = hit && val === 6;
        if (!hit) {
          dice.push({ value: val, hit: false, crit: false });
          continue;
        }
        // Bombers bypass shields! Torpedoes slam shields first.
        if (ord.kind === 'torpedo' && hitShip.shields > 0) {
          hitShip.shields = Math.max(0, hitShip.shields - 1);
          shieldDmg++;
          dice.push({ value: val, hit: true, crit: false });
        } else {
          if (hitShip.braced && rng.d6() >= 4) {
            dice.push({ value: val, hit: true, crit: false, saved: true });
            continue;
          }
          hullDmg++;
          hitShip.hull = Math.max(0, hitShip.hull - 1);
          dice.push({ value: val, hit: true, crit });
          if (crit && hitShip.hull > 0) {
            const c = rng.pick(CRIT_TABLE);
            if (c.bonusDmg) {
              hullDmg += c.bonusDmg;
              hitShip.hull = Math.max(0, hitShip.hull - c.bonusDmg);
            } else {
              hitShip.crits.push({ id: c.id, label: c.label, turnsLeft: c.turns });
            }
            critsTriggered.push(c.label);
          }
        }
      }

      if (ord.faction === 'solaris') state.stats.solarisDamage += shieldDmg + hullDmg;
      else state.stats.veylanDamage += shieldDmg + hullDmg;

      let destroyed = false;
      if (hitShip.hull <= 0 && !hitShip.destroyed) {
        hitShip.destroyed = true;
        destroyed = true;
        const src = state.ships.find((s) => s.id === ord.sourceShipId);
        if (src) src.kills++;
        const killVp =
          SHIP_CLASSES[hitShip.classId].size === 'capital'
            ? 30
            : SHIP_CLASSES[hitShip.classId].size === 'cruiser'
              ? 20
              : 12;
        if (ord.faction === 'solaris') {
          state.stats.solarisKills++;
          state.stats.solarisVp += killVp;
        } else {
          state.stats.veylanKills++;
          state.stats.veylanVp += killVp;
        }
      }

      const rollEvent: DiceRollEvent = {
        id: state.nextEntityId++,
        title: `${ord.kind === 'bomber' ? 'Bomber Strike' : 'Torpedo Impact'}`,
        subtitle: `vs ${hitShip.name} · ${pdShotDown > 0 ? `Flak shot down ${pdShotDown} · ` : ''}Need 4+`,
        faction: ord.faction,
        targetNumber: 4,
        dice,
        totalShieldDmg: shieldDmg,
        totalHullDmg: hullDmg,
        critsTriggered,
        destroyed,
        timestamp: Date.now(),
      };
      state.lastRoll = rollEvent;

      addLog(
        state,
        destroyed
          ? `${ord.kind === 'bomber' ? 'Bombers' : 'Torpedoes'} sink ${hitShip.name}!`
          : `${ord.kind === 'bomber' ? 'Bombers' : 'Torpedoes'} strike ${hitShip.name} (−${shieldDmg} SHD, −${hullDmg} HULL).`,
        ord.faction,
        destroyed ? 'kill' : critsTriggered.length ? 'crit' : undefined,
      );

      impacts.push({ token: ord, target: hitShip, pdShotDown, rollEvent });
      continue;
    }

    ord.x = nextX;
    ord.y = nextY;
    ord.trail.push({ x: ord.x, y: ord.y });
    if (ord.trail.length > 10) ord.trail.shift();

    if (stepFraction >= 0.8) {
      ord.turnsLeft--;
      if (ord.turnsLeft <= 0 || ord.x < -40 || ord.x > WORLD_W + 40 || ord.y < -40 || ord.y > WORLD_H + 40) {
        ord.alive = false;
      }
    }
  }

  state.ordnance = state.ordnance.filter((o) => o.alive);
  checkVictoryConditions(state);
  return impacts;
}

/**
 * End-of-turn maintenance: score Relay Beacons, recharge shields, tick crits & cooldowns, advance turn.
 */
export function advanceEndOfTurn(state: BattleState, rng: SeededRng): OrdnanceImpact[] {
  const impacts = stepOrdnance(state, rng, 1.0);
  if (state.over) return impacts;

  // Score Relay Beacons
  for (const b of state.beacons) {
    let solarisNear = 0;
    let veylanNear = 0;
    for (const s of state.ships) {
      if (s.destroyed) continue;
      if (dist(s.x, s.y, b.x, b.y) <= b.radius + SHIP_CLASSES[s.classId].radius) {
        if (s.faction === 'solaris') solarisNear++;
        else veylanNear++;
      }
    }
    if (solarisNear > veylanNear) {
      b.controller = 'solaris';
      state.stats.solarisVp += b.vpPerTurn;
      addLog(state, `Solaris secures ${b.name} (+${b.vpPerTurn} VP).`, 'solaris', 'objective');
    } else if (veylanNear > solarisNear) {
      b.controller = 'veylan';
      state.stats.veylanVp += b.vpPerTurn;
      addLog(state, `Veylan secures ${b.name} (+${b.vpPerTurn} VP).`, 'veylan', 'objective');
    } else if (solarisNear > 0 && veylanNear > 0) {
      b.controller = null;
      addLog(state, `${b.name} is contested!`, undefined, 'objective');
    }
  }

  checkVictoryConditions(state);
  if (state.over) return impacts;

  // End of turn limit check
  if (state.turn >= state.maxTurns) {
    resolveTurnLimitOutcome(state);
    return impacts;
  }

  // Next turn refresh
  state.turn += 1;
  for (const s of state.ships) {
    if (s.destroyed) continue;
    s.activated = false;
    s.firedWeaponIds = [];
    s.order = 'standard';

    // Cooldowns tick
    for (const key of Object.keys(s.cooldowns)) {
      s.cooldowns[key] = Math.max(0, (s.cooldowns[key] ?? 0) - 1);
    }

    // Fire crit deals 1 burn dmg
    const hasFire = s.crits.some((c) => c.id === 'fire');
    if (hasFire) {
      s.hull = Math.max(1, s.hull - 1); // fires don't silently kill off-screen without drama, drop to 1
    }

    // Shield regen (+1 normal, +2 inside nebula, 0 if shield overload crit)
    const shieldOverload = s.crits.some((c) => c.id === 'shields');
    if (!shieldOverload) {
      const inNebula = state.scenario.nebulae.some((n) => dist(s.x, s.y, n.x, n.y) <= n.radius);
      const regen = inNebula ? 2 : 1;
      s.shields = Math.min(s.maxShields, s.shields + regen);
    }

    // Decrement crit durations
    s.crits = s.crits
      .map((c) => ({ ...c, turnsLeft: c.turnsLeft - 1 }))
      .filter((c) => c.turnsLeft > 0);
  }

  // Alternate initiative each turn so neither side always goes first
  state.activeFaction = state.turn % 2 === 1 ? 'solaris' : 'veylan';
  if (!state.attractMode && state.turn === 1) {
    state.activeFaction = state.playerFaction;
  }
  state.subPhase = 'select_ship';
  state.selectedShipId = null;
  state.pendingOrder = 'standard';
  addLog(state, `— Turn ${state.turn} · ${FACTIONS[state.activeFaction].name} Initiative —`);

  return impacts;
}

export function checkVictoryConditions(state: BattleState): void {
  if (state.over) return;
  const solarisAlive = state.ships.filter((s) => s.faction === 'solaris' && !s.destroyed);
  const veylanAlive = state.ships.filter((s) => s.faction === 'veylan' && !s.destroyed);

  if (solarisAlive.length === 0 && veylanAlive.length === 0) {
    state.over = true;
    state.winner = 'draw';
    state.winReason = 'Mutual Annihilation';
    return;
  }
  if (veylanAlive.length === 0) {
    state.over = true;
    state.winner = 'solaris';
    state.winReason = 'Veylan Fleet Destroyed';
    return;
  }
  if (solarisAlive.length === 0) {
    state.over = true;
    state.winner = 'veylan';
    state.winReason = 'Solaris Fleet Destroyed';
    return;
  }

  const target = state.scenario.targetVp;
  if (state.stats.solarisVp >= target || state.stats.veylanVp >= target) {
    state.over = true;
    if (state.stats.solarisVp > state.stats.veylanVp) {
      state.winner = 'solaris';
      state.winReason = `Sector Control (${state.stats.solarisVp} VP)`;
    } else if (state.stats.veylanVp > state.stats.solarisVp) {
      state.winner = 'veylan';
      state.winReason = `Sector Control (${state.stats.veylanVp} VP)`;
    } else {
      resolveTiebreaker(state);
    }
  }
}

function resolveTurnLimitOutcome(state: BattleState): void {
  state.over = true;
  if (state.stats.solarisVp > state.stats.veylanVp) {
    state.winner = 'solaris';
    state.winReason = `Victory on Points (${state.stats.solarisVp}–${state.stats.veylanVp})`;
  } else if (state.stats.veylanVp > state.stats.solarisVp) {
    state.winner = 'veylan';
    state.winReason = `Victory on Points (${state.stats.veylanVp}–${state.stats.solarisVp})`;
  } else {
    resolveTiebreaker(state);
  }
}

function resolveTiebreaker(state: BattleState): void {
  const sHull = state.ships
    .filter((s) => s.faction === 'solaris' && !s.destroyed)
    .reduce((acc, s) => acc + s.hull, 0);
  const vHull = state.ships
    .filter((s) => s.faction === 'veylan' && !s.destroyed)
    .reduce((acc, s) => acc + s.hull, 0);
  if (sHull > vHull) {
    state.winner = 'solaris';
    state.winReason = `Decisive Tonnage Advantage (${sHull} vs ${vHull} Hull)`;
  } else if (vHull > sHull) {
    state.winner = 'veylan';
    state.winReason = `Decisive Tonnage Advantage (${vHull} vs ${sHull} Hull)`;
  } else {
    state.winner = 'draw';
    state.winReason = 'Contested Sector Stalemate';
  }
}
