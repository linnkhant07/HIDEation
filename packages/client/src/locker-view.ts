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

type View = {
  spec: LockerSpec;
  pivot: THREE.Group;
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
  label?: (text: string, width: number) => THREE.Object3D) {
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
    if (label) {
      const sign = label(spec.tag, Math.min(0.6, spec.door.width * 0.75));
      sign.position.set(0, spec.door.height > 1 ? spec.door.height / 2 - 0.3 : 0, spec.facing * (LOCKER_DOOR_THICKNESS / 2 + 0.002));
      if (spec.facing < 0) sign.rotation.y = Math.PI;
      sign.raycast = () => {};
      panel.add(sign);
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

    views.set(spec.id, { spec, pivot, door, itemId: '', open: false, from: 0, to: 0, start: -Infinity });
  }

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
      if (hit.part === 'door' || (hit.part === 'opening' && !view?.item)) view?.door.emissive.setHex(HIGHLIGHT);
      else setEmissive(view?.item, ITEM_HIGHLIGHT);
    },
    dispose() {
      scene.remove(root);
      release(root);
      hidden.dispose();
    },
  };
}
