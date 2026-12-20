import { expect, it } from 'vitest';
import { OFFICE_MAP, cameraDirection, turnLimits } from '@hop/shared';
import type { Vec3 } from '@hop/shared';
import { createCameraModel, createCctvViews } from '../packages/client/src/cctv-models.js';

type Part = { visible: boolean; children: Part[]; material: { emissive: { getHex: () => number }; emissiveIntensity: number };
  updateMatrixWorld: (force?: boolean) => void; matrixWorld: { elements: number[] } };
type Root = Part & { position: Vec3 };

const cameras = OFFICE_MAP.depth!.cameras;
const monitors = OFFICE_MAP.depth!.monitors!;
const still = (watchers = 0, yaw = 0, pitch = 0) => ({ watchers, yaw, pitch });

function views() {
  const added: Root[] = [];
  const scene = { add: (root: Root) => added.push(root) };
  const cctv = createCctvViews(scene as unknown as Parameters<typeof createCctvViews>[0], cameras, monitors);
  // One root per camera (in map order), then one per monitor. A camera root holds [mount, head]; the head holds
  // [body, lens, light].
  const roots = added.slice(0, cameras.length);
  const head = (index: number) => roots[index].children[1];
  const mount = (index: number) => roots[index].children[0];
  const lit = () => roots.map((_, index) => {
    const { material } = head(index).children[2];
    return material.emissive.getHex() !== 0 && material.emissiveIntensity > 0;
  });
  // Where a part's -z axis (the lens direction) points in the world.
  const facing = (part: Part) => {
    part.updateMatrixWorld(true);
    const [, , , , , , , , x, y, z] = part.matrixWorld.elements;
    return { x: -x, y: -y, z: -z };
  };
  return { cctv, roots, head, mount, lit, facing, added };
}

const expectSame = (a: Vec3, b: Vec3) => {
  expect(a.x).toBeCloseTo(b.x, 5);
  expect(a.y).toBeCloseTo(b.y, 5);
  expect(a.z).toBeCloseTo(b.z, 5);
};

it('places a camera model at each anchor, lens pointing at its target, plus one monitor', () => {
  const { roots, head, mount, facing, added, cctv } = views();
  expect(added).toHaveLength(cameras.length + monitors.length);
  cameras.forEach((camera, index) => {
    expect(roots[index].position).toMatchObject(camera.position);
    const rest = cameraDirection(camera, { yaw: 0, pitch: 0 });
    expectSame(facing(head(index)), rest);
    expectSame(facing(mount(index)), rest);
    // The feed is drawn from the lens along the same direction.
    expectSame(cctv.aim(camera.id)!.direction, rest);
    expect(cctv.aim(camera.id)!.position).toEqual(camera.position);
  });
});

it('turns the physical head to the shared direction, keeps the mount fixed, and draws the feed the same way', () => {
  const { cctv, head, mount, facing } = views();
  const camera = cameras[1];
  const limits = turnLimits(camera);
  const turn = { yaw: limits.yaw, pitch: -limits.pitch };
  cctv.sync(new Map([[camera.id, still(1, turn.yaw, turn.pitch)]]));
  // The shown camera catches up smoothly: part way after a short moment, all the way after a second.
  cctv.update(0.05);
  const partWay = facing(head(1));
  const rest = cameraDirection(camera, { yaw: 0, pitch: 0 });
  const target = cameraDirection(camera, turn);
  expect(Math.abs(partWay.x - rest.x) + Math.abs(partWay.z - rest.z)).toBeGreaterThan(0);
  expect(Math.abs(partWay.x - target.x) + Math.abs(partWay.z - target.z)).toBeGreaterThan(0.01);
  for (let i = 0; i < 30; i++) cctv.update(1 / 30);
  expectSame(facing(head(1)), target);
  expectSame(cctv.aim(camera.id)!.direction, target);
  expectSame(facing(mount(1)), rest);
  // Other cameras did not move.
  expectSame(facing(head(0)), cameraDirection(cameras[0], { yaw: 0, pitch: 0 }));
});

it("shows this player's own turning at once, a little ahead of the server, and never past the limits", () => {
  const { cctv, facing, head } = views();
  const camera = cameras[0];
  cctv.steer(camera.id, { x: -1, y: 0 });
  cctv.update(1 / 60);
  const rest = cameraDirection(camera, { yaw: 0, pitch: 0 });
  const now = facing(head(0));
  expect(Math.abs(now.x - rest.x) + Math.abs(now.z - rest.z)).toBeGreaterThan(0);
  // Holding forever with the server stuck at the limit: the shown camera stops at the limit too.
  const limit = turnLimits(camera);
  cctv.sync(new Map([[camera.id, still(1, limit.yaw, 0)]]));
  for (let i = 0; i < 120; i++) cctv.update(1 / 30);
  expectSame(cctv.aim(camera.id)!.direction, cameraDirection(camera, { yaw: limit.yaw, pitch: 0 }));
  // Letting go: it settles where the server has it.
  cctv.steer(camera.id, { x: 0, y: 0 });
  cctv.sync(new Map([[camera.id, still(1, 0.1, 0)]]));
  for (let i = 0; i < 60; i++) cctv.update(1 / 30);
  expectSame(cctv.aim(camera.id)!.direction, cameraDirection(camera, { yaw: 0.1, pitch: 0 }));
});

it('lights exactly the cameras with at least one watcher, and hides only the camera being looked through', () => {
  const { cctv, roots, lit } = views();
  const visible = (part: Part): boolean => part.visible && part.children.every(visible);
  expect(lit()).toEqual([false, false, false, false]);
  cctv.sync(new Map([['cam-lobby', still(2)], ['cam-floor2', still(1)], ['cam-corridor', still(0)]]));
  expect(lit()).toEqual([true, false, true, false]);
  cctv.sync(new Map([['cam-floor3', still(1)]]));
  expect(lit()).toEqual([false, false, false, true]);
  cctv.viewFrom('cam-corridor');
  expect(roots.map(visible)).toEqual([true, false, true, true]);
  cctv.viewFrom(undefined);
  expect(roots.every(visible)).toBe(true);
});

it('places the active status light below the housing where players can see it from the floor', () => {
  const model = createCameraModel();
  const [housing, , indicator] = model.body;
  expect(indicator.position.y).toBeLessThan(housing.position.y - 0.07);
  expect(model.light.emissiveIntensity).toBe(0);
  model.setLive(true);
  expect(model.light.emissiveIntensity).toBeGreaterThan(2);
  model.setLive(false);
  expect(model.light.emissiveIntensity).toBe(0);
});
