import { expect, it } from 'vitest';
import { OFFICE_MAP } from '@hop/shared';
import { createCctvViews } from '../packages/client/src/cctv-models.js';

type Part = { visible: boolean; material: { emissive: { getHex: () => number }; emissiveIntensity: number } };
type Root = { children: Part[]; updateMatrixWorld: () => void; matrixWorld: { elements: number[] }; position: { x: number; y: number; z: number } };

const cameras = OFFICE_MAP.depth!.cameras;
const monitors = OFFICE_MAP.depth!.monitors!;

function views() {
  const added: Root[] = [];
  const scene = { add: (root: Root) => added.push(root) };
  const cctv = createCctvViews(scene as unknown as Parameters<typeof createCctvViews>[0], cameras, monitors);
  // One root per camera (in map order), then one per monitor. A camera's light is its fourth part.
  const roots = added.slice(0, cameras.length);
  const lit = () => roots.map(({ children: [, , , light] }) =>
    light.material.emissive.getHex() !== 0 && light.material.emissiveIntensity > 0);
  return { cctv, roots, lit, added };
}

it('places a camera model at each anchor, lens pointing at its target, plus one monitor', () => {
  const { roots, added } = views();
  expect(added).toHaveLength(cameras.length + monitors.length);
  cameras.forEach((camera, index) => {
    const root = roots[index];
    expect(root.position).toMatchObject(camera.position);
    root.updateMatrixWorld();
    const [, , , , , , , , zx, zy, zz] = root.matrixWorld.elements;
    const aim = { x: camera.lookAt.x - camera.position.x, y: camera.lookAt.y - camera.position.y, z: camera.lookAt.z - camera.position.z };
    const length = Math.hypot(aim.x, aim.y, aim.z);
    // The lens looks along the model's -z axis.
    expect(-zx).toBeCloseTo(aim.x / length, 5);
    expect(-zy).toBeCloseTo(aim.y / length, 5);
    expect(-zz).toBeCloseTo(aim.z / length, 5);
  });
});

it('lights exactly the cameras with at least one watcher, and hides only the camera being looked through', () => {
  const { cctv, roots, lit } = views();
  expect(lit()).toEqual([false, false, false, false]);
  cctv.sync(new Map([['cam-lobby', 2], ['cam-floor2', 1], ['cam-corridor', 0]]));
  expect(lit()).toEqual([true, false, true, false]);
  cctv.sync(new Map([['cam-floor3', 1]]));
  expect(lit()).toEqual([false, false, false, true]);
  cctv.viewFrom('cam-corridor');
  expect(roots.map(root => root.children.every(part => part.visible))).toEqual([true, false, true, true]);
  cctv.viewFrom(undefined);
  expect(roots.every(root => root.children.every(part => part.visible))).toBe(true);
});
