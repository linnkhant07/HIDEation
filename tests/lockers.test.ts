import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import { HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, IDLE, MAX_PLAYERS, ROOM_TYPE, lockerGrid } from '@hop/shared';
import type { LockerPickup, LockerRequest, MapDefinition, Movement, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';

// A 3 x 2 bank of small lockers facing the spawn row at z = 6.
const BANK = (frontZ: number, x = 0) => lockerGrid({
  id: 'bank', x, bottom: 0, frontZ, facing: 1, cols: 3, rows: 2,
  cellWidth: 0.8, cellHeight: 0.4, depth: 0.8, frame: '#cccccc', doorColor: () => '#cc3333',
});
const PRACTICE_BANK = BANK(4.6);
const PRACTICE_MAP: MapDefinition = {
  id: 'locker-test', name: 'Locker test',
  solids: [{ id: 'ground', center: { x: 0, y: -0.5, z: 0 }, size: { x: 30, y: 1, z: 30 }, color: '#ffffff' }, ...PRACTICE_BANK.solids],
  spawns: Array.from({ length: MAX_PLAYERS }, (_, i) => ({ x: i, y: 0.05, z: 6 })),
  interactions: [],
  lockers: PRACTICE_BANK.lockers,
};
// In the fixture arena the bank stands just north of the first lobby spawns at x = -3 and -2.
const HUNT_BANK = BANK(-1.4, -2.6);
const HUNT_MAP = { ...HUNT_FIXTURE, solids: [...HUNT_FIXTURE.solids, ...HUNT_BANK.solids], lockers: HUNT_BANK.lockers };

// Practice and match rooms share the locker state, so the helpers accept either.
type Seat = Pick<Room<unknown, PracticeState>, 'sessionId' | 'send' | 'connection' | 'leave'> & { state: PracticeState };
const running: Awaited<ReturnType<typeof createServer>>[] = [];
const rooms: Seat[] = [];
afterEach(async () => {
  await Promise.allSettled(rooms.splice(0).filter(room => room.connection.isOpen).map(room => room.leave()));
  await Promise.allSettled(running.splice(0).map(({ server }) => server.gracefullyShutdown(false)));
});

async function start(options: Parameters<typeof createServer>[0]) {
  let draws = 0;
  const instance = await createServer({ handleSignals: false, practiceSeats: 6, lockerItemChance: 1, lockerRandom: () => (draws++ % 10) / 10, ...options });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  return `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
}

const poll = <T>(read: () => T, timeout = 3000) => expect.poll(read, { interval: 20, timeout });
const send = (room: Seat, request: LockerRequest) => room.send('locker', request);
const slot = (room: Seat, id: string) => room.state.lockers.get(id);
const bag = (room: Seat) => Object.fromEntries(room.state.bags.get(room.sessionId)?.items ?? []);

it('shares locker doors and contents between players, gives each item to one player once, and checks reach', async () => {
  const endpoint = await start({ map: PRACTICE_MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  rooms.push(host);
  const guests = [];
  for (let i = 0; i < 5; i++) {
    const guest = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
    rooms.push(guest);
    guests.push(guest);
  }
  const [near, , , , far] = guests;
  await poll(() => far.state.players.size).toBe(MAX_PLAYERS);
  const [first, below, beside] = PRACTICE_BANK.lockers.map(locker => locker.id);
  const contents = PRACTICE_BANK.lockers.map(locker => slot(host, locker.id)?.item);
  expect(contents.every(Boolean)).toBe(true);
  await poll(() => PRACTICE_BANK.lockers.map(locker => slot(far, locker.id)?.item)).toEqual(contents);

  const pickups: LockerPickup[] = [];
  host.onMessage<LockerPickup>('pickup', value => pickups.push(value));
  send(host, { kind: 'toggle', lockerId: first });
  for (const room of rooms) await poll(() => slot(room, first)?.open).toBe(true);
  expect(slot(far, below)?.open).toBe(false);
  expect(slot(far, beside)?.open).toBe(false);
  expect(slot(far, first)?.by).toBe(host.sessionId);

  // The player at the far end of the row is out of reach and cannot touch the bank.
  send(far, { kind: 'toggle', lockerId: beside });
  await delay(450);
  send(far, { kind: 'pickup', lockerId: first });
  await delay(150);
  expect(slot(host, beside)?.open).toBe(false);
  expect(slot(host, first)?.item).toBe(contents[0]);

  // Two players grab the same item at once: only one gets it.
  send(host, { kind: 'pickup', lockerId: first });
  send(near, { kind: 'pickup', lockerId: first });
  await poll(() => slot(far, first)?.item).toBe('');
  await poll(() => bag(host)).toEqual({ [contents[0]!]: 1 });
  await poll(() => pickups).toEqual([{ lockerId: first, itemId: contents[0] }]);
  await delay(150);
  expect(bag(near)).toEqual({});

  // Close and reopen: still empty, and the bag keeps its item.
  send(host, { kind: 'toggle', lockerId: first });
  await poll(() => slot(far, first)?.open).toBe(false);
  await delay(450);
  send(near, { kind: 'toggle', lockerId: first });
  await poll(() => slot(far, first)?.open).toBe(true);
  expect(slot(far, first)?.item).toBe('');
  expect(bag(host)).toEqual({ [contents[0]!]: 1 });
  expect(slot(far, below)?.item).toBe(contents[1]);
});

it('lets both match teams search lockers and starts every round with fresh lockers and empty bags', async () => {
  const endpoint = await start({
    huntMap: HUNT_MAP, huntRules: { headStartSeconds: 0, huntSeconds: 60 }, huntRandomIndex: () => 0,
  });
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
  const host = await new Client(endpoint).create<HuntState>(HUNT_ROOM, options, HuntState);
  const other = await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState);
  rooms.push(host, other);
  await poll(() => host.state.players.size).toBe(2);
  const [first, second] = HUNT_BANK.lockers.map(locker => locker.id);

  // In the lobby, the host takes an item.
  send(host, { kind: 'toggle', lockerId: first });
  await poll(() => slot(host, first)?.open).toBe(true);
  await delay(450);
  send(host, { kind: 'pickup', lockerId: first });
  await poll(() => Object.keys(bag(host)).length).toBe(1);
  expect(slot(host, first)?.item).toBe('');

  await startMatch(host, other);
  await poll(() => host.state.round.phase).toBe('hunting');
  await poll(() => bag(host)).toEqual({});
  expect(slot(host, first)?.open).toBe(false);
  expect(slot(host, first)?.item).not.toBe('');

  // The seeker walks from its spawn to the bank and opens a locker during the hunt.
  const seeker = [host, other].find(room => room.state.round.participants.get(room.sessionId)?.team === 'seeker')!;
  const hider = seeker === host ? other : host;
  await walkTo(seeker, { x: HUNT_BANK.lockers[2].front.x, y: 0, z: -0.2 });
  send(seeker, { kind: 'toggle', lockerId: second });
  await poll(() => slot(hider, second)?.open).toBe(true);
  send(hider, { kind: 'toggle', lockerId: first });
  await poll(() => slot(seeker, first)?.open).toBe(true);
});

async function walkTo(room: Seat, goal: Vec3) {
  let seq = 0;
  const input = (value: Partial<Movement>) => room.send('input', { ...IDLE, ...value, seq: ++seq });
  for (let i = 0; i < 150; i++) {
    const from = room.state.players.get(room.sessionId)!;
    const dx = goal.x - from.x;
    const dz = goal.z - from.z;
    const gap = Math.hypot(dx, dz);
    if (gap < 0.3) { input({}); return; }
    const scale = 1 / Math.max(gap, 0.85);
    input({ x: dx * scale, z: dz * scale });
    await delay(34);
  }
  throw new Error(`Player did not reach (${goal.x}, ${goal.z})`);
}
