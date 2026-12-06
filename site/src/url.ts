/** Pure URL helpers shared by the site and the manifest tests. */

const SOURCE_BLOB = 'https://github.com/AI-Data-Slate/arena/blob/main/';
const RELATIVE_PATH = /^([A-Za-z0-9._~/-]+)(?:#([A-Za-z0-9._-]+))?$/;

/** Reject javascript:, data:, protocol-relative and other non-http(s) URLs before they reach an href. */
export function safeHref(href: string): string {
  return /^(?:https:\/\/|#|\/(?!\/))/.test(href) ? href : '#';
}

/** Resolve a manifest prompt reference to a clickable, safe source URL. */
export function promptUrl(ref: string): string {
  if (/^https:\/\/[^\s]+$/.test(ref)) return safeHref(ref);
  const match = RELATIVE_PATH.exec(ref);
  if (!match) return '#';
  const fragment = match[2] ? `#${match[2]}` : '';
  const path = match[1].split('/').map(encodeURIComponent).join('/');
  return safeHref(`${SOURCE_BLOB}${path}${fragment}`);
}

/** Resolve an optional shot tag; rejects anything but a safe relative path. */
export function shotUrl(base: string, shot: string | null): string | null {
  if (!shot || !/^[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/.test(shot)) return null;
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return safeHref(`${prefix}${shot.split('/').map(encodeURIComponent).join('/')}`);
}
