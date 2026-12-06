import { BoardView } from './board.ts';
import type { GameController } from './controller.ts';
import { getActiveShip, isCrippled } from './movement.ts';
import {
  buildStatusPrompt,
  renderResultBanner,
  renderSelectScreen,
  renderTelemetryHtml,
} from './panels.ts';
import { renderDieSvg } from './ship-art.ts';
import type { OrderType } from './types.ts';

function button(
  testId: string,
  label: string,
  sub: string,
  onClick: () => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cmd-btn';
  btn.setAttribute('data-testid', testId);
  btn.innerHTML = `<span class="cmd-label">${label}</span><span class="cmd-sub">${sub}</span>`;
  btn.addEventListener('click', onClick);
  return btn;
}

export class GameUI {
  private readonly root: HTMLElement;
  private readonly boardView: BoardView;

  private battleRoot: HTMLElement | null = null;
  private turnCounterEl!: HTMLElement;
  private phasePillEl!: HTMLElement;
  private initPillEl!: HTMLElement;
  private resultSlotEl!: HTMLElement;
  private statusPromptEl!: HTMLElement;
  private telemetryEl!: HTMLElement;
  private rosterEl!: HTMLElement;
  private diceLabelEl!: HTMLElement;
  private diceGridEl!: HTMLElement;
  private logListEl!: HTMLElement;

  private cmdForward!: HTMLButtonElement;
  private cmdPort!: HTMLButtonElement;
  private cmdStarboard!: HTMLButtonElement;
  private cmdFire!: HTMLButtonElement;
  private cmdEnd!: HTMLButtonElement;
  private orderAaf!: HTMLButtonElement;
  private orderCtnh!: HTMLButtonElement;
  private orderLock!: HTMLButtonElement;
  private orderBrace!: HTMLButtonElement;

  private lastScreen: string | null = null;
  private lastLogCount = 0;

  constructor(
    root: HTMLElement,
    private readonly ctrl: GameController,
  ) {
    this.root = root;
    this.boardView = new BoardView(ctrl);
  }

  public render(): void {
    const screen = this.ctrl.state.screen;
    if (screen === 'select') {
      this.battleRoot = null;
      this.lastLogCount = 0;
      this.lastScreen = 'select';
      renderSelectScreen(this.ctrl, this.root);
      return;
    }

    if (this.lastScreen === 'select' || !this.battleRoot) {
      this.mountBattleShell();
    }
    this.lastScreen = screen;
    this.syncBattleShell();
  }

  private mountBattleShell(): void {
    this.root.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'battle-shell';

    const header = document.createElement('header');
    header.className = 'top-bar frame';

    const titleBlock = document.createElement('div');
    titleBlock.className = 'title-block';
    titleBlock.innerHTML = `<h1 data-testid="game-title">Void War Rebellion</h1>`;

    const meta = document.createElement('div');
    meta.className = 'meta-pills';

    this.turnCounterEl = document.createElement('span');
    this.turnCounterEl.className = 'pill pill-turn';
    this.turnCounterEl.setAttribute('data-testid', 'turn-counter');

    this.initPillEl = document.createElement('span');
    this.initPillEl.className = 'pill';

    this.phasePillEl = document.createElement('span');
    this.phasePillEl.className = 'pill pill-phase';

    const seedPill = document.createElement('span');
    seedPill.className = 'pill';
    const seedStrong = document.createElement('strong');
    seedStrong.textContent = this.ctrl.state.seed;
    seedPill.append('Seed: ', seedStrong);

    meta.append(this.turnCounterEl, this.initPillEl, this.phasePillEl, seedPill);
    header.append(titleBlock, meta);

    this.resultSlotEl = document.createElement('div');

    const mainGrid = document.createElement('main');
    mainGrid.className = 'battle-grid';

    const leftCol = document.createElement('div');
    leftCol.className = 'board-column';
    leftCol.append(this.boardView.root);

    this.rosterEl = document.createElement('div');
    this.rosterEl.className = 'roster-strip glass';
    this.rosterEl.setAttribute('aria-label', 'Fleet Roster');
    leftCol.append(this.rosterEl);

    const rightCol = document.createElement('aside');
    rightCol.className = 'control-column';

    const cmdPanel = document.createElement('section');
    cmdPanel.className = 'glass command-panel';
    cmdPanel.setAttribute('aria-label', 'Ship Commands');

    this.statusPromptEl = document.createElement('p');
    this.statusPromptEl.className = 'status-prompt';

    this.cmdPort = button('cmd-turn-port', '↺ Port 45°', 'Turn left', () =>
      this.ctrl.commandTurn('port'),
    );
    this.cmdForward = button('cmd-forward', '▲ Ahead +1', 'Step straight', () =>
      this.ctrl.commandForward(),
    );
    this.cmdStarboard = button('cmd-turn-starboard', '↻ Stbd 45°', 'Turn right', () =>
      this.ctrl.commandTurn('starboard'),
    );
    this.cmdFire = button('cmd-fire', '✦ Fire', 'Shoot target', () => void this.ctrl.commandFire());
    this.cmdEnd = button(
      'end-activation',
      '✓ End Activation',
      'Finish unit',
      () => void this.ctrl.commandEndActivation(),
    );
    this.cmdFire.classList.add('btn-fire');
    this.cmdEnd.classList.add('btn-end');

    const moveGrid = document.createElement('div');
    moveGrid.className = 'cmd-grid';
    moveGrid.append(this.cmdPort, this.cmdForward, this.cmdStarboard, this.cmdFire, this.cmdEnd);

    const ordersHead = document.createElement('div');
    ordersHead.className = 'orders-head';
    ordersHead.textContent = 'Special Orders (2d6 ≤ Ld before moving)';

    const orderAction = (order: OrderType) => () => void this.ctrl.commandOrder(order);
    this.orderAaf = button(
      'order-all-ahead-full',
      'All Ahead Full',
      '+1d6 spd, no turns/lance',
      orderAction('all-ahead-full'),
    );
    this.orderCtnh = button(
      'order-come-to-new-heading',
      'Come to Heading',
      '+1 turn, 0 dist, +1 col',
      orderAction('come-to-new-heading'),
    );
    this.orderLock = button(
      'order-lock-on',
      'Lock On',
      'Re-roll misses, no turns',
      orderAction('lock-on'),
    );
    this.orderBrace = button(
      'order-brace',
      'Brace Impact',
      '4+ hull save, no firing',
      orderAction('brace'),
    );

    const orderGrid = document.createElement('div');
    orderGrid.className = 'order-grid';
    orderGrid.append(this.orderAaf, this.orderCtnh, this.orderLock, this.orderBrace);

    cmdPanel.append(this.statusPromptEl, moveGrid, ordersHead, orderGrid);

    const dicePanel = document.createElement('section');
    dicePanel.className = 'glass dice-panel';
    dicePanel.setAttribute('data-testid', 'dice-tray');
    dicePanel.setAttribute('aria-label', 'Dice Tray');

    this.diceLabelEl = document.createElement('div');
    this.diceLabelEl.className = 'dice-label';
    this.diceGridEl = document.createElement('div');
    this.diceGridEl.className = 'dice-grid';
    dicePanel.append(this.diceLabelEl, this.diceGridEl);

    this.telemetryEl = document.createElement('section');
    this.telemetryEl.className = 'telemetry-stack';
    this.telemetryEl.setAttribute('aria-label', 'Ship Telemetry');

    const logPanel = document.createElement('section');
    logPanel.className = 'glass log-panel';
    logPanel.innerHTML = `<div class="log-head"><h3>Combat Log</h3></div>`;
    this.logListEl = document.createElement('div');
    this.logListEl.className = 'combat-log';
    this.logListEl.setAttribute('data-testid', 'combat-log');
    this.logListEl.setAttribute('tabindex', '0');
    this.logListEl.setAttribute('role', 'region');
    this.logListEl.setAttribute('aria-label', 'Combat Log Entries');
    logPanel.append(this.logListEl);

    rightCol.append(cmdPanel, dicePanel, this.telemetryEl, logPanel);
    mainGrid.append(leftCol, rightCol);
    shell.append(header, this.resultSlotEl, mainGrid);
    this.root.append(shell);
    this.battleRoot = shell;
  }

  private syncBattleShell(): void {
    const state = this.ctrl.state;
    this.turnCounterEl.textContent = `Turn ${state.turn} / ${state.turnLimit}`;
    this.initPillEl.textContent = state.initiative
      ? `Init: ${state.initiative.toUpperCase()}`
      : 'Init: Rolling…';

    const playerTurn = this.ctrl.isPlayerTurn();
    if (state.screen === 'result') {
      this.phasePillEl.textContent = `Battle Ended (${(state.result ?? 'draw').toUpperCase()})`;
      this.phasePillEl.className = 'pill pill-phase is-ended';
    } else if (state.phase === 'end-phase') {
      this.phasePillEl.textContent = 'End Phase: Fires & Repairs';
      this.phasePillEl.className = 'pill pill-phase is-ai';
    } else if (state.activeSide === state.aiFaction) {
      this.phasePillEl.textContent = 'Enemy AI Activating…';
      this.phasePillEl.className = 'pill pill-phase is-ai';
    } else if (state.phase === 'pick') {
      this.phasePillEl.textContent = 'Your Turn: Pick a Ship';
      this.phasePillEl.className = 'pill pill-phase is-player';
    } else {
      const ship = getActiveShip(state);
      this.phasePillEl.textContent = `Active: ${ship?.name ?? ''} (${state.phase ?? ''})`;
      this.phasePillEl.className = 'pill pill-phase is-player';
    }

    if (state.screen === 'result') {
      if (!this.resultSlotEl.querySelector('[data-testid="result-screen"]')) {
        this.resultSlotEl.innerHTML = renderResultBanner(this.ctrl);
        this.resultSlotEl
          .querySelector('[data-testid="restart"]')
          ?.addEventListener('click', () => this.ctrl.restart());
      }
    } else {
      this.resultSlotEl.innerHTML = '';
    }

    this.boardView.sync();
    this.syncCommands(playerTurn);
    this.syncDiceTray();
    this.telemetryEl.innerHTML = renderTelemetryHtml(this.ctrl);
    this.syncRoster();
    this.syncLog();
  }

  private syncCommands(playerTurn: boolean): void {
    const active = getActiveShip(this.ctrl.state);

    this.cmdForward.disabled = !this.ctrl.canPlayerStep();
    const canTurn = this.ctrl.canPlayerTurn();
    this.cmdPort.disabled = !canTurn;
    this.cmdStarboard.disabled = !canTurn;
    this.cmdFire.disabled = !this.ctrl.canPlayerFire();
    this.cmdEnd.disabled = !(playerTurn && !!active);

    const canOrder = this.ctrl.canPlayerOrder();
    this.orderAaf.disabled = !canOrder;
    this.orderCtnh.disabled = !canOrder;
    this.orderLock.disabled = !canOrder;
    this.orderBrace.disabled = !canOrder;

    this.statusPromptEl.textContent = buildStatusPrompt(this.ctrl, playerTurn);
  }

  private syncDiceTray(): void {
    const { label, dice } = this.ctrl.diceTray;
    this.diceLabelEl.textContent = label;
    if (dice.length === 0) {
      this.diceGridEl.innerHTML = `<span class="dim dice-empty">No rolls yet</span>`;
      return;
    }
    this.diceGridEl.innerHTML = dice
      .map(
        (d) => `
      <span
        class="die tone-${d.tone ?? 'neutral'}"
        data-testid="die"
        data-value="${d.value}"
        data-rolling="${d.rolling ? 'true' : 'false'}"
        aria-label="Die ${d.value}${d.rolling ? ' rolling' : ''}"
      >
        ${renderDieSvg(d.value)}
        <span class="die-num">${d.value}</span>
      </span>`,
      )
      .join('');
  }

  private syncRoster(): void {
    const state = this.ctrl.state;
    this.rosterEl.innerHTML = '';
    for (const s of state.ships) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const crippled = !s.destroyed && isCrippled(s);
      btn.className = [
        'roster-chip',
        s.faction,
        state.activeShipId === s.id ? 'is-active' : '',
        state.targetId === s.id ? 'is-target' : '',
        s.activated ? 'is-activated' : '',
        s.destroyed ? 'is-destroyed' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const short = s.id.toUpperCase();
      const hp = s.destroyed ? (s.hulk ? 'HULK' : 'DEAD') : `${s.hits}/${s.maxHits}`;
      btn.innerHTML = `<strong>${short}</strong> <span>${hp}${crippled ? ' !' : ''}</span>`;
      btn.addEventListener('click', () => this.ctrl.clickShip(s.id));
      this.rosterEl.append(btn);
    }
  }

  private syncLog(): void {
    const log = this.ctrl.state.log;
    if (log.length < this.lastLogCount) {
      this.logListEl.innerHTML = '';
      this.lastLogCount = 0;
    }
    if (log.length === this.lastLogCount) return;

    for (let i = this.lastLogCount; i < log.length; i += 1) {
      const line = log[i];
      const entry = document.createElement('div');
      entry.className = 'log-entry';
      entry.setAttribute('data-testid', 'log-entry');
      if (line.includes('EXPLODES') || line.includes('destroyed') || line.includes('crit:')) {
        entry.classList.add('is-alert');
      } else if (line.includes('Initiative') || line.includes('Battle concluded')) {
        entry.classList.add('is-highlight');
      }
      entry.textContent = line;
      this.logListEl.append(entry);
    }
    this.lastLogCount = log.length;
    this.logListEl.scrollTop = this.logListEl.scrollHeight;
  }
}
