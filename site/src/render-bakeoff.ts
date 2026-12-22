import { entriesOf, recordOf, type Arena, type BakeoffInfo, type DemoManifest } from './data.js';
import { axisBars, gateSummary, intervalBar } from './charts.js';
import { chip, el, emptyState, external, link } from './dom.js';
import { minutes, money, mediaUrl } from './format.js';
import {
  notSeparatedLabel,
  overlapping,
  scaleOf,
  tallyText,
  type Board,
  type BoardEntry,
  type BoardKind,
  type Leaderboard,
} from './leaderboard.js';
import { renderLegacy } from './render-legacy.js';
import { matrixSection, trustSection } from './render-trust.js';

const HEADERS: Array<[string, string]> = [
  ['rank', 'Rank'],
  ['entry', 'Entry'],
  ['model', 'Model'],
  ['harness', 'Harness'],
  ['rating', 'Rating and 95% interval'],
  ['record', 'W–L–T'],
  ['axes', 'Axes'],
  ['gates', 'Gates'],
  ['wall', 'Wall time'],
  ['cost', 'Cost'],
];

function cell(label: string, ...children: Array<Node | string>): HTMLElement {
  return el('td', { 'data-label': label }, ...children);
}

function row(
  entries: BoardEntry[],
  index: number,
  demos: Map<string, DemoManifest>,
  base: string,
  scale: { min: number; max: number },
): HTMLElement {
  const entry = entries[index] as BoardEntry;
  const demo = demos.get(entry.id);
  const shared = overlapping(entries, index);
  const poster = mediaUrl(base, demo?.evidence?.poster);
  const thumb = poster
    ? el('img', { class: 'row-thumb', src: poster, alt: '', loading: 'lazy' })
    : el('span', { class: 'row-thumb row-thumb-empty', 'aria-hidden': 'true' });
  const receipts = entry.receipts ?? demo?.receipts;
  const gateTotals = demo?.gates
    ? {
        passed: Object.values(demo.gates).filter(Boolean).length,
        total: Object.keys(demo.gates).length,
      }
    : entry.gates;
  const nameCell = cell(
    'Entry',
    el(
      'div',
      { class: 'cell-entry' },
      thumb,
      demo ? link(demo.title, `${base}entry/${demo.slug}/`, undefined, 'row-link') : entry.id,
    ),
  );
  const ratingCell = cell(
    'Rating',
    el(
      'div',
      { class: 'rating-cell' },
      el('span', { class: 'rating-num', text: String(entry.rating) }),
      el('span', { class: 'muted', text: ` ${entry.lo}–${entry.hi}` }),
    ),
    intervalBar(entry, scale),
  );
  if (shared.length > 0) {
    ratingCell.append(
      el('span', {
        class: 'not-separated',
        'data-testid': 'not-separated',
        title: 'The 95% intervals overlap, so the votes cannot order these entries.',
        text: `≈ Not separated from ${notSeparatedLabel(shared)}`,
      }),
    );
  }
  const tr = el(
    'tr',
    { 'data-testid': 'board-row', class: entry.dnf ? 'is-dnf' : '' },
    el('th', { scope: 'row', 'data-label': 'Rank', text: String(index + 1) }),
    nameCell,
    cell('Model', demo?.model ?? '—'),
    cell('Harness', demo?.harness ?? '—'),
    ratingCell,
    cell('W–L–T', `${entry.wins}–${entry.losses}–${entry.ties}`),
    cell('Axes', axisBars(entry, entries)),
    cell('Gates', gateSummary(gateTotals, entry.dnf === true || demo?.status === 'dnf')),
    cell('Wall time', receipts ? minutes(receipts.wall_minutes) : '—'),
    cell('Cost', receipts ? money(receipts.cost_usd) : '—'),
  );
  return tr;
}

function table(board: Board, demos: Map<string, DemoManifest>, base: string): HTMLElement {
  const scale = scaleOf(board.entries);
  const head = el(
    'tr',
    {},
    ...HEADERS.map(([key, label]) => el('th', { scope: 'col', class: `col-${key}`, text: label })),
  );
  return el(
    'div',
    { class: 'table-scroll' },
    el(
      'table',
      { class: 'board', 'data-testid': 'leaderboard' },
      el('caption', { class: 'sr-only', text: 'Leaderboard ranked by rating' }),
      el('thead', {}, head),
      el('tbody', {}, ...board.entries.map((_, i) => row(board.entries, i, demos, base, scale))),
    ),
  );
}

const ROLE_LABEL = { anchor: 'Anchor (v1)', broken: 'Broken fixture' } as const;

function recordRow(demo: DemoManifest, arena: Arena, base: string): HTMLElement {
  const record = recordOf(arena, demo);
  const poster = mediaUrl(base, demo.evidence?.poster);
  const thumb = poster
    ? el('img', { class: 'row-thumb', src: poster, alt: '', loading: 'lazy' })
    : el('span', { class: 'row-thumb row-thumb-empty', 'aria-hidden': 'true' });
  const dnf = demo.status === 'dnf' || record?.dnf === true;
  const gates = demo.gates
    ? {
        passed: Object.values(demo.gates).filter(Boolean).length,
        total: Object.keys(demo.gates).length,
      }
    : undefined;
  const r = demo.receipts;
  const hasReceipts = demo.role === undefined && r.wall_minutes > 0;
  return el(
    'tr',
    { 'data-testid': 'record-row', 'data-slug': demo.slug, class: dnf ? 'is-dnf' : '' },
    el(
      'th',
      { scope: 'row', 'data-label': 'Entry' },
      el(
        'div',
        { class: 'cell-entry' },
        thumb,
        // The role chip sits under the name so every column fits at 1440px.
        el(
          'div',
          { class: 'cell-name' },
          link(demo.title, `${base}entry/${demo.slug}/`, undefined, 'row-link'),
          demo.role ? chip(ROLE_LABEL[demo.role]) : null,
        ),
      ),
    ),
    el('td', { 'data-label': 'Model', text: demo.role ? '—' : demo.model }),
    el('td', { 'data-label': 'Harness', text: demo.role ? '—' : demo.harness }),
    el('td', {
      'data-label': 'W–L–T',
      'data-testid': 'record',
      text: record ? `${record.wins}–${record.losses}–${record.ties}` : '—',
    }),
    el(
      'td',
      { 'data-label': 'Gates' },
      demo.role === 'anchor'
        ? el('span', { class: 'chip chip-plain', text: 'No gates (anchor)' })
        : gateSummary(gates, dnf),
    ),
    el('td', { 'data-label': 'Wall time', text: hasReceipts ? minutes(r.wall_minutes) : '—' }),
    el('td', { 'data-label': 'Cost', text: hasReceipts ? money(r.cost_usd) : '—' }),
  );
}

function recordsTable(arena: Arena, info: BakeoffInfo, base: string): HTMLElement {
  const demos = entriesOf(arena, info.id);
  const heads = ['Entry', 'Model', 'Harness', 'W–L–T', 'Gates', 'Wall time', 'Cost'];
  return el(
    'div',
    { class: 'table-scroll' },
    el(
      'table',
      { class: 'board board-records', 'data-testid': 'records-table' },
      el('caption', { class: 'sr-only', text: 'Entry records, in alphabetical order' }),
      el('thead', {}, el('tr', {}, ...heads.map((h) => el('th', { scope: 'col', text: h })))),
      el('tbody', {}, ...demos.map((d) => recordRow(d, arena, base))),
    ),
  );
}

function withheldView(arena: Arena, info: BakeoffInfo, lb: Leaderboard, base: string): HTMLElement {
  const demos = new Map(entriesOf(arena, info.id).map((d) => [d.id ?? d.slug, d]));
  const order = entriesOf(arena, info.id).map((d) => d.id ?? d.slug);
  return el(
    'div',
    { class: 'board-host' },
    el('p', {
      class: 'banner',
      'data-testid': 'no-ranking',
      text:
        lb.withheld ??
        'No ranking is published for this run: the floor check failed, so the judging cannot be trusted to place the bottom of the board.',
    }),
    el('p', {
      class: 'muted board-note',
      'data-testid': 'board-note',
      text: `${tallyText(lb.boards.agent)}. Entries below are in alphabetical order, not by merit. No human ballots yet.`,
    }),
    recordsTable(arena, info, base),
    matrixSection(lb.boards.agent, demos, order),
  );
}

function docs(info: BakeoffInfo): HTMLElement {
  return el(
    'p',
    { class: 'doc-links' },
    'Read the rules: ',
    ...Object.entries(info.docs).flatMap(([label, href], i) => [
      i > 0 ? ' · ' : '',
      external(label, href),
    ]),
  );
}

function boardView(
  arena: Arena,
  info: BakeoffInfo,
  leaderboard: Leaderboard,
  base: string,
  root: HTMLElement,
  kind: BoardKind,
): void {
  const demos = new Map(entriesOf(arena, info.id).map((d) => [d.id ?? d.slug, d]));
  const board = leaderboard.boards[kind] ?? leaderboard.boards.agent;
  const toggle = el('div', { class: 'toggle', role: 'group', 'aria-label': 'Board' });
  for (const [value, label] of [
    ['agent', 'Agent judges'],
    ['human', 'Human votes'],
  ] as const) {
    const available = value === 'agent' || !!leaderboard.boards.human;
    const button = el(
      'button',
      {
        type: 'button',
        'data-testid': `board-${value}`,
        'aria-pressed': String(kind === value),
        class: 'toggle-btn',
      },
      label,
    );
    button.disabled = !available;
    button.addEventListener('click', () => boardView(arena, info, leaderboard, base, root, value));
    toggle.append(button);
  }
  const headlineNote =
    leaderboard.headline === kind
      ? 'This is the headline board.'
      : `The ${leaderboard.headline} board is the headline.`;
  root.replaceChildren(
    el('p', {
      class: 'muted board-note',
      'data-testid': 'board-note',
      text: `${tallyText(board)}. ${headlineNote}`,
    }),
    toggle,
    table(board, demos, base),
    el(
      'p',
      { class: 'legend muted' },
      el('span', { class: 'not-separated', text: '≈ Not separated' }),
      ' marks entries whose 95% intervals overlap: the votes cannot put one ahead of the other. Receipts are shown next to the rating and are not part of it.',
    ),
    matrixSection(board, demos),
  );
}

export function renderBakeoff(id: string, arena: Arena, base: string, root: HTMLElement): void {
  const info = arena.bakeoffs.find((b) => b.id === id);
  const leaderboard = arena.boards[id];
  if (!info) {
    root.replaceChildren(
      emptyState('Bake-off not found', 'That bake-off is not in the index.', 'bakeoff-empty'),
    );
    return;
  }
  if (info.status === 'legacy' || !leaderboard) {
    renderLegacy(id, info, arena, base, root);
    return;
  }
  const withheld = leaderboard.published === false;
  const boardHost = withheld
    ? withheldView(arena, info, leaderboard, base)
    : el('div', { class: 'board-host' });
  if (!withheld) boardView(arena, info, leaderboard, base, boardHost, leaderboard.headline);
  root.replaceChildren(
    el(
      'div',
      { class: 'wrap page', 'data-testid': 'bakeoff-page' },
      el('p', { class: 'eyebrow', text: 'Bake-off' }),
      el('h1', { class: 'display', text: info.title }),
      el('p', { class: 'lede', text: info.question }),
      docs(info),
      info.fixture
        ? el('p', {
            class: 'banner',
            text: info.docs.Results
              ? "Sample data: invented entries and numbers that show the layout. None of it is from the real run; the real run's published result is in Results."
              : 'Sample data: invented entries and numbers that show the layout.',
          })
        : null,
      boardHost,
      trustSection(leaderboard),
    ),
  );
}
