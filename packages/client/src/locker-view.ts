import * as THREE from 'three';
import {
  LOCKER_ANIMATION_MS, LOCKER_DOOR_THICKNESS, LOCKER_OPEN_ANGLE, itemCenter, itemType, lockerHinge,
} from '@hop/shared';
import type { LockerAimPart, LockerSpec } from '@hop/shared';
import { createItemModel } from './item-models';
import { createLockerModel } from './locker-models';
import type { LockerModel } from './locker-models';

// `occupant` is the player hiding inside a large locker, or ''.
export type LockerSnapshot = Readonly<{ open: boolean; item: string; occupant?: string }>;
export type LockerHit = Readonly<{ lockerId: string; part: LockerAimPart }>;
type Tag = { lockerId: string; part: LockerAimPart };

// A shut, still locker is drawn as one copy in shared meshes for its floor and size: three draw calls (doors, fittings and
// numbers) for all of a floor's small lockers, and three for its tall ones. Its own door moves to this layer, which is not
// drawn but which the aim rays still test. While it opens, closes, stands open or is highlighted, its own door is drawn and
// its copy is not.
export const LOCKER_STILL_LAYER = 1;
// One texture holding every locker number in white, and where each one is in it (x, y, width, height).
export type LockerNumbers = Readonly<{ texture: THREE.Texture; cell: (text: string) => readonly [number, number, number, number] }>;
type Copy = { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4 };

type View = {
  spec: LockerSpec;
  pivot: THREE.Group;
  // The door, its fittings and its number.
  parts: THREE.Mesh[];
  copies: Copy[];
  live: boolean;
  door: THREE.MeshStandardMaterial;
  item?: THREE.Group;
  itemId: string;
  open: boolean;
  from: number;
  to: number;
  start: number;
};

const HIGHLIGHT = 0x3a3a2a;
const ITEM_HIGHLIGHT = 0x5a3c00;
// Ease in and out so the door starts and stops gently.
const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

function tag(object: THREE.Object3D, value: Tag) {
  object.traverse(node => { node.userData.locker = value; });
}
function tagOf(object: THREE.Object3D | null): Tag | undefined {
  for (let node = object; node; node = node.parent) if (node.userData.locker) return node.userData.locker as Tag;
}

function release(object: THREE.Object3D) {
  object.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
      material.dispose();
    }
  });
}

// Draws every locker door, its contents and invisible aim targets. Each locker animates on its own.
export function createLockerViews(scene: THREE.Object3D, lockers: readonly LockerSpec[],
  numbers?: LockerNumbers) {
  const root = new THREE.Group();
  root.name = 'lockers';
  scene.add(root);
  const views = new Map<string, View>();
  const targets: THREE.Object3D[] = [];
  const doors: THREE.Object3D[] = [];
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const fittings = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 });
  // One model for each size of door, and one material for each color of number.
  const models = new Map<string, LockerModel>();
  const sizeOf = ({ door }: LockerSpec) => `${door.width.toFixed(3)}x${door.height.toFixed(3)}`;
  const modelOf = (spec: LockerSpec) => {
    const size = sizeOf(spec);
    if (!models.has(size)) models.set(size, createLockerModel(spec.door.width, spec.door.height));
    return models.get(size)!;
  };
  const inks = new Map<string, THREE.MeshBasicMaterial>();
  const inkOf = (color: string, shared: boolean) => {
    const key = `${color} ${shared}`;
    if (!inks.has(key)) {
      const ink = new THREE.MeshBasicMaterial({ color, map: numbers?.texture ?? null, transparent: true });
      // In a shared mesh, each copy shows its own part of the texture.
      if (shared) {
        ink.onBeforeCompile = shader => {
          shader.vertexShader = 'attribute vec4 cell;\n' + shader.vertexShader.replace('#include <uv_vertex>',
            '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = cell.xy + vMapUv * cell.zw;\n#endif');
        };
        ink.customProgramCacheKey = () => 'locker-number';
      }
      inks.set(key, ink);
    }
    return inks.get(key)!;
  };
  let highlighted: Tag | undefined;

  for (const spec of lockers) {
    const hinge = lockerHinge(spec);
    const pivot = new THREE.Group();
    pivot.position.set(hinge.x, hinge.y, hinge.z);
    pivot.userData.storey = true;
    const model = modelOf(spec);
    const door = new THREE.MeshStandardMaterial({ color: spec.door.color, vertexColors: true, roughness: 0.6, metalness: 0.15 });
    const panel = new THREE.Mesh(model.paint, door);
    panel.position.set(spec.facing * spec.door.width / 2, 0, -spec.facing * LOCKER_DOOR_THICKNESS / 2);
    if (spec.facing < 0) panel.rotation.y = Math.PI;
    const parts: THREE.Mesh[] = [panel, new THREE.Mesh(model.fittings, fittings)];
    if (numbers) {
      const { x, y, z, width, ink } = model.number;
      const plane = new THREE.PlaneGeometry(width, width / 2);
      const [u, v, w, h] = numbers.cell(spec.tag);
      const uv = plane.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u + uv.getX(i) * w, v + uv.getY(i) * h);
      const sign = new THREE.Mesh(plane, inkOf(ink, false));
      sign.position.set(x, y, z);
      sign.userData.reach = 14;
      parts.push(sign);
    }
    for (const part of parts.slice(1)) {
      part.raycast = () => {};
      panel.add(part);
    }
    pivot.add(panel);
    tag(panel, { lockerId: spec.id, part: 'door' });
    root.add(pivot);
    targets.push(panel);
    doors.push(panel);

    const { width, height, depth } = spec.opening;
    const opening = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), hidden);
    opening.position.set(spec.front.x, spec.front.y, spec.front.z - spec.facing * depth / 2);
    tag(opening, { lockerId: spec.id, part: 'opening' });
    root.add(opening);
    targets.push(opening);

    views.set(spec.id, { spec, pivot, parts, copies: [], live: true, door, itemId: '', open: false, from: 0, to: 0, start: -Infinity });
  }

  // The shared meshes, one set for each floor and size of door, placed where every shut door and its number are.
  root.updateMatrixWorld(true);
  const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
  const still = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, metalness: 0.15 });
  const groups = new Map<string, View[]>();
  for (const view of views.values()) {
    const key = `${Math.floor((view.spec.front.y + 0.5) / 4)} ${sizeOf(view.spec)}`;
    const group = groups.get(key);
    if (group) group.push(view); else groups.set(key, [view]);
  }
  const shared = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, list: readonly View[], part: number) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    mesh.name = name;
    mesh.userData.storey = true;
    mesh.userData.copies = list.map(view => view.spec.id);
    mesh.raycast = () => {};
    list.forEach((view, index) => {
      view.copies.push({ mesh, index, matrix: view.parts[part].matrixWorld.clone() });
      mesh.setMatrixAt(index, NONE);
    });
    root.add(mesh);
    return mesh;
  };
  for (const list of groups.values()) {
    const model = modelOf(list[0].spec);
    const doorCopies = shared('locker-doors', model.paint, still, list, 0);
    list.forEach((view, index) => doorCopies.setColorAt(index, new THREE.Color(view.spec.door.color)));
    shared('locker-fittings', model.fittings, fittings, list, 1);
    if (!numbers) continue;
    const plane = new THREE.PlaneGeometry(model.number.width, model.number.width / 2);
    plane.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(view => [...numbers.cell(view.spec.tag)])), 4));
    shared('locker-numbers', plane, inkOf(model.number.ink, true), list, 2);
  }

  // Draws a locker either as its copy in the shared mesh or, while it moves, stands open or is highlighted, on its own.
  function show(view: View, live: boolean) {
    if (view.live === live || !view.copies.length) return;
    view.live = live;
    for (const part of view.parts) part.layers.set(live ? 0 : LOCKER_STILL_LAYER);
    for (const { mesh, index, matrix } of view.copies) {
      mesh.setMatrixAt(index, live ? NONE : matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  for (const view of views.values()) show(view, false);
  for (const { mesh } of [...views.values()].flatMap(view => view.copies)) { mesh.computeBoundingBox(); mesh.computeBoundingSphere(); }

  function placeItem(view: View, itemId: string) {
    if (view.item) {
      for (const part of view.item.children) targets.splice(targets.indexOf(part), 1);
      root.remove(view.item);
      release(view.item);
      view.item = undefined;
    }
    view.itemId = itemId;
    const type = itemType(itemId);
    if (!type) return;
    const model = createItemModel(type);
    const center = itemCenter(view.spec, type.model);
    model.position.set(center.x, center.y, center.z);
    tag(model, { lockerId: view.spec.id, part: 'item' });
    root.add(model);
    targets.push(...model.children);
    view.item = model;
  }

  function angle(view: View, now: number) {
    const t = Math.min(1, Math.max(0, (now - view.start) / LOCKER_ANIMATION_MS));
    return view.from + (view.to - view.from) * ease(t);
  }

  function setEmissive(object: THREE.Object3D | undefined, hex: number) {
    object?.traverse(node => {
      if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) node.material.emissive.setHex(hex);
    });
  }

  return {
    targets,
    // Door panels, which also stop the center dot.
    doors,
    // Applies server state. Only lockers whose state changed start animating.
    sync(states: ReadonlyMap<string, LockerSnapshot>, now: number) {
      for (const [id, state] of states) {
        const view = views.get(id);
        if (!view) continue;
        if (state.item !== view.itemId) placeItem(view, state.item);
        if (state.open !== view.open) {
          view.from = angle(view, now);
          view.to = state.open ? LOCKER_OPEN_ANGLE : 0;
          view.start = now;
          view.open = state.open;
        }
      }
    },
    update(now: number) {
      for (const view of views.values()) {
        const turned = angle(view, now);
        view.pivot.rotation.y = -turned;
        // Nobody can see into a shut locker.
        if (view.item) view.item.visible = turned > 0;
        show(view, turned > 0 || now - view.start < LOCKER_ANIMATION_MS || highlighted?.lockerId === view.spec.id);
      }
    },
    moving(id: string, now: number) {
      const view = views.get(id);
      return !!view && now - view.start < LOCKER_ANIMATION_MS;
    },
    // Picks the locker part from raycast hits sorted nearest first. Anything that is not a locker blocks the view.
    resolve(hits: readonly THREE.Intersection[]): LockerHit | undefined {
      let inside: Tag | undefined;
      for (const hit of hits) {
        const found = tagOf(hit.object);
        if (!found) break;
        const open = views.get(found.lockerId)?.open ?? false;
        if (found.part === 'opening') {
          if (open) inside ??= found;
          continue;
        }
        if (found.part === 'item' && !open) continue;
        return { lockerId: found.lockerId, part: found.part };
      }
      return inside && { lockerId: inside.lockerId, part: 'opening' };
    },
    highlight(hit?: LockerHit) {
      if (highlighted?.lockerId === hit?.lockerId && highlighted?.part === hit?.part) return;
      if (highlighted) {
        const view = views.get(highlighted.lockerId);
        view?.door.emissive.setHex(0);
        setEmissive(view?.item, 0);
      }
      highlighted = hit && { ...hit };
      if (!hit) return;
      const view = views.get(hit.lockerId);
      if (view) show(view, true);
      if (hit.part === 'door' || (hit.part === 'opening' && !view?.item)) view?.door.emissive.setHex(HIGHLIGHT);
      else setEmissive(view?.item, ITEM_HIGHLIGHT);
    },
    dispose() {
      scene.remove(root);
      release(root);
      hidden.dispose();
      numbers?.texture.dispose();
    },
  };
}
