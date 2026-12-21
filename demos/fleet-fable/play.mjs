// Dev-only smoke test: plays a whole battle as the human through the real UI.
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
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message + '\n' + e.stack));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
await page.goto(url + '?seed=' + (process.argv[2] || 'play') + '&speed=10');
await page.waitForTimeout(600);
await page.click('[data-fac="' + (process.argv[3] || '0') + '"]');
await page.click('#btnStart');
await page.waitForTimeout(300);
await page.click('#btnHelpClose');
let acts = 0, fires = 0, last = '';
const t0 = Date.now();
while (Date.now() - t0 < 100000) {
  const d = await page.evaluate(() => window.__dbg());
  if (d.screen !== 'battle') break;
  if (d.busy) { await page.waitForTimeout(60); continue; }
  if (d.phase === 'select' && d.sel != null) {
    if (acts % 4 === 1) await page.keyboard.press('3');
    if (acts % 4 === 2) await page.keyboard.press('2');
    if (acts % 5 === 4) await page.keyboard.press('4');
    const d2 = await page.evaluate(() => window.__dbg());
    await page.mouse.move(d2.aim[0], d2.aim[1]);
    await page.mouse.click(d2.aim[0], d2.aim[1]);
    acts++;
    await page.waitForTimeout(40);
  } else if (d.phase === 'fire') {
    if (d.target) { await page.mouse.move(d.target[0], d.target[1]); await page.waitForTimeout(30); if (fires === 3) await page.screenshot({ path: 'shots/p-fire.png' }); await page.mouse.click(d.target[0], d.target[1]); fires++; }
    else { await page.keyboard.press('t'); await page.waitForTimeout(40); const e = await page.evaluate(() => window.__dbg()); if (e.phase === 'fire' && !e.busy && !e.target) { await page.keyboard.press('b'); await page.waitForTimeout(30); const tb = await page.evaluate(() => window.__dbg()); if (tb.bomber && tb.foe) { await page.mouse.click(tb.foe[0], tb.foe[1]); await page.waitForTimeout(60); } await page.keyboard.press(' '); } }
    await page.waitForTimeout(40);
  } else await page.waitForTimeout(60);
  last = JSON.stringify(d);
}
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/p-end.png' });
console.log('state', await page.evaluate(() => window.__arena.getState()), 'activations', acts, 'volleys', fires, 'last', last);
if ((await page.evaluate(() => window.__arena.getState())).over) { await page.click('#btnRematch'); await page.waitForTimeout(800); console.log('after rematch', await page.evaluate(() => window.__arena.getState())); }
console.log(errs.length ? errs.join('\n') : 'no errors');
await browser.close(); srv.close();
