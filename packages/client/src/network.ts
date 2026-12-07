import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { DEFAULT_MAP, HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, OFFICE_HUNT_MAP, OFFICE_HUNT_ROOM, ROOM_CODE_PATTERN, ROOM_TYPE } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';

export type GameMode = typeof ROOM_TYPE | typeof HUNT_ROOM | typeof OFFICE_HUNT_ROOM;
export const isHunt = (name: string) => name === HUNT_ROOM || name === OFFICE_HUNT_ROOM;
export const roomMap = (name?: string) => name === OFFICE_HUNT_ROOM ? OFFICE_HUNT_MAP : name === HUNT_ROOM ? HUNT_FIXTURE : DEFAULT_MAP;
export type PracticeConnection = Room<unknown, PracticeState>;

function endpoint() {
  if (import.meta.env.VITE_SERVER_URL) return import.meta.env.VITE_SERVER_URL;
  if (!import.meta.env.DEV) return window.location.origin;
  const url = new URL(window.location.origin);
  url.port = '2567';
  return url.origin;
}

export async function enterRoom(name: string, code?: string, mode: GameMode = 'practice'): Promise<PracticeConnection> {
  const client = new Client(endpoint());
  const options = isHunt(mode) ? { name, huntProtocol: HUNT_PROTOCOL } : { name };
  const schema = isHunt(mode) ? HuntState : PracticeState;
  const normalized = code?.trim().toUpperCase();
  if (normalized !== undefined && !ROOM_CODE_PATTERN.test(normalized)) {
    throw new Error('Enter the 10-character room code.');
  }
  const room = normalized
    ? await client.joinById<PracticeState>(normalized, options, schema)
    : await client.create<PracticeState>(mode, options, schema);
  room.reconnection.enabled = false;
  if (room.name !== mode) {
    await room.leave();
    throw new Error('Choose the same room mode as the host.');
  }
  return room;
}
