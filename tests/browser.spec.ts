import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DESK_LOOK, FREE_LOOK_YAW, ITEM_TYPES, LOOK_PITCH, OFFICE_MAP, TOWER_MAP, carButtons, callButtonAt, deskExitSpots, deskHidingSpot, exitSpots, hidingSpot, insideCar } from '@hop/shared';
import type { LockerSpec } from '@hop/shared';
import type { Vec3 } from '@hop/shared';
import { joinRoom, makeRoom, practiceCode } from './menu.js';
import { firstPersonPose } from '../packages/client/src/camera.js';

test('creates a room on the default map and joins and leaves in an independent browser context', async ({ browser, page }, info) => {
  test.setTimeout(60_000);
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  const guest = await other.newPage();
  const errors: string[] = [];
  for (const player of [page, guest]) player.on('pageerror', error => errors.push(error.message));

  try {
    await page.goto('/');
    await makeRoom(page, { name: 'Linn' });
    // Practice is played alone: no code to share and no list of players.
    await expect(page.getByRole('button', { name: 'Leave room' })).toBeVisible();
    const code = await practiceCode(page);
    await expect(page.getByTestId('room-code')).toHaveCount(0);
    await expect(page.getByText(code)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Players/ })).toHaveCount(0);

    await guest.goto('/');
    await joinRoom(guest, code.toLowerCase(), 'Ark');
    await expect(guest.getByRole('button', { name: 'Players 2 of 6' })).toBeVisible();
    await guest.getByRole('button', { name: 'Players 2 of 6' }).click();
    await expect(guest.getByRole('list', { name: 'Room players' })).toContainText('Linn');

    await page.bringToFront();
    await page.getByRole('button', { name: 'Diagnostics' }).click();
    await expect(page.getByTestId('server-position')).toHaveText(/^-?\d+\.\d+, -?\d+\.\d+, -?\d+\.\d+$/);
    await expect(page.locator('canvas')).toBeVisible();
    await page.screenshot({ path: info.outputPath('default-map.png') });
    await guest.getByRole('button', { name: 'Leave room' }).click();
    await expect(page.getByRole('button', { name: /^Players/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test('customizes the character, keeps it for next time, and shows it to the other player', async ({ browser, page }, info) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  const guest = await other.newPage();
  for (const player of [page, guest]) player.on('pageerror', error => errors.push(error.message));
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('hop.look') ?? 'null') as Record<string, string> | null);
  // The size of the first choice's picture as a PNG, which is tiny while the picture is blank.
  const pictureSize = () => page.locator('.look-choice canvas').first().screenshot().then(picture => picture.length);
  try {
    await page.goto('/');
    await expect(page.locator('.stage canvas')).toBeVisible();
    await page.screenshot({ path: info.outputPath('menu.png') });

    // Leaving without saving asks first, and changes nothing.
    await press('Customize Character');
    const screen = page.getByRole('region', { name: 'Customize Character' });
    await expect(screen.getByRole('button', { name: 'MALE', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await press('LKTY');
    await press('← Back');
    await expect(screen.getByText('Leave Without Saving?')).toBeVisible();
    await press('Leave');
    await expect(page.getByRole('region', { name: 'Main menu' })).toBeVisible();
    expect(await saved()).toBeNull();

    // An own head starts as MALE. A mixed color can be cancelled, or used.
    await press('Customize Character');
    await press('Customize');
    await expect(screen.getByRole('button', { name: 'Swept' })).toHaveAttribute('aria-pressed', 'true');
    await press('Long');
    await press('Any Color');
    await page.getByRole('slider', { name: 'Hue' }).press('ArrowDown');
    await press('Cancel');
    await expect(screen.getByRole('button', { name: 'Dark Brown' })).toHaveAttribute('aria-pressed', 'true');
    await press('Any Color');
    const square = (await page.getByRole('slider', { name: 'Strength and brightness' }).boundingBox())!;
    await page.mouse.click(square.x + square.width * 0.9, square.y + square.height * 0.1);
    await press('Use This Color');
    await expect(screen.getByRole('button', { name: 'Your Color' })).toHaveAttribute('aria-pressed', 'true');
    await press('Tops');
    await press('Outer Layer');
    await press('Hoodie');
    await screen.getByRole('button', { name: 'Blue', exact: true }).click();
    await expect.poll(pictureSize).toBeGreaterThan(1500);
    await page.screenshot({ path: info.outputPath('customize.png') });
    await press('Save');
    const look = (await saved())!;
    expect(look).toMatchObject({ character: 'OWN', hair: 'Long', outer: 'Hoodie', outerColor: '#1f55cc', bottoms: 'Sweatpants' });
    expect(look.hairColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(look.hairColor).not.toBe('#4a2c1c');

    // Still there after a reload, and sent to the room, where the other player's view draws it.
    await page.reload();
    await press('Customize Character');
    await press('Tops');
    await press('Outer Layer');
    await expect(screen.getByRole('button', { name: 'Hoodie' })).toHaveAttribute('aria-pressed', 'true');
    await press('← Back');
    await makeRoom(page);
    const code = await practiceCode(page);
    await expect(page.locator('.stage')).toHaveCount(0);
    await guest.goto('/');
    await joinRoom(guest, code);
    await expect(guest.getByRole('button', { name: 'Players 2 of 6' })).toBeVisible();
    await expect(guest.locator('.loading-screen')).toBeHidden({ timeout: 30_000 });
    await guest.screenshot({ path: info.outputPath('other-player.png') });
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test('switching characters resets the head and accessories and keeps the clothes', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const pick = (name: string) => page.locator('.look-options').getByRole('button', { name, exact: true }).click();
  const saved = async () => {
    await press('Save');
    return page.evaluate(() => JSON.parse(localStorage.getItem('hop.look')!) as Record<string, string>);
  };
  await press('Customize Character');
  await press('Tops');
  await press('Outer Layer');
  await pick('Hoodie');
  await press('Bottoms');
  await pick('Jeans');
  await press('Feet');
  await press('Shoes');
  await pick('Boots');
  const clothes = { outer: 'Hoodie', outerColor: '#939fba', bottoms: 'Jeans', bottomsColor: '#34557f', footwear: 'Boots', shoes: '#8a5a33' };
  await press('Head');
  await expect(page.locator('.look-options section').nth(1).getByRole('button')).toHaveText(['AKMK', 'KK', 'KMSM', 'LKTY', 'SKTN', 'TZ', 'ZJA']);
  for (const next of ['LKTY', 'KMSM', 'MALE', 'FEMALE']) {
    await press('Accessories');
    await press('Hats');
    await pick('Crown');
    await press('Head');
    await pick('AKMK');
    expect(await saved()).toMatchObject({ ...clothes, character: 'AKMK', glasses: 'Square', hat: 'None' });
    await press('Customize Character');
    await pick(next);
    expect(await saved()).toMatchObject({ ...clothes, character: next, glasses: 'None', hat: 'None' });
    await press('Customize Character');
  }
  // TZ comes with his own brown glasses.
  await pick('TZ');
  expect(await saved()).toMatchObject({ ...clothes, character: 'TZ', glasses: 'Classic', frameColor: '#2e1f18' });
  await press('Customize Character');
  // AKMK's glasses do not stay on an own head either.
  await pick('AKMK');
  await press('Customize');
  expect(await saved()).toMatchObject({ ...clothes, character: 'OWN', glasses: 'None' });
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

test('shows the floor plans of each map before choosing one, without moving the button', async ({ page }, info) => {
  await page.goto('/');
  await page.getByLabel('Player Name').fill('Tester');
  await page.getByRole('button', { name: 'Create Private Room' }).click();
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const select = page.getByRole('button', { name: 'Select Map' });
  const floors = page.getByRole('group', { name: 'Floors' }).getByRole('button');
  const plan = (title: string | RegExp) => page.getByRole('img', { name: title });
  const before = await select.boundingBox();
  await expect(plan(/^Floor plan/)).toHaveCount(0);
  await press('Floor Plan');
  await expect(plan(/^Floor plan: Floor 1 .* Reception$/)).toBeVisible();
  await expect(floors).toHaveText(['1', '2', '3', '4', '5', 'R']);
  await press('Rooftop');
  await expect(plan('Floor plan: Rooftop')).toBeVisible();
  await page.screenshot({ path: info.outputPath('rooftop-plan.png') });
  // Another map starts from its own first floor, still as a plan.
  await press('Test Map');
  await expect(plan('Floor plan: Floor 1')).toBeVisible();
  await expect(floors).toHaveText(['1', '2', '3']);
  expect(await select.boundingBox()).toEqual(before);
  // On a phone the plan stands above the maps, not under them.
  await page.setViewportSize({ width: 390, height: 844 });
  const [floorRow, maps] = [await page.getByRole('group', { name: 'Floors' }).boundingBox(), await page.getByRole('group', { name: 'Maps' }).boundingBox()];
  expect(floorRow!.y + floorRow!.height).toBeLessThan(maps!.y);
  await press('Overview');
  await expect(plan(/^Floor plan/)).toHaveCount(0);
});

test('keeps every part of the map screen in place when another map is chosen', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Player Name').fill('Tester');
  for (const [open, view] of [['Practice', 'Overview'], ['Create Private Room', 'Floor Plan']] as const) {
    await page.getByRole('button', { name: open }).click();
    await page.getByRole('button', { name: view, exact: true }).click();
    for (const width of [1280, 1000, 390]) {
      await page.setViewportSize({ width, height: 800 });
      const tops = async (map: string) => {
        await page.getByRole('button', { name: map, exact: true }).click();
        const shown = page.locator('.map-steady > div:not(.map-unseen) > *');
        await expect(shown.first()).toHaveText(map);
        return shown.evaluateAll(parts => parts.map(part => part.getBoundingClientRect().top - document.querySelector('.map-about')!.getBoundingClientRect().top));
      };
      const office = await tops('Office Building');
      expect(office).toHaveLength(4);
      expect(await tops('Test Map'), `${open} at ${width}`).toEqual(office);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: '← Back' }).click();
  }
});

test('plays a practice puzzle and can create a Test Map match room', async ({ page }, info) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await makeRoom(page);
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  await expect(page.getByTestId('server-position')).toHaveText(/^-?\d+\.\d+, -?\d+\.\d+, -?\d+\.\d+$/);
  // Stations have no buttons: look at one and press E or left click. The desks stand behind the spawn row.
  const { walk, aimAt, turnTo, view, prompt, title } = controls(page);
  const [word, minesDesk] = OFFICE_MAP.depth!.stations;
  await walk('x', word.position.x);
  // Standing right in front of it but facing away: no prompt, and E does nothing.
  await expect(prompt).toHaveCount(0);
  await page.keyboard.press('KeyE');
  await expect(page.getByRole('dialog', { name: 'Codeword puzzle' })).toHaveCount(0);
  await aimAt(word.position);
  await expect(title).toHaveText('Play Codeword');
  await page.screenshot({ path: info.outputPath('aim-station.png') });
  // Looking a little to the side of it removes the prompt at once; looking back brings it back.
  const [yaw, pitch] = await view();
  await turnTo(yaw + 0.6, pitch);
  await expect(prompt).toHaveCount(0);
  await turnTo(yaw, pitch);
  await expect(title).toHaveText('Play Codeword');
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
  await walk('x', minesDesk.position.x);
  await aimAt(minesDesk.position);
  await expect(title).toHaveText('Play Minesweeper');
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

  await makeRoom(page, { play: 'match' });
  // A match opens its lobby first, and nobody can start it alone.
  await expect(page.getByRole('region', { name: 'Lobby' })).toContainText('Test Map');
  await expect(page.getByTestId('room-code')).toHaveText(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
  await expect(page.getByRole('button', { name: 'Start Game' })).toBeDisabled();
  // Tagging is the only way to catch a hider, so there is nothing to choose.
  await expect(page.getByText('Capture mode')).toHaveCount(0);
});

test('gathers a duel in the lobby, starts straight into the round, and brings both players back after the tag', async ({ browser, page }, info) => {
  test.setTimeout(65_000);
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  const guest = await context.newPage();
  try {
    for (const client of [page, guest]) {
      await client.addInitScript(() => {
        const played: number[] = [];
        Object.assign(window, { hopTones: played });
        const start = OscillatorNode.prototype.start;
        OscillatorNode.prototype.start = function (time?: number) {
          played.push(this.frequency.value);
          start.call(this, time);
        };
      });
    }
    await page.goto('/?fixture-map');
    await makeRoom(page, { map: 'Hunt Fixture', play: 'match' });
    const code = (await page.getByTestId('room-code').textContent())!;
    const start = page.getByRole('button', { name: 'Start Game' });
    await expect(start).toBeDisabled();
    await guest.goto('/');
    await joinRoom(guest, code);
    await expect(guest.getByTestId('room-code')).toHaveText(code, { timeout: 4000 });
    const team = (client: Page, name: string) => client.getByRole('region', { name, exact: true }).getByRole('listitem');
    await expect(team(page, 'Players')).toHaveCount(6);
    // The box of team sizes is level with the Settings button above the map.
    const gear = await page.getByRole('button', { name: 'Settings', exact: true }).boundingBox();
    const sizes = await page.locator('.lobby-sizes').boundingBox();
    expect(Math.abs(sizes!.y - gear!.y)).toBeLessThan(1);

    // Only the host has the switch and the start button; the guest gets ready, which the host waits for.
    await expect(guest.getByRole('button', { name: 'Selected' })).toHaveCount(0);
    await expect(guest.getByRole('button', { name: 'Start Game' })).toHaveCount(0);
    await expect(start).toBeDisabled();

    // Everyone can look at the settings, and the host changes them.
    await page.bringToFront();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('slider', { name: 'Hider Speed' }).fill('125');
    await page.getByRole('slider', { name: 'Round Time' }).fill('5');
    await page.screenshot({ path: info.outputPath('settings.png') });
    await page.getByRole('button', { name: 'Done' }).click();
    await guest.bringToFront();
    await guest.getByRole('button', { name: 'Settings' }).click();
    await expect(guest.getByRole('slider', { name: 'Hider Speed' })).toHaveValue('125');
    await expect(guest.getByRole('slider', { name: 'Round Time' })).toHaveValue('5');
    await expect(guest.getByRole('slider', { name: 'Round Time' })).toBeDisabled();
    await expect(guest.getByRole('button', { name: 'Reset to Default' })).toHaveCount(0);
    await guest.keyboard.press('Escape');

    // With selected teams, a team left empty holds the game back until someone jumps to it.
    await page.bringToFront();
    await page.getByRole('button', { name: 'Selected' }).click();
    await expect(team(guest, 'Seekers').filter({ hasText: 'Guest' })).toHaveCount(1);
    await guest.bringToFront();
    await guest.getByRole('button', { name: 'Join Hiders' }).click();
    await guest.getByRole('button', { name: 'Ready', exact: true }).click();
    await expect(page.getByText('Each team needs a player')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Ready' })).toBeVisible();
    await expect(start).toBeDisabled();
    await page.bringToFront();
    await page.getByRole('button', { name: 'Join Seekers' }).click();
    await expect(team(page, 'Seekers').filter({ hasText: 'Tester' })).toHaveCount(1);
    await page.screenshot({ path: info.outputPath('lobby-selected.png') });

    // Start goes through the loading screen straight into the round.
    await start.click();
    await expect(page.locator('.loading-screen')).toBeAttached();
    await expect(page.getByText('Head start', { exact: true })).toBeVisible();
    await expect(guest.getByText('Head start', { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Lobby' })).toHaveCount(0);
    await expect(page.getByTestId('room-code')).toHaveCount(0);

    const late = await context.newPage();
    await late.goto('/');
    await joinRoom(late, code);
    await expect(late.getByRole('alert')).toHaveText(/room is full or the match has already started/i);
    await late.close();
    await expect(page.getByText('Hunt', { exact: true })).toBeVisible({ timeout: 20_000 });
    // The five minutes the host chose, shown as minutes and seconds.
    await expect(guest.getByText(/^[45]:\d\d · \d+–\d+$/)).toBeVisible();
    await guest.getByRole('button', { name: 'Diagnostics' }).click();
    // The teams they chose.
    const [seeker, hider] = [page, guest];
    await expect(seeker.getByText(/^seeker · active/)).toBeVisible();
    await expect(hider.getByText(/^hider · active/)).toBeVisible();
    await page.getByRole('button', { name: 'Diagnostics' }).click();
    const target = await controls(hider).read();
    await seeker.bringToFront();
    await seeker.keyboard.press('KeyF');
    await expect(seeker.getByRole('status')).toContainText('Put the center dot on a hider up close to tag.');
    const { walk, turnTo, aimAt } = controls(seeker);
    await walk('x', target[0]);
    await walk('z', target[2] + 1.2);
    // Close enough, but turned away: no prompt, and F tags nobody.
    const tag = seeker.getByRole('button', { name: /^F Tag / });
    await turnTo(Math.PI, 0.34);
    await expect(tag).toHaveCount(0);
    await seeker.keyboard.press('KeyF');
    await expect(seeker.getByRole('status')).toContainText('Put the center dot on a hider up close to tag.');
    await expect(hider.getByText(/^hider · active/)).toBeVisible();
    // With the center dot on the hider, the tag is offered and lands.
    const chest = { x: target[0], y: target[1] + 1, z: target[2] };
    await aimAt(chest);
    await expect(tag).toBeVisible();
    await seeker.screenshot({ path: info.outputPath('tag-first-person.png') });
    await seeker.keyboard.press('KeyF');
    await expect(hider.getByText(/^hider · jailed/)).toBeVisible();
    await expect(seeker.getByText('Seekers win')).toBeVisible();
    for (const [client, notes] of [[seeker, [310, 465]], [hider, [200, 125]]] as const) {
      await expect.poll(() => client.evaluate(() =>
        (window as Window & { hopTones?: number[] }).hopTones ?? [])).toEqual(expect.arrayContaining([...notes]));
    }
    // The result stays for a moment, then both are back in the lobby with their teams, not ready yet.
    for (const client of [page, guest]) await expect(client.getByRole('region', { name: 'Lobby' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('img', { name: 'Ready' })).toHaveCount(0);
    await expect(team(page, 'Seekers').filter({ hasText: 'Tester' })).toHaveCount(1);
    await expect(page.getByTestId('room-code')).toHaveText(code);
  } finally {
    await context.close();
  }
});

test('uses and hides in office lockers, and takes the mouse back after Escape', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await makeRoom(page);
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  const inventory = page.getByRole('complementary', { name: 'Inventory' });

  const { read, walk, openDoor, title, hint } = controls(page);
  // Take whatever the aimed locker holds and return its name. Labels name the action; the detail line names the
  // locker or the item.
  async function takeItem(label: string) {
    await expect(title).toHaveText('Open Locker');
    await expect(hint).toHaveText(label);
    await page.keyboard.press('KeyE');
    await expect(title).toHaveText('Pick Up');
    await expect(hint).toHaveText(new RegExp(`^(${ITEM_TYPES.map(item => item.name).join('|')})$`));
    const name = (await hint.textContent())!;
    // Left click picks up, exactly like E.
    await leftClick(page);
    await expect(page.getByText(`Picked up ${name}`)).toBeVisible();
    await expect(title).toHaveText('Close Locker');
    await expect(hint).toHaveText(`${label} · Empty`);
    return name;
  }
  // From the lobby, through the jail's two doors and Room 102's door, to the front of its locker.
  // The player faces north the whole way, so each door ahead is the target.
  await walk('x', -8);
  await walk('z', 5.4);
  await page.screenshot({ path: info.outputPath('closed-jail-door.png') });
  await openDoor('e');
  await page.screenshot({ path: info.outputPath('open-jail-door.png') });
  await walk('z', -1.6);
  // From inside the jail, its north door swings out of the jail, away from the player, and they walk through.
  await openDoor('click');
  await page.screenshot({ path: info.outputPath('outward-jail-door.png') });
  await walk('z', -4.5);
  await walk('x', -6);
  await openDoor('e');
  await walk('z', -10.3);
  await walk('x', -9);
  await walk('z', -11.3);

  const first = await takeItem('Room 102 Locker');
  await page.screenshot({ path: info.outputPath('locker-item-taken.png') });
  await page.keyboard.press('Tab');
  await expect(inventory.getByRole('listitem')).toContainText(first);
  await page.keyboard.press('Tab');

  await page.screenshot({ path: info.outputPath('first-person-locker.png') });
  // Left click closes it, E opens it again; the camera does not turn. The label follows the door at once.
  await leftClick(page);
  await expect(title).toHaveText('Open Locker');
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyE');
  await expect(title).toHaveText('Close Locker');

  // The large locker is open and empty: H hides in it.
  await hideAndLeave(locker('Room 102 Locker'));

  // Walk to Room 101, through its door, and take its item.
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

  // Release the mouse, like Escape does.
  await page.evaluate(() => document.exitPointerLock());
  // Letting go of the mouse with Escape opens the menu, so everything on screen can be clicked. Escape closes it again.
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  // Chrome refuses the mouse for a moment after Escape. A click in that time still gets the player back in.
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    canvas.requestPointerLock = () => {
      Reflect.deleteProperty(canvas, 'requestPointerLock');
      return Promise.reject(new DOMException('Too soon after Escape', 'SecurityError'));
    };
  });
  const captured = () => page.evaluate(() => document.pointerLockElement !== null);
  const offered = await promptText(page);
  const view3d = (await page.locator('canvas').boundingBox())!;
  await page.mouse.click(view3d.x + view3d.width / 2, view3d.y + view3d.height / 2);
  expect(await captured()).toBe(false);
  await expect.poll(captured, { timeout: 4000 }).toBe(true);
  expect(await promptText(page)).toBe(offered);
  // Same spot, same target, and both items still in the inventory.
  await expect(title).toHaveText('Close Locker');
  await expect(hint).toHaveText('Room 101 Locker · Empty');
  await expect(page.getByRole('button', { name: /^Inventory \(2\)/ })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(inventory.getByRole('listitem').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('inventory.png') });
  await page.keyboard.press('Tab');
  await hideAndLeave(locker('Room 101 Locker'));
  expect(errors).toEqual([]);

  function locker(label: string) { return OFFICE_MAP.lockers!.find(entry => entry.label === label)!; }
  // Hides in an open, empty large locker with H, checks the player is inside and cannot walk, shuts the door from
  // inside (it goes dark), and leaves with H: the door opens and the player steps out in front.
  async function hideAndLeave(spec: LockerSpec) {
    const hide = page.getByTestId('hide-prompt').locator('strong');
    const name = spec.label.split(' ')[1];
    await expect(hide).toHaveText('Hide in Locker');
    // Both keys are labelled while two actions are on offer.
    await expect(page.getByTestId('interaction-prompt').locator('kbd')).toHaveText('E');
    await page.keyboard.press('KeyH');
    const spot = hidingSpot(spec).feet;
    await expect.poll(async () => {
      const [x, , z] = await read();
      return Math.hypot(x - spot.x, z - spot.z);
    }).toBeLessThan(0.05);
    // Turned to face out through the open door, with Close Locker (E) and Exit Locker (H) on offer.
    await expect(hide).toHaveText('Exit Locker');
    await expect(title).toHaveText('Close Locker');
    await page.screenshot({ path: info.outputPath(`hidden-${name}-open.png`) });
    // Walking does nothing.
    const still = await read();
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(700);
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(300);
    expect(await read()).toEqual(still);
    // Pull the door shut from inside: the hider is in the dark, and can open it again.
    await page.keyboard.press('KeyE');
    await expect(title).toHaveText('Open Locker');
    await page.waitForTimeout(900);
    await page.screenshot({ path: info.outputPath(`hidden-${name}-closed.png`) });
    // H leaves even with the door shut: it opens, and the player steps out in front.
    await page.keyboard.press('KeyH');
    const out = exitSpots(spec)[0];
    await expect.poll(async () => {
      const [x, , z] = await read();
      return Math.hypot(x - out.x, z - out.z);
    }, { timeout: 5000 }).toBeLessThan(0.05);
    await expect(page.getByTestId('hide-prompt')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`hidden-${name}-left.png`) });
  }
});

test('hides under a floor 1 desk with H, lies there for both players to see, and comes out beside it', async ({ browser, page }, info) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  const guest = await other.newPage();
  for (const player of [page, guest]) player.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto('/');
    await makeRoom(page);
    const code = await practiceCode(page);
    await page.getByRole('button', { name: 'Diagnostics' }).click();
    const host = controls(page);
    const desk = OFFICE_MAP.desks!.find(entry => entry.id === 'f1-desk-1-2')!;
    const hide = page.getByTestId('hide-prompt').locator('strong');

    // From the spawn row to just behind the desk's chair, then look at the desktop.
    await host.walk('x', desk.center.x);
    await host.walk('z', desk.center.z + 1.7);
    await host.aimAt({ ...desk.center, y: desk.center.y + desk.height });
    await expect(hide).toHaveText('Hide Under Desk');
    await page.screenshot({ path: info.outputPath('desk-prompt.png') });

    // H: laid under the desk.
    await page.keyboard.press('KeyH');
    const spot = deskHidingSpot(desk).feet;
    await expect.poll(async () => {
      const [x, , z] = await host.read();
      return Math.hypot(x - spot.x, z - spot.z);
    }).toBeLessThan(0.05);
    await expect(hide).toHaveText('Leave Desk');
    await page.waitForTimeout(600);
    await page.screenshot({ path: info.outputPath('desk-hidden.png') });
    // Walking does nothing.
    const still = await host.read();
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(700);
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(300);
    expect(await host.read()).toEqual(still);

    // Throwing the mouse far past each limit stops the view there, never round the back. Positive x turns toward the
    // feet at this desk, where the hider sees their own body.
    const offset = async () => {
      const [yaw, pitch] = await host.view();
      return [Math.atan2(Math.sin(yaw - Math.PI), Math.cos(yaw - Math.PI)), pitch];
    };
    const push = async (x: number, y: number, name: string) => {
      await look(page, x * 1500, y * 1500);
      for (const [index, goal] of [-x * DESK_LOOK.yaw, y * DESK_LOOK.pitch].entries()) {
        if (goal) await expect.poll(async () => (await offset())[index]).toBeCloseTo(goal, 3);
      }
      await page.screenshot({ path: info.outputPath(`desk-first-${name}.png`) });
    };
    await push(1, 0, 'feet-side');
    await push(0, 1, 'feet-side-down');
    await push(-1, 0, 'head-side-down');
    await push(0, -1, 'head-side-up');
    await host.turnTo(Math.PI, 0.9);
    await page.screenshot({ path: info.outputPath('desk-first-down.png') });
    // Free look adds nothing here: Alt does not turn the head past the desk's limits.
    await page.keyboard.down('AltLeft');
    await push(1, 1, 'alt');
    await page.keyboard.up('AltLeft');

    // A second player walks over: they see the hider lying under the desk, from in front past the chair and from
    // behind it, and are offered nothing there.
    await guest.goto('/');
    await joinRoom(guest, code);
    await expect(guest.getByRole('button', { name: 'Players 2 of 6' })).toBeVisible();
    await guest.getByRole('button', { name: 'Diagnostics' }).click();
    const seeker = controls(guest);
    // The hider looks up and toward the onlooker: their head turns that way for everyone.
    await host.turnTo(Math.PI + 0.4, -0.35);
    await seeker.walk('x', desk.center.x + 0.9);
    await seeker.walk('z', desk.center.z + 2.4);
    await seeker.aimAt({ ...desk.center, y: desk.center.y + 0.3 });
    await guest.waitForTimeout(400);
    await guest.screenshot({ path: info.outputPath('desk-seen-front.png') });
    await expect(guest.getByTestId('hide-prompt')).toHaveCount(0);
    for (const [name, x, y] of [['feet-down', 1, 1], ['head-side-up', -1, -1]] as const) {
      await look(page, x * 1500, y * 1500);
      await expect.poll(async () => Math.abs((await offset())[0])).toBeCloseTo(DESK_LOOK.yaw, 3);
      await guest.waitForTimeout(500);
      await guest.screenshot({ path: info.outputPath(`desk-seen-${name}.png`) });
    }
    await seeker.walk('x', desk.center.x + 1.6);
    await seeker.walk('z', desk.center.z - 1.6);
    await seeker.aimAt({ ...desk.center, y: desk.center.y + 0.3 });
    await guest.waitForTimeout(400);
    await guest.screenshot({ path: info.outputPath('desk-seen-behind.png') });

    // H again: out beside the chair, standing, with nothing left to leave.
    await page.bringToFront();
    await page.keyboard.press('KeyH');
    const out = deskExitSpots(desk)[0];
    await expect.poll(async () => {
      const [x, , z] = await host.read();
      return Math.hypot(x - out.x, z - out.z);
    }, { timeout: 5000 }).toBeLessThan(0.05);
    await expect(page.getByTestId('hide-prompt')).toHaveCount(0);
    await page.waitForTimeout(600);
    await page.screenshot({ path: info.outputPath('desk-left.png') });
    // Standing again, the view turns all the way round.
    await host.turnTo(0, 0);
    const [yaw] = await host.view();
    expect(Math.abs(yaw)).toBeLessThan(0.01);
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test('switches between first and third person with V, and looks around freely with Left Alt while walking straight on', async ({ browser, page }, info) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  const guest = await other.newPage();
  for (const player of [page, guest]) player.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto('/');
    await makeRoom(page);
    const code = await practiceCode(page);
    await page.getByRole('button', { name: 'Diagnostics' }).click();
    const host = controls(page);
    // V moves the camera behind the player and back; where they look stays the same.
    await host.turnTo(0, 0);
    const start = await host.view();
    await page.screenshot({ path: info.outputPath('first-person.png') });
    await page.keyboard.press('KeyV');
    await expect(page.getByRole('button', { name: 'V Third person' })).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(300);
    expect(await host.view()).toEqual(start);
    await page.screenshot({ path: info.outputPath('third-person.png') });
    await page.keyboard.press('KeyV');
    await expect(page.getByRole('button', { name: 'V First person' })).toHaveAttribute('aria-pressed', 'false');

    // Looking down on foot shows the player's own body.
    await host.turnTo(0, LOOK_PITCH);
    await page.screenshot({ path: info.outputPath('own-body.png') });
    await host.turnTo(0, 0.1);

    // Alt and the mouse turn the view, up to the limit on either side, and up and down.
    const [x0] = await host.read();
    await page.keyboard.down('AltLeft');
    await look(page, -3000, 0);
    await expect.poll(async () => (await host.view())[0]).toBeCloseTo(FREE_LOOK_YAW, 2);
    await page.screenshot({ path: info.outputPath('free-look-back-left.png') });
    // Running forward meanwhile goes straight on: north, the way the body faces, not where the view points.
    const [, , z0] = await host.read();
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await expect.poll(async () => (await host.read())[2], { intervals: [75] }).toBeLessThan(z0 - 1);
    await look(page, 0, 3000);
    await page.screenshot({ path: info.outputPath('free-look-running-down.png') });
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    expect((await host.view())[0]).toBeCloseTo(FREE_LOOK_YAW, 2);
    expect((await host.view())[1]).toBeCloseTo(LOOK_PITCH, 2);
    await page.waitForTimeout(300);
    expect((await host.read())[0]).toBeCloseTo(x0, 1);

    // Letting go brings the view back to where it was, and walking on is still straight.
    await page.keyboard.up('AltLeft');
    await expect.poll(async () => (await host.view())[0]).toBe(0);
    expect((await host.view())[1]).toBeCloseTo(0.1, 2);
    const [, , z1] = await host.read();
    await page.keyboard.down('KeyS');
    await page.waitForTimeout(400);
    await page.keyboard.up('KeyS');
    await page.waitForTimeout(300);
    const [x2, , z2] = await host.read();
    expect(z2).toBeGreaterThan(z1 + 0.5);
    expect(x2).toBeCloseTo(x0, 1);

    // Another player, in front of this one and clear of the jail's corner, sees the head turn while the body stays put.
    await guest.goto('/');
    await joinRoom(guest, code);
    await guest.getByRole('button', { name: 'Diagnostics' }).click();
    const onlooker = controls(guest);
    await host.walk('z', 8);
    const [hostX, , hostZ] = await host.read();
    await onlooker.walk('z', 5.9);
    await onlooker.walk('x', hostX + 0.6);
    await onlooker.aimAt({ x: hostX, y: 1.2, z: hostZ });
    await guest.screenshot({ path: info.outputPath('seen-ahead.png') });
    await page.keyboard.down('AltLeft');
    for (const [name, dx, dy] of [['left', -330, 0], ['back-left-down', -3000, 200], ['right-up', 1050, -400]] as const) {
      await look(page, dx, dy);
      await guest.waitForTimeout(500);
      await guest.screenshot({ path: info.outputPath(`seen-${name}.png`) });
    }
    await page.keyboard.up('AltLeft');
    await expect.poll(async () => (await host.view())[0]).toBe(0);
    await guest.waitForTimeout(400);
    await guest.screenshot({ path: info.outputPath('seen-recentred.png') });
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test('opens the jail CCTV only at its monitor, switches cameras and exits with Escape', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await makeRoom(page);
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  const { read, walk, openDoor, prompt, title, aimAt, view, turnTo } = controls(page);
  const monitor = OFFICE_MAP.depth!.monitors![0].position;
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
  // Standing at the monitor but facing north along the wall: no prompt, and E does nothing.
  await expect(prompt).toHaveCount(0);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(300);
  await expect(cctv).toHaveCount(0);
  // Looking at the screen offers it.
  await aimAt(monitor);
  await expect(title).toHaveText('Access CCTV');
  await page.screenshot({ path: info.outputPath('cctv-monitor.png') });
  // Looking away removes the prompt at once, and E and left click do nothing.
  const [yaw, pitch] = await view();
  await turnTo(yaw + Math.PI / 2, pitch);
  await expect(prompt).toHaveCount(0);
  await page.keyboard.press('KeyE');
  await leftClick(page);
  await page.waitForTimeout(300);
  await expect(cctv).toHaveCount(0);
  await turnTo(yaw, pitch);
  await expect(title).toHaveText('Access CCTV');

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
  await expect(title).toHaveText('Access CCTV');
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

test('opens the main Office Building separately from the test map, and walks out of the jail to reception', async ({ page }, info) => {
  // It builds the tower twice and walks it with software rendering, which on a busy machine takes over three minutes.
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  // A new room opens on the test map unless another is chosen.
  await makeRoom(page);
  await expect(page.getByRole('heading', { name: 'Test Map' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave room' }).click();

  await makeRoom(page, { map: 'Office Building' });
  // The server builds the tower for each new room: about six seconds with nothing else running.
  await expect(page.getByRole('heading', { name: 'Office Building', exact: true })).toBeVisible({ timeout: 30_000 });
  // The loading screen covers the room while the tower is built, then gets out of the way.
  await expect(page.locator('.loading-screen')).toBeHidden({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  const { read, walk, aimAt, title } = controls(page);
  const gate = TOWER_MAP.doors!.find(door => door.id.startsWith('f1-jail-s'))!;
  // Every camera on the map can be reached from the jail's monitor, one after another.
  const { cameras, monitors } = TOWER_MAP.depth!;
  await walk('z', monitors![0].position.z);
  await walk('x', monitors![0].position.x + 1.1);
  await aimAt(monitors![0].position);
  await expect(title).toHaveText('Access CCTV');
  await page.keyboard.press('KeyE');
  for (const [index, camera] of cameras.entries()) {
    await expect(page.getByTestId('cctv-count')).toHaveText(`${index + 1} / ${cameras.length}`);
    await expect(page.getByText(camera.label)).toBeVisible();
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.getByTestId('cctv-count')).toHaveText(`1 / ${cameras.length}`);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('cctv-count')).toHaveCount(0);
  // From a place in the jail to its south door, which opens away from the player.
  await walk('x', 0);
  await walk('z', gate.center.z - 1.5);
  await aimAt({ ...gate.center, x: gate.center.x + 0.4 });
  await page.screenshot({ path: info.outputPath('tower-jail-door.png') });
  await expect(title).toHaveText('Open Door');
  await page.keyboard.press('KeyE');
  await expect(title).not.toHaveText('Open Door');
  await walk('z', gate.center.z + 2.4);
  await page.screenshot({ path: info.outputPath('tower-hall.png') });
  expect((await read())[2]).toBeGreaterThan(gate.center.z + 2);
  // Looking around has the mouse. Release it for the buttons, like Escape does.
  await page.evaluate(() => document.exitPointerLock());
  await expect.poll(() => page.evaluate(() => document.pointerLockElement === null)).toBe(true);
  await page.getByRole('button', { name: 'Leave room' }).click();

  await makeRoom(page, { map: 'Office Building', play: 'match' });
  // The server builds the tower for each new room: about six seconds with nothing else running.
  await expect(page.getByRole('region', { name: 'Lobby' })).toContainText('Office Building', { timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Start Game' })).toBeDisabled();
  expect(errors).toEqual([]);
});

test('opens a Reception desk drawer that both players see, takes its envelope, and still hides under the desk with H', async ({ browser, page }, info) => {
  // Two players walk out of the tower's jail with software rendering at about 10 FPS: up to seven minutes.
  test.setTimeout(480_000);
  const errors: string[] = [];
  const other = await browser.newContext({ baseURL: 'http://127.0.0.1:4870' });
  const guest = await other.newPage();
  // Smaller windows, so that software rendering draws both players nearly twice as often.
  for (const player of [page, guest]) await player.setViewportSize({ width: 800, height: 500 });
  for (const player of [page, guest]) player.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto('/');
    await makeRoom(page, { map: 'Office Building' });
    await expect(page.locator('.loading-screen')).toBeHidden({ timeout: 60_000 });
    const code = await practiceCode(page);
    await guest.goto('/');
    await joinRoom(guest, code);
    await expect(guest.locator('.loading-screen')).toBeHidden({ timeout: 60_000 });
    for (const player of [page, guest]) await player.getByRole('button', { name: 'Diagnostics' }).click();
    const host = controls(page);
    const seeker = controls(guest);
    const drawer = TOWER_MAP.storage!.find(spec => spec.label === 'Reception Desk 1 · Drawer')!;
    const desk = TOWER_MAP.desks!.find(entry => entry.id === drawer.desk)!;
    const gate = TOWER_MAP.doors!.find(door => door.id.startsWith('f1-jail-s'))!;

    // The host opens the jail's south door; both walk out into Reception and stand in front of the desk.
    await host.walk('x', 0);
    await host.walk('z', gate.center.z - 1.5);
    await host.aimAt({ ...gate.center, x: gate.center.x + 0.4 });
    await expect(host.title).toHaveText('Open Door');
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(1200);
    await host.walk('z', drawer.front.z - 1.1);
    await host.walk('x', drawer.front.x);
    // The guest stands back a little to the west, where nothing is in the way. Only roughly: two players drawn in
    // software run at about 10 FPS, where short sneaking steps sometimes go nowhere: a walk gets three tries.
    const roughly = async (axis: 'x' | 'z', goal: number) => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await seeker.walk(axis, goal);
        } catch (error) {
          if (Math.abs((await seeker.read())[axis === 'x' ? 0 : 2] - goal) < 0.4) return;
          if (attempt === 3) throw error;
        }
      }
    };
    // The page in front gets the frames: the other one, in the background, walks in slow steps.
    await guest.bringToFront();
    await roughly('x', 0);
    await roughly('z', drawer.front.z - 1.7);
    await roughly('x', drawer.front.x - 0.85);

    // Shut, the drawer offers to open, and the desk to hide under it with H, from the same aim.
    await page.bringToFront();
    await host.aimAt(drawer.front);
    await expect(host.title).toHaveText('Open Drawer');
    await expect(host.hint).toHaveText('Reception Desk 1 · Drawer');
    await expect(page.getByTestId('hide-prompt').locator('strong')).toHaveText('Hide Under Desk');
    await page.keyboard.press('KeyE');
    // Open: both players are offered the same envelope in it.
    await expect(host.title).toHaveText('Pick Up');
    await expect(host.hint).toHaveText('Envelope');
    await guest.bringToFront();
    await seeker.aimAt(drawer.front);
    await expect(seeker.title).toHaveText('Pick Up');
    await expect(seeker.hint).toHaveText('Envelope');
    await page.screenshot({ path: info.outputPath('drawer-open-host.png') });
    await guest.screenshot({ path: info.outputPath('drawer-open-guest.png') });

    // The host takes it: it is in the host's inventory, and gone for both.
    await page.bringToFront();
    await page.keyboard.press('KeyE');
    await expect(page.getByRole('button', { name: /^Inventory \(1\)/ })).toBeVisible();
    await expect(host.title).toHaveText('Close Drawer');
    await expect(host.hint).toHaveText('Reception Desk 1 · Drawer · Empty');
    await expect(seeker.title).toHaveText('Close Drawer');
    await expect(seeker.hint).toHaveText('Reception Desk 1 · Drawer · Empty');
    await guest.screenshot({ path: info.outputPath('drawer-empty-guest.png') });

    // With the drawer standing open, H still hides the host under the desk and brings them out again.
    await expect(page.getByTestId('hide-prompt').locator('strong')).toHaveText('Hide Under Desk');
    await page.keyboard.press('KeyH');
    const spot = deskHidingSpot(desk).feet;
    await expect.poll(async () => {
      const [x, , z] = await host.read();
      return Math.hypot(x - spot.x, z - spot.z);
    }).toBeLessThan(0.05);
    await expect(page.getByTestId('hide-prompt').locator('strong')).toHaveText('Leave Desk');
    await page.waitForTimeout(500);
    await page.screenshot({ path: info.outputPath('drawer-open-hidden.png') });
    await page.keyboard.press('KeyH');
    await expect.poll(async () => {
      const [x, , z] = await host.read();
      return Math.hypot(x - desk.center.x, z - desk.center.z) > 0.6;
    }, { timeout: 5000 }).toBe(true);
    await expect(page.getByTestId('hide-prompt')).toHaveCount(0);

    // The guest shuts it, and the host sees it shut.
    await guest.bringToFront();
    await seeker.aimAt(drawer.front);
    await expect(seeker.title).toHaveText('Close Drawer');
    await guest.keyboard.press('KeyE');
    await expect(seeker.title).toHaveText('Open Drawer');
    // The host, who came out right beside the desk, steps back to see the drawer past the desktop's edge.
    await page.bringToFront();
    await host.walk('z', drawer.front.z - 1.1);
    await host.aimAt(drawer.front);
    await expect(host.title).toHaveText('Open Drawer');
    expect(errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test('calls an elevator by looking at its button, rides it with the buttons inside, and steps out on floor 2', async ({ page }, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await makeRoom(page);
  await page.getByRole('button', { name: 'Diagnostics' }).click();
  const { read, walk, aimAt, view, turnTo, prompt, title, hint } = controls(page);
  const left = OFFICE_MAP.elevators![0];

  // From the spawn row to the elevator lobby in the north-east corner, keeping west of the east stairs, to a step in
  // front of the left elevator's doors.
  await walk('x', 14.6);
  await walk('z', -9.8);
  await walk('x', 15.6);
  await walk('z', -10.7);
  // Up close to the doors, looking at the left elevator's call button offers exactly that button.
  await page.screenshot({ path: info.outputPath('elevator-lobby.png') });
  await aimAt(callButtonAt(left, 0));
  await expect(title).toHaveText('Call Elevator');
  await expect(hint).toHaveText('Left Elevator');
  await page.screenshot({ path: info.outputPath('elevator-call-button.png') });
  // The car is already on floor 1, so the call opens its doors. Pressing again once they are open holds them for
  // another 3 seconds; then turn to the doorway and walk straight in.
  // Even on the car's own floor the button lights for a moment to show the call was taken.
  await page.keyboard.press('KeyE');
  await expect(title).toHaveText('Elevator Called');
  await page.screenshot({ path: info.outputPath('elevator-call-lit.png') });
  await expect(title).toHaveText('Call Elevator');
  await page.keyboard.press('KeyE');
  await turnTo(0, 0.2);
  // No picture until inside: with software rendering one can take longer than the doors stay open.
  await holdUntil(page, 'KeyW', async () => (await read())[2] < -12.6);
  expect(insideCar(left, 0, at(await read()))).toBe(true);
  const [, two, , open] = carButtons(left, 0);
  // Open Doors keeps the doors open a little longer.
  await aimAt(open.position);
  await expect(title).toHaveText('Open Doors');
  await page.keyboard.press('KeyE');
  await page.screenshot({ path: info.outputPath('elevator-buttons.png') });
  await aimAt(two.position);
  await expect(title).toHaveText('Select Floor 2');
  // Looking just off the button panel removes the prompt; nothing else in the car is offered.
  const [yaw, pitch] = await view();
  await turnTo(yaw + 0.5, pitch);
  await expect(prompt).toHaveCount(0);
  await turnTo(yaw, pitch);
  await expect(title).toHaveText('Select Floor 2');
  // Press it: the label changes at once to show the floor is chosen and cannot be pressed again.
  await page.keyboard.press('KeyE');
  await expect(title).toHaveText('Floor 2 Selected');
  await expect(prompt).toHaveClass(/info/);
  await page.screenshot({ path: info.outputPath('elevator-selected.png') });
  // Face the doorway, ready to step out. The doors close and the car rides up with the player in it.
  await turnTo(Math.PI, 0.3);
  await expect.poll(async () => (await read())[1], { timeout: 10_000 }).toBeGreaterThan(1);
  await page.screenshot({ path: info.outputPath('elevator-riding.png') });
  await expect.poll(async () => (await read())[1], { timeout: 10_000 }).toBeGreaterThan(3.95);
  // On arrival the doors open: walk straight out onto floor 2.
  await holdUntil(page, 'KeyW', async () => (await read())[2] > -10.8);
  await page.screenshot({ path: info.outputPath('elevator-arrived.png') });
  const [, y, z] = await read();
  expect(z).toBeGreaterThan(-11.4);
  expect(y).toBeGreaterThan(3.9);
  expect(y).toBeLessThan(4.2);
  await page.screenshot({ path: info.outputPath('elevator-floor-2.png') });
  expect(errors).toEqual([]);
});

// Walking and clicking in a practice room. Needs the Diagnostics panel open for the server position.
function controls(page: Page) {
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
async function holdUntil(page: Page, key: string, done: () => Promise<boolean>) {
  await page.keyboard.down(key);
  try {
    for (let i = 0; i < 40 && !await done(); i++) await page.waitForTimeout(100);
  } finally {
    await page.keyboard.up(key);
  }
  await page.waitForTimeout(400);
}
const at = ([x, y, z]: number[]): Vec3 => ({ x, y, z });

// Moves the mouse while it is grabbed by the game, which turns the view (x turns, y looks up and down).
async function look(page: Page, dx: number, dy: number) {
  await grab(page);
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 40));
  await page.evaluate(([sx, sy, n]) => {
    for (let i = 0; i < n; i++) window.dispatchEvent(new PointerEvent('pointermove', { movementX: sx, movementY: sy }));
  }, [dx / steps, dy / steps, steps]);
}

// The prompt's text now, or null when there is none (without waiting for one to appear).
async function promptText(page: Page) {
  const prompt = page.getByTestId('interaction-prompt');
  return await prompt.count() ? await prompt.textContent() : null;
}

// Grabs the mouse for looking around, as the first click into the game does. That click never uses anything.
async function grab(page: Page) {
  if (await page.evaluate(() => document.pointerLockElement !== null)) return;
  const box = (await page.locator('canvas').boundingBox())!;
  const before = await promptText(page);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
  expect(await promptText(page)).toBe(before);
}

// Uses the prompt with the left mouse button. While the mouse is free, the game's first click only grabs it for
// looking around, so grab it first (and check that grabbing used nothing) when needed.
async function leftClick(page: Page) {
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
