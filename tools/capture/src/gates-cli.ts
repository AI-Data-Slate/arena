import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { repoRoot, resolveEntry, secondsFlag } from './paths.js';
import { runGates, type GateReport } from './gates.js';

const USAGE = `Usage: npm run gates -- <slug> [options]
       npm run gates -- --static <dir> [options]

  <slug>                 entry directory name under demos/, for example fleet-reference
  --static <dir>         serve a directory as is, no build (used by the fixtures)
  --codename <name>      label the report with this name instead of the slug
  --out <dir>            where gates.json goes (default tools/capture/out/<label>)
  --clean-seconds <n>    length of the console-error watch (default 180)
  --attract-timeout <n>  seconds an attract battle may take to finish (default 600)
  --load-timeout <n>     seconds the first screen may stay blank (default 5)
`;

export function formatReport(report: GateReport): string {
  const rows = report.gates.map((g) => [g.name, g.status.toUpperCase(), g.detail]);
  const width = Math.max(...rows.map((r) => r[0]!.length));
  const lines = rows.map(
    ([name, status, detail]) => `${name!.padEnd(width)}  ${status!.padEnd(4)}  ${detail}`,
  );
  const m = report.measurements;
  lines.push(
    '',
    'reported, not gated:',
    `  attract fps          ${m.attractFps ?? 'n/a'}`,
    `  time to first paint  ${m.timeToFirstPaintMs === null ? 'n/a' : `${m.timeToFirstPaintMs} ms`}`,
    `  horizontal scroll    ${m.horizontalScroll390 ? `${m.horizontalScroll390.overflowPx}px at 390x844` : 'n/a'}`,
    `  sound                ${m.sound.soundStarted ? 'produced' : m.sound.audioContextCreated ? 'context only, no source started' : 'none'}`,
    '',
    report.passed ? 'ALL GATES PASSED' : 'GATES FAILED',
  );
  return lines.join('\n');
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      static: { type: 'string' },
      codename: { type: 'string' },
      out: { type: 'string' },
      'clean-seconds': { type: 'string' },
      'attract-timeout': { type: 'string' },
      'load-timeout': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || (positionals.length === 0 && !values.static)) {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }
  const entry = values.static
    ? { dir: path.resolve(values.static), slug: path.basename(path.resolve(values.static)) }
    : await resolveEntry(positionals[0]!);
  if (values.codename !== undefined && !/^[a-z0-9][a-z0-9-]*$/i.test(values.codename))
    throw new Error('--codename may contain only letters, digits and hyphens');
  const label = values.codename ?? entry.slug;
  const limits = {
    ...secondsFlag('cleanMs', values['clean-seconds']),
    ...secondsFlag('attractTimeoutMs', values['attract-timeout']),
    ...secondsFlag('loadTimeoutMs', values['load-timeout']),
  };
  const report = await runGates({
    dir: entry.dir,
    label,
    staticDir: Boolean(values.static),
    limits,
    log: (line) => console.error(`[gates] ${line}`),
  });
  const outDir = path.resolve(values.out ?? path.join(repoRoot, 'tools/capture/out', label));
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, 'gates.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(formatReport(report));
  console.log(`\nwrote ${path.join(outDir, 'gates.json')}`);
  return report.passed ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (error: Error) => {
    console.error(error.message);
    process.exit(2);
  },
);
