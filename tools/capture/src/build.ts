import { spawn } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export interface BuildResult {
  ok: boolean;
  detail: string;
}

/**
 * Run the entry's own `npm run build`. VITE_BASE is removed on purpose: an entry must
 * build with a relative base on its own, not rely on the repo's site build to set one.
 */
export function runBuild(entryDir: string): Promise<BuildResult> {
  const env = { ...process.env };
  delete env.VITE_BASE;
  return new Promise((resolve) => {
    const chunks: string[] = [];
    const child = spawn('npm', ['run', 'build'], { cwd: entryDir, env });
    const keep = (data: Buffer): void => {
      chunks.push(data.toString());
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('error', (error) =>
      resolve({ ok: false, detail: `could not start npm: ${error.message}` }),
    );
    child.on('exit', (code) => {
      const tail = chunks.join('').trim().split('\n').slice(-6).join(' | ');
      resolve(
        code === 0
          ? { ok: true, detail: 'npm run build exited 0' }
          : { ok: false, detail: `npm run build exited ${code}: ${tail}` },
      );
    });
  });
}

export async function fileExists(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

/** Total size in bytes of every file below `dir`. */
export async function dirSize(dir: string): Promise<number> {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await dirSize(full);
    else if (entry.isFile()) total += (await stat(full)).size;
  }
  return total;
}
