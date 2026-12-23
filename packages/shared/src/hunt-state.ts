import { ArraySchema, MapSchema, Schema, defineTypes } from '@colyseus/schema';
import { DEFAULT_HUNT_SPEED } from './hunt.js';
import type { HuntPhase, HuntStatus, ItemStatus, Team, TeamMode } from './hunt.js';
import { PracticeState } from './state.js';

export class HuntParticipant extends Schema {
  declare team: Team;
  declare status: HuntStatus;
  declare protectedUntilTick: number;
  declare stunnedUntilTick: number;
  declare inventory: ArraySchema<string>;

  constructor() {
    super();
    this.team = 'hider';
    this.status = 'active';
    this.protectedUntilTick = 0;
    this.stunnedUntilTick = 0;
    this.inventory = new ArraySchema<string>();
  }
}
defineTypes(HuntParticipant, {
  team: 'string', status: 'string', protectedUntilTick: 'uint32', stunnedUntilTick: 'uint32', inventory: ['string'],
});

export class HuntItem extends Schema {
  declare status: ItemStatus;
  declare ownerId: string;

  constructor() {
    super();
    this.status = 'available';
    this.ownerId = '';
  }
}
defineTypes(HuntItem, { status: 'string', ownerId: 'string' });

// A player's place in the lobby.
export class HuntSeat extends Schema {
  declare ready: boolean;
  declare team: Team;

  constructor() {
    super();
    this.ready = false;
    this.team = 'hider';
  }
}
defineTypes(HuntSeat, { ready: 'boolean', team: 'string' });

export class HuntRoundState extends Schema {
  declare phase: HuntPhase;
  declare hostId: string;
  declare number: number;
  declare tick: number;
  declare remainingMs: number;
  declare hiderScore: number;
  declare seekerScore: number;
  declare seats: MapSchema<HuntSeat>;
  declare teamMode: TeamMode;
  // How many seekers a random game has. 0 leaves it to the game.
  declare seekerCount: number;
  declare hiderSpeed: number;
  declare seekerSpeed: number;
  // The head start and round length for the next round, in seconds. The host sets them in the lobby.
  declare headStartSeconds: number;
  declare huntSeconds: number;
  declare blackoutUntilTick: number;
  declare winner: Team | '';
  declare captures: number;
  declare rescues: number;
  declare escapes: number;
  declare participants: MapSchema<HuntParticipant>;
  declare items: MapSchema<HuntItem>;
  declare openExits: ArraySchema<string>;

  constructor() {
    super();
    Object.assign(this, {
      phase: 'waiting', hostId: '', number: 0, tick: 0, remainingMs: 0, hiderScore: 0, seekerScore: 0,
      seats: new MapSchema<HuntSeat>(), teamMode: 'random', seekerCount: 0, hiderSpeed: DEFAULT_HUNT_SPEED, seekerSpeed: DEFAULT_HUNT_SPEED,
      headStartSeconds: 0, huntSeconds: 0,
      blackoutUntilTick: 0, winner: '', captures: 0, rescues: 0, escapes: 0, participants: new MapSchema<HuntParticipant>(),
      items: new MapSchema<HuntItem>(), openExits: new ArraySchema<string>(),
    });
  }
}
defineTypes(HuntRoundState, {
  phase: 'string', hostId: 'string', number: 'uint32', tick: 'uint32', remainingMs: 'uint32',
  hiderScore: 'uint32', seekerScore: 'uint32', seats: { map: HuntSeat }, teamMode: 'string', seekerCount: 'uint8', hiderSpeed: 'uint8', seekerSpeed: 'uint8',
  headStartSeconds: 'float32', huntSeconds: 'float32', blackoutUntilTick: 'uint32', winner: 'string',
  captures: 'uint32', rescues: 'uint32', escapes: 'uint32',
  participants: { map: HuntParticipant }, items: { map: HuntItem }, openExits: ['string'],
});

export class HuntState extends PracticeState {
  declare round: HuntRoundState;

  constructor() {
    super();
    this.phase = 'hunt';
    this.round = new HuntRoundState();
  }
}
defineTypes(HuntState, { round: HuntRoundState });
