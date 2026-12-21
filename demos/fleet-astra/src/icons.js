const paths = {
  save: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  diagonal: '<path d="M6 18 18 6M7 6h11v11"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  book: '<path d="M3 5.5c3-1.5 6-1.1 9 1 3-2.1 6-2.5 9-1v13c-3-1.4-6-1-9 1-3-2-6-2.4-9-1zm9 1v13"/>',
  sound:
    '<path d="M3 9h4l5-4v14l-5-4H3zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zm13 0 5 6m0-6-5 6"/>',
  cross: '<path d="m6 6 12 12M18 6 6 18"/>',
  helm: '<path d="m12 2 7 18-7-4-7 4z"/>',
  salvo: '<path d="m3 19 10-10m-8 4 7-7m0 12 7-7m-6-7 3-1-1 3m4 1 3-1-1 3"/>',
  burn: '<path d="m5 19 4-7-5 1L18 3l-4 8 6-1z"/>',
  brace:
    '<path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z"/><path d="M12 7v9m-4-5h8"/>',
  aim: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/>',
  signal: '<path d="M4 17v3m5-8v8m5-13v13m5-18v18"/>',
  focus:
    '<path d="m12 2 2.4 7.6L22 12l-7.6 2.5L12 22l-2.5-7.5L2 12l7.5-2.4z"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="3.6"/>',
  skip: '<path d="m4 6 7 6-7 6zm9 0 7 6-7 6z"/>',
  radar:
    '<circle cx="12" cy="12" r="9"/><path d="m12 12 7-6m-7 6h-1"/><path d="M6 13a6 6 0 0 0 6 5"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  flag: '<path d="M5 21V4m0 0c5-3 8 3 14 0v9c-6 3-10-3-14 0"/>',
  port: '<path d="M18 20v-5c0-5-3-7-11-7m5-5L6 8l6 5"/>',
  ahead: '<path d="M12 21V4m-6 6 6-6 6 6"/>',
  starboard: '<path d="M6 20v-5c0-5 3-7 11-7m-5-5 6 5-6 5"/>',
  die: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r=".9"/><circle cx="16" cy="16" r=".9"/><circle cx="12" cy="12" r=".9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  fleet:
    '<path d="m12 2 4 10-4-2-4 2zm-7 9 4 10-4-2-4 2zm14 0 4 10-4-2-4 2z"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  log: '<path d="M7 6h14M7 12h14M7 18h10M3 6h.1M3 12h.1M3 18h.1"/>',
  home: '<path d="M20 12H4m6-6-6 6 6 6"/>',
  zoom: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6m-15-11h8m-4-4v8"/>',
};
export const icon = (name, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ""}</svg>`;
export const mark =
  '<svg viewBox="0 0 52 42" fill="currentColor" aria-hidden="true"><path d="M1 33 22 2l7 10-15 21zM19 33l14-20 15 20H36l-3-5-4 5zM1 37h47v3H1z"/></svg>';
