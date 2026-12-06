// Command panel: status banner, orders, helm and fire controls, ship card and reasons why a
// control is disabled. All controls are native <button>s (CONTRACT 2).
import { inArcAndRange, planBattery, weaponStrength } from '../engine/combat';
import { ORDER_NAMES } from '../engine/game';
import type { Check } from '../engine/legal';
import {
  baseSpeed,
  cls,
  currentLeadership,
  disabledWeapons,
  isCrippled,
  leadershipChance,
} from '../engine/stats';
import type { Activation, OrderKind, Ship } from '../engine/types';
import { CRIT_NAMES } from '../engine/damage';
import type { MoveLimits } from '../engine/stats';
import { h } from './dom';

export type Command = 'forward' | 'port' | 'starboard' | 'fire' | 'end';

export interface PanelModel {
  status: string;
  statusTone: 'player' | 'ai' | 'neutral';
  hint: string;
  ship: Ship | null;
  shipRole: 'active' | 'inspect' | null;
  act: Activation | null;
  lim: MoveLimits | null;
  target: Ship | null;
  checks: Record<Command, Check> & { orders: Record<OrderKind, Check> };
}

const ORDERS: { kind: OrderKind; id: string; short: string; tip: string }[] = [
  {
    kind: 'all-ahead-full',
    id: 'order-all-ahead-full',
    short: 'All Ahead Full',
    tip: '+1d6 speed, no turns, batteries +1 column, no lances',
  },
  {
    kind: 'come-to-new-heading',
    id: 'order-come-to-new-heading',
    short: 'New Heading',
    tip: '+1 turn, no turn distance, batteries +1 column',
  },
  {
    kind: 'lock-on',
    id: 'order-lock-on',
    short: 'Lock On',
    tip: 'No turns; re-roll every missed attack die once',
  },
  {
    kind: 'brace',
    id: 'order-brace',
    short: 'Brace',
    tip: 'No firing; save hull hits on 4+ until next activation',
  },
];

const COMMANDS: { cmd: Command; id: string; label: string; key: string; cls: string }[] = [
  { cmd: 'port', id: 'cmd-turn-port', label: '⟲ Port', key: 'A', cls: 'helm' },
  { cmd: 'forward', id: 'cmd-forward', label: '▲ Ahead 1', key: 'W', cls: 'helm' },
  { cmd: 'starboard', id: 'cmd-turn-starboard', label: 'Starboard ⟳', key: 'D', cls: 'helm' },
  { cmd: 'fire', id: 'cmd-fire', label: '✸ Fire', key: 'F', cls: 'fire' },
  { cmd: 'end', id: 'end-activation', label: 'End activation', key: 'E', cls: 'end' },
];

function enable(btn: HTMLButtonElement, chk: Check): void {
  btn.disabled = !chk.ok;
  btn.title = chk.ok ? (btn.dataset.tip ?? '') : chk.reason;
}

export class Panel {
  readonly status = h('div', { class: 'status-banner', role: 'status' });
  readonly controls: HTMLElement;
  readonly card = h('section', { class: 'ship-card', 'aria-label': 'Ship details' });
  private hint = h('p', { class: 'hint' });
  private orderBtns = new Map<OrderKind, HTMLButtonElement>();
  private cmdBtns = new Map<Command, HTMLButtonElement>();

  constructor(onCommand: (c: Command) => void, onOrder: (o: OrderKind) => void) {
    const orders = h('div', { class: 'orders', role: 'group', 'aria-label': 'Special orders' });
    for (const o of ORDERS) {
      const b = h(
        'button',
        { type: 'button', 'data-testid': o.id, class: 'btn order', 'data-tip': o.tip },
        o.short,
      );
      b.addEventListener('click', () => onOrder(o.kind));
      this.orderBtns.set(o.kind, b);
      orders.append(b);
    }
    const helm = h('div', { class: 'commands', role: 'group', 'aria-label': 'Ship commands' });
    for (const c of COMMANDS) {
      const b = h(
        'button',
        {
          type: 'button',
          'data-testid': c.id,
          class: `btn cmd ${c.cls}`,
          'aria-keyshortcuts': c.key,
        },
        c.label,
        h('kbd', {}, c.key),
      );
      b.addEventListener('click', () => onCommand(c.cmd));
      this.cmdBtns.set(c.cmd, b);
      helm.append(b);
    }
    this.controls = h(
      'section',
      { class: 'controls', 'aria-label': 'Controls' },
      h('h2', { class: 'panel-title' }, 'Orders · 2d6 ≤ Ld'),
      orders,
      h('h2', { class: 'panel-title' }, 'Helm & guns'),
      helm,
      this.hint,
    );
  }

  update(m: PanelModel): void {
    this.status.textContent = m.status;
    this.status.dataset.tone = m.statusTone;
    this.hint.textContent = m.hint;
    for (const [cmd, b] of this.cmdBtns) enable(b, m.checks[cmd]);
    for (const [kind, b] of this.orderBtns) enable(b, m.checks.orders[kind]);
    if (m.ship) {
      const ld = currentLeadership(m.ship);
      for (const b of this.orderBtns.values())
        b.dataset.chance = `${Math.round(leadershipChance(ld) * 100)}%`;
    }
    this.renderCard(m);
  }

  private renderCard(m: PanelModel): void {
    const sh = m.ship;
    if (!sh) {
      this.card.replaceChildren(
        h('h2', { class: 'panel-title' }, 'Ship'),
        h('p', { class: 'dim' }, 'Tap a ship to inspect it.'),
      );
      return;
    }
    const c = cls(sh);
    const rows: [string, string][] = [
      ['Hits', `${sh.hits}/${sh.maxHits}${isCrippled(sh) ? ' (crippled)' : ''}`],
      [
        'Shields',
        `${Math.max(0, c.shields - sh.blastMarkers)}/${c.shields} up · ${sh.blastMarkers} blast`,
      ],
      ['Speed', `${baseSpeed(sh)}${m.act ? ` · moved ${m.act.moved}` : ''}`],
      ['Ld', String(currentLeadership(sh))],
      ['Armour', `prow ${c.armour.prow} · flank ${c.armour.flank} · aft ${c.armour.aft}`],
    ];
    if (m.act && m.lim) {
      rows[2][1] = `moved ${m.act.moved} · min ${m.lim.minMove} · max ${m.lim.maxMove}`;
      rows.push([
        'Turns',
        `${m.act.turnsMade}/${m.lim.turnsAllowed} · ${m.lim.turnDistance} straight before each`,
      ]);
      rows.push([
        'Order',
        m.act.order ? ORDER_NAMES[m.act.order] : m.act.orderAttempted ? 'failed' : 'none',
      ]);
    }
    const crits = sh.criticals.map((x) =>
      h('span', { class: `chip crit-${x.kind}` }, CRIT_NAMES[x.kind]),
    );
    const off = disabledWeapons(sh);
    const weapons = c.weapons.map((w) => {
      let note = `${w.type} ${weaponStrength(sh, w)} · range ${w.range} · ${w.arcs.join('/')}`;
      let state = '';
      if (off.includes(w.id)) state = 'disabled';
      else if (m.act?.firedWeapons.includes(w.id)) state = 'fired';
      else if (m.shipRole === 'active' && m.target) {
        if (!inArcAndRange(sh, m.target, w)) state = 'no shot';
        else if (w.type === 'lance' && m.act?.order === 'all-ahead-full') state = 'no lances';
        else if (w.type === 'lance') {
          state = 'ready';
          note = `${weaponStrength(sh, w)} dice @ 4+`;
        } else {
          const p = planBattery(sh, m.target, w, m.act?.order ?? null);
          state = 'ready';
          note = `FP ${p.firepower} · col ${p.column}${p.shifts.length ? ` (${p.shifts.join(', ')})` : ''} → ${p.dice} dice @ ${p.armour}+`;
        }
      }
      return h(
        'li',
        { class: `weapon ${state.replace(' ', '-')}` },
        h('b', {}, w.name),
        h('span', { class: 'weapon-note' }, note),
        state ? h('em', {}, state) : '',
      );
    });
    this.card.replaceChildren(
      h(
        'h2',
        { class: `panel-title ${sh.faction}` },
        `${m.shipRole === 'active' ? 'Active · ' : ''}${sh.name}`,
      ),
      h('p', { class: 'ship-class' }, `${c.name} · ${c.points} pts`),
      h('dl', { class: 'stats' }, ...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
      crits.length ? h('div', { class: 'chips' }, ...crits) : '',
      h('ul', { class: 'weapons' }, ...weapons),
      m.target && m.shipRole === 'active'
        ? h('p', { class: 'target-note' }, `Target: ${m.target.name}`)
        : '',
    );
  }
}
