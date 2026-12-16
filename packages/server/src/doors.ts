import { DOOR_OPEN_ANGLE, DOOR_SWING_SECONDS, INTERACT_DISTANCE, readDoorRequest, swingSide } from '@hop/shared';
import type { DoorSpec, Vec3 } from '@hop/shared';
import type { Character, LobbyPhysics } from '@hop/shared/physics';
import { DoorSlot } from '@hop/shared/state';
import type { PracticeState } from '@hop/shared/state';

export type DoorHooks = {
  canUse: (playerId: string) => boolean;
  // Reach check that ignores the door's own panels, so a closed door does not hide itself.
  canReach: (playerId: string, point: Vec3, range: number, doorId: string) => boolean;
  characters: () => Iterable<Character>;
  // Where a player's feet are, to decide which way a shut door opens for them.
  position: (playerId: string) => Vec3 | undefined;
};

// How far a door may overlap a player after a push before the door counts as blocked.
const BLOCKED = 0.01;
// Extra clearance added to each push so the player ends just clear of the panel.
const CLEARANCE = 0.02;

// Owns every door's open state and angle. Doors turn a little each tick, push players out of the way,
// and stop instead of forcing a player through a wall. Room doors swing both ways: the shared angle is positive when
// the door opens into its room and negative when it opens out of it.
export class DoorSystem {
  private specs: Map<string, DoorSpec>;
  private moving = new Set<string>();
  private stalled = new Set<string>();
  // Which way each door is opening, chosen on the server when it starts to open: +1 into the room, -1 out of it.
  private swing = new Map<string, 1 | -1>();

  constructor(private state: PracticeState, doors: readonly DoorSpec[], private physics: LobbyPhysics, private hooks: DoorHooks) {
    this.specs = new Map(doors.map(door => [door.id, door]));
    for (const id of this.specs.keys()) state.doors.set(id, new DoorSlot());
  }

  // Closes every door at once. Used at round start, after players have been placed away from doorways.
  reset() {
    this.moving.clear();
    this.stalled.clear();
    for (const [id, slot] of this.state.doors) {
      Object.assign(slot, { open: false, angle: 0, by: '' });
      this.physics.setDoorAngle(id, 0);
    }
  }

  request(playerId: string, payload: unknown): boolean {
    const request = readDoorRequest(payload);
    const spec = request && this.specs.get(request.doorId);
    const slot = spec && this.state.doors.get(spec.id);
    if (!spec || !slot || !this.hooks.canUse(playerId) ||
        !this.hooks.canReach(playerId, spec.center, INTERACT_DISTANCE, spec.id)) return false;
    // A swinging door ignores presses. A door held still by a player in its way can be sent back.
    if (this.moving.has(spec.id) && !this.stalled.has(spec.id)) return false;
    if (!slot.open) {
      // Opening. A shut door opens away from the player who pushes it: into the room from the hallway, out of the room
      // from inside. A door stopped part-way keeps the way it was already going and never swings through shut.
      const position = this.hooks.position(playerId);
      this.swing.set(spec.id, slot.angle !== 0 ? Math.sign(slot.angle) as 1 | -1 : position ? swingSide(spec, position) : 1);
    }
    slot.open = !slot.open;
    slot.by = playerId;
    this.moving.add(spec.id);
    this.stalled.delete(spec.id);
    return true;
  }

  // Advances every moving door by one tick.
  step(dt: number) {
    const speed = DOOR_OPEN_ANGLE / DOOR_SWING_SECONDS * dt;
    for (const id of this.moving) {
      const slot = this.state.doors.get(id)!;
      // Closing always heads back to shut from whichever side the door is on.
      const target = slot.open ? (this.swing.get(id) ?? 1) * DOOR_OPEN_ANGLE : 0;
      const from = slot.angle;
      const next = target > from ? Math.min(target, from + speed) : Math.max(target, from - speed);
      this.physics.setDoorAngle(id, next);
      if (!this.clear(id)) {
        // Someone is pinned in the door's path: hold the door where it was and try again next tick.
        this.physics.setDoorAngle(id, from);
        this.stalled.add(id);
        continue;
      }
      this.stalled.delete(id);
      slot.angle = next;
      if (next === target) this.moving.delete(id);
    }
  }

  // Pushes anyone the door now overlaps. Returns false if someone could not be moved clear.
  private clear(id: string): boolean {
    for (const character of this.hooks.characters()) {
      const push = this.physics.doorOverlap(id, character);
      if (!push) continue;
      const length = Math.hypot(push.x, push.z);
      const scale = (length + CLEARANCE) / length;
      this.physics.shove(character, { x: push.x * scale, y: 0, z: push.z * scale }, id);
      const left = this.physics.doorOverlap(id, character);
      if (left && Math.hypot(left.x, left.z) > BLOCKED) return false;
    }
    return true;
  }
}
