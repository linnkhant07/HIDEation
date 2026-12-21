import * as THREE from 'three';
import {
  LOCKER_ANIMATION_MS, LOCKER_DOOR_THICKNESS, LOCKER_OPEN_ANGLE, itemCenter, itemType, lockerHinge,
} from '@hop/shared';
import type { LockerAimPart, LockerSpec } from '@hop/shared';
import { createItemModel } from './item-models';

// `occupant` is the player hiding inside a large locker, or ''.
export type LockerSnapshot = Readonly<{ open: boolean; item: string; occupant?: string }>;
export type LockerHit = Readonly<{ lockerId: string; part: LockerAimPart }>;
type Tag = { lockerId: string; part: LockerAimPart };

// A shut, still locker is drawn as one copy in a shared mesh for its floor: two draw calls for all of a floor's locker
// doors and numbers. Its own door and number move to this layer, which is not drawn but which the aim rays still test.
// While it opens, closes, stands open or is highlighted, its own door is drawn and its copy is not.
export const LOCKER_STILL_LAYER = 1;
// Numbers for the shared meshes: one texture holding every number, and where each one is in it (x, y, width, height).
export type LockerNumbers = Readonly<{ texture: THREE.Texture; cell: (text: string) => readonly [number, number, number, number] }>;
type Copy = { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4 };

type View = {
  spec: LockerSpec;
  pivot: THREE.Group;
  parts: THREE.Object3D[];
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
  label?: (text: string, width: number) => THREE.Object3D, numbers?: LockerNumbers) {
  const root = new THREE.Group();
  root.name = 'lockers';
  scene.add(root);
  const views = new Map<string, View>();
  const targets: THREE.Object3D[] = [];
  const doors: THREE.Object3D[] = [];
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  let highlighted: Tag | undefined;

  for (const spec of lockers) {
    const hinge = lockerHinge(spec);
    const pivot = new THREE.Group();
    pivot.position.set(hinge.x, hinge.y, hinge.z);
    pivot.userData.storey = true;
    const door = new THREE.MeshStandardMaterial({ color: spec.door.color, roughness: 0.6, metalness: 0.15 });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(spec.door.width, spec.door.height, LOCKER_DOOR_THICKNESS), door);
    panel.position.set(spec.facing * spec.door.width / 2, 0, -spec.facing * LOCKER_DOOR_THICKNESS / 2);
    const parts: THREE.Object3D[] = [panel];
    if (label) {
      const sign = label(spec.tag, Math.min(0.6, spec.door.width * 0.75));
      sign.position.set(0, spec.door.height > 1 ? spec.door.height / 2 - 0.3 : 0, spec.facing * (LOCKER_DOOR_THICKNESS / 2 + 0.002));
      if (spec.facing < 0) sign.rotation.y = Math.PI;
      sign.raycast = () => {};
      panel.add(sign);
      parts.push(sign);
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

  // The shared meshes, one pair for each floor, placed where every shut door and its number are.
  root.updateMatrixWorld(true);
  const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const still = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.15 });
  const plate = new THREE.MeshBasicMaterial({ map: numbers?.texture ?? null, transparent: true });
  // Each number shows its own part of the shared texture.
  plate.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec4 cell;\n' + shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = cell.xy + vMapUv * cell.zw;\n#endif');
  };
  const floors = new Map<number, View[]>();
  for (const view of views.values()) {
    const storey = Math.floor((view.spec.front.y + 0.5) / 4);
    floors.set(storey, [...floors.get(storey) ?? [], view]);
  }
  const shared = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.userData.storey = true;
    mesh.raycast = () => {};
    root.add(mesh);
    return mesh;
  };
  for (const list of floors.values()) {
    const doorCopies = shared(box, still, list.length);
    const signs = list.filter(view => view.parts[1]);
    const cells = new THREE.InstancedBufferAttribute(new Float32Array(signs.length * 4), 4);
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.setAttribute('cell', cells);
    const numberCopies = numbers && signs.length ? shared(geometry, plate, signs.length) : undefined;
    list.forEach((view, index) => {
      const [panel, sign] = view.parts as [THREE.Mesh, THREE.Mesh | undefined];
      const size = (panel.geometry as THREE.BoxGeometry).parameters;
      const matrix = panel.matrixWorld.clone().multiply(new THREE.Matrix4().makeScale(size.width, size.height, size.depth));
      doorCopies.setColorAt(index, new THREE.Color(view.spec.door.color));
      view.copies.push({ mesh: doorCopies, index, matrix });
      if (numberCopies && sign) {
        const at = signs.indexOf(view);
        const flat = (sign.geometry as THREE.PlaneGeometry).parameters;
        view.copies.push({ mesh: numberCopies, index: at, matrix: sign.matrixWorld.clone().multiply(new THREE.Matrix4().makeScale(flat.width, flat.height, 1)) });
        cells.setXYZW(at, ...numbers!.cell(view.spec.tag));
      }
    });
    for (const mesh of [doorCopies, numberCopies]) if (mesh) for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, NONE);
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
