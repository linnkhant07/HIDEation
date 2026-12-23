import type { Page } from '@playwright/test';

// The way through the main menu into a room, for the browser tests.

type Room = { map?: 'Office Tower' | 'Test Map' | 'Hunt Fixture'; play?: 'match' | 'practice'; name?: string };

// Makes a room from the main menu, which is already open. The Hunt Fixture is offered only at /?fixture-map.
export async function makeRoom(page: Page, { map = 'Test Map', play = 'practice', name = 'Tester' }: Room = {}) {
  await page.getByLabel('Player Name').fill(name);
  await page.getByRole('button', { name: play === 'match' ? 'Create Private Room' : 'Practice' }).click();
  await page.getByRole('button', { name: map, exact: true }).click();
  await page.getByRole('button', { name: play === 'match' ? 'Create Room' : 'Start Practice' }).click();
}

export async function joinRoom(page: Page, code: string, name = 'Guest') {
  await page.getByLabel('Player Name').fill(name);
  await page.getByLabel('Room Code').fill(code);
  await page.getByRole('button', { name: 'Join', exact: true }).click();
}
