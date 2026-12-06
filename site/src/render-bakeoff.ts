import { contestantsFor, formatDate, highestScore, shotFor, type DemoManifest } from './data.js';
import { backLink, el, link, panel } from './dom.js';
import { promptUrl, shotUrl } from './url.js';

const RESULTS_URL = 'https://github.com/AI-Data-Slate/arena/blob/main/bakeoffs/void-war/RESULTS.md';

function contestant(demo: DemoManifest, base: string): HTMLElement {
  const shot = shotUrl(base, shotFor(demo));
  const frame = el('iframe', {
    class: 'contestant-frame',
    'data-testid': 'contestant-frame',
    src: `${base}demos/${demo.slug}/`,
    title: `${demo.title} live demo`,
    loading: 'lazy',
    sandbox: 'allow-scripts',
  });
  const visual: HTMLElement = shot
    ? el(
        'div',
        { class: 'contestant-visual has-shot' },
        el(
          'picture',
          {},
          el('source', { media: '(max-width: 640px)', srcset: shot }),
          el('img', {
            class: 'contestant-shot',
            src: shot,
            alt: `${demo.title} screenshot`,
          }),
        ),
        frame,
      )
    : el('div', { class: 'contestant-visual' }, frame);
  return el(
    'article',
    { class: 'contestant', 'data-testid': 'contestant' },
    el('div', { class: 'contestant-stage' }, visual),
    el(
      'div',
      { class: 'contestant-body' },
      el('h3', { text: demo.title }),
      el('p', { class: 'dim', text: `${demo.model} · ${demo.harness}` }),
      el('p', { class: 'contestant-score', text: highestScore(demo) ?? 'unscored' }),
      el(
        'div',
        { class: 'contestant-links' },
        link('View details', `${base}demo/${demo.slug}/`),
        link('View prompt', promptUrl(demo.prompt_ref), 'prompt-link'),
      ),
    ),
  );
}

function receiptsTable(demos: DemoManifest[]): HTMLElement {
  const head = el(
    'tr',
    {},
    ...['Contestant', 'Model', 'Harness', 'Date', 'Minutes', 'Tokens', 'Cost', 'Score'].map((h) =>
      el('th', { scope: 'col', text: h }),
    ),
  );
  const rows = demos.map((demo) =>
    el(
      'tr',
      {},
      el('th', { scope: 'row', text: demo.title }),
      el('td', { text: demo.model }),
      el('td', { text: demo.harness }),
      el('td', { text: formatDate(demo.date) }),
      el('td', { text: String(demo.receipts.wall_minutes) }),
      el('td', { text: `${demo.receipts.tokens_in}/${demo.receipts.tokens_out}` }),
      el('td', { text: `$${demo.receipts.cost_usd.toFixed(2)}` }),
      el('td', { text: highestScore(demo) ?? '—' }),
    ),
  );
  return el(
    'div',
    { class: 'table-scroll' },
    el('table', { 'data-testid': 'scores-table' }, el('thead', {}, head), el('tbody', {}, ...rows)),
  );
}

export function renderBakeoff(
  id: string,
  demos: DemoManifest[],
  base: string,
  root: HTMLElement,
): void {
  const contestants = contestantsFor(demos, id);
  const title = id
    .split('-')
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(' ');
  const body: HTMLElement[] = [
    backLink(base),
    el('h2', { class: 'page-title', text: `${title} bake-off`, 'data-testid': 'bakeoff-page' }),
  ];

  if (contestants.length === 0) {
    body.push(
      panel(
        'No contestants yet',
        el('h3', { text: 'No contestants yet' }),
        el('p', {
          class: 'dim',
          text: 'No demos are registered for this bake-off. Results appear when contestant builds are published.',
          'data-testid': 'bakeoff-empty',
        }),
      ),
    );
  } else {
    body.push(
      panel(
        'Contestants',
        el('h3', {
          text: `${contestants.length} contestant${contestants.length === 1 ? '' : 's'}`,
        }),
        el(
          'div',
          { class: 'contestant-grid', 'data-testid': 'contestant-grid' },
          ...contestants.map((d) => contestant(d, base)),
        ),
      ),
      panel(
        'Receipts and scores',
        el('h3', { text: 'Receipts and scores' }),
        el('p', {
          class: 'table-hint dim',
          text: 'Scroll the table sideways to see all columns →',
        }),
        receiptsTable(contestants),
      ),
    );
  }

  body.push(
    el(
      'p',
      { class: 'results-row' },
      'Judged results: ',
      link('RESULTS.md', RESULTS_URL, 'results-link'),
    ),
  );
  root.replaceChildren(...body);
}
