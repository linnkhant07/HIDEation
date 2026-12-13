import { expect, it } from 'vitest';
import { DOOR_OPEN_ANGLE, DOOR_PIVOT, OFFICE_HUNT_MAP, OFFICE_MAP, leafPose } from '@hop/shared';
import type { DoorLeaf, Vec3 } from '@hop/shared';

const solids = OFFICE_MAP.solids;
const doors = OFFICE_MAP.doors ?? [];
const inside = (point: Vec3, box: { center: Vec3; size: Vec3 }, shrink = 0.003) =>
  (['x', 'y', 'z'] as const).every(axis => Math.abs(point[axis] - box.center[axis]) < box.size[axis] / 2 - shrink);

// Points spread through a leaf's volume at a given angle.
function leafPoints(leaf: DoorLeaf, angle: number): Vec3[] {
  const pose = leafPose(leaf, angle);
  const cos = Math.cos(pose.yaw);
  const sin = Math.sin(pose.yaw);
  const points: Vec3[] = [];
  for (let u = -0.48; u <= 0.48; u += 0.06) {
    for (const v of [-0.45, 0, 0.45]) {
      for (const w of [-0.4, 0.4]) {
        const lx = u * pose.size.x;
        const lz = w * pose.size.z;
        points.push({ x: pose.center.x + lx * cos + lz * sin, y: pose.center.y + v * pose.size.y, z: pose.center.z - lx * sin + lz * cos });
      }
    }
  }
  return points;
}

it('places 21 single doors in the room doorways', () => {
  expect(doors).toHaveLength(21);
  expect(doors.every(door => door.leaves.length === 1)).toBe(true);
  expect(OFFICE_HUNT_MAP.doors).toBe(doors);
});

// Every angle a door passes through: room doors swing into their room (positive) or out of it (negative).
const SWING = Array.from({ length: 25 }, (_, k) => DOOR_OPEN_ANGLE * (k - 12) / 12);

it('swings every door through its whole arc, both ways, without touching walls, furniture or other doors', () => {
  for (const door of doors) {
    // Only things within 3 m can touch a 1.1 m door.
    const near = (center: Vec3, size: Vec3) => Math.abs(center.x - door.center.x) < 3 + size.x / 2 &&
      Math.abs(center.z - door.center.z) < 3 + size.z / 2 && Math.abs(center.y - door.center.y) < 2 + size.y / 2;
    const nearSolids = solids.filter(solid => near(solid.center, solid.size));
    const nearDoors = doors.filter(other => other !== door && near(other.center, { x: 1.2, y: 2.1, z: 1.2 }));
    for (const angle of SWING) {
      for (const leaf of door.leaves) {
        for (const point of leafPoints(leaf, angle)) {
          expect(nearSolids.find(solid => inside(point, solid))?.id, `${door.id} at ${angle}`).toBeUndefined();
          for (const other of nearDoors) {
            for (const otherLeaf of other.leaves) {
              for (const pose of [leafPose(otherLeaf, 0), leafPose(otherLeaf, DOOR_OPEN_ANGLE), leafPose(otherLeaf, -DOOR_OPEN_ANGLE)]) {
                const local = { x: point.x - pose.center.x, z: point.z - pose.center.z };
                const cos = Math.cos(pose.yaw);
                const sin = Math.sin(pose.yaw);
                const lx = local.x * cos - local.z * sin;
                const lz = local.x * sin + local.z * cos;
                const hit = Math.abs(lx) < pose.size.x / 2 && Math.abs(lz) < pose.size.z / 2 &&
                  Math.abs(point.y - pose.center.y) < pose.size.y / 2;
                expect(hit, `${door.id} touches ${other.id}`).toBe(false);
              }
            }
          }
        }
      }
    }
  }
});

it('leaves at least 0.9 m to walk through when open, clear of spawns and match anchors', () => {
  const anchors: Vec3[] = [
    ...OFFICE_HUNT_MAP.spawns, ...OFFICE_HUNT_MAP.seekerSpawns, OFFICE_HUNT_MAP.jailSpawn, OFFICE_HUNT_MAP.release,
    OFFICE_HUNT_MAP.rescue, OFFICE_HUNT_MAP.locker, ...OFFICE_HUNT_MAP.itemSpawns.map(item => item.position),
    ...(OFFICE_MAP.depth?.stations ?? []).map(station => station.position),
  ];
  for (const door of doors) {
    const [leaf] = door.leaves;
    // Open either way, the panel stands across the doorway at its pivot, which is DOOR_PIVOT from the jamb.
    expect(door.width - DOOR_PIVOT - leaf.thickness / 2, door.id).toBeGreaterThanOrEqual(0.9);
    for (const angle of SWING) {
      const pose = leafPose(leaf, angle);
      for (const anchor of anchors) {
        // A player (0.31 m radius) standing on the anchor must not be in the leaf's path.
        const reach = Math.hypot(anchor.x - pose.center.x, anchor.z - pose.center.z);
        const sameFloor = Math.abs(anchor.y - leaf.hinge.y) < 1.5;
        expect(sameFloor && reach < leaf.width / 2 + 0.31, `${door.id} near anchor ${JSON.stringify(anchor)}`).toBe(false);
      }
    }
  }
});
