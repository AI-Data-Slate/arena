export const AXES = ['fun', 'look', 'juice', 'clarity', 'ambition'] as const;
export type Axis = (typeof AXES)[number];

/** A side of a pair as shown to a judge, or a tie. */
export type Side = 'A' | 'B' | 'tie';

export type Role = 'contestant' | 'anchor' | 'broken';

/** One contestant. Never copied into packets; only `slug` ties it to a codename. */
export interface Entry {
  slug: string;
  model?: string;
  harness?: string;
  /** Model family of the entry (anthropic, openai, google, ...). Reveal-time data. */
  family?: string;
  status?: 'ok' | 'did-not-finish';
  /** `anchor` (legacy) and `broken` (deliberately broken fixture) form the floor. */
  role?: Role;
  receipts?: { wallSeconds?: number; tokens?: number; costUsd?: number };
}

export interface Verdict {
  pair: string;
  judge: string;
  seat?: number;
  order: [string, string];
  overall: Side;
  axes: Record<Axis, Side>;
  reason: string;
}

export interface Ballot {
  pair: string;
  voter: string;
  order: [string, string];
  overall: Side;
  axes: Record<Axis, Side>;
  reason?: string;
}

export type Source = 'agent' | 'human' | 'auto';

/** A verdict or ballot after A/B has been mapped back to codenames. */
export interface Comparison {
  pair: string;
  /** Codename shown as side A. */
  a: string;
  /** Codename shown as side B. */
  b: string;
  judge: string;
  source: Source;
  overall: Side;
  axes: Record<Axis, Side>;
}

export interface Families {
  /** judge id -> family */
  judges: Record<string, string>;
  /** slug or codename -> family */
  entries: Record<string, string>;
}

export interface PacketSide {
  codename: string;
  shots: string[];
  video: string | null;
  frames: string[];
  playtestShots: string[];
  playtest: unknown;
  gates: Record<string, boolean | null>;
  anchor: boolean;
}

export interface Packet {
  pair: string;
  seat: number;
  /** [side A codename, side B codename]. */
  order: [string, string];
  orderSeed: string;
  question: string;
  sides: { A: PacketSide; B: PacketSide };
}

export const QUESTION = 'Which would you rather keep playing and show to a friend?';
export const SEATS = 3;
export const ANCHOR_AXIS_ORDER: readonly Axis[] = AXES;
