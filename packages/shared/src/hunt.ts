import type { CaptureMode } from './depth.js';
import type { MapDefinition, Vec3 } from './contracts.js';

export const HUNT_ROOM = 'hunt';
export const OFFICE_HUNT_ROOM = 'office-hunt';
export const HUNT_PROTOCOL = 1;
export const MIN_HUNT_PLAYERS = 5;

export type HuntPhase = 'waiting' | 'head-start' | 'hunting' | 'finished';
export type Team = 'hider' | 'seeker';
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
}>;

export const DEFAULT_HUNT_RULES: HuntRules = {
  seekers: 2,
  headStartSeconds: 15,
  huntSeconds: 180,
  protectionSeconds: 5,
  itemsPerRound: 4,
  openExits: 2,
};

export const SEEKER_SPEEDS = { walk: 4.2, run: 7.2, sneak: 1.65 } as const;

export type HuntAction =
  | { kind: 'start' | 'rematch' }
  | { kind: 'mode'; mode: CaptureMode }
  | { kind: 'tag' | 'rescue' | 'pickup' | 'recover' | 'escape'; targetId: string };
