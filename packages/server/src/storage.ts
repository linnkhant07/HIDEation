import { INTERACT_DISTANCE, STORAGE_ANIMATION_MS, readStorageRequest, rollStorageItem, storageReach } from '@hop/shared';
import type { StoragePickup, StorageSpec, Vec3 } from '@hop/shared';
import { StorageSlot } from '@hop/shared/state';
import type { PracticeState } from '@hop/shared/state';

export type StorageHooks = {
  // Chance from 0 to 1 that a drawer or cabinet holds an item.
  chance: number;
  // Random number in [0, 1).
  random: () => number;
  // Current time in milliseconds.
  now: () => number;
  canReach: (playerId: string, point: Vec3, range: number) => boolean;
  canUse: (playerId: string) => boolean;
  picked: (playerId: string, pickup: StoragePickup) => void;
};

// Owns every drawer's and cabinet door's open state and contents. Items taken go into the same bags as locker items
// (the LockerSystem owns the bags). Nobody can be inside one, so it needs nothing when players leave or move.
export class StorageSystem {
  private specs: Map<string, StorageSpec>;
  private moved = new Map<string, number>();

  constructor(private state: PracticeState, storage: readonly StorageSpec[], private hooks: StorageHooks) {
    this.specs = new Map(storage.map(spec => [spec.id, spec]));
    for (const id of this.specs.keys()) state.storage.set(id, new StorageSlot());
  }

  // Shuts everything and rolls new contents: when a practice room opens, and at every round start.
  reset() {
    this.moved.clear();
    for (const [id, spec] of this.specs) {
      const slot = this.state.storage.get(id)!;
      Object.assign(slot, { open: false, by: '', item: rollStorageItem(spec, this.hooks.chance, this.hooks.random) });
    }
  }

  // Handles one 'storage' message. Returns true when it changed something.
  request(playerId: string, payload: unknown): boolean {
    const request = readStorageRequest(payload);
    const spec = request && this.specs.get(request.storageId);
    const slot = spec && this.state.storage.get(spec.id);
    if (!request || !spec || !slot || !this.hooks.canUse(playerId) ||
        !this.hooks.canReach(playerId, storageReach(spec), INTERACT_DISTANCE)) return false;
    const now = this.hooks.now();
    if (request.kind === 'toggle') {
      // Already the way this player wants it (someone else got there first), or still moving: nothing to do.
      if (slot.open === request.open || now - (this.moved.get(spec.id) ?? -Infinity) < STORAGE_ANIMATION_MS) return false;
      slot.open = request.open;
      slot.by = playerId;
      this.moved.set(spec.id, now);
      return true;
    }
    const bag = this.state.bags.get(playerId);
    const itemId = slot.item;
    if (!slot.open || !itemId || !bag) return false;
    slot.item = '';
    bag.items.set(itemId, (bag.items.get(itemId) ?? 0) + 1);
    this.hooks.picked(playerId, { storageId: spec.id, itemId });
    return true;
  }
}
