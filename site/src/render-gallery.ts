import {
  EMPTY_FILTERS,
  filterDemos,
  filterOptions,
  formatDate,
  highestScore,
  type DemoFilters,
  type DemoManifest,
} from './data.js';
import { el, panel } from './dom.js';

export interface GalleryState {
  filters: DemoFilters;
}

function select(
  testId: string,
  label: string,
  options: string[],
  value: string,
  onChange: (v: string) => void,
): HTMLElement {
  const control = el('select', { id: testId, 'data-testid': testId });
  control.append(el('option', { value: '' }, 'All'));
  for (const option of options) {
    const node = el('option', { value: option }, option);
    if (option === value) node.selected = true;
    control.append(node);
  }
  control.addEventListener('change', () => onChange(control.value));
  return el('label', { class: 'filter', for: testId }, label, control);
}

function card(demo: DemoManifest, base: string): HTMLElement {
  const score = highestScore(demo);
  const badge = score
    ? el('span', { class: 'score-badge', 'data-testid': 'score-badge' }, `SCORE ${score}`)
    : el('span', { class: 'score-badge unscored', 'data-testid': 'score-badge' }, 'UNSCORED');
  return el(
    'article',
    { class: 'demo-card', 'data-testid': 'demo-card' },
    el(
      'div',
      { class: 'card-top' },
      badge,
      el('time', { datetime: demo.date }, formatDate(demo.date)),
    ),
    el('h3', { text: demo.title }),
    el(
      'dl',
      { class: 'card-meta' },
      el('dt', { text: 'Model' }),
      el('dd', { text: demo.model }),
      el('dt', { text: 'Harness' }),
      el('dd', { text: demo.harness }),
      el('dt', { text: 'Family' }),
      el('dd', { text: demo.family }),
    ),
    el('a', { class: 'button-link', href: `${base}demo/${demo.slug}/` }, 'Open demo'),
  );
}

export function renderGallery(
  demos: DemoManifest[],
  state: GalleryState,
  base: string,
  root: HTMLElement,
): void {
  const filtersEl = el(
    'div',
    { class: 'filter-bar', role: 'group', 'aria-label': 'Filter demos' },
    select('filter-model', 'Model', filterOptions(demos, 'model'), state.filters.model, (value) => {
      state.filters = { ...state.filters, model: value };
      renderGallery(demos, state, base, root);
    }),
    select(
      'filter-harness',
      'Harness',
      filterOptions(demos, 'harness'),
      state.filters.harness,
      (value) => {
        state.filters = { ...state.filters, harness: value };
        renderGallery(demos, state, base, root);
      },
    ),
    select(
      'filter-family',
      'Family',
      filterOptions(demos, 'family'),
      state.filters.family,
      (value) => {
        state.filters = { ...state.filters, family: value };
        renderGallery(demos, state, base, root);
      },
    ),
  );

  const shown = filterDemos(demos, state.filters);
  const grid = el(
    'div',
    { class: 'card-grid' },
    ...(shown.length > 0
      ? shown.map((demo) => card(demo, base))
      : [el('p', { class: 'dim', text: 'No demos match these filters.' })]),
  );

  root.replaceChildren(
    panel(
      'Demo gallery',
      el('h2', { id: 'gallery', text: 'Demo gallery', tabindex: '-1', 'data-testid': 'gallery' }),
      el('p', {
        class: 'dim',
        'data-testid': 'gallery-count',
        text: `${shown.length} of ${demos.length} demos shown`,
      }),
      filtersEl,
      grid,
    ),
  );
  // Keep keyboard focus on the filter that was just used when the view re-renders.
  const active = Object.entries(state.filters).find(([, value]) => value !== '')?.[0];
  if (active) root.querySelector<HTMLSelectElement>(`[data-testid="filter-${active}"]`)?.focus();
}

export function resetFilters(): GalleryState {
  return { filters: { ...EMPTY_FILTERS } };
}
