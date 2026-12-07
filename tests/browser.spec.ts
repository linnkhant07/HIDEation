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
