// Faction select screen and result overlay (CONTRACT 2.1, 2.4).
import { classOf, fleetOf } from '../engine/data';
import type { Faction } from '../engine/types';
import { h } from './dom';

const BLURB: Record<Faction, string> = {
  imperial:
    'Armoured prows, crushing broadsides and a prow nova lance. Slow, stubborn, hard to kill head-on.',
  traitor:
    'Fast raiders with long-range batteries and more lances. Strike from afar, keep the weak prows turned away.',
};

export class SelectScreen {
  readonly el: HTMLElement;
  private buttons = new Map<Faction, HTMLButtonElement>();
  private start: HTMLButtonElement;
  chosen: Faction | null = null;

  constructor(seed: string, onStart: (f: Faction) => void) {
    const cards = (['imperial', 'traitor'] as const).map((f) => {
      const fleet = fleetOf(f);
      const units = fleet.units.map((u) => {
        const c = classOf(u.classId);
        return h('li', {}, h('b', {}, u.name), ` — ${c.name}, ${c.points} pts`);
      });
      const btn = h(
        'button',
        {
          type: 'button',
          class: `faction-card ${f}`,
          'data-testid': `faction-${f}`,
          'aria-pressed': 'false',
        },
        h('span', { class: 'faction-name' }, f === 'imperial' ? 'Imperial' : 'Traitor'),
        h('span', { class: 'fleet-name' }, fleet.name),
        h('span', { class: 'blurb' }, BLURB[f]),
        h('ul', { class: 'fleet-list' }, ...units),
      );
      btn.addEventListener('click', () => this.choose(f));
      this.buttons.set(f, btn);
      return btn;
    });
    this.start = h(
      'button',
      { type: 'button', class: 'btn start', 'data-testid': 'start-battle', disabled: true },
      'Start battle',
    );
    this.start.addEventListener('click', () => {
      if (this.chosen && !this.start.disabled) onStart(this.chosen);
    });
    this.el = h(
      'main',
      { class: 'select-screen', 'data-testid': 'faction-select' },
      h('p', { class: 'rivets' }, '◆ ◆ ◆'),
      h('h1', { 'data-testid': 'game-title', class: 'game-title' }, 'Void War Rebellion'),
      h(
        'p',
        { class: 'subtitle' },
        'Choose your allegiance. The machine spirit commands the other fleet.',
      ),
      h('div', { class: 'faction-cards' }, ...cards),
      this.start,
      h(
        'p',
        { class: 'select-foot dim' },
        `Seed ${seed} · six turns · alternate activations · every die is rolled in the open.`,
      ),
    );
  }

  private choose(f: Faction): void {
    this.chosen = f;
    for (const [k, b] of this.buttons) b.setAttribute('aria-pressed', String(k === f));
    this.start.disabled = false;
    this.start.textContent = `Start battle as ${f === 'imperial' ? 'Imperial' : 'Traitor'}`;
  }
}

export function resultScreen(
  result: 'victory' | 'defeat' | 'draw',
  reason: string,
  score: { imperial: number; traitor: number } | null,
  player: Faction,
  onRestart: () => void,
): HTMLElement {
  const title = { victory: 'Victory', defeat: 'Defeat', draw: 'Draw' }[result];
  const flavour = {
    victory: 'The enemy fleet is broken. Your name will be read aloud in the halls of the fleet.',
    defeat: 'Your fleet burns in the void. The survivors will not speak of this day.',
    draw: 'Both fleets limp away, neither able to claim the field.',
  }[result];
  const restart = h(
    'button',
    { type: 'button', class: 'btn start', 'data-testid': 'restart' },
    'Restart',
  );
  restart.addEventListener('click', onRestart);
  const you = player === 'imperial' ? 'Imperial (you)' : 'Imperial';
  const them = player === 'traitor' ? 'Traitor (you)' : 'Traitor';
  return h(
    'div',
    { class: 'result-backdrop' },
    h(
      'section',
      {
        class: `result-screen ${result}`,
        'data-testid': 'result-screen',
        'data-result': result,
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': title,
      },
      h('p', { class: 'rivets' }, '◆ ◆ ◆'),
      h('h2', { class: 'result-title' }, title),
      h('p', { class: 'result-reason' }, reason),
      score
        ? h(
            'p',
            { class: 'result-score' },
            `Victory points: ${you} ${score.imperial} · ${them} ${score.traitor}`,
          )
        : '',
      h('p', { class: 'dim' }, flavour),
      restart,
    ),
  );
}
