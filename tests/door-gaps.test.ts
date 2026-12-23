import { describe, expect, it } from 'vitest';
import {
  DOOR_OPEN_ANGLE, LOCKER_DOOR_THICKNESS, OFFICE_MAP, doorway, leafPose, lockerGrid,
} from '@hop/shared';
import type { Box, DoorSpec, LockerSpec } from '@hop/shared';

// ---------- A bare ray world of boxes (plain maths, so the check does not depend on any renderer) ----------

type P = { x: number; y: number; z: number };
type Solid = { center: P; size: P; yaw?: number };
const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (a: P) => Math.hypot(a.x, a.y, a.z);
const point = (x: number, y: number, z: number): P => ({ x, y, z });

// Distance along the ray from `eye` toward `through` to the first box it enters, or Infinity.
function world(solids: readonly Solid[]) {
  return (eye: P, through: P) => {
    const d = sub(through, eye);
    const l = len(d);
    const dir = { x: d.x / l, y: d.y / l, z: d.z / l };
    let best = Infinity;
    for (const { center, size, yaw = 0 } of solids) {
      // Into the box's own frame: turn by -yaw about y (three.js rotation.y = yaw).
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const rel = sub(eye, center);
      const o = { x: rel.x * c - rel.z * s, y: rel.y, z: rel.x * s + rel.z * c };
      const v = { x: dir.x * c - dir.z * s, y: dir.y, z: dir.x * s + dir.z * c };
      let near = -Infinity;
      let far = Infinity;
      for (const k of ['x', 'y', 'z'] as const) {
        const half = size[k] / 2;
        if (Math.abs(v[k]) < 1e-12) {
          if (Math.abs(o[k]) > half) { near = Infinity; break; }
          continue;
        }
        const t1 = (-half - o[k]) / v[k];
        const t2 = (half - o[k]) / v[k];
        near = Math.max(near, Math.min(t1, t2));
        far = Math.min(far, Math.max(t1, t2));
      }
      if (near <= far && far >= 0) best = Math.min(best, Math.max(near, 0));
    }
    return best;
  };
}
const leafBoxes = (door: DoorSpec, angle: number): Solid[] => door.leaves.map(leaf => {
  const pose = leafPose(leaf, angle);
  return { center: pose.center, size: pose.size, yaw: pose.yaw };
});
// Every angle a door passes through, opening into its room and out of it.
const SWING = Array.from({ length: 61 }, (_, k) => DOOR_OPEN_ANGLE * (k - 30) / 30);

// ---------- Room doors ----------

// Looks from the corridor side at every edge of a shut door (the hairline around it), from many angles and
// heights, and returns the sight lines that get through into the room. A shut door's seals are solid.
function peekThroughDoor(door: DoorSpec, solids: readonly Solid[]) {
  const cast = world([...solids, ...leafBoxes(door, 0), ...door.seals]);
  const leaf = door.leaves[0];
  const alongX = Math.abs(leaf.along.x) > 0.5;
  const inward = alongX ? leaf.inward.z : leaf.inward.x;
  const face = alongX ? leaf.hinge.z : leaf.hinge.x;
  const middle = alongX ? door.center.x : door.center.z;
  const floor = leaf.hinge.y;
  const at = (along: number, y: number, across: number) => alongX ? point(along, y, across) : point(across, y, along);
  const leaks: string[] = [];
  // Points on the door's plane right at its edges, a few millimetres either side.
  const edges: [number, number][] = [];
  for (const y of [0.05, 0.5, 1, 1.5, 2]) {
    for (const d of [-0.006, -0.002, 0, 0.002, 0.006]) {
      edges.push([middle - door.width / 2 + d, floor + y], [middle + door.width / 2 + d, floor + y], [middle + d, floor + y]);
    }
  }
  for (const a of [-0.4, -0.2, 0, 0.2, 0.4]) {
    for (const d of [-0.006, 0, 0.006]) edges.push([middle + a, floor + d], [middle + a, floor + 2.1 + d]);
  }
  for (const [along, y] of edges) {
    // The middle of the door's thickness (where its pivot line runs), on the line of the hairline.
    const target = at(along, y, face);
    // Eyes on the corridor side: 0.3 to 3 m away, straight on and from steep angles, low and high.
    for (const distance of [0.3, 1, 3]) {
      for (const slant of [-2, -1, -0.4, 0, 0.4, 1, 2]) {
        for (const height of [0.3, 1.5, 2.6]) {
          const eye = at(along + slant * distance, floor + height, face - inward * (distance + 0.3));
          // Got through if nothing stops the line until 12 cm past the middle of the door.
          if (cast(eye, target) > len(sub(target, eye)) + 0.12) {
            leaks.push(`${door.id} edge (${along.toFixed(3)}, ${y.toFixed(3)}) from ${slant},${distance},${height}`);
          }
        }
      }
    }
  }
  return leaks;
}

// The walls around one door: every map solid near it.
const near = (door: DoorSpec, solids: readonly Box[]) => solids.filter(solid =>
  Math.abs(solid.center.x - door.center.x) < 3 + solid.size.x / 2 && Math.abs(solid.center.z - door.center.z) < 3 + solid.size.z / 2 &&
  Math.abs(solid.center.y - door.center.y) < 3 + solid.size.y / 2);

// 2D footprint overlap of two upright boxes (separating axes), deeper than `slack`.
function overlaps(a: Solid, b: Solid, slack = 0.0005) {
  if (Math.abs(a.center.y - b.center.y) >= (a.size.y + b.size.y) / 2 - slack) return false;
  const corners = (s: Solid) => {
    const c = Math.cos(s.yaw ?? 0);
    const n = Math.sin(s.yaw ?? 0);
    return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => {
      const lx = i * s.size.x / 2;
      const lz = j * s.size.z / 2;
      return { x: s.center.x + lx * c + lz * n, z: s.center.z - lx * n + lz * c };
    });
  };
  const [ca, cb] = [corners(a), corners(b)];
  for (const s of [a, b]) {
    const c = Math.cos(s.yaw ?? 0);
    const n = Math.sin(s.yaw ?? 0);
    for (const axis of [{ x: c, z: -n }, { x: n, z: c }]) {
      const project = (points: { x: number; z: number }[]) => points.map(p => p.x * axis.x + p.z * axis.z);
      const [pa, pb] = [project(ca), project(cb)];
      if (Math.min(...pa) >= Math.max(...pb) - slack || Math.min(...pb) >= Math.max(...pa) - slack) return false;
    }
  }
  return true;
}

describe('room doors', () => {
  const doors = OFFICE_MAP.doors!;

  it('cover their whole opening when closed: no sight line gets past any edge of any Office Building door', () => {
    const leaks = doors.flatMap(door => peekThroughDoor(door, near(door, OFFICE_MAP.solids)));
    expect(leaks).toEqual([]);
  });

  it('catches the old gaps, so the check above means something', () => {
    // The same doorway the old way: a 2 cm slot at the latch side, 1 cm above and below, and nothing behind it.
    const door = doors.find(entry => entry.label === 'Room 102')!;
    const leaf = door.leaves[0];
    const old: DoorSpec = { ...door, seals: [], leaves: [{ ...leaf, width: leaf.width - 0.02, height: 2.08, hinge: { ...leaf.hinge, y: leaf.hinge.y + 0.007 } }] };
    expect(peekThroughDoor(old, near(door, OFFICE_MAP.solids)).length).toBeGreaterThan(0);
    // And a two-way door without its seals: the gap at its pivot side shows the room.
    expect(peekThroughDoor({ ...door, seals: [] }, near(door, OFFICE_MAP.solids)).length).toBeGreaterThan(0);
  });

  it('swing fully open both ways and back without touching the frame or the walls', () => {
    for (const door of doors) {
      const around = near(door, OFFICE_MAP.solids);
      for (const angle of SWING) {
        // The seals give way while the door moves, so only the panels matter here.
        for (const box of leafBoxes(door, angle)) {
          const hit = around.find(solid => overlaps(box, solid));
          expect(hit?.id, `${door.id} at ${(angle * 180 / Math.PI).toFixed(0)}°`).toBeUndefined();
        }
      }
    }
  });

  it('closes a double door with its seam sealed, and both leaves swing together either way without meeting', () => {
    const door = doorway({ id: 'double', label: 'Double', axis: 'x', wallAt: 0, wallThickness: 0.2, center: 0, floor: 0, width: 1.8, inward: 1, style: 'double' });
    expect(door.seals.map(seal => seal.id)).toEqual(['double-seal-a', 'double-seal-b', 'double-seal-head', 'double-seal-middle']);
    // Two walls either side of the opening, the lintel and the floor.
    const walls: Box[] = [
      { id: 'w1', center: { x: -2.4, y: 1.4, z: 0 }, size: { x: 3, y: 2.8, z: 0.2 }, color: '' },
      { id: 'w2', center: { x: 2.4, y: 1.4, z: 0 }, size: { x: 3, y: 2.8, z: 0.2 }, color: '' },
      { id: 'lintel', center: { x: 0, y: 2.45, z: 0 }, size: { x: 1.8, y: 0.7, z: 0.2 }, color: '' },
      { id: 'floor', center: { x: 0, y: -0.1, z: 0 }, size: { x: 12, y: 0.2, z: 12 }, color: '' },
    ];
    expect(peekThroughDoor(door, walls)).toEqual([]);
    for (const angle of SWING) {
      const [boxA, boxB] = leafBoxes(door, angle);
      expect(overlaps(boxA, boxB), `leaves at ${angle}`).toBe(false);
      for (const box of [boxA, boxB]) expect(walls.find(wall => overlaps(box, wall))?.id, `at ${angle}`).toBeUndefined();
    }
  });

  it('seals sit right behind the shut door without touching it, and reach no more than 5 mm into the walls', () => {
    for (const door of doors) {
      for (const seal of door.seals) {
        for (const box of leafBoxes(door, 0)) expect(overlaps(seal, box), seal.id).toBe(false);
        // Shrunk by the embed, a seal touches nothing in the map.
        const inner = { ...seal, size: { x: seal.size.x - 0.0101, y: seal.size.y - 0.0101, z: seal.size.z - 0.0101 } };
        expect(near(door, OFFICE_MAP.solids).find(solid => overlaps(inner, solid))?.id, seal.id).toBeUndefined();
      }
    }
  });
});

// ---------- Lockers ----------

// A locker room wall built the game's way, as boxes: its shelves and dividers, and every door closed.
function lockerBank() {
  const bank = lockerGrid({
    id: 'bank', x: 0, bottom: 0, frontZ: 0, facing: 1, cols: 4, rows: 3, cellWidth: 0.8, cellHeight: 0.4, depth: 0.8,
    frame: '', doorColor: () => '',
  });
  return bank;
}
const doorBox = (locker: LockerSpec, shrink = 0): Solid => ({
  center: { ...locker.door.center, z: locker.door.center.z + locker.facing * LOCKER_DOOR_THICKNESS / 2 },
  size: { x: locker.door.width - shrink, y: locker.door.height - shrink, z: LOCKER_DOOR_THICKNESS },
});
// Sight lines from in front of the bank, at many angles, aimed at every gap between doors. Returns those that get
// into a locker (past the front of its shelves and dividers).
function peekIntoLockers(lockers: readonly LockerSpec[], solids: readonly Solid[], shrink = 0) {
  const cast = world([...solids, ...lockers.map(locker => doorBox(locker, shrink))]);
  const leaks: string[] = [];
  const xs = [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2];
  const ys = [0, 0.4, 0.8, 1.2];
  const seams = [...xs.flatMap(x => [0.2, 0.6, 1.0].map(y => [x, y])), ...ys.flatMap(y => [-1, -0.2, 0.6].map(x => [x, y]))];
  for (const [x, y] of seams) {
    // On the seam, at the door edges either side of it, and where the old doors stopped short (2 to 3 cm out).
    for (const d of [-0.025, -0.006, -0.004, 0, 0.004, 0.006, 0.025]) {
      // Only points on the bank's face (4 columns × 3 rows of 0.8 × 0.4 m): beyond its outline is open room.
      if (Math.abs(x + d) > 1.6 || y + d < 0 || y + d > 1.2) continue;
      for (const eye of [[0, 1.5, 0.6], [1.5, 1.6, 0.4], [-1.5, 0.2, 0.4], [x + 0.05, y + 0.05, 0.3], [x, 2.5, 0.5]]) {
        const from = point(eye[0], eye[1], eye[2]);
        const at = point(x + d, y + d, 0);
        const ray = sub(at, from);
        // Anything further than 2 cm behind the front plane is inside a locker.
        if (cast(from, at) > len(ray) * (1 + 0.02 / Math.abs(ray.z))) leaks.push(`(${x + d}, ${y + d}) from ${eye}`);
      }
    }
  }
  return leaks;
}

describe('locker doors', () => {
  it('cover their opening when closed: no sight line gets between doors into a locker', () => {
    const { lockers, solids } = lockerBank();
    expect(peekIntoLockers(lockers, solids)).toEqual([]);
  });

  it('catches the old 6 cm door gaps, so the check above means something', () => {
    const { lockers, solids } = lockerBank();
    // The old doors were 4.8 cm narrower and shorter than now.
    expect(peekIntoLockers(lockers, solids, 0.048).length).toBeGreaterThan(0);
  });

  it('overlap the boards round every opening, in the Office Building locker room too', () => {
    for (const locker of OFFICE_MAP.lockers!) {
      expect(locker.door.width, locker.id).toBeGreaterThan(locker.opening.width);
      expect(locker.door.height, locker.id).toBeGreaterThan(locker.opening.height);
    }
  });
});
