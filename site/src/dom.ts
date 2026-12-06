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

export function link(label: string, href: string, testId?: string): HTMLAnchorElement {
  const safe = safeHref(href);
  return el('a', testId ? { href: safe, 'data-testid': testId } : { href: safe }, label);
}

export function panel(label: string, ...children: Array<Node | string>): HTMLElement {
  return el('section', { class: 'glass', 'aria-label': label }, ...children);
}

export function header(title: string, subtitle: string, base: string): HTMLElement {
  return el(
    'header',
    { class: 'frame' },
    el('div', { class: 'rivets', 'aria-hidden': 'true' }, '◈ ◈ ◈'),
    el('h1', { text: title }),
    el('p', { class: 'subtitle', text: subtitle }),
    el('p', {
      class: 'status-line',
      'data-testid': 'arena-status',
      text: 'SYSTEM READY — manifest online.',
    }),
    el(
      'nav',
      { class: 'arena-nav', 'aria-label': 'Arena navigation' },
      link('Gallery', `${base}`, 'nav-gallery'),
      link('Void War bake-off', `${base}bakeoff/void-war/`, 'nav-bakeoff'),
    ),
  );
}

export function emptyState(title: string, message: string, testId: string): HTMLElement {
  return panel(
    title,
    el('h2', { text: title }),
    el('p', { class: 'dim', text: message, 'data-testid': testId }),
  );
}

export function backLink(base: string): HTMLAnchorElement {
  return el(
    'a',
    { href: base, class: 'back-link', 'data-testid': 'back-link' },
    '← Back to gallery',
  );
}
