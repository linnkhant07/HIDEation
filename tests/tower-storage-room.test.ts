import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import {
  STORAGE_ANIMATION_MS, TOWER_MAP, TOWER_ROOM, deskExitSpots, deskReach, distance, floorY, lockerReach, storageReach,
} from '@hop/shared';
import type { DeskSpec, LockerSpec, MapDefinition, StorageSpec, Vec3 } from '@hop/shared';
import { PracticeState } from '@hop/shared/state';
import { createServer } from '../packages/server/src/server.js';
import { face } from './facing.js';

// The Office Building's own furniture, level by level, in a real room with six players: each piece opens, holds an item
// and shuts for everyone alike, and H still hides a player under a desk and in a locker beside them.
const LEVELS: { level: number; pieces: string[] }[] = [
  { level: 1, pieces: ['filing', 'kitchen', 'fridge', 'bookcase'] },
  { level: 2, pieces: ['filing', 'kitchen', 'cupboard', 'fridge'] },
  { level: 3, pieces: ['bookcase', 'sideboard', 'kitchen', 'filing'] },
  { level: 4, pieces: ['rack', 'workbench', 'toolchest', 'cupboard'] },
  { level: 5, pieces: ['vending', 'arcade', 'kitchen', 'workbench'] },
  { level: 6, pieces: ['comms', 'cupboard', 'toolchest', 'gardenbox'] },
];

type Seat = Room<unknown, PracticeState>;
let running: Awaited<ReturnType<typeof createServer>> | undefined;
const rooms: Seat[] = [];
afterEach(async () => {
  await Promise.allSettled(rooms.splice(0).filter(room => room.connection.isOpen).map(room => room.leave()));
  await running?.server.gracefullyShutdown(false);
  running = undefined;
});
const poll = <T>(read: () => T, message?: string) => expect.poll(read, { interval: 20, timeout: 5000, message });
const levelOf = (y: number) => Math.floor((y + 0.5) / 4) + 1;

// Whether a player can stand here, clear of everything solid.
const free = (p: Pick<Vec3, 'x' | 'z'>, floor: number) => !TOWER_MAP.solids.some(({ center, size }) =>
  Math.abs(center.x - p.x) < size.x / 2 + 0.36 && Math.abs(center.z - p.z) < size.z / 2 + 0.36 &&
  center.y + size.y / 2 > floor + 0.05 && center.y - size.y / 2 < floor + 1.8);
function inFront(spec: StorageSpec, floor: number) {
  for (const out of [0.9, 1.1, 1.3, 0.7, 1.5]) for (const along of [0, 0.3, -0.3]) {
    const p = { x: spec.front.x + spec.facing.x * out + spec.facing.z * along, z: spec.front.z + spec.facing.z * out + spec.facing.x * along };
    if (free(p, floor)) return p;
  }
  return undefined;
}

it.each(LEVELS)('level $level: six players see the same drawers, doors and items, and H still hides', async ({ level, pieces }) => {
  const floor = floorY(level);
  const storage = TOWER_MAP.storage!.filter(spec => levelOf(spec.front.y) === level);
  // One opening of each kind of piece, with room to stand in front of it.
  const subjects = pieces.map(kind => {
    const spec = storage.find(entry => !entry.desk && entry.id.split('-')[1] === kind && inFront(entry, floor));
    if (!spec) throw new Error(`No ${kind} to stand at on level ${level}`);
    return spec;
  });
  const deskSpot = (desk: DeskSpec) => {
    const drawer = storage.find(spec => spec.desk === desk.id)!;
    return deskExitSpots(desk).find(p => free(p, floor) && [deskReach(desk), storageReach(drawer)].every(goal => distance({ ...p, y: p.y + 1 }, goal) < 1.9));
  };
  const desk = TOWER_MAP.desks!.find(entry => levelOf(entry.center.y) === level && storage.some(spec => spec.desk === entry.id) && deskSpot(entry))!;
  const drawer = storage.find(spec => spec.desk === desk.id)!;
  const lockerSpot = (locker: LockerSpec) => ({ x: locker.front.x, z: locker.front.z + locker.facing });
  const locker = TOWER_MAP.lockers!.find(entry => entry.hideable && levelOf(entry.front.y - 1) === level && free(lockerSpot(entry), floor))!;

  const spots = [deskSpot(desk)!, lockerSpot(locker), ...subjects.map(spec => inFront(spec, floor)!)];
  const towerMap: MapDefinition = { ...TOWER_MAP, spawns: TOWER_MAP.spawns.map((spawn, i) => spots[i] ? { x: spots[i].x, y: floor + 0.06, z: spots[i].z } : spawn) };
  // Everything that can hold an item holds one.
  running = await createServer({ handleSignals: false, practiceSeats: 6, towerMap, lockerItemChance: 0, storageItemChance: 1 });
  await running.server.listen(0, '127.0.0.1');
  const endpoint = `http://127.0.0.1:${(running.transport.server!.address() as AddressInfo).port}`;
  const first = await new Client(endpoint).create<PracticeState>(TOWER_ROOM, { name: 'Tester' }, PracticeState);
  rooms.push(first);
  for (let i = 1; i < spots.length; i++) rooms.push(await new Client(endpoint).joinById<PracticeState>(first.roomId, { name: 'Tester' }, PracticeState));
  await poll(() => rooms.every(room => room.state.players.size === spots.length)).toBe(true);
  await delay(300);

  const slots = (id: string) => rooms.map(room => { const { open, item } = room.state.storage.get(id)!; return `${open} ${item}`; });
  const bag = (room: Seat) => Array.from(first.state.bags.get(room.sessionId)?.items.values() ?? []).reduce((a, b) => a + b, 0);
  const same = (id: string, want: string) => poll(() => [...new Set(slots(id))], id).toEqual([want]);
  // Opens it, takes its item and shuts it again, checking after each step that all the players see the same.
  const use = async (room: Seat, spec: StorageSpec) => {
    const item = first.state.storage.get(spec.id)!.item;
    expect(item, spec.id).not.toBe('');
    if (spec.desk) expect(item).toBe('envelope');
    const had = bag(room);
    await face(room, storageReach(spec));
    room.send('storage', { kind: 'toggle', storageId: spec.id, open: true });
    await same(spec.id, `true ${item}`);
    await delay(STORAGE_ANIMATION_MS + 50);
    room.send('storage', { kind: 'pickup', storageId: spec.id });
    await same(spec.id, 'true ');
    await poll(() => bag(room), `${spec.id} in the bag`).toBe(had + 1);
    room.send('storage', { kind: 'toggle', storageId: spec.id, open: false });
    await same(spec.id, 'false ');
  };
  const [hider, locked, ...users] = rooms;
  await Promise.all(subjects.map((spec, i) => use(users[i], spec)));

  // The desk: its drawer, then H under it and out again with the drawer shut and with it open.
  await use(hider, drawer);
  for (const open of [false, true]) {
    await face(hider, storageReach(drawer));
    await delay(STORAGE_ANIMATION_MS);
    if (open) hider.send('storage', { kind: 'toggle', storageId: drawer.id, open });
    await same(drawer.id, `${open} `);
    await face(hider, deskReach(desk));
    hider.send('desk', { kind: 'hide', deskId: desk.id });
    await poll(() => rooms.every(room => room.state.desks.get(desk.id)!.occupant === hider.sessionId), 'under the desk').toBe(true);
    await delay(200);
    hider.send('desk', { kind: 'exit', deskId: desk.id });
    await poll(() => rooms.every(room => room.state.desks.get(desk.id)!.occupant === ''), 'out from the desk').toBe(true);
    await delay(200);
    const { x, z } = first.state.players.get(hider.sessionId)!;
    expect(free({ x, z }, floor) || Math.abs(z - desk.center.z) > desk.depth / 2 || Math.abs(x - desk.center.x) > desk.width / 2).toBe(true);
  }

  // The locker: open it, hide in it, come out.
  await face(locked, lockerReach(locker));
  locked.send('locker', { kind: 'toggle', lockerId: locker.id });
  await poll(() => first.state.lockers.get(locker.id)!.open, 'locker open').toBe(true);
  await delay(600);
  locked.send('locker', { kind: 'hide', lockerId: locker.id });
  await poll(() => rooms.every(room => room.state.lockers.get(locker.id)!.occupant === locked.sessionId), 'in the locker').toBe(true);
  await delay(600);
  locked.send('locker', { kind: 'exit', lockerId: locker.id });
  await poll(() => rooms.every(room => room.state.lockers.get(locker.id)!.occupant === ''), 'out of the locker').toBe(true);
}, 60_000);
