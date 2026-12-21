#!/usr/bin/env node
// Contestant self-check (HARNESS.md section 5). Run from inside an entry directory:
//   node ../../tools/capture/bin/shot.mjs
// Builds the entry, then saves shots/title.png, attract-10s.png, attract-60s.png, mobile.png.
// A thin launcher: the work is in src/shot-cli.ts, run with the repo's tsx.
/* global process */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'src', 'shot-cli.ts');
const require = createRequire(path.join(here, '..', '..', '..', 'package.json'));
const tsx = require.resolve('tsx/cli');

const result = spawnSync(process.execPath, [tsx, cli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  cwd: process.cwd(),
});
process.exit(result.status ?? 1);
