import { expect, it } from 'vitest';
import { TOWER_MAP } from '@hop/shared';
import { CEILING_MATERIALS } from '../packages/client/src/ceilings.js';
import { FLOOR_MATERIALS } from '../packages/client/src/floors.js';
import { ART_NAMES } from '../packages/client/src/picture-art.js';
import { fitInside } from '../packages/client/src/pictures.js';
import { WALL_MATERIALS } from '../packages/client/src/walls.js';
import { imagesByName } from '../packages/client/src/images.js';

it('has a look for every floor, wall and ceiling material and every placeholder picture the map asks for', () => {
  expect([...new Set(TOWER_MAP.floors!.map(floor => floor.material))].filter(name => !FLOOR_MATERIALS.has(name))).toEqual([]);
  expect([...new Set(TOWER_MAP.ceilings!.map(cover => cover.material))].filter(name => !CEILING_MATERIALS.has(name))).toEqual([]);
  expect([...new Set(TOWER_MAP.walls!.map(wall => wall.material))].filter(name => !WALL_MATERIALS.has(name))).toEqual([]);
  expect([...new Set(TOWER_MAP.pictures!.map(picture => picture.art))].filter(name => !ART_NAMES.has(name))).toEqual([]);
});

it('fits an image of any shape inside its space without stretching it', () => {
  for (const shape of [0.3, 0.75, 1, 1.5, 4]) for (const [width, height] of [[2, 1.2], [0.8, 1.1]]) {
    const size = fitInside(shape, width, height);
    expect(size.width / size.height).toBeCloseTo(shape, 6);
    expect(size.width).toBeLessThanOrEqual(width + 1e-9);
    expect(size.height).toBeLessThanOrEqual(height + 1e-9);
    expect(Math.max(size.width / width, size.height / height)).toBeCloseTo(1, 6);
  }
});

it('finds an image by its file name, whatever its type', () => {
  expect([...imagesByName({ './pictures/f1-hr.jpg': '/a.jpg', './pictures/f1-staff-coffee.v2.webp': '/b.webp' })]).toEqual([['f1-hr', '/a.jpg'], ['f1-staff-coffee.v2', '/b.webp']]);
});
