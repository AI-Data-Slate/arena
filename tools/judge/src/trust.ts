import { loadCodenames, loadFamilies } from './entries';
import { entryFamily } from './family';
import type { FloorResult } from './floor';
import { runIngest } from './ingest';
import type { Leaderboard } from './rate';
import type { Comparison, Families } from './types';
import { type Paths, readJson, writeJson, writeText } from './util';

export interface TrustReport {
  floor: FloorResult;
  agreement: { pairs: number; allAgree: number; share: number | null };
  familyAgreement: { families: [string, string]; pairs: number; share: number }[] | null;
  orderEffect: {
    decisive: number;
    sideAWins: number;
    sideAShare: number | null;
    z: number | null;
    biased: boolean;
    byJudge: Record<string, { decisive: number; sideAShare: number }>;
  };
  selfPreference:
    | {
        family: string;
        own: number;
        others: number;
        gap: number;
        n: number;
        z: number;
        flagged: boolean;
      }[]
    | null;
  humanAgreement: { pairs: number; agree: number; share: number | null } | null;
  publishable: boolean;
}

type Winner = string;
const winner = (c: Comparison): Winner =>
  c.overall === 'A' ? c.a : c.overall === 'B' ? c.b : 'tie';
const score = (c: Comparison, cn: string): number => {
  const w = winner(c);
  return w === 'tie' ? 0.5 : w === cn ? 1 : 0;
};
const mean = (xs: number[]): number => xs.reduce((s, v) => s + v, 0) / xs.length;
const variance = (xs: number[]): number => {
  const m = mean(xs);
  return xs.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, xs.length - 1);
};
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

function byPair(comps: Comparison[]): Map<string, Comparison[]> {
  const m = new Map<string, Comparison[]>();
  for (const c of comps) m.set(c.pair, [...(m.get(c.pair) ?? []), c]);
  return m;
}

/** Majority winner of a pair's verdicts; null when tied or empty. */
function majority(list: Comparison[]): Winner | null {
  const tally = new Map<Winner, number>();
  for (const c of list) tally.set(winner(c), (tally.get(winner(c)) ?? 0) + 1);
  const ranked = [...tally.entries()].sort((x, y) => y[1] - x[1]);
  if (ranked.length === 0 || (ranked.length > 1 && ranked[0][1] === ranked[1][1])) return null;
  return ranked[0][0];
}

export interface TrustInput {
  agent: Comparison[];
  human: Comparison[];
  leaderboard: Leaderboard;
  families: Families | null;
  slugOf: Record<string, string>;
}

const BIAS_Z = 2.58;
const BIAS_MIN = 0.05;
const SELF_MIN_GAP = 0.1;
const SELF_Z = 2;

export function computeTrust(input: TrustInput): TrustReport {
  const { agent, human, leaderboard, families, slugOf } = input;
  const pairs = byPair(agent);

  const full = [...pairs.values()].filter((l) => new Set(l.map((c) => c.judge)).size >= 3);
  const allAgree = full.filter((l) => new Set(l.map(winner)).size === 1).length;

  let familyAgreement: TrustReport['familyAgreement'] = null;
  if (families) {
    const fams = [...new Set(agent.map((c) => families.judges[c.judge]).filter(Boolean))].sort();
    familyAgreement = [];
    for (let x = 0; x < fams.length; x++) {
      for (let y = x + 1; y < fams.length; y++) {
        let n = 0;
        let same = 0;
        for (const list of pairs.values()) {
          for (const cx of list.filter((c) => families.judges[c.judge] === fams[x])) {
            for (const cy of list.filter((c) => families.judges[c.judge] === fams[y])) {
              n++;
              if (winner(cx) === winner(cy)) same++;
            }
          }
        }
        if (n > 0)
          familyAgreement.push({ families: [fams[x], fams[y]], pairs: n, share: r3(same / n) });
      }
    }
  }

  const real = agent.filter((c) => c.source === 'agent');
  const decisive = real.filter((c) => c.overall !== 'tie');
  const aWins = decisive.filter((c) => c.overall === 'A').length;
  const share = decisive.length > 0 ? aWins / decisive.length : null;
  const z = share === null ? null : (share - 0.5) / Math.sqrt(0.25 / decisive.length);
  const byJudge: TrustReport['orderEffect']['byJudge'] = {};
  for (const j of new Set(real.map((c) => c.judge))) {
    const d = decisive.filter((c) => c.judge === j);
    if (d.length > 0)
      byJudge[j] = {
        decisive: d.length,
        sideAShare: r3(d.filter((c) => c.overall === 'A').length / d.length),
      };
  }
  const biased =
    share !== null && z !== null && Math.abs(z) > BIAS_Z && Math.abs(share - 0.5) > BIAS_MIN;

  let selfPreference: TrustReport['selfPreference'] = null;
  if (families) {
    selfPreference = [];
    const fams = [...new Set(Object.values(families.judges))].sort();
    for (const f of fams) {
      const own: number[] = [];
      const others: number[] = [];
      for (const c of real) {
        const fa = entryFamily(families, c.a, slugOf);
        const fb = entryFamily(families, c.b, slugOf);
        if ((fa === f) === (fb === f)) continue; // none or both of the entries belong to f
        const mine = fa === f ? c.a : c.b;
        const jf = families.judges[c.judge];
        if (jf === f) own.push(score(c, mine));
        else if (jf) others.push(score(c, mine));
      }
      if (own.length < 2 || others.length < 2) continue;
      const gap = mean(own) - mean(others);
      const se = Math.sqrt(
        Math.max(variance(own), 0.01) / own.length +
          Math.max(variance(others), 0.01) / others.length,
      );
      const zz = gap / se;
      selfPreference.push({
        family: f,
        own: r3(mean(own)),
        others: r3(mean(others)),
        gap: r3(gap),
        n: own.length,
        z: r3(zz),
        flagged: gap > SELF_MIN_GAP && zz > SELF_Z,
      });
    }
  }

  let humanAgreement: TrustReport['humanAgreement'] = null;
  if (human.length > 0) {
    const hp = byPair(human);
    let n = 0;
    let agree = 0;
    for (const [pair, hl] of hp) {
      const ha = majority(hl);
      const aa = majority(pairs.get(pair) ?? []);
      if (!ha || !aa || ha === 'tie' || aa === 'tie') continue;
      n++;
      if (ha === aa) agree++;
    }
    humanAgreement = { pairs: n, agree, share: n > 0 ? r3(agree / n) : null };
  }

  return {
    floor: leaderboard.floor,
    agreement: {
      pairs: full.length,
      allAgree,
      share: full.length > 0 ? r3(allAgree / full.length) : null,
    },
    familyAgreement,
    orderEffect: {
      decisive: decisive.length,
      sideAWins: aWins,
      sideAShare: share === null ? null : r3(share),
      z: z === null ? null : r3(z),
      biased,
      byJudge,
    },
    selfPreference,
    humanAgreement,
    publishable: leaderboard.floor.passed,
  };
}

const pct = (x: number | null): string => (x === null ? 'n/a' : `${Math.round(x * 100)}%`);

export function trustMarkdown(t: TrustReport): string {
  const L: string[] = ['## Is the judging trustworthy?', ''];
  L.push(`- **Floor check:** ${t.floor.passed ? 'passed' : 'FAILED'}. ${t.floor.message}.`);
  if (!t.floor.passed) L.push('  No ranking is published.');
  L.push(
    `- **Judge agreement:** all three judges agree on ${pct(t.agreement.share)} of pairs (${t.agreement.allAgree} of ${t.agreement.pairs}).`,
  );
  if (t.familyAgreement === null) L.push('- **Family agreement:** needs `families.json`.');
  else
    for (const f of t.familyAgreement)
      L.push(`  - ${f.families[0]} / ${f.families[1]}: ${pct(f.share)} (${f.pairs} verdict pairs)`);
  const o = t.orderEffect;
  L.push(
    `- **Order effect:** side A won ${pct(o.sideAShare)} of ${o.decisive} decisive verdicts${o.biased ? ' — position bias detected' : ''}.`,
  );
  if (t.selfPreference === null) L.push('- **Self-preference:** needs `families.json`.');
  else {
    L.push(
      "- **Self-preference** (own-family judges vs the other families, on that family's entries):",
    );
    for (const s of t.selfPreference) {
      L.push(
        `  - ${s.family}: picked own ${pct(s.own)} vs others ${pct(s.others)}, gap ${Math.round(s.gap * 100)} points${s.flagged ? ' — flagged' : ''}`,
      );
    }
  }
  const h = t.humanAgreement;
  L.push(
    h
      ? `- **Human agreement:** humans and agents pick the same entry on ${pct(h.share)} of ${h.pairs} pairs.`
      : '- **Human agreement:** no ballots yet.',
  );
  return L.join('\n') + '\n';
}

export function runTrust(p: Paths): { report: TrustReport; markdown: string } {
  const lb = readJson<Leaderboard>(p.leaderboard);
  const ing = runIngest(p);
  const codenames = loadCodenames(p);
  const families = loadFamilies(p);
  const slugOf = Object.fromEntries(Object.entries(codenames).map(([s, c]) => [c, s]));
  const report = computeTrust({
    agent: ing.comparisons.filter((c) => c.source === 'agent'),
    human: ing.comparisons.filter((c) => c.source === 'human'),
    leaderboard: lb,
    families,
    slugOf,
  });
  const markdown = trustMarkdown(report);
  writeJson(`${p.judging}/trust.json`, report);
  writeText(`${p.judging}/trust.md`, markdown);
  return { report, markdown };
}
