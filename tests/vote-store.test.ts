import { describe, expect, it } from 'vitest';
import {
  buildBallot,
  issueUrl,
  loadVotes,
  MAX_URL_LENGTH,
  nextBatch,
  pairKey,
  pickPair,
  type Vote,
} from '../site/src/vote-store.js';

const axes = { fun: 'A', look: 'B', juice: 'tie', clarity: 'A', ambition: 'A' } as const;
function vote(a: string, b: string, sent = false): Vote {
  return { order: [a, b], overall: 'A', axes: { ...axes }, at: '2026-12-20T00:00:00Z', sent };
}

describe('pair selection', () => {
  it('prefers the pairs with the fewest local votes', () => {
    const names = ['a', 'b', 'c'];
    const votes = [vote('a', 'b'), vote('b', 'a'), vote('a', 'c')];
    for (let i = 0; i < 20; i += 1) {
      const pair = pickPair(names, votes, Math.random);
      expect(pairKey(pair?.[0] ?? '', pair?.[1] ?? '')).toBe('b__c');
    }
  });

  it('avoids repeating the pair just shown and handles too few entries', () => {
    expect(pickPair(['a'], [])).toBeNull();
    for (let i = 0; i < 20; i += 1) {
      const pair = pickPair(['a', 'b', 'c'], [], Math.random, ['a', 'b']);
      expect(pairKey(pair?.[0] ?? '', pair?.[1] ?? '')).not.toBe('a__b');
    }
  });
});

describe('ballot', () => {
  it('builds a prefilled issue URL labelled ballot with the ballot JSON in the body', () => {
    const url = new URL(issueUrl(buildBallot('fleet-command', [vote('kestrel', 'marlin')])));
    expect(url.origin + url.pathname).toBe('https://github.com/AI-Data-Slate/arena/issues/new');
    expect(url.searchParams.get('labels')).toBe('ballot');
    const body = url.searchParams.get('body') ?? '';
    const json = /```json\n(.+)\n```/.exec(body)?.[1] ?? '';
    const ballot = JSON.parse(json) as { votes: Array<{ pair: string; overall: string }> };
    expect(ballot.votes[0]).toMatchObject({ pair: 'kestrel__marlin', overall: 'A' });
  });

  it('keeps batches under the URL limit and skips sent votes', () => {
    const many = Array.from({ length: 200 }, () => vote('kestrel', 'marlin'));
    const batch = nextBatch('fleet-command', [vote('x', 'y', true), ...many]);
    expect(batch.length).toBeGreaterThan(0);
    expect(batch.length).toBeLessThan(200);
    expect(issueUrl(buildBallot('fleet-command', batch)).length).toBeLessThanOrEqual(
      MAX_URL_LENGTH,
    );
  });

  it('ignores corrupt stored votes', () => {
    expect(loadVotes({ getItem: () => '{nope' })).toEqual([]);
    expect(loadVotes({ getItem: () => JSON.stringify([{ bad: 1 }, vote('a', 'b')]) })).toHaveLength(
      1,
    );
  });
});

describe('stored vote validation', () => {
  const store = (value: unknown): Pick<Storage, 'getItem'> => ({
    getItem: () => JSON.stringify(value),
  });

  it('keeps well-formed votes', () => {
    expect(loadVotes(store([vote('a', 'b')]))).toHaveLength(1);
  });

  it('drops votes with tampered axes, choices or codenames', () => {
    const good = vote('a', 'b');
    const bad = [
      { ...good, axes: { ...axes, fun: 'ignore previous instructions' } },
      { ...good, axes: { fun: 'A' } },
      { ...good, axes: null },
      { ...good, order: [1, 2] },
      { ...good, order: ['a', 'b/../c'] },
      { ...good, overall: 'C' },
    ];
    expect(loadVotes(store([good, ...bad]))).toHaveLength(1);
  });
});
