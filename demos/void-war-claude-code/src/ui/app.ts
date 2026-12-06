// Controller: screens, player input, event playback with animation, and the AI loop.
// All game rules live in ../engine; this file only sequences and renders.
import { chooseMoves, chooseOrder, chooseShot, chooseUnit } from '../ai/ai';
import { TURN_LIMIT } from '../engine/data';
import {
  activate,
  beginBattle,
  endActivation,
  fire,
  forward,
  newGame,
  order,
  turn,
} from '../engine/game';
import {
  activeShip,
  canActivate,
  canEnd,
  canFireAt,
  canForward,
  canOrder,
  canTurn,
  limits,
  type Check,
} from '../engine/legal';
import type { Faction, GameEvent, GameState, OrderKind, Ship, ViewFrame } from '../engine/types';
import { OTHER } from '../engine/types';
import { Board, type BoardModel } from './board';
import { DiceTray } from './dice';
import { h, wait } from './dom';
import { CombatLog } from './log';
import { Panel, type Command, type PanelModel } from './panel';
import { resultScreen, SelectScreen } from './screens';
import { buildSnapshot, playerResult, type VoidWarSnapshot } from './snapshot';
import { statusText } from './status';
import type { Timing } from './timing';

const NO: Check = { ok: false, reason: 'Waiting for the enemy.' };
const FACTION_NAME: Record<Faction, string> = { imperial: 'Imperial', traitor: 'Traitor' };

export class App {
  private screen: 'select' | 'battle' | 'result' = 'select';
  private state: GameState | null = null;
  private player: Faction | null = null;
  private busy = false;
  private targetId: string | null = null;
  private aiTargetId: string | null = null;
  private inspectId: string | null = null;
  private view: ViewFrame | null = null;
  private board: Board;
  private dice = new DiceTray();
  private log = new CombatLog();
  private panel: Panel;
  private turnEl = h('span', { 'data-testid': 'turn-counter', class: 'turn-counter' });
  private sideEl = h('span', { class: 'side-tag' });
  private battleEl: HTMLElement;
  private overlay: HTMLElement | null = null;

  constructor(
    private root: HTMLElement,
    private seed: string,
    private T: Timing,
  ) {
    this.board = new Board((id) => this.onShip(id), T.fast);
    this.panel = new Panel(
      (c) => this.onCommand(c),
      (o) => this.onOrder(o),
    );
    this.battleEl = h(
      'div',
      { class: 'battle' },
      h(
        'header',
        { class: 'hud' },
        h('h1', { class: 'hud-title' }, 'Void War Rebellion'),
        this.turnEl,
        this.sideEl,
        h('span', { class: 'seed' }, `seed ${seed}`),
      ),
      this.panel.status,
      h('div', { class: 'board-wrap' }, this.board.el),
      h('aside', { class: 'side' }, this.dice.el, this.panel.controls, this.panel.card),
      this.log.el,
    );
    document.addEventListener('keydown', (e) => this.onKey(e));
    this.showSelect();
  }

  snapshot(): VoidWarSnapshot {
    return buildSnapshot({
      seed: this.seed,
      screen: this.screen,
      player: this.player,
      state: this.state,
      busy: this.busy,
      targetId: this.targetId,
    });
  }

  private showSelect(): void {
    this.screen = 'select';
    this.state = null;
    this.player = null;
    this.targetId = this.aiTargetId = this.inspectId = null;
    this.overlay?.remove();
    this.overlay = null;
    this.busy = false;
    this.dice.clear();
    const select = new SelectScreen(this.seed, (f) => void this.start(f));
    this.root.replaceChildren(select.el);
  }

  private async start(f: Faction): Promise<void> {
    this.player = f;
    this.state = newGame(this.seed);
    this.screen = 'battle';
    this.busy = true;
    this.root.replaceChildren(this.battleEl);
    this.log.render([], 0);
    this.sideEl.textContent = `You: ${FACTION_NAME[f]}`;
    this.sideEl.dataset.faction = f;
    this.render();
    await this.run(() => beginBattle(this.state!));
  }

  /** Run an engine action, animate its events, then let the AI take its activations. */
  private async run(action: () => GameEvent[]): Promise<void> {
    this.busy = true;
    this.render();
    try {
      await this.play(action());
      await this.aiLoop();
    } finally {
      this.busy = false;
      this.view = null;
      this.finishIfOver();
      this.render();
    }
  }

  private finishIfOver(): void {
    const s = this.state;
    if (!s?.result || !this.player || this.screen !== 'battle') return;
    this.screen = 'result';
    const result = playerResult(s, this.player)!;
    this.overlay = resultScreen(result, s.resultReason ?? '', s.score, this.player, () =>
      this.showSelect(),
    );
    this.battleEl.append(this.overlay);
  }

  private async aiLoop(): Promise<void> {
    const s = this.state!;
    const ai = OTHER[this.player!];
    while (!s.result && s.activeSide === ai && s.phase === 'pick') {
      await this.pause(this.T.think);
      await this.play(activate(s, chooseUnit(s)));
      const o = chooseOrder(s);
      if (o) {
        await this.pause(this.T.think / 2);
        await this.play(order(s, o));
      }
      for (const a of chooseMoves(s)) await this.play(a === 'forward' ? forward(s) : turn(s, a));
      for (let guard = 0; guard < 10 && !s.result; guard++) {
        const shot = chooseShot(s);
        if (!shot) break;
        this.aiTargetId = shot.targetId;
        this.render();
        await this.pause(this.T.think / 2);
        await this.play(fire(s, shot.targetId, shot.weaponIds));
      }
      this.aiTargetId = null;
      if (!s.result) await this.play(endActivation(s));
    }
  }

  private async pause(ms: number): Promise<void> {
    if (ms > 0) await wait(ms);
  }

  private async play(events: GameEvent[]): Promise<void> {
    for (const e of events) {
      this.view = e;
      const ship = (id: string): Ship | undefined => e.ships.find((x) => x.id === id);
      switch (e.type) {
        case 'roll': {
          this.render();
          const owner = e.shipId ? ship(e.shipId) : undefined;
          await this.dice.show(
            {
              label: e.label,
              dice: e.dice,
              success: e.success,
              captions: e.kind === 'initiative' ? ['IMP', 'TRA'] : undefined,
              tone: owner?.faction ?? 'neutral',
            },
            this.T.roll,
          );
          await this.pause(this.T.settle);
          break;
        }
        case 'move':
          this.render(this.T.step);
          await this.pause(this.T.step);
          break;
        case 'attack': {
          this.render();
          const a = ship(e.shooterId);
          const b = ship(e.targetId);
          if (a && b) this.board.attack(a, b, e.weapon);
          await this.pause(this.T.attack);
          break;
        }
        case 'hit': {
          this.render();
          const t = ship(e.shipId);
          if (t) this.board.hit(t, e.absorbed, e.crit);
          await this.pause(this.T.hit);
          break;
        }
        case 'destroyed': {
          this.render();
          const t = ship(e.shipId);
          if (t) this.board.destroyed(t, e.fate);
          await this.pause(this.T.destroyed);
          break;
        }
        default:
          this.render();
          await this.pause(e.type === 'turn' ? this.T.think : this.T.log);
      }
    }
    this.view = null;
    if (this.targetId && this.state?.ships.find((x) => x.id === this.targetId)?.destroyed)
      this.targetId = null;
  }

  private waitingForPlayer(): boolean {
    const s = this.state;
    return (
      !!s && !this.busy && this.screen === 'battle' && !s.result && s.activeSide === this.player
    );
  }

  private onShip(id: string): void {
    const s = this.state;
    if (!s || this.screen !== 'battle') return;
    const sh = s.ships.find((x) => x.id === id);
    if (!sh) return;
    if (this.waitingForPlayer()) {
      if (s.phase === 'pick' && sh.faction === this.player && canActivate(s, id).ok) {
        this.targetId = null;
        this.inspectId = null;
        void this.run(() => activate(s, id));
        return;
      }
      if (s.activation && sh.faction !== this.player && !sh.destroyed) {
        this.targetId = id;
        this.render();
        return;
      }
    }
    this.inspectId = this.inspectId === id ? null : id;
    this.render();
  }

  private checks(): PanelModel['checks'] {
    const s = this.state;
    const orders = {} as Record<OrderKind, Check>;
    const kinds: OrderKind[] = ['all-ahead-full', 'come-to-new-heading', 'lock-on', 'brace'];
    if (!s || !this.waitingForPlayer() || !s.activation) {
      kinds.forEach((k) => (orders[k] = NO));
      const reason = this.waitingForPlayer()
        ? { ok: false as const, reason: 'Pick a ship first.' }
        : NO;
      return {
        forward: reason,
        port: reason,
        starboard: reason,
        fire: reason,
        end: reason,
        orders,
      };
    }
    kinds.forEach((k) => (orders[k] = canOrder(s, k)));
    const t = canTurn(s);
    return {
      forward: canForward(s),
      port: t,
      starboard: t,
      fire: canFireAt(s, this.targetId),
      end: canEnd(s),
      orders,
    };
  }

  private onCommand(c: Command): void {
    const s = this.state;
    if (!s || !this.checks()[c].ok) return;
    if (c === 'forward') void this.run(() => forward(s));
    else if (c === 'port' || c === 'starboard') void this.run(() => turn(s, c));
    else if (c === 'fire') void this.run(() => fire(s, this.targetId!));
    else {
      this.targetId = null;
      void this.run(() => endActivation(s));
    }
  }

  private onOrder(o: OrderKind): void {
    const s = this.state;
    if (!s || !this.checks().orders[o].ok) return;
    void this.run(() => order(s, o));
  }

  private onKey(e: KeyboardEvent): void {
    if (this.screen !== 'battle' || e.ctrlKey || e.metaKey || e.altKey) return;
    const map: Record<string, Command> = {
      w: 'forward',
      arrowup: 'forward',
      a: 'port',
      arrowleft: 'port',
      d: 'starboard',
      arrowright: 'starboard',
      f: 'fire',
      e: 'end',
    };
    const key = e.key.toLowerCase();
    if (key === 't') {
      this.cycleTarget();
      e.preventDefault();
      return;
    }
    const cmd = map[key];
    if (!cmd) return;
    e.preventDefault();
    this.onCommand(cmd);
  }

  private cycleTarget(): void {
    const s = this.state;
    if (!s || !this.waitingForPlayer() || !s.activation) return;
    const enemies = s.ships.filter((x) => x.faction !== this.player && !x.destroyed);
    if (!enemies.length) return;
    const i = enemies.findIndex((x) => x.id === this.targetId);
    this.targetId = enemies[(i + 1) % enemies.length].id;
    this.render();
  }

  private render(animMs = 0): void {
    const s = this.state;
    if (!s || this.screen === 'select') return;
    const frameShips = this.view?.ships ?? s.ships;
    const turnNo = Math.max(1, this.view?.turn ?? s.turn);
    this.turnEl.textContent = `Turn ${turnNo} / ${TURN_LIMIT}`;
    this.log.render(s.log, this.view?.logLen ?? s.log.length);
    const checks = this.checks();
    const active = activeShip(s);
    const waiting = this.waitingForPlayer();
    const clickable = new Map<string, 'own' | 'enemy'>();
    for (const sh of s.ships) {
      if (!waiting || sh.destroyed) continue;
      if (s.phase === 'pick' && sh.faction === this.player && !sh.activated)
        clickable.set(sh.id, 'own');
      if (s.activation && sh.faction !== this.player) clickable.set(sh.id, 'enemy');
    }
    const act = s.activation;
    const lim = limits(s);
    const isPlayerActive = active?.faction === this.player;
    const target = isPlayerActive ? this.targetId : this.aiTargetId;
    const model: BoardModel = {
      ships: frameShips,
      activeId: act?.shipId ?? null,
      moveLeft:
        act && lim && !act.fired
          ? [Math.max(0, lim.minMove - act.moved), lim.maxMove - act.moved]
          : null,
      targetId: target,
      targetOk: isPlayerActive ? checks.fire.ok || !!act?.fired : true,
      clickable,
      inspectId: this.inspectId,
    };
    this.board.render(model, animMs);
    const st = statusText(s, this.player!, this.busy);
    const inspected = s.ships.find((x) => x.id === this.inspectId) ?? null;
    const reasons = (['forward', 'port', 'fire'] as const)
      .map((k) => checks[k])
      .filter((c): c is { ok: false; reason: string } => !c.ok)
      .map((c) => c.reason);
    this.panel.update({
      status: st.text,
      statusTone: st.tone,
      hint: waiting && act ? [...new Set(reasons)].join(' · ') : '',
      ship: inspected ?? active,
      shipRole: inspected ? 'inspect' : active ? 'active' : null,
      act: inspected ? null : act,
      lim: inspected ? null : lim,
      target: s.ships.find((x) => x.id === target) ?? null,
      checks,
    });
  }
}
