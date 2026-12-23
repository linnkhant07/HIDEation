import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PANEL_THICKNESS, STORAGE_ANIMATION_MS, itemType, storageItemCenter, storagePose } from '@hop/shared';
import type { StorageAimPart, StorageSpec } from '@hop/shared';
import { createItemModel } from './item-models';

export type StorageSnapshot = Readonly<{ open: boolean; item: string }>;
// What the center dot is on. `desk` is the desk a drawer belongs to, so H still hides under it.
export type StorageHit = Readonly<{ storageId: string; part: StorageAimPart; desk?: string }>;
type Tag = { storageId: string; part: StorageAimPart };

// Shut, still drawers and doors are drawn as copies in one shared mesh per storey: one draw call for all of a floor's
// drawer fronts, doors, handles and trays. Their own meshes move to this layer, which is not drawn but which the aim ray
// still tests. While one moves, stands open or is highlighted, its own meshes are drawn and its copies are not.
export const STORAGE_STILL_LAYER = 2;

// One box of a drawer or door, in the panel's own frame.
type Part = { local: THREE.Matrix4; color: number; index: number; copy?: THREE.InstancedMesh };
type View = {
  spec: StorageSpec;
  root: THREE.Group;
  // Every part merged into one mesh, drawn while it moves, stands open or is highlighted.
  mesh: THREE.Mesh;
  parts: Part[];
  // Invisible boxes the aim ray tests: the front, whatever is drawn.
  aim: THREE.Mesh;
  panel: THREE.MeshStandardMaterial;
  live: boolean;
  item?: THREE.Group;
  itemId: string;
  open: boolean;
  from: number;
  to: number;
  start: number;
};

const HIGHLIGHT = 0x3a3a2a;
const ITEM_HIGHLIGHT = 0x5a3c00;
const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const tagOf = (object: THREE.Object3D | null): Tag | undefined => {
  for (let node = object; node; node = node.parent) if (node.userData.storage) return node.userData.storage as Tag;
};

// Draws every drawer front and cabinet door, what is inside, and the invisible aim targets.
export function createStorageViews(scene: THREE.Object3D, specs: readonly StorageSpec[]) {
  const root = new THREE.Group();
  root.name = 'storage';
  scene.add(root);
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const views = new Map<string, View>();
  const targets: THREE.Object3D[] = [];
  let highlighted: StorageHit | undefined;

  for (const spec of specs) {
    const group = new THREE.Group();
    group.userData.storey = true;
    root.add(group);
    // Its own material, so it alone lights up when aimed at.
    const panel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    const parts: Part[] = [];
    const add = (color: string, x: number, y: number, z: number, w: number, h: number, d: number) => {
      parts.push({ local: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(w, h, d)), color: new THREE.Color(color).getHex(), index: -1 });
    };
    // Local frame: x across the front (to the right), z out of it, origin in the middle of the panel.
    const { width: w, height: h } = spec.panel;
    add(spec.panel.color, 0, 0, 0, w, h, PANEL_THICKNESS);
    const front = new THREE.Mesh(unit, hidden);
    front.scale.set(w, h, PANEL_THICKNESS);
    front.userData.storage = { storageId: spec.id, part: 'front' } satisfies Tag;
    if (spec.desk) front.userData.desk = spec.desk;
    group.add(front);
    targets.push(front);
    const face = PANEL_THICKNESS / 2;
    if (spec.panel.style === 'louvres') for (let y = -h / 2 + 0.12; y < h / 2 - 0.08; y += 0.13) add('#3a434c', 0, y, face + 0.004, w - 0.2, 0.035, 0.008);
    if (spec.panel.style === 'window') {
      add('#14181b', 0, 0, face + 0.003, w - 0.14, h - 0.14, 0.006);
      // The lights of what is behind it.
      add('#5fd38a', 0, h * 0.32, face + 0.008, w * 0.68, 0.04, 0.004);
      add('#5aa8e0', -w * 0.08, h * 0.01, face + 0.008, w * 0.5, 0.03, 0.004);
    }
    const handle = spec.handle;
    const out = PANEL_THICKNESS / 2 + 0.0125;
    if (spec.kind === 'drawer') {
      add(handle, 0, h > 0.2 ? h * 0.2 : 0, out, Math.min(0.22, w * 0.5), 0.025, 0.025);
      if (h > 0.2) add('#e1dccd', 0, -h * 0.05, PANEL_THICKNESS / 2 + 0.004, 0.11, 0.05, 0.008);
      // The tray behind the front: floor, sides and back.
      const { width, height, depth } = spec.opening;
      const tray = spec.panel.color;
      const back = -PANEL_THICKNESS / 2;
      const floor = -height / 2 + 0.006;
      const wall = Math.min(height * 0.75, 0.25);
      add(tray, 0, floor, back - depth / 2, width - 0.01, 0.012, depth - 0.01);
      for (const s of [-1, 1]) add(tray, s * (width / 2 - 0.01), floor + wall / 2, back - depth / 2, 0.01, wall, depth - 0.01);
      add(tray, 0, floor + wall / 2, back - depth + 0.01, width - 0.01, wall, 0.01);
    } else {
      const tall = Math.min(0.3, h * 0.4);
      // Up on a wall, the handle is at the bottom of the door, within reach.
      const y = spec.front.y - Math.floor((spec.front.y + 0.5) / 4) * 4 > 1.5 ? -h / 2 + 0.04 + tall / 2 : 0;
      add(handle, -spec.hinge * (w / 2 - 0.05), y, out, 0.02, tall, 0.025);
    }
    // The space inside, for aiming into an open one.
    const { width, height, depth } = spec.opening;
    const space = new THREE.Mesh(unit, hidden);
    space.scale.set(width, height, depth);
    const right = { x: spec.facing.z, z: -spec.facing.x };
    space.position.set(spec.front.x - spec.facing.x * depth / 2, spec.front.y, spec.front.z - spec.facing.z * depth / 2);
    space.scale.set(Math.abs(right.x) * width + Math.abs(spec.facing.x) * depth, height, Math.abs(right.z) * width + Math.abs(spec.facing.z) * depth);
    space.userData.storage = { storageId: spec.id, part: 'inside' } satisfies Tag;
    root.add(space);
    targets.push(space);
    const mesh = new THREE.Mesh(mergeGeometries(parts.map(part => {
      const box = unit.clone().applyMatrix4(part.local);
      const color = new THREE.Color(part.color);
      box.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: box.getAttribute('position').count }, () => [color.r, color.g, color.b]).flat(), 3));
      return box;
    })), panel);
    mesh.raycast = () => {};
    group.add(mesh);
    const view: View = { spec, root: group, mesh, parts, aim: front, panel, live: true, itemId: '', open: false, from: 0, to: 0, start: -Infinity };
    pose(view, 0);
    views.set(spec.id, view);
  }

  function pose(view: View, t: number) {
    const { center, yaw } = storagePose(view.spec, t);
    view.root.position.set(center.x, center.y, center.z);
    view.root.rotation.y = yaw;
    if (view.item) {
      const type = itemType(view.itemId)!;
      const at = storageItemCenter(view.spec, type.model, t);
      view.item.position.set(at.x, at.y, at.z);
    }
  }

  // One shared mesh per storey for every part of every shut drawer and door on it.
  root.updateMatrixWorld(true);
  const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
  const still = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  const storeys = new Map<number, View[]>();
  for (const view of views.values()) {
    const storey = Math.floor((view.spec.front.y + 0.5) / 4);
    storeys.set(storey, [...storeys.get(storey) ?? [], view]);
  }
  const copies: THREE.InstancedMesh[] = [];
  for (const list of storeys.values()) {
    const count = list.reduce((sum, view) => sum + view.parts.length, 0);
    const mesh = new THREE.InstancedMesh(unit, still, count);
    mesh.userData.storey = true;
    mesh.raycast = () => {};
    root.add(mesh);
    copies.push(mesh);
    let index = 0;
    const color = new THREE.Color();
    for (const view of list) for (const part of view.parts) {
      part.copy = mesh;
      part.index = index++;
      mesh.setColorAt(part.index, color.setHex(part.color));
      mesh.setMatrixAt(part.index, NONE);
    }
  }

  // Draws one either as copies in the shared mesh (shut and still) or on its own.
  function show(view: View, live: boolean) {
    if (view.live === live) return;
    view.live = live;
    if (!live) view.root.updateMatrixWorld(true);
    view.mesh.visible = live;
    view.aim.layers.set(live ? 0 : STORAGE_STILL_LAYER);
    const world = new THREE.Matrix4();
    for (const part of view.parts) {
      part.copy?.setMatrixAt(part.index, live ? NONE : world.multiplyMatrices(view.root.matrixWorld, part.local));
      if (part.copy) part.copy.instanceMatrix.needsUpdate = true;
    }
  }
  for (const view of views.values()) show(view, false);
  for (const mesh of copies) { mesh.computeBoundingBox(); mesh.computeBoundingSphere(); }

  function placeItem(view: View, itemId: string) {
    if (view.item) {
      for (const node of view.item.children) targets.splice(targets.indexOf(node), 1);
      root.remove(view.item);
      view.item.traverse(node => { if (node instanceof THREE.Mesh) { node.geometry.dispose(); (node.material as THREE.Material).dispose(); } });
      view.item = undefined;
    }
    view.itemId = itemId;
    const type = itemType(itemId);
    if (!type) return;
    const model = createItemModel(type);
    model.traverse(node => { node.userData.storage = { storageId: view.spec.id, part: 'item' } satisfies Tag; });
    model.visible = false;
    root.add(model);
    targets.push(...model.children);
    view.item = model;
  }

  const progress = (view: View, now: number) => {
    const t = Math.min(1, Math.max(0, (now - view.start) / STORAGE_ANIMATION_MS));
    return view.from + (view.to - view.from) * ease(t);
  };
  const glow = (object: THREE.Object3D | undefined, hex: number) => object?.traverse(node => {
    if (node instanceof THREE.Mesh && node.material instanceof THREE.MeshStandardMaterial) node.material.emissive.setHex(hex);
  });

  return {
    targets,
    // Applies server state. Only the ones whose state changed start moving; on joining, open ones show open at once.
    sync(states: ReadonlyMap<string, StorageSnapshot>, now: number, instant = false) {
      for (const [id, state] of states) {
        const view = views.get(id);
        if (!view) continue;
        if (state.item !== view.itemId) placeItem(view, state.item);
        if (state.open !== view.open) {
          view.from = instant ? (state.open ? 1 : 0) : progress(view, now);
          view.to = state.open ? 1 : 0;
          view.start = instant ? -Infinity : now;
          view.open = state.open;
        }
      }
    },
    update(now: number) {
      for (const view of views.values()) {
        const moving = now - view.start < STORAGE_ANIMATION_MS;
        const t = progress(view, now);
        if (moving || view.live) pose(view, t);
        if (view.item) {
          view.item.visible = t > 0;
          if (!moving && t > 0) pose(view, t);
        }
        show(view, t > 0 || moving || highlighted?.storageId === view.spec.id);
      }
    },
    moving(id: string, now: number) {
      const view = views.get(id);
      return !!view && now - view.start < STORAGE_ANIMATION_MS;
    },
    // Picks the drawer or door from raycast hits sorted nearest first. Anything else in front blocks it; the inside of a
    // shut one, and its hidden item, are looked past.
    resolve(hits: readonly THREE.Intersection[]): StorageHit | undefined {
      let inside: Tag | undefined;
      for (const hit of hits) {
        const found = tagOf(hit.object);
        if (!found) break;
        const view = views.get(found.storageId);
        const open = view?.open ?? false;
        if (found.part === 'inside') {
          if (open) inside ??= found;
          continue;
        }
        if (found.part === 'item' && !open) continue;
        return { storageId: found.storageId, part: found.part, desk: view?.spec.desk };
      }
      return inside && { storageId: inside.storageId, part: 'inside', desk: views.get(inside.storageId)?.spec.desk };
    },
    // Whether a raycast hit is one of these (so the aim looks past a shut one's inside and items).
    owns: (object: THREE.Object3D) => !!tagOf(object),
    highlight(hit?: StorageHit) {
      if (highlighted?.storageId === hit?.storageId && highlighted?.part === hit?.part) return;
      if (highlighted) {
        const view = views.get(highlighted.storageId);
        view?.panel.emissive.setHex(0);
        glow(view?.item, 0);
      }
      highlighted = hit && { ...hit };
      if (!hit) return;
      const view = views.get(hit.storageId);
      if (!view) return;
      show(view, true);
      if (hit.part === 'item' && view.item) glow(view.item, ITEM_HIGHLIGHT);
      else view.panel.emissive.setHex(HIGHLIGHT);
    },
    dispose() {
      scene.remove(root);
      unit.dispose();
      hidden.dispose();
      still.dispose();
      for (const view of views.values()) { view.panel.dispose(); view.mesh.geometry.dispose(); }
    },
  };
}
