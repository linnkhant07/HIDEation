import type { AddressInfo } from 'node:net';
import { Client } from '@colyseus/sdk';
import { expect, it } from 'vitest';
import { HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, ROOM_TYPE } from '@hop/shared';
import type { PuzzleView, VoiceMessage, VoicePeer, Vec3 } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';
import { face } from './facing.js';
import { startMatch } from './match.js';
import { createServer } from '../packages/server/src/server.js';
import { VoiceRoom, voiceRoutes } from '../packages/server/src/voice.js';
import type { VoicePlayer } from '../packages/server/src/voice.js';

const feet = (x: number, y = 0): Vec3 => ({ x, y, z: 0 });
const member = (x: number, state: VoicePlayer['state'] = 'free', radio = false): VoicePlayer =>
  ({ position: feet(x), state, radio });
const peers = (messages: VoiceMessage[]): VoicePeer[] =>
  messages.filter(message => message.kind === 'peers').at(-1)?.peers ?? [];
const offer = { type: 'offer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' } as const;

it('routes proximity on the same floor, isolates jail, and requires two equipped radios', () => {
  expect(voiceRoutes(member(0), member(2)).proximity).toBeGreaterThan(0);
  expect(voiceRoutes(member(0), member(12)).proximity).toBe(0);
  expect(voiceRoutes(member(0), { ...member(0), position: feet(0, 4) }).proximity).toBe(0);
  expect(voiceRoutes(member(0), member(0, 'jailed'))).toEqual({ proximity: 0, radio: false });
  expect(voiceRoutes(member(0, 'jailed'), member(2, 'jailed')).proximity).toBeGreaterThan(0);
  expect(voiceRoutes(member(0, 'jailed', true), member(30, 'free', true))).toEqual({ proximity: 0, radio: true });
  expect(voiceRoutes(member(0, 'jailed', true), member(30))).toEqual({ proximity: 0, radio: false });
});

it('rejects unsolicited, stale, distant, and escaped-player signaling', () => {
  const players = new Map([['a', member(0)], ['b', member(3)]]);
  const records = new Map<string, VoiceMessage[]>([['a', []], ['b', []]]);
  const voice = new VoiceRoom(id => players.get(id), (id, message) => records.get(id)!.push(message));
  const a = records.get('a')!;
  const b = records.get('b')!;
  voice.request('a', { kind: 'enable' });
  voice.request('a', { kind: 'signal', peer: 'b', link: 1, signal: offer });
  expect(b).toEqual([]);
  voice.request('b', { kind: 'enable' });
  const first = peers(a)[0].link;
  voice.request('b', { kind: 'signal', peer: 'a', link: first, signal: offer });
  expect(a.at(-1)?.kind).toBe('peers');
  voice.request('a', { kind: 'signal', peer: 'b', link: first, signal: offer });
  expect(b.at(-1)).toMatchObject({ kind: 'signal', peer: 'a', link: first });

  players.set('b', member(30));
  voice.publish();
  expect(peers(a)).toEqual([]);
  voice.request('a', { kind: 'signal', peer: 'b', link: first, signal: offer });
  expect(b.at(-1)).toEqual({ kind: 'peers', peers: [] });

  players.set('a', member(0, 'free', true));
  players.set('b', member(30, 'jailed', true));
  voice.publish();
  expect(peers(a)).toEqual([{ id: 'b', link: first + 1, offer: true, proximity: 0, radio: true }]);
  voice.request('a', { kind: 'signal', peer: 'b', link: first, signal: offer });
  expect(b.at(-1)?.kind).toBe('peers');
  players.delete('b');
  voice.publish();
  expect(peers(a)).toEqual([]);
});

it('protects a private playtest and preserves a reserved seat across reconnection', async () => {
  const playtestKey = 'test-invite-private-000001';
  const { server, transport } = await createServer({ handleSignals: false, practiceSeats: 6, playtestKey, reconnectSeconds: 3 });
  await server.listen(0, '127.0.0.1');
  const sdk = new Client(`http://127.0.0.1:${(transport.server!.address() as AddressInfo).port}`);
  try {
    await expect(sdk.create(ROOM_TYPE)).rejects.toThrow(/private playtest invite/);
    const host = await sdk.create<PracticeState>(ROOM_TYPE, { name: 'Tester', playtestKey }, PracticeState);
    const guest = await sdk.joinById<PracticeState>(host.roomId, { name: 'Guest', playtestKey }, PracticeState);
    const messages: VoiceMessage[] = [];
    host.onMessage<VoiceMessage>('voice', packet => messages.push(packet));
    guest.onMessage<VoiceMessage>('voice', () => {});
    host.send('voice', { kind: 'enable' });
    guest.send('voice', { kind: 'enable' });
    await expect.poll(() => peers(messages).map(peer => peer.id)).toEqual([guest.sessionId]);
    guest.reconnection.enabled = false;
    guest.connection.close(4010);
    await expect.poll(() => host.state.players.get(guest.sessionId)?.connected).toBe(false);
    await expect.poll(() => peers(messages)).toEqual([]);
    const resumed = await sdk.reconnect<PracticeState>(guest.reconnectionToken, PracticeState);
    resumed.onMessage<VoiceMessage>('voice', () => {});
    expect(resumed.sessionId).toBe(guest.sessionId);
    await expect.poll(() => host.state.players.get(guest.sessionId)?.connected).toBe(true);
    expect(host.state.players.get(guest.sessionId)?.name).toBe('Guest');
    resumed.send('voice', { kind: 'enable' });
    await expect.poll(() => peers(messages).map(peer => peer.id)).toEqual([guest.sessionId]);
    await resumed.leave();
    await expect.poll(() => host.state.players.has(guest.sessionId)).toBe(false);
    const expired = await sdk.joinById<PracticeState>(host.roomId, { name: 'Tester', playtestKey }, PracticeState);
    await expect.poll(() => host.state.players.has(expired.sessionId)).toBe(true);
    expired.reconnection.enabled = false;
    expired.connection.close(4010);
    await expect.poll(() => host.state.players.get(expired.sessionId)?.connected).toBe(false);
    await expect.poll(() => host.state.players.has(expired.sessionId), { timeout: 5000 }).toBe(false);
    await expect(sdk.reconnect(expired.reconnectionToken)).rejects.toThrow();
    await host.leave();
  } finally {
    await server.gracefullyShutdown(false);
  }
}, 15_000);

it('links equipped hiders across jail and removes a hider from voice when they escape', async () => {
  const huntMap = {
    ...HUNT_FIXTURE,
    seekerSpawns: [{ x: -3, y: 0.05, z: 1.3 }, ...HUNT_FIXTURE.seekerSpawns.slice(1)],
    exits: HUNT_FIXTURE.exits.map(exit => exit.id === 'west' ? { ...exit, position: { x: -2, y: 1, z: -1.6 } } : exit),
  };
  const { server, transport } = await createServer({
    handleSignals: false, practiceSeats: 6, huntMap, huntRules: { headStartSeconds: 0, huntSeconds: 30, openExits: 3, itemsPerRound: 6 },
    huntRandomIndex: max => max - 1, puzzleRandomIndex: () => 0,
  });
  await server.listen(0, '127.0.0.1');
  const sdk = new Client(`http://127.0.0.1:${(transport.server!.address() as AddressInfo).port}`);
  const options = { name: 'Tester', huntProtocol: HUNT_PROTOCOL };
  try {
    const a = await sdk.create<HuntState>(HUNT_ROOM, options, HuntState);
    const join = () => sdk.joinById<HuntState>(a.roomId, options, HuntState);
    const b = await join();
    const bystander = await join();
    const seeker = await join();
    const messagesA: VoiceMessage[] = [];
    const messagesB: VoiceMessage[] = [];
    a.onMessage<VoiceMessage>('voice', value => messagesA.push(value));
    b.onMessage<VoiceMessage>('voice', value => messagesB.push(value));
    for (const room of [a, b]) room.send('voice', { kind: 'enable' });
    await expect.poll(() => a.state.players.size).toBe(4);
    await startMatch(a, b, bystander, seeker);
    await expect.poll(() => a.state.round.phase).toBe('hunting');

    const station = HUNT_FIXTURE.depth!.stations[0];
    for (const player of [a, b]) {
      let puzzle: PuzzleView | undefined;
      player.onMessage<PuzzleView>('puzzle', value => { puzzle = value; });
      await face(player, station.position);
      player.send('puzzle', { kind: 'start', stationId: station.id, power: 'radio' });
      await expect.poll(() => puzzle?.status).toBe('playing');
      player.send('puzzle', { kind: 'move', sessionId: puzzle!.id, seq: 1, move: { guess: 'CRANE' } });
      await expect.poll(() => puzzle?.status).toBe('won');
      if (player === a) expect(peers(messagesA)[0].radio).toBe(false);
    }
    await expect.poll(() => peers(messagesA)[0]?.radio).toBe(true);

    await face(seeker, a.state.players.get(a.sessionId)!);
    seeker.send('hunt', { kind: 'tag', targetId: a.sessionId });
    await expect.poll(() => a.state.round.participants.get(a.sessionId)?.status).toBe('jailed');
    await expect.poll(() => peers(messagesA)).toEqual([
      expect.objectContaining({ id: b.sessionId, proximity: 0, radio: true }),
    ]);

    const pass = HUNT_FIXTURE.itemSpawns.find(spot => spot.id === 'pass-2')!;
    await face(b, pass.position);
    b.send('hunt', { kind: 'pickup', targetId: pass.id });
    await expect.poll(() => b.state.round.participants.get(b.sessionId)?.inventory.length).toBe(1);
    b.send('hunt', { kind: 'escape', targetId: 'west' });
    await expect.poll(() => b.state.round.participants.get(b.sessionId)?.status).toBe('escaped');
    await expect.poll(() => peers(messagesA)).toEqual([]);
    await expect.poll(() => peers(messagesB)).toEqual([]);
    expect(b.state.round.participants.get(bystander.sessionId)?.status).toBe('active');
    await Promise.allSettled([a, b, bystander, seeker].map(room => room.leave()));
  } finally {
    await server.gracefullyShutdown(false);
  }
}, 15_000);
