import { Client, ErrorCode, MatchMakeError } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { DEFAULT_MAP, HUNT_FIXTURE, HUNT_PROTOCOL, HUNT_ROOM, OFFICE_HUNT_MAP, OFFICE_HUNT_ROOM, ROOM_CODE_PATTERN, ROOM_TYPE, TOWER_HUNT_ROOM, TOWER_MAP, TOWER_ROOM } from '@hop/shared';
import type { PlayerLook } from '@hop/shared';
import { HuntState } from '@hop/shared/hunt-state';
import { PracticeState } from '@hop/shared/state';

export type GameMode = typeof ROOM_TYPE | typeof HUNT_ROOM | typeof OFFICE_HUNT_ROOM | typeof TOWER_ROOM | typeof TOWER_HUNT_ROOM;
export const isHunt = (name: string) => name === HUNT_ROOM || name === OFFICE_HUNT_ROOM || name === TOWER_HUNT_ROOM;
export const roomMap = (name?: string) => name === TOWER_ROOM || name === TOWER_HUNT_ROOM ? TOWER_MAP : name === OFFICE_HUNT_ROOM ? OFFICE_HUNT_MAP : name === HUNT_ROOM ? HUNT_FIXTURE : DEFAULT_MAP;
export type PracticeConnection = Room<unknown, PracticeState>;

const inviteKey = 'hop.playtest';
const fragment = new URLSearchParams(window.location.hash.slice(1));
const invite = fragment.get('playtest');
if (invite) {
  sessionStorage.setItem(inviteKey, invite);
  fragment.delete('playtest');
  const remainder = fragment.toString();
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search +
    (remainder ? `#${remainder}` : ''));
}

function endpoint() {
  if (import.meta.env.VITE_SERVER_URL) return import.meta.env.VITE_SERVER_URL;
  if (!import.meta.env.DEV) return window.location.origin;
  const url = new URL(window.location.origin);
  url.port = '2567';
  return url.origin;
}

class HopClient extends Client {
  protected override createRoom<T>(name: string, schema?: new () => T) {
    // The reservation identifies the room. App calls use PracticeState, the base of both schemas.
    const roomState = isHunt(name) ? HuntState : PracticeState;
    return super.createRoom<T>(name, schema ?? (roomState as unknown as new () => T));
  }
}

export async function resumeRoom(token: string): Promise<PracticeConnection> {
  const room = await new HopClient(endpoint()).reconnect<PracticeState>(token);
  room.reconnection.minUptime = 0;
  room.reconnection.maxDelay = 2000;
  room.reconnection.maxEnqueuedMessages = 0;
  return room;
}

// Without a `look` the server picks a tracksuit colour nobody in the room wears yet.
export async function enterRoom(name: string, to: { mode: GameMode } | { code: string }, look?: PlayerLook): Promise<PracticeConnection> {
  const normalized = 'code' in to ? to.code.trim().toUpperCase() : undefined;
  if (normalized !== undefined && !ROOM_CODE_PATTERN.test(normalized)) {
    throw new Error('Enter the 10-character room code.');
  }

  const client = new HopClient(endpoint());
  const options = { name, look, huntProtocol: HUNT_PROTOCOL, playtestKey: sessionStorage.getItem(inviteKey) ?? undefined };
  try {
    const room = 'mode' in to
      ? await client.create<PracticeState>(to.mode, options)
      : await client.joinById<PracticeState>(normalized!, options);
    room.reconnection.minUptime = 0;
    room.reconnection.maxDelay = 2000;
    room.reconnection.maxEnqueuedMessages = 0;
    return room;
  } catch (error) {
    if (normalized && error instanceof MatchMakeError && error.code === ErrorCode.MATCHMAKE_INVALID_ROOM_ID) {
      if (error.message.endsWith(' is locked')) {
        throw new Error('That room is full or the match has already started. Try again when the lobby is open.');
      }
      if (error.message.endsWith(' not found')) {
        throw new Error('Room not found. Check the code and make sure you’re using the same game URL as the host.');
      }
    }
    throw error;
  }
}
