import { beforeAll, expect, it } from 'vitest';
import {
  CAPTURE_RANGE, CHAIR_REACH, INTERACT_DISTANCE, OFFICE_MAP, deskBody, deskCavity, distance, deskExitSpots, deskHidingSpot, deskReach, facesTarget,
} from '@hop/shared';
import type { Box, DeskSpec, Vec3 } from '@hop/shared';
import { LobbyPhysics, initializePhysics } from '@hop/shared/physics';
import { createAimWorld } from '../packages/client/src/aim.js';
import { NECK_LIMIT, avatarPoints, createAvatar, facingOf, setTuck } from '../packages/client/src/avatar.js';
import { yawToward } from './facing.js';

const DESKS = OFFICE_MAP.desks ?? [];
const SOLIDS = new Map(OFFICE_MAP.solids.map(box => [box.id, box]));
const solid = (id: string) => SOLIDS.get(id);
const chairParts = (desk: DeskSpec) => ['seat', 'back', 'stem'].map(part => solid(`${desk.id}-chair-${part}`));
// Boxes that share more than a millimetre of volume.
const overlap = (a: Box, b: Box) => (['x', 'y', 'z'] as const).every(axis =>
  Math.abs(a.center[axis] - b.center[axis]) < (a.size[axis] + b.size[axis]) / 2 - 0.001);

let physics: LobbyPhysics;
beforeAll(async () => {
  await initializePhysics();
  physics = new LobbyPhysics(OFFICE_MAP);
});

// The hider lying under `desk`, looking straight out of it or where `look` says.
function posed(desk: DeskSpec, look = { yaw: deskHidingSpot(desk).lookYaw, pitch: 0 }) {
  const avatar = createAvatar(0xffffff);
  const { feet, bodyYaw } = deskHidingSpot(desk);
  avatar.root.position.set(feet.x, feet.y, feet.z);
  avatar.root.rotation.y = bodyYaw;
  avatar.side = desk.facing;
  setTuck(avatar, 1, look);
  return avatar;
}
// Every vertex of that body, in the world.
const posedBody = (desk: DeskSpec, look?: { yaw: number; pitch: number }): Vec3[] => avatarPoints(posed(desk, look));

it('gives every desk on every floor a chair, with 12 workstations in each third-floor room', () => {
  expect(DESKS).toHaveLength(68);
  for (const number of [301, 302, 303, 304]) {
    expect(DESKS.filter(desk => desk.id.startsWith(`r${number}-desk-`))).toHaveLength(12);
  }
  // Open plan on floors 1 and 2, and one desk in each of the eight offices.
  expect(DESKS.filter(desk => desk.id.startsWith('f1-desk'))).toHaveLength(4);
  expect(DESKS.filter(desk => desk.id.startsWith('f2-desk'))).toHaveLength(8);
  expect(DESKS.filter(desk => /^r[12]0\d-desk$/.test(desk.id))).toHaveLength(8);
  // The jail's CCTV desk stays a plain block.
  expect(DESKS.some(desk => desk.id.startsWith('jail'))).toBe(false);
  for (const desk of DESKS) {
    for (const part of desk.parts) expect(solid(part), part).toBeDefined();
    const [seat, back] = chairParts(desk);
    expect(seat && back, desk.id).toBeTruthy();
    // Centred on the desk, on its open side, with the backrest on the far side of the seat: the chair faces the desk.
    expect(seat!.center.x).toBeCloseTo(desk.center.x);
    const out = (point: Vec3) => (point.z - desk.center.z) * desk.facing;
    expect(out(seat!.center)).toBeGreaterThan(desk.depth / 2);
    expect(out(back!.center)).toBeGreaterThan(out(seat!.center));
    expect(out(back!.center)).toBeLessThan(CHAIR_REACH(desk.depth));
  }
});

it('keeps desks and chairs out of walls, doors, other furniture and the way through every doorway', () => {
  // Each furniture part, and the desk it belongs to.
  const owner = new Map(DESKS.flatMap(desk => [...desk.parts, ...chairParts(desk).map(part => part!.id)]
    .map(id => [id, desk.id] as const)));
  const clashes: string[] = [];
  for (const [id, desk] of owner) {
    const box = solid(id)!;
    for (const other of OFFICE_MAP.solids) {
      if (other.id !== id && owner.get(other.id) !== desk && overlap(box, other)) clashes.push(`${id} overlaps ${other.id}`);
    }
  }
  expect(clashes).toEqual([]);
  // A player can stand 0.8 m either side of every doorway: no chair or desk stands in the way in or out.
  for (const door of OFFICE_MAP.doors ?? []) {
    const floor = { ...door.center, y: door.center.y - 1 };
    const clear = (['x', 'z'] as const).some(axis => [-0.8, 0.8].every(offset =>
      physics.standAt({ ...floor, [axis]: floor[axis] + offset })));
    expect(clear, door.id).toBe(true);
  }
});

it('can be reached and hidden under at every desk, and always has room to come out', () => {
  const aim = createAimWorld(OFFICE_MAP);
  aim.sync(new Map());
  for (const desk of DESKS) {
    // On the desk's own floor, as the server requires: never up on furniture.
    const exits = deskExitSpots(desk).map(spot => physics.standAt(spot))
      .filter((spot): spot is Vec3 => !!spot && Math.abs(spot.y - desk.center.y) <= 0.1);
    expect(exits.length, `${desk.id} exits`).toBeGreaterThan(0);
    // From a spot beside it, a standing player reaches the desk, sees it, and the center dot lands on it.
    const reach = deskReach(desk);
    const usable = exits.some(spot => {
      const chest = { ...spot, y: spot.y + 1 };
      const eye = { ...spot, y: spot.y + 1.5 };
      return Math.hypot(chest.x - reach.x, chest.y - reach.y, chest.z - reach.z) <= INTERACT_DISTANCE &&
        physics.hasLineOfSight(chest, reach) && facesTarget(chest, yawToward(chest, reach), reach) &&
        aim.aim(eye, { ...desk.center, y: desk.center.y + desk.height })?.kind === 'desk';
    });
    expect(usable, `${desk.id} reach`).toBe(true);
  }
});

it('lays every hider fully under the desktop, between the panels, clear of the chair and above the floor', () => {
  for (const desk of DESKS) {
    const { center, size } = deskCavity(desk);
    const margin = 0.005;
    const body = posedBody(desk);
    const outside = body.filter(point => (['x', 'y', 'z'] as const).some(axis =>
      Math.abs(point[axis] - center[axis]) > size[axis] / 2 - margin));
    expect(outside.length, `${desk.id}: ${outside.length} body points outside the space under the desk`).toBe(0);
    // Low: the body lies down, it does not sit or stand.
    expect(Math.max(...body.map(point => point.y)) - desk.center.y).toBeLessThan(0.75);
    expect(Math.max(...body.map(point => point.x)) - Math.min(...body.map(point => point.x))).toBeGreaterThan(1.3);
  }
});

it('turns the hider to face out of the desk, with the head following where they look', () => {
  const angle = (a: Vec3, b: Vec3) => Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
  for (const desk of [DESKS.find(entry => entry.facing === 1)!, DESKS.find(entry => entry.facing === -1)!]) {
    const out = deskHidingSpot(desk).lookYaw;
    // The chest faces the open side, not the desktop.
    const chest = facingOf(posed(desk).upper);
    expect(chest.z * desk.facing).toBeGreaterThan(0.95);
    expect(Math.abs(chest.y)).toBeLessThan(0.05);
    const { center, size } = deskCavity(desk);
    for (const turn of [-1.5, -0.8, 0, 0.8, 1.5]) for (const pitch of [-0.6, 0, 0.6]) {
      const look = { yaw: out + turn, pitch };
      const gaze = { x: -Math.sin(look.yaw) * Math.cos(pitch), y: -Math.sin(pitch), z: -Math.cos(look.yaw) * Math.cos(pitch) };
      expect(angle(facingOf(posed(desk, look).head), gaze), `${desk.id} ${turn} ${pitch}`).toBeLessThan(0.01);
      for (const point of posedBody(desk, look)) for (const axis of ['x', 'y', 'z'] as const) {
        expect(Math.abs(point[axis] - center[axis]), `${desk.id} ${turn} ${pitch} ${axis}`).toBeLessThan(size[axis] / 2);
      }
    }
    // Looking at the back panel, the head stops at the neck's limit.
    const back = posed(desk, { yaw: out + Math.PI, pitch: 0.1 });
    expect(angle(facingOf(back.head), facingOf(back.upper))).toBeCloseTo(NECK_LIMIT, 2);
  }
});

it('lets a seeker tag a hider from beside the chair but not through the back or side panels', () => {
  for (const desk of DESKS) {
    const points = deskBody(desk);
    // The points tags aim at are inside the body that is drawn.
    const mesh = posedBody(desk);
    for (const point of points) {
      for (const axis of ['x', 'y', 'z'] as const) {
        const near = mesh.filter(vertex => distance(vertex, point) < 0.4).map(vertex => vertex[axis]);
        expect(Math.min(...near), `${desk.id} ${axis}`).toBeLessThan(point[axis]);
        expect(Math.max(...near), `${desk.id} ${axis}`).toBeGreaterThan(point[axis]);
      }
    }
    const tags = (dx: number, dz: number) => {
      const chest = { x: desk.center.x + dx, y: desk.center.y + 1, z: desk.center.z + desk.facing * dz };
      return points.some(point => distance(chest, point) <= CAPTURE_RANGE.tag && physics.hasLineOfSight(chest, point));
    };
    expect(tags(-0.6, 1) && tags(0.6, 1), `${desk.id} beside the chair`).toBe(true);
    for (const dx of [-0.6, 0, 0.6]) expect(tags(dx, -0.9), `${desk.id} from behind`).toBe(false);
    for (const side of [-1, 1]) expect(tags(side * (desk.width / 2 + 0.4), 0), `${desk.id} from its end`).toBe(false);
  }
});

it('lets the chair and panels hide part of a hider while other angles still show them', () => {
  const chairless = new LobbyPhysics({ ...OFFICE_MAP, solids: OFFICE_MAP.solids.filter(box => !box.id.includes('-chair-')) });
  for (const desk of DESKS) {
    const body = posedBody(desk);
    // Sample the body's surface, and look at it from a standing eye on eight sides: 2.2 m away, or 1.5 m where the
    // room is too tight for that.
    const samples = body.filter((_, index) => index % 7 === 0);
    const seen = (angle: number, world = physics, radii = [2.2, 1.5]) => {
      for (const radius of radii) {
        const eye = {
          x: desk.center.x + Math.sin(angle) * radius, y: desk.center.y + 1.5, z: desk.center.z + Math.cos(angle) * radius,
        };
        if (!physics.standAt({ ...eye, y: desk.center.y + 0.02 })) continue;
        return samples.filter(point => world.hasLineOfSight(eye, point)).length / samples.length;
      }
    };
    const views = Array.from({ length: 8 }, (_, k) => seen(k * Math.PI / 4)).filter((v): v is number => v !== undefined);
    expect(views.length, desk.id).toBeGreaterThan(0);
    // Never fully hidden from every side, and never fully exposed from any side.
    expect(Math.max(...views), `${desk.id} best view`).toBeGreaterThan(0.05);
    expect(Math.max(...views), `${desk.id} best view`).toBeLessThan(0.9);
    // Straight in from the open side, past the chair, some of the body shows and some is blocked.
    const ahead = desk.facing === 1 ? 0 : Math.PI;
    const front = seen(ahead);
    if (front !== undefined) {
      expect(front, `${desk.id} from the chair side`).toBeGreaterThan(0);
      expect(front, `${desk.id} from the chair side`).toBeLessThan(1);
    }
    // From across the room on the open side, the chair itself screens part of the body: taking it away shows more.
    // (Up close, a standing seeker looks down over the chair.)
    const far = seen(ahead, physics, [2.2]);
    if (far !== undefined) {
      expect(seen(ahead, chairless, [2.2])!, `${desk.id} without its chair`).toBeGreaterThan(far + 0.05);
    }
  }
  chairless.dispose();
});
