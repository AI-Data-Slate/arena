import {
  filterDemos,
  filterOptions,
  formatDate,
  highestScore,
  type DemoFilters,
  type DemoManifest,
  type GalleryState,
} from './data.js';
import { el, panel } from './dom.js';
import { safeHref } from './url.js';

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
    el('a', { class: 'button-link', href: safeHref(`${base}demo/${demo.slug}/`) }, 'Open demo'),
  );
}

export function renderGallery(
  demos: DemoManifest[],
  state: GalleryState,
  base: string,
  root: HTMLElement,
  focusedFilter: keyof DemoFilters | null = null,
): void {
  const changed = (key: keyof DemoFilters, value: string): void => {
    state.filters = { ...state.filters, [key]: value };
    renderGallery(demos, state, base, root, key);
  };
  const filtersEl = el(
    'div',
    { class: 'filter-bar', role: 'group', 'aria-label': 'Filter demos' },
    select('filter-model', 'Model', filterOptions(demos, 'model'), state.filters.model, (value) =>
      changed('model', value),
    ),
    select(
      'filter-harness',
      'Harness',
      filterOptions(demos, 'harness'),
      state.filters.harness,
      (value) => changed('harness', value),
    ),
    select(
      'filter-family',
      'Family',
      filterOptions(demos, 'family'),
      state.filters.family,
      (value) => changed('family', value),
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
  if (focusedFilter)
    root.querySelector<HTMLSelectElement>(`[data-testid="filter-${focusedFilter}"]`)?.focus();
}
