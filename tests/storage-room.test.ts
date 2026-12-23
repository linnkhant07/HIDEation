import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import {
  HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, MAX_PLAYERS, ROOM_TYPE, STORAGE_ANIMATION_MS, deskReach, storageReach, storageUnit,
  underDrawer, workstation,
} from '@hop/shared';
import type { Box, DeskRequest, DeskSpec, MapDefinition, StoragePickup, StorageRequest, StorageSpec, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { face, faceAway } from './facing.js';

const ground: Box = { id: 'ground', center: { x: 0, y: -0.5, z: 0 }, size: { x: 30, y: 1, z: 30 }, color: '#ffffff' };
// A filing cabinet with two drawers, its front toward the spawn row at z = 5.4 (about 1 m away), and a desk with its
// drawer beside it.
const CABINET = storageUnit({
  id: 'cab', label: 'Cabinet', x: 0, bottom: 0, z: 4.25, facing: { x: 0, z: 1 }, length: 0.8, depth: 0.5, height: 0.7,
  cols: 1, rows: [1, 1], cell: () => 'drawer', frame: '#8b949c', handle: '#5d666e',
});
const DESK = workstation({ id: 'desk', label: 'Desk', x: 1.6, floor: 0, z: 3.9, width: 2, depth: 1, facing: 1 });
const DESK_DRAWER = underDrawer({
  id: 'desk-drawer', label: 'Desk · Drawer', desk: 'desk', x: 1.6 - 1 + 0.3, z: 3.9 + 0.5 - 0.02, top: 0.76, facing: 1, color: '#8b5a2b', handle: '#5d666e',
});
const [TOP, LOW] = [CABINET.storage[1], CABINET.storage[0]];
const STORAGE = [...CABINET.storage, DESK_DRAWER];
const MAP: MapDefinition = {
  id: 'storage-test', name: 'Storage test', solids: [ground, ...CABINET.boxes, ...DESK.solids],
  spawns: Array.from({ length: MAX_PLAYERS }, (_, i) => ({ x: i * 0.7, y: 0.05, z: 5.4 })),
  interactions: [], desks: [DESK.desk], storage: STORAGE,
};

type Seat = Pick<Room<unknown, PracticeState>, 'sessionId' | 'send' | 'onMessage' | 'connection' | 'leave' | 'roomId' | 'reconnectionToken' | 'reconnection'> & { state: PracticeState };
const running: Awaited<ReturnType<typeof createServer>>[] = [];
const rooms: Seat[] = [];
afterEach(async () => {
  await Promise.allSettled(rooms.splice(0).filter(room => room.connection.isOpen).map(room => room.leave()));
  await Promise.allSettled(running.splice(0).map(({ server }) => server.gracefullyShutdown(false)));
});

async function start(options: Parameters<typeof createServer>[0] = {}) {
  // Everything that can hold an item holds one, and the first fitting item type is rolled.
  const instance = await createServer({ handleSignals: false, practiceSeats: 6, lockerItemChance: 0, storageItemChance: 1, lockerRandom: () => 0, ...options });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  return `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
}
async function practice() {
  const endpoint = await start({ map: MAP });
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const guest = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(host, guest);
  await poll(() => guest.state.players.size).toBe(2);
  return { endpoint, host, guest };
}

const poll = <T>(read: () => T, timeout = 4000) => expect.poll(read, { interval: 20, timeout });
const slot = (room: Seat, spec: StorageSpec) => room.state.storage.get(spec.id)!;
const toggle = (room: Seat, spec: StorageSpec, open: boolean) => room.send('storage', { kind: 'toggle', storageId: spec.id, open } satisfies StorageRequest);
const pickup = (room: Seat, spec: StorageSpec) => room.send('storage', { kind: 'pickup', storageId: spec.id } satisfies StorageRequest);
const bag = (room: Seat, id = room.sessionId) => Array.from(room.state.bags.get(id)?.items.values() ?? []).reduce((a, b) => a + b, 0);
async function use(room: Seat, spec: StorageSpec, open: boolean) {
  await face(room, storageReach(spec));
  toggle(room, spec, open);
}
const sendDesk = (room: Seat, kind: DeskRequest['kind'], desk: DeskSpec) => room.send('desk', { kind, deskId: desk.id } satisfies DeskRequest);
const feet = (room: Seat, id = room.sessionId): Vec3 => room.state.players.get(id)!;

it('rolls only items that fit: an envelope in a desk drawer, anything in a cabinet drawer', async () => {
  const { guest } = await practice();
  expect(slot(guest, DESK_DRAWER).item).toBe('envelope');
  // With a random number of 0 the first item type is chosen, and a cabinet drawer fits it.
  expect(slot(guest, LOW).item).toBe('cardboard-box');
  for (const spec of STORAGE) expect(slot(guest, spec).open).toBe(false);
});

it('opens and closes a drawer for everyone, and ignores presses while it moves or when it is already that way', async () => {
  const { host, guest } = await practice();
  // Facing away: nothing.
  await faceAway(host, storageReach(TOP));
  toggle(host, TOP, true);
  await delay(200);
  expect(slot(guest, TOP).open).toBe(false);

  await use(host, TOP, true);
  await poll(() => slot(guest, TOP).open).toBe(true);
  expect(slot(guest, TOP).by).toBe(host.sessionId);
  // Asking for it open again changes nothing; asking for it shut at once is too soon.
  toggle(guest, TOP, true);
  toggle(host, TOP, false);
  await delay(120);
  expect(slot(host, TOP).open).toBe(true);
  expect(slot(host, TOP).by).toBe(host.sessionId);
  await delay(STORAGE_ANIMATION_MS);
  toggle(host, TOP, false);
  await poll(() => slot(guest, TOP).open).toBe(false);
});

it('lets two players at the same drawer end up seeing one state, and gives its item to only one of them', async () => {
  const { host, guest } = await practice();
  const picked: string[] = [];
  host.onMessage<StoragePickup>('pickup', message => picked.push(`host ${message.itemId}`));
  guest.onMessage<StoragePickup>('pickup', message => picked.push(`guest ${message.itemId}`));
  await Promise.all([face(host, storageReach(LOW)), face(guest, storageReach(LOW))]);
  // Both press open at once: it opens once, and stays open, because neither press asks for it shut.
  toggle(host, LOW, true);
  toggle(guest, LOW, true);
  await poll(() => slot(host, LOW).open && slot(guest, LOW).open).toBe(true);
  await delay(STORAGE_ANIMATION_MS + 100);
  expect(slot(host, LOW).open).toBe(true);
  expect(slot(guest, LOW).by).toBe(slot(host, LOW).by);
  // Both reach in: one gets the item, the other nothing.
  pickup(host, LOW);
  pickup(guest, LOW);
  await poll(() => slot(guest, LOW).item).toBe('');
  await delay(200);
  expect(bag(host, host.sessionId) + bag(host, guest.sessionId)).toBe(1);
  expect(picked).toHaveLength(1);
  expect(slot(host, LOW).item).toBe('');
});

it('takes nothing from a shut drawer, or from one out of reach', async () => {
  const { host, guest } = await practice();
  await face(host, storageReach(LOW));
  pickup(host, LOW);
  await delay(200);
  expect(slot(guest, LOW).item).not.toBe('');
  // The guest walks well away; the host opens it; the guest cannot take it from there.
  await use(host, LOW, true);
  await poll(() => slot(guest, LOW).open).toBe(true);
  guest.send('input', { x: 0, z: 1, yaw: 0, sprint: true, sneak: false, seq: 10_000 });
  for (let seq = 10_001; feet(guest).z < 9; seq++) { guest.send('input', { x: 0, z: 1, yaw: 0, sprint: true, sneak: false, seq }); await delay(34); }
  guest.send('input', { x: 0, z: 0, yaw: Math.PI, sprint: false, sneak: false, seq: 20_000 });
  await delay(150);
  pickup(guest, LOW);
  await delay(200);
  expect(slot(host, LOW).item).not.toBe('');
});

it('hides under a desk and comes out with H whether its drawer is open or shut, and keeps hiders from using drawers', async () => {
  const { host, guest } = await practice();
  for (const open of [true, false]) {
    if (open) {
      await use(guest, DESK_DRAWER, true);
      await poll(() => slot(host, DESK_DRAWER).open).toBe(true);
    }
    await face(host, deskReach(DESK.desk));
    sendDesk(host, 'hide', DESK.desk);
    await poll(() => guest.state.desks.get(DESK.desk.id)!.occupant).toBe(host.sessionId);
    // Under the desk, its drawer is out of use.
    toggle(host, DESK_DRAWER, !open);
    await delay(STORAGE_ANIMATION_MS + 100);
    expect(slot(guest, DESK_DRAWER).open).toBe(open);
    sendDesk(host, 'exit', DESK.desk);
    await poll(() => guest.state.desks.get(DESK.desk.id)!.occupant).toBe('');
    expect(Math.abs(feet(guest, host.sessionId).z - DESK.desk.center.z)).toBeGreaterThan(DESK.desk.depth / 2);
    if (open) {
      await delay(STORAGE_ANIMATION_MS);
      await use(guest, DESK_DRAWER, false);
      await poll(() => slot(host, DESK_DRAWER).open).toBe(false);
    }
  }
});

it('shows a late joiner every drawer as it is, and keeps a reconnecting player’s items', async () => {
  const { endpoint, host, guest } = await practice();
  await use(host, LOW, true);
  await poll(() => slot(guest, LOW).open).toBe(true);
  await delay(STORAGE_ANIMATION_MS);
  pickup(guest, LOW);
  await poll(() => bag(guest)).toBe(1);
  await use(host, TOP, true);
  await poll(() => slot(host, TOP).open).toBe(true);

  const late = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(late);
  await poll(() => late.state.storage.size).toBe(STORAGE.length);
  expect(slot(late, LOW)).toMatchObject({ open: true, item: '' });
  expect(slot(late, TOP)).toMatchObject({ open: true, item: 'cardboard-box' });
  expect(slot(late, DESK_DRAWER)).toMatchObject({ open: false, item: 'envelope' });

  // The guest's connection drops and comes back with its token: same player, same bag, same drawers.
  const token = guest.reconnectionToken;
  guest.reconnection.enabled = false;
  guest.connection.close();
  await delay(300);
  const back = await new Client(endpoint).reconnect<PracticeState>(token, PracticeState);
  rooms.push(back);
  expect(back.sessionId).toBe(guest.sessionId);
  await poll(() => bag(back)).toBe(1);
  expect(slot(back, LOW).open).toBe(true);
});

it('shuts every drawer and rolls new contents when a match round starts', async () => {
  // A drawer just north of the host's lobby spot (-3, 0), its front toward it.
  const spec: StorageSpec = { ...LOW, id: 'hunt-drawer', front: { x: -3, y: 0.8, z: -1.2 }, rest: { x: -3, y: 0.62, z: -1.4 } };
  const endpoint = await start({ huntMap: { ...HUNT_FIXTURE, storage: [spec] } });
  const host = await new Client(endpoint).create<HuntState>(HUNT_ROOM, { name: 'Tester', huntProtocol: HUNT_PROTOCOL }, HuntState);
  const guest = await new Client(endpoint).joinById<HuntState>(host.roomId, { name: 'Tester', huntProtocol: HUNT_PROTOCOL }, HuntState);
  rooms.push(host, guest);
  await poll(() => guest.state.players.size).toBe(2);
  const drawer = () => host.state.storage.get(spec.id)!;
  // Before the round: open it and take its item.
  await use(host, spec, true);
  await poll(() => drawer().open).toBe(true);
  await delay(STORAGE_ANIMATION_MS);
  pickup(host, spec);
  await poll(() => drawer().item).toBe('');
  await startMatch(host, guest);
  await poll(() => host.state.round.phase).not.toBe('waiting');
  await poll(() => drawer().open).toBe(false);
  expect(drawer().by).toBe('');
  expect(drawer().item).toBe('cardboard-box');
});

it('turns away an old client that does not know about drawers', async () => {
  const endpoint = await start();
  await expect(new Client(endpoint).create(HUNT_ROOM, { name: 'Tester', huntProtocol: HUNT_PROTOCOL - 1 })).rejects.toThrow();
});
