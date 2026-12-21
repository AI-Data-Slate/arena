/** The v1 bake-off (Void War Rebellion): contestant cards and a scorecard. No iframes here. */
import {
  contestantsFor,
  formatDate,
  highestScore,
  shotFor,
  type Arena,
  type BakeoffInfo,
  type DemoManifest,
} from './data.js';
import { el, emptyState, external, link } from './dom.js';
import { mediaUrl, titleCase } from './format.js';
import { promptUrl, shotUrl } from './url.js';

function contestant(demo: DemoManifest, base: string): HTMLElement {
  const shot = shotUrl(base, shotFor(demo)) ?? mediaUrl(base, demo.evidence?.poster);
  return el(
    'article',
    { class: 'tile', 'data-testid': 'contestant' },
    el(
      'figure',
      { class: 'tile-media' },
      shot
        ? el('img', { src: shot, alt: `${demo.title} screenshot`, loading: 'lazy' })
        : el('span', { class: 'media-dnf-title', text: demo.title }),
    ),
    el(
      'div',
      { class: 'tile-body' },
      el('h3', {}, link(demo.title, `${base}entry/${demo.slug}/`, undefined, 'tile-link')),
      el('p', { class: 'tile-meta', text: `${demo.model} · ${demo.harness}` }),
      el(
        'p',
        { class: 'rating-line' },
        el('strong', { class: 'rating-num', text: highestScore(demo) ?? 'unscored' }),
      ),
      el('p', {}, external('View prompt', promptUrl(demo.prompt_ref))),
    ),
  );
}

function scorecard(demos: DemoManifest[]): HTMLElement {
  const heads = ['Contestant', 'Model', 'Harness', 'Date', 'Minutes', 'Tokens', 'Cost', 'Score'];
  const rows = demos.map((demo) =>
    el(
      'tr',
      {},
      el('th', { scope: 'row', 'data-label': heads[0] as string, text: demo.title }),
      ...[
        demo.model,
        demo.harness,
        formatDate(demo.date),
        String(demo.receipts.wall_minutes),
        `${demo.receipts.tokens_in}/${demo.receipts.tokens_out}`,
        `$${demo.receipts.cost_usd.toFixed(2)}`,
        highestScore(demo) ?? '—',
      ].map((text, i) => el('td', { 'data-label': heads[i + 1] as string, text })),
    ),
  );
  return el(
    'div',
    { class: 'table-scroll' },
    el(
      'table',
      { class: 'board', 'data-testid': 'scores-table' },
      el('thead', {}, el('tr', {}, ...heads.map((h) => el('th', { scope: 'col', text: h })))),
      el('tbody', {}, ...rows),
    ),
  );
}

export function renderLegacy(
  id: string,
  info: BakeoffInfo | undefined,
  arena: Arena,
  base: string,
  root: HTMLElement,
): void {
  const contestants = contestantsFor(arena.demos, id);
  const children: Array<HTMLElement | null> = [
    el('p', { class: 'eyebrow', text: 'Legacy bake-off (v1)' }),
    el('h1', {
      class: 'display',
      'data-testid': 'bakeoff-page',
      text: `${info?.title ?? titleCase(id)}`,
    }),
    el('p', {
      class: 'lede',
      text: 'A fixed spec built by three model and harness setups, scored against a rubric. It is kept for the record; the current bake-off is judged by blind pairwise votes.',
    }),
  ];
  if (contestants.length === 0) {
    root.replaceChildren(
      emptyState(
        'No contestants yet',
        'No demos are registered for this bake-off.',
        'bakeoff-empty',
      ),
    );
    return;
  }
  children.push(
    el(
      'div',
      { class: 'tile-grid', 'data-testid': 'contestant-grid' },
      ...contestants.map((d) => contestant(d, base)),
    ),
    el('h2', { class: 'display subsection', text: 'Receipts and scores' }),
    scorecard(contestants),
    el(
      'p',
      { class: 'doc-links' },
      'Judged results: ',
      external('RESULTS.md', info?.docs.Results ?? '#'),
    ),
  );
  const results = children[children.length - 1];
  results?.querySelector('a')?.setAttribute('data-testid', 'results-link');
  root.replaceChildren(el('div', { class: 'wrap page' }, ...children));
}
