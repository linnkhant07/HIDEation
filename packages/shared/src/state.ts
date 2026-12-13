import { MapSchema, Schema, defineTypes } from '@colyseus/schema';
import type { MovementMode, PlayerState } from './contracts.js';

export class Player extends Schema {
  declare name: string;
  declare slot: number;
  declare x: number;
  declare y: number;
  declare z: number;
  declare yaw: number;
  declare verticalSpeed: number;
  declare grounded: boolean;
  declare sneak: boolean;
  declare speed: number;
  declare movement: MovementMode;
  declare ack: number;

  constructor() {
    super();
    Object.assign(this, {
      name: '', slot: 0, x: 0, y: 0, z: 0, yaw: 0, verticalSpeed: 0,
      grounded: false, sneak: false, speed: 0, movement: 'idle', ack: 0,
    });
  }

  snapshot(id: string): PlayerState {
    const { name, slot, x, y, z, yaw, verticalSpeed, grounded, sneak, speed, movement, ack } = this;
    return { id, name, slot, position: { x, y, z }, yaw, verticalSpeed, grounded, sneak, speed, movement, ack };
  }
}
defineTypes(Player, {
  name: 'string', slot: 'uint8', x: 'float32', y: 'float32', z: 'float32',
  yaw: 'float32', verticalSpeed: 'float32', grounded: 'boolean', sneak: 'boolean', speed: 'float32', movement: 'string', ack: 'uint32',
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

  constructor() {
    super();
    Object.assign(this, { open: false, item: '', by: '' });
  }
}
defineTypes(LockerSlot, { open: 'boolean', item: 'string', by: 'string' });

// One door's shared state. open is where the door is heading; angle is where it is now (0 closed, 90 degrees open).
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

// How many players are watching one CCTV camera. Above 0, its red light is on.
export class CctvSlot extends Schema {
  declare watchers: number;

  constructor() {
    super();
    this.watchers = 0;
  }
}
defineTypes(CctvSlot, { watchers: 'uint8' });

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
  }
}
defineTypes(PracticeState, {
  phase: 'string', mapId: 'string', players: { map: Player }, interactions: { map: Interaction },
  lockers: { map: LockerSlot }, bags: { map: Bag }, doors: { map: DoorSlot }, cctv: { map: CctvSlot },
});
