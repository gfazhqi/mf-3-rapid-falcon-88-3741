// Headless smoke test: serves game/, opens it in Chromium, asserts the real
// loop runs with no console errors, no network request off the local origin,
// and that holding thrust actually moves the ship and burns fuel.
// Lives OUTSIDE game/ so it is never part of the shipped source.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { chromium } from 'playwright';

const ROOT = join(process.cwd(), 'game');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.md': 'text/markdown' };

const server = createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]);
  const path = normalize(join(ROOT, rel));
  if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); return res.end('no'); }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
  res.end(readFileSync(path));
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
const external = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:')) external.push(u); });

// Plain load (no ?shot): the real game, no autopilot competing with input.
await page.goto(`${base}/index.html?seed=17`, { waitUntil: 'networkidle' });
await page.waitForFunction('typeof window.__game === "object"', null, { timeout: 8000 });
const before = await page.evaluate(() => ({ x: window.__game.ship.x, y: window.__game.ship.y, fuel: window.__game.ship.fuel }));

await page.keyboard.down('KeyW');
await page.waitForTimeout(900);
await page.keyboard.up('KeyW');
const after = await page.evaluate(() => ({ x: window.__game.ship.x, y: window.__game.ship.y, fuel: window.__game.ship.fuel, t: window.__game.state.t }));

// A screenshot scene must also render and flip its ready flag.
await page.goto(`${base}/index.html?seed=17&shot=play`, { waitUntil: 'networkidle' });
await page.waitForFunction('window.__shotReady === true', null, { timeout: 8000 });

await browser.close();
server.close();

const moved = Math.hypot(after.x - before.x, after.y - before.y);
const burned = before.fuel - after.fuel;
console.log('console errors:', errors.length, errors.slice(0, 3));
console.log('external requests:', external.length, external.slice(0, 3));
console.log(`moved ${moved.toFixed(1)}px, fuel burned ${burned.toFixed(1)}, loop time ${after.t.toFixed(2)}s`);
const ok = errors.length === 0 && external.length === 0 && moved > 10 && burned > 1;
console.log(ok ? 'SMOKE OK' : 'SMOKE FAIL');
process.exit(ok ? 0 : 1);
