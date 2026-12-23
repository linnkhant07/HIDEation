import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { expect, it } from 'vitest';
import {
  HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, IDLE, MAX_PLAYERS, SEEKER_SPEEDS, SIM_HZ, distance,
} from '@hop/shared';
import type { DepthNotice, HuntAction, Movement, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { yawToward } from './facing.js';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';

type Connection = Room<unknown, HuntState>;

function testPlayer(room: Connection) {
  let seq = 0;
  return {
    room,
    id: room.sessionId,
    position: () => room.state.players.get(room.sessionId)!,
    action(value: HuntAction) { room.send('hunt', value); },
    input(value: Partial<Movement>) { room.send('input', { ...IDLE, ...value, seq: ++seq }); return seq; },
  };
}

type Pilot = ReturnType<typeof testPlayer>;
const poll = <T>(read: () => T, timeout = 3500) => expect.poll(read, { interval: 20, timeout });

async function turnTo(pilot: Pilot, target: Vec3) {
  const turned = pilot.input({ yaw: yawToward(pilot.position(), target) });
  await poll(() => pilot.position().ack).toBeGreaterThanOrEqual(turned);
}

async function walkTo(pilot: Pilot, goal: Vec3) {
  for (let i = 0; i < 100; i++) {
    const from = pilot.position();
    const dx = goal.x - from.x;
    const dz = goal.z - from.z;
    const gap = Math.hypot(dx, dz);
    if (gap < 0.33) return;
    const scale = 1 / Math.max(gap, 0.85);
    pilot.input({ x: dx * scale, z: dz * scale, sprint: gap > 0.85 });
    await delay(34);
  }
  throw new Error(`Player did not reach fixture target (${goal.x}, ${goal.z})`);
}

it('plays a six-client round through capture, confiscation, recovery, rescue, escape, scoring and a second round', async () => {
  let randomDraws = 0;
  const { server, transport } = await createServer({
    handleSignals: false,
    huntRules: { headStartSeconds: 1.25, huntSeconds: 23, protectionSeconds: 2, resultSeconds: 1.5 },
    huntRandomIndex: max => randomDraws++ < 8 ? max - 1 : 0,
  });
  const connections: Connection[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const { port } = transport.server!.address() as AddressInfo;
    const endpoint = `http://127.0.0.1:${port}`;
    const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
    const first = await new Client(endpoint).create<HuntState>(HUNT_ROOM, options, HuntState);
    connections.push(first);
    await expect(new Client(endpoint).joinById(first.roomId)).rejects.toThrow();
    for (let i = 1; i < MAX_PLAYERS; i++) {
      connections.push(await new Client(endpoint).joinById<HuntState>(first.roomId, options, HuntState));
    }
    const pilots = connections.map(testPlayer);
    const [host, , captive, rescuer, , seeker] = pilots;
    const round = () => first.state.round;
    await poll(() => first.state.players.size).toBe(MAX_PLAYERS);
    expect(first.state.mapId).toBe(HUNT_FIXTURE.id);
    expect(first.state.phase).toBe('hunt');
    await poll(() => round().hostId).toBe(host.id);
    rescuer.action({ kind: 'start' });
    await delay(120);
    expect(round().phase).toBe('waiting');

    await startMatch(first, ...connections.slice(1));
    expect(round().phase).toBe('head-start');
    await poll(() => seeker.room.state.round.phase).toBe('head-start');
    expect(Array.from(round().participants.values()).filter(entry => entry.team === 'seeker')).toHaveLength(2);
    expect(Array.from(round().participants.values()).filter(entry => entry.team === 'hider')).toHaveLength(4);
    expect(round().remainingMs).toBeGreaterThan(0);
    expect(round().items.size).toBe(4);
    expect(round().openExits).toHaveLength(2);
    expect(new Set(round().openExits).size).toBe(2);
    const firstItems = Array.from(round().items.keys()).sort();
    const firstExits = Array.from(round().openExits).sort();
    const held = { x: seeker.position().x, z: seeker.position().z };
    const attempted = seeker.input({ z: -1, sprint: true });
    await poll(() => seeker.position().ack).toBe(attempted);
    expect(seeker.position().x).toBeCloseTo(held.x, 3);
    expect(seeker.position().z).toBeCloseTo(held.z, 3);
    expect(seeker.position().movement).toBe('idle');
    await poll(() => round().phase).toBe('hunting');

    const modeSamples: Array<{ movement: string; speed: number }> = [];
    const observe = (state: HuntState) => {
      const player = state.players.get(seeker.id)!;
      modeSamples.push({ movement: player.movement, speed: player.speed });
    };
    first.onStateChange(observe);
    for (let i = 0; i < 6; i++) {
      seeker.input({ z: -1, sprint: true, sneak: true });
      await delay(34);
    }
    for (let i = 0; i < 6; i++) {
      seeker.input({ z: -1, sprint: true });
      await delay(34);
    }
    first.onStateChange.remove(observe);
    expect(modeSamples.some(sample => sample.movement === 'sneak' && Math.abs(sample.speed - SEEKER_SPEEDS.sneak) < 0.05)).toBe(true);
    expect(modeSamples.some(sample => sample.movement === 'run' && Math.abs(sample.speed - SEEKER_SPEEDS.run) < 0.05)).toBe(true);

    const item = HUNT_FIXTURE.itemSpawns.find(spot => round().items.has(spot.id) &&
      Math.hypot(spot.position.x - captive.position().x, spot.position.z - captive.position().z) < 1.5)!;
    expect(item).toBeDefined();
    captive.action({ kind: 'pickup', targetId: item.id });
    await poll(() => round().items.get(item.id)?.ownerId).toBe(captive.id);
    expect(Array.from(round().participants.get(captive.id)!.inventory)).toEqual([item.id]);
    seeker.action({ kind: 'tag', targetId: captive.id });
    await delay(120);
    expect(round().participants.get(captive.id)?.status).toBe('active');

    await walkTo(seeker, captive.position());
    await turnTo(seeker, captive.position());
    seeker.action({ kind: 'tag', targetId: captive.id });
    await poll(() => round().participants.get(captive.id)?.status).toBe('jailed');
    expect(round().captures).toBe(1);
    expect(distance(first.state.players.get(captive.id)!, HUNT_FIXTURE.jailSpawn)).toBeLessThan(0.1);
    expect(round().participants.get(captive.id)?.inventory).toHaveLength(0);
    expect(round().items.get(item.id)?.status).toBe('confiscated');
    // A jailed hider walks around the cell but cannot leave through its open front (z = 2.2).
    const jailed = { x: captive.position().x, z: captive.position().z };
    const sideStep = captive.input({ x: 1 });
    await poll(() => captive.position().ack).toBe(sideStep);
    expect(captive.position().x).toBeGreaterThan(jailed.x + 0.05);
    let escapeTry = 0;
    // About half a second of sprinting at the open front: far more than the 0.8 m to it.
    for (let i = 0; i < 15; i++) {
      escapeTry = captive.input({ z: -1, sprint: true });
      await delay(34);
    }
    await poll(() => captive.position().ack).toBe(escapeTry);
    expect(captive.position().z).toBeGreaterThan(2.2 + 0.05 + 0.3);

    await walkTo(rescuer, HUNT_FIXTURE.locker);
    rescuer.action({ kind: 'recover', targetId: item.id });
    await poll(() => round().items.get(item.id)?.ownerId).toBe(rescuer.id);
    expect(Array.from(round().participants.get(rescuer.id)!.inventory)).toEqual([item.id]);

    const rescueNotices: string[] = [];
    const nearbyLatches: number[] = [];
    const distantLatches: number[] = [];
    rescuer.room.onMessage<DepthNotice>('notice', notice => rescueNotices.push(notice.text));
    seeker.room.onMessage<{ volume: number }>('rescue-latch', value => nearbyLatches.push(value.volume));
    host.room.onMessage<{ volume: number }>('rescue-latch', value => distantLatches.push(value.volume));
    rescuer.room.onMessage('rescue-latch', () => {});
    captive.room.onMessage('rescue-latch', () => {});
    captive.room.onMessage('notice', () => {});

    const startRescue = async () => {
      const yaw = yawToward(rescuer.position(), HUNT_FIXTURE.rescue);
      const ack = rescuer.input({ yaw });
      await poll(() => rescuer.position().ack).toBe(ack);
      rescuer.action({ kind: 'rescue', targetId: captive.id });
    };

    await Promise.all([
      walkTo(rescuer, HUNT_FIXTURE.rescue), walkTo(seeker, HUNT_FIXTURE.release),
      walkTo(host, { x: -8, y: 0, z: 1 }),
    ]);
    await startRescue();
    await poll(() => nearbyLatches.length).toBe(1);
    expect(nearbyLatches[0]).toBeGreaterThan(0);
    expect(distantLatches).toEqual([]);
    await walkTo(rescuer, { x: 1.3, y: 0, z: HUNT_FIXTURE.rescue.z });
    await poll(() => rescueNotices.at(-1)).toBe('Rescue interrupted.');
    expect(round().participants.get(captive.id)?.status).toBe('jailed');
    expect(round().rescues).toBe(0);

    await walkTo(rescuer, HUNT_FIXTURE.rescue);
    await startRescue();
    await poll(() => nearbyLatches.length).toBe(2);
    const startedAt = round().tick;
    rescuer.action({ kind: 'rescue', targetId: captive.id });
    await poll(() => round().tick).toBeGreaterThanOrEqual(startedAt + SIM_HZ);
    expect(round().participants.get(captive.id)?.status).toBe('jailed');
    await poll(() => round().participants.get(captive.id)?.status).toBe('active');
    expect(nearbyLatches).toHaveLength(2);
    expect(round().rescues).toBe(1);
    expect(round().participants.get(captive.id)!.protectedUntilTick).toBeGreaterThan(round().tick);
    seeker.action({ kind: 'tag', targetId: captive.id });
    await delay(150);
    expect(round().captures).toBe(1);
    const protectionEnds = round().participants.get(captive.id)!.protectedUntilTick;
    await poll(() => round().tick).toBeGreaterThanOrEqual(protectionEnds);
    await turnTo(seeker, captive.position());
    seeker.action({ kind: 'tag', targetId: captive.id });
    await poll(() => round().captures).toBe(2);

    const closed = HUNT_FIXTURE.exits.find(exit => !round().openExits.includes(exit.id))!;
    await walkTo(rescuer, closed.position);
    rescuer.action({ kind: 'escape', targetId: closed.id });
    await delay(120);
    expect(round().participants.get(rescuer.id)?.status).toBe('active');
    expect(round().items.get(item.id)?.ownerId).toBe(rescuer.id);

    const open = HUNT_FIXTURE.exits.find(exit => round().openExits.includes(exit.id) && exit !== closed)!;
    await walkTo(rescuer, open.position);
    rescuer.action({ kind: 'escape', targetId: open.id });
    await poll(() => round().participants.get(rescuer.id)?.status).toBe('escaped');
    expect(round().escapes).toBe(1);
    expect(round().items.get(item.id)?.status).toBe('spent');

    await poll(() => round().phase, 21_000).toBe('finished');
    for (const room of connections) {
      await poll(() => room.state.round.winner).toBe('hider');
      expect(room.state.round.hiderScore).toBe(1);
      expect(room.state.round.remainingMs).toBe(0);
    }

    // The result stays up for a moment. Then everyone is back in the lobby, and gets ready again for the next round.
    expect(round().phase).toBe('finished');
    await poll(() => round().phase).toBe('waiting');
    expect(Array.from(round().seats.values()).some(seat => seat.ready)).toBe(false);
    expect(round().participants.size + round().items.size + round().openExits.length).toBe(0);
    await startMatch(first, ...connections.slice(1));
    expect(round().number).toBe(2);
    expect(round().phase).toBe('head-start');
    expect(round().captures + round().rescues + round().escapes).toBe(0);
    expect(round().hiderScore).toBe(1);
    expect(Array.from(round().items.keys()).sort()).not.toEqual(firstItems);
    expect(Array.from(round().openExits).sort()).not.toEqual(firstExits);
    for (const entry of round().items.values()) expect(entry.status).toBe('available');
    for (const participant of round().participants.values()) expect(participant.inventory).toHaveLength(0);

    const secondHiders = connections.filter(room => round().participants.get(room.sessionId)?.team === 'hider');
    await Promise.all(secondHiders.map(room => room.leave()));
    await poll(() => round().winner).toBe('seeker');
    expect(round().seekerScore).toBe(1);
    expect(round().hiderScore).toBe(1);
  } finally {
    await Promise.allSettled(connections.filter(room => room.connection.isOpen).map(room => room.leave()));
    await server.gracefullyShutdown(false);
  }
}, 45_000);
