import * as THREE from 'three';
import {
  CAR_DOOR_HEIGHT, CAR_DOOR_WIDTH, CAR_HEIGHT, LANDING_WALL, callButtonAt, carPanelAt, carParts, elevatorDisplay, floorAt,
  landingDoors, landingWallZ,
} from '@hop/shared';
import type { ElevatorSpec, ElevatorState } from '@hop/shared';

// Placeholder looks for the elevators. Swap the materials and meshes here for final models: the game only reads the
// physics in elevators.ts and physics.ts, never these meshes.

const WALL = new THREE.MeshStandardMaterial({ color: '#9aa2ab', roughness: 0.5, metalness: 0.3 });
const FLOOR = new THREE.MeshStandardMaterial({ color: '#4a4f57', roughness: 0.8 });
const STEEL = new THREE.MeshStandardMaterial({ color: '#c9ced4', roughness: 0.25, metalness: 0.75 });

// A small screen with text drawn on a canvas. Only redraws when its text changes.
function displayScreen(width = 0.5, height = 0.16) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const context = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  let shown = '';
  return {
    mesh,
    show(text: string, alert: boolean) {
      if (text === shown) return;
      shown = text;
      context.fillStyle = '#080a0c';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = alert ? '#ff5a4a' : '#ffb347';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = `bold ${alert ? 26 : 54}px monospace`;
      context.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
      texture.needsUpdate = true;
    },
    get text() { return shown; },
  };
}

// A button that glows while its call is registered.
function callButton() {
  const material = new THREE.MeshStandardMaterial({ color: '#30343a', emissive: '#000000', roughness: 0.4 });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.03), new THREE.MeshStandardMaterial({ color: '#2a2d31' }));
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 16), material);
  button.rotation.x = Math.PI / 2;
  button.position.z = 0.02;
  const group = new THREE.Group();
  group.add(plate, button);
  return {
    group,
    setLit(lit: boolean) {
      material.emissive.set(lit ? '#ffb347' : '#000000');
      material.emissiveIntensity = lit ? 1.4 : 0;
    },
  };
}

// Everything visible about one elevator: the car (moving), its doors, each floor's landing doors, displays and
// call buttons.
function createElevatorModel(scene: THREE.Scene, spec: ElevatorSpec) {
  const car = new THREE.Group();
  // Car parts are built facing +z; mirroring z turns them round for an elevator facing -z.
  const body = new THREE.Group();
  body.scale.z = spec.facing;
  const parts = carParts(spec, 0);
  const doorMeshes: THREE.Mesh[] = [];
  // Walls and doors the third-person camera must stay in front of.
  const blockers: THREE.Mesh[] = [];
  for (const part of parts) {
    const door = part.id.endsWith('door-left') || part.id.endsWith('door-right');
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(part.size.x, part.size.y, part.size.z),
      door ? STEEL : part.id.endsWith('-floor') ? FLOOR : WALL);
    mesh.position.set(part.center.x, part.center.y, part.center.z);
    mesh.castShadow = mesh.receiveShadow = true;
    body.add(mesh);
    blockers.push(mesh);
    if (door) doorMeshes.push(mesh);
  }
  // A ceiling light so riders can see inside.
  const lamp = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4dc', emissiveIntensity: 1.2 }));
  lamp.rotation.x = Math.PI / 2;
  lamp.position.y = CAR_HEIGHT - 0.01;
  body.add(lamp);
  car.add(body);
  // Inside: a floor display above the doorway and the floor panel beside it, both facing into the car.
  const inside = displayScreen(0.4, 0.13);
  inside.mesh.position.set(0, CAR_DOOR_HEIGHT + 0.2, spec.facing * (spec.depth / 2 - 0.09));
  inside.mesh.rotation.y = spec.facing > 0 ? Math.PI : 0;
  const panelAt = carPanelAt(spec, 0);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 0.03), new THREE.MeshStandardMaterial({ color: '#2a2d31' }));
  panel.position.set(panelAt.x - spec.x, panelAt.y, panelAt.z - spec.z);
  for (let i = 0; i < spec.floors.length + 2; i++) {
    const key = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 12), STEEL);
    key.rotation.x = Math.PI / 2;
    key.position.set(0, 0.14 - i * 0.07, -spec.facing * 0.02);
    panel.add(key);
  }
  car.add(inside.mesh, panel);
  scene.add(car);

  // Outside, on every floor: landing doors, a floor display above the doorway, and this elevator's call button.
  const wallZ = landingWallZ(spec);
  const outward = spec.facing * (LANDING_WALL / 2 + 0.01);
  const landings = spec.floors.map((floor, index) => {
    const doors = landingDoors(spec, index, 0).map(part => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(part.size.x, part.size.y, part.size.z), STEEL);
      mesh.position.set(part.center.x, part.center.y, part.center.z);
      scene.add(mesh);
      blockers.push(mesh);
      return mesh;
    });
    const screen = displayScreen();
    screen.mesh.position.set(spec.x, floor.y + CAR_DOOR_HEIGHT + 0.22, wallZ + outward);
    screen.mesh.rotation.y = spec.facing > 0 ? 0 : Math.PI;
    scene.add(screen.mesh);
    const button = callButton();
    const at = callButtonAt(spec, index);
    button.group.position.set(at.x, at.y, at.z);
    button.group.rotation.y = spec.facing > 0 ? 0 : Math.PI;
    scene.add(button.group);
    return { doors, screen, button };
  });

  return {
    // Draws the car and doors where `state` has them, and the displays and buttons for what it is doing.
    show(state: ElevatorState, powered: boolean) {
      car.position.set(spec.x, state.y, spec.z);
      const slide = state.door * CAR_DOOR_WIDTH / 2;
      doorMeshes.forEach((mesh, index) => { mesh.position.x = (index ? 1 : -1) * (CAR_DOOR_WIDTH / 4 + slide); });
      const level = floorAt(spec, state);
      const text = elevatorDisplay(spec, state, powered);
      inside.show(text, !powered);
      landings.forEach(({ doors, screen, button }, floor) => {
        const open = floor === level ? state.door : 0;
        landingDoors(spec, floor, open).forEach((part, index) => doors[index].position.x = part.center.x);
        screen.show(text, !powered);
        button.setLit(powered && (state.hallCalls & (1 << floor)) !== 0);
      });
    },
    display: () => inside.text,
    blockers,
  };
}

export function createElevatorViews(scene: THREE.Scene, specs: readonly ElevatorSpec[]) {
  const models = new Map(specs.map(spec => [spec.id, createElevatorModel(scene, spec)]));
  return {
    show(states: ReadonlyMap<string, ElevatorState>, powered: ReadonlyMap<string, boolean>) {
      for (const [id, model] of models) {
        const state = states.get(id);
        if (state) model.show(state, powered.get(id) ?? true);
      }
    },
    blockers: Array.from(models.values()).flatMap(model => model.blockers),
    // What each elevator's displays read right now (for tests and diagnostics).
    displays: () => new Map(Array.from(models, ([id, model]) => [id, model.display()])),
  };
}
