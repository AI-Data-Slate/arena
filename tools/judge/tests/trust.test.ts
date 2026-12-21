import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { floorCheck } from '../src/floor';
import { buildLeaderboard, runRate } from '../src/rate';
import {
  DEFAULT_JUDGES,
  type JudgeSpec,
  type SynthOptions,
  generateSynthetic,
  defaultStrengths,
} from '../src/synth';
import { writeSyntheticBakeoff } from '../src/synthdisk';
import { computeTrust, runTrust, trustMarkdown } from '../src/trust';
import { paths } from '../src/util';
import { slugOf, tempDir } from './helpers';

function report(opts: SynthOptions, humanVotes = 0) {
  const s = generateSynthetic({ ...opts, humanVotes });
  const lb = buildLeaderboard({
    comparisons: s.comparisons,
    human: s.human,
    entries: s.entries,
    codenames: s.codenames,
    families: s.families,
    seed: 't',
    bootstrap: 0,
    reveal: false,
  });
  const t = computeTrust({
    agent: s.comparisons,
    human: s.human,
    leaderboard: lb,
    families: s.families,
    slugOf: slugOf(s),
  });
  return { s, lb, t };
}

const base = { n: 8, floorCount: 2, repeats: 4 };
const withJudges = (patch: Partial<JudgeSpec>[]): JudgeSpec[] =>
  DEFAULT_JUDGES.map((j, k) => ({ ...j, ...patch[k] }));

describe('trust report', () => {
  it('finds no bias and no self-preference in clean judging', () => {
    const { t } = report({ ...base, seed: 'clean' });
    expect(t.orderEffect.biased).toBe(false);
    expect(t.selfPreference?.some((x) => x.flagged)).toBe(false);
    expect(t.floor.passed).toBe(true);
    expect(t.publishable).toBe(true);
    expect(t.agreement.share).toBeGreaterThan(0);
  });

  it('detects a planted position bias', () => {
    const { t } = report({
      ...base,
      seed: 'bias',
      judges: withJudges([{ positionBias: 1 }, { positionBias: 1 }, { positionBias: 1 }]),
    });
    expect(t.orderEffect.biased).toBe(true);
    expect(t.orderEffect.sideAShare).toBeGreaterThan(0.55);
    expect(Object.keys(t.orderEffect.byJudge).length).toBeGreaterThanOrEqual(3);
  });

  it('detects a planted self-preference in exactly the biased family', () => {
    const { t } = report({
      ...base,
      seed: 'self',
      repeats: 8,
      judges: withJudges([{ selfPref: 2 }, {}, {}]),
    });
    const flagged = t.selfPreference?.filter((x) => x.flagged).map((x) => x.family);
    expect(flagged).toEqual(['anthropic']);
    const row = t.selfPreference?.find((x) => x.family === 'anthropic');
    expect(row?.gap).toBeGreaterThan(0.1);
  });

  it('fails the floor check when the anchor is planted mid-table', () => {
    const strengths = defaultStrengths(8, 2);
    strengths[6] = 1.2; // the anchor now beats half the contestants
    const { t, lb } = report({ ...base, seed: 'mid', strengths });
    expect(t.floor.passed).toBe(false);
    expect(lb.published).toBe(false);
    expect(t.publishable).toBe(false);
    expect(t.floor.message).toMatch(/not all at the bottom/);
  });

  it('passes the floor check when the floor entries are last', () => {
    const { lb } = report({ ...base, seed: 'floor' });
    expect(lb.floor.passed).toBe(true);
    expect(lb.floor.bottom).toHaveLength(2);
  });

  it('fails the floor check when no floor entry is defined', () => {
    expect(floorCheck([{ codename: 'a', rank: 1 }], []).passed).toBe(false);
  });

  it('computes human agreement once ballots exist', () => {
    const { t } = report({ ...base, seed: 'human' }, 200);
    expect(t.humanAgreement?.pairs).toBeGreaterThan(10);
    expect(t.humanAgreement?.share).toBeGreaterThan(0.55);
    expect(report({ ...base, seed: 'nohuman' }).t.humanAgreement).toBeNull();
  });

  it('renders a Markdown fragment with every section', () => {
    const md = trustMarkdown(report({ ...base, seed: 'md' }).t);
    for (const h of [
      'Floor check',
      'Judge agreement',
      'Order effect',
      'Self-preference',
      'Human agreement',
    ]) {
      expect(md).toContain(h);
    }
  });
});

describe('leaderboard', () => {
  it('computes the agent board with and without flagged verdicts, and a human board', () => {
    const { lb, s } = report(
      { ...base, seed: 'boards', judges: withJudges([{ selfPref: 2 }, {}, {}]) },
      60,
    );
    expect(Object.keys(lb.boards).sort()).toEqual(['agent', 'agent_unflagged', 'human']);
    expect(lb.flaggedVerdicts).toBeGreaterThan(0);
    expect(lb.boards.agent_unflagged?.comparisons).toBe(
      (lb.boards.agent?.comparisons ?? 0) - (lb.flaggedVerdicts ?? 0),
    );
    expect(lb.boards.human?.comparisons).toBe(60);
    expect(lb.boards.agent?.overall).toHaveLength(8);
    expect(lb.boards.agent?.axes.fun).toHaveLength(8);
    const rec = Object.values(lb.boards.agent?.records ?? {});
    expect(rec.reduce((t, r) => t + r.wins, 0)).toBe(rec.reduce((t, r) => t + r.losses, 0));
    expect(Object.keys(lb.entries)).toHaveLength(8);
    expect(s.entries).toHaveLength(8);
  });

  it('does not reveal real names unless asked', () => {
    const s = generateSynthetic({ n: 4, seed: 'reveal', floorCount: 1 });
    const mk = (reveal: boolean) =>
      buildLeaderboard({
        comparisons: s.comparisons,
        human: [],
        entries: s.entries,
        codenames: s.codenames,
        families: s.families,
        seed: 'r',
        bootstrap: 0,
        reveal,
      });
    expect(JSON.stringify(mk(false))).not.toContain('model-0');
    expect(JSON.stringify(mk(true))).toContain('model-0');
  });
});

describe('end to end on disk', () => {
  it('ingests, rates and reports a synthetic bakeoff, leaving did-not-finish at the bottom', () => {
    const root = tempDir();
    const synth = writeSyntheticBakeoff(root, {
      n: 8,
      seed: 'e2e',
      floorCount: 2,
      didNotFinish: [4],
    });
    const p = paths(root);
    const lb = runRate(p, { seed: 'e2e', bootstrap: 50 });
    const dnf = synth.codenames[synth.entries[4].slug];
    expect(lb.boards.agent?.overall.at(-1)?.codename).toBe(dnf);
    expect(lb.floor.passed).toBe(true);
    const { report: r, markdown } = runTrust(p);
    expect(r.floor.passed).toBe(true);
    expect(readFileSync(`${p.judging}/trust.md`, 'utf8')).toBe(markdown);
  });

  it('refuses to rate when verdicts are rejected, unless told to', () => {
    const root = tempDir();
    writeSyntheticBakeoff(root, { n: 4, seed: 'rej', floorCount: 1 });
    const p = paths(root);
    writeFileSync(`${p.verdicts}/broken.json`, '{"pair": 1}');
    expect(() => runRate(p, { bootstrap: 5 })).toThrow(/rejected/);
    expect(() => runRate(p, { bootstrap: 5, allowRejected: true })).not.toThrow();
  });
});
