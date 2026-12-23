import { MapSchema, Schema, defineTypes } from '@colyseus/schema';
import type { MovementMode, PlayerState } from './contracts.js';
import { DEFAULT_LOOK, packLook } from './looks.js';
import type { ElevatorPhase, ElevatorState } from './elevators.js';

export class Player extends Schema {
  declare name: string;
  declare connected: boolean;
  declare slot: number;
  // How they look, packed (packLook in looks.ts).
  declare look: string;
  declare x: number;
  declare y: number;
  declare z: number;
  declare yaw: number;
  declare pitch: number;
  declare headYaw: number;
  declare verticalSpeed: number;
  declare grounded: boolean;
  declare sneak: boolean;
  declare speed: number;
  declare movement: MovementMode;
  declare ack: number;

  constructor() {
    super();
    Object.assign(this, {
      name: '', connected: true, slot: 0, look: packLook(DEFAULT_LOOK), x: 0, y: 0, z: 0, yaw: 0, pitch: 0, headYaw: 0, verticalSpeed: 0,
      grounded: false, sneak: false, speed: 0, movement: 'idle', ack: 0,
    });
  }

  snapshot(id: string): PlayerState {
    const { name, slot, look, x, y, z, yaw, pitch, headYaw, verticalSpeed, grounded, sneak, speed, movement, ack } = this;
    return { id, name, slot, look, position: { x, y, z }, yaw, pitch, headYaw, verticalSpeed, grounded, sneak, speed, movement, ack };
  }
}
defineTypes(Player, {
  name: 'string', connected: 'boolean', slot: 'uint8', x: 'float32', y: 'float32', z: 'float32',
  yaw: 'float32', verticalSpeed: 'float32', grounded: 'boolean', sneak: 'boolean', speed: 'float32', movement: 'string', ack: 'uint32',
  pitch: 'float32', headYaw: 'float32', look: 'string',
});

export class Interaction extends Schema {
  declare active: boolean;
  declare uses: number;
  declare by: string;

  constructor() {
    super();
    Object.assign(this, { active: false, uses: 0, by: '' });
  }
}
defineTypes(Interaction, { active: 'boolean', uses: 'uint32', by: 'string' });

// One locker's shared state. item is an item type ID, or '' when the locker is empty.
export class LockerSlot extends Schema {
  declare open: boolean;
  declare item: string;
  declare by: string;
  // The player hiding inside (large lockers only), or ''. One at a time; the server owns it.
  declare occupant: string;

  constructor() {
    super();
    Object.assign(this, { open: false, item: '', by: '', occupant: '' });
  }
}
defineTypes(LockerSlot, { open: 'boolean', item: 'string', by: 'string', occupant: 'string' });

// One drawer's or cabinet door's shared state. item is an item type ID, or '' when it is empty. The server owns it.
export class StorageSlot extends Schema {
  declare open: boolean;
  declare item: string;
  declare by: string;

  constructor() {
    super();
    Object.assign(this, { open: false, item: '', by: '' });
  }
}
defineTypes(StorageSlot, { open: 'boolean', item: 'string', by: 'string' });

// One desk's shared state: the player hiding under it, or ''. One at a time; the server owns it.
export class DeskSlot extends Schema {
  declare occupant: string;

  constructor() {
    super();
    this.occupant = '';
  }
}
defineTypes(DeskSlot, { occupant: 'string' });

// One door's shared state. open is where the door is heading; angle is where it is now: 0 shut, +90 degrees open into
// the room, -90 degrees open out of it (room doors open away from whoever pushes them).
export class DoorSlot extends Schema {
  declare open: boolean;
  declare angle: number;
  declare by: string;

  constructor() {
    super();
    Object.assign(this, { open: false, angle: 0, by: '' });
  }
}
defineTypes(DoorSlot, { open: 'boolean', angle: 'float32', by: 'string' });

// One CCTV camera's shared state: how many players watch it (above 0, its red light is on), and how far it is
// turned from its resting aim in radians (positive yaw turns left, positive pitch tilts up).
export class CctvSlot extends Schema {
  declare watchers: number;
  declare yaw: number;
  declare pitch: number;

  constructor() {
    super();
    Object.assign(this, { watchers: 0, yaw: 0, pitch: 0 });
  }
}
defineTypes(CctvSlot, { watchers: 'uint8', yaw: 'float32', pitch: 'float32' });

// One elevator's shared state: everything its simulation needs (see ElevatorState in elevators.ts), plus whether it
// has power. Clients copy it to draw the car and predict it between updates.
export class ElevatorSlot extends Schema {
  declare y: number;
  declare speed: number;
  declare phase: ElevatorPhase;
  declare door: number;
  declare timer: number;
  declare direction: number;
  declare target: number;
  declare carCalls: number;
  declare hallCalls: number;
  declare powered: boolean;

  constructor() {
    super();
    Object.assign(this, {
      y: 0, speed: 0, phase: 'idle', door: 0, timer: 0, direction: 0, target: -1, carCalls: 0, hallCalls: 0, powered: true,
    });
  }

  // A plain copy for the simulation.
  snapshot(): ElevatorState {
    const { y, speed, phase, door, timer, direction, target, carCalls, hallCalls } = this;
    return { y, speed, phase, door, timer, direction: direction as ElevatorState['direction'], target, carCalls, hallCalls };
  }
}
defineTypes(ElevatorSlot, {
  y: 'float64', speed: 'float32', phase: 'string', door: 'float32', timer: 'float32', direction: 'int8', target: 'int8',
  carCalls: 'uint32', hallCalls: 'uint32', powered: 'boolean',
});

// A player's collected items: item type ID -> quantity.
export class Bag extends Schema {
  declare items: MapSchema<number>;

  constructor() {
    super();
    this.items = new MapSchema<number>();
  }
}
defineTypes(Bag, { items: { map: 'uint16' } });

export class PracticeState extends Schema {
  declare phase: 'practice' | 'hunt';
  declare mapId: string;
  declare players: MapSchema<Player>;
  declare interactions: MapSchema<Interaction>;
  declare lockers: MapSchema<LockerSlot>;
  declare bags: MapSchema<Bag>;
  declare doors: MapSchema<DoorSlot>;
  declare cctv: MapSchema<CctvSlot>;
  declare elevators: MapSchema<ElevatorSlot>;
  declare desks: MapSchema<DeskSlot>;
  declare storage: MapSchema<StorageSlot>;

  constructor() {
    super();
    this.phase = 'practice';
    this.mapId = '';
    this.players = new MapSchema<Player>();
    this.interactions = new MapSchema<Interaction>();
    this.lockers = new MapSchema<LockerSlot>();
    this.bags = new MapSchema<Bag>();
    this.doors = new MapSchema<DoorSlot>();
    this.cctv = new MapSchema<CctvSlot>();
    this.elevators = new MapSchema<ElevatorSlot>();
    this.desks = new MapSchema<DeskSlot>();
    this.storage = new MapSchema<StorageSlot>();
  }
}
defineTypes(PracticeState, {
  phase: 'string', mapId: 'string', players: { map: Player }, interactions: { map: Interaction },
  lockers: { map: LockerSlot }, bags: { map: Bag }, doors: { map: DoorSlot }, cctv: { map: CctvSlot },
  elevators: { map: ElevatorSlot }, desks: { map: DeskSlot }, storage: { map: StorageSlot },
});
