import type { Faction, ShipClassCategory } from './types.ts';

const IMP_HULL = '#c49a52';
const IMP_TRIM = '#f5cb75';
const IMP_CORE = '#3b4248';
const TRA_HULL = '#8f2924';
const TRA_TRIM = '#ff4d42';
const TRA_CORE = '#242228';

function hullMarkup(
  faction: Faction,
  shipClass: ShipClassCategory,
  hits: number,
  hulk: boolean,
): string {
  const hull = hulk ? '#3b3d3e' : faction === 'imperial' ? IMP_HULL : TRA_HULL;
  const trim = hulk ? '#5c6062' : faction === 'imperial' ? IMP_TRIM : TRA_TRIM;
  const core = hulk ? '#1a1c1d' : faction === 'imperial' ? IMP_CORE : TRA_CORE;
  const glow = hulk ? '#555' : faction === 'imperial' ? '#ffb000' : '#ff3b30';

  if (shipClass === 'battleship') {
    if (faction === 'imperial') {
      return `
        <path d="M50 5 L64 24 L64 46 L76 52 L76 74 L63 78 L60 91 L40 91 L37 78 L24 74 L24 52 L36 46 L36 24 Z" fill="${core}" stroke="${trim}" stroke-width="2.5"/>
        <path d="M50 7 L60 24 L60 85 L40 85 L40 24 Z" fill="${hull}" opacity="0.9"/>
        <rect x="46" y="22" width="8" height="54" rx="2" fill="${core}" stroke="${trim}" stroke-width="1.5"/>
        <rect x="26" y="55" width="9" height="16" fill="${hull}"/>
        <rect x="65" y="55" width="9" height="16" fill="${hull}"/>
        <circle cx="50" cy="40" r="4" fill="${glow}"/>
        <rect x="41" y="90" width="7" height="5" fill="${glow}" opacity="0.85"/>
        <rect x="52" y="90" width="7" height="5" fill="${glow}" opacity="0.85"/>
      `;
    }
    return `
      <path d="M50 8 L63 22 L78 44 L73 74 L61 86 L56 76 L44 76 L39 86 L27 74 L22 44 L37 22 Z" fill="${core}" stroke="${trim}" stroke-width="2.5"/>
      <path d="M50 12 L59 26 L56 72 L44 72 L41 26 Z" fill="${hull}" opacity="0.92"/>
      <path d="M35 30 L24 56 L32 68 M65 30 L76 56 L68 68" fill="none" stroke="${trim}" stroke-width="2.5"/>
      <polygon points="50,36 55,49 50,62 45,49" fill="${glow}"/>
      <circle cx="43" cy="84" r="3.5" fill="${glow}"/>
      <circle cx="57" cy="84" r="3.5" fill="${glow}"/>
    `;
  }

  if (shipClass === 'cruiser') {
    if (faction === 'imperial') {
      return `
        <path d="M50 10 L62 28 L62 50 L71 58 L71 74 L59 80 L57 89 L43 89 L41 80 L29 74 L29 58 L38 50 L38 28 Z" fill="${core}" stroke="${trim}" stroke-width="2.5"/>
        <path d="M50 14 L58 30 L58 82 L42 82 L42 30 Z" fill="${hull}"/>
        <rect x="47" y="30" width="6" height="40" fill="${core}" stroke="${trim}" stroke-width="1.3"/>
        <rect x="44" y="88" width="12" height="4" fill="${glow}"/>
      `;
    }
    return `
      <path d="M43 12 L50 26 L57 12 L66 34 L76 58 L67 78 L58 72 L55 88 L45 88 L42 72 L33 78 L24 58 L34 34 Z" fill="${core}" stroke="${trim}" stroke-width="2.5"/>
      <path d="M50 26 L60 44 L56 76 L44 76 L40 44 Z" fill="${hull}"/>
      <circle cx="50" cy="48" r="3.5" fill="${glow}"/>
      <rect x="46" y="87" width="8" height="4" fill="${glow}"/>
    `;
  }

  // Squadron: 3 escort vessels arranged in formation; lost escorts appear as ghost hulls.
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [50, 26],
    [27, 68],
    [73, 68],
  ];
  return offsets
    .map(([cx, cy], idx) => {
      const alive = idx < hits;
      const shape =
        faction === 'imperial'
          ? `M${cx} ${cy - 14} L${cx + 10} ${cy + 8} L${cx} ${cy + 14} L${cx - 10} ${cy + 8} Z`
          : `M${cx} ${cy - 14} L${cx + 12} ${cy + 12} L${cx} ${cy + 4} L${cx - 12} ${cy + 12} Z`;
      if (!alive) {
        return `<path d="${shape}" fill="none" stroke="${trim}" stroke-width="1.2" stroke-dasharray="2.5 2.5" opacity="0.28"/>`;
      }
      return `
        <path d="${shape}" fill="${hull}" stroke="${trim}" stroke-width="2"/>
        <circle cx="${cx}" cy="${cy + 4}" r="2.2" fill="${glow}"/>
      `;
    })
    .join('');
}

export function renderShipTokenSvg(
  faction: Faction,
  shipClass: ShipClassCategory,
  heading: number,
  hits: number,
  hulk: boolean,
): string {
  const inner = hullMarkup(faction, shipClass, hits, hulk);
  const tilt = hulk ? heading + 19 : heading;
  return `<svg class="ship-svg" viewBox="0 0 100 100" aria-hidden="true">
    <g transform="rotate(${tilt} 50 50)">${inner}</g>
  </svg>`;
}

export function renderFactionCrestSvg(faction: Faction): string {
  if (faction === 'imperial') {
    return `<svg class="crest-svg" viewBox="0 0 64 64" aria-hidden="true">
      <polygon points="32,4 40,22 60,18 46,34 56,56 32,46 8,56 18,34 4,18 24,22" fill="#2a2f33" stroke="#ffb000" stroke-width="2.2"/>
      <polygon points="32,12 37,26 32,42 27,26" fill="#ffb000"/>
      <circle cx="32" cy="28" r="5" fill="#07090a" stroke="#ffb000" stroke-width="1.5"/>
    </svg>`;
  }
  return `<svg class="crest-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="18" fill="#1d181a" stroke="#ff3b30" stroke-width="2.2"/>
    <path d="M32 4 L36 22 L56 12 L42 28 L60 32 L42 36 L56 52 L36 42 L32 60 L28 42 L8 52 L22 36 L4 32 L22 28 L8 12 L28 22 Z" fill="none" stroke="#ff3b30" stroke-width="2"/>
    <circle cx="32" cy="32" r="5" fill="#ff3b30"/>
  </svg>`;
}

const PIP_COORDS: Record<number, ReadonlyArray<readonly [number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export function renderDieSvg(value: number): string {
  const pips = PIP_COORDS[value] ?? PIP_COORDS[1];
  const circles = pips
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="8.5" fill="currentColor"/>`)
    .join('');
  return `<svg class="die-svg" viewBox="0 0 100 100" aria-hidden="true">${circles}</svg>`;
}
