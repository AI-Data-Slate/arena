// Dice tray: shows the most recent roll, tumbling (data-rolling="true") then settled with
// data-value 1..6 (CONTRACT 2.2). Faces while tumbling are cosmetic and never use the game RNG.
import { h, wait } from './dom';

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function face(el: HTMLElement, value: number): void {
  el.setAttribute('data-value', String(value));
  el.replaceChildren(
    ...Array.from({ length: 9 }, (_, i) =>
      h('span', { class: PIPS[value].includes(i) ? 'pip on' : 'pip' }),
    ),
  );
}

export interface RollView {
  label: string;
  dice: number[];
  success?: boolean[];
  /** Optional per-die caption, e.g. IMP / TRA for initiative. */
  captions?: string[];
  tone: 'imperial' | 'traitor' | 'neutral';
}

export class DiceTray {
  readonly el: HTMLElement;
  private label = h('div', { class: 'dice-label' }, 'Dice tray');
  private row = h('div', { class: 'dice-row' });
  private summary = h('div', { class: 'dice-summary' });

  constructor() {
    this.el = h(
      'section',
      {
        'data-testid': 'dice-tray',
        class: 'dice-tray',
        'aria-live': 'polite',
        'aria-label': 'Dice tray',
      },
      this.label,
      this.row,
      this.summary,
    );
    this.row.append(h('span', { class: 'dice-empty' }, 'Awaiting the first roll…'));
  }

  /** Animate a roll for `ms` milliseconds, then settle on the real values. */
  async show(roll: RollView, ms: number): Promise<void> {
    this.el.dataset.tone = roll.tone;
    this.label.textContent = roll.label;
    this.summary.textContent = '';
    const dice = roll.dice.map((_, i) =>
      h('div', { 'data-testid': 'die', class: 'die', 'data-rolling': 'true', style: `--i:${i}` }),
    );
    this.row.replaceChildren(
      ...dice.map((d, i) =>
        roll.captions ? h('div', { class: 'die-wrap' }, d, h('small', {}, roll.captions[i])) : d,
      ),
    );
    let tick = 0;
    const spin = (): void => {
      tick += 1;
      dice.forEach((d, i) => face(d, ((tick * 5 + i * 3 + roll.dice[i]) % 6) + 1));
    };
    spin();
    const timer = setInterval(spin, 70);
    await wait(ms);
    clearInterval(timer);
    dice.forEach((d, i) => {
      face(d, roll.dice[i]);
      d.setAttribute('data-rolling', 'false');
      const ok = roll.success?.[i];
      d.classList.add(ok === undefined ? 'neutral' : ok ? 'success' : 'fail');
    });
    if (roll.success) {
      const n = roll.success.filter(Boolean).length;
      this.summary.textContent = `${n} success${n === 1 ? '' : 'es'}`;
    } else if (roll.dice.length === 2 && !roll.captions) {
      this.summary.textContent = `total ${roll.dice[0] + roll.dice[1]}`;
    }
  }

  clear(): void {
    this.label.textContent = 'Dice tray';
    this.summary.textContent = '';
    this.row.replaceChildren(h('span', { class: 'dice-empty' }, 'Awaiting the first roll…'));
  }
}
