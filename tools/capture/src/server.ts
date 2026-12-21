import { createServer, type Server } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/** Neutral mount path, so nothing recorded from an entry can carry its slug. */
export const MOUNT = '/entry/';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

export interface StaticServer {
  /** `http://127.0.0.1:<port>`, no trailing slash. */
  origin: string;
  /** Entry URL including the mount subpath and a trailing slash. */
  url: string;
  close(): Promise<void>;
}

/** Serve `root` under `/entry/` on an ephemeral loopback port. Nothing else is reachable. */
export async function serveStatic(root: string): Promise<StaticServer> {
  const base = path.resolve(root);
  const server: Server = createServer((req, res) => {
    void handle(req.url ?? '/', base).then(({ status, type, body, headers }) => {
      res.writeHead(status, {
        'content-type': type,
        'cache-control': 'no-store',
        ...(headers ?? {}),
      });
      res.end(body);
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('static server has no port');
  const origin = `http://127.0.0.1:${address.port}`;
  return {
    origin,
    url: `${origin}${MOUNT}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

interface Reply {
  status: number;
  type: string;
  body: Buffer | string;
  headers?: Record<string, string>;
}

async function handle(rawUrl: string, base: string): Promise<Reply> {
  const pathname = new URL(rawUrl, 'http://local').pathname;
  if (pathname === '/favicon.ico') return { status: 204, type: 'image/x-icon', body: '' };
  if (pathname === MOUNT.slice(0, -1)) {
    return { status: 301, type: 'text/plain', body: '', headers: { location: MOUNT } };
  }
  if (!pathname.startsWith(MOUNT)) return notFound();
  let relative: string;
  try {
    relative = decodeURIComponent(pathname.slice(MOUNT.length));
  } catch {
    return notFound();
  }
  let file = path.resolve(base, relative);
  const inside = path.relative(base, file);
  if (inside.startsWith('..') || path.isAbsolute(inside)) return notFound();
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    const body = await readFile(file);
    return {
      status: 200,
      type: MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      body,
    };
  } catch {
    return notFound();
  }
}

function notFound(): Reply {
  return { status: 404, type: 'text/plain', body: 'not found' };
}
