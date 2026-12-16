import { beforeAll, expect, it } from 'vitest';
import { DOOR_OPEN_ANGLE, IDLE, INTERACT_DISTANCE, OFFICE_HUNT_MAP, OFFICE_MAP, distance } from '@hop/shared';
import type { Movement, Vec3 } from '@hop/shared';
import { LobbyPhysics, initializePhysics } from '@hop/shared/physics';

const cameras = OFFICE_MAP.depth!.cameras;
const monitors = OFFICE_MAP.depth!.monitors!;
const inside = (point: Vec3, margin = 0.05) => OFFICE_MAP.solids.find(({ center, size }) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(point[axis] - center[axis]) < size[axis] / 2 + margin));

beforeAll(() => initializePhysics());

it('has four uniquely named cameras, each in open air and seeing the area it covers', () => {
  const physics = new LobbyPhysics(OFFICE_MAP);
  expect(cameras.map(camera => camera.label)).toEqual(
    ['Ground Floor Lobby', 'Ground Floor Corridor', 'Second Floor Hall', 'Third Floor Aisle']);
  expect(new Set(cameras.map(camera => camera.id)).size).toBe(4);
  // Points each camera must see, a little above the floor of the area it watches.
  const watches: Record<string, Vec3[]> = {
    'cam-lobby': [{ x: -2.7, y: 1, z: 7 }, OFFICE_HUNT_MAP.rescue, { x: 0, y: 1, z: 12.5 }],
    'cam-corridor': [{ x: -14.5, y: 1, z: -4.5 }, { x: 12, y: 1, z: -4.5 }, { x: -8, y: 1, z: -4 }],
    'cam-floor2': [{ x: 0, y: 5, z: 4.5 }, { x: 4, y: 5, z: -3 }],
    'cam-floor3': [{ x: 0, y: 9, z: -8 }, { x: 0, y: 9, z: 0 }, { x: 0, y: 9, z: 6 }],
  };
  for (const camera of cameras) {
    // At least 15 cm from any wall, ceiling or furniture, and inside the building.
    expect(inside(camera.position, 0.15)?.id, camera.id).toBeUndefined();
    expect(Math.abs(camera.position.x) < 19.4 && Math.abs(camera.position.z) < 14.4, camera.id).toBe(true);
    expect(physics.hasLineOfSight(camera.position, camera.lookAt), `${camera.id} sees its aim point`).toBe(true);
    for (const point of watches[camera.id]) {
      expect(physics.hasLineOfSight(camera.position, point), `${camera.id} sees ${JSON.stringify(point)}`).toBe(true);
    }
  }
  physics.dispose();
});

it('makes the jail 9.5 x 8 m, keeps its doors on the same lines and fits the monitor clear of doors and the bench', () => {
  const wall = (id: string) => OFFICE_MAP.solids.filter(solid => solid.id.startsWith(`jail-${id}`));
  const west = wall('w')[0];
  const south = wall('s-0')[0];
  expect(west.center.x).toBeCloseTo(-13.5);
  expect(south.center.z).toBeCloseTo(5);
  expect(wall('n-0')[0].center.z).toBeCloseTo(-3);
  expect(wall('e-0')[0].center.x).toBeCloseTo(-4);
  const doors = (OFFICE_MAP.doors ?? []).filter(door => door.id.startsWith('jail-'));
  expect(doors.map(door => [door.center.x, door.center.z])).toEqual([[-8, -3], [-8, 5], [-4, 0.5]]);
  // The walkway between the jail and the west stairs stays at least 2 m wide.
  expect(-15.9 - (west.center.x - west.size.x / 2)).toBeLessThan(-2);
  // The monitor is reachable from inside the jail and in plain view.
  const physics = new LobbyPhysics(OFFICE_MAP);
  const [monitor] = monitors;
  const stand = { x: monitor.position.x + 1.2, y: 1.06, z: monitor.position.z };
  expect(distance(stand, monitor.position)).toBeLessThanOrEqual(INTERACT_DISTANCE);
  expect(physics.hasLineOfSight(stand, monitor.position)).toBe(true);
  const spawn = OFFICE_HUNT_MAP.jailSpawn;
  expect(physics.hasLineOfSight({ ...spawn, y: spawn.y + 1 }, monitor.position)).toBe(true);
  // The rescue post and release point stay just outside the south door. The post stands beside the doorway rather
  // than in front of it, clear of the door's outward swing (checked in doors-map.test.ts).
  expect(OFFICE_HUNT_MAP.rescue.z).toBeGreaterThan(5.2);
  expect(distance(OFFICE_HUNT_MAP.rescue, doors[1].center)).toBeLessThan(1.6);
  expect(inside(OFFICE_HUNT_MAP.rescue, 0.3)).toBeUndefined();
  physics.dispose();
});

it('lets jailed players walk the jail but not through any open jail doorway, while others pass freely', () => {
  const physics = new LobbyPhysics(OFFICE_MAP);
  const doors = (OFFICE_MAP.doors ?? []).filter(door => door.id.startsWith('jail-'));
  for (const door of doors) physics.setDoorAngle(door.id, DOOR_OPEN_ANGLE);
  const walk = (from: Vec3, move: Partial<Movement>, confined: boolean) => {
    const character = physics.addCharacter(from);
    character.confined = confined;
    physics.reset(character, { position: from, verticalSpeed: 0, grounded: true });
    for (let i = 0; i < 90; i++) physics.move(character, { ...IDLE, ...move, sprint: true });
    const end = character.pose.position;
    physics.removeCharacter(character);
    return end;
  };
  // From 1.5 m inside each doorway (beside the open panel), straight out.
  const routes = [
    { from: { x: -7.8, y: 0.02, z: -1.5 }, move: { z: -1 }, out: (p: Vec3) => p.z < -3.2 },
    { from: { x: -7.8, y: 0.02, z: 3.5 }, move: { z: 1 }, out: (p: Vec3) => p.z > 5.2 },
    { from: { x: -5.5, y: 0.02, z: 0.7 }, move: { x: 1 }, out: (p: Vec3) => p.x > -3.8 },
  ];
  for (const route of routes) {
    expect(route.out(walk(route.from, route.move, true)), `jailed ${JSON.stringify(route.from)}`).toBe(false);
    expect(route.out(walk(route.from, route.move, false)), `free ${JSON.stringify(route.from)}`).toBe(true);
  }
  // Inside, a jailed player still moves around freely: past the bench to the west wall.
  const roam = walk({ x: -8, y: 0.02, z: 3.2 }, { x: -1 }, true);
  expect(roam.x).toBeLessThan(-11.5);
  physics.dispose();
});
