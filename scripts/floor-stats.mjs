// Measures one Office Building floor: `pnpm floor-stats [floor] [out-dir]`.
// 1. The real game, through the server: time from pressing "Practice" on the map screen until the loading screen clears, then Client
//    FPS from Diagnostics and draw calls and triangles per frame at the spawn (the jail, floor 1).
// 2. Fixed views of the floor's rooms (packages/client/floor-stats.html): draw calls and triangles per frame and a picture
//    of each, with everything shut, then with every drawer and cabinet door open.
// Draw calls and triangles are counted on the WebGL context itself. Runs on software rendering (SwiftShader), so the
// numbers are for comparing before and after on the same machine, not what a player's GPU gets.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const floor = Number(process.argv[2] ?? 1);
const out = process.argv[3] ?? `${root}test-results/floor-stats-${floor}`;
mkdirSync(out, { recursive: true });
const [gamePort, vitePort] = [4874, 5199];

// Counts draw calls and triangles per animation frame.
const counter = () => {
  const frames = [];
  let calls = 0, triangles = 0;
  const tri = (mode, count, instances = 1) => { if (mode === 4) triangles += count / 3 * instances; };
  for (const proto of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
    const wrap = (name, f) => { const old = proto[name]; if (old) proto[name] = function (...a) { calls++; f(a); return old.apply(this, a); }; };
    wrap('drawElements', a => tri(a[0], a[1]));
    wrap('drawArrays', a => tri(a[0], a[2]));
    wrap('drawElementsInstanced', a => tri(a[0], a[1], a[4]));
    wrap('drawArraysInstanced', a => tri(a[0], a[2], a[3]));
  }
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = cb => raf(t => { if (calls) frames.push([calls, triangles]); calls = 0; triangles = 0; cb(t); });
  window.hopFrames = frames;
};
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
async function frameStats(page, settle = 1500) {
  await page.evaluate(() => { window.hopFrames.length = 0; });
  await page.waitForTimeout(settle);
  const frames = await page.evaluate(() => window.hopFrames.slice());
  return { drawCalls: median(frames.map(f => f[0])), triangles: Math.round(median(frames.map(f => f[1]))), frames: frames.length };
}

const children = [];
const start = (cmd, args, env = {}) => children.push(spawn(cmd, args, { cwd: root, stdio: 'ignore', detached: true, env: { ...process.env, ...env } }));
const stop = () => { for (const child of children) try { process.kill(-child.pid); } catch { /* gone */ } };
const ready = async (page, url) => { for (let i = 0; ; i++) try { await page.goto(url); return; } catch (e) { if (i > 120) throw e; await new Promise(r => setTimeout(r, 500)); } };
const result = { floor, when: new Date().toISOString() };
try {
  start('pnpm', ['start'], { PORT: String(gamePort), HOST: '127.0.0.1' });
  start('pnpm', ['--filter', '@hop/client', 'exec', 'vite', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort']);
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

  // 1. The real game.
  const game = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await game.addInitScript(counter);
  const errors = [];
  game.on('pageerror', e => errors.push(e.message));
  await ready(game, `http://127.0.0.1:${gamePort}/`);
  await game.getByLabel('Player Name').fill('Stats');
  await game.getByRole('button', { name: 'Practice' }).click();
  const clicked = Date.now();
  await game.getByRole('button', { name: 'Practice' }).click();
  await game.locator('.loading-screen.done').waitFor({ state: 'attached', timeout: 120_000 });
  result.loadSeconds = (Date.now() - clicked) / 1000;
  await game.getByRole('button', { name: 'Diagnostics' }).click();
  await game.waitForTimeout(4000);
  result.spawn = await frameStats(game, 3000);
  const fps = [];
  for (let i = 0; i < 5; i++) { await game.waitForTimeout(1000); fps.push(Number(await game.locator('.diagnostics dd').nth(4).textContent())); }
  result.clientFps = median(fps);
  const rtt = [];
  for (let i = 0; i < 5; i++) { await game.waitForTimeout(1600); rtt.push(Number((await game.locator('.diagnostics dd').nth(3).textContent()).replace(/\D/g, ''))); }
  result.rttMs = median(rtt);
  await game.screenshot({ path: `${out}/game-spawn.png` });
  if (errors.length) result.gameErrors = errors;

  // 2. Fixed views of the floor's rooms.
  for (const open of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript(counter);
    const viewErrors = [];
    page.on('pageerror', e => viewErrors.push(e.message));
    await ready(page, `http://127.0.0.1:${vitePort}/floor-stats.html?floor=${floor}${open ? '&open=1' : ''}`);
    await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 180_000 });
    const views = await page.evaluate(() => window.hopViews);
    const list = [];
    for (const [i, id] of views.entries()) {
      await page.evaluate(n => window.hopView(n), i);
      await page.waitForTimeout(600);
      list.push({ id, ...(await frameStats(page, 1200)) });
      await page.screenshot({ path: `${out}/${id}${open ? '-open' : ''}.png` });
    }
    result[open ? 'viewsOpen' : 'views'] = list;
    if (viewErrors.length) result[open ? 'viewErrorsOpen' : 'viewErrors'] = viewErrors;
    await page.close();
  }
  await browser.close();
} finally { stop(); }
writeFileSync(`${out}/stats.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
