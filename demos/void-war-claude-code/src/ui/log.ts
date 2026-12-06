// Combat log: one <li data-testid="log-entry"> per line, appended incrementally.
import type { LogLine } from '../engine/types';
import { h } from './dom';

export class CombatLog {
  readonly el: HTMLElement;
  private list = h('ol', { class: 'log-list' });
  private shown = 0;

  constructor() {
    this.el = h(
      'section',
      { class: 'combat-log', 'data-testid': 'combat-log', 'aria-label': 'Combat log', tabindex: 0 },
      h('h2', { class: 'panel-title' }, 'Combat log'),
      this.list,
    );
  }

  render(lines: LogLine[], upTo: number): void {
    const n = Math.min(upTo, lines.length);
    if (n < this.shown) {
      this.list.replaceChildren();
      this.shown = 0;
    }
    if (n === this.shown) return;
    for (let i = this.shown; i < n; i++) {
      this.list.append(
        h(
          'li',
          { 'data-testid': 'log-entry', class: `log-entry tone-${lines[i].tone}` },
          lines[i].text,
        ),
      );
    }
    this.shown = n;
    this.el.scrollTop = this.el.scrollHeight;
  }
}
