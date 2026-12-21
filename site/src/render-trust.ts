import type { DemoManifest } from './data.js';
import { el } from './dom.js';
import { percent, type Board, type Leaderboard } from './leaderboard.js';

/** Pair matrix: row entry's wins–losses against the column entry, shaded by win share. */
export function matrixSection(
  board: Board,
  demos: Map<string, DemoManifest>,
  order?: string[],
): HTMLElement {
  const { ids, cells } = board.matrix;
  const label = (id: string): string => demos.get(id)?.title ?? id;
  const ordered = (order ?? board.entries.map((e) => e.id)).filter((id) => ids.includes(id));
  const head = el('tr', {}, el('th', { scope: 'col', text: 'Row beat column' }));
  for (const id of ordered)
    head.append(el('th', { scope: 'col', class: 'matrix-col', text: label(id) }));
  const body = ordered.map((rowId) => {
    const tr = el('tr', {}, el('th', { scope: 'row', text: label(rowId) }));
    for (const colId of ordered) {
      const c = cells[ids.indexOf(rowId)]?.[ids.indexOf(colId)];
      if (!c || rowId === colId) {
        tr.append(el('td', { class: 'matrix-self', 'aria-label': 'Same entry', text: '·' }));
        continue;
      }
      const games = c.w + c.l + c.t;
      const share = games === 0 ? 0.5 : (c.w + c.t / 2) / games;
      const td = el('td', { class: 'matrix-cell', text: `${c.w}–${c.l}${c.t ? `–${c.t}` : ''}` });
      td.style.setProperty('--share', share.toFixed(2));
      td.title = `${label(rowId)} against ${label(colId)}: ${c.w} wins, ${c.l} losses, ${c.t} ties`;
      tr.append(td);
    }
    return tr;
  });
  return el(
    'section',
    { class: 'subsection', 'aria-labelledby': 'matrix-title', 'data-testid': 'pair-matrix' },
    el('h2', { id: 'matrix-title', class: 'display', text: 'Pair matrix' }),
    el('p', {
      class: 'muted',
      text: 'Verdicts for every pair, read along the row: wins–losses (–ties). Warmer cells are where the row entry won most.',
    }),
    el(
      'div',
      { class: 'table-scroll' },
      el('table', { class: 'matrix' }, el('thead', {}, head), el('tbody', {}, ...body)),
    ),
  );
}

function stat(
  label: string,
  value: string,
  note: string,
  tone: 'ok' | 'bad' | 'plain' = 'plain',
): HTMLElement {
  return el(
    'div',
    { class: `stat stat-${tone}` },
    el('dt', { text: label }),
    el('dd', { class: 'stat-value', text: value }),
    el('dd', { class: 'stat-note muted', text: note }),
  );
}

export function trustSection(leaderboard: Leaderboard): HTMLElement {
  const t = leaderboard.trust;
  const stats = [
    stat(
      'Floor check',
      t.floor_check.passed ? 'Passed' : 'Failed',
      t.floor_check.detail,
      t.floor_check.passed ? 'ok' : 'bad',
    ),
    stat(
      'Judge agreement',
      percent(t.judge_agreement),
      'Share of pairs on which all three judges agree.',
    ),
    stat(
      'Order effect',
      percent(t.order_effect),
      'Share of verdicts won by side A. Far from 50% means position bias.',
    ),
    stat(
      'Human agreement',
      t.human_agreement === null ? 'No ballots yet' : percent(t.human_agreement),
      'How often human votes match the agent board.',
    ),
  ];
  const preference = el(
    'table',
    { class: 'plain-table' },
    el('caption', { class: 'sr-only', text: 'Self-preference by judge family' }),
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        ...['Judge family', 'Picked own family', 'Others picked it', 'Gap'].map((h) =>
          el('th', { scope: 'col', text: h }),
        ),
      ),
    ),
    el(
      'tbody',
      {},
      ...t.self_preference.map((p) =>
        el(
          'tr',
          {},
          el('th', { scope: 'row', text: p.family }),
          el('td', { text: percent(p.own) }),
          el('td', { text: percent(p.others) }),
          el('td', {
            text:
              p.gap === undefined
                ? '—'
                : `${Math.round(p.gap * 100)} pts${p.n ? ` (n=${p.n})` : ''}`,
          }),
        ),
      ),
    ),
  );
  return el(
    'section',
    { class: 'subsection', 'aria-labelledby': 'trust-title', 'data-testid': 'trust-report' },
    el('h2', { id: 'trust-title', class: 'display', text: 'Trust report' }),
    el('p', {
      class: 'muted',
      text: 'Is the judging trustworthy? These checks are published with every result.',
    }),
    el('dl', { class: 'stat-grid' }, ...stats),
    el('div', { class: 'table-scroll' }, preference),
    leaderboard.published === false
      ? el('p', {
          class: 'muted',
          text: 'All three judge families are also contestant families, so read self-preference as a caution, not as clearance.',
        })
      : t.flagged_changes_top
        ? el('p', {
            class: 'banner',
            text: 'Removing same-family verdicts changes the top place; the version without them is the headline.',
          })
        : el('p', {
            class: 'muted',
            text: 'Removing verdicts where judge and entry share a model family does not change the top place.',
          }),
  );
}
