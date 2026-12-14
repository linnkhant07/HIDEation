import {
  INTERACT_DISTANCE, LOCKER_ANIMATION_MS, canHideIn, exitSpots, hidingSpot, lockerReach, pickItemType, readLockerRequest,
} from '@hop/shared';
import type { LockerPickup, LockerSpec, Vec3 } from '@hop/shared';
import { Bag, LockerSlot } from '@hop/shared/state';
import type { PracticeState } from '@hop/shared/state';

export type LockerHooks = {
  // Chance from 0 to 1 that a locker holds an item.
  chance: number;
  // Random number in [0, 1).
  random: () => number;
  // Current time in milliseconds.
  now: () => number;
  canReach: (playerId: string, point: Vec3, range: number) => boolean;
  canUse: (playerId: string) => boolean;
  picked: (playerId: string, pickup: LockerPickup) => void;
  // Moves a player to a spot (feet), facing `yaw` if given, without the usual clean-up of a forced move.
  move: (playerId: string, feet: Vec3, yaw?: number) => void;
  // Where a player could stand at a spot: on the floor there, nothing solid in the way and nobody else either.
  // Undefined when there is no room.
  room: (playerId: string, feet: Vec3) => Vec3 | undefined;
};

// Owns every locker's open state and contents, and every player's bag. Each locker has its own slot and timer.
export class LockerSystem {
  private specs: Map<string, LockerSpec>;
  private moved = new Map<string, number>();
  // Who is hiding where: player to locker. The lockers' `occupant` fields say the same for everyone to see.
  private hiding = new Map<string, string>();
  // Exits waiting for the door to finish swinging open: locker to the time it started.
  private leaving = new Map<string, number>();

  constructor(private state: PracticeState, lockers: readonly LockerSpec[], private hooks: LockerHooks) {
    this.specs = new Map(lockers.map(locker => [locker.id, locker]));
    for (const id of this.specs.keys()) state.lockers.set(id, new LockerSlot());
  }

  // Closes every locker and rolls new contents. Contents stay fixed until the next fill.
  fill() {
    this.moved.clear();
    for (const [id, slot] of this.state.lockers) {
      if (!this.specs.has(id)) continue;
      slot.open = false;
      slot.by = '';
      // Someone hiding inside means no item can appear there.
      slot.item = !slot.occupant && this.hooks.random() < this.hooks.chance ? pickItemType(this.hooks.random()).id : '';
    }
  }

  // A new round: fresh contents and empty bags.
  reset() {
    this.fill();
    for (const bag of this.state.bags.values()) bag.items.clear();
  }

  join(playerId: string) { this.state.bags.set(playerId, new Bag()); }

  leave(playerId: string) {
    this.release(playerId);
    this.state.bags.delete(playerId);
  }

  // The locker a player is hiding in, if any.
  hidingIn(playerId: string): string | undefined { return this.hiding.get(playerId); }

  // Whether a player is shut in a closed locker: nobody can see or reach them, and they cannot reach out.
  concealed(playerId: string): boolean {
    const lockerId = this.hiding.get(playerId);
    return !!lockerId && !this.state.lockers.get(lockerId)?.open;
  }

  // Frees whatever locker a player is in, without moving them. Used when they leave, are captured, moved by the game
  // or a new round starts.
  release(playerId: string) {
    const lockerId = this.hiding.get(playerId);
    if (!lockerId) return;
    this.hiding.delete(playerId);
    this.leaving.delete(lockerId);
    const slot = this.state.lockers.get(lockerId);
    if (slot?.occupant === playerId) slot.occupant = '';
  }

  // Finishes exits whose door has now opened. Called every tick.
  step() {
    const now = this.hooks.now();
    for (const [lockerId, since] of this.leaving) {
      if (now - since < LOCKER_ANIMATION_MS) continue;
      this.leaving.delete(lockerId);
      const playerId = this.state.lockers.get(lockerId)?.occupant;
      if (playerId) this.stepOut(playerId, lockerId);
    }
  }

  // Handles one 'locker' message. Returns true when it changed something.
  request(playerId: string, payload: unknown): boolean {
    const request = readLockerRequest(payload);
    const spec = request && this.specs.get(request.lockerId);
    const slot = spec && this.state.lockers.get(spec.id);
    if (!request || !spec || !slot || !this.hooks.canUse(playerId)) return false;
    const now = this.hooks.now();
    // Leaving needs only to be inside: a hider may be turned any way.
    if (request.kind === 'exit') return this.exit(playerId, spec, now);
    if (!this.hooks.canReach(playerId, lockerReach(spec), INTERACT_DISTANCE)) return false;
    if (now - (this.moved.get(spec.id) ?? -Infinity) < LOCKER_ANIMATION_MS) return false;

    if (request.kind === 'hide') return this.hide(playerId, spec);
    if (request.kind === 'toggle') {
      slot.open = !slot.open;
      slot.by = playerId;
      this.moved.set(spec.id, now);
      return true;
    }
    const bag = this.state.bags.get(playerId);
    const itemId = slot.item;
    if (!slot.open || !itemId || !bag) return false;
    slot.item = '';
    bag.items.set(itemId, (bag.items.get(itemId) ?? 0) + 1);
    this.hooks.picked(playerId, { lockerId: spec.id, itemId });
    return true;
  }

  // Into a large, open, empty, unoccupied locker. The server is the only judge, so two players pressing at once
  // cannot both get in: the first one handled takes it.
  private hide(playerId: string, spec: LockerSpec): boolean {
    const slot = this.state.lockers.get(spec.id)!;
    if (this.hiding.has(playerId) || !canHideIn(spec, slot)) return false;
    slot.occupant = playerId;
    this.hiding.set(playerId, spec.id);
    const { feet, yaw } = hidingSpot(spec);
    this.hooks.move(playerId, feet, yaw);
    return true;
  }

  // Out again. A closed door opens first, and the player steps out once it has. Refused if there is nowhere to stand.
  private exit(playerId: string, spec: LockerSpec, now: number): boolean {
    const slot = this.state.lockers.get(spec.id)!;
    if (slot.occupant !== playerId || this.leaving.has(spec.id) || !this.spotFor(playerId, spec)) return false;
    if (!slot.open) {
      slot.open = true;
      slot.by = playerId;
      this.moved.set(spec.id, now);
    }
    // Step out at once if the door is standing open; otherwise once it has finished swinging open.
    const since = this.moved.get(spec.id) ?? -Infinity;
    if (now - since >= LOCKER_ANIMATION_MS) return this.stepOut(playerId, spec.id);
    this.leaving.set(spec.id, since);
    return true;
  }

  private spotFor(playerId: string, spec: LockerSpec): Vec3 | undefined {
    for (const feet of exitSpots(spec)) {
      const spot = this.hooks.room(playerId, feet);
      if (spot) return spot;
    }
  }

  private stepOut(playerId: string, lockerId: string): boolean {
    const spec = this.specs.get(lockerId)!;
    const feet = this.spotFor(playerId, spec);
    // Nowhere to stand any more (someone moved into the way): stay inside, safe, until the next try.
    if (!feet) return false;
    this.release(playerId);
    this.hooks.move(playerId, feet);
    return true;
  }
}
