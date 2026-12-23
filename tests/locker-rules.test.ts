import { describe, expect, it } from 'vitest';
import {
  ITEM_TYPES, LOCKERS, LOCKER_DOOR_THICKNESS, LOCKER_OPEN_ANGLE, OFFICE_MAP, itemFits, lockerAction, lockerGrid,
  lockerHinge, lockerPrompt, doorPrompt, pickItemType, validateMap,
} from '@hop/shared';
import type { LockerSpec, Vec3 } from '@hop/shared';
import { PracticeState } from '@hop/shared/state';
import { LockerSystem } from '../packages/server/src/lockers.js';

const GRID = lockerGrid({
  id: 'unit', x: 0, bottom: 0, frontZ: 0, facing: -1, cols: 3, rows: 2,
  cellWidth: 0.8, cellHeight: 0.4, depth: 0.8, frame: '#cccccc', doorColor: () => '#cc3333',
});

function system({ chance = 1, reach = true } = {}) {
  const state = new PracticeState();
  let now = 10_000;
  let draws = 0;
  const pickups: string[] = [];
  const lockers = new LockerSystem(state, GRID.lockers, {
    chance, random: () => (draws++ % 10) / 10, now: () => now,
    canReach: () => reach, canUse: () => true, picked: (_id, pickup) => pickups.push(pickup.itemId),
    // Small lockers are never hidden in; see locker-hiding-rules.test.ts.
    move: () => {}, room: () => undefined,
  });
  lockers.fill();
  lockers.join('ark');
  lockers.join('linn');
  return {
    state, lockers, pickups,
    wait(ms: number) { now += ms; },
    slot: (id: string) => state.lockers.get(id)!,
    bag: (player: string) => Object.fromEntries(state.bags.get(player)!.items),
  };
}

describe('locker rules', () => {
  it('keeps every locker independent and blocks presses while a door moves', () => {
    const t = system();
    const [a, b, c] = GRID.lockers.map(locker => locker.id);
    expect(t.lockers.request('ark', { kind: 'toggle', lockerId: a })).toBe(true);
    expect(t.slot(a).open).toBe(true);
    expect(t.slot(b).open).toBe(false);
    expect(t.slot(c).open).toBe(false);
    // The same door cannot be pressed again mid-swing, but a neighbour can.
    expect(t.lockers.request('linn', { kind: 'toggle', lockerId: a })).toBe(false);
    expect(t.lockers.request('linn', { kind: 'toggle', lockerId: b })).toBe(true);
    t.wait(400);
    expect(t.lockers.request('ark', { kind: 'toggle', lockerId: a })).toBe(true);
    expect(t.slot(a).open).toBe(false);
    expect(t.slot(b).open).toBe(true);
  });

  it('hands over one item once, and reopening never refills the locker', () => {
    const t = system();
    const id = GRID.lockers[0].id;
    const itemId = t.slot(id).item;
    expect(itemId).not.toBe('');
    expect(t.lockers.request('ark', { kind: 'pickup', lockerId: id })).toBe(false);
    t.lockers.request('ark', { kind: 'toggle', lockerId: id });
    expect(t.lockers.request('ark', { kind: 'pickup', lockerId: id })).toBe(false);
    t.wait(400);
    expect(t.lockers.request('ark', { kind: 'pickup', lockerId: id })).toBe(true);
    expect(t.lockers.request('linn', { kind: 'pickup', lockerId: id })).toBe(false);
    expect(t.lockers.request('ark', { kind: 'pickup', lockerId: id })).toBe(false);
    expect(t.bag('ark')).toEqual({ [itemId]: 1 });
    expect(t.bag('linn')).toEqual({});
    expect(t.pickups).toEqual([itemId]);
    t.lockers.request('ark', { kind: 'toggle', lockerId: id });
    t.wait(400);
    t.lockers.request('ark', { kind: 'toggle', lockerId: id });
    expect(t.slot(id).open).toBe(true);
    expect(t.slot(id).item).toBe('');
  });

  it('stacks quantities, follows the item chance, and resets for a new round', () => {
    const none = system({ chance: 0 });
    expect(Array.from(none.state.lockers.values()).every(slot => slot.item === '')).toBe(true);

    const t = system();
    expect(Array.from(t.state.lockers.values()).every(slot => slot.item !== '')).toBe(true);
    for (const locker of GRID.lockers) {
      t.lockers.request('ark', { kind: 'toggle', lockerId: locker.id });
    }
    t.wait(400);
    for (const locker of GRID.lockers) t.lockers.request('ark', { kind: 'pickup', lockerId: locker.id });
    const counts = Object.values(t.bag('ark'));
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(GRID.lockers.length);
    expect(counts.some(count => count > 1)).toBe(true);

    t.lockers.reset();
    expect(t.bag('ark')).toEqual({});
    for (const slot of t.state.lockers.values()) {
      expect(slot.open).toBe(false);
      expect(slot.item).not.toBe('');
    }
  });

  it('rejects requests that are malformed, unknown or out of reach', () => {
    const t = system({ reach: false });
    const id = GRID.lockers[0].id;
    expect(t.lockers.request('ark', { kind: 'toggle', lockerId: id })).toBe(false);
    const ok = system();
    for (const payload of [null, 'toggle', { kind: 'kick', lockerId: id }, { kind: 'toggle', lockerId: 'nope' }, { kind: 'toggle' }]) {
      expect(ok.lockers.request('ark', payload)).toBe(false);
    }
    t.lockers.leave('ark');
    expect(t.state.bags.has('ark')).toBe(false);
  });

  it('maps each target to exactly one action and the agreed prompt', () => {
    const locker = GRID.lockers[0];
    expect(lockerAction(false, true, 'door')).toBe('open');
    expect(lockerAction(true, true, 'item')).toBe('pickup');
    expect(lockerAction(true, true, 'opening')).toBe('pickup');
    expect(lockerAction(true, true, 'door')).toBe('close');
    expect(lockerAction(true, false, 'opening')).toBe('close');
    // The agreed wording, letter for letter.
    // Labels name the action only; the locker's name and what is inside go in the smaller line under it.
    expect(lockerPrompt(locker, false, undefined, 'door')).toEqual({ action: 'open', title: 'Open Locker', hint: 'Locker 01' });
    expect(lockerPrompt(locker, true, 'Small Package', 'item')).toEqual({ action: 'pickup', title: 'Pick Up', hint: 'Small Package' });
    expect(lockerPrompt(locker, true, 'Small Package', 'door')).toEqual({ action: 'close', title: 'Close Locker', hint: 'Locker 01' });
    expect(lockerPrompt(locker, true, undefined, 'opening')).toEqual({ action: 'close', title: 'Close Locker', hint: 'Locker 01 · Empty' });
    expect(doorPrompt(false)).toBe('Open Door');
    expect(doorPrompt(true)).toBe('Close Door');
  });

  it('weights item types and always picks one', () => {
    expect(pickItemType(0).id).toBe(ITEM_TYPES[0].id);
    expect(pickItemType(0.9999).id).toBe(ITEM_TYPES[ITEM_TYPES.length - 1].id);
    expect(new Set(Array.from({ length: 100 }, (_, i) => pickItemType(i / 100).id)).size).toBe(ITEM_TYPES.length);
  });
});

describe('Office Building lockers', () => {
  const inside = (point: Vec3, solid: { center: Vec3; size: Vec3 }, shrink = 0.002) =>
    (['x', 'y', 'z'] as const).every(axis => Math.abs(point[axis] - solid.center[axis]) < solid.size[axis] / 2 - shrink);

  it('has 90 wall lockers and 8 office lockers on a valid map', () => {
    expect(validateMap(OFFICE_MAP)).toEqual([]);
    expect(LOCKERS).toHaveLength(98);
    expect(new Set(LOCKERS.map(locker => locker.id)).size).toBe(98);
    expect(LOCKERS[0].label).toBe('Locker 01');
    expect(LOCKERS[89].label).toBe('Locker 90');
    expect(LOCKERS.filter(locker => locker.label.startsWith('Room '))).toHaveLength(8);
  });

  it('fits every item inside every locker, resting on a surface', () => {
    for (const locker of LOCKERS) {
      for (const item of ITEM_TYPES) expect(itemFits(locker, item.model), `${item.id} in ${locker.id}`).toBe(true);
      const below = { ...locker.rest, y: locker.rest.y - 0.01 };
      expect(OFFICE_MAP.solids.some(solid => inside(below, solid, 0)), `${locker.id} has a floor`).toBe(true);
      expect(OFFICE_MAP.solids.some(solid => inside({ ...locker.rest, y: locker.rest.y + 0.01 }, solid, 0))).toBe(false);
    }
  });

  it('swings each door clear of walls, shelves and every other door', () => {
    const doorPoints = (locker: LockerSpec, angle: number) => {
      const hinge = lockerHinge(locker);
      const points: Vec3[] = [];
      for (let along = 0.04; along <= locker.door.width; along += 0.05) {
        for (const up of [-0.45, 0, 0.45]) {
          // Door edge position after turning `angle` about the hinge, on the panel's middle plane.
          const local = { x: locker.facing * along, z: -locker.facing * LOCKER_DOOR_THICKNESS / 2 };
          const turn = -angle;
          points.push({
            x: hinge.x + local.x * Math.cos(turn) + local.z * Math.sin(turn),
            y: hinge.y + up * locker.door.height,
            z: hinge.z - local.x * Math.sin(turn) + local.z * Math.cos(turn),
          });
        }
      }
      return points;
    };
    const slab = (locker: LockerSpec) => ({
      center: { ...locker.door.center, z: locker.door.center.z + locker.facing * LOCKER_DOOR_THICKNESS / 2 },
      size: { x: locker.door.width, y: locker.door.height, z: LOCKER_DOOR_THICKNESS },
    });
    for (const locker of LOCKERS) {
      const others = LOCKERS.filter(other => other !== locker);
      for (let step = 1; step <= 10; step++) {
        for (const point of doorPoints(locker, LOCKER_OPEN_ANGLE * step / 10)) {
          expect(OFFICE_MAP.solids.find(solid => inside(point, solid))?.id, `${locker.id} door`).toBeUndefined();
          expect(others.find(other => inside(point, slab(other)))?.id, `${locker.id} door`).toBeUndefined();
        }
      }
    }
  // Pure geometry over all 98 lockers: about 2 s alone, but slower while the whole suite runs in parallel.
  }, 20_000);
});
