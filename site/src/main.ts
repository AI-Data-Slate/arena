import './fonts/inter.css';
import './fonts/cinzel.css';
import './arena.css';
import './arena-board.css';
import { loadArena, type Arena } from './data.js';
import { el, siteHeader } from './dom.js';
import { parseRoute, routePath } from './router.js';
import { renderBakeoff } from './render-bakeoff.js';
import { renderEntry } from './render-entry.js';
import { renderHome } from './render-home.js';
import { renderVote } from './render-vote.js';

const base = import.meta.env.BASE_URL || '/';
const shell = document.querySelector<HTMLElement>('[data-testid="arena-shell"]');
if (!shell) throw new Error('arena shell missing');

const content = el('main', { id: 'main', class: 'view-content', tabindex: '-1' });
shell.replaceChildren(
  el('a', { class: 'skip-link', href: '#main' }, 'Skip to content'),
  siteHeader(base),
  content,
  el(
    'footer',
    { class: 'site-footer' },
    el('div', { class: 'wrap' }, 'AI Data Slate Arena · MIT · every entry ships with its receipts'),
  ),
);

let arena: Arena | null = null;

function titleFor(route: ReturnType<typeof parseRoute>): string {
  const site = 'AI Data Slate Arena';
  if (route.view === 'vote') return `Vote · ${site}`;
  if (route.view === 'bakeoff') {
    return `${arena?.bakeoffs.find((b) => b.id === route.id)?.title ?? 'Bake-off'} · ${site}`;
  }
  if (route.view === 'entry') {
    return `${arena?.demos.find((d) => d.slug === route.slug)?.title ?? 'Entry'} · ${site}`;
  }
  return site;
}

function render(): void {
  if (!arena) return;
  const route = parseRoute(base);
  if (route.view === 'entry') {
    renderEntry(
      arena.demos.find((d) => d.slug === route.slug),
      arena,
      base,
      content,
    );
  } else if (route.view === 'bakeoff') renderBakeoff(route.id, arena, base, content);
  else if (route.view === 'vote') void renderVote(base, content);
  else renderHome(arena, base, content);
  document.title = titleFor(route);
  const here = routePath(base, route);
  for (const anchor of shell?.querySelectorAll<HTMLAnchorElement>('.site-nav a') ?? []) {
    const active =
      new URL(anchor.href).pathname === here ||
      (route.view === 'entry' && anchor.dataset.testid === 'nav-bakeoff');
    if (active) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
}

// Delegate in-app links so navigation works without full reloads, while keeping real hrefs.
document.addEventListener('click', (event) => {
  const target = event.target as Element | null;
  const anchor = target?.closest<HTMLAnchorElement>('a[href]');
  if (
    !anchor ||
    anchor.target === '_blank' ||
    anchor.hasAttribute('download') ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  const url = new URL(anchor.href);
  if (anchor.hash && url.pathname === window.location.pathname) return;
  if (url.origin !== window.location.origin) return;
  const prefix = new URL(base, window.location.origin).pathname;
  if (!url.pathname.startsWith(prefix)) return;
  event.preventDefault();
  window.history.pushState({}, '', `${url.pathname}${url.search}`);
  render();
  window.scrollTo({ top: 0 });
});

window.addEventListener('popstate', render);

void loadArena(base)
  .then((loaded) => {
    arena = loaded;
    render();
  })
  .catch((error: unknown) => {
    content.replaceChildren(
      el('p', { class: 'wrap muted', text: `Arena data unavailable: ${String(error)}` }),
    );
  });
