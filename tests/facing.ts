import { setTimeout as delay } from 'node:timers/promises';
import { IDLE } from '@hop/shared';
import type { Vec3 } from '@hop/shared';

// The state a networked test seat exposes: enough to read its own player.
type Seat = {
  sessionId: string;
  send: (type: string, message: unknown) => void;
  state: { players: { get(id: string): ({ x: number; y: number; z: number; ack: number }) | undefined } };
};

// Input sequence numbers must keep rising for each player, or the server ignores the input.
const counters = new WeakMap<object, number>();
export function nextSeq(room: Seat) {
  const seq = Math.max(counters.get(room) ?? 0, room.state.players.get(room.sessionId)?.ack ?? 0) + 1;
  counters.set(room, seq);
  return seq;
}

// The yaw that looks from `from` toward `to` (0 looks toward -z, positive turns left).
export const yawToward = (from: Pick<Vec3, 'x' | 'z'>, to: Pick<Vec3, 'x' | 'z'>) => Math.atan2(-(to.x - from.x), -(to.z - from.z));

// Turns the player on the spot to face `target`, as looking at an object before using it does.
export async function face(room: Seat, target: Pick<Vec3, 'x' | 'z'>) {
  const at = room.state.players.get(room.sessionId)!;
  room.send('input', { ...IDLE, yaw: yawToward(at, target), seq: nextSeq(room) });
  await delay(150);
}
// Turns the player to face directly away from `target`.
export async function faceAway(room: Seat, target: Pick<Vec3, 'x' | 'z'>) {
  const at = room.state.players.get(room.sessionId)!;
  room.send('input', { ...IDLE, yaw: yawToward(at, target) + Math.PI, seq: nextSeq(room) });
  await delay(150);
}
