import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ballotsFromIssues, writeBallotFiles } from '../src/ballots';
import { tempDir } from './helpers';

const axes = { fun: 'A', look: 'B', juice: 'A', clarity: 'tie', ambition: 'A' };

function issueBody(votes: unknown[], bakeoff = 'fleet-command'): string {
  const ballot = { schema: 'arena-ballot/1', bakeoff, votes };
  return `Ballot exported from vote mode.\n\n\`\`\`json\n${JSON.stringify(ballot)}\n\`\`\`\n`;
}

describe('ballotsFromIssues', () => {
  it('writes one file per pair, keyed to the issue number and never to a GitHub login', () => {
    const body = issueBody([
      { pair: 'finch__otter', order: ['otter', 'finch'], overall: 'A', axes, at: '1' },
      { pair: 'finch__otter', order: ['finch', 'otter'], overall: 'B', axes, at: '2' },
      { pair: 'barbel__finch', order: ['barbel', 'finch'], overall: 'tie', axes, at: '3' },
    ]);
    const out = ballotsFromIssues([{ number: 7, body }], 'fleet-command');
    expect(out.skipped).toEqual([]);
    expect(out.files.map((f) => f.name).sort()).toEqual([
      'issue-7__barbel__finch.json',
      'issue-7__finch__otter.json',
    ]);
    const finchOtter = out.files.find((f) => f.name.endsWith('finch__otter.json'));
    // The later vote on a repeated pair wins.
    expect(finchOtter?.ballot).toMatchObject({
      voter: 'issue-7',
      order: ['finch', 'otter'],
      overall: 'B',
    });
  });

  it('skips issues that are not a ballot for this bake-off, with a reason', () => {
    const out = ballotsFromIssues(
      [
        { number: 1, body: 'just a comment' },
        { number: 2, body: '```json\n{not json}\n```' },
        { number: 3, body: issueBody([], 'other-bakeoff') },
        { number: 4, body: null },
      ],
      'fleet-command',
    );
    expect(out.files).toEqual([]);
    expect(out.skipped.map((s) => s.issue)).toEqual([1, 2, 3, 4]);
  });

  it('writes the files into the ballots directory', () => {
    const dir = tempDir();
    const body = issueBody([
      { pair: 'finch__otter', order: ['finch', 'otter'], overall: 'A', axes, at: '1' },
    ]);
    const n = writeBallotFiles(dir, ballotsFromIssues([{ number: 9, body }], 'fleet-command'));
    expect(n).toBe(1);
    expect(readdirSync(dir)).toEqual(['issue-9__finch__otter.json']);
  });

  it('skips votes whose codenames could escape the ballots directory', () => {
    const bad = [
      ['../../../../pwned', 'zzz'],
      ['a/b', 'zzz'],
      ['..', 'zzz'],
      ['Finch', 'otter'],
      ['finch', 'finch'],
      ['finch', ''],
    ];
    const body = issueBody([
      ...bad.map((order) => ({ order, overall: 'A', axes })),
      { order: ['finch', 'otter'], overall: 'A', axes },
    ]);
    const out = ballotsFromIssues([{ number: 5, body }], 'fleet-command');
    expect(out.files.map((f) => f.name)).toEqual(['issue-5__finch__otter.json']);
    expect(out.skipped).toHaveLength(bad.length);
  });

  it('skips an issue whose number is not a plain integer and never writes outside dir', () => {
    const body = issueBody([{ order: ['finch', 'otter'], overall: 'A', axes }]);
    const out = ballotsFromIssues([{ number: Number.NaN, body }], 'fleet-command');
    expect(out.files).toEqual([]);
    const dir = tempDir();
    expect(() =>
      writeBallotFiles(dir, {
        files: [
          {
            name: '../escape.json',
            ballot: { pair: 'a__b', voter: 'x', order: ['a', 'b'], overall: 'A', axes },
          },
        ],
        skipped: [],
      }),
    ).toThrow(/unsafe name/);
    expect(readdirSync(dir)).toEqual([]);
  });
});
