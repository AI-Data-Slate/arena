import type { SpecialOrder } from './types.ts';
import type { UiCallbacks } from './ui.ts';

export interface BattleHudRefs {
  turnCounterEl: HTMLElement;
  phaseIndicatorEl: HTMLElement;
  boardWrapEl: HTMLElement;
  diceTrayEl: HTMLElement;
  inspectorEl: HTMLElement;
  logEl: HTMLElement;
  cmdMoveBtn: HTMLButtonElement;
  cmdLeftBtn: HTMLButtonElement;
  cmdRightBtn: HTMLButtonElement;
  cmdFireBtn: HTMLButtonElement;
  cmdEndBtn: HTMLButtonElement;
  orderBtns: Array<{ order: SpecialOrder; btn: HTMLButtonElement }>;
}

export function mountBattleHud(appRoot: HTMLElement, cb: UiCallbacks): BattleHudRefs {
  const shell = document.createElement('div');
  shell.className = 'battle-shell';

  const topbar = document.createElement('header');
  topbar.className = 'battle-topbar';
  const title = document.createElement('h1');
  title.setAttribute('data-testid', 'game-title');
  title.textContent = 'Void War Rebellion';
  const pills = document.createElement('div');
  pills.className = 'hud-pills';
  const turnCounterEl = document.createElement('span');
  turnCounterEl.className = 'hud-pill';
  turnCounterEl.setAttribute('data-testid', 'turn-counter');
  const phaseIndicatorEl = document.createElement('span');
  phaseIndicatorEl.className = 'hud-pill';
  phaseIndicatorEl.setAttribute('data-testid', 'phase-indicator');
  pills.append(turnCounterEl, phaseIndicatorEl);
  topbar.append(title, pills);

  const layout = document.createElement('main');
  layout.className = 'battle-layout';

  const boardCol = document.createElement('section');
  boardCol.className = 'board-column';
  const boardWrapEl = document.createElement('div');
  boardWrapEl.className = 'board-wrap';

  const cmdBar = document.createElement('div');
  cmdBar.className = 'cmd-bar';
  const mkCmd = (id: string, label: string, extra: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `cmd-btn ${extra}`.trim();
    b.setAttribute('data-testid', id);
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  };
  const cmdMoveBtn = mkCmd('cmd-forward', 'Move', '', () => cb.onMoveForward());
  const cmdLeftBtn = mkCmd('cmd-turn-port', 'Turn L', '', () => cb.onTurnLeft());
  const cmdRightBtn = mkCmd('cmd-turn-starboard', 'Turn R', '', () => cb.onTurnRight());
  const cmdFireBtn = mkCmd('cmd-fire', 'Fire', 'cmd-fire-btn', () => cb.onFire());
  const cmdEndBtn = mkCmd('end-activation', 'End', 'cmd-end-btn', () => cb.onEndActivation());
  cmdBar.append(cmdMoveBtn, cmdLeftBtn, cmdRightBtn, cmdFireBtn, cmdEndBtn);

  const ordersBar = document.createElement('div');
  ordersBar.className = 'orders-bar';
  const orderBtns: Array<{ order: SpecialOrder; btn: HTMLButtonElement }> = [];
  const orderDefs: Array<{ order: SpecialOrder; id: string; label: string }> = [
    { order: 'all_ahead_full', id: 'order-all-ahead-full', label: 'All Ahead Full' },
    { order: 'come_to_new_heading', id: 'order-come-to-new-heading', label: 'New Heading' },
    { order: 'lock_on', id: 'order-lock-on', label: 'Lock On' },
    { order: 'brace_for_impact', id: 'order-brace', label: 'Brace' },
  ];
  for (const od of orderDefs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'order-btn';
    b.setAttribute('data-testid', od.id);
    b.textContent = od.label;
    b.addEventListener('click', () => cb.onAttemptOrder(od.order));
    ordersBar.appendChild(b);
    orderBtns.push({ order: od.order, btn: b });
  }

  boardCol.append(boardWrapEl, cmdBar, ordersBar);

  const sideCol = document.createElement('aside');
  sideCol.className = 'side-column';

  const inspPanel = document.createElement('div');
  inspPanel.className = 'panel';
  const inspTitle = document.createElement('h2');
  inspTitle.className = 'panel-title';
  inspTitle.textContent = 'Vessel Status';
  const inspectorEl = document.createElement('div');
  inspPanel.append(inspTitle, inspectorEl);

  const dicePanel = document.createElement('div');
  dicePanel.className = 'panel';
  const diceTitle = document.createElement('h2');
  diceTitle.className = 'panel-title';
  diceTitle.textContent = 'Dice Tray';
  const diceTrayEl = document.createElement('div');
  diceTrayEl.setAttribute('data-testid', 'dice-tray');
  dicePanel.append(diceTitle, diceTrayEl);

  const logPanel = document.createElement('div');
  logPanel.className = 'panel';
  const logTitle = document.createElement('h2');
  logTitle.className = 'panel-title';
  logTitle.textContent = 'Combat Log';
  const logEl = document.createElement('div');
  logEl.className = 'battle-log';
  logEl.setAttribute('data-testid', 'combat-log');
  logPanel.append(logTitle, logEl);

  sideCol.append(inspPanel, dicePanel, logPanel);
  layout.append(boardCol, sideCol);
  shell.append(topbar, layout);

  appRoot.replaceChildren(shell);

  return {
    turnCounterEl,
    phaseIndicatorEl,
    boardWrapEl,
    diceTrayEl,
    inspectorEl,
    logEl,
    cmdMoveBtn,
    cmdLeftBtn,
    cmdRightBtn,
    cmdFireBtn,
    cmdEndBtn,
    orderBtns,
  };
}
