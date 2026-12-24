import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

// The way through the main menu into a room, for the browser tests.

type Room = { map?: 'Office Building' | 'Test Map' | 'Hunt Fixture'; play?: 'match' | 'practice'; name?: string };

// Makes a room from the main menu, which is already open. The Hunt Fixture is offered only at /?fixture-map.
export async function makeRoom(page: Page, { map = 'Test Map', play = 'practice', name = 'Tester' }: Room = {}) {
  await page.getByLabel('Player Name').fill(name);
  await page.getByRole('button', { name: play === 'match' ? 'Create Private Room' : 'Practice' }).click();
  await page.getByRole('button', { name: map, exact: true }).click();
  await page.getByRole('button', { name: play === 'match' ? 'Select Map' : 'Practice' }).click();
}

export async function joinRoom(page: Page, code: string, name = 'Guest') {
  await page.getByLabel('Player Name').fill(name);
  await page.getByLabel('Room Code').fill(code);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
}

// The code of the practice room this page is in. Practice is for one player and never shows its code; the server these
// tests run on lets a second player in (HOP_PRACTICE_SEATS), so that two can meet without playing a round.
export async function practiceCode(page: Page) {
  const read = () => page.evaluate(() => sessionStorage.getItem('hop.reconnect')?.split(':')[0]);
  // The server builds the tower for each new room: about six seconds with nothing else running.
  await expect.poll(read, { timeout: 30_000 }).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
  return (await read())!;
}
