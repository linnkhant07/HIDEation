import type { Box } from '@hop/shared';

// The faces of a box, in the order THREE.BoxGeometry builds them: +x, -x, +y, -y, +z, -z.
export const BOX_FACES = 6;
const CELL = 2;
// Rounding in the maps' coordinates, not a gap anyone could see into.
const EPS = 1e-4;

// Which faces of each box can never be seen, because one other box covers them completely: the back of a drawer front
// against its cabinet, the underside of a desk leg on the floor. The bit for face n is 1 << n.
//
// `shownWith(cover, box)` says whether `cover` is always drawn when `box` is. Only then does it count, so hiding a storey
// never opens a hole in another one.
export function hiddenFaces(boxes: readonly Box[], shownWith: (cover: Box, box: Box) => boolean): Map<Box, number> {
  const cells = new Map<number, Box[]>();
  // One number for each cell: maps are well under 2 km across.
  const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
  const low = (box: Box, axis: 'x' | 'y' | 'z') => box.center[axis] - box.size[axis] / 2;
  const high = (box: Box, axis: 'x' | 'y' | 'z') => box.center[axis] + box.size[axis] / 2;
  // Glass is seen through, so it covers nothing; a pane or lamp is drawn apart from the rest.
  for (const box of boxes) {
    if (box.look) continue;
    const range = (axis: 'x' | 'y' | 'z') => [Math.floor((low(box, axis) - 0.01) / CELL), Math.floor((high(box, axis) + 0.01) / CELL)];
    const [[x0, x1], [y0, y1], [z0, z1]] = [range('x'), range('y'), range('z')];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const cell = cells.get(key(x, y, z));
      if (cell) cell.push(box);
      else cells.set(key(x, y, z), [box]);
    }
  }
  const hidden = new Map<Box, number>();
  for (const box of boxes) {
    if (box.look) continue;
    let mask = 0;
    for (let face = 0; face < BOX_FACES; face++) {
      const axis = (['x', 'y', 'z'] as const)[face >> 1];
      const sign = face % 2 ? -1 : 1;
      const at = box.center[axis] + sign * box.size[axis] / 2;
      const across = (['x', 'y', 'z'] as const).filter(other => other !== axis);
      const middle = { ...box.center, [axis]: at };
      const covered = cells.get(key(Math.floor(middle.x / CELL), Math.floor(middle.y / CELL), Math.floor(middle.z / CELL)))?.some(other => {
        if (other === box || (other.shade === false && box.shade !== false)) return false;
        const near = sign > 0 ? low(other, axis) : -high(other, axis);
        const far = sign > 0 ? high(other, axis) : -low(other, axis);
        // The other box starts at or before this face and carries on past it.
        if (near > sign * at + EPS || far < sign * at + 2 * EPS) return false;
        if (!across.every(side => low(other, side) <= low(box, side) + EPS && high(other, side) >= high(box, side) - EPS)) return false;
        return shownWith(other, box);
      });
      if (covered) mask |= 1 << face;
    }
    if (mask) hidden.set(box, mask);
  }
  return hidden;
}
