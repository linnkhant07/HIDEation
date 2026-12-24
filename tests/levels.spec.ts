import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { TOWER_MAP, deskHidingSpot, storageReach } from '@hop/shared';
import type { StorageSpec, Vec3 } from '@hop/shared';
import { controls, leftClick } from './controls.js';
import { joinRoom, makeRoom, practiceCode } from './menu.js';

// Furniture on the upper levels of the Office Building, in the real game with two players, who start beside it: the way
// up there is covered by the elevator test. `piece` is something only that level has, `desk` a desk with a drawer.
const LEVELS = [
  { level: 2, piece: 'Filing Room Filing Cabinet', desk: 'Cubicle Hall Desk' },
  { level: 3, piece: 'Law Library Bookcase', desk: 'Law Library Desk' },
  { level: 4, piece: 'Server Hall Server Rack', desk: 'Development Office Desk' },
  { level: 5, piece: 'Games Room Arcade', desk: 'Workshop Desk' },
  { level: 6, piece: 'Comms Cabinet', desk: 'Workbench' },
];

const levelOf = (y: number) => Math.floor((y + 0.5) / 4) + 1;
const free = (p: Pick<Vec3, 'x' | 'z'>, floor: number) => !TOWER_MAP.solids.some(({ center, size }) =>
  Math.abs(center.x - p.x) < size.x / 2 + 0.36 && Math.abs(center.z - p.z) < size.z / 2 + 0.36 &&
  center.y + size.y / 2 > floor + 0.05 && center.y - size.y / 2 < floor + 1.8);
// Two places to stand side by side in front of it, both able to look into it: not behind a door that stands open.
function standing(spec: StorageSpec, floor: number) {
  const spots = [1.05, 1.25, 0.9].flatMap(out => [0, 0.75, -0.75, 0.6, -0.6].map(along => ({
    x: spec.front.x + spec.facing.x * out + Math.abs(spec.facing.z) * along, z: spec.front.z + spec.facing.z * out + Math.abs(spec.facing.x) * along,
  }))).filter(p => free(p, floor) && (spec.kind === 'drawer' ||
    spec.hinge * ((p.x - spec.front.x) * spec.facing.z - (p.z - spec.front.z) * spec.facing.x) < 0.1));
  const second = spots.find(p => Math.hypot(p.x - spots[0].x, p.z - spots[0].z) > 0.7);
  return second ? [spots[0], second] : undefined;
}

let server: ChildProcess | undefined;
test.afterEach(() => { server?.kill(); server = undefined; });

// Both players in one practice room, standing at the drawer or door.
async function meet(page: Page, guest: Page, spec: StorageSpec, level: number, port: number) {
  const spots = standing(spec, (level - 1) * 4)!;
  server = spawn('node', ['scripts/level-server.mjs'], {
    env: { ...process.env, PORT: String(port), HOP_LEVEL: String(level), HOP_SPAWNS: spots.map(({ x, z }) => `${x + 30},${z + 20}`).join(';') },
  });
  const url = `http://127.0.0.1:${port}/`;
  await expect.poll(() => fetch(`${url}healthz`).then(reply => reply.ok, () => false), { timeout: 30_000 }).toBe(true);
  await page.goto(url);
  await makeRoom(page, { map: 'Office Building' });
  await expect(page.locator('.loading-screen')).toBeHidden({ timeout: 60_000 });
  const code = await practiceCode(page);
  await guest.goto(url);
  await joinRoom(guest, code);
  await expect(guest.locator('.loading-screen')).toBeHidden({ timeout: 60_000 });
  for (const player of [page, guest]) await player.getByRole('button', { name: 'Diagnostics' }).click();
}

for (const { level, piece, desk } of LEVELS) for (const [what, name] of [['furniture', piece], ['desk', desk]] as const) {
  test(`level ${level} ${what}: both players see a ${name} open with the same item, and gone once taken`, async ({ browser, page }, info) => {
    test.setTimeout(240_000);
    const spec = TOWER_MAP.storage!.find(entry => levelOf(entry.front.y) === level && entry.label.startsWith(name) && !!entry.desk === (what === 'desk') &&
      entry.front.y - (level - 1) * 4 > 0.3 && standing(entry, (level - 1) * 4));
    if (!spec) throw new Error(`Nowhere to stand at a ${name} on level ${level}`);
    const errors: string[] = [];
    const other = await browser.newContext();
    const guest = await other.newPage();
    for (const player of [page, guest]) {
      await player.setViewportSize({ width: 760, height: 480 });
      player.on('pageerror', error => errors.push(error.message));
    }
    try {
      await meet(page, guest, spec, level, 4880 + level);
      const [host, seeker] = [controls(page), controls(guest)];
      const [open, close] = spec.kind === 'drawer' ? ['Open Drawer', 'Close Drawer'] : [`Open ${spec.noun ?? 'Cabinet'}`, `Close ${spec.noun ?? 'Cabinet'}`];
      const inside = storageReach(spec);

      // One opens it, and both are offered the same item.
      await guest.bringToFront();
      await seeker.aimAt(inside);
      await expect(seeker.title).toHaveText(open);
      await page.bringToFront();
      await host.aimAt(inside);
      await expect(host.title).toHaveText(open);
      await expect(host.hint).toHaveText(spec.label);
      await page.keyboard.press('KeyE');
      await expect(host.title).not.toHaveText(open);
      // Aim where the item lies, which a drawer has now brought out with it.
      const lying = { x: spec.rest.x + spec.facing.x * spec.travel, y: spec.rest.y + 0.02, z: spec.rest.z + spec.facing.z * spec.travel };
      await host.aimAt(lying);
      await expect(host.title).toHaveText('Pick Up');
      const item = (await host.hint.textContent())!;
      if (spec.desk) expect(item).toBe('Envelope');
      await page.screenshot({ path: info.outputPath('open-host.png') });
      await guest.bringToFront();
      await seeker.aimAt(lying);
      await expect(seeker.title).toHaveText('Pick Up');
      await expect(seeker.hint).toHaveText(item);
      await guest.screenshot({ path: info.outputPath('open-guest.png') });

      // The guest takes it with a left click: it is gone for both, and they still see it standing open.
      await leftClick(guest);
      await expect(guest.getByRole('button', { name: /^Inventory \(1\)/ })).toBeVisible();
      // Its front, where it stands now: a drawer's has come out with it. A door is out of the way, so look inside.
      const front = { x: spec.front.x + spec.facing.x * spec.travel, y: spec.front.y, z: spec.front.z + spec.facing.z * spec.travel };
      for (const [player, view] of [[seeker, guest], [host, page]] as const) {
        await view.bringToFront();
        await player.aimAt(front);
        await expect(player.title).toHaveText(close);
        await expect(player.hint).toHaveText(`${spec.label} · Empty`);
      }

      if (spec.desk) {
        // With its drawer open, H hides the host under the desk and brings them out again.
        const under = TOWER_MAP.desks!.find(entry => entry.id === spec.desk)!;
        const { x: hx, z: hz } = deskHidingSpot(under).feet;
        const away = async () => { const [x, , z] = await host.read(); return Math.hypot(x - hx, z - hz); };
        await page.bringToFront();
        await expect(page.getByTestId('hide-prompt').locator('strong')).toHaveText('Hide Under Desk');
        await page.keyboard.press('KeyH');
        await expect.poll(away).toBeLessThan(0.05);
        await expect(page.getByTestId('hide-prompt').locator('strong')).toHaveText('Leave Desk');
        await page.waitForTimeout(600);
        await page.screenshot({ path: info.outputPath('under-desk.png') });
        await page.keyboard.press('KeyH');
        await expect.poll(away).toBeGreaterThan(0.4);
      }

      // The guest shuts it, and it is shut for both.
      await guest.bringToFront();
      await guest.keyboard.press('KeyE');
      await seeker.aimAt(inside);
      await expect(seeker.title).toHaveText(open);
      if (!spec.desk) {
        await page.bringToFront();
        await host.aimAt(inside);
        await expect(host.title).toHaveText(open);
      }
      expect(errors).toEqual([]);
    } finally {
      await other.close();
    }
  });
}
