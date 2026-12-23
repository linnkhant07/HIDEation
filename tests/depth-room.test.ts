import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { expect, it } from 'vitest';
import { HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, IDLE } from '@hop/shared';
import type { CaptureEvent, DepthNotice, DepthProfile, PuzzleView } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { face, nextSeq, yawToward } from './facing.js';

it('validates a five-player match, privately awards a puzzle once, and triggers a blackout', async () => {
  const { server, transport } = await createServer({
    handleSignals: false,
    huntRules: { headStartSeconds: 0, huntSeconds: 8 },
    huntRandomIndex: max => max - 1,
    puzzleRandomIndex: () => 0,
  });
  const clients: Room<unknown, HuntState>[] = [];
  try {
    await server.listen(0, '127.0.0.1');
    const endpoint = `http://127.0.0.1:${(transport.server!.address() as AddressInfo).port}`;
    const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
    const host = await new Client(endpoint).create<HuntState>(HUNT_ROOM, options, HuntState);
    clients.push(host);
    for (let i = 1; i < 5; i++) clients.push(await new Client(endpoint).joinById<HuntState>(host.roomId, options, HuntState));
    const seeker = clients[4];
    const rivalPuzzles: PuzzleView[] = [];
    const awards: DepthNotice[] = [];
    const captures: CaptureEvent[] = [];
    let puzzle: PuzzleView | undefined;
    let self: DepthProfile | undefined;
    let seekerView: DepthProfile | undefined;
    host.onMessage<DepthProfile>('depth', value => { self = value; });
    seeker.onMessage<DepthProfile>('depth', value => { seekerView = value; });
    host.onMessage<PuzzleView>('puzzle', value => { puzzle = value; });
    seeker.onMessage<PuzzleView>('puzzle', value => rivalPuzzles.push(value));
    host.onMessage<DepthNotice>('notice', value => awards.push(value));
    host.onMessage<CaptureEvent>('capture', event => captures.push(event));
    host.send('depth', { kind: 'sync' });
    seeker.send('depth', { kind: 'sync' });

    await expect.poll(() => host.state.players.size).toBe(5);
    await startMatch(host, ...clients.slice(1));
    await expect.poll(() => host.state.round.phase).toBe('hunting');
    expect(Array.from(host.state.round.participants.values()).filter(value => value.team === 'hider')).toHaveLength(3);
    // The old remote CCTV request is ignored: CCTV only opens at a monitor.
    const remote: unknown[] = [];
    seeker.onMessage('camera', view => remote.push(view));
    seeker.send('depth', { kind: 'camera', cameraId: 'yard-camera' });
    host.send('depth', { kind: 'blackout' });
    await expect.poll(() => host.state.round.blackoutUntilTick).toBeGreaterThan(0);

    // Stations are used by looking at them: the host turns to the word desk first.
    await face(host, HUNT_FIXTURE.depth!.stations.find(station => station.id === 'word-desk')!.position);
    host.send('puzzle', { kind: 'start', stationId: 'mine-desk', power: 'proximity' });
    host.send('puzzle', { kind: 'start', stationId: 'word-desk', power: 'snapshot' });
    await expect.poll(() => awards.filter(value => /unavailable/.test(value.text)).length).toBe(2);
    expect(puzzle).toBeUndefined();
    host.send('puzzle', { kind: 'start', stationId: 'word-desk', power: 'proximity' });
    await expect.poll(() => puzzle?.status).toBe('playing');
    expect(puzzle?.board).not.toHaveProperty('answer');
    host.send('puzzle', { kind: 'move', sessionId: 'other-session', seq: 1, move: { guess: 'CRANE' } });
    host.send('puzzle', { kind: 'move', sessionId: puzzle!.id, seq: 2, move: { guess: 'CRANE' } });
    await delay(150);
    expect(puzzle?.ack).toBe(0);
    const submit = { kind: 'move', sessionId: puzzle!.id, seq: 1, move: { guess: 'CRANE' } };
    host.send('puzzle', submit);
    host.send('puzzle', submit);
    await expect.poll(() => self?.tools).toEqual([{ power: 'proximity', remaining: 1, readyTick: 0 }]);
    await expect.poll(() => puzzle?.status).toBe('won');
    expect(awards.filter(value => /Earned/.test(value.text))).toHaveLength(1);
    expect(remote).toEqual([]);
    expect(rivalPuzzles).toEqual([]);
    expect(seekerView?.tools).toEqual([]);

    // Too far away to tag. Then the seeker runs up to the host and tags them.
    seeker.send('depth', { kind: 'capture', targetId: host.sessionId });
    await delay(100);
    expect(captures).toEqual([]);
    const at = (id: string) => host.state.players.get(id)!;
    const gap = () => Math.hypot(at(host.sessionId).x - at(seeker.sessionId).x, at(host.sessionId).z - at(seeker.sessionId).z);
    for (let step = 0; step < 90 && gap() > 1.3; step++) {
      const yaw = yawToward(at(seeker.sessionId), at(host.sessionId));
      seeker.send('input', { ...IDLE, z: -1, yaw, sprint: true, seq: nextSeq(seeker) });
      await delay(34);
    }
    await face(seeker, at(host.sessionId));
    seeker.send('depth', { kind: 'capture', targetId: host.sessionId });
    await expect.poll(() => host.state.round.participants.get(host.sessionId)?.status).toBe('jailed');
    expect(captures).toEqual([expect.objectContaining({ seekerId: seeker.sessionId, hiderId: host.sessionId })]);
    await expect.poll(() => host.state.round.winner, { timeout: 10_000 }).toBe('seeker');
  } finally {
    await Promise.allSettled(clients.filter(room => room.connection.isOpen).map(room => room.leave()));
    await server.gracefullyShutdown(false);
  }
}, 19_000);
