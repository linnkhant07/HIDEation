// Measures one level of the Office Building: `pnpm floor-stats <game|shut|open> <floor> [out-dir]` (6 is the rooftop).
// game: the real game, through the server, starting on that level: time from pressing "Practice" on the map screen until
//       the loading screen clears, draw calls and triangles per frame there, Client FPS from Diagnostics, and frames per
//       second counted in the page, in a small window. Diagnostics never shows less than 10, so only the counted number
//       can show a slowdown on software rendering.
// shut, open: fixed views of the level's rooms (packages/client/floor-stats.html): draw calls and triangles per frame and a
//       picture of each, with everything shut, or with every other drawer and door open. VIEWS=a,b picks some of them.
// Draw calls and triangles are counted on the WebGL context itself. Runs on software rendering (SwiftShader), so the
// numbers are for comparing before and after on the same machine, not what a player's GPU gets. Measure speed with
// nothing else running.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const [mode = 'game', level = '1', target] = process.argv.slice(2);
const floor = Number(level);
const out = target ?? `${root}test-results/floor-stats-${floor}`;
mkdirSync(out, { recursive: true });
const [gamePort, vitePort] = [4874, 5190 + floor + (mode === 'open' ? 10 : 0)];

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
const ready = async (page, url) => { for (let i = 0; ; i++) try { await page.goto(url); return; } catch (e) { if (i > 120) throw e; await new Promise(r => setTimeout(r, 250)); } };
const save = (name, value) => writeFileSync(`${out}/${name}.json`, JSON.stringify(value, null, 1));
try {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  if (mode === 'game') {
    start('node', ['scripts/level-server.mjs'], { PORT: String(gamePort), HOP_LEVEL: String(floor) });
    const r = { floor };
    const game = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await game.addInitScript(counter);
    const errors = []; game.on('pageerror', e => errors.push(e.message));
    await ready(game, `http://127.0.0.1:${gamePort}/`);
    await game.getByLabel('Player Name').fill('Stats');
    await game.getByRole('button', { name: 'Practice' }).click();
    const clicked = Date.now();
    await game.getByRole('button', { name: 'Practice' }).click();
    await game.locator('.loading-screen.done').waitFor({ state: 'attached', timeout: 120000 });
    r.loadSeconds = (Date.now() - clicked) / 1000;
    await game.getByRole('button', { name: 'Diagnostics' }).click();
    await game.waitForTimeout(3000);
    r.spawn = await frameStats(game, 2000);
    const fps = [];
    for (let i = 0; i < 2; i++) { await game.waitForTimeout(1000); fps.push(Number(await game.locator('.diagnostics dd').nth(4).textContent())); }
    r.fps = fps; r.clientFps = median(fps); r.errors = errors;
    await game.screenshot({ path: `${out}/game-spawn.png` });
    // Counted in a small window, so that drawing the world is the work, not filling the screen.
    await game.setViewportSize({ width: 480, height: 300 });
    await game.waitForTimeout(1500);
    r.fpsReal = await game.evaluate(() => new Promise(done => { const t = []; const f = now => { t.push(now); now - t[0] < 8000 ? requestAnimationFrame(f) : done(Math.round((t.length - 1) / (now - t[0]) * 10000) / 10); }; requestAnimationFrame(f); }));
    r.fpsShown = Number(await game.locator('.diagnostics dd').nth(4).textContent());
    save('game', r); console.log(JSON.stringify(r));
  } else {
    start('pnpm', ['--filter', '@hop/client', 'exec', 'vite', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort']);
    const base = `http://127.0.0.1:${vitePort}/floor-stats.html?floor=${floor}${mode === 'open' ? '&open=1' : ''}`;
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    await page.addInitScript(counter);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await ready(page, base);
    await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 180000 });
    const only = process.env.VIEWS?.split(',');
    const list = [];
    for (const [i, id] of (await page.evaluate(() => window.hopViews)).entries()) {
      if (only && !only.includes(id)) continue;
      // Let the new view settle for two frames, then count the third.
      await page.evaluate(n => { window.hopView(n); window.hopFrames.length = 0; }, i);
      await page.waitForFunction(() => window.hopFrames.length >= 4, undefined, { timeout: 60000 });
      const f = await page.evaluate(() => window.hopFrames[window.hopFrames.length - 1]);
      list.push({ id, drawCalls: f[0], triangles: Math.round(f[1]) });
      await page.screenshot({ path: `${out}/${id}${mode === 'open' ? '-open' : ''}.png` });
    }
    save(mode, list); console.log(floor, mode, JSON.stringify(list), errors.join('; '));
  }
  await browser.close();
} finally { stop(); }
