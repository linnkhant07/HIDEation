import { beforeAll, describe, expect, it } from 'vitest';
import {
  DOOR_OPEN_ANGLE, IDLE, INTERACT_DISTANCE, OFFICE_MAP, PLAN_D, PLAN_W, ROOM_NAMES, TOWER_CEILING_H, TOWER_FLOORS, TOWER_MAP, TOWER_PLANS,
  deskBody, deskCavity, deskExitSpots, deskReach, distance, exitSpots, floorY, initialElevator, insideCar, leafPose, lockerReach, planCells, pressElevator, validateMap,
} from '@hop/shared';
import type { Box, DoorLeaf, Movement, Vec3 } from '@hop/shared';
import { LobbyPhysics, initializePhysics } from '@hop/shared/physics';
import { PracticeState } from '@hop/shared/state';
import { DoorSystem } from '../packages/server/src/doors.js';

const { solids, doors = [], desks = [], lockers = [], elevators = [] } = TOWER_MAP;
// Floors with rooms so far.
const BUILT = TOWER_PLANS.flatMap((rooms, index) => rooms.length > 4 ? [index + 1] : []);
const at = (x: number, y: number, z: number): Vec3 => ({ x: x - PLAN_W / 2, y, z: z - PLAN_D / 2 });
const holds = ({ center, size }: Box, p: Vec3, grow = 1e-6) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(p[axis] - center[axis]) <= size[axis] / 2 + grow);
const overlap = (a: Box, b: Box, slack: number) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(a.center[axis] - b.center[axis]) < (a.size[axis] + b.size[axis]) / 2 - slack);
const feetOf = (index: number, rooms = TOWER_PLANS[0]) => { const [x0, z0, x1, z1] = rooms[index].rect; return [(x0 + x1) / 2, (z0 + z1) / 2]; };

beforeAll(() => initializePhysics());

it('is a valid map, separate from the test map', () => {
  expect(validateMap(TOWER_MAP)).toEqual([]);
  expect([TOWER_MAP.id, TOWER_MAP.name]).toEqual(['office-tower', 'Office Tower']);
  expect([OFFICE_MAP.id, OFFICE_MAP.name]).toEqual(['office-tower-test', 'Office Tower Test Map']);
  expect(TOWER_FLOORS).toBe(5);
});

describe.each(BUILT)('floor %i', floor => {
  const rooms = TOWER_PLANS[floor - 1];
  const y0 = floorY(floor);
  const here = (y: number) => y > y0 - 0.01 && y < y0 + 4;
  const floorSolids = solids.filter(({ center, size }) => center.y + size.y / 2 > y0 + 0.01 && center.y - size.y / 2 < y0 + TOWER_CEILING_H - 0.01);
  const floorDoors = doors.filter(door => here(door.center.y));

  it('encloses every room from floor to ceiling, with gaps only at its doorways', () => {
    const cells = planCells(rooms);
    const lift = rooms.findIndex(room => room.kind === 'lift');
    const cell = (x: number, z: number) => cells[z * PLAN_W * 2 + x];
    const gaps: string[] = [];
    const check = (x: number, z: number) => {
      // Only the top metre can be judged without knowing the doorways: every doorway ends below it.
      for (const y of [2.75, 3, 3.35, 3.45]) if (!solids.some(solid => holds(solid, at(x, y0 + y, z)))) gaps.push(`${x}, ${y}, ${z}`);
    };
    for (let z = 1; z < PLAN_D * 2; z++) for (let x = 0; x < PLAN_W * 2; x++) {
      const [a, b] = [cell(x, z - 1), cell(x, z)];
      if (a !== b && a !== lift && b !== lift) for (const off of [0.01, 0.25]) check(x / 2 + off, z / 2);
    }
    for (let z = 0; z < PLAN_D * 2; z++) for (let x = 1; x < PLAN_W * 2; x++) {
      const [a, b] = [cell(x - 1, z), cell(x, z)];
      if (a !== b && a !== lift && b !== lift) for (const off of [0.01, 0.25]) check(x / 2, z / 2 + off);
    }
    expect(gaps).toEqual([]);
  });

  it('has no wall overlapping another wall, a slab or the stairs', () => {
    const walls = floorSolids.filter(solid => /^f\d-(wall|over)-/.test(solid.id));
    const others = solids.filter(solid => /^(f\d-(wall|over)-|slab|roof|ground|outer|stairs|elevator|tower-elevator)/.test(solid.id));
    expect(walls.flatMap(wall => others.filter(other => other.id !== wall.id && overlap(wall, other, 0.002)).map(other => `${wall.id} / ${other.id}`))).toEqual([]);
  });

  it('keeps furniture out of walls and out of other furniture', () => {
    // Parts of one piece share their ID up to its number, and shelves sit flush inside their own cabinet.
    const piece = (id: string) => /^f\d-[a-z]+-\d+/.exec(id)?.[0] ?? id;
    const bad: string[] = [];
    const kind = (id: string) => /^f\d-([a-z]+)/.exec(id)?.[1];
    for (const [i, a] of floorSolids.entries()) for (const b of floorSolids.slice(i + 1)) {
      if (piece(a.id) === piece(b.id) || !overlap(a, b, 0.02)) continue;
      const structure = (box: Box) => !box.id.startsWith('f') || /^f\d-(wall|over)-/.test(box.id);
      if ((structure(a) && structure(b)) || (kind(a.id) === 'partition' && kind(b.id) === 'partition')) continue;
      bad.push(`${a.id} / ${b.id}`);
    }
    expect(bad).toEqual([]);
  });

  it('swings every door, both ways, clear of walls, furniture and other doors', () => {
    const points = (leaf: DoorLeaf, angle: number) => {
      const pose = leafPose(leaf, angle);
      const list: Vec3[] = [];
      for (let u = -0.48; u <= 0.48; u += 0.08) for (const v of [-0.45, 0, 0.45]) {
        list.push({ x: pose.center.x + u * pose.size.x * Math.cos(pose.yaw), y: pose.center.y + v * pose.size.y, z: pose.center.z - u * pose.size.x * Math.sin(pose.yaw) });
      }
      return list;
    };
    const hits = new Set<string>();
    for (const door of floorDoors) {
      const near = floorSolids.filter(({ center, size }) => Math.abs(center.x - door.center.x) < 2 + size.x / 2 && Math.abs(center.z - door.center.z) < 2 + size.z / 2);
      for (let k = -12; k <= 12; k++) for (const leaf of door.leaves) for (const point of points(leaf, DOOR_OPEN_ANGLE * k / 12)) {
        for (const solid of near) if (holds(solid, point, -0.003)) hits.add(`${door.id} hits ${solid.id}`);
        // Any other door may be standing open, either way.
        for (const other of floorDoors) {
          if (other === door || Math.hypot(other.center.x - door.center.x, other.center.z - door.center.z) > 3) continue;
          for (const otherLeaf of other.leaves) for (const angle of [0, DOOR_OPEN_ANGLE, -DOOR_OPEN_ANGLE]) {
            const pose = leafPose(otherLeaf, angle);
            const [dx, dz] = [point.x - pose.center.x, point.z - pose.center.z];
            if (Math.abs(dx * Math.cos(pose.yaw) - dz * Math.sin(pose.yaw)) < pose.size.x / 2 &&
                Math.abs(dx * Math.sin(pose.yaw) + dz * Math.cos(pose.yaw)) < pose.size.z / 2) hits.add(`${door.id} hits ${other.id}`);
          }
        }
      }
    }
    expect([...hits]).toEqual([]);
  });

  // Everywhere a player (0.31 m radius) can stand with the doors open, on a 10 cm grid, spreading out from the lobby.
  const reachable = () => {
    const [nx, nz, step] = [PLAN_W * 10, PLAN_D * 10, 0.1];
    const blocked = new Uint8Array(nx * nz);
    for (const { center, size } of floorSolids) {
      // Low enough to step onto, or high enough to walk under.
      if (center.y + size.y / 2 < y0 + 0.25 || center.y - size.y / 2 > y0 + 1.75) continue;
      const [cx, cz, hx, hz] = [center.x + PLAN_W / 2, center.z + PLAN_D / 2, size.x / 2 + 0.32, size.z / 2 + 0.32];
      for (let z = Math.max(0, Math.ceil((cz - hz) / step - 0.5)); z < nz && (z + 0.5) * step < cz + hz; z++) {
        for (let x = Math.max(0, Math.ceil((cx - hx) / step - 0.5)); x < nx && (x + 0.5) * step < cx + hx; x++) blocked[z * nx + x] = 1;
      }
    }
    const seen = new Uint8Array(nx * nz);
    const queue = [Math.floor(8 / step) * nx + Math.floor(30.5 / step)];
    seen[queue[0]] = 1;
    for (let head = 0; head < queue.length; head++) {
      const c = queue[head];
      const x = c % nx;
      for (const n of [x ? c - 1 : -1, x < nx - 1 ? c + 1 : -1, c - nx, c + nx]) if (n >= 0 && n < nx * nz && !seen[n] && !blocked[n]) { seen[n] = 1; queue.push(n); }
    }
    return (x: number, z: number) => seen[Math.floor(z / step) * nx + Math.floor(x / step)] === 1;
  };

  it('lets a player walk into every room through every doorway, with room to move inside', () => {
    const free = reachable();
    for (const door of floorDoors) {
      const [x, z] = [door.center.x + PLAN_W / 2, door.center.z + PLAN_D / 2];
      const { inward } = door.leaves[0];
      for (const side of [-0.55, 0, 0.55]) expect(free(x + inward.x * side, z + inward.z * side), `${door.id} at ${side}`).toBe(true);
    }
    for (const room of rooms.filter(entry => entry.kind !== 'lift' && entry.kind !== 'stairs')) {
      const [x0, z0, x1, z1] = room.rect;
      let open = 0;
      for (let x = x0 + 0.05; x < x1; x += 0.1) for (let z = z0 + 0.05; z < z1; z += 0.1) if (free(x, z)) open += 0.01;
      expect(open / ((x1 - x0) * (z1 - z0)), `${room.id} walkable share`).toBeGreaterThan(0.25);
    }
  });

  it('gives every desk and tall locker room to hide, to be used, and to come out of', () => {
    const free = reachable();
    const physics = new LobbyPhysics(TOWER_MAP);
    const spots = (points: readonly Vec3[]) => points.filter(p => free(p.x + PLAN_W / 2, p.z + PLAN_D / 2));
    for (const desk of desks.filter(entry => here(entry.center.y + 0.1))) {
      const cavity = deskCavity(desk);
      for (const solid of floorSolids) if (!solid.id.startsWith(`${desk.id}-`)) expect(overlap({ ...cavity, id: '', color: '' }, solid, 0.001), `${solid.id} under ${desk.id}`).toBe(false);
      expect(deskBody(desk).length).toBeGreaterThan(0);
      const out = spots(deskExitSpots(desk));
      expect(out.length, `${desk.id} exits`).toBeGreaterThan(0);
      expect(out.some(p => distance({ ...p, y: p.y + 1 }, deskReach(desk)) <= INTERACT_DISTANCE && physics.hasLineOfSight({ ...p, y: p.y + 1.5 }, deskReach(desk))), `${desk.id} reach`).toBe(true);
    }
    for (const locker of lockers.filter(entry => entry.hideable && here(entry.front.y))) {
      const stand = { x: locker.front.x, y: y0 + 1, z: locker.front.z + locker.facing * 1 };
      expect(free(stand.x + PLAN_W / 2, stand.z + PLAN_D / 2), `${locker.id} front`).toBe(true);
      expect(physics.hasLineOfSight(stand, lockerReach(locker)), `${locker.id} in view`).toBe(true);
      expect(spots(exitSpots(locker)).length, `${locker.id} exits`).toBeGreaterThan(0);
    }
    physics.dispose();
  });

  it('has a men’s and a women’s washroom, each with two ways in, and two locker rooms', () => {
    const washrooms = rooms.filter(room => room.kind === 'washroom');
    expect(washrooms.map(room => room.name.split(' ')[0]).sort()).toEqual(['Female', 'Male']);
    for (const room of washrooms) expect(room.doors.length).toBe(2);
    expect(rooms.filter(room => room.kind === 'locker').length).toBeGreaterThanOrEqual(2);
  });

  it('lets a player who has stepped into a cubicle shut its door from any spot, open it again and walk out', () => {
    const cubicles = floorDoors.filter(door => door.id.includes('cubicle'));
    expect(cubicles.length).toBeGreaterThanOrEqual(6);
    for (const door of cubicles) {
      const { inward } = door.leaves[0];
      let spots = 0;
      for (let dx = -0.6; dx <= 0.61; dx += 0.15) for (let into = 0.8; into < 1.8; into += 0.1) {
        const physics = new LobbyPhysics(TOWER_MAP);
        const feet = { x: door.center.x + dx, y: y0 + 0.06, z: door.center.z + inward.z * into };
        const body: Box = { id: 'body', color: '', center: { ...feet, y: y0 + 0.95 }, size: { x: 0.62, y: 1.5, z: 0.62 } };
        const character = physics.addCharacter(feet);
        const system = new DoorSystem(new PracticeState(), [door], physics, {
          canUse: () => true, canReach: () => true, characters: () => [character], position: () => character.pose.position,
        });
        const slot = (system as unknown as { state: PracticeState }).state.doors.get(door.id)!;
        // The door as it stands after walking in: swung into the cubicle.
        physics.setDoorAngle(door.id, DOOR_OPEN_ANGLE);
        if (!floorSolids.some(solid => overlap(body, solid, 0.001)) && !physics.doorOverlap(door.id, character)) {
          spots++;
          Object.assign(slot, { open: true, angle: DOOR_OPEN_ANGLE });
          const where = `${door.id} from ${dx.toFixed(2)}, ${into.toFixed(2)}`;
          const press = () => { expect(system.request('p', { kind: 'toggle', doorId: door.id })).toBe(true); for (let i = 0; i < 45; i++) { system.step(1 / 30); physics.move(character, IDLE); } };
          const depth = () => (character.pose.position.z - door.center.z) * inward.z;
          press();
          expect(slot.angle, `${where}: shut`).toBe(0);
          expect(depth(), `${where}: still inside`).toBeGreaterThan(0.3);
          expect(floorSolids.filter(solid => overlap({ ...body, center: { ...character.pose.position, y: y0 + 0.95 }, size: { x: 0.42, y: 1.5, z: 0.42 } }, solid, 0)).map(solid => solid.id), `${where}: clear of fixtures`).toEqual([]);
          press();
          expect(slot.angle, `${where}: opens outward`).toBeCloseTo(-DOOR_OPEN_ANGLE, 3);
          for (let i = 0; i < 90; i++) {
            const side = door.center.x - character.pose.position.x;
            physics.move(character, { ...IDLE, x: Math.max(-1, Math.min(1, side * 4)), z: Math.abs(side) < 0.1 || depth() < 0 ? -inward.z : 0 });
          }
          expect(depth(), `${where}: out`).toBeLessThan(-0.5);
        }
        physics.dispose();
      }
      expect(spots, door.id).toBeGreaterThan(10);
    }
  }, 60_000);

  it('fills each locker room with at least 50 small lockers and no tall ones, numbered from 01 on their doors', () => {
    const within = ({ rect: [x0, z0, x1, z1] }: (typeof rooms)[number], p: Vec3) => p.x + PLAN_W / 2 > x0 && p.x + PLAN_W / 2 < x1 && p.z + PLAN_D / 2 > z0 && p.z + PLAN_D / 2 < z1;
    const free = reachable();
    const physics = new LobbyPhysics(TOWER_MAP);
    const onFloor = lockers.filter(locker => here(locker.front.y));
    const lockerRooms = rooms.filter(room => room.kind === 'locker');
    for (const room of lockerRooms) {
      const inside = onFloor.filter(locker => within(room, locker.front));
      expect(inside.length, room.id).toBeGreaterThanOrEqual(50);
      expect(inside.filter(locker => locker.hideable), room.id).toEqual([]);
      const code = `${floor}${room.id.slice(-1)}`;
      const numbers = inside.map((_, n) => String(n + 1).padStart(2, '0'));
      expect(inside.map(locker => locker.tag).sort()).toEqual(numbers);
      expect(inside.map(locker => locker.id).sort()).toEqual(numbers.map(n => `${code}${n}`));
      for (const locker of inside) {
        // Reached and seen from a step in front, and its door swings clear of everything, however many others are open.
        const stand = { x: locker.front.x, y: y0 + 1, z: locker.front.z + locker.facing * 0.95 };
        expect(free(stand.x + PLAN_W / 2, stand.z + PLAN_D / 2), `${locker.id} front`).toBe(true);
        expect(distance(stand, lockerReach(locker)), locker.id).toBeLessThan(INTERACT_DISTANCE);
        expect(physics.hasLineOfSight({ ...stand, y: y0 + 1.5 }, lockerReach(locker)), `${locker.id} in view`).toBe(true);
        const swing: Box = { id: '', color: '', center: { x: locker.front.x, y: locker.front.y, z: locker.front.z + locker.facing * 0.34 }, size: { x: 0.5, y: 0.3, z: 0.6 } };
        expect(floorSolids.filter(solid => overlap(swing, solid, 0)).map(solid => solid.id), `${locker.id} swing`).toEqual([]);
      }
    }
    physics.dispose();
    const tall = onFloor.filter(locker => locker.hideable);
    expect(tall.length).toBeGreaterThanOrEqual(12);
    const homes = tall.map(locker => rooms.find(room => within(room, locker.front))?.id);
    expect(new Set(homes).size, 'rooms with tall lockers').toBeGreaterThanOrEqual(8);
    expect(new Set(lockers.map(locker => locker.id)).size).toBe(lockers.length);
    for (const locker of onFloor) expect(locker.tag).toMatch(/^\d\d$/);
  });

  it('covers the whole floor once, apart from the stairs and elevators', () => {
    const covers = TOWER_MAP.floors!.filter(cover => here(cover.center.y));
    const cells = planCells(rooms);
    for (let z = 0; z < PLAN_D * 2; z++) for (let x = 0; x < PLAN_W * 2; x++) {
      const p = at(x / 2 + 0.25, 0, z / 2 + 0.25);
      const on = covers.filter(({ center, width, depth }) => Math.abs(p.x - center.x) < width / 2 && Math.abs(p.z - center.z) < depth / 2).length;
      const room = rooms[cells[z * PLAN_W * 2 + x]];
      expect(on, `${x / 2}, ${z / 2}`).toBe(room?.kind === 'stairs' || room?.kind === 'lift' ? 0 : 1);
    }
  });

  it('keeps things that are only drawn against something solid, so nobody walks through them', () => {
    const drawn = TOWER_MAP.decor!.filter(({ center, size }) => here(center.y) && center.y + size.y / 2 > y0 + 0.2 && center.y - size.y / 2 < y0 + 1.8);
    const loose = drawn.filter(({ center, size }) => {
      const reach = { x: Math.min(size.x, size.z) === size.x ? 0.24 : 0.02, z: Math.min(size.x, size.z) === size.z ? 0.24 : 0.02 };
      return !solids.some(solid => Math.abs(solid.center.x - center.x) < solid.size.x / 2 + reach.x && Math.abs(solid.center.z - center.z) < solid.size.z / 2 + reach.z);
    });
    expect(loose.map(box => box.id)).toEqual([]);
  });

  it('hangs every picture flat on a solid wall, clear of doors, signs, windows, cameras and furniture', () => {
    const pictures = TOWER_MAP.pictures!.filter(picture => here(picture.position.y));
    expect(pictures.length).toBeGreaterThanOrEqual(12);
    const wallThings = [...TOWER_MAP.decor!.filter(box => here(box.center.y) && !box.id.includes('ceiling')), ...solids.filter(box => box.look === 'glass')];
    for (const { id, position: p, facing, width, height } of pictures) {
      const along = (u: number, v: number, out: number): Vec3 => ({ x: p.x + facing.z * u + facing.x * out, y: p.y + v, z: p.z + facing.x * u + facing.z * out });
      for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5]) {
        const behind = solids.filter(solid => holds(solid, along(u * width, v * height, -0.02)));
        expect(behind.some(solid => solid.look !== 'glass'), `${id} has wall behind`).toBe(true);
      }
      const size = facing.x ? { x: 0.1, y: height, z: width } : { x: width, y: height, z: 0.1 };
      const space: Box = { id, color: '', center: along(0, 0, 0.06), size };
      expect([...floorSolids, ...wallThings].filter(thing => overlap(space, thing, 0)).map(thing => thing.id), id).toEqual([]);
      for (const sign of TOWER_MAP.signs!) {
        expect(overlap(space, { id: '', color: '', center: sign.position, size: sign.facing.x ? { x: 0.1, y: sign.height, z: sign.width } : { x: sign.width, y: sign.height, z: 0.1 } }, 0), `${id} / ${sign.id}`).toBe(false);
      }
      for (const camera of TOWER_MAP.depth!.cameras) expect(distance(camera.position, p), `${id} / ${camera.id}`).toBeGreaterThan(0.9);
      for (const door of floorDoors) for (const leaf of door.leaves) for (const angle of [DOOR_OPEN_ANGLE, -DOOR_OPEN_ANGLE]) {
        const pose = leafPose(leaf, angle);
        const thick = Math.abs(Math.cos(pose.yaw)) > 0.5 ? { x: leaf.width, z: 0.06 } : { x: 0.06, z: leaf.width };
        expect(overlap(space, { id: '', color: '', center: pose.center, size: { ...thick, y: leaf.height } }, 0), `${id} / ${door.id}`).toBe(false);
      }
    }
  });
});

it('puts the jail in the middle of floor 1, with a wide door on each side that holds jailed players only', () => {
  const jail = TOWER_PLANS[0].find(room => room.id === 'jail')!;
  const [x, z] = feetOf(TOWER_PLANS[0].indexOf(jail));
  expect(Math.hypot(x - PLAN_W / 2, z - PLAN_D / 2)).toBeLessThan(2);
  const gates = doors.filter(door => door.id.startsWith('f1-jail-'));
  expect(gates).toHaveLength(4);
  const physics = new LobbyPhysics(TOWER_MAP);
  for (const gate of gates) physics.setDoorAngle(gate.id, DOOR_OPEN_ANGLE);
  for (const gate of gates) for (const confined of [true, false]) {
    const { inward } = gate.leaves[0];
    const character = physics.addCharacter({ x: gate.center.x + inward.x * 2.2, y: 0.06, z: gate.center.z + inward.z * 2.2 });
    character.confined = confined;
    for (let i = 0; i < 60; i++) physics.move(character, { ...IDLE, x: -inward.x, z: -inward.z });
    const depth = (character.pose.position.x - gate.center.x) * inward.x + (character.pose.position.z - gate.center.z) * inward.z;
    if (confined) expect(depth, gate.id).toBeGreaterThan(0); else expect(depth, gate.id).toBeLessThan(-1);
    physics.removeCharacter(character);
  }
  physics.dispose();
});

it('starts both teams in the jail and keeps every match spot clear of walls, furniture and swinging doors', () => {
  const jail = TOWER_PLANS[0].find(room => room.id === 'jail')!;
  const starts = [...TOWER_MAP.spawns, ...TOWER_MAP.seekerSpawns];
  for (const p of [...starts, TOWER_MAP.jailSpawn]) {
    expect(p.x + 30 > jail.rect[0] + 0.6 && p.x + 30 < jail.rect[2] - 0.6 && p.z + 20 > jail.rect[1] + 0.6 && p.z + 20 < jail.rect[3] - 0.6).toBe(true);
  }
  for (const [i, a] of starts.entries()) for (const b of starts.slice(i + 1)) expect(distance(a, b)).toBeGreaterThan(0.8);
  const anchors: [string, Vec3][] = [
    ...starts.map((p, i) => [`start ${i}`, p] as [string, Vec3]), ['jail', TOWER_MAP.jailSpawn], ['release', TOWER_MAP.release], ['rescue', TOWER_MAP.rescue], ['locker', TOWER_MAP.locker],
    ...[...TOWER_MAP.itemSpawns, ...TOWER_MAP.exits, ...TOWER_MAP.depth!.stations].map(spot => [spot.id, spot.position] as [string, Vec3]),
  ];
  for (const [id, p] of anchors) {
    const body: Box = { id, color: '', center: { x: p.x, y: 0.95, z: p.z }, size: { x: 0.62, y: 1.5, z: 0.62 } };
    expect(solids.filter(solid => overlap(body, solid, 0.001)).map(solid => solid.id), id).toEqual([]);
    for (const door of doors) for (const leaf of door.leaves) for (let k = -6; k <= 6; k++) {
      const pose = leafPose(leaf, DOOR_OPEN_ANGLE * k / 6);
      expect(Math.hypot(p.x - pose.center.x, p.z - pose.center.z) < leaf.width / 2 + 0.31 && Math.abs(p.y - leaf.hinge.y) < 1.5, `${door.id} near ${id}`).toBe(false);
    }
  }
});

it('hangs every camera in open air with a clear view, and puts each monitor within reach', () => {
  const physics = new LobbyPhysics(TOWER_MAP);
  for (const camera of TOWER_MAP.depth!.cameras) {
    expect(solids.find(solid => holds(solid, camera.position, 0.15))?.id, camera.id).toBeUndefined();
    const gap = { x: camera.lookAt.x - camera.position.x, y: camera.lookAt.y - camera.position.y, z: camera.lookAt.z - camera.position.z };
    const half = { x: camera.position.x + gap.x * 0.6, y: camera.position.y + gap.y * 0.6, z: camera.position.z + gap.z * 0.6 };
    expect(physics.hasLineOfSight(camera.position, half), camera.id).toBe(true);
  }
  for (const monitor of TOWER_MAP.depth!.monitors!) {
    const stand = { x: monitor.position.x + monitor.facing.x * 1.1, y: 1.1, z: monitor.position.z + monitor.facing.z * 1.1 };
    expect(solids.find(solid => holds(solid, stand, 0.3) && !solid.id.startsWith('ground'))?.id, monitor.id).toBeUndefined();
    expect(physics.hasLineOfSight(stand, monitor.position), monitor.id).toBe(true);
  }
  physics.dispose();
});

describe('moving between all five floors', () => {
  // Walks toward points one after another (plan coordinates), as a running player would, and fails if one is not reached.
  const walk = (physics: LobbyPhysics, from: Vec3, route: readonly (readonly [number, number])[]) => {
    const character = physics.addCharacter(from);
    for (const [x, z] of route) {
      const goal = at(x, 0, z);
      let left = Infinity;
      for (let i = 0; i < 400 && left > 0.25; i++) {
        const { position } = character.pose;
        const [dx, dz] = [goal.x - position.x, goal.z - position.z];
        left = Math.hypot(dx, dz);
        const move: Movement = { ...IDLE, x: dx / Math.max(left, 0.01), z: dz / Math.max(left, 0.01), sprint: true };
        physics.move(character, move);
      }
      expect(left, `stuck at ${JSON.stringify(character.pose.position)} heading for ${x}, ${z}`).toBeLessThanOrEqual(0.25);
    }
    return character.pose.position;
  };
  // Up one floor: in along the right-hand flight, across the half landing, and back along the left one.
  const lap: Record<string, [number, number][]> = {
    main: [[38.5, 8.6], [38.5, 1.2], [35.5, 1.2], [35.5, 8.6]],
    west: [[7, 19.3], [1, 19.3], [1, 21.7], [7, 21.7]],
    east: [[53, 19.7], [59, 19.7], [59, 17.3], [53, 17.3]],
  };
  const start: Record<string, [number, number]> = { main: [37, 11], west: [9.5, 20], east: [50.5, 19] };
  it.each(['main', 'west', 'east'])('climbs the %s stairs from floor 1 to floor 5 and back down', name => {
    const physics = new LobbyPhysics(TOWER_MAP);
    const up = Array.from({ length: 4 }, () => lap[name]).flat();
    const top = walk(physics, at(start[name][0], 0.06, start[name][1]), [...up, start[name]]);
    expect(top.y).toBeCloseTo(floorY(5), 1);
    const bottom = walk(physics, top, [...[...up].reverse(), start[name]]);
    expect(bottom.y).toBeCloseTo(0, 1);
    physics.dispose();
  });

  it.each(elevators.map(spec => spec.id))('rides %s to every floor', id => {
    const spec = elevators.find(entry => entry.id === id)!;
    expect(spec.floors).toHaveLength(5);
    const physics = new LobbyPhysics(TOWER_MAP);
    const state = initialElevator(spec);
    const rider = physics.addCharacter({ x: spec.x, y: 0.1, z: spec.z });
    const states = new Map([[id, state]]);
    for (const floor of [1, 2, 3, 4, 0]) {
      expect(pressElevator(spec, state, { kind: 'select', elevatorId: id, floor }, true)).toBe(true);
      for (let i = 0; i < 1800 && !(state.phase === 'open' && Math.abs(state.y - spec.floors[floor].y) < 0.01); i++) {
        physics.stepElevators(states, 1 / 30, true, [rider]);
        physics.move(rider, IDLE);
      }
      expect(insideCar(spec, spec.floors[floor].y, rider.pose.position), `floor ${floor + 1}`).toBe(true);
    }
    // Out onto the landing.
    for (let i = 0; i < 60; i++) physics.move(rider, { ...IDLE, z: 1 });
    expect(rider.pose.position.z).toBeGreaterThan(spec.z + 2);
    physics.dispose();
  });
});

it('seals the building: no way out through the shell, and a solid floor and roof', () => {
  for (let x = 0.25; x < PLAN_W; x += 0.5) for (let z = 0.25; z < PLAN_D; z += 0.5) {
    for (const y of [-0.3, floorY(5) + TOWER_CEILING_H + 0.1]) {
      const shaft = x > 27 && x < 34 && z < 3;
      if (!shaft) expect(solids.some(solid => holds(solid, at(x, y, z))), `${x}, ${y}, ${z}`).toBe(true);
    }
  }
  for (let y = 0.1; y < 20; y += 0.5) for (let t = 0.25; t < 60; t += 0.5) {
    for (const [x, z] of [[t, -0.3], [t, PLAN_D + 0.3], ...(t < PLAN_D ? [[-0.3, t], [PLAN_W + 0.3, t]] : [])]) {
      expect(solids.some(solid => holds(solid, at(x, y, z)))).toBe(true);
    }
  }
});

it('names every room from the one list of names', () => {
  for (const room of TOWER_PLANS.flat()) if (room.id in ROOM_NAMES) expect(room.name).toBe(ROOM_NAMES[room.id as keyof typeof ROOM_NAMES]);
  for (const door of doors.filter(entry => entry.id.startsWith('f1-') && !entry.id.includes('cubicle'))) expect(Object.values(ROOM_NAMES)).toContain(door.label);
});
