import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { IDLE, INTERACT_DISTANCE, ROOM_CODE_PATTERN, ROOM_TYPE } from '@hop/shared';
import { PracticeState } from '@hop/shared/state';
import { createServer } from '../packages/server/src/server.js';
import { SWITCH, TEST_MAP, WALL } from './test-map.js';

type Connection = Room<unknown, PracticeState>;
let running: Awaited<ReturnType<typeof createServer>>;
let endpoint: string;
const sessions: Connection[] = [];

beforeAll(async () => {
  running = await createServer({ handleSignals: false, map: TEST_MAP });
  await running.server.listen(0, '127.0.0.1');
  const address = running.transport.server?.address() as AddressInfo;
  endpoint = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  await Promise.allSettled(sessions.filter(room => room.connection.isOpen).map(room => room.leave()));
  await running?.server.gracefullyShutdown(false);
});

async function eventually(check: () => void, timeout = 2500) {
  const until = Date.now() + timeout;
  for (;;) {
    try { check(); return; } catch (error) {
      if (Date.now() >= until) throw error;
      await delay(20);
    }
  }
}

async function session(code?: string, name?: string): Promise<Connection> {
  const client = new Client(endpoint);
  const room = code
    ? await client.joinById<PracticeState>(code, { name }, PracticeState)
    : await client.create<PracticeState>(ROOM_TYPE, { name }, PracticeState);
  room.reconnection.enabled = false;
  sessions.push(room);
  return room;
}

it('hosts six private clients, synchronizes physics and interactions, and isolates rooms', async () => {
  const first = await session();
  expect(first.roomId).toMatch(ROOM_CODE_PATTERN);
  await expect(new Client(endpoint).join(ROOM_TYPE)).rejects.toThrow();
  const others = await Promise.all(Array.from({ length: 5 }, (_, i) => session(first.roomId, `Scout ${i + 2}`)));
  const party = [first, ...others];
  const isolated = await session(undefined, 'Other room');
  const id = first.sessionId;
  const switchId = SWITCH.id;
  const spawn = TEST_MAP.spawns[0];
  const wallFace = WALL.center.z + WALL.size.z / 2;
  await eventually(() => {
    for (const room of party) {
      expect(room.state.players.size).toBe(6);
      expect(room.state.players.get(id)?.name).toBe('Guest 1');
    }
    expect(new Set(Array.from(first.state.players.values(), player => player.slot)).size).toBe(6);
    expect(isolated.state.players.size).toBe(1);
  });
  expect(isolated.roomId).not.toBe(first.roomId);
  await expect(new Client(endpoint).joinById(first.roomId)).rejects.toThrow();

  first.send('interact', { id: switchId });
  first.send('input', { ...IDLE, x: 99, seq: 999, position: { x: 0, y: 50, z: -80 } });
  await delay(125);
  expect(first.state.interactions.get(switchId)?.uses).toBe(0);
  expect(first.state.players.get(id)?.ack).toBe(0);

  let seq = 0;
  async function drive(ticks: number) {
    for (let tick = 0; tick < ticks; tick++) {
      first.send('input', { ...IDLE, z: -1, seq: ++seq });
      await eventually(() => expect(first.state.players.get(id)?.ack).toBe(seq));
    }
  }

  await drive(20);
  await eventually(() => {
    for (const room of party) expect(room.state.players.get(id)?.z).toBeLessThan(SWITCH.position.z + INTERACT_DISTANCE);
  });
  first.send('interact', { id: switchId });
  await eventually(() => {
    for (const room of party) {
      expect(room.state.interactions.get(switchId)?.active).toBe(true);
      expect(room.state.interactions.get(switchId)?.by).toBe(id);
    }
  });
  expect(isolated.state.interactions.get(switchId)?.active).toBe(false);
  expect(isolated.state.players.has(id)).toBe(false);

  await drive(55);
  await eventually(() => {
    for (const room of party) {
      const player = room.state.players.get(id)!;
      expect(player.ack).toBe(seq);
      expect(player.z).toBeGreaterThan(wallFace);
      expect(player.z).toBeLessThan(wallFace + 0.5);
      expect(player.x).toBeCloseTo(spawn.x, 2);
    }
  });
  await others[4].leave();
  await eventually(() => expect(first.state.players.size).toBe(5));
  const replacement = await session(first.roomId, 'Replacement');
  await eventually(() => expect(replacement.state.players.size).toBe(6));
}, 18_000);
