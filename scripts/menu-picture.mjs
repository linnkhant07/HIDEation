// Saves the maps' pictures for the menu's map screen: `pnpm menu-picture` draws the tower with the city round it, and the
// Test Map. It starts its own Vite server for the drawing page, packages/client/menu-picture.html.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = 5198;
const PICTURES = { '': 'menu-tower.jpg', '?test': 'menu-test.jpg' };
const vite = spawn('pnpm', ['--filter', '@hop/client', 'exec', 'vite', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { cwd: root, stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-vite.pid); } catch { /* already gone */ } };
try {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  for (const [query, name] of Object.entries(PICTURES)) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (let tries = 0; ; tries++) {
      try {
        await page.goto(`http://127.0.0.1:${port}/menu-picture.html${query}`);
        break;
      } catch (error) {
        if (tries > 60) throw error;
        await new Promise(done => setTimeout(done, 500));
      }
    }
    await page.waitForSelector('body[data-ready]', { state: 'attached', timeout: 180_000 });
    if (errors.length) throw new Error(errors.join('\n'));
    const out = `${root}packages/client/public/${name}`;
    await page.screenshot({ path: out, type: 'jpeg', quality: 82 });
    await page.close();
    console.log(`Saved ${out}`);
  }
  await browser.close();
} finally {
  stop();
}
