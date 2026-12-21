import {
  boardEntry,
  entriesOf,
  pickShowcase,
  recordOf,
  type Arena,
  type BakeoffInfo,
  type DemoManifest,
} from './data.js';
import { gateSummary, intervalBar } from './charts.js';
import { chip, el, emptyState, link } from './dom.js';
import { mediaUrl } from './format.js';
import { scaleOf } from './leaderboard.js';
import { previewVideo, reducedMotion } from './media.js';

/** Poster + attract clip, or a typographic placeholder so a tile is never an empty box. */
export function mediaFigure(
  demo: DemoManifest,
  base: string,
  mode: 'hover' | 'inview',
  className = 'tile-media',
): HTMLElement {
  const poster = mediaUrl(base, demo.evidence?.poster);
  const video = mediaUrl(base, demo.evidence?.video);
  const figure = el('figure', { class: className });
  if (demo.status === 'dnf') {
    figure.classList.add('media-dnf');
    figure.append(
      el('span', { class: 'media-dnf-label', text: 'Did not finish' }),
      el('span', { class: 'media-dnf-title', text: demo.title }),
    );
    return figure;
  }
  if (poster)
    figure.append(el('img', { src: poster, alt: `${demo.title} gameplay`, loading: 'lazy' }));
  else figure.append(el('span', { class: 'media-dnf-title', text: demo.title }));
  if (video) figure.append(previewVideo(video, poster, mode));
  return figure;
}

function ratingBlock(arena: Arena, demo: DemoManifest, bakeoffId: string): HTMLElement {
  const entry = boardEntry(arena, demo);
  const board = arena.boards[bakeoffId];
  const record = recordOf(arena, demo);
  if (record)
    return el(
      'p',
      { class: 'tile-rating muted', 'data-testid': 'tile-record' },
      `Judged record ${record.wins}–${record.losses}–${record.ties} (W–L–T), no ranking`,
    );
  if (!entry || !board) return el('p', { class: 'muted', text: 'Not rated yet' });
  const scale = scaleOf((board.boards[board.headline] ?? board.boards.agent).entries);
  return el(
    'div',
    { class: 'tile-rating', 'data-testid': 'tile-rating' },
    el(
      'p',
      { class: 'rating-line' },
      el('strong', { class: 'rating-num', text: String(entry.rating) }),
      el('span', { class: 'muted', text: ` 95% ${entry.lo}–${entry.hi}` }),
    ),
    intervalBar(entry, scale),
  );
}

const ROLE_NOTE = {
  anchor: 'Anchor: the v1 Void War build, judged beside the entries',
  broken: 'Broken fixture: a blank page that must finish last',
} as const;

function tile(arena: Arena, demo: DemoManifest, base: string, bakeoffId: string): HTMLElement {
  const entry = boardEntry(arena, demo);
  const gates = demo.gates
    ? {
        passed: Object.values(demo.gates).filter(Boolean).length,
        total: Object.values(demo.gates).length,
      }
    : entry?.gates;
  const href = `${base}entry/${demo.slug}/`;
  const title = el('h3', {}, link(demo.title, href, undefined, 'tile-link'));
  return el(
    'article',
    { class: 'tile', 'data-testid': 'entry-tile', 'data-slug': demo.slug, 'data-hover-host': '' },
    mediaFigure(demo, base, 'hover'),
    el(
      'div',
      { class: 'tile-body' },
      title,
      el('p', {
        class: 'tile-meta',
        text: demo.role ? ROLE_NOTE[demo.role] : `${demo.model} · ${demo.harness}`,
      }),
      ratingBlock(arena, demo, bakeoffId),
      el(
        'div',
        { class: 'tile-foot' },
        demo.role === 'anchor'
          ? el('span', { class: 'chip chip-plain', text: 'No gates (anchor)' })
          : gateSummary(gates, demo.status === 'dnf'),
      ),
    ),
  );
}

function hero(
  arena: Arena,
  bakeoff: BakeoffInfo,
  entries: DemoManifest[],
  base: string,
): HTMLElement {
  // A published board is already in rank order; without one, no entry may look like the winner.
  const ranked = entries.find((d) => !d.role && d.status !== 'dnf' && boardEntry(arena, d));
  const top = ranked ?? pickShowcase(entries);
  const poster = top ? mediaUrl(base, top.evidence?.poster) : null;
  const video = top ? mediaUrl(base, top.evidence?.video) : null;
  const stage = el('div', { class: 'hero-media' });
  if (poster) stage.append(el('img', { src: poster, alt: '', class: 'hero-poster' }));
  if (video) {
    const clip = previewVideo(video, poster, 'inview');
    clip.setAttribute('data-testid', 'hero-video');
    stage.append(clip);
  }
  const caption = top
    ? `${ranked ? 'Top of the board' : 'Now showing'}: ${top.title} · ${top.model} · ${top.harness}`
    : '';
  const actions = el('div', { class: 'hero-actions' });
  if (top)
    actions.append(
      link('Play', `${base}entry/${top.slug}/?play=1`, 'hero-play', 'btn btn-primary'),
    );
  actions.append(link('Vote', `${base}vote/`, 'hero-vote', 'btn btn-cool'));
  actions.append(
    link(
      arena.boards[bakeoff.id]?.published === false ? 'Results' : 'Leaderboard',
      `${base}bakeoff/${bakeoff.id}/`,
      undefined,
      'btn btn-ghost',
    ),
  );
  return el(
    'section',
    { class: 'hero', 'aria-labelledby': 'hero-title', 'data-testid': 'hero' },
    stage,
    el(
      'div',
      { class: 'hero-copy wrap' },
      el('p', { class: 'eyebrow', text: `Bake-off · ${bakeoff.title}` }),
      el('h1', { id: 'hero-title', class: 'display', text: bakeoff.question }),
      el('p', { class: 'hero-sub', 'data-testid': 'hero-caption', text: caption }),
      actions,
      reducedMotion()
        ? el('p', { class: 'muted fine', text: 'Motion is reduced: previews show posters only.' })
        : null,
    ),
  );
}

export function renderHome(arena: Arena, base: string, root: HTMLElement): void {
  const current = arena.bakeoffs.find((b) => b.status === 'current');
  const legacy = arena.bakeoffs.filter((b) => b.status === 'legacy');
  const entries = current ? entriesOf(arena, current.id) : [];
  if (!current || entries.length === 0) {
    root.replaceChildren(
      emptyState(
        'No bake-off is running',
        'Entries appear here once contestants have published builds.',
        'home-empty',
      ),
    );
    return;
  }
  const notices = current.fixture
    ? el(
        'p',
        { class: 'banner wrap', 'data-testid': 'fixture-banner' },
        'Sample data: invented entries and numbers that show the layout. Real results replace them when judging is published.' +
          (current.docs.Results
            ? " The real run's published result is in Results on the bake-off page."
            : ''),
      )
    : null;
  root.replaceChildren(
    ...[
      notices,
      hero(arena, current, entries, base),
      el(
        'section',
        { class: 'wrap section', 'aria-labelledby': 'entries-title' },
        el(
          'div',
          { class: 'section-head' },
          el('h2', { id: 'entries-title', class: 'display', text: 'The entries' }),
          el('p', {
            class: 'muted',
            text: `${entries.length} games from the same 60-minute brief. Hover a poster to watch it play.`,
          }),
        ),
        el(
          'div',
          { class: 'tile-grid', 'data-testid': 'tile-grid' },
          ...entries.map((d) => tile(arena, d, base, current.id)),
        ),
      ),
      el(
        'section',
        { class: 'wrap section legacy', 'aria-labelledby': 'legacy-title' },
        el('h2', { id: 'legacy-title', class: 'display', text: 'Legacy' }),
        ...legacy.map((b) =>
          el(
            'div',
            { class: 'legacy-card' },
            el(
              'div',
              {},
              el('h3', { text: `${b.title} (v1)` }),
              el('p', {
                class: 'muted',
                text: 'The first bake-off: one fixed spec, three builds, scored against a rubric.',
              }),
            ),
            link('Open the v1 bake-off', `${base}bakeoff/${b.id}/`, 'legacy-link', 'btn btn-ghost'),
          ),
        ),
        legacy.length === 0 ? chip('No legacy bake-offs') : null,
      ),
    ].filter((n): n is HTMLElement => n !== null),
  );
}
