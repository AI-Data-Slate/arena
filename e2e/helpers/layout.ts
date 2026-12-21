import type { Page } from '@playwright/test';

export interface LayoutReport {
  /** document scrollWidth minus clientWidth; above 0 means the page scrolls sideways. */
  overflowX: number;
  /** Smallest computed font size (px) among visible elements that hold their own text. */
  minFontPx: number;
  minFontSample: string;
  /** Panels, tiles and stat cards with no text and no media. */
  emptyPanels: number;
  /** Share of the first viewport covered by posters, videos and frames. */
  mediaShare: number;
  /** The biggest media box in the viewport is at least as large as the biggest text-only block. */
  mediaIsLargest: boolean;
}

/**
 * Plain browser JavaScript kept as a string: a compiled function would pick up tsx/esbuild helpers
 * (`__name`) that do not exist inside the page.
 */
const SCRIPT = `(() => {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  let minFont = Infinity;
  let sample = '';
  for (const node of Array.from(document.querySelectorAll('body *'))) {
    if (node.closest('.sr-only, noscript, script, style')) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const own = Array.from(node.childNodes).some(
      (c) => c.nodeType === Node.TEXT_NODE && (c.textContent || '').trim() !== '',
    );
    if (!own) continue;
    const size = parseFloat(getComputedStyle(node).fontSize);
    if (size < minFont) {
      minFont = size;
      sample = node.tagName.toLowerCase() + '.' + node.className + ': ' + (node.textContent || '').trim().slice(0, 30);
    }
  }
  const emptyPanels = Array.from(document.querySelectorAll('.panel, .tile, .stat')).filter(
    (n) => (n.textContent || '').trim() === '' && !n.querySelector('img, video, iframe, svg'),
  ).length;
  const visibleArea = (n) => {
    const r = n.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    return w * h;
  };
  const mediaAreas = Array.from(
    document.querySelectorAll('img, video, iframe, canvas, .hero-media, .stage-frame'),
  ).map(visibleArea);
  const blocks = Array.from(
    document.querySelectorAll('main section, main article, main .panel, main table'),
  ).filter(
    (n) =>
      !n.querySelector('img, video, iframe, .hero-media, .stage-frame') &&
      !n.closest('.tile, .hero'),
  );
  const covered = Array.from(
    document.querySelectorAll('.tile-media, .hero-media, .stage-frame, .row-thumb, .shot-strip img'),
  ).reduce((sum, n) => sum + visibleArea(n), 0);
  return {
    overflowX: document.documentElement.scrollWidth - vw,
    minFontPx: minFont === Infinity ? 16 : minFont,
    minFontSample: sample,
    emptyPanels,
    mediaShare: Math.min(1, covered / (vw * vh)),
    mediaIsLargest: Math.max(0, ...mediaAreas) >= Math.max(0, ...blocks.map(visibleArea)),
  };
})()`;

export async function layoutReport(page: Page): Promise<LayoutReport> {
  return (await page.evaluate(SCRIPT)) as LayoutReport;
}
