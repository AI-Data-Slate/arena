import './styles.css';
import { GameController } from './controller';
import { HudRenderer } from './ui';
import type { CommandOrder } from './types';

declare global {
  interface Window {
    __arena?: {
      version: 1;
      title: string;
      getState(): {
        screen: string;
        turn: number;
        over: boolean;
        winner: string | null;
      };
    };
  }
}

function initDialogLightDismissFallback(): void {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

function bootstrap(): void {
  const params = new URLSearchParams(window.location.search);
  const attractMode = params.get('attract') === '1';
  const seed = params.get('seed') ?? `eclipse-${Math.floor(Math.random() * 1e9)}`;

  const canvas = document.getElementById('battle-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');
  if (!canvas || !hudRoot) throw new Error('Required DOM containers missing');

  initDialogLightDismissFallback();

  let hud: HudRenderer | null = null;
  const controller = new GameController(canvas, {
    attractMode,
    seed,
    onUiUpdate: () => hud?.render(),
  });
  hud = new HudRenderer(hudRoot, controller);

  // Register HARNESS read-only contract hook
  window.__arena = {
    version: 1,
    title: 'Iron Eclipse',
    getState: () => controller.getArenaState(),
  };

  // Pointer interactions directly on the tabletop star chart
  canvas.addEventListener('pointermove', (e) => {
    controller.handlePointerMove(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    controller.handlePointerClick(e.clientX, e.clientY);
  });

  // Keyboard command shortcuts
  window.addEventListener('keydown', (e) => {
    // Do not intercept keys while a native modal dialog is open
    if (document.querySelector('dialog[open]')) return;

    if (e.key === 'm' || e.key === 'M') {
      controller.audio.toggleMute();
      hud?.render();
      return;
    }

    if (controller.screen !== 'battle' || controller.attractMode) return;

    if (e.key === 'Tab') {
      e.preventDefault();
      controller.cycleReadyShip();
    } else if (e.key === ' ') {
      e.preventDefault();
      controller.endCurrentActivation();
    } else if (e.key === 'Enter') {
      if (controller.state?.subPhase === 'fire_weapons') {
        e.preventDefault();
        controller.fireAllRemainingForSelected();
      }
    } else {
      const orderMap: Record<string, CommandOrder> = {
        '1': 'standard',
        '2': 'ahead',
        '3': 'hard_turn',
        '4': 'lock_on',
        '5': 'brace',
      };
      const ord = orderMap[e.key];
      if (ord) controller.setPendingOrder(ord);
    }
  });

  controller.start();
}

bootstrap();
