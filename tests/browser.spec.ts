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
