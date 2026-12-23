import { MAX_PLAYERS } from './contracts.js';
import type { MapDefinition, Vec3 } from './contracts.js';

export const HUNT_ROOM = 'hunt';
// Match and practice rooms: the Test Map uses `office-hunt` and `practice`, the main Office Building these two.
export const OFFICE_HUNT_ROOM = 'office-hunt';
export const TOWER_HUNT_ROOM = 'tower-hunt';
export const TOWER_ROOM = 'tower-practice';
// 3: drawers and cabinets (`storage` in the shared state). 4: how each player looks (`look` in PlayerState).
// 5: five more characters. 6: tagging is the only way to catch a hider (no
// `captureMode`), and a match is gathered in a lobby menu (`seats`, `teamMode` and the `loading` phase).
export const HUNT_PROTOCOL = 6;
export const MIN_HUNT_PLAYERS = 2;
// Either team may have as few as one player and as many as five, so six players can play anything from 1v5 to 5v1.
export const MAX_TEAM = 5;
export const HUNT_SPEED_MIN = 75;
export const HUNT_SPEED_MAX = 150;
export const DEFAULT_HUNT_SPEED = 100;

export function validHuntSeekerCount(players: number, seekers: number): boolean {
  const hiders = players - seekers;
  return Number.isInteger(players) && Number.isInteger(seekers) && players <= MAX_PLAYERS &&
    seekers >= 1 && seekers <= MAX_TEAM && hiders >= 1 && hiders <= MAX_TEAM;
}

// How many hiders and seekers a random game has. 0 preferred seekers leaves the number to the game.
export function huntTeamSplit(players: number, preferredSeekers = 0) {
  if (!Number.isInteger(players) || players < MIN_HUNT_PLAYERS || players > MAX_PLAYERS) return undefined;
  // Players come and go in the lobby, so a chosen number that no longer fits becomes the nearest one that does.
  const seekers = preferredSeekers > 0 ? Math.min(preferredSeekers, players - 1) : Math.round(players / 3);
  return { hiders: players - seekers, seekers };
}

export function validHuntSpeed(speed: unknown): speed is number {
  return typeof speed === 'number' && Number.isInteger(speed) && speed >= HUNT_SPEED_MIN &&
    speed <= HUNT_SPEED_MAX && speed % 5 === 0;
}

// The timers the host may choose before a round: a head start of 15 to 120 seconds in steps of 5, and a round of 3 to
// 30 whole minutes. The server only accepts these; the lobby offers exactly these.
export const HEAD_START_MIN = 15;
export const HEAD_START_MAX = 120;
export const ROUND_MINUTES_MIN = 3;
export const ROUND_MINUTES_MAX = 30;
export const HEAD_START_CHOICES = Array.from({ length: (HEAD_START_MAX - HEAD_START_MIN) / 5 + 1 }, (_, index) => HEAD_START_MIN + index * 5);
export const ROUND_MINUTE_CHOICES = Array.from({ length: ROUND_MINUTES_MAX - ROUND_MINUTES_MIN + 1 }, (_, index) => ROUND_MINUTES_MIN + index);

export function validHeadStart(seconds: unknown): seconds is number {
  return typeof seconds === 'number' && HEAD_START_CHOICES.includes(seconds);
}
// `seconds` is the whole round after the head start.
export function validRoundSeconds(seconds: unknown): seconds is number {
  return typeof seconds === 'number' && ROUND_MINUTE_CHOICES.includes(seconds / 60);
}

// `waiting` is the lobby. `loading` holds everyone in place until all of them have the map on screen. After `finished`,
// which shows the result for a moment, everyone is back in the lobby.
export type HuntPhase = 'waiting' | 'loading' | 'head-start' | 'hunting' | 'finished';
export type Team = 'hider' | 'seeker';
export type TeamMode = 'random' | 'selected';
// A player in the lobby. `team` counts only while teams are selected.
export type LobbySeat = Readonly<{ ready: boolean; team: Team }>;

// Why the host cannot start yet: too few players, someone not ready, or a selected team with nobody or too many in it.
// Undefined when the game can start. The server decides with this, and the lobby shows the same answer.
export function startBlock({ hostId, teamMode, seats }: {
  hostId: string; teamMode: TeamMode; seats: Iterable<readonly [string, LobbySeat]>;
}): 'players' | 'ready' | 'teams' | undefined {
  const all = Array.from(seats);
  if (all.length < MIN_HUNT_PLAYERS) return 'players';
  if (teamMode === 'selected' && !validHuntSeekerCount(all.length, all.filter(([, seat]) => seat.team === 'seeker').length)) return 'teams';
  if (all.some(([id, seat]) => id !== hostId && !seat.ready)) return 'ready';
  return undefined;
}
export type HuntStatus = 'active' | 'jailed' | 'escaped';
export type ItemStatus = 'available' | 'carried' | 'confiscated' | 'spent';
export type MatchAnchor = Readonly<{ id: string; position: Vec3 }>;

export type HuntMap = MapDefinition & Readonly<{
  seekerSpawns: readonly Vec3[];
  jailSpawn: Vec3;
  rescue: Vec3;
  release: Vec3;
  locker: Vec3;
  itemSpawns: readonly MatchAnchor[];
  exits: readonly MatchAnchor[];
}>;

export type HuntRules = Readonly<{
  seekers: number;
  headStartSeconds: number;
  huntSeconds: number;
  protectionSeconds: number;
  itemsPerRound: number;
  openExits: number;
  // The longest a start waits for players whose map is still loading, and how long the result stays up.
  loadSeconds: number;
  resultSeconds: number;
}>;

export const DEFAULT_HUNT_RULES: HuntRules = {
  seekers: 0,
  headStartSeconds: 15,
  huntSeconds: 180,
  protectionSeconds: 5,
  itemsPerRound: 4,
  openExits: 2,
  loadSeconds: 30,
  resultSeconds: 8,
};

export type MovementSpeeds = Readonly<{ walk: number; run: number; sneak: number }>;
export const DEFAULT_MOVEMENT_SPEEDS: MovementSpeeds = { walk: 4.2, run: 6.8, sneak: 1.75 };
export const SEEKER_SPEEDS = { walk: 4.2, run: 7.2, sneak: 1.65 } as const;

export function huntMovementSpeeds(team: Team, percent: number): MovementSpeeds {
  const base = team === 'seeker' ? SEEKER_SPEEDS : DEFAULT_MOVEMENT_SPEEDS;
  if (percent === DEFAULT_HUNT_SPEED) return base;
  const rate = percent / 100;
  return { walk: base.walk * rate, run: base.run * rate, sneak: base.sneak * rate };
}

export type HuntAction =
  // Only the host starts, and changes or resets the settings. `loaded` says the map is on this player's screen.
  | { kind: 'start' | 'reset' | 'loaded' }
  | { kind: 'ready'; ready: boolean }
  | { kind: 'team'; team: Team }
  | { kind: 'settings'; teamMode?: TeamMode; seekerCount?: number; hiderSpeed?: number; seekerSpeed?: number; headStartSeconds?: number; huntSeconds?: number }
  | { kind: 'tag' | 'rescue' | 'pickup' | 'recover' | 'escape'; targetId: string };
