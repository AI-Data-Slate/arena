export type Route =
  | { view: 'home' }
  | { view: 'entry'; slug: string }
  | { view: 'bakeoff'; id: string }
  | { view: 'vote' };

/** Paths are relative to the Vite base (e.g. /arena/). */
export function relativePath(base: string, pathname = window.location.pathname): string {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname.replace(/^\/+/, '');
}

export function parseRoute(base: string, pathname?: string): Route {
  const parts = relativePath(base, pathname).split('/').filter(Boolean);
  // /demo/<slug> is the v1 URL for the entry page and stays valid.
  if ((parts[0] === 'entry' || parts[0] === 'demo') && parts[1])
    return { view: 'entry', slug: decodeURIComponent(parts[1]) };
  if (parts[0] === 'bakeoff' && parts[1])
    return { view: 'bakeoff', id: decodeURIComponent(parts[1]) };
  if (parts[0] === 'vote') return { view: 'vote' };
  return { view: 'home' };
}

export function routePath(base: string, route: Route): string {
  const prefix = base.endsWith('/') ? base : `${base}/`;
  if (route.view === 'entry') return `${prefix}entry/${encodeURIComponent(route.slug)}/`;
  if (route.view === 'bakeoff') return `${prefix}bakeoff/${encodeURIComponent(route.id)}/`;
  if (route.view === 'vote') return `${prefix}vote/`;
  return prefix;
}

export function navigate(base: string, route: Route): void {
  window.history.pushState({}, '', routePath(base, route));
  window.dispatchEvent(new PopStateEvent('popstate'));
}
