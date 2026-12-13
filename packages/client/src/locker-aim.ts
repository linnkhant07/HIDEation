import * as THREE from 'three';
import type { MapDefinition, Vec3 } from '@hop/shared';
import { createLockerViews } from './locker-view';
import type { LockerHit, LockerSnapshot } from './locker-view';

type Views = ReturnType<typeof createLockerViews>;
const AIM_RANGE = 12;

// Finds the locker part along a ray. Walls, shelves and any other solid in `blockers` stop the ray.
export function createLockerAim(views: Views, blockers: readonly THREE.Object3D[]) {
  const ray = new THREE.Raycaster();
  const center = new THREE.Vector2(0, 0);
  const cast = (): LockerHit | undefined => {
    ray.far = AIM_RANGE;
    return views.resolve(ray.intersectObjects([...blockers, ...views.targets], false));
  };
  return {
    // The locker under the center of the screen.
    fromCamera(camera: THREE.Camera) {
      ray.setFromCamera(center, camera);
      return cast();
    },
    fromPoints(eye: Vec3, target: Vec3) {
      const origin = new THREE.Vector3(eye.x, eye.y, eye.z);
      ray.set(origin, new THREE.Vector3(target.x, target.y, target.z).sub(origin).normalize());
      return cast();
    },
  };
}

// A renderer-free copy of a map's aim targets, for automated tests of targeting.
export function createAimWorld(map: MapDefinition) {
  const scene = new THREE.Scene();
  const blockers = map.solids.map(({ center, size }) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z));
    mesh.position.set(center.x, center.y, center.z);
    scene.add(mesh);
    return mesh;
  });
  const views = createLockerViews(scene, map.lockers ?? []);
  const aim = createLockerAim(views, blockers);
  return {
    sync(states: ReadonlyMap<string, LockerSnapshot>) {
      views.sync(states, 0);
      views.update(1e9);
      scene.updateMatrixWorld(true);
    },
    aim: (eye: Vec3, target: Vec3) => aim.fromPoints(eye, target),
  };
}
