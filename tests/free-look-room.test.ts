import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterEach, expect, it } from 'vitest';
import { FREE_LOOK_YAW, IDLE, LOOK_PITCH, ROOM_TYPE } from '@hop/shared';
import type { InputFrame } from '@hop/shared';
import { PracticeState } from '@hop/shared/state';
import { createServer } from '../packages/server/src/server.js';
import { nextSeq } from './facing.js';

const running: Awaited<ReturnType<typeof createServer>>[] = [];
const rooms: Room<unknown, PracticeState>[] = [];
afterEach(async () => {
  await Promise.allSettled(rooms.splice(0).filter(room => room.connection.isOpen).map(room => room.leave()));
  await Promise.allSettled(running.splice(0).map(({ server }) => server.gracefullyShutdown(false)));
});
const poll = <T>(read: () => T) => expect.poll(read, { interval: 20, timeout: 4000 });

it('shows everyone where each player looks, within limits, while they walk the way their body faces', async () => {
  const instance = await createServer({ handleSignals: false, practiceSeats: 6, lockerItemChance: 0 });
  running.push(instance);
  await instance.server.listen(0, '127.0.0.1');
  const endpoint = `http://127.0.0.1:${(instance.transport.server!.address() as AddressInfo).port}`;
  const host = await new Client(endpoint).create<PracticeState>(ROOM_TYPE, { name: 'Tester' }, PracticeState);
  const guest = await new Client(endpoint).joinById<PracticeState>(host.roomId, { name: 'Tester' }, PracticeState);
  rooms.push(host, guest);
  await poll(() => guest.state.players.size).toBe(2);
  await poll(() => host.state.players.size).toBe(2);
  const send = (room: typeof host, value: Partial<InputFrame>) => room.send('input', { ...IDLE, ...value, seq: nextSeq(room) });
  const seen = (by: typeof host, who: typeof host) => by.state.players.get(who.sessionId)!;
  const before = { x: seen(host, host).x, z: seen(host, host).z };

  // Both at once: the host walks north looking back over one shoulder, the guest stands looking up the other way.
  for (let i = 0; i < 20; i++) {
    send(host, { z: -1, yaw: 0, headYaw: 1.9, pitch: 0.3 });
    send(guest, { yaw: 0, headYaw: -0.7, pitch: -0.5 });
    await delay(34);
  }
  await poll(() => seen(guest, host).headYaw).toBeCloseTo(1.9, 3);
  await poll(() => seen(host, guest).headYaw).toBeCloseTo(-0.7, 3);
  expect(seen(guest, host).pitch).toBeCloseTo(0.3, 3);
  expect(seen(host, guest).pitch).toBeCloseTo(-0.5, 3);
  expect([seen(guest, host).yaw, seen(host, guest).yaw]).toEqual([0, 0]);
  expect(seen(guest, host).z).toBeLessThan(before.z - 0.8);
  expect(seen(guest, host).x).toBeCloseTo(before.x, 2);

  // A client that asks for more than a neck and shoulders allow is held to it; nonsense is ignored.
  send(host, { headYaw: 3.1, pitch: 1.5 });
  await poll(() => seen(guest, host).headYaw).toBeCloseTo(FREE_LOOK_YAW, 3);
  expect(seen(guest, host).pitch).toBeCloseTo(LOOK_PITCH, 3);
  send(host, { headYaw: 9 });
  await delay(200);
  expect(seen(guest, host).headYaw).toBeCloseTo(FREE_LOOK_YAW, 3);
  send(host, {});
  await poll(() => seen(guest, host).headYaw).toBe(0);
});
