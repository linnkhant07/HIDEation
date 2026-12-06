import { expect, test } from '@playwright/test';

test('create, join, move, interact, and leave in two independent browser contexts', async ({ browser, page }, info) => {
  test.setTimeout(35_000);
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  const guest = await other.newPage();
  const errors: string[] = [];
  for (const player of [page, guest]) player.on('pageerror', error => errors.push(error.message));

  try {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'HOP.' })).toBeVisible();
    await page.screenshot({ path: info.outputPath('main-menu.png') });
    await page.getByLabel('Guest name').fill('Linn');
    await page.getByRole('button', { name: 'Create private room' }).click();
    await expect(page.getByRole('heading', { name: 'Practice Yard' })).toBeVisible();
    const code = (await page.getByTestId('room-code').textContent())!;

    await guest.goto('/');
    await guest.getByLabel('Guest name').fill('Ark');
    await guest.getByLabel('Room code').fill(code.toLowerCase());
    await guest.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(guest.getByRole('button', { name: 'Players 2 of 6' })).toBeVisible();
    await guest.getByRole('button', { name: 'Players 2 of 6' }).click();
    await expect(guest.getByRole('list', { name: 'Room players' })).toContainText('Linn');

    await page.bringToFront();
    await page.getByRole('button', { name: 'Diagnostics' }).click();
    const position = page.getByTestId('server-position');
    await expect(position).toHaveText(/^-5\.00, .*, 7\.00$/);
    await page.keyboard.down('KeyW');
    try {
      await expect(page.getByText('Toggle training beacon')).toBeVisible();
    } finally {
      await page.keyboard.up('KeyW');
    }
    await expect.poll(async () => Number((await position.textContent())!.split(', ')[2])).toBeLessThan(5.9);
    await page.keyboard.press('KeyE');
    await expect(page.getByText('Beacon on')).toBeVisible();
    await expect(guest.getByText('Beacon on')).toBeVisible();
    await expect(page.locator('canvas')).toBeVisible();
    await page.screenshot({ path: info.outputPath('practice-yard.png') });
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
  await expect(page.getByRole('heading', { name: 'Practice Yard fixture' })).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible();
  await page.screenshot({ path: info.outputPath('map-fixture.png') });
  expect(sockets).toEqual([]);
});
