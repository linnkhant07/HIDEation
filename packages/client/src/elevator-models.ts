import * as THREE from 'three';
import {
  CAR_DOOR_HEIGHT, CAR_DOOR_WIDTH, CAR_HEIGHT, LANDING_WALL, callButtonAt, carButtons, carParts, elevatorDisplay, floorAt,
  landingDoors, landingWallZ,
} from '@hop/shared';
import type { ElevatorSpec, ElevatorState } from '@hop/shared';
import { drawnTexture, seeded } from './images';

// Placeholder looks for the elevators. Swap the materials and meshes here for final models: the game only reads the
// physics in elevators.ts and physics.ts, never these meshes.

const STEEL = new THREE.MeshStandardMaterial({ color: '#c9ced4', roughness: 0.25, metalness: 0.75 });

// ---------- Inside a car ----------
// Brushed steel side walls in tall panels, a back wall with a wood dado, a steel rail and a mirror above it, a dark
// granite floor and a pale ceiling. Each is one texture over a whole wall, drawn `perMetre` pixels to the metre.
const perMetre = 220;
type Pen = CanvasRenderingContext2D;
const texture = (w: number, h: number, draw: (pen: Pen, W: number, H: number, random: () => number) => void) =>
  drawnTexture(Math.round(w * perMetre), Math.round(h * perMetre), (pen, W, H) => draw(pen, W, H, seeded(Math.round(w * 97 + h * 31))));
function brushed(pen: Pen, x: number, y: number, w: number, h: number, base: string, random: () => number) {
  pen.fillStyle = base;
  pen.fillRect(x, y, w, h);
  for (let i = 0; i < w * 1.2; i++) {
    pen.fillStyle = `rgba(${random() < 0.5 ? '255,255,255' : '0,0,0'},${0.012 + random() * 0.025})`;
    pen.fillRect(x + random() * w, y, 1, h);
  }
}
// Side walls: steel panels, with dark seams between them and a kick plate at the bottom.
const steelWall = (w: number, h: number) => texture(w, h, (pen, W, H, random) => {
  brushed(pen, 0, 0, W, H, '#b4bac1', random);
  const panels = Math.max(2, Math.round(w / 0.55));
  for (let i = 1; i < panels; i++) { pen.fillStyle = 'rgba(30,34,40,0.55)'; pen.fillRect(i * W / panels - 1, 0, 2, H); }
  brushed(pen, 0, H - 0.12 * perMetre, W, 0.12 * perMetre, '#8d949b', random);
  pen.fillStyle = 'rgba(0,0,0,0.35)';
  pen.fillRect(0, H - 0.12 * perMetre, W, 2);
});
// The back wall: wood up to the rail, a mirror above it, steel at the top.
const backWall = (w: number, h: number) => texture(w, h, (pen, W, H, random) => {
  const y = (m: number) => H - m * perMetre;
  brushed(pen, 0, 0, W, H, '#b4bac1', random);
  pen.fillStyle = '#6e4b2f';
  pen.fillRect(0, y(0.98), W, 0.98 * perMetre);
  for (let i = 0; i < W / 3; i++) {
    pen.strokeStyle = `rgba(${random() < 0.6 ? '40,24,12' : '150,110,70'},${0.15 + random() * 0.2})`;
    pen.lineWidth = 1 + random();
    pen.beginPath();
    const g = y(random() * 0.98);
    pen.moveTo(0, g);
    pen.bezierCurveTo(W * 0.3, g + (random() - 0.5) * 18, W * 0.7, g + (random() - 0.5) * 18, W, g + (random() - 0.5) * 8);
    pen.stroke();
  }
  brushed(pen, 0, H - 0.12 * perMetre, W, 0.12 * perMetre, '#8d949b', random);
  // The mirror: a cool grey-blue sheet with soft diagonal light across it, in a thin steel edge.
  const [mx, mw, top, bottom] = [0.12 * perMetre, W - 0.24 * perMetre, y(2.22), y(1.08)];
  const glass = pen.createLinearGradient(mx, top, mx + mw, bottom);
  glass.addColorStop(0, '#c9d4dc');
  glass.addColorStop(0.5, '#93a3b0');
  glass.addColorStop(1, '#b7c4ce');
  pen.fillStyle = glass;
  pen.fillRect(mx, top, mw, bottom - top);
  pen.fillStyle = 'rgba(255,255,255,0.18)';
  for (const [a, b] of [[0.18, 0.3], [0.36, 0.4], [0.62, 0.74]]) {
    pen.beginPath();
    pen.moveTo(mx + mw * a, bottom);
    pen.lineTo(mx + mw * (a + 0.12), top);
    pen.lineTo(mx + mw * (b + 0.12), top);
    pen.lineTo(mx + mw * b, bottom);
    pen.fill();
  }
  pen.strokeStyle = '#d7dce1';
  pen.lineWidth = 4;
  pen.strokeRect(mx, top, mw, bottom - top);
});
const granite = (w: number, d: number) => texture(w, d, (pen, W, H, random) => {
  pen.fillStyle = '#2f3237';
  pen.fillRect(0, 0, W, H);
  for (let i = 0; i < W * H / 14; i++) {
    pen.fillStyle = ['#4a4f56', '#1f2226', '#5d636a', '#3a3e44'][Math.floor(random() * 4)];
    pen.fillRect(random() * W, random() * H, 1 + random() * 2, 1 + random() * 2);
  }
  pen.fillStyle = 'rgba(0,0,0,0.5)';
  const tile = 0.55 * perMetre;
  for (let x = tile; x < W; x += tile) pen.fillRect(x - 1, 0, 2, H);
  for (let z = tile; z < H; z += tile) pen.fillRect(0, z - 1, W, 2);
});
// Lit from the car's own lamp, which the scene's lights do not reach: drawn evenly pale.
const CEILING = new THREE.MeshBasicMaterial({ color: '#d4d3cc' });
const TRIM = new THREE.MeshStandardMaterial({ color: '#c9ced4', roughness: 0.3, metalness: 0.7 });
// One set of looks for every car of a size.
const looks = new Map<string, { back: THREE.Material; side: THREE.Material; floor: THREE.Material }>();
function carLooks(spec: ElevatorSpec) {
  const key = `${spec.width} ${spec.depth}`;
  let found = looks.get(key);
  if (!found) {
    const look = (map: THREE.Texture, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ map, roughness, metalness });
    found = {
      back: look(backWall(spec.width, CAR_HEIGHT), 0.35, 0.25),
      side: look(steelWall(spec.depth, CAR_HEIGHT), 0.35, 0.55),
      floor: look(granite(spec.width, spec.depth), 0.55, 0.05),
    };
    looks.set(key, found);
  }
  return found;
}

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

// One round button inside a car, with its label printed on its face. It glows while its floor is chosen.
function carButton(text: string, facing: 1 | -1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#f4f1ea';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.font = `bold ${text.length > 1 ? 26 : 38}px sans-serif`;
  pen.fillText(text, 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({ color: '#3a3f46', emissive: '#000000', roughness: 0.35, metalness: 0.5 });
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.016, 20), material);
  button.rotation.x = Math.PI / 2;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.06),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }));
  // The button faces the back of the car: -z for a car facing +z.
  face.position.z = -facing * 0.0085;
  face.rotation.y = facing > 0 ? Math.PI : 0;
  const group = new THREE.Group();
  group.add(button, face);
  return {
    group,
    setLit(lit: boolean) {
      material.emissive.set(lit ? '#ffb347' : '#000000');
      material.emissiveIntensity = lit ? 1.3 : 0;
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
  // Walls and doors, which stop the center dot.
  const blockers: THREE.Mesh[] = [];
  const look = carLooks(spec);
  const material = (id: string) => id.endsWith('door-left') || id.endsWith('door-right') || /-front-|-lintel$/.test(id) ? STEEL
    : id.endsWith('-floor') ? look.floor : id.endsWith('-ceiling') ? CEILING : id.endsWith('-back') ? look.back : look.side;
  for (const part of parts) {
    const door = part.id.endsWith('door-left') || part.id.endsWith('door-right');
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(part.size.x, part.size.y, part.size.z), material(part.id));
    mesh.position.set(part.center.x, part.center.y, part.center.z);
    // No sun shadows: the cars run the height of the building, and the sun only casts shadows out on a rooftop.
    body.add(mesh);
    blockers.push(mesh);
    if (door) doorMeshes.push(mesh);
  }
  // Handrails on the back and both sides, on short posts, at hand height.
  const rail = (length: number, x: number, z: number, along: 'x' | 'z') => {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, length, 12), TRIM);
    bar.rotation[along === 'x' ? 'z' : 'x'] = Math.PI / 2;
    bar.position.set(x, 0.92, z);
    body.add(bar);
    for (const end of [-1, 1]) {
      // From the rail back to the wall behind it, 4 cm away.
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.04, 8), TRIM);
      post.rotation[along === 'x' ? 'x' : 'z'] = Math.PI / 2;
      const at = end * (length / 2 - 0.08);
      post.position.set(along === 'x' ? x + at : x + Math.sign(x) * 0.02, 0.92, along === 'x' ? z - 0.02 : z + at);
      body.add(post);
    }
  };
  // 4 cm in from the inside faces of the walls.
  const inner = { x: spec.width / 2 - 0.12, z: -spec.depth / 2 + 0.12 };
  rail(spec.width - 0.5, 0, inner.z, 'x');
  for (const side of [-1, 1]) rail(spec.depth - 0.9, side * inner.x, -0.15, 'z');
  // A ceiling light so riders can see inside.
  const lamp = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4dc', emissiveIntensity: 1.2 }));
  lamp.rotation.x = Math.PI / 2;
  lamp.position.y = CAR_HEIGHT - 0.01;
  body.add(lamp);
  car.add(body);
  // Inside: a floor display above the doorway, and the buttons beside it on a plate, all facing into the car.
  const inside = displayScreen(0.4, 0.13);
  inside.mesh.position.set(0, CAR_DOOR_HEIGHT + 0.2, spec.facing * (spec.depth / 2 - 0.09));
  inside.mesh.rotation.y = spec.facing > 0 ? Math.PI : 0;
  const layout = carButtons(spec, 0);
  const buttons = layout.map(entry => {
    const { request } = entry;
    const view = carButton(request.kind === 'select' ? spec.floors[request.floor].label : request.kind === 'open' ? '◀▶' : '▶◀',
      spec.facing);
    view.group.position.set(entry.position.x - spec.x, entry.position.y, entry.position.z - spec.z);
    car.add(view.group);
    return { request, view };
  });
  const xs = layout.map(entry => entry.position.x - spec.x);
  const ys = layout.map(entry => entry.position.y);
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(...xs) - Math.min(...xs) + 0.14, Math.max(...ys) - Math.min(...ys) + 0.16, 0.012),
    new THREE.MeshStandardMaterial({ color: '#2a2d31', roughness: 0.5, metalness: 0.4 }));
  plate.position.set((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2,
    layout[0].position.z - spec.z + spec.facing * 0.004);
  car.add(inside.mesh, plate);
  car.position.set(spec.x, spec.floors[0].y, spec.z);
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
      for (const { request, view } of buttons) {
        view.setLit(powered && request.kind === 'select' && (state.carCalls & (1 << request.floor)) !== 0);
      }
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
