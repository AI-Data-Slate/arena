// Original SVG ship art in board units, nose pointing up (heading 0), centred on (0, 0).
import type { Faction } from '../engine/types';
import { s } from './dom';

export const HIT_RADIUS: Record<string, number> = {
  'bastion-battleship': 2.1,
  'malice-battleship': 2.1,
  'dominion-cruiser': 1.75,
  'severance-cruiser': 1.75,
  'sentinel-frigates': 1.8,
  'hexfang-raiders': 1.8,
};

// Imperial hulls: blocky armoured cathedral-ships with a ram prow and a stern tower.
const IMP_CAPITAL =
  'M0,-1.95 L0.42,-1.35 L0.42,-1.0 L0.68,-0.9 L0.68,0.95 L0.52,1.05 L0.52,1.55 L0.24,1.75 ' +
  'L-0.24,1.75 L-0.52,1.55 L-0.52,1.05 L-0.68,0.95 L-0.68,-0.9 L-0.42,-1.0 L-0.42,-1.35 Z';
// Traitor hulls: jagged, spined, asymmetric-looking blades.
const TRA_CAPITAL =
  'M0,-2.05 L0.28,-1.25 L0.78,-1.05 L0.46,-0.62 L0.84,-0.2 L0.52,0.2 L0.82,0.72 L0.44,0.98 ' +
  'L0.5,1.65 L0,1.3 L-0.5,1.65 L-0.44,0.98 L-0.82,0.72 L-0.52,0.2 L-0.84,-0.2 L-0.46,-0.62 ' +
  'L-0.78,-1.05 L-0.28,-1.25 Z';
const IMP_ESCORT = 'M0,-0.55 L0.3,-0.1 L0.3,0.45 L0,0.32 L-0.3,0.45 L-0.3,-0.1 Z';
const TRA_ESCORT = 'M0,-0.6 L0.34,0.42 L0.1,0.25 L0,0.48 L-0.1,0.25 L-0.34,0.42 Z';
const ESCORT_SLOTS: [number, number][] = [
  [0, -0.75],
  [-0.8, 0.55],
  [0.8, 0.55],
];

function capital(faction: Faction, scale: number): SVGGElement {
  const g = s('g', { transform: `scale(${scale})`, class: 'hull' });
  if (faction === 'imperial') {
    g.append(
      s('path', { d: IMP_CAPITAL, class: 'hull-body' }),
      s('path', { d: 'M0,-1.6 L0,1.2', class: 'hull-spine' }),
      // broadside gun decks
      ...[-0.55, -0.15, 0.25, 0.65].flatMap((y) => [
        s('rect', { x: 0.62, y, width: 0.16, height: 0.22, class: 'hull-gun' }),
        s('rect', { x: -0.78, y, width: 0.16, height: 0.22, class: 'hull-gun' }),
      ]),
      s('rect', { x: -0.26, y: 0.45, width: 0.52, height: 0.85, class: 'hull-tower' }),
      s('path', { d: 'M-0.18,0.45 L0,0.2 L0.18,0.45 Z', class: 'hull-tower' }),
      s('circle', { cx: -0.3, cy: 1.78, r: 0.13, class: 'hull-engine' }),
      s('circle', { cx: 0, cy: 1.8, r: 0.15, class: 'hull-engine' }),
      s('circle', { cx: 0.3, cy: 1.78, r: 0.13, class: 'hull-engine' }),
    );
  } else {
    g.append(
      s('path', { d: TRA_CAPITAL, class: 'hull-body' }),
      s('path', {
        d: 'M0,-1.7 L0,1.1 M-0.5,-0.2 L0.5,-0.2 M-0.45,0.55 L0.45,0.55',
        class: 'hull-spine',
      }),
      s('path', { d: 'M0,-0.2 L0.22,0.45 L0,0.9 L-0.22,0.45 Z', class: 'hull-tower' }),
      s('circle', { cx: 0, cy: -0.95, r: 0.12, class: 'hull-eye' }),
      s('circle', { cx: -0.32, cy: 1.5, r: 0.12, class: 'hull-engine' }),
      s('circle', { cx: 0.32, cy: 1.5, r: 0.12, class: 'hull-engine' }),
    );
  }
  return g;
}

function escorts(faction: Faction, count: number): SVGGElement {
  const g = s('g', { class: 'hull', transform: 'scale(1.15)' });
  ESCORT_SLOTS.slice(0, Math.max(0, count)).forEach(([x, y]) => {
    g.append(
      s(
        'g',
        { transform: `translate(${x} ${y})` },
        s('path', { d: faction === 'imperial' ? IMP_ESCORT : TRA_ESCORT, class: 'hull-body' }),
        s('circle', { cx: 0, cy: 0.42, r: 0.08, class: 'hull-engine' }),
      ),
    );
  });
  return g;
}

/** The hull drawing for a class; squadrons draw one dart per surviving escort. */
export function hullArt(classId: string, faction: Faction, escortsLeft: number): SVGGElement {
  switch (classId) {
    case 'bastion-battleship':
    case 'malice-battleship':
      return capital(faction, 1.12);
    case 'dominion-cruiser':
    case 'severance-cruiser':
      return capital(faction, 0.92);
    default:
      return escorts(faction, escortsLeft);
  }
}
