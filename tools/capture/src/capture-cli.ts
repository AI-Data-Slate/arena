import path from 'node:path';
import { parseArgs } from 'node:util';
import { runBuild } from './build.js';
import { captureEvidence } from './capture.js';
import { resolveEntry, secondsFlag } from './paths.js';

const USAGE = `Usage: npm run capture -- <slug> --out <dir> [options]

  <slug>               entry directory name under demos/
  --out <dir>          evidence directory (attract.webm, poster.png, shots/)
  --codename <name>    accepted for the runner's naming; no output file ever contains the slug
  --skip-build         use the existing dist/ instead of running npm run build
  --duration <n>       recording length in seconds (default 60)
  --result-timeout <n> seconds to wait for the result screen (default 600)
`;

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      codename: { type: 'string' },
      'skip-build': { type: 'boolean' },
      duration: { type: 'string' },
      'result-timeout': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || positionals.length === 0 || !values.out) {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }
  const entry = await resolveEntry(positionals[0]!);
  // The codename names the evidence set; the slug is only read here and never written out.
  if (values.codename !== undefined && !/^[a-z0-9][a-z0-9-]*$/i.test(values.codename))
    throw new Error('--codename may contain only letters, digits and hyphens');
  const label = values.codename ?? entry.slug;
  if (!values['skip-build']) {
    console.error(`[capture] building ${label}...`);
    const build = await runBuild(entry.dir);
    if (!build.ok)
      throw new Error(`build failed for ${label}: ${build.detail.replaceAll(entry.slug, label)}`);
  }
  const outDir = path.resolve(values.out);
  await captureEvidence({
    dist: path.join(entry.dir, 'dist'),
    outDir,
    durationS: values.duration === undefined ? undefined : Number(values.duration),
    ...secondsFlag('resultTimeoutMs', values['result-timeout']),
    log: (line) => console.error(`[capture] ${line}`),
  });
  console.log(`evidence for ${label} written to ${outDir}`);
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: Error) => {
    console.error(error.message);
    process.exit(2);
  },
);
