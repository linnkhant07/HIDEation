import { INTERACT_DISTANCE, LOCKER_ANIMATION_MS, lockerReach, pickItemType, readLockerRequest } from '@hop/shared';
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
};

// Owns every locker's open state and contents, and every player's bag. Each locker has its own slot and timer.
export class LockerSystem {
  private specs: Map<string, LockerSpec>;
  private moved = new Map<string, number>();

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
      slot.item = this.hooks.random() < this.hooks.chance ? pickItemType(this.hooks.random()).id : '';
    }
  }

  // A new round: fresh contents and empty bags.
  reset() {
    this.fill();
    for (const bag of this.state.bags.values()) bag.items.clear();
  }

  join(playerId: string) { this.state.bags.set(playerId, new Bag()); }

  leave(playerId: string) { this.state.bags.delete(playerId); }

  // Handles one 'locker' message. Returns true when it changed something.
  request(playerId: string, payload: unknown): boolean {
    const request = readLockerRequest(payload);
    const spec = request && this.specs.get(request.lockerId);
    const slot = spec && this.state.lockers.get(spec.id);
    if (!request || !spec || !slot || !this.hooks.canUse(playerId) ||
        !this.hooks.canReach(playerId, lockerReach(spec), INTERACT_DISTANCE)) return false;
    const now = this.hooks.now();
    if (now - (this.moved.get(spec.id) ?? -Infinity) < LOCKER_ANIMATION_MS) return false;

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
}
