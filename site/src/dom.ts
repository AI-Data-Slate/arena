/** Small typed DOM builder so all manifest text goes through textContent (no HTML injection). */
import { safeHref } from './url.js';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Array<Node | string | null | undefined>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

export function link(
  label: string,
  href: string,
  testId?: string,
  cls?: string,
): HTMLAnchorElement {
  const attrs: Record<string, string> = { href: safeHref(href) };
  if (testId) attrs['data-testid'] = testId;
  if (cls) attrs.class = cls;
  return el('a', attrs, label);
}

/** Link that leaves the site (new tab). */
export function external(label: string, href: string, cls?: string): HTMLAnchorElement {
  const a = link(label, href, undefined, cls);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

export function siteHeader(base: string): HTMLElement {
  const nav = el(
    'nav',
    { class: 'site-nav', 'aria-label': 'Arena navigation' },
    link('Fleet Command', `${base}bakeoff/fleet-command/`, 'nav-bakeoff'),
    link('Vote', `${base}vote/`, 'nav-vote'),
    link('Legacy', `${base}bakeoff/void-war/`, 'nav-legacy'),
  );
  return el(
    'header',
    { class: 'site-header' },
    el(
      'div',
      { class: 'wrap site-header-inner' },
      link('AI Data Slate Arena', base, 'nav-gallery', 'wordmark'),
      nav,
    ),
  );
}

export function emptyState(title: string, message: string, testId: string): HTMLElement {
  return el(
    'section',
    { class: 'wrap empty-state', 'aria-label': title },
    el('h1', { text: title }),
    el('p', { class: 'muted', text: message, 'data-testid': testId }),
  );
}

export function backLink(base: string, label = '← All entries'): HTMLAnchorElement {
  return el('a', { href: base, class: 'back-link', 'data-testid': 'back-link' }, label);
}

export function chip(text: string, tone: 'ok' | 'bad' | 'warm' | 'plain' = 'plain'): HTMLElement {
  return el('span', { class: `chip chip-${tone}`, text });
}
