import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from './images';

// ---------- Outdoors: what a rooftop sees ----------
//
// A map with `sky` is outdoors from that height up. There the view gets a sky, a city of plain tower blocks all round in
// the distance with streets between them, a light haze in place of the indoor fog, and sun shadows from the rooftop's
// own objects. All of it is hidden indoors, where nothing changes. The city is one mesh, so it costs one draw call.
//
// The street lies DROP metres below the building's ground floor, and the building's facade, with a band of windows on
// every storey, carries on down to it. Seen from the roof, the tower stands well above most of the city around it.
const DROP = 40;
const STOREY = 4;

const SKY_RADIUS = 420;
const HORIZON = new THREE.Color('#dce7ec');
const ZENITH = new THREE.Color('#5f95cf');
const BELOW = new THREE.Color('#aeb8b6');
export const OUTDOOR_FOG = new THREE.FogExp2(0xcfdde6, 0.0042);
// How far the camera sees outdoors, past the furthest towers.
export const OUTDOOR_FAR = 560;

// A box with one color on its sides and another on its top, placed with its base at `y`. A `band` has only its four
// sides: it wraps round the building, so a top or bottom would run through every room inside it.
function block(x: number, y: number, z: number, w: number, h: number, d: number, side: THREE.Color, top: THREE.Color, band = false) {
  let geometry = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y + h / 2, z);
  if (band) {
    const all = geometry;
    const keep = (name: string) => {
      const from = all.getAttribute(name);
      const kept: number[] = [];
      for (let i = 0; i < from.count; i++) if (Math.abs(all.getAttribute('normal').getY(i)) < 0.5) for (let k = 0; k < from.itemSize; k++) kept.push(from.array[i * from.itemSize + k]);
      return new THREE.Float32BufferAttribute(kept, from.itemSize);
    };
    geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, keep(name));
    all.dispose();
  }
  const normal = geometry.getAttribute('normal');
  const colors: number[] = [];
  for (let i = 0; i < normal.count; i++) {
    const color = normal.getY(i) > 0.5 ? top : side;
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

// The city round a building whose plan is `width` by `depth`, centred on the origin, `top` metres tall.
function city(width: number, depth: number, top: number) {
  const random = seeded(4242);
  const parts: THREE.BufferGeometry[] = [];
  const tones = ['#9aa3ab', '#b7b2a6', '#8b939c', '#c9c3b6', '#7f8a96', '#a8b4bd', '#c4b8a3', '#6f7a86'].map(hex => new THREE.Color(hex));
  const clear = (x: number, z: number, size: number) => Math.abs(x) < width / 2 + 26 + size && Math.abs(z) < depth / 2 + 26 + size;
  // Streets: a ring road round the block, then a grid out to the haze.
  const road = new THREE.Color('#4b5054');
  const pavement = new THREE.Color('#8d918c');
  const street = -DROP;
  for (let k = -8; k <= 8; k++) {
    const at = k * 48;
    parts.push(block(at, street, 0, 12, 0.04, 900, road, road), block(0, street, at, 900, 0.04, 12, road, road));
  }
  parts.push(block(0, street, 0, width + 30, 0.03, depth + 30, pavement, pavement));
  // The building's own facade, from the street up to its roof, just outside its outer walls, with windows on every storey.
  const [wide, deep] = [width + 1.24, depth + 1.24];
  const facade = new THREE.Color('#8a8f98');
  const glass = new THREE.Color('#4f6b80');
  parts.push(block(0, street, 0, wide - 0.02, DROP - 0.6, deep - 0.02, facade, facade));
  for (let y = street + 1; y < top - 2; y += STOREY) {
    parts.push(block(0, y, 0, wide + 0.04, 1.6, deep - 1.2, glass, glass, true), block(0, y, 0, wide - 1.2, 1.6, deep + 0.04, glass, glass, true));
  }
  // Towers on the blocks between the streets: low near the building, taller and denser further out.
  for (let gx = -8; gx < 8; gx++) for (let gz = -8; gz < 8; gz++) {
    const [cx, cz] = [gx * 48 + 24, gz * 48 + 24];
    const far = Math.hypot(cx, cz);
    if (far > 380) continue;
    for (let i = 0; i < 4; i++) {
      const [x, z] = [cx + (i % 2 ? 9 : -9) + (random() - 0.5) * 4, cz + (i < 2 ? 9 : -9) + (random() - 0.5) * 4];
      const size = 10 + random() * 6;
      if (clear(x, z, size / 2)) continue;
      if (far < 120 && random() < 0.35) continue;
      // Most stop well below the roof; a few further out rise past it.
      const tall = far < 110 ? 8 + random() * 20 : far < 200 ? 14 + random() * 36 : 20 + random() * (random() < 0.15 ? 90 : 50);
      const side = tones[Math.floor(random() * tones.length)];
      const roof = side.clone().multiplyScalar(0.78);
      const length = size * (0.8 + random() * 0.4);
      parts.push(block(x, street, z, size, tall, length, side, roof));
      // Some towers have a smaller block on top, or a band of darker glass round the middle.
      if (tall > 30 && random() < 0.5) parts.push(block(x, street + tall, z, size * 0.55, 3 + random() * 8, size * 0.55, side.clone().multiplyScalar(0.9), roof));
      if (random() < 0.6) parts.push(block(x, street + tall * 0.35, z, size + 0.06, tall * 0.3, length + 0.06, new THREE.Color('#5d7486'), roof));
    }
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

function sky() {
  const geometry = new THREE.SphereGeometry(SKY_RADIUS, 32, 16);
  const at = geometry.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < at.count; i++) {
    const up = at.getY(i) / SKY_RADIUS;
    const color = up >= 0 ? HORIZON.clone().lerp(ZENITH, Math.pow(up, 0.6)) : HORIZON.clone().lerp(BELOW, Math.min(1, -up * 6));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  return dome;
}

export function createOutdoors(scene: THREE.Scene, width: number, depth: number, top: number) {
  const dome = sky();
  const town = city(width, depth, top);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2).translate(0, -DROP - 0.02, 0),
    new THREE.MeshLambertMaterial({ color: '#6c7669' }));
  const group = new THREE.Group();
  group.add(dome, town, ground);
  group.visible = false;
  scene.add(group);
  return {
    // Shows the outdoors or hides it, and keeps the sky round the camera.
    update(open: boolean, eye: THREE.Vector3) {
      group.visible = open;
      if (open) dome.position.copy(eye);
    },
  };
}
