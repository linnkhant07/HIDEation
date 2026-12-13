import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

test('creates a room on the default map and joins and leaves in an independent browser context', async ({ browser, page }, info) => {
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  const guest = await other.newPage();
  const errors: string[] = [];
  for (const player of [page, guest]) player.on('pageerror', error => errors.push(error.message));

  try {
    await page.goto('/');
    await page.getByLabel('Guest name').fill('Linn');
    await page.getByRole('button', { name: 'Create private room' }).click();
    const roomCode = page.getByTestId('room-code');
    await expect(roomCode).toHaveText(/^[A-F0-9]{10}$/);
    const code = (await roomCode.textContent())!;

    await guest.goto('/');
    await guest.getByLabel('Guest name').fill('Ark');
    await guest.getByLabel('Room code').fill(code.toLowerCase());
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(guest.getByRole('button', { name: 'Players 2 of 6' })).toBeVisible();
    await guest.getByRole('button', { name: 'Players 2 of 6' }).click();
    await expect(guest.getByRole('list', { name: 'Room players' })).toContainText('Linn');

    await page.bringToFront();
    await page.getByRole('button', { name: 'Diagnostics' }).click();
    await expect(page.getByTestId('server-position')).toHaveText(/^-?\d+\.\d+, -?\d+\.\d+, -?\d+\.\d+$/);
    await expect(page.locator('canvas')).toBeVisible();
    await page.screenshot({ path: info.outputPath('default-map.png') });
    await guest.getByRole('button', { name: 'Leave room' }).click();
    await expect(page.getByRole('button', { name: 'Players 1 of 6' })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test('renders the map fixture without opening a multiplayer connection', async ({ page }, info) => {
  const sockets: string[] = [];
  page.on('websocket', socket => sockets.push(socket.url()));
  await page.goto('/?fixture');
  await expect(page.getByRole('heading', { name: / fixture$/ })).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible();
  await page.screenshot({ path: info.outputPath('map-fixture.png') });
  expect(sockets).toEqual([]);
});

test('plays a practice puzzle and can create an Office Tower match room', async ({ page }, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create private room' }).click();
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  await expect(page.getByTestId('server-position')).toHaveText(/^-?\d+\.\d+, -?\d+\.\d+, -?\d+\.\d+$/);
  // Stations have no buttons any more: the shared prompt offers them, and E or left click starts them.
  const prompt = page.getByTestId('interaction-prompt');
  await page.keyboard.down('KeyD');
  try {
    await expect(prompt).toHaveText('Codeword - Press E / Left Click to Play');
  } finally {
    await page.keyboard.up('KeyD');
  }
  await expect(page.getByRole('button', { name: /Play Codeword/ })).toHaveCount(0);
  await page.keyboard.press('KeyE');
  const puzzle = page.getByRole('dialog', { name: 'Codeword puzzle' });
  await expect(puzzle).toBeVisible();
  await puzzle.getByLabel('Five-letter guess').fill('ZZZZZ');
  await puzzle.getByRole('button', { name: 'Submit' }).click();
  await expect(puzzle.getByLabel('Z absent')).toHaveCount(5);
  await page.screenshot({ path: info.outputPath('practice-codeword.png') });
  await puzzle.getByRole('button', { name: 'Cancel' }).click();
  await expect(puzzle).toHaveCount(0);
  await page.keyboard.down('KeyD');
  try {
    await expect(prompt).toHaveText('Minesweeper - Press E / Left Click to Play');
  } finally {
    await page.keyboard.up('KeyD');
  }
  await leftClick(page);
  const mines = page.getByRole('dialog', { name: 'Minesweeper puzzle' });
  await expect(mines.getByRole('button', { name: /Cell \d+: hidden/ })).toHaveCount(16);
  await mines.getByRole('button', { name: 'Flag mode off' }).click();
  await mines.getByRole('button', { name: 'Cell 1: hidden' }).click();
  await expect(mines.getByRole('button', { name: 'Cell 1: flag' })).toBeVisible();
  await mines.getByRole('button', { name: 'Cancel' }).click();
  await expect(mines).toHaveCount(0);

  // CCTV has no remote button: it is only reachable at a monitor.
  await expect(page.getByRole('button', { name: /CCTV/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Leave room' }).click();

  await page.getByLabel('Room mode').selectOption('office-hunt');
  await page.getByRole('button', { name: 'Create private room' }).click();
  await expect(page.getByRole('heading', { name: 'Office Tower' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start match' })).toBeDisabled();
  await expect(page.getByLabel('Capture mode')).toBeVisible();
});

test('shows host match settings and lets two players start a duel', async ({ browser, page }, info) => {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  const guest = await context.newPage();
  try {
    await page.goto('/');
    await page.getByLabel('Room mode').selectOption('hunt');
    await page.getByRole('button', { name: 'Create private room' }).click();
    const code = (await page.getByTestId('room-code').textContent())!;
    await expect(page.getByRole('button', { name: 'Start match' })).toBeDisabled();
    await guest.goto('/');
    await guest.getByLabel('Room code').fill(code);
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(guest.getByTestId('room-code')).toHaveText(code, { timeout: 4000 });

    await expect(page.getByText('1 hider · 1 seeker', { exact: true })).toBeVisible();
    await expect(guest.getByLabel('Hider speed')).toHaveCount(0);
    await page.bringToFront();
    await page.getByLabel('Hider speed').selectOption('125');
    await expect(page.getByLabel('Hider speed')).toHaveValue('125');

    await page.getByRole('button', { name: 'Diagnostics' }).click();
    const position = page.getByTestId('server-position');
    await expect(position).toHaveText(/^-?\d+\.\d+, -?\d+\.\d+, -?\d+\.\d+$/);
    const startX = Number((await position.textContent())!.split(',')[0]);
    await page.keyboard.down('KeyD');
    try {
      await expect.poll(async () => Number((await position.textContent())!.split(',')[0])).toBeGreaterThan(startX + 0.4);
      await page.screenshot({ path: info.outputPath('walking-and-match-settings.png') });
    } finally {
      await page.keyboard.up('KeyD');
    }
    await page.getByRole('button', { name: 'Start match' }).click();
    await expect(page.getByText('Head start', { exact: true })).toBeVisible();
    await expect(guest.getByText('Head start', { exact: true })).toBeVisible();

    const late = await context.newPage();
    await late.goto('/');
    await late.getByLabel('Room code').fill(code);
    await late.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(late.getByRole('alert')).toHaveText(/room is full or the match has already started/i);
  } finally {
    await context.close();
  }
});

test('uses office lockers in third and first person, switching views without moving the player', async ({ page }, info) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Create private room' }).click();
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  const camera = page.getByRole('button', { name: /^Camera:/ });
  const prompt = page.getByTestId('interaction-prompt');
  const inventory = page.getByRole('complementary', { name: 'Inventory' });

  const { read, walk, openDoor } = controls(page);
  // Take whatever the aimed locker holds and return its name.
  async function takeItem(label: string) {
    await expect(prompt).toHaveText(`${label} - Press E / Left Click to Open`);
    await page.keyboard.press('KeyE');
    await expect(prompt).toHaveText(/^(Cardboard Box|Small Package|Generic Object) - Press E \/ Left Click to Pick Up$/);
    const name = (await prompt.textContent())!.split(' - ')[0];
    // Left click picks up, exactly like E.
    await leftClick(page);
    await expect(page.getByText(`Picked up ${name}`)).toBeVisible();
    await expect(prompt).toHaveText(`${label} - Press E / Left Click to CloseEmpty`);
    return name;
  }
  // Switching views must not move the player. Height may settle by a centimetre on the floor.
  async function expectStill([x, y, z]: number[]) {
    const [nx, ny, nz] = await read();
    expect([nx, nz]).toEqual([x, z]);
    expect(Math.abs(ny - y)).toBeLessThanOrEqual(0.02);
  }
  await expect(camera).toHaveAttribute('data-camera', 'third');
  // From the lobby, through the jail's two doors and Room 102's door, to the front of its locker.
  // The player faces north the whole way, so each door ahead is the target.
  await walk('x', -8);
  await walk('z', 5.4);
  await page.screenshot({ path: info.outputPath('closed-jail-door.png') });
  await openDoor('e');
  await page.screenshot({ path: info.outputPath('open-jail-door.png') });
  await walk('z', -1.6);
  await openDoor('click');
  await walk('z', -4.5);
  await walk('x', -6);
  await openDoor('e');
  await walk('z', -10.3);
  // In third person the center dot sits over the right shoulder, so stand half a step left of the locker.
  await walk('x', -9.55);
  await walk('z', -11.3);

  const first = await takeItem('Room 102 Locker');
  await page.screenshot({ path: info.outputPath('third-person-locker.png') });
  await page.keyboard.press('Tab');
  await expect(inventory.getByRole('listitem')).toContainText(first);
  await page.keyboard.press('Tab');

  // Switch to first person: the player stays put and keeps facing the same locker.
  const before = await read();
  await page.keyboard.press('KeyV');
  await expect(camera).toHaveAttribute('data-camera', 'first');
  await page.waitForTimeout(120);
  await page.screenshot({ path: info.outputPath('switching-view.png') });
  await page.waitForTimeout(500);
  await expectStill(before);
  // First person aims straight ahead from the eyes, so step right to face the locker.
  await walk('x', -9);
  await expect(prompt).toHaveText('Room 102 Locker - Press E / Left Click to CloseEmpty');
  await page.screenshot({ path: info.outputPath('first-person-locker.png') });
  // Left click closes it, E opens it again; the camera does not turn.
  await leftClick(page);
  await expect(prompt).toHaveText('Room 102 Locker - Press E / Left Click to Open');
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyE');
  await expect(prompt).toHaveText('Room 102 Locker - Press E / Left Click to CloseEmpty');

  // Walk to Room 101 in first person, through its door, and take its item.
  await walk('z', -10.3);
  await walk('x', -6);
  await walk('z', -4.5);
  await walk('x', -15);
  await openDoor('click');
  await page.screenshot({ path: info.outputPath('first-person-open-door.png') });
  await walk('z', -10.3);
  await walk('x', -18);
  await walk('z', -11.3);
  await takeItem('Room 101 Locker');
  await page.screenshot({ path: info.outputPath('first-person-pickup.png') });

  // Back to third person with the button: same spot, same target, and both items still in the inventory.
  const there = await read();
  // Release the mouse first, like Escape does: while it is grabbed, moving it to the button would turn the view.
  await page.evaluate(() => document.exitPointerLock());
  await camera.click();
  await expect(camera).toHaveAttribute('data-camera', 'third');
  await page.waitForTimeout(600);
  await expectStill(there);
  await walk('x', -18.55);
  await expect(prompt).toHaveText('Room 101 Locker - Press E / Left Click to CloseEmpty');
  await expect(page.getByRole('button', { name: /^Inventory \(2\)/ })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(inventory.getByRole('listitem').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('third-person-inventory.png') });
  expect(errors).toEqual([]);
});

test('opens the jail CCTV only at its monitor, switches cameras and exits with Escape', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Create private room' }).click();
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  const { read, walk, openDoor, prompt } = controls(page);
  const cctv = page.getByRole('dialog', { name: 'CCTV' });
  const name = page.getByTestId('cctv-camera');
  const count = page.getByTestId('cctv-count');

  // Nowhere near a monitor: no CCTV prompt, no button, E does nothing.
  await read();
  await expect(page.getByText(/Access CCTV/)).toHaveCount(0);
  await page.keyboard.press('KeyE');
  await expect(cctv).toHaveCount(0);

  // Into the jail through its south door, past the bench, to the monitor on the west wall.
  await walk('x', -8);
  await walk('z', 5.4);
  await openDoor('e');
  await walk('z', -1.6);
  await walk('x', -11.3);
  await expect(prompt).toHaveText('Press E / Left Click to Access CCTV');
  await page.screenshot({ path: info.outputPath('cctv-monitor.png') });

  // E opens it on the first camera.
  await page.keyboard.press('KeyE');
  await expect(cctv).toBeVisible();
  await expect(name).toHaveText('Camera 01 · Ground Floor Lobby');
  await expect(count).toHaveText('1 / 4');
  await expect(cctv.getByText('REC')).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('cctv-camera-1.png') });
  // While watching, movement keys do not move the player.
  const watching = await read();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(300);
  expect((await read())[2]).toBeCloseTo(watching[2], 2);

  // WASD turns the camera: the feed changes while the player stays exactly where they are.
  await expect(page.getByTestId('cctv-hint')).toHaveText(/Turn camera/);
  const feed = cctv.locator('.cctv-screen');
  const before = await feed.screenshot();
  await page.keyboard.down('KeyA');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyA');
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('cctv-camera-1-turned.png') });
  expect((await feed.screenshot()).equals(before)).toBe(false);
  expect((await read())[2]).toBeCloseTo(watching[2], 2);
  expect((await read())[0]).toBeCloseTo(watching[0], 2);

  // Buttons and arrow keys switch cameras, wrapping at both ends.
  const labels = ['Ground Floor Lobby', 'Ground Floor Corridor', 'Second Floor Hall', 'Third Floor Aisle'];
  for (let n = 2; n <= 4; n++) {
    await cctv.getByRole('button', { name: /Next camera/ }).click();
    await expect(name).toHaveText(`Camera 0${n} · ${labels[n - 1]}`);
    await expect(count).toHaveText(`${n} / 4`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: info.outputPath(`cctv-camera-${n}.png`) });
  }
  await page.keyboard.press('ArrowRight');
  await expect(count).toHaveText('1 / 4');
  await page.keyboard.press('ArrowLeft');
  await expect(count).toHaveText('4 / 4');
  await cctv.getByRole('button', { name: /Previous camera/ }).click();
  await expect(count).toHaveText('3 / 4');

  // Escape exits back to the game. Right click does nothing; left click opens it again, starting from camera 1.
  // The Exit button closes it.
  await page.keyboard.press('Escape');
  await expect(cctv).toHaveCount(0);
  await expect(prompt).toHaveText('Press E / Left Click to Access CCTV');
  const box = (await page.locator('canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await page.waitForTimeout(300);
  await expect(cctv).toHaveCount(0);
  await leftClick(page);
  await expect(cctv).toBeVisible();
  await expect(count).toHaveText('1 / 4');
  await cctv.getByRole('button', { name: /Exit CCTV/ }).click();
  await expect(cctv).toHaveCount(0);

  // Walking away removes the prompt.
  await walk('x', -8);
  await expect(page.getByText(/Access CCTV/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('calls an elevator, rides it to floor 2 with the in-car panel, and steps out', async ({ page }, info) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Create private room' }).click();
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  const { read, walk, prompt } = controls(page);

  // From the spawn row to the elevator lobby in the north-east corner, keeping west of the east stairs.
  await walk('x', 14.6);
  await walk('z', -9.8);
  await walk('x', 15.6);
  await expect(prompt).toHaveText('Left Elevator - Press E / Left Click to Call');
  await page.screenshot({ path: info.outputPath('elevator-lobby.png') });
  // The car is already on floor 1, so the call opens its doors. Then walk in.
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(1600);
  await page.screenshot({ path: info.outputPath('elevator-open.png') });
  await walk('z', -13.3);
  await expect(prompt).toHaveText('Press E / Left Click to Use Elevator Panel');
  await page.keyboard.press('KeyE');
  const panel = page.getByRole('dialog', { name: 'Left Elevator panel' });
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('elevator-display')).toHaveText('1');
  await page.screenshot({ path: info.outputPath('elevator-panel.png') });
  // Choose floor 2: the button lights up and the car travels, showing its direction, then arrives.
  await panel.getByRole('button', { name: 'Floor 2' }).click();
  await expect(panel.getByRole('button', { name: 'Floor 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('elevator-display')).toHaveText(/▲/, { timeout: 8000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('elevator-riding.png') });
  await expect(page.getByTestId('elevator-display')).toHaveText('2', { timeout: 10_000 });
  await expect(panel.getByRole('button', { name: 'Floor 2' })).toHaveAttribute('aria-pressed', 'false');
  expect((await read())[1]).toBeGreaterThan(3.9);
  // Close the panel, wait for the doors, and step out onto floor 2.
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await page.waitForTimeout(1300);
  await walk('z', -10);
  const [, y] = await read();
  expect(y).toBeGreaterThan(3.9);
  expect(y).toBeLessThan(4.2);
  await page.screenshot({ path: info.outputPath('elevator-floor-2.png') });
  expect(errors).toEqual([]);
});

// Walking and clicking in a practice room. Needs the Diagnostics panel open for the server position.
function controls(page: Page) {
  const position = page.getByTestId('server-position');
  const prompt = page.getByTestId('interaction-prompt');
  const read = async () => {
    await expect(position).toHaveText(/^-?\d+\.\d+, -?\d+\.\d+, -?\d+\.\d+$/);
    return (await position.textContent())!.split(',').map(Number);
  };
  // Walk along one axis in timed steps, checking the server position after each, until within 10 cm of the goal.
  // Short steps sneak for precision. Timing is open-loop because the on-screen position lags behind.
  async function walk(axis: 'x' | 'z', goal: number) {
    const index = axis === 'x' ? 0 : 2;
    for (let step = 0; step < 8; step++) {
      const gap = goal - (await read())[index];
      if (Math.abs(gap) < 0.1) return;
      const key = axis === 'x' ? (gap > 0 ? 'KeyD' : 'KeyA') : (gap > 0 ? 'KeyS' : 'KeyW');
      const sneak = Math.abs(gap) < 1.5;
      const seconds = sneak ? Math.abs(gap) / 1.75 : (Math.abs(gap) - 0.6) / 4.2;
      if (sneak) await page.keyboard.down('KeyC');
      await page.keyboard.down(key);
      await page.waitForTimeout(seconds * 1000);
      await page.keyboard.up(key);
      await page.keyboard.up('KeyC');
      await page.waitForTimeout(450);
    }
    throw new Error(`Could not reach ${axis} = ${goal}; stopped at ${(await read()).join(', ')}`);
  }
  // Facing a closed door: open it with E or left click and wait for the swing to finish.
  async function openDoor(input: 'e' | 'click') {
    await expect(prompt).toHaveText('Press E / Left Click to Open Door');
    if (input === 'e') await page.keyboard.press('KeyE');
    else await leftClick(page);
    await expect(prompt).toHaveText('Press E / Left Click to Close Door');
    await page.waitForTimeout(1100);
  }

  return { read, walk, openDoor, prompt };
}

// Uses the prompt with the left mouse button. While the mouse is free, the game's first click only grabs it for
// looking around, so grab it first (and check that grabbing used nothing) when needed.
async function leftClick(page: Page) {
  const box = (await page.locator('canvas').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  if (!await page.evaluate(() => document.pointerLockElement !== null)) {
    const prompt = await page.getByTestId('interaction-prompt').textContent().catch(() => null);
    await page.mouse.click(x, y);
    await page.waitForTimeout(250);
    expect(await page.getByTestId('interaction-prompt').textContent().catch(() => null)).toBe(prompt);
  }
  await page.mouse.click(x, y);
}
