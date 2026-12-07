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

export class PracticeState extends Schema {
  declare phase: 'practice' | 'hunt';
  declare mapId: string;
  declare players: MapSchema<Player>;
  declare interactions: MapSchema<Interaction>;

  constructor() {
    super();
    this.phase = 'practice';
    this.mapId = '';
    this.players = new MapSchema<Player>();
    this.interactions = new MapSchema<Interaction>();
  }
}
defineTypes(PracticeState, {
  phase: 'string', mapId: 'string', players: { map: Player }, interactions: { map: Interaction },
});
