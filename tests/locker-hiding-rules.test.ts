import { describe, expect, it } from 'vitest';
import {
  EXIT_PROMPT, HIDE_PROMPT, LOCKERS, LOCKER_ANIMATION_MS, OFFICE_MAP, canHideIn, exitSpots, hidingSpot, lockerCabinet,
  lockerGrid, readLockerRequest,
} from '@hop/shared';
import type { LockerRequest, Vec3 } from '@hop/shared';
import { PracticeState } from '@hop/shared/state';
import { LockerSystem } from '../packages/server/src/lockers.js';

// One large standing locker and a small bank, both facing +z.
const LARGE = lockerCabinet({
  id: 'large', label: 'Large', tag: 'L', x: 0, bottom: 0, frontZ: 0, facing: 1, width: 0.8, height: 2, depth: 0.8,
  frame: '#ccc', doorColor: '#c33',
}).locker;
const OTHER = lockerCabinet({
  id: 'other', label: 'Other', tag: 'O', x: 2, bottom: 0, frontZ: 0, facing: 1, width: 0.8, height: 2, depth: 0.8,
  frame: '#ccc', doorColor: '#c33',
}).locker;
const SMALL = lockerGrid({
  id: 'small', x: -3, bottom: 0, frontZ: 0, facing: 1, cols: 1, rows: 1, cellWidth: 0.8, cellHeight: 0.4, depth: 0.8,
  frame: '#ccc', doorColor: () => '#c33',
}).lockers[0];

function rig(chance = 0) {
  const state = new PracticeState();
  let clock = 10_000;
  const world = { reach: true, room: true };
  const moves: { id: string; feet: Vec3; yaw?: number }[] = [];
  const lockers = new LockerSystem(state, [LARGE, OTHER, SMALL], {
    chance, random: () => 0.5, now: () => clock,
    canReach: () => world.reach, canUse: () => true, picked: () => {},
    move: (id, feet, yaw) => moves.push({ id, feet, yaw }),
    room: (_id, feet) => world.room ? feet : undefined,
  });
  lockers.fill();
  for (const id of ['p', 'q', 'a', 'b', 'hider', 'seeker']) lockers.join(id);
  const send = (id: string, kind: LockerRequest['kind'], lockerId = LARGE.id) => lockers.request(id, { kind, lockerId });
  // Lets door animations finish.
  const wait = (ms = LOCKER_ANIMATION_MS + 10) => { clock += ms; lockers.step(); };
  const slot = (id = LARGE.id) => state.lockers.get(id)!;
  return { lockers, state, world, moves, send, wait, slot };
}

describe('which lockers can be hidden in', () => {
  it('marks only large standing lockers as hideable, all 8 in the Office Building, and none of the locker wall', () => {
    expect(LARGE.hideable).toBe(true);
    expect(SMALL.hideable).toBeFalsy();
    const hideable = LOCKERS.filter(locker => locker.hideable);
    expect(hideable.map(locker => locker.label)).toEqual(OFFICE_MAP.lockers!.filter(locker => /^Room \d+ Locker$/.test(locker.label)).map(locker => locker.label));
    expect(hideable).toHaveLength(8);
  });

  it('allows hiding only in an open, empty, unoccupied large locker', () => {
    const empty = { open: true, item: '', occupant: '' };
    expect(canHideIn(LARGE, empty)).toBe(true);
    expect(canHideIn(LARGE, { ...empty, open: false })).toBe(false);
    expect(canHideIn(LARGE, { ...empty, item: 'cardboard-box' })).toBe(false);
    expect(canHideIn(LARGE, { ...empty, occupant: 'someone' })).toBe(false);
    expect(canHideIn(SMALL, empty)).toBe(false);
    expect([HIDE_PROMPT, EXIT_PROMPT]).toEqual(['Hide in Locker', 'Exit Locker']);
  });

  it('accepts hide and exit requests and rejects anything else', () => {
    expect(readLockerRequest({ kind: 'hide', lockerId: 'a' })).toEqual({ kind: 'hide', lockerId: 'a' });
    expect(readLockerRequest({ kind: 'exit', lockerId: 'a' })).toEqual({ kind: 'exit', lockerId: 'a' });
    expect(readLockerRequest({ kind: 'jump-in', lockerId: 'a' })).toBeUndefined();
  });
});

describe('where a hider stands', () => {
  // A player: 0.31 m radius, 1.72 m tall, with a backpack reaching 0.375 m behind their middle.
  it('fits a player fully inside every large locker, facing out, clear of every board', () => {
    for (const locker of [LARGE, ...LOCKERS.filter(entry => entry.hideable)]) {
      const { feet, yaw } = hidingSpot(locker);
      const floor = locker.front.y - locker.opening.height / 2;
      const ceiling = floor + locker.opening.height;
      const back = locker.front.z - locker.facing * locker.opening.depth;
      // Sideways inside the walls.
      expect(Math.abs(feet.x - locker.front.x) + 0.31, locker.id).toBeLessThan(locker.opening.width / 2);
      // Body and backpack between the back board and the door.
      expect((feet.z - back) * locker.facing - 0.375, locker.id).toBeGreaterThan(0);
      expect((locker.front.z - feet.z) * locker.facing - 0.31, locker.id).toBeGreaterThan(0);
      // Standing on the floor with headroom.
      expect(feet.y).toBeGreaterThanOrEqual(floor);
      expect(feet.y + 1.72, locker.id).toBeLessThan(ceiling);
      // Looking out: yaw 0 looks toward -z.
      expect(-Math.cos(yaw), locker.id).toBeCloseTo(locker.facing);
    }
  });

  it('offers places to step out in front of the locker, outside the door', () => {
    for (const spot of exitSpots(LARGE)) expect((spot.z - LARGE.front.z) * LARGE.facing).toBeGreaterThan(0.7);
  });
});

describe('hiding and leaving', () => {
  it('puts a player inside an open empty large locker and lets nobody else in', () => {
    const t = rig();
    expect(t.send('hider', 'hide')).toBe(false); // closed
    t.send('hider', 'toggle');
    t.wait();
    expect(t.send('hider', 'hide')).toBe(true);
    expect(t.slot().occupant).toBe('hider');
    expect(t.lockers.hidingIn('hider')).toBe(LARGE.id);
    expect(t.moves.at(-1)).toEqual({ id: 'hider', ...hidingSpot(LARGE) });
    // Occupied: nobody else, and not the same player twice or in a second locker.
    expect(t.send('seeker', 'hide')).toBe(false);
    t.send('seeker', 'toggle', OTHER.id);
    t.wait();
    expect(t.send('hider', 'hide', OTHER.id)).toBe(false);
    // The door stays open; anyone, the hider included, can close and open it.
    expect(t.slot().open).toBe(true);
    expect(t.send('hider', 'toggle')).toBe(true);
    expect(t.lockers.concealed('hider')).toBe(true);
    t.wait();
    expect(t.send('seeker', 'toggle')).toBe(true);
    expect(t.lockers.concealed('hider')).toBe(false);
    expect(t.slot().occupant).toBe('hider');
  });

  it('lets only the first of two simultaneous presses in', () => {
    const t = rig();
    t.send('a', 'toggle');
    t.wait();
    expect([t.send('a', 'hide'), t.send('b', 'hide')]).toEqual([true, false]);
    expect(t.slot().occupant).toBe('a');
  });

  it('never hides anyone in a small locker, a locker with an item, one out of reach, or one whose door is moving', () => {
    const t = rig(1);
    t.send('p', 'toggle', SMALL.id);
    t.send('p', 'toggle');
    t.wait();
    expect(t.slot(SMALL.id).open).toBe(true);
    expect(t.send('p', 'hide', SMALL.id)).toBe(false);
    // The large locker holds an item: no hiding until it is taken.
    expect(t.slot().item).not.toBe('');
    expect(t.send('p', 'hide')).toBe(false);
    expect(t.send('p', 'pickup')).toBe(true);
    // Out of reach (or not facing it): refused.
    t.world.reach = false;
    expect(t.send('p', 'hide')).toBe(false);
    t.world.reach = true;
    // Just closed and reopened: the door is still swinging.
    t.send('p', 'toggle');
    t.wait();
    t.send('p', 'toggle');
    expect(t.send('p', 'hide')).toBe(false);
    t.wait();
    expect(t.send('p', 'hide')).toBe(true);
  });

  it('steps out at once through an open door, and waits for a closed one to open first', () => {
    const t = rig();
    t.send('p', 'toggle');
    t.wait();
    t.send('p', 'hide');
    // Open: straight out to the first spot with room.
    expect(t.send('p', 'exit')).toBe(true);
    expect(t.slot().occupant).toBe('');
    expect(t.moves.at(-1)).toEqual({ id: 'p', feet: exitSpots(LARGE)[0], yaw: undefined });
    // Hide again and shut the door: leaving opens it, and the player steps out once it has.
    t.send('p', 'hide');
    t.send('p', 'toggle');
    t.wait();
    expect(t.slot().open).toBe(false);
    const moved = t.moves.length;
    // Leaving does not depend on reach or facing: a hider may be turned any way.
    t.world.reach = false;
    expect(t.send('p', 'exit')).toBe(true);
    expect(t.slot().open).toBe(true);
    expect(t.slot().occupant).toBe('p');
    expect(t.moves).toHaveLength(moved);
    t.wait(LOCKER_ANIMATION_MS / 2);
    expect(t.slot().occupant).toBe('p');
    t.wait();
    expect(t.slot().occupant).toBe('');
    expect(t.lockers.hidingIn('p')).toBeUndefined();
    expect(t.moves.at(-1)?.feet).toEqual(exitSpots(LARGE)[0]);
  });

  it('refuses to let a player out where there is no room to stand, and keeps them safely inside', () => {
    const t = rig();
    t.send('p', 'toggle');
    t.wait();
    t.send('p', 'hide');
    t.world.room = false;
    expect(t.send('p', 'exit')).toBe(false);
    expect(t.slot().occupant).toBe('p');
    t.world.room = true;
    expect(t.send('p', 'exit')).toBe(true);
    expect(t.slot().occupant).toBe('');
  });

  it('only lets the occupant leave', () => {
    const t = rig();
    t.send('p', 'toggle');
    t.wait();
    t.send('p', 'hide');
    expect(t.send('q', 'exit')).toBe(false);
    expect(t.slot().occupant).toBe('p');
  });

  it('frees the locker when the hider leaves the room or is moved by the game, and never rolls an item into an occupied one', () => {
    const t = rig();
    t.send('p', 'toggle');
    t.wait();
    t.send('p', 'hide');
    t.lockers.release('p');
    expect(t.slot().occupant).toBe('');
    expect(t.send('q', 'hide')).toBe(true);
    t.lockers.leave('q');
    expect(t.slot().occupant).toBe('');
    expect(t.lockers.hidingIn('q')).toBeUndefined();

    // With every locker filled, an occupied one still stays empty.
    const full = rig(1);
    full.send('p', 'toggle');
    full.wait();
    expect(full.send('p', 'pickup')).toBe(true);
    expect(full.send('p', 'hide')).toBe(true);
    full.lockers.fill();
    expect(full.slot().item).toBe('');
    expect(full.slot(OTHER.id).item).not.toBe('');
  });
});
