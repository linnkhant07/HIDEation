import { beforeAll, describe, expect, it } from 'vitest';
import {
  DOOR_OPEN_ANGLE, FLOOR_NAMES, IDLE, INTERACT_DISTANCE, OFFICE_MAP, PLAN_D, PLAN_W, ROOM_NAMES, TOWER_CEILING_H, TOWER_FLOORS, TOWER_MAP, TOWER_PARAPET, TOWER_PLANS, TOWER_ROOF_Y,
  deskBody, deskCavity, deskExitSpots, deskReach, distance, exitSpots, floorY, initialElevator, insideCar, leafPose, lockerReach, planCells, pressElevator, validateMap,
} from '@hop/shared';
import type { Box, DoorLeaf, Movement, Vec3 } from '@hop/shared';
import { LobbyPhysics, initializePhysics } from '@hop/shared/physics';
import { PracticeState } from '@hop/shared/state';
import { DoorSystem } from '../packages/server/src/doors.js';
import { outerWindows, windowOpening } from '../packages/shared/src/tower/windows.js';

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
  expect([TOWER_MAP.id, TOWER_MAP.name]).toEqual(['office-tower', 'Office Building']);
  expect([OFFICE_MAP.id, OFFICE_MAP.name]).toEqual(['office-tower-test', 'Test Map']);
  expect(TOWER_FLOORS).toBe(5);
});

it('capitalises every word of every room and floor name but "and"', () => {
  for (const name of [...Object.values(ROOM_NAMES), ...FLOOR_NAMES, ...TOWER_PLANS.flat().map(room => room.name)]) {
    for (const word of name.split(' ')) if (word !== 'and' && /[A-Za-z]/.test(word)) expect(/[A-Za-z]/.exec(word)![0], name).toMatch(/[A-Z]/);
  }
});

it('hangs each floor’s plan on the wall beside its elevators, drawn from that floor, and the floor’s name over the elevators', () => {
  const plans = TOWER_MAP.plans ?? [];
  expect(plans.map(plan => plan.id)).toEqual([1, 2, 3, 4, 5].map(floor => `f${floor}-floor-plan`));
  plans.forEach((plan, index) => {
    const floor = index + 1;
    const y0 = floorY(floor);
    expect(plan.position.y - y0).toBeGreaterThan(0.5);
    expect(plan.position.y + plan.height / 2 - y0).toBeLessThan(2.6);
    expect(plan.title).toBe(`Floor ${floor}  ·  ${FLOOR_NAMES[index]}`);
    // Made from the floor itself, so it follows every change to its rooms and names.
    expect(plan.rooms.map(room => room.name)).toEqual(TOWER_PLANS[index].map(room => room.name));
    expect(plan.rooms.map(room => room.rect)).toEqual(TOWER_PLANS[index].map(room => room.rect));
    // Big lockers, but not the small ones in the locker rooms.
    const tall = lockers.filter(locker => locker.hideable && locker.front.y > y0 - 0.5 && locker.front.y < y0 + 3.9);
    expect(plan.marks.filter(mark => mark.kind === 'locker')).toHaveLength(tall.length);
    expect(plan.marks.filter(mark => mark.kind === 'camera').length).toBeGreaterThan(0);
    expect(plan.marks.filter(mark => mark.kind === 'here')).toHaveLength(1);
    expect(plan.marks.some(mark => mark.kind === 'exit')).toBe(floor === 1);
    // Nothing else on that wall: no painting, no extinguisher.
    const face = plan.position.x;
    const onWall = (p: Vec3) => Math.abs(p.x - face) < 0.3 && p.z + PLAN_D / 2 > 3 && p.z + PLAN_D / 2 < 10 && p.y > y0 && p.y < y0 + 3.4;
    expect((TOWER_MAP.pictures ?? []).filter(picture => onWall(picture.position)).map(picture => picture.id), `floor ${floor}`).toEqual([]);
    expect((TOWER_MAP.decor ?? []).filter(box => box.id.includes('extinguisher') && onWall(box.center)).map(box => box.id), `floor ${floor}`).toEqual([]);
    expect((TOWER_MAP.signs ?? []).filter(sign => onWall(sign.position)).map(sign => sign.id), `floor ${floor}`).toEqual([]);
    // The floor's name over the middle of the two elevators, above their displays.
    const sign = TOWER_MAP.signs!.find(entry => entry.id === `f${floor}-floor-lobby`)!;
    expect(sign.text).toBe(`${floor}  ${FLOOR_NAMES[index]}`);
    expect([sign.position.x + PLAN_W / 2, sign.facing.z]).toEqual([30.5, 1]);
    expect(sign.position.y - sign.height / 2 - y0).toBeGreaterThan(2.45);
    expect(sign.position.y + sign.height / 2 - y0).toBeLessThan(3.4);
    expect(sign.height).toBeLessThan(0.6);
  });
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
  }, 30_000);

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
      // A player in the cubicle can only touch what is a few metres away, so the physics holds only that: building the
      // whole tower for every spot is slow.
      const near = { ...TOWER_MAP, solids: TOWER_MAP.solids.filter(({ center, size }) =>
        Math.abs(center.x - door.center.x) < size.x / 2 + 4 && Math.abs(center.z - door.center.z) < size.z / 2 + 4 && Math.abs(center.y - y0) < size.y / 2 + 4) };
      let spots = 0;
      for (let dx = -0.6; dx <= 0.61; dx += 0.15) for (let into = 0.8; into < 1.8; into += 0.1) {
        const physics = new LobbyPhysics(near);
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

  it('fills each locker room with at least 100 small lockers and no tall ones, numbered from 01 on their doors', () => {
    const within = ({ rect: [x0, z0, x1, z1] }: (typeof rooms)[number], p: Vec3) => p.x + PLAN_W / 2 > x0 && p.x + PLAN_W / 2 < x1 && p.z + PLAN_D / 2 > z0 && p.z + PLAN_D / 2 < z1;
    const free = reachable();
    const physics = new LobbyPhysics(TOWER_MAP);
    const onFloor = lockers.filter(locker => here(locker.front.y));
    const lockerRooms = rooms.filter(room => room.kind === 'locker');
    for (const room of lockerRooms) {
      const inside = onFloor.filter(locker => within(room, locker.front));
      expect(inside.length, room.id).toBeGreaterThanOrEqual(100);
      expect(inside.filter(locker => locker.hideable), room.id).toEqual([]);
      const code = `${floor}${room.id.slice(-1)}`;
      const numbers = inside.map((_, n) => String(n + 1).padStart(2, '0'));
      expect(inside.map(locker => locker.tag).sort()).toEqual([...numbers].sort());
      expect(inside.map(locker => locker.id).sort()).toEqual(numbers.map(n => `${code}${n}`).sort());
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
    for (const locker of onFloor) expect(locker.tag).toMatch(/^\d{2,3}$/);
  });

  it('covers the whole floor once, apart from the stairs and elevators', () => {
    const covers = TOWER_MAP.floors!.filter(cover => here(cover.center.y) && cover.material !== 'stair-stone');
    // Each stairwell's way in, and its half landing, has its own stone floor, inside the stairwell.
    const stairs = TOWER_MAP.floors!.filter(cover => here(cover.center.y) && cover.material === 'stair-stone');
    expect(stairs.map(cover => cover.id).sort()).toEqual(['east', 'main', 'west'].flatMap(id => ['flat', 'half', 'landing', 'turn'].map(part => `f${floor}-stairs-${id}-${part}-floor`)));
    // A half landing's floor lies on it, just above its top, and covers it from wall to wall.
    for (const cover of stairs.filter(entry => entry.id.endsWith('-half-floor'))) {
      const landing = TOWER_MAP.solids.find(b => b.id === cover.id.replace(/^f(\d)-stairs-(\w+)-half-floor$/, 'stairs-$2-$1-half'))!;
      expect(cover.center.y - (landing.center.y + landing.size.y / 2), cover.id).toBeCloseTo(0.01, 6);
      expect([cover.width, cover.depth], cover.id).toEqual([landing.size.x, landing.size.z].map(v => expect.closeTo(v, 6)));
    }
    const cells = planCells(rooms);
    for (let z = 0; z < PLAN_D * 2; z++) for (let x = 0; x < PLAN_W * 2; x++) {
      const p = at(x / 2 + 0.25, 0, z / 2 + 0.25);
      const on = covers.filter(({ center, width, depth }) => Math.abs(p.x - center.x) < width / 2 && Math.abs(p.z - center.z) < depth / 2).length;
      const room = rooms[cells[z * PLAN_W * 2 + x]];
      expect(on, `${x / 2}, ${z / 2}`).toBe(room?.kind === 'stairs' || room?.kind === 'lift' ? 0 : 1);
    }
  });

  it('finishes both sides of every wall once, and every ceiling, without covering a window', () => {
    const ceilings = TOWER_MAP.ceilings!.filter(cover => here(cover.center.y));
    const walls = TOWER_MAP.walls!.filter(wall => here(wall.center.y));
    const cells = planCells(rooms);
    const roomAt = (x: number, z: number) => rooms[cells[z * PLAN_W * 2 + x]];
    const on = (x: number, z: number, facing: { x: number; z: number }) => {
      const p = at(x, y0 + 3, z);
      return walls.filter(wall => wall.facing.x === facing.x && wall.facing.z === facing.z && Math.abs(p.y - wall.center.y) < wall.height / 2 &&
        (facing.x ? Math.abs(p.x - wall.center.x) < 0.01 && Math.abs(p.z - wall.center.z) < wall.width / 2 : Math.abs(p.z - wall.center.z) < 0.01 && Math.abs(p.x - wall.center.x) < wall.width / 2)).length;
    };
    const openings = outerWindows(rooms).map(window => windowOpening(floor, window));
    const bad: string[] = [];
    for (let z = 0; z < PLAN_D * 2; z++) for (let x = 0; x < PLAN_W * 2; x++) {
      const room = roomAt(x, z);
      const p = at(x / 2 + 0.25, 0, z / 2 + 0.25);
      const above = ceilings.filter(({ center, width, depth }) => Math.abs(p.x - center.x) < width / 2 && Math.abs(p.z - center.z) < depth / 2).length;
      if (above !== (room?.kind === 'stairs' || room?.kind === 'lift' ? 0 : 1)) bad.push(`ceiling at ${x / 2}, ${z / 2}`);
      if (room?.kind === 'lift') continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [nx, nz] = [x + dx, z + dz];
        const edge = nx < 0 || nz < 0 || nx >= PLAN_W * 2 || nz >= PLAN_D * 2;
        if (!edge && (roomAt(nx, nz) === room || roomAt(nx, nz)?.kind === 'lift')) continue;
        // The face of the wall on that side of this half metre, near its middle.
        const back = edge ? 0.004 : 0.154;
        // Off the quarter metres, where doorways begin and end.
        const spot = [x / 2 + (dx ? 0.25 + dx * (0.25 - back) : 0.2), z / 2 + (dz ? 0.25 + dz * (0.25 - back) : 0.2)] as const;
        // Outside windows reaching 3 m up, such as the main entrance's glass front, have no finish there.
        const glazed = edge && openings.some(({ center, size }) => holds({ id: '', color: '', center, size }, at(spot[0] + dx * 0.1, y0 + 3, spot[1] + dz * 0.1)));
        if (on(...spot, { x: -dx || 0, z: -dz || 0 }) !== (glazed ? 0 : 1)) bad.push(`wall at ${spot} facing ${-dx}, ${-dz}`);
      }
    }
    expect(bad).toEqual([]);
    const glass = floorSolids.filter(solid => solid.look === 'glass');
    for (const { id, center, facing, width, height } of walls) {
      // The end of a wall, where it turns a corner, has its solid post behind it.
      if (Math.abs(width - 0.3) < 1e-6) continue;
      const sheet: Box = { id, color: '', center: { x: center.x - facing.x * 0.15, y: center.y, z: center.z - facing.z * 0.15 }, size: facing.x ? { x: 0.2, y: height, z: width } : { x: width, y: height, z: 0.2 } };
      expect(glass.filter(pane => overlap(sheet, pane, 0.001)).map(pane => pane.id), id).toEqual([]);
    }
  });

  it('keeps beams, ducts and hanging signs above a jumping player', () => {
    const low = TOWER_MAP.decor!.filter(({ id }) => /-(beam|duct|pipe|cornice|cove|hanging)/.test(id)).filter(({ center, size }) => here(center.y) && center.y - size.y / 2 < y0 + 2.6);
    expect(low.map(box => box.id)).toEqual([]);
  });

  it('keeps things that are only drawn against something solid, so nobody walks through them', () => {
    const drawn = TOWER_MAP.decor!.filter(({ center, size }) => here(center.y) && center.y + size.y / 2 > y0 + 0.2 && center.y - size.y / 2 < y0 + 1.8);
    const loose = drawn.filter(({ center, size }) => {
      const reach = { x: Math.min(size.x, size.z) === size.x ? 0.24 : 0.02, z: Math.min(size.x, size.z) === size.z ? 0.24 : 0.02 };
      return !solids.some(solid => Math.abs(solid.center.x - center.x) < solid.size.x / 2 + reach.x && Math.abs(solid.center.z - center.z) < solid.size.z / 2 + reach.z);
    });
    expect(loose.map(box => box.id)).toEqual([]);
  });

  it('hangs every room sign beside its door with at least 15 cm of wall clear on both sides', () => {
    const y0 = floorY(floor);
    const signs = (TOWER_MAP.signs ?? []).filter(sign => /^f\d-\w+-\w+-sign$/.test(sign.id) && sign.id.startsWith(`f${floor}-`));
    const frames = (TOWER_MAP.decor ?? []).filter(box => box.id.startsWith(`f${floor}-`) && /-frame-?1$/.test(box.id));
    const posts = solids.filter(box => box.center.y > y0 && box.center.y < y0 + 3.4 && box.id.startsWith(`f${floor}-wall-`) && Math.min(box.size.x, box.size.z) > 0.2 && Math.max(box.size.x, box.size.z) <= 0.121);
    let beside = 0;
    for (const sign of signs) {
      const { position: p, facing, width, height } = sign;
      // Over a doorway it has the whole wall above the door to itself.
      if (p.y - height / 2 > y0 + 2.1) continue;
      beside++;
      const along = facing.x ? 'z' : 'x';
      const across = facing.x ? 'x' : 'z';
      for (const box of [...frames, ...posts]) {
        if (Math.abs(box.center[across] - p[across]) > 0.3 || Math.abs(box.center.y - p.y) > box.size.y / 2 + height / 2) continue;
        const gap = Math.abs(box.center[along] - p[along]) - box.size[along] / 2 - width / 2;
        expect(gap, `${sign.id} beside ${box.id}`).toBeGreaterThan(0.149);
      }
    }
    expect(beside).toBeGreaterThan(0);
  });

  it('runs skirting along every face of every wall at floor level, round corners, stopping only at doorways and where the floor ends', () => {
    const y = y0 + 0.06;
    const inside = (b: Box, p: Vec3, grow = 0) => (['x', 'y', 'z'] as const).every(axis => Math.abs(p[axis] - b.center[axis]) <= b.size[axis] / 2 + grow);
    // Floor, or a step level with it, just under a point: none over the stairs coming up from below.
    const floored = (p: Vec3) => TOWER_MAP.solids.some(b => inside(b, { ...p, y: y0 - 0.02 }));
    const walls = floorSolids.filter(b => /^f\d-wall-/.test(b.id) && inside(b, { ...b.center, y }));
    const low = floorSolids.filter(b => inside(b, { ...b.center, y }));
    const skirting = TOWER_MAP.decor!.filter(b => b.id.startsWith(`f${floor}-skirting`));
    const ways = TOWER_MAP.plans![floor - 1].ways;
    // Beside a gap in the wall: the side of a doorway, where skirting stops.
    const byWay = (p: Vec3) => ways.some(way => {
      const [along, across] = way.axis === 'x' ? [p.x + PLAN_W / 2, p.z + PLAN_D / 2] : [p.z + PLAN_D / 2, p.x + PLAN_W / 2];
      return Math.abs(across - way.line) < 0.3 && Math.abs(Math.abs(along - way.center) - way.width / 2) < 0.2;
    });
    const bare: string[] = [];
    const near = (wall: Box, boxes: readonly Box[]) => boxes.filter(b => (['x', 'z'] as const).every(axis => Math.abs(b.center[axis] - wall.center[axis]) < (b.size[axis] + wall.size[axis]) / 2 + 0.05));
    for (const wall of walls) for (const [axis, other] of [['x', 'z'], ['z', 'x']] as const) for (const side of [-1, 1]) {
      const [solid, skirt] = [near(wall, low), near(wall, skirting)];
      for (let t = 0.03; t < wall.size[axis] - 0.03; t += 0.05) {
        const p = { ...wall.center, y, [axis]: wall.center[axis] - wall.size[axis] / 2 + t, [other]: wall.center[other] + side * (wall.size[other] / 2 + 0.008) } as Vec3;
        if (solid.some(b => inside(b, p)) || skirt.some(b => inside(b, p, 0.001)) || byWay(p) || !floored(p)) continue;
        bare.push(`${wall.id} ${other}${side > 0 ? '+' : '-'} at ${(p.x + PLAN_W / 2).toFixed(2)}, ${(p.z + PLAN_D / 2).toFixed(2)}`);
        break;
      }
    }
    expect(bare).toEqual([]);
    // And no skirting hangs over open air: every board at floor level has floor, a wall or a step under all of it.
    const floating = skirting.filter(b => Math.abs(b.center.y - y) < 1e-6).filter(b => {
      const [axis, other] = b.size.x >= b.size.z ? ['x', 'z'] as const : ['z', 'x'] as const;
      // Along the board, under both of its faces.
      for (let t = 0.01; t < b.size[axis] - 0.01; t += 0.05) for (const side of [-1, 1]) {
        const p = { ...b.center, [axis]: b.center[axis] - b.size[axis] / 2 + t, [other]: b.center[other] + side * (b.size[other] / 2 - 0.004) } as Vec3;
        if (!floored(p)) return true;
      }
      return false;
    }).map(b => b.id);
    expect(floating).toEqual([]);
  });

  it('mounts every fire extinguisher flat on a solid wall, at one height, clear of doors, signs and furniture', () => {
    const groups = new Map<string, Box[]>();
    for (const box of TOWER_MAP.decor!) {
      const id = /^f\d-extinguisher-\d+/.exec(box.id)?.[0];
      if (id && here(box.center.y)) groups.set(id, [...groups.get(id) ?? [], box]);
    }
    expect(groups.size).toBeGreaterThanOrEqual(5);
    for (const [id, pieces] of groups) {
      const low = (axis: 'x' | 'y' | 'z') => Math.min(...pieces.map(({ center, size }) => center[axis] - size[axis] / 2));
      const high = (axis: 'x' | 'y' | 'z') => Math.max(...pieces.map(({ center, size }) => center[axis] + size[axis] / 2));
      expect(low('y') - y0, id).toBeCloseTo(0.5, 6);
      // The plate is the flattest piece. Every piece starts on the same wall face as its back.
      const plate = pieces[0];
      const out = plate.size.x < plate.size.z ? 'x' : 'z';
      const side = Math.abs(low(out) - (plate.center[out] - plate.size[out] / 2)) < 1e-6 ? -1 : 1;
      const back = side < 0 ? low(out) : high(out);
      for (const { id: piece, center, size } of pieces) expect(center[out] + side * size[out] / 2, piece).toBeCloseTo(back, 6);
      const along = out === 'x' ? 'z' : 'x';
      for (const u of [low(along), (low(along) + high(along)) / 2, high(along)]) for (const y of [low('y'), high('y')]) {
        const behind = { [along]: u, y, [out]: back + side * 0.01 } as unknown as Vec3;
        expect(solids.some(solid => solid.look !== 'glass' && holds(solid, behind)), `${id} has wall behind`).toBe(true);
      }
      const middle = (axis: 'x' | 'y' | 'z') => (low(axis) + high(axis)) / 2;
      const body: Box = { id, color: '', center: { x: middle('x'), y: middle('y'), z: middle('z') }, size: { x: high('x') - low('x'), y: high('y') - low('y'), z: high('z') - low('z') } };
      expect(solids.filter(solid => overlap(body, solid, 0.001)).map(solid => solid.id), id).toEqual([]);
      expect(TOWER_MAP.pictures!.filter(({ position: center, width, height, facing }) => overlap(body, { id: '', color: '', center, size: facing.x ? { x: 0.1, y: height, z: width } : { x: width, y: height, z: 0.1 } }, 0)).map(picture => picture.id), id).toEqual([]);
      expect(TOWER_MAP.signs!.filter(({ position: center, width, height, facing }) => overlap(body, { id: '', color: '', center, size: facing.x ? { x: 0.05, y: height, z: width } : { x: width, y: height, z: 0.05 } }, 0)).map(sign => sign.id), id).toEqual([]);
      for (const door of floorDoors) for (const leaf of door.leaves) for (const angle of [DOOR_OPEN_ANGLE, -DOOR_OPEN_ANGLE]) {
        const pose = leafPose(leaf, angle);
        const size = Math.abs(Math.cos(pose.yaw)) > 0.5 ? { x: leaf.width, y: leaf.height, z: 0.06 } : { x: 0.06, y: leaf.height, z: leaf.width };
        expect(overlap(body, { id: '', color: '', center: pose.center, size }, 0), `${id} / ${door.id}`).toBe(false);
      }
    }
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
    const body: Box = { id, color: '', center: { x: p.x, y: Math.floor(p.y / 4) * 4 + 0.95, z: p.z }, size: { x: 0.62, y: 1.5, z: 0.62 } };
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
    const stand = { x: monitor.position.x + monitor.facing.x * 1.1, y: monitor.position.y - 0.05, z: monitor.position.z + monitor.facing.z * 1.1 };
    expect(solids.find(solid => holds(solid, stand, 0.3) && !solid.id.startsWith('ground'))?.id, monitor.id).toBeUndefined();
    expect(physics.hasLineOfSight(stand, monitor.position), monitor.id).toBe(true);
  }
  physics.dispose();
});

it('hides the steps from below with one smooth slope per flight, flush with the landings and high above the stairs beneath', () => {
  const slopes = TOWER_MAP.slopes!.filter(slope => slope.id.startsWith('stairs-') && slope.id.includes('-under-'));
  // Two flights and a landing, on three staircases, for floors 2 to 5 (the last up to the roof): every flight with another one under it.
  expect(slopes).toHaveLength(36);
  const steps = solids.filter(solid => /^stairs-(main|west|east)-\d-(up|on|half)/.test(solid.id));
  for (const stairs of ['main', 'west', 'east']) for (const floor of [2, 3, 4, 5]) {
    const of = (part: string) => slopes.find(slope => slope.id === `stairs-${stairs}-${floor}-under-${part}`)!;
    expect(of('up').from.y).toBeCloseTo(floorY(floor) - 0.42, 6);
    expect(of('up').to.y).toBeCloseTo(of('half').from.y, 6);
    expect(of('half').to.y).toBeCloseTo(of('on').from.y, 6);
    expect(of('on').to.y).toBeCloseTo(floorY(floor + 1) - 0.42, 6);
    for (const part of ['up', 'half', 'on']) {
      const { from, to, width } = of(part);
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      const own = steps.filter(step => step.id.startsWith(`stairs-${stairs}-${floor}-${part}`));
      const below = steps.filter(step => step.id.startsWith(`stairs-${stairs}-${floor - 1}-${part}`));
      expect(own).toHaveLength(part === 'half' ? 1 : 10);
      for (let t = 0.005; t < 1; t += 0.01) for (const side of [-0.499, 0, 0.499]) {
        const p = { x: from.x + (to.x - from.x) * t - (to.z - from.z) / length * width * side, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t + (to.x - from.x) / length * width * side };
        const over = (step: Box) => Math.abs(p.x - step.center.x) <= step.size.x / 2 + 1e-6 && Math.abs(p.z - step.center.z) <= step.size.z / 2 + 1e-6;
        const step = own.find(over)!;
        // Below that step's own underside, so no step shows through, and inside the stairwell's width.
        expect(step, `${stairs} ${floor} ${part} at ${t}`).toBeDefined();
        expect(step.center.y - step.size.y / 2 - p.y).toBeGreaterThan(0.01);
        // Room to stand and jump on the stairs underneath, or on the floor under the flat tread at the foot of a flight up.
        const under = below.find(over);
        expect(p.y - (under ? under.center.y + under.size.y / 2 : floorY(floor - 1))).toBeGreaterThan(3.3);
      }
    }
  }
});

it('faces the last riser of every flight up to a floor in the steps’ stone, over the edge of that floor’s slab', () => {
  for (const stairs of ['main', 'west', 'east']) for (let floor = 1; floor <= 5; floor++) {
    const riser = TOWER_MAP.decor!.find(box => box.id === `stairs-${stairs}-${floor}-on-last-riser`);
    const step = solids.find(box => box.id === `stairs-${stairs}-${floor}-on-1`)!;
    expect(riser, `${stairs} ${floor}`).toBeDefined();
    expect(riser!.color, `${stairs} ${floor}`).toBe(step.color);
    // From the top of the last step up to the floor it comes onto.
    expect(riser!.center.y - riser!.size.y / 2, `${stairs} ${floor}`).toBeCloseTo(floorY(floor + 1) - 0.2, 6);
    expect(riser!.center.y + riser!.size.y / 2, `${stairs} ${floor}`).toBeCloseTo(floorY(floor + 1), 6);
  }
});

it('runs skirting up beside every flight in one straight band, meeting the landings’ skirting at its top line at both ends', () => {
  const bands = TOWER_MAP.slopes!.filter(slope => slope.upright && slope.id.startsWith('stairs-'));
  // Three staircases, two flights each, from every floor (the last pair up to the roof), on the outer wall and on the spine
  // between the flights.
  expect(bands).toHaveLength(3 * 2 * 5 * 2);
  for (const stairs of ['main', 'west', 'east']) for (let floor = 1; floor <= 5; floor++) for (const part of ['up', 'on', 'up-spine', 'on-spine']) {
    expect(bands.some(band => band.id === `stairs-${stairs}-${floor}-${part}-skirting`), `${stairs} ${floor} ${part}`).toBe(true);
  }
  const tops = TOWER_MAP.decor!.filter(box => box.id.includes('skirting')).map(box => box.center.y + box.size.y / 2);
  for (const band of bands) {
    // Rising 0.2 m per tread, like the steps, and standing 12 cm above the line of their front edges.
    const run = Math.hypot(band.to.x - band.from.x, band.to.z - band.from.z);
    const rise = band.to.y - band.from.y;
    // Ten treads: the flat one at the foot of the flight and the nine it climbs.
    const treads = 10;
    expect([0.4, 0.5].some(tread => Math.abs(run - treads * tread) < 1e-6), `${band.id}: as long as its flight`).toBe(true);
    expect(rise, band.id).toBeCloseTo(treads * 0.2, 6);
    expect(band.width, band.id).toBeCloseTo(0.32, 6);
    // Both ends of its top come exactly to the top of a flat skirting board, but where a spine band starts at the spine's end.
    const ends = [band.from, band.to];
    for (const end of ends) expect(tops.some(top => Math.abs(top - (end.y + band.width)) < 1e-6), `${band.id} meets the skirting`).toBe(true);
  }
});

it('gives every locker in the building its own ID, and shows numbers past 99 on the doors as they are', () => {
  const ids = TOWER_MAP.lockers!.map(locker => locker.id);
  expect(new Set(ids).size).toBe(ids.length);
  const past = TOWER_MAP.lockers!.filter(locker => locker.tag.length > 2);
  expect(past.length).toBeGreaterThan(0);
  for (const locker of past) expect(locker.id.endsWith(locker.tag), locker.id).toBe(true);
  expect(TOWER_MAP.lockers!.find(locker => locker.id === '1A100')?.tag).toBe('100');
});

it('numbers every staircase on every floor and the roof: FLOOR n inside, a large n outside and a large plain n on the half landing below', () => {
  const solid = (x: number, y: number, z: number) => TOWER_MAP.solids.some(({ center, size }) =>
    Math.abs(x - PLAN_W / 2 - center.x) < size.x / 2 && Math.abs(y - center.y) < size.y / 2 && Math.abs(z - PLAN_D / 2 - center.z) < size.z / 2);
  // How far solid wall reaches either way from a sign's middle, along its wall, at its height: equal when it is centred.
  const reach = (sign: { position: Vec3; facing: { x: number; z: number } }, side: 1 | -1) => {
    const [x, z] = [sign.position.x + PLAN_W / 2 - sign.facing.x * 0.05, sign.position.z + PLAN_D / 2 - sign.facing.z * 0.05];
    const along = { x: -sign.facing.z, z: sign.facing.x };
    let d = 0;
    // Behind the face, and not yet into a wall that meets it.
    const wall = (t: number) => solid(x + along.x * side * t, sign.position.y, z + along.z * side * t) &&
      !solid(x + along.x * side * t + sign.facing.x * 0.1, sign.position.y, z + along.z * side * t + sign.facing.z * 0.1);
    while (d < 12 && wall(d + 0.01)) d += 0.01;
    return d;
  };
  const sign = (id: string) => TOWER_MAP.signs!.find(entry => entry.id === id)!;
  for (const [stairs, inward, [x0, z0, x1, z1]] of [
    ['main', { x: 0, z: -1 }, [34, 0, 40, 10]], ['west', { x: -1, z: 0 }, [0, 18, 8, 23]], ['east', { x: 1, z: 0 }, [52, 16, 60, 21]],
  ] as const) for (let floor = 1; floor <= 6; floor++) {
    // The level above floor 5 is the rooftop, R.
    const label = floor === 6 ? 'R' : String(floor);
    const where = `${stairs} stairs, floor ${label}`;
    const plan = (id: string) => { const { position } = sign(id); return [position.x + PLAN_W / 2, position.z + PLAN_D / 2]; };
    // Inside, beside the way out, centred on the solid wall it hangs on. The rooftop's stair houses have none.
    const inner = sign(`f${floor}-stairs-${stairs}-floor`);
    if (floor === 6) expect(inner, where).toBeUndefined();
    else {
    expect([inner.text, inner.facing], where).toEqual([`FLOOR ${label}`, inward]);
    expect(inner.position.y - floorY(floor), where).toBeCloseTo(1.9, 6);
    expect(Math.abs(reach(inner, 1) - reach(inner, -1)), `${where}: FLOOR sign centred`).toBeLessThan(0.08);
    }
    // Outside, left of the doorway as you walk up to it, facing the corridor, centred on its stretch of wall.
    const outer = sign(`f${floor}-stairs-${stairs}-corridor`);
    expect([outer.text, outer.facing, outer.width], where).toEqual([label, { x: -inward.x, z: -inward.z }, 0.7]);
    expect(outer.position.y - floorY(floor), where).toBeCloseTo(1.75, 6);
    const [ox, oz] = plan(outer.id);
    const left = { main: ox < 37, west: oz > 20.5, east: oz < 18.5 }[stairs];
    expect(left, `${where}: corridor number left of the doorway`).toBe(true);
    expect(Math.abs(reach(outer, 1) - reach(outer, -1)) < 0.08 || Math.min(reach(outer, 1), reach(outer, -1)) > outer.width / 2, `${where}: corridor number on its wall`).toBe(true);
    // In the corridor the number stands alone: no "Floor n" sign anywhere outside a stairwell.
    expect(TOWER_MAP.signs!.filter(entry => entry.id.startsWith(`f${floor}-`) && /^floor\s/i.test(entry.text) && !entry.id.startsWith(`f${floor}-stairs-`)).map(entry => entry.id), where).toEqual([]);
    // The half landing on the way up to this floor: the far wall, in its middle.
    const landing = TOWER_MAP.signs!.find(entry => entry.id === `f${floor}-stairs-${stairs}-landing`);
    if (floor === 1) { expect(landing, where).toBeUndefined(); continue; }
    expect([landing!.text, landing!.facing], where).toEqual([label, { x: -inward.x, z: -inward.z }]);
    expect(landing!.position.y - floorY(floor - 1), where).toBeCloseTo(3.7, 6);
    // Only the number, large and grey, painted on the wall.
    expect([landing!.plain, landing!.ink, landing!.height], where).toEqual([true, '#5b6066', 1.6]);
    expect(TOWER_MAP.decor!.some(box => box.id === `${landing!.id}-plate`), `${where}: no board`).toBe(false);
    const [lx, lz] = plan(landing!.id);
    if (inward.x) expect(lz, `${where}: half-landing number centred`).toBeCloseTo((z0 + z1) / 2, 1);
    else expect(lx, `${where}: half-landing number centred`).toBeCloseTo((x0 + x1) / 2, 1);
    expect(inward.x ? Math.abs(lx - (inward.x < 0 ? x0 : x1)) : Math.abs(lz - (inward.z < 0 ? z0 : z1)), `${where}: on the far wall`).toBeLessThan(0.1);
  }
});

describe('moving between all five floors and the rooftop', () => {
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
  it.each(['main', 'west', 'east'])('climbs the %s stairs from floor 1 to the rooftop and back down', name => {
    const physics = new LobbyPhysics(TOWER_MAP);
    const up = Array.from({ length: 5 }, () => lap[name]).flat();
    // Out of the stair house onto the open deck.
    const top = walk(physics, at(start[name][0], 0.06, start[name][1]), [...up, start[name]]);
    expect(top.y).toBeCloseTo(TOWER_ROOF_Y, 1);
    const bottom = walk(physics, top, [...[...up].reverse(), start[name]]);
    expect(bottom.y).toBeCloseTo(0, 1);
    physics.dispose();
  });

  it.each(elevators.map(spec => spec.id))('rides %s to every floor and the rooftop', id => {
    const spec = elevators.find(entry => entry.id === id)!;
    expect(spec.floors.map(floor => floor.label)).toEqual(['1', '2', '3', '4', '5', 'R']);
    expect(spec.floors[5].y).toBe(TOWER_ROOF_Y);
    const physics = new LobbyPhysics(TOWER_MAP);
    const state = initialElevator(spec);
    const rider = physics.addCharacter({ x: spec.x, y: 0.1, z: spec.z });
    const states = new Map([[id, state]]);
    for (const floor of [1, 2, 3, 4, 5, 0, 5, 2]) {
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

  it.each(elevators.map(spec => spec.id))('rides %s up to R and walks out through the rooftop lobby onto the deck', id => {
    const spec = elevators.find(entry => entry.id === id)!;
    const physics = new LobbyPhysics(TOWER_MAP);
    const state = initialElevator(spec);
    const rider = physics.addCharacter({ x: spec.x, y: 0.1, z: spec.z });
    expect(pressElevator(spec, state, { kind: 'select', elevatorId: id, floor: 5 }, true)).toBe(true);
    // It rides up the shaft past every floor: no jump in height from one step to the next.
    let last = state.y;
    for (let i = 0; i < 1800 && !(state.phase === 'open' && Math.abs(state.y - TOWER_ROOF_Y) < 0.01); i++) {
      physics.stepElevators(new Map([[id, state]]), 1 / 30, true, [rider]);
      physics.move(rider, IDLE);
      expect(Math.abs(state.y - last)).toBeLessThan(0.2);
      last = state.y;
    }
    expect(insideCar(spec, TOWER_ROOF_Y, rider.pose.position)).toBe(true);
    // Out of the car, through the lobby's glazed front and under the canopy.
    const out = walk(physics, rider.pose.position, [[spec.x + PLAN_W / 2, 5], [30, 6], [30, 9], [30, 14]]);
    expect(out.y).toBeCloseTo(TOWER_ROOF_Y, 1);
    physics.dispose();
  });
});

it('seals the building: no way out through the shell or over the parapet, and a solid floor and roof deck', () => {
  // Open above the stairs, where they carry on up to the rooftop.
  const stairwell = (x: number, z: number) => (x > 34 && x < 40 && z < 7.5) || (x < 6 && z > 18 && z < 23) || (x > 54 && z > 16 && z < 21);
  for (let x = 0.25; x < PLAN_W; x += 0.5) for (let z = 0.25; z < PLAN_D; z += 0.5) {
    for (const y of [-0.3, floorY(5) + TOWER_CEILING_H + 0.1]) {
      const shaft = x > 27 && x < 34 && z < 3;
      if (!shaft && !(y > 0 && stairwell(x, z))) expect(solids.some(solid => holds(solid, at(x, y, z))), `${x}, ${y}, ${z}`).toBe(true);
    }
  }
  for (let y = 0.1; y < TOWER_ROOF_Y + TOWER_PARAPET; y += 0.5) for (let t = 0.25; t < 60; t += 0.5) {
    for (const [x, z] of [[t, -0.3], [t, PLAN_D + 0.3], ...(t < PLAN_D ? [[-0.3, t], [PLAN_W + 0.3, t]] : [])]) {
      expect(solids.some(solid => holds(solid, at(x, y, z)))).toBe(true);
    }
  }
});

it('names every room from the one list of names', () => {
  for (const room of TOWER_PLANS.flat()) if (room.id in ROOM_NAMES) expect(room.name).toBe(ROOM_NAMES[room.id as keyof typeof ROOM_NAMES]);
  for (const door of doors.filter(entry => /^f\d-/.test(entry.id) && !entry.id.includes('cubicle') && !entry.id.includes('stairs'))) expect(Object.values(ROOM_NAMES)).toContain(door.label);
});
