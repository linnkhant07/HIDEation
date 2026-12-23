import * as THREE from 'three';
import { LOCKER_DOOR_THICKNESS } from '@hop/shared';

// The front of a locker door, facing +z, with its hinges on the left. Tall lockers are classic steel: raised edges, air
// vents, a metal number plate and a latch set into the door. Small ones are plain: a black strip along the top, a small
// black number plate, a long bar handle and a round lock.
export type LockerModel = Readonly<{
  // The painted parts. Vertex colors only lighten or darken the door's own color.
  paint: THREE.BufferGeometry;
  // Handle, plate, lock and hinges, in their own colors.
  fittings: THREE.BufferGeometry;
  number: Readonly<{ x: number; y: number; z: number; width: number; ink: string }>;
}>;

const STEEL = '#c3c9ce';
const STEEL_DARK = '#7d858b';
const PLATE = '#dfe4e8';
const BLACK = '#17191b';
// How much brighter or darker than the door its edges and slots are.
const LIT = 1.4;
const SHADED = 0.3;
const SLOT = 0.05;

// Gathers boxes and discs into one mesh. Each stands `depth` out from `from`, measured from the door's front.
function builder() {
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const add = (shape: THREE.BufferGeometry, x: number, y: number, z: number, shade: THREE.Color) => {
    const flat = shape.toNonIndexed().translate(x, y, z);
    position.push(...flat.attributes.position.array);
    normal.push(...flat.attributes.normal.array);
    for (let i = 0; i < flat.attributes.position.count; i++) color.push(shade.r, shade.g, shade.b);
    shape.dispose();
    flat.dispose();
  };
  const shadeOf = (shade: string | number) => typeof shade === 'number' ? new THREE.Color(shade, shade, shade) : new THREE.Color(shade);
  const front = LOCKER_DOOR_THICKNESS / 2;
  return {
    box(x: number, y: number, w: number, h: number, depth: number, shade: string | number, from = 0) {
      add(new THREE.BoxGeometry(w, h, depth), x, y, front + from + depth / 2, shadeOf(shade));
    },
    disc(x: number, y: number, radius: number, depth: number, shade: string | number, from = 0) {
      add(new THREE.CylinderGeometry(radius, radius, depth, 12).rotateX(Math.PI / 2), x, y, front + from + depth / 2, shadeOf(shade));
    },
    build() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      return geometry;
    },
  };
}

export function createLockerModel(width: number, height: number): LockerModel {
  const paint = builder();
  const fittings = builder();
  const [right, top] = [width / 2, height / 2];
  const front = LOCKER_DOOR_THICKNESS / 2;
  paint.box(0, 0, width, height, LOCKER_DOOR_THICKNESS, 1, -LOCKER_DOOR_THICKNESS);

  if (height > 1) {
    const [inset, edge, raised] = [0.012, 0.014, 0.01];
    const [w, h] = [width - inset * 2, height - inset * 2];
    paint.box(0, (h - edge) / 2, w, edge, raised, LIT);
    paint.box(0, (edge - h) / 2, w, edge, raised, SHADED);
    paint.box((edge - w) / 2, 0, edge, h - edge * 2, raised, LIT);
    paint.box((w - edge) / 2, 0, edge, h - edge * 2, raised, SHADED);
    for (const vents of [top - 0.05, 0.2 - top]) for (let i = 0; i < 6; i++) {
      paint.box(0, vents - i * 0.024, width / 2, 0.009, 0.002, SLOT);
      paint.box(0, vents - i * 0.024 + 0.007, width / 2, 0.005, 0.009, LIT);
    }
    const plate = top - 0.32;
    fittings.box(0, plate, 0.225, 0.12, 0.007, STEEL_DARK);
    fittings.box(0, plate, 0.205, 0.1, 0.0015, PLATE, 0.007);
    for (const side of [-1, 1]) fittings.disc(side * 0.094, plate, 0.005, 0.003, STEEL_DARK, 0.0085);
    const latch = right - 0.075;
    fittings.box(latch, 0, 0.062, 0.24, 0.005, STEEL_DARK);
    fittings.box(latch, 0, 0.046, 0.224, 0.002, BLACK, 0.005);
    fittings.box(latch, 0.02, 0.026, 0.15, 0.024, STEEL, 0.006);
    fittings.disc(latch, -0.086, 0.009, 0.004, STEEL, 0.006);
    for (const side of [-1, 1]) fittings.box(0.006 - right, side * (top - 0.25), 0.014, 0.12, 0.014, STEEL);
    return { paint: paint.build(), fittings: fittings.build(), number: { x: 0, y: plate, z: front + 0.01, width: 0.21, ink: '#15181a' } };
  }

  paint.box(0, 0.012 - top, width, 0.006, 0.003, SHADED);
  fittings.box(0, top - 0.02, width, 0.04, 0.012, BLACK);
  fittings.box(0, top - 0.043, width, 0.006, 0.02, STEEL);
  const plate = { x: 0.115 - right, y: top - 0.115 };
  fittings.box(plate.x, plate.y, 0.17, 0.09, 0.004, BLACK);
  const [handle, middle, long] = [right - 0.05, -0.035, 0.2];
  for (const side of [-1, 1]) fittings.box(handle, middle + side * (long / 2 - 0.012), 0.016, 0.016, 0.028, STEEL_DARK);
  fittings.box(handle, middle, 0.02, long, 0.012, STEEL, 0.026);
  fittings.disc(handle - 0.06, middle - long / 2 + 0.02, 0.016, 0.01, STEEL);
  fittings.box(handle - 0.06, middle - long / 2 + 0.02, 0.004, 0.014, 0.002, BLACK, 0.01);
  return { paint: paint.build(), fittings: fittings.build(), number: { ...plate, z: front + 0.0055, width: 0.165, ink: '#ffffff' } };
}
