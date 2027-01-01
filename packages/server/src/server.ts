import { fileURLToPath } from 'node:url';
import { Server } from '@colyseus/core';
import { Encoder } from '@colyseus/schema';
import { WebSocketTransport } from '@colyseus/ws-transport';
import express from 'express';
import { randomInt } from 'node:crypto';
import {
  DEFAULT_HUNT_RULES, DEFAULT_MAP, HUNT_FIXTURE, LOCKER_ITEM_CHANCE, STORAGE_ITEM_CHANCE, HUNT_ROOM, MAX_PLAYERS, MAX_TEAM, OFFICE_HUNT_MAP, OFFICE_HUNT_ROOM, ROOM_TYPE, TOWER_HUNT_ROOM, TOWER_MAP, TOWER_ROOM, validateMap,
} from '@hop/shared';
import type { HuntMap, HuntRules, MapDefinition } from '@hop/shared';
import { initializePhysics } from '@hop/shared/physics';
import { PracticeRoom } from './practice-room.js';
import { HuntRoom } from './hunt-room.js';

// The whole state is encoded for each player who joins. The Office Building's lockers and drawers come to about 75 KB,
// more than the 8 KB the encoder starts with.
Encoder.BUFFER_SIZE = 128 * 1024;

export async function createServer({
  serveClient = false,
  handleSignals = true,
  map = DEFAULT_MAP,
  towerMap = TOWER_MAP,
  huntMap = HUNT_FIXTURE,
  huntRules,
  huntRandomIndex = randomInt as (max: number) => number,
  puzzleRandomIndex = randomInt as (max: number) => number,
  lockerItemChance,
  storageItemChance,
  lockerRandom,
  reconnectSeconds = 25,
  practiceSeats = 1,
  playtestKey,
}: {
  serveClient?: boolean;
  handleSignals?: boolean;
  map?: MapDefinition;
  // The Office Building with other spawns, so that tests and measurements can start on any floor.
  towerMap?: MapDefinition;
  huntMap?: HuntMap;
  huntRules?: Partial<HuntRules>;
  huntRandomIndex?: (max: number) => number;
  puzzleRandomIndex?: (max: number) => number;
  lockerItemChance?: number;
  // Chance that a drawer or cabinet holds an item (HOP_STORAGE_ITEM_CHANCE).
  storageItemChance?: number;
  lockerRandom?: () => number;
  reconnectSeconds?: number;
  // Practice is for one player. Tests open more places in it (HOP_PRACTICE_SEATS).
  practiceSeats?: number;
  playtestKey?: string;
} = {}) {
  const rules: HuntRules = { ...DEFAULT_HUNT_RULES, ...huntRules };
  // Office Building is five floors, so it starts with a longer head start and round. Timers given to the server still win,
  // and the host can change both in the lobby.
  const towerRules: HuntRules = { ...rules, ...TOWER_HUNT_TIMES, ...pickTimers(huntRules) };
  const errors = [
    ...validateMap(map), ...validateMap(towerMap), ...validateHunt(huntMap, rules), ...validateHunt(OFFICE_HUNT_MAP, rules), ...validateHunt(TOWER_MAP, towerRules),
  ];
  if (lockerItemChance !== undefined && !(lockerItemChance >= 0 && lockerItemChance <= 1)) {
    errors.push('The locker item chance must be a number from 0 to 1.');
  }
  if (storageItemChance !== undefined && !(storageItemChance >= 0 && storageItemChance <= 1)) {
    errors.push('The drawer and cabinet item chance must be a number from 0 to 1.');
  }
  if (playtestKey !== undefined && !/^[A-Za-z0-9_-]{24,128}$/.test(playtestKey)) {
    errors.push('HOP_PLAYTEST_KEY must contain 24 to 128 URL-safe characters.');
  }
  if (!Number.isInteger(practiceSeats) || practiceSeats < 1 || practiceSeats > MAX_PLAYERS) errors.push(`Practice needs 1 to ${MAX_PLAYERS} places.`);
  if (errors.length) throw new Error(errors.join('\n'));
  const chance = lockerItemChance ?? LOCKER_ITEM_CHANCE;
  const storageChance = storageItemChance ?? STORAGE_ITEM_CHANCE;
  const random = lockerRandom ?? (() => randomInt(0, 2 ** 32) / 2 ** 32);
  await initializePhysics();

  const transport = new WebSocketTransport({ maxPayload: 4096 });
  const server = new Server({
    transport,
    greet: false,
    gracefullyShutdown: handleSignals,
    express(app) {
      app.get('/healthz', (_request, response) => response.json({ status: 'ok' }));
      if (serveClient) app.use(express.static(fileURLToPath(new URL('../../client/dist/', import.meta.url))));
    },
  });
  for (const [name, layout] of [[ROOM_TYPE, map], [TOWER_ROOM, towerMap]] as const) {
    server.define(name, class extends PracticeRoom {
      override maxClients = practiceSeats;
      protected override map = layout;
      protected override puzzleRandom = puzzleRandomIndex;
      protected override lockerChance = chance;
      protected override storageChance = storageChance;
      protected override lockerRandom = random;
      protected override reconnectSeconds = reconnectSeconds;
      protected override playtestKey = playtestKey;
    });
  }
  for (const [name, layout, roomRules] of [[HUNT_ROOM, huntMap, rules], [OFFICE_HUNT_ROOM, OFFICE_HUNT_MAP, rules], [TOWER_HUNT_ROOM, TOWER_MAP, towerRules]] as const) {
    server.define(name, class extends HuntRoom {
      protected override map = layout;
      protected override rules = roomRules;
      protected override randomIndex = huntRandomIndex;
      protected override puzzleRandom = puzzleRandomIndex;
      protected override lockerChance = chance;
      protected override storageChance = storageChance;
      protected override lockerRandom = random;
      protected override reconnectSeconds = reconnectSeconds;
      protected override playtestKey = playtestKey;
    });
  }
  return { server, transport };
}

// Office Building's own head start and round: 45 seconds and 15 minutes.
const TOWER_HUNT_TIMES = { headStartSeconds: 45, huntSeconds: 15 * 60 } as const;
const pickTimers = (rules: Partial<HuntRules> = {}): Partial<HuntRules> => Object.fromEntries(
  (['headStartSeconds', 'huntSeconds'] as const).filter(key => rules[key] !== undefined).map(key => [key, rules[key]]));

function validateHunt(map: HuntMap, rules: HuntRules): string[] {
  const starts = [...map.spawns, ...map.seekerSpawns, map.jailSpawn, map.release];
  const errors = validateMap({ ...map, spawns: starts });
  if (map.spawns.length < MAX_PLAYERS) errors.push(`Hunt needs ${MAX_PLAYERS} lobby spawns.`);
  const validCount = (value: number, max: number) => Number.isInteger(value) && value > 0 && value <= max;
  if (map.seekerSpawns.length < MAX_TEAM || (rules.seekers !== 0 && !validCount(rules.seekers, MAX_TEAM))) {
    errors.push(`Hunt needs ${MAX_TEAM} seeker spawns and an automatic or supported seeker count.`);
  }
  if (!validCount(rules.itemsPerRound, map.itemSpawns.length) ||
      !validCount(rules.openExits, map.exits.length) || map.exits.length < 2) {
    errors.push('Hunt needs enough item and exit anchors to fill its configured round.');
  }
  const durations = [rules.headStartSeconds, rules.huntSeconds, rules.protectionSeconds, rules.loadSeconds, rules.resultSeconds];
  if (durations.some(value => !Number.isFinite(value) || value < 0 || value > 3600) || rules.huntSeconds <= 0) {
    errors.push('Hunt timers must be finite and between 0 and 3600 seconds. The hunt timer must be positive.');
  }
  for (const anchors of [map.itemSpawns, map.exits]) {
    if (anchors.some(anchor => !anchor.id) || new Set(anchors.map(anchor => anchor.id)).size !== anchors.length) {
      errors.push('Hunt item and exit anchors must have unique, nonempty IDs within their group.');
    }
  }
  const positions = [map.jailSpawn, map.rescue, map.release, map.locker, ...map.seekerSpawns,
    ...map.itemSpawns.map(anchor => anchor.position), ...map.exits.map(anchor => anchor.position)];
  if (positions.some(({ x, y, z }) => ![x, y, z].every(Number.isFinite))) {
    errors.push('Hunt anchor positions must be finite.');
  }
  return errors;
}
