import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LOOK_PITCH, OFFICE_MAP } from '@hop/shared';
import type { Vec3 } from '@hop/shared';
import { firstPersonPose } from '../packages/client/src/camera.js';

// Walking and clicking in a practice room. Needs the Diagnostics panel open for the server position.
export function controls(page: Page) {
  const position = page.getByTestId('server-position');
  const angles = page.getByTestId('view-angles');
  const prompt = page.getByTestId('interaction-prompt');
  // The action itself (the big line) and the detail under it.
  const title = prompt.locator('strong');
  const hint = prompt.locator('span');
  const read = async () => {
    await expect(position).toHaveText(/^-?\d+\.\d+, -?\d+\.\d+, -?\d+\.\d+$/);
    return (await position.textContent())!.split(',').map(Number);
  };
  const nextFrame = () => page.evaluate(() => new Promise<number>(resolve => { requestAnimationFrame(resolve); }));
  // Holds keys down for `seconds` of the game's own time. The game reads the keys once a frame and moves the player at most
  // a tenth of a second for each. With two players drawn in software, at 2 frames a second, a short press timed by the
  // clock can fall between frames and do nothing, and one let go from here can last a frame too long. So the page itself
  // presses and lets go, on the exact frames.
  const hold = (keys: readonly string[], seconds: number) => page.evaluate(([codes, goal]) => new Promise<void>(resolve => {
    const send = (type: 'keydown' | 'keyup') => {
      for (const code of codes) window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
    };
    let [last, played] = [0, 0];
    const frame = (now: number) => {
      if (!last) send('keydown');
      else {
        const step = Math.min((now - last) / 1000, 0.1);
        played += step;
        if (played >= goal - step / 2) {
          send('keyup');
          resolve();
          return;
        }
      }
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }), [keys, seconds] as const);
  // Where the player has come to a stop. The readout trails behind the player, by half a second or more when frames are
  // slow, so a single reading taken after a walk can still be of somewhere along the way.
  const settled = async () => {
    let last = await read();
    for (let wait = 0; wait < 20; wait++) {
      await page.waitForTimeout(200);
      await nextFrame();
      const now = await read();
      if (now.every((value, axis) => value === last[axis])) return now;
      last = now;
    }
    return last;
  };
  const view = async () => {
    await expect(angles).toHaveText(/^-?\d+\.\d+, -?\d+\.\d+$/);
    return (await angles.textContent())!.split(',').map(Number) as [number, number];
  };
  // Turns the view to an exact yaw and pitch with mouse movements, like a player moving the mouse.
  async function turnTo(yawGoal: number, pitchGoal: number) {
    pitchGoal = Math.min(LOOK_PITCH, Math.max(-LOOK_PITCH, pitchGoal));
    for (let attempt = 0; attempt < 6; attempt++) {
      const [yaw, pitch] = await view();
      const turn = Math.atan2(Math.sin(yaw - yawGoal), Math.cos(yaw - yawGoal));
      if (Math.abs(turn) < 0.003 && Math.abs(pitchGoal - pitch) < 0.003) return;
      await look(page, turn / 0.0032, (pitchGoal - pitch) / 0.0025);
      // Wait for the readout to show the turn before correcting again: turning on a stale reading overshoots. Stay
      // quick, because an elevator's doors close after 3 seconds.
      for (let wait = 0; wait < 10; wait++) {
        await page.waitForTimeout(60);
        const [nowYaw, nowPitch] = await view();
        if (nowYaw !== yaw || nowPitch !== pitch) break;
      }
    }
  }
  // Points the center dot at a point in the world, from where the player stands.
  async function aimAt(target: Vec3) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const [x, y, z] = await read();
      const [yaw0, pitch0] = await view();
      let [yaw, pitch] = [yaw0, pitch0];
      // The camera's center ray runs from its eye toward its look target; turn until that ray passes the point.
      for (let i = 0; i < 80; i++) {
        const feet = { x, y, z };
        const pose = firstPersonPose(feet, yaw, pitch);
        const want = { x: target.x - pose.eye.x, y: target.y - pose.eye.y, z: target.z - pose.eye.z };
        const have = { x: pose.target.x - pose.eye.x, y: pose.target.y - pose.eye.y, z: pose.target.z - pose.eye.z };
        const heading = (v: Vec3) => Math.atan2(-v.x, -v.z);
        const rise = (v: Vec3) => Math.atan2(v.y, Math.hypot(v.x, v.z));
        // Half steps: the eye swings round a little as the view turns, so full steps can overshoot.
        yaw += 0.5 * Math.atan2(Math.sin(heading(want) - heading(have)), Math.cos(heading(want) - heading(have)));
        pitch -= 0.5 * (rise(want) - rise(have));
      }
      await turnTo(yaw, pitch);
      const [nowYaw, nowPitch] = await view();
      // Aimed from somewhere the player has since moved on from: aim again.
      const now = await read();
      const moved = Math.hypot(now[0] - x, now[1] - y, now[2] - z) > 0.02;
      if (!moved && Math.abs(nowYaw - yaw) < 0.005 && Math.abs(nowPitch - pitch) < 0.005) return;
    }
  }
  // Walk along one axis in timed steps, checking where the player stops after each, until within 10 cm of the goal.
  // Short steps sneak for precision. Timing is open-loop because the on-screen position lags behind.
  // The keys are chosen for facing north, so the view turns back north first if it was turned to aim.
  async function walk(axis: 'x' | 'z', goal: number) {
    const [yaw, pitch] = await view();
    if (Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw))) > 0.003) await turnTo(0, pitch);
    const index = axis === 'x' ? 0 : 2;
    for (let step = 0; step < 12; step++) {
      const gap = goal - (await settled())[index];
      if (Math.abs(gap) < 0.1) return;
      const key = axis === 'x' ? (gap > 0 ? 'KeyD' : 'KeyA') : (gap > 0 ? 'KeyS' : 'KeyW');
      const sneak = Math.abs(gap) < 1.5;
      const seconds = sneak ? Math.abs(gap) / 1.75 : (Math.abs(gap) - 0.6) / 4.2;
      await hold(sneak ? ['KeyC', key] : [key], seconds);
      await page.waitForTimeout(300);
    }
    // The last step may still be settling: give the position a moment to arrive before giving up.
    for (let wait = 0; wait < 5; wait++) {
      if (Math.abs(goal - (await read())[index]) < 0.1) return;
      await page.waitForTimeout(300);
    }
    throw new Error(`Could not reach ${axis} = ${goal}; stopped at ${(await read()).join(', ')}`);
  }
  // At a closed door to the north: look at it, open it with E or left click and wait for the swing to finish.
  async function openDoor(input: 'e' | 'click') {
    const [x, , z] = await read();
    const ahead = OFFICE_MAP.doors!.filter(door => door.center.z < z)
      .sort((a, b) => Math.hypot(a.center.x - x, a.center.z - z) - Math.hypot(b.center.x - x, b.center.z - z))[0];
    // Stand a step back, as a player does, clear of its swing.
    if (z - ahead.center.z < 1.2) await walk('z', ahead.center.z + 1.4);
    await aimAt(ahead.center);
    await expect(title).toHaveText('Open Door');
    if (input === 'e') await page.keyboard.press('KeyE');
    else await leftClick(page);
    // The door swings away from the dot: it now offers Close Door, or nothing if the dot looks through the doorway.
    await expect.poll(() => promptText(page)).not.toBe('Open Door');
    await page.waitForTimeout(1100);
  }

  return { read, view, walk, turnTo, aimAt, openDoor, prompt, title, hint };
}

// Holds a key down until `done` (or 4 seconds), like walking somewhere in one go.
export async function holdUntil(page: Page, key: string, done: () => Promise<boolean>) {
  await page.keyboard.down(key);
  try {
    for (let i = 0; i < 40 && !await done(); i++) await page.waitForTimeout(100);
  } finally {
    await page.keyboard.up(key);
  }
  await page.waitForTimeout(400);
}
export const at = ([x, y, z]: number[]): Vec3 => ({ x, y, z });

// Moves the mouse while it is grabbed by the game, which turns the view (x turns, y looks up and down).
export async function look(page: Page, dx: number, dy: number) {
  await grab(page);
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 40));
  await page.evaluate(([sx, sy, n]) => {
    for (let i = 0; i < n; i++) window.dispatchEvent(new PointerEvent('pointermove', { movementX: sx, movementY: sy }));
  }, [dx / steps, dy / steps, steps]);
}

// The prompt's text now, or null when there is none (without waiting for one to appear).
export async function promptText(page: Page) {
  const prompt = page.getByTestId('interaction-prompt');
  return await prompt.count() ? await prompt.textContent() : null;
}

// Grabs the mouse for looking around, as the first click into the game does. That click never uses anything.
export async function grab(page: Page) {
  if (await page.evaluate(() => document.pointerLockElement !== null)) return;
  const box = (await page.locator('canvas').boundingBox())!;
  const before = await promptText(page);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
  expect(await promptText(page)).toBe(before);
}

// Uses the prompt with the left mouse button. While the mouse is free, the game's first click only grabs it for
// looking around, so grab it first (and check that grabbing used nothing) when needed.
export async function leftClick(page: Page) {
  const box = (await page.locator('canvas').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  if (!await page.evaluate(() => document.pointerLockElement !== null)) {
    const prompt = await promptText(page);
    await page.mouse.click(x, y);
    await page.waitForTimeout(250);
    expect(await promptText(page)).toBe(prompt);
  }
  await page.mouse.click(x, y);
}
