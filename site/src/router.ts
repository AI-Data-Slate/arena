export type Route =
  { view: 'gallery' } | { view: 'demo'; slug: string } | { view: 'bakeoff'; id: string };

/** Paths are relative to the Vite base (e.g. /arena/). */
export function relativePath(base: string, pathname = window.location.pathname): string {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname.replace(/^\/+/, '');
}

export function parseRoute(base: string, pathname?: string): Route {
  const parts = relativePath(base, pathname).split('/').filter(Boolean);
  if (parts[0] === 'demo' && parts[1]) return { view: 'demo', slug: decodeURIComponent(parts[1]) };
  if (parts[0] === 'bakeoff' && parts[1])
    return { view: 'bakeoff', id: decodeURIComponent(parts[1]) };
  return { view: 'gallery' };
}

export function routePath(base: string, route: Route): string {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  if (route.view === 'demo') return `${prefix}demo/${encodeURIComponent(route.slug)}/`;
  if (route.view === 'bakeoff') return `${prefix}bakeoff/${encodeURIComponent(route.id)}/`;
  return prefix;
}

export function navigate(base: string, route: Route): void {
  window.history.pushState({}, '', routePath(base, route));
  window.dispatchEvent(new PopStateEvent('popstate'));
}
