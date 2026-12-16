import { beforeAll, expect, it } from 'vitest';
import { IDLE, OFFICE_MAP, initialElevator, insideCar, pressElevator } from '@hop/shared';
import type { ElevatorState, Movement, Vec3 } from '@hop/shared';
import { LobbyPhysics, initializePhysics } from '@hop/shared/physics';
import type { Character } from '@hop/shared/physics';

const [LEFT, RIGHT] = OFFICE_MAP.elevators!;
const DT = 1 / 30;

beforeAll(() => initializePhysics());

function world() {
  const physics = new LobbyPhysics(OFFICE_MAP);
  const states = new Map<string, ElevatorState>([[LEFT.id, initialElevator(LEFT)], [RIGHT.id, initialElevator(RIGHT)]]);
  physics.setElevators(states);
  const bodies: Character[] = [];
  const add = (at: Vec3) => {
    const body = physics.addCharacter(at);
    physics.reset(body, { position: at, verticalSpeed: 0, grounded: true });
    bodies.push(body);
    return body;
  };
  // One tick: elevators first (carrying riders), then everyone's own movement, as on the server.
  const tick = (moves = new Map<Character, Partial<Movement>>(), powered = true) => {
    physics.stepElevators(states, DT, powered, bodies);
    for (const body of bodies) physics.move(body, { ...IDLE, ...moves.get(body) });
  };
  const ticks = (count: number, moves?: Map<Character, Partial<Movement>>, powered = true) => {
    for (let i = 0; i < count; i++) tick(moves, powered);
  };
  const until = (done: () => boolean, moves?: Map<Character, Partial<Movement>>, powered = true) => {
    for (let i = 0; i < 30 * 40 && !done(); i++) tick(moves, powered);
    return done();
  };
  const left = states.get(LEFT.id)!;
  const press = (kind: 'call' | 'select', floor: number) => pressElevator(LEFT, left, { kind, elevatorId: LEFT.id, floor }, true);
  return { physics, states, left, add, tick, ticks, until, press };
}

// The lobby in front of the left elevator on floor 1, and a spot well inside its car.
const lobby = (y = 0.02) => ({ x: LEFT.x, y, z: -10.4 });
// Shut landing doors sit at z = -11.83. A body pressed against them (radius 0.31) gets no further than this.
const SHUT = -11.6;

it('blocks the shut doorway, lets a player walk in once the doors open, and carries them up to the next floor', () => {
  const w = world();
  const rider = w.add(lobby());
  const walkIn = new Map([[rider, { z: -1 }]]);
  // Doors shut: walking at them goes nowhere.
  w.ticks(60, walkIn);
  expect(rider.pose.position.z).toBeGreaterThan(SHUT);
  // Call it: it is already here, so the doors open, and the player walks in.
  w.press('call', 0);
  expect(w.until(() => w.left.phase === 'open')).toBe(true);
  expect(w.until(() => insideCar(LEFT, w.left.y, rider.pose.position) && rider.pose.position.z < -13.3, walkIn)).toBe(true);
  // Up to floor 2: the rider rises with the floor, never sinking into it or floating above it.
  w.press('select', 1);
  let worst = 0;
  expect(w.until(() => {
    worst = Math.max(worst, Math.abs(rider.pose.position.y - w.left.y));
    return w.left.phase === 'open' && w.left.y === 4;
  })).toBe(true);
  expect(worst).toBeLessThan(0.08);
  expect(rider.pose.position.y).toBeGreaterThan(3.95);
  expect(insideCar(LEFT, 4, rider.pose.position)).toBe(true);
  // Out onto the floor 2 lobby.
  const walkOut = new Map([[rider, { z: 1 }]]);
  expect(w.until(() => rider.pose.position.z > -10.8, walkOut)).toBe(true);
  expect(rider.pose.position.y).toBeGreaterThan(3.9);
  w.physics.dispose();
});

it('keeps riders inside between floors: closed doors, walls and a mid-shaft stop without power', () => {
  const w = world();
  const rider = w.add(lobby());
  w.press('call', 0);
  w.until(() => w.left.phase === 'open');
  w.until(() => rider.pose.position.z < -13.3, new Map([[rider, { z: -1 }]]));
  w.press('select', 2);
  w.until(() => w.left.y > 2);
  // Power fails between floors: the car stops dead and the rider stays put on its floor.
  w.ticks(1, undefined, false);
  const stopped = w.left.y;
  for (const way of [{ z: 1 }, { x: 1 }, { x: -1 }, { z: -1 }]) {
    w.ticks(45, new Map([[rider, { ...way, sprint: true }]]), false);
    expect(insideCar(LEFT, w.left.y, rider.pose.position)).toBe(true);
  }
  expect(w.left.y).toBe(stopped);
  expect(Math.abs(rider.pose.position.y - stopped)).toBeLessThan(0.05);
  // Power back: it finishes the trip to floor 3 with the rider aboard.
  expect(w.until(() => w.left.phase === 'open')).toBe(true);
  expect(w.left.y).toBe(8);
  expect(rider.pose.position.y).toBeGreaterThan(7.95);
  w.physics.dispose();
});

it('never lets anyone into an empty shaft: landing doors stay shut on floors the car is not at', () => {
  const w = world();
  // The car sits at floor 1 with its doors open; on floor 2 the landing doors stay shut.
  w.press('call', 0);
  w.until(() => w.left.phase === 'open');
  const upstairs = w.add(lobby(4.02));
  w.ticks(90, new Map([[upstairs, { z: -1, sprint: true }]]));
  expect(upstairs.pose.position.z).toBeGreaterThan(SHUT);
  expect(upstairs.pose.position.y).toBeGreaterThan(3.9);
  // The right elevator is a different car: its doors never opened.
  const right = w.add({ x: RIGHT.x, y: 0.02, z: -10.4 });
  w.ticks(60, new Map([[right, { z: -1 }]]));
  expect(right.pose.position.z).toBeGreaterThan(SHUT);
  expect(w.states.get(RIGHT.id)!.door).toBe(0);
  w.physics.dispose();
});

it('holds the doors open while someone stands in the doorway, and leaves once they step in', () => {
  const w = world();
  const rider = w.add(lobby());
  w.press('call', 0);
  w.until(() => w.left.phase === 'open');
  // Step into the doorway and stop there.
  w.until(() => rider.pose.position.z < -11.75, new Map([[rider, { z: -1 }]]));
  w.press('select', 1);
  w.ticks(30 * 8);
  expect(w.left.y).toBe(0);
  expect(w.left.door).toBeGreaterThan(0.5);
  // Step fully inside: the doors close and the car goes up with the rider.
  w.until(() => rider.pose.position.z < -13.3, new Map([[rider, { z: -1 }]]));
  expect(w.until(() => w.left.y === 4 && w.left.phase === 'open')).toBe(true);
  expect(rider.pose.position.y).toBeGreaterThan(3.95);
  w.physics.dispose();
});
