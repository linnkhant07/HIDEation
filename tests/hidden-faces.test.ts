import { describe, expect, it } from 'vitest';
import { TOWER_MAP } from '@hop/shared';
import type { Box } from '@hop/shared';
import { hiddenFaces } from '../packages/client/src/hidden-faces.js';

const box = (id: string, center: [number, number, number], size: [number, number, number], more: Partial<Box> = {}): Box => ({
  id, color: '#fff', center: { x: center[0], y: center[1], z: center[2] }, size: { x: size[0], y: size[1], z: size[2] }, ...more,
});
const [RIGHT, TOP, BOTTOM] = [1 << 0, 1 << 2, 1 << 3];
const all = () => true;

const storey = ({ center }: Box) => Math.floor((center.y + 0.5) / 4);

describe('faces that are never drawn', () => {
  const floor = box('floor', [0, -0.5, 0], [10, 1, 10]);
  const crate = box('crate', [0, 0.5, 0], [1, 1, 1]);

  it('leaves out only a face that one other box covers completely', () => {
    const hidden = hiddenFaces([floor, crate], all);
    expect(hidden.get(crate)).toBe(BOTTOM);
    expect(hidden.get(floor)).toBeUndefined();
    // Half covered, or a gap of 1 mm: still drawn.
    expect(hiddenFaces([crate, box('half', [1, 0.4, 0], [1, 0.8, 1])], all).get(crate)).toBeUndefined();
    expect(hiddenFaces([crate, box('off', [1.001, 0.5, 0], [1, 1, 1])], all).get(crate)).toBeUndefined();
    expect(hiddenFaces([crate, box('beside', [1, 0.5, 0], [1, 1, 1])], all).get(crate)).toBe(RIGHT);
  });

  it('draws what is behind glass, what only ends level with another box, and what another storey covers', () => {
    expect(hiddenFaces([crate, box('pane', [1, 0.5, 0], [1, 1, 1], { look: 'glass' })], all).get(crate)).toBeUndefined();
    expect(hiddenFaces([crate, box('level', [0, 0.25, 0], [2, 1.5, 2])], all).get(crate)! & TOP).toBe(0);
    expect(hiddenFaces([floor, crate], () => false).get(crate)).toBeUndefined();
  });

  it('keeps a face that only a box without a shadow covers, so shadows stay whole', () => {
    const mat = box('mat', [0, -0.5, 0], [10, 1, 10], { shade: false });
    expect(hiddenFaces([mat, crate], all).get(crate)).toBeUndefined();
  });

  it('spares the Office Building thousands of faces', () => {
    const boxes = [...TOWER_MAP.solids, ...TOWER_MAP.decor ?? []];
    const start = performance.now();
    const hidden = hiddenFaces(boxes, (cover, item) => storey(cover) === storey(item));
    const faces = [...hidden.values()].reduce((sum, mask) => sum + mask.toString(2).replaceAll('0', '').length, 0);
    console.log(`${faces} of ${boxes.length * 6} faces hidden in ${Math.round(performance.now() - start)} ms`);
    expect(faces).toBeGreaterThan(boxes.length);
  });
});
