import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { DEFAULT_LOOK, IDLE, INTERACT_DISTANCE, MAX_PLAYERS, ROOM_CODE_PATTERN, ROOM_TYPE, unpackLook } from '@hop/shared';
import { PracticeState } from '@hop/shared/state';
import { createServer } from '../packages/server/src/server.js';
import { SWITCH, TEST_MAP, WALL } from './test-map.js';

type Connection = Room<unknown, PracticeState>;
let running: Awaited<ReturnType<typeof createServer>>;
let endpoint: string;
const sessions: Connection[] = [];

beforeAll(async () => {
  running = await createServer({ handleSignals: false, practiceSeats: 6, map: TEST_MAP });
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

async function session(code?: string, name: string = 'Tester', look?: unknown): Promise<Connection> {
  const client = new Client(endpoint);
  const room = code
    ? await client.joinById<PracticeState>(code, { name, look }, PracticeState)
    : await client.create<PracticeState>(ROOM_TYPE, { name, look }, PracticeState);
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
      expect(room.state.players.get(id)?.name).toBe('Tester');
    }
    expect(new Set(Array.from(first.state.players.values(), player => player.slot)).size).toBe(6);
    expect(isolated.state.players.size).toBe(1);
  });
  expect(isolated.roomId).not.toBe(first.roomId);
  await expect(new Client(endpoint).joinById(first.roomId, { name: 'Seventh' })).rejects.toThrow();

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

it('shows everyone the look each player chose, and gives the rest a tracksuit nobody else wears', async () => {
  const chosen = { ...DEFAULT_LOOK, character: 'OWN', hair: 'Long', hairColor: '#8a3fd1', outerColor: '#1f55cc', bottoms: 'Jeans', bottomsColor: '#24262b' } as const;
  const first = await session(undefined, 'Ark', chosen);
  // The same jacket may be chosen twice. What the game does not offer is left out, not refused.
  const twin = await session(first.roomId, 'Linn', { character: 'LKTY', outerColor: '#1f55cc', shoes: 'url(x)', hat: 'Giraffe', extra: 'x'.repeat(5000) });
  const rest: Connection[] = [];
  for (let i = 2; i < MAX_PLAYERS; i++) rest.push(await session(first.roomId, undefined, i === 2 ? 'nonsense' : undefined));
  for (const room of [first, twin, ...rest]) await eventually(() => {
    expect(room.state.players.size).toBe(MAX_PLAYERS);
    const look = (id: string) => unpackLook(room.state.players.get(id)!.look);
    expect(look(first.sessionId)).toEqual(chosen);
    expect(look(twin.sessionId)).toEqual({ ...DEFAULT_LOOK, character: 'LKTY', outerColor: '#1f55cc' });
    const random = rest.map(other => look(other.sessionId));
    expect(new Set(['#1f55cc', ...random.map(({ outerColor }) => outerColor)]).size).toBe(MAX_PLAYERS - 1);
    for (const one of random) expect(one).toEqual({ ...DEFAULT_LOOK, outerColor: one.outerColor, bottomsColor: one.outerColor });
  });
});

it('lets nobody in without a name', async () => {
  const room = await session();
  for (const name of [undefined, '', '   ', '유재석', 7]) {
    await expect(new Client(endpoint).create(ROOM_TYPE, { name }), String(name)).rejects.toThrow(/player name/);
    await expect(new Client(endpoint).joinById(room.roomId, { name }), String(name)).rejects.toThrow(/player name/);
  }
});
