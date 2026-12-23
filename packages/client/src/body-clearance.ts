import * as THREE from 'three';
import type { Box } from '@hop/shared';
import type { Avatar } from './avatar';

// Keeps the drawn character out of walls, doors and lockers. Hats, hair and swinging hands reach further than the round
// shape the game moves players by, so a character standing close to something is drawn a little further back from it.
// Only the drawing moves: where a player is, and what can be tagged, stay the same.

// The furthest the drawn body moves back.
export const MOST_BACK = 0.35;
// How close to a player something must be to matter, and how often the things near a player are looked up again.
const NEAR = 1.2;
const LOOK_AGAIN = { moved: 0.2, frames: 12 };

type Obstacle = { box: THREE.Box3; toWorld?: THREE.Matrix4; toLocal?: THREE.Matrix4 };

// The furthest points of a shape every way: what can stick out of the body it belongs to.
const WAYS = [-1, 0, 1].flatMap(x => [-1, 0, 1].flatMap(y => [-1, 0, 1].map(z => new THREE.Vector3(x, y, z)))).filter(way => way.lengthSq());
const ends = new WeakMap<THREE.BufferGeometry, readonly THREE.Vector3[]>();
function endsOf(geometry: THREE.BufferGeometry) {
  let found = ends.get(geometry);
  if (!found) {
    const position = geometry.attributes.position;
    const [best, at] = [WAYS.map(() => -Infinity), WAYS.map(() => 0)];
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i);
      WAYS.forEach((way, k) => {
        const reach = way.dot(point);
        if (reach > best[k]) [best[k], at[k]] = [reach, i];
      });
    }
    ends.set(geometry, found = [...new Set(at)].map(i => new THREE.Vector3().fromBufferAttribute(position, i)));
  }
  return found;
}

export function createBodyClearance(solids: readonly Box[], doors: () => readonly THREE.Mesh[]) {
  const walls: readonly Obstacle[] = solids.map(({ center, size }) => ({ box: new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(center.x, center.y, center.z), new THREE.Vector3(size.x, size.y, size.z)) }));
  const known = new WeakMap<Avatar, { at: THREE.Vector3; age: number; walls: readonly Obstacle[]; doors: readonly THREE.Mesh[] }>();
  const [point, middle, way, shift, place] = Array.from({ length: 5 }, () => new THREE.Vector3());
  const reach = new THREE.Box3();

  function around(avatar: Avatar): readonly Obstacle[] {
    const { position } = avatar.root;
    let near = known.get(avatar);
    if (!near || near.age++ > LOOK_AGAIN.frames || near.at.distanceTo(position) > LOOK_AGAIN.moved) {
      reach.min.set(position.x - NEAR, position.y + 0.05, position.z - NEAR);
      reach.max.set(position.x + NEAR, position.y + 2.4, position.z + NEAR);
      near = {
        at: position.clone(), age: 0, walls: walls.filter(({ box }) => box.intersectsBox(reach)),
        // A door's middle can be as far from its edge as half its width.
        doors: doors().filter(door => { const at = door.getWorldPosition(place); return Math.hypot(at.x - position.x, at.z - position.z) < NEAR + 1 && Math.abs(at.y - position.y) < 2.5; }),
      };
      known.set(avatar, near);
    }
    return [...near.walls, ...near.doors.map(door => {
      if (!door.geometry.boundingBox) door.geometry.computeBoundingBox();
      return { box: door.geometry.boundingBox!, toWorld: door.matrixWorld, toLocal: door.matrixWorld.clone().invert() };
    })];
  }

  // Sets where the figure is drawn from its player's place, once it is posed. `blend` eases it there.
  return function keepClear(avatar: Avatar, blend: number) {
    const { root, figure } = avatar;
    const before = figure.position.clone();
    figure.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    shift.set(0, 0, 0);
    const obstacles = around(avatar);
    if (obstacles.length) figure.traverseVisible(node => {
      if (!(node instanceof THREE.Mesh)) return;
      for (const end of endsOf(node.geometry)) {
        place.copy(end).applyMatrix4(node.matrixWorld);
        for (const { box, toWorld, toLocal } of obstacles) {
          point.copy(place);
          middle.set(root.position.x, place.y, root.position.z);
          if (toLocal) {
            point.applyMatrix4(toLocal);
            middle.applyMatrix4(toLocal);
          }
          if (point.y <= box.min.y || point.y >= box.max.y) continue;
          // Back out the way the player stands, by the shorter side if there are two. A door is thinner than a head, so what
          // has come out behind it counts too.
          let least = Infinity;
          for (const [axis, across] of [['x', 'z'], ['z', 'x']] as const) {
            if (point[across] <= box.min[across] || point[across] >= box.max[across]) continue;
            const side = middle[axis] > box.max[axis] ? 1 : middle[axis] < box.min[axis] ? -1 : 0;
            const deep = side > 0 ? box.max[axis] - point[axis] : point[axis] - box.min[axis];
            if (!side || deep <= 0 || deep >= least) continue;
            least = deep;
            way.set(0, 0, 0)[axis] = side;
          }
          if (least === Infinity) continue;
          if (toWorld) way.transformDirection(toWorld);
          const more = least - shift.dot(way);
          if (more > 0) shift.addScaledVector(way, more);
        }
      }
    });
    shift.setY(0).clampLength(0, MOST_BACK);
    // The figure turns with its player.
    shift.applyAxisAngle(THREE.Object3D.DEFAULT_UP, -root.rotation.y);
    figure.position.lerpVectors(before, shift, blend);
    figure.updateMatrixWorld(true);
  };
}
