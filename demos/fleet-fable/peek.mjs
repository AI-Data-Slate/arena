// Dev-only: grab specific screens for review.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve('dist');
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = createServer(async (req, res) => { try { const u = new URL(req.url, 'http://x'); const f = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname); const b = await readFile(f); res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); } });
await new Promise((r) => srv.listen(0, r));
const url = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch();
const errs = [];
const mk = async (vp, q) => { const p = await browser.newPage({ viewport: vp }); p.on('pageerror', (e) => errs.push('pageerror: ' + e.message + '\n' + e.stack)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); }); await p.goto(url + q); return p; };
const a = await mk({ width: 1280, height: 720 }, '?attract=1&seed=show');
const r = await mk({ width: 1280, height: 720 }, '?attract=1&seed=gate&speed=8');
const tt = await mk({ width: 1280, height: 720 }, '?seed=title'); await tt.waitForTimeout(6000); await tt.screenshot({ path: 'shots/k-title.png' }); await tt.close();
const m = await mk({ width: 390, height: 844 }, '?seed=mob');
await m.waitForTimeout(500); await m.click('#btnStart'); await m.waitForTimeout(400); await m.screenshot({ path: 'shots/k-mobile-help.png' }); await m.click('#btnHelpClose');
await m.waitForTimeout(2500);
const d = await m.evaluate(() => window.__dbg());
if (d.aim) { await m.touchscreen?.tap?.(d.aim[0], d.aim[1]).catch(() => {}); await m.mouse.move(d.aim[0], d.aim[1]); }
await m.waitForTimeout(300); await m.screenshot({ path: 'shots/k-mobile.png' });
await a.waitForTimeout(9000); await a.screenshot({ path: 'shots/k-attract-12s.png' });
for (let i = 0; i < 200; i++) { const s = await r.evaluate(() => window.__arena.getState()); if (s.over) { console.log('result', s); break; } await r.waitForTimeout(300); }
await r.waitForTimeout(400); await r.screenshot({ path: 'shots/k-result.png' });
await a.waitForTimeout(14000); await a.screenshot({ path: 'shots/k-attract-30s.png' });
console.log(errs.length ? errs.join('\n') : 'no errors');
await browser.close(); srv.close();
