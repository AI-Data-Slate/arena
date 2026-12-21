import { join } from 'node:path';
import { pairId, writeJson } from './util';

/** An issue as `gh issue list --json number,body` prints it. */
export interface BallotIssue {
  number: number;
  body: string | null;
}

interface SiteVote {
  pair?: unknown;
  order?: unknown;
  overall?: unknown;
  axes?: unknown;
  at?: unknown;
}

export interface BallotFile {
  name: string;
  ballot: {
    pair: string;
    voter: string;
    order: [string, string];
    overall: unknown;
    axes: unknown;
  };
}

export interface BallotImport {
  files: BallotFile[];
  skipped: Array<{ issue: number; reason: string }>;
}

const CODENAME = /^[a-z0-9-]+$/;
const FENCE = /```json\s*([\s\S]*?)```/;

/**
 * Turn exported ballot issues into judge-tool ballot files (one vote per file).
 *
 * The site writes `{ schema: "arena-ballot/1", bakeoff, votes: [...] }` into a fenced json block.
 * The voter id is `issue-<number>`: GitHub logins are never copied. A pair voted on twice inside
 * one issue keeps its latest vote, because `ingest` accepts one ballot per voter and pair. Votes
 * are copied as written; `ingest` is what validates them against the codenames and the schema.
 */
export function ballotsFromIssues(issues: BallotIssue[], bakeoff: string): BallotImport {
  const files: BallotFile[] = [];
  const skipped: BallotImport['skipped'] = [];
  for (const issue of issues) {
    if (!Number.isSafeInteger(issue.number) || issue.number < 0) {
      skipped.push({ issue: issue.number, reason: 'issue number is not a plain integer' });
      continue;
    }
    const block = FENCE.exec(issue.body ?? '')?.[1];
    if (!block) {
      skipped.push({ issue: issue.number, reason: 'no fenced json block' });
      continue;
    }
    let parsed: { schema?: unknown; bakeoff?: unknown; votes?: unknown };
    try {
      parsed = JSON.parse(block) as typeof parsed;
    } catch {
      skipped.push({ issue: issue.number, reason: 'json block does not parse' });
      continue;
    }
    if (parsed.schema !== 'arena-ballot/1' || parsed.bakeoff !== bakeoff) {
      skipped.push({ issue: issue.number, reason: `not an arena-ballot/1 for ${bakeoff}` });
      continue;
    }
    if (!Array.isArray(parsed.votes)) {
      skipped.push({ issue: issue.number, reason: 'votes is not a list' });
      continue;
    }
    const latest = new Map<string, SiteVote>();
    for (const vote of parsed.votes as SiteVote[]) {
      const order = vote.order;
      if (!Array.isArray(order) || order.length !== 2 || order.some((o) => typeof o !== 'string')) {
        skipped.push({ issue: issue.number, reason: 'a vote has no two-codename order' });
        continue;
      }
      const [a, b] = order as [string, string];
      // Codenames become part of a file name, so anything off-pattern is dropped before a path is built.
      if (!CODENAME.test(a) || !CODENAME.test(b) || a === b) {
        skipped.push({ issue: issue.number, reason: 'a vote has an invalid codename' });
        continue;
      }
      latest.set(pairId(a, b), vote);
    }
    for (const [pair, vote] of latest) {
      files.push({
        name: `issue-${issue.number}__${pair}.json`,
        ballot: {
          pair,
          voter: `issue-${issue.number}`,
          order: vote.order as [string, string],
          overall: vote.overall,
          axes: vote.axes,
        },
      });
    }
  }
  return { files, skipped };
}

/** Write the files under `dir` (judging/ballots). Existing files are overwritten with the same content. */
export function writeBallotFiles(dir: string, imported: BallotImport): number {
  for (const f of imported.files) {
    if (!/^issue-\d+__[a-z0-9-]+__[a-z0-9-]+\.json$/.test(f.name)) {
      throw new Error(`refusing to write ballot file with unsafe name: ${f.name}`);
    }
    writeJson(join(dir, f.name), f.ballot);
  }
  return imported.files.length;
}
