import { expect, test } from '@playwright/test';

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
  await page.keyboard.down('KeyD');
  try {
    await expect(page.getByRole('button', { name: 'Play Codeword' })).toBeVisible();
  } finally {
    await page.keyboard.up('KeyD');
  }
  await page.getByRole('button', { name: 'Play Codeword' }).click();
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
    await expect(page.getByRole('button', { name: 'Play Minesweeper' })).toBeVisible();
  } finally {
    await page.keyboard.up('KeyD');
  }
  await page.getByRole('button', { name: 'Play Minesweeper' }).click();
  const mines = page.getByRole('dialog', { name: 'Minesweeper puzzle' });
  await expect(mines.getByRole('button', { name: /Cell \d+: hidden/ })).toHaveCount(16);
  await mines.getByRole('button', { name: 'Flag mode off' }).click();
  await mines.getByRole('button', { name: 'Cell 1: hidden' }).click();
  await expect(mines.getByRole('button', { name: 'Cell 1: flag' })).toBeVisible();
  await mines.getByRole('button', { name: 'Cancel' }).click();
  await expect(mines).toHaveCount(0);

  await page.getByRole('button', { name: 'CCTV', exact: true }).click();
  await page.getByRole('button', { name: 'Lobby CCTV' }).click();
  await expect(page.getByText('Lobby · Live')).toBeVisible();
  await page.getByRole('button', { name: 'Close CCTV' }).click();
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
  const position = page.getByTestId('server-position');
  await expect(position).toHaveText(/^-?\d+\.\d+, -?\d+\.\d+, -?\d+\.\d+$/);
  const read = async () => (await position.textContent())!.split(',').map(Number);
  const camera = page.getByRole('button', { name: /^Camera:/ });
  const prompt = page.getByTestId('locker-prompt');
  const inventory = page.getByRole('complementary', { name: 'Inventory' });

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
  // Take whatever the aimed locker holds and return its name.
  async function takeItem(label: string) {
    await expect(prompt).toHaveText(`${label} - Press E to Open`);
    await page.keyboard.press('KeyE');
    await expect(prompt).toHaveText(/^(Cardboard Box|Small Package|Generic Object) - Press E to Pick Up$/);
    const name = (await prompt.textContent())!.split(' - ')[0];
    await page.keyboard.press('KeyE');
    await expect(page.getByText(`Picked up ${name}`)).toBeVisible();
    await expect(prompt).toHaveText(`${label} - EmptyPress E to Close`);
    return name;
  }

  await expect(camera).toHaveAttribute('data-camera', 'third');
  // From the lobby, through the jail, into Room 102, in front of its locker.
  await walk('x', -8);
  await walk('z', -4.5);
  await walk('x', -6);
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
  const before = await position.textContent();
  await page.keyboard.press('KeyV');
  await expect(camera).toHaveAttribute('data-camera', 'first');
  await page.waitForTimeout(120);
  await page.screenshot({ path: info.outputPath('switching-view.png') });
  await page.waitForTimeout(500);
  await expect(position).toHaveText(before!);
  // First person aims straight ahead from the eyes, so step right to face the locker.
  await walk('x', -9);
  await expect(prompt).toHaveText('Room 102 Locker - EmptyPress E to Close');
  await page.screenshot({ path: info.outputPath('first-person-locker.png') });
  await page.keyboard.press('KeyE');
  await expect(prompt).toHaveText('Room 102 Locker - Press E to Open');
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyE');
  await expect(prompt).toHaveText('Room 102 Locker - EmptyPress E to Close');

  // Walk to Room 101 in first person and take its item.
  await walk('z', -10.3);
  await walk('x', -6);
  await walk('z', -4.5);
  await walk('x', -15);
  await walk('z', -10.3);
  await walk('x', -18);
  await walk('z', -11.3);
  await takeItem('Room 101 Locker');
  await page.screenshot({ path: info.outputPath('first-person-pickup.png') });

  // Back to third person with the button: same spot, same target, and both items still in the inventory.
  const there = await position.textContent();
  await camera.click();
  await expect(camera).toHaveAttribute('data-camera', 'third');
  await page.waitForTimeout(600);
  await expect(position).toHaveText(there!);
  await walk('x', -18.55);
  await expect(prompt).toHaveText('Room 101 Locker - EmptyPress E to Close');
  await expect(page.getByRole('button', { name: /^Inventory \(2\)/ })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(inventory.getByRole('listitem').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('third-person-inventory.png') });
  expect(errors).toEqual([]);
});
