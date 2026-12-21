import { readdirSync } from 'node:fs';
import { join } from 'node:path';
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
    expect(join(dir, 'issue-9__finch__otter.json')).toContain('issue-9');
  });
});
