import { describe, expect, it } from 'vitest';
import { OFFICE_FLOOR_PLANS, OFFICE_HUNT_MAP, TOWER_FLOOR_PLANS, TOWER_MAP } from '@hop/shared';

// The floor plans on the menu's map screen.
describe.each([
  ['Office Building', TOWER_FLOOR_PLANS, TOWER_MAP, ['1', '2', '3', '4', '5', 'R']],
  ['Test Map', OFFICE_FLOOR_PLANS, OFFICE_HUNT_MAP, ['1', '2', '3']],
] as const)('the floor plans of the %s', (name, plans, map, levels) => {
  it('has one for every level, and is called that', () => {
    expect(map.name).toBe(name);
    expect(plans.map(plan => plan.level)).toEqual(levels);
    expect(plans.map(plan => plan.level)).toEqual(map.elevators![0].floors.map(floor => floor.label));
  });

  it('marks every big locker, camera and exit once', () => {
    const marked = (kind: string) => plans.flatMap(plan => plan.marks).filter(mark => mark.kind === kind).length;
    expect(marked('locker')).toBe(map.lockers!.filter(locker => locker.hideable).length);
    expect(marked('camera')).toBe(map.depth!.cameras.length);
    expect(marked('exit')).toBe(map.exits.length);
  });

  it('shows every door but the washroom cubicles, and keeps everything on the floor', () => {
    expect(plans.flatMap(plan => plan.ways).filter(way => way.door)).toHaveLength(map.doors!.filter(door => !door.id.includes('-cubicle-')).length);
    for (const { title, size, rooms, marks } of plans) {
      for (const { name: room, rect: [x0, z0, x1, z1] } of rooms) {
        expect(x0 >= 0 && z0 >= 0 && x1 <= size.x && z1 <= size.z && x0 < x1 && z0 < z1, `${title}: ${room}`).toBe(true);
      }
      for (const { x, z } of marks) expect(x >= 0 && z >= 0 && x <= size.x && z <= size.z, title).toBe(true);
    }
  });
});

it('puts every door of the Test Map in the wall of a room', () => {
  for (const { title, rooms, ways } of OFFICE_FLOOR_PLANS) for (const { axis, line, center } of ways) {
    const inWall = rooms.some(({ open, rect: [x0, z0, x1, z1] }) => !open && (axis === 'x'
      ? center > x0 && center < x1 && Math.min(Math.abs(line - z0), Math.abs(line - z1)) < 0.3
      : center > z0 && center < z1 && Math.min(Math.abs(line - x0), Math.abs(line - x1)) < 0.3));
    expect(inWall, `${title} door at ${line}, ${center}`).toBe(true);
  }
});
