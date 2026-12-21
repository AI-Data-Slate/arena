import Ajv, { type ValidateFunction } from 'ajv';
import { join } from 'node:path';
import { isDidNotFinish, loadCodenames, loadEntries } from './entries';
import { loadPackets } from './packets';
import { ballotSchema, verdictSchema } from './schemas';
import { AXES, type Ballot, type Comparison, type Packet, SEATS, type Verdict } from './types';
import { type Paths, listDir, pairId, readJson } from './util';

const ajv = new Ajv({ allErrors: true, strict: false });
const validateVerdict: ValidateFunction = ajv.compile(verdictSchema);
const validateBallot: ValidateFunction = ajv.compile(ballotSchema);

export interface Rejected {
  file: string;
  message: string;
}

export interface Ingested {
  comparisons: Comparison[];
  rejected: Rejected[];
}

function schemaMessage(v: ValidateFunction): string {
  return (v.errors ?? [])
    .map(
      (e) =>
        `${e.instancePath || '(root)'} ${e.message}${e.params ? ` ${JSON.stringify(e.params)}` : ''}`,
    )
    .join('; ');
}

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Check a parsed verdict/ballot beyond its schema and map it to a Comparison.
 * `packets` are the recorded packets; `known` the codenames in play.
 */
export function toComparison(
  raw: Verdict | Ballot,
  kind: 'agent' | 'human',
  packets: Packet[],
  known: Set<string> | null,
): Comparison {
  const [a, b] = raw.order;
  if (a === b) throw new Error(`order lists "${a}" twice`);
  if (raw.pair !== pairId(a, b)) {
    throw new Error(
      `pair "${raw.pair}" does not match order [${a}, ${b}] (expected "${pairId(a, b)}")`,
    );
  }
  if (known && (!known.has(a) || !known.has(b))) {
    throw new Error(`order [${a}, ${b}] names a codename that is not in codenames.json`);
  }
  if ('reason' in raw && typeof raw.reason === 'string' && wordCount(raw.reason) > 80) {
    throw new Error(`reason is ${wordCount(raw.reason)} words, the limit is 80`);
  }
  const recorded = packets.filter((pk) => pk.pair === raw.pair);
  if (kind === 'agent' && recorded.length > 0) {
    const seat = (raw as Verdict).seat;
    const candidates = seat === undefined ? recorded : recorded.filter((pk) => pk.seat === seat);
    if (candidates.length === 0) throw new Error(`no packet for pair "${raw.pair}" seat ${seat}`);
    if (!candidates.some((pk) => pk.order[0] === a && pk.order[1] === b)) {
      const want = candidates.map((pk) => `[${pk.order.join(', ')}]`).join(' or ');
      throw new Error(`order [${a}, ${b}] does not match the recorded packet order ${want}`);
    }
  }
  return {
    pair: raw.pair,
    a,
    b,
    judge: kind === 'agent' ? (raw as Verdict).judge : (raw as Ballot).voter,
    source: kind,
    overall: raw.overall,
    axes: raw.axes,
  };
}

function ingestDir(
  dir: string,
  kind: 'agent' | 'human',
  packets: Packet[],
  known: Set<string> | null,
  out: Ingested,
): void {
  const validate = kind === 'agent' ? validateVerdict : validateBallot;
  const seen = new Set<string>();
  for (const f of listDir(dir, '.json')) {
    const file = join(dir, f);
    try {
      const raw = readJson<Verdict | Ballot>(file);
      if (!validate(raw)) throw new Error(`schema: ${schemaMessage(validate)}`);
      const c = toComparison(raw, kind, packets, known);
      const key = `${c.pair}|${c.judge}|${'seat' in raw ? (raw.seat ?? '') : ''}`;
      if (seen.has(key)) throw new Error(`duplicate verdict for pair "${c.pair}" by "${c.judge}"`);
      seen.add(key);
      out.comparisons.push(c);
    } catch (err) {
      out.rejected.push({ file, message: (err as Error).message });
    }
  }
}

/** Automatic losses: a did-not-finish entry loses to every finisher, once per seat. */
export function autoLosses(p: Paths): Comparison[] {
  const entries = loadEntries(p);
  const codenames = loadCodenames(p);
  const rows = entries.map((e) => ({ e, cn: codenames[e.slug] })).filter((r) => r.cn);
  const dnf = new Set(rows.filter((r) => isDidNotFinish(p, r.e, r.cn)).map((r) => r.cn));
  const out: Comparison[] = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const x = rows[i].cn;
      const y = rows[j].cn;
      if (!dnf.has(x) && !dnf.has(y)) continue;
      const [a, b] = x < y ? [x, y] : [y, x];
      const winner = dnf.has(x) && dnf.has(y) ? 'tie' : dnf.has(a) ? 'B' : 'A';
      for (let seat = 1; seat <= SEATS; seat++) {
        out.push({
          pair: pairId(a, b),
          a,
          b,
          judge: `auto:seat${seat}`,
          source: 'auto',
          overall: winner,
          axes: Object.fromEntries(AXES.map((ax) => [ax, winner])) as Comparison['axes'],
        });
      }
    }
  }
  return out;
}

export function runIngest(p: Paths): Ingested {
  const out: Ingested = { comparisons: [], rejected: [] };
  const codenames = loadCodenames(p);
  const known = Object.keys(codenames).length > 0 ? new Set(Object.values(codenames)) : null;
  const packets = loadPackets(p);
  ingestDir(p.verdicts, 'agent', packets, known, out);
  ingestDir(p.ballots, 'human', packets, known, out);
  return out;
}
