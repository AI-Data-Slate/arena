import { basename, resolve } from 'node:path';
import { ballotsFromIssues, writeBallotFiles, type BallotIssue } from './ballots';
import { runCodenames } from './entries';
import { runIngest } from './ingest';
import { runPackets } from './packets';
import { runRate } from './rate';
import { runTrust } from './trust';
import { paths, readJson } from './util';

const USAGE = `usage: judge <command> [--bakeoff <dir>] [options]

commands:
  codenames            assign codenames to entries (judging/codenames.json, or --codenames), idempotent
  packets              write blind pair packets (--seed S, --force, --no-frames)
  ballots              turn exported ballot issues into judging/ballots/*.json (--from issues.json)
  ingest               validate verdicts and ballots, print what was accepted or rejected
  rate                 fit Bradley-Terry boards, write judging/leaderboard.json
                       (--seed S, --bootstrap N, --reveal, --allow-rejected)
  trust                trust report (judging/trust.json, trust.md); exits 1 if the floor check fails

--codenames <file>   read and write the codename map at this path instead of
                    judging/codenames.json (keep it out of the public repo until the reveal)
--bakeoff defaults to bakeoffs/fleet-command, resolved from the directory you ran npm in.`;

function parse(argv: string[]): { cmd: string; flags: Map<string, string | true> } {
  const [cmd = '', ...rest] = argv;
  const flags = new Map<string, string | true>();
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith('--')) throw new Error(`unexpected argument "${a}"`);
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags.set(a.slice(2), next);
      i++;
    } else flags.set(a.slice(2), true);
  }
  return { cmd, flags };
}

/** A flag that must be a positive integer; throws a clear message otherwise. */
export function positiveInt(name: string, v: string | true | undefined): number | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !/^[1-9][0-9]*$/.test(v)) {
    throw new Error(`--${name} must be a positive whole number, got "${v === true ? '' : v}"`);
  }
  return Number(v);
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const { cmd, flags } = parse(argv);
  if (!cmd || cmd === 'help' || flags.has('help')) {
    console.log(USAGE);
    return cmd ? 0 : 2;
  }
  const base = process.env.INIT_CWD ?? process.cwd();
  const dir = flags.get('bakeoff');
  const p = paths(resolve(base, typeof dir === 'string' ? dir : 'bakeoffs/fleet-command'));
  const cn = flags.get('codenames');
  if (cn !== undefined) {
    if (typeof cn !== 'string') throw new Error('--codenames needs a file path');
    p.codenames = resolve(base, cn);
  }
  const str = (k: string): string | undefined => {
    const v = flags.get(k);
    return typeof v === 'string' ? v : undefined;
  };

  switch (cmd) {
    case 'codenames': {
      const map = runCodenames(p);
      console.log(`${Object.keys(map).length} codenames in ${p.codenames}`);
      return 0;
    }
    case 'packets': {
      const run = runPackets(p, {
        seed: str('seed'),
        force: flags.has('force'),
        frames: !flags.has('no-frames'),
      });
      console.log(`packets: ${run.written.length} written, ${run.kept.length} kept`);
      for (const b of run.blocked) {
        console.error(
          `BLOCKED ${b.file}: evidence names ${b.leaks.map((l) => `"${l}"`).join(', ')}`,
        );
      }
      if (run.blocked.length > 0) {
        console.error(`${run.blocked.length} packet(s) not written: scrub the evidence and rerun`);
      }
      if (run.skippedDidNotFinish.length > 0) {
        console.log(
          `did not finish (automatic losses, no packet): ${run.skippedDidNotFinish.join(', ')}`,
        );
      }
      return run.blocked.length > 0 ? 1 : 0;
    }
    case 'ballots': {
      const from = str('from');
      if (!from)
        throw new Error('ballots needs --from <issues.json> (gh issue list --json number,body)');
      const issues = readJson<BallotIssue[]>(resolve(base, from));
      const imported = ballotsFromIssues(issues, basename(p.root));
      const written = writeBallotFiles(p.ballots, imported);
      console.log(`ballots: ${written} vote file(s) written to ${p.ballots}`);
      for (const s of imported.skipped) console.error(`SKIPPED issue #${s.issue}: ${s.reason}`);
      return 0;
    }
    case 'ingest': {
      const ing = runIngest(p);
      console.log(`accepted ${ing.comparisons.length}, rejected ${ing.rejected.length}`);
      for (const r of ing.rejected) console.error(`REJECTED ${r.file}: ${r.message}`);
      return ing.rejected.length > 0 ? 1 : 0;
    }
    case 'rate': {
      const lb = runRate(p, {
        seed: str('seed'),
        bootstrap: positiveInt('bootstrap', flags.get('bootstrap')),
        reveal: flags.has('reveal'),
        allowRejected: flags.has('allow-rejected'),
      });
      console.log(
        `wrote ${p.leaderboard} (${Object.keys(lb.boards).join(', ')}); floor check ${lb.floor.passed ? 'passed' : 'FAILED'}`,
      );
      return 0;
    }
    case 'trust': {
      const { report, markdown } = runTrust(p);
      console.log(markdown);
      return report.floor.passed ? 0 : 1;
    }
    default:
      console.error(`unknown command "${cmd}"\n${USAGE}`);
      return 2;
  }
}

/** Run the CLI and turn thrown errors into exit code 1 with a one-line message. */
export function run(argv: string[]): number {
  try {
    return main(argv);
  } catch (err) {
    console.error(`error: ${(err as Error).message}`);
    return 1;
  }
}

if (process.argv[1] && /cli\.[tj]s$/.test(process.argv[1])) {
  process.exitCode = run(process.argv.slice(2));
}
