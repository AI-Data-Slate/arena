import './fonts/share-tech-mono.css';
import './fonts/cinzel.css';
import './theme.css';
import { loadDemos, type DemoManifest, type GalleryState } from './data.js';
import { el, header } from './dom.js';
import { navigate, parseRoute } from './router.js';
import { renderBakeoff } from './render-bakeoff.js';
import { renderDemo } from './render-demo.js';
import { renderGallery } from './render-gallery.js';

const base = import.meta.env.BASE_URL || '/';
const shell = document.querySelector<HTMLElement>('[data-testid="arena-shell"]');
if (!shell) throw new Error('arena shell missing');

const content = el('div', { class: 'view-content' });
shell.replaceChildren(
  el('a', { class: 'skip-link', href: '#gallery' }, 'Skip to gallery'),
  header('AI Data Slate Arena', 'Cogitator pict-display · Demo archive online', base),
  content,
  el('footer', { class: 'site-footer dim' }, 'AI Data Slate Arena · MIT · Receipts on every demo'),
);

let demos: DemoManifest[] = [];
const galleryState: GalleryState = { filters: { model: '', harness: '', family: '' } };

function render(): void {
  const route = parseRoute(base);
  if (route.view === 'demo')
    renderDemo(
      demos.find((d) => d.slug === route.slug),
      base,
      content,
    );
  else if (route.view === 'bakeoff') renderBakeoff(route.id, demos, base, content);
  else renderGallery(demos, galleryState, base, content);
  document.title =
    route.view === 'gallery'
      ? 'AI Data Slate Arena'
      : `${route.view === 'demo' ? route.slug : route.id} · AI Data Slate Arena`;
  for (const testId of ['nav-gallery', 'nav-bakeoff']) {
    const node = shell?.querySelector<HTMLAnchorElement>(`[data-testid="${testId}"]`);
    if (node)
      node.setAttribute(
        'aria-current',
        node.getAttribute('href') === window.location.pathname ? 'page' : 'false',
      );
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
  navigate(base, parseRoute(base, url.pathname));
});

window.addEventListener('popstate', render);

void loadDemos(base)
  .then((loaded) => {
    demos = loaded;
    render();
  })
  .catch((error: unknown) => {
    content.replaceChildren(el('p', { class: 'dim' }, `Manifest unavailable: ${String(error)}`));
  });
