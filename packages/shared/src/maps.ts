import { MAX_PLAYERS } from './contracts.js';
import { OFFICE_MAP } from './office-map.js';
import type { MapDefinition, Vec3 } from './contracts.js';

export const DEFAULT_MAP = OFFICE_MAP;

export function validateMap(map: MapDefinition): string[] {
  const errors: string[] = [];
  const finite = (v: Vec3) => [v.x, v.y, v.z].every(Number.isFinite);
  const stations = map.depth?.stations ?? [];
  const cameras = map.depth?.cameras ?? [];
  const monitors = map.depth?.monitors ?? [];
  const barriers = map.barriers ?? [];
  const lockers = map.lockers ?? [];
  const doors = map.doors ?? [];
  const elevators = map.elevators ?? [];
  const desks = map.desks ?? [];
  const signs = map.signs ?? [];
  const decor = map.decor ?? [];
  const pictures = map.pictures ?? [];
  const plans = map.plans ?? [];
  const floors = [...map.floors ?? [], ...map.ceilings ?? []];
  const walls = map.walls ?? [];
  const slopes = map.slopes ?? [];
  const ids = [...map.solids, ...decor, ...signs, ...pictures, ...plans, ...floors, ...walls, ...slopes, ...map.interactions, ...stations, ...cameras, ...monitors, ...barriers, ...lockers, ...doors, ...elevators, ...desks].map(({ id }) => id);
  if (!map.id || !map.name) errors.push('Map needs a stable ID and a name.');
  if (map.spawns.length < MAX_PLAYERS || map.spawns.some(spawn => !finite(spawn))) {
    errors.push(`Provide at least ${MAX_PLAYERS} finite spawn points.`);
  }
  if (new Set(ids).size !== ids.length || ids.some(id => !id)) errors.push('Object IDs must be unique and nonempty.');
  for (const { id, center, size, color } of map.solids) {
    if (!finite(center) || !finite(size) || Math.min(size.x, size.y, size.z) <= 0 ||
        !/^#[0-9a-f]{6}$/i.test(color)) errors.push(`Invalid box: ${id}`);
    for (const spawn of map.spawns) {
      if (Math.abs(spawn.x - center.x) < size.x / 2 + 0.31 &&
          Math.abs(spawn.z - center.z) < size.z / 2 + 0.31 &&
          spawn.y < center.y + size.y / 2 && spawn.y + 1.72 > center.y - size.y / 2) {
        errors.push(`Spawn intersects box: ${id}`);
        break;
      }
    }
  }
  for (const { id, center, size, color } of decor) {
    if (!finite(center) || !finite(size) || Math.min(size.x, size.y, size.z) <= 0 || !/^#[0-9a-f]{6}$/i.test(color)) errors.push(`Invalid decor: ${id}`);
  }
  if (signs.some(sign => !sign.text || !finite(sign.position) || !(sign.width > 0 && sign.height > 0))) {
    errors.push('Signs need text, a finite position and a positive size.');
  }
  if (pictures.some(({ position, width, height, art }) => !art || !finite(position) || !(width > 0 && height > 0))) {
    errors.push('Pictures need placeholder art, a finite position and a positive size.');
  }
  if (plans.some(({ title, position, width, height, size, rooms }) => !title || !finite(position) || !(width > 0 && height > 0) || !(size.x > 0 && size.z > 0) || !rooms.length)) {
    errors.push('Floor plans need a title, a finite position, a positive size and rooms.');
  }
  if (floors.some(({ material, center, width, depth }) => !material || !finite(center) || !(width > 0 && depth > 0))) {
    errors.push('Floor and ceiling coverings need a material, a finite position and a positive size.');
  }
  if (walls.some(({ material, center, width, height, up }) => !material || !finite(center) || !Number.isFinite(up) || !(width > 0 && height > 0))) {
    errors.push('Wall finishes need a material, a finite position and a positive size.');
  }
  if (slopes.some(({ from, to, width }) => !finite(from) || !finite(to) || !(width > 0) || Math.hypot(to.x - from.x, to.z - from.z) < 0.01)) {
    errors.push('Slopes need two finite ends apart from each other and a positive width.');
  }
  if (map.interactions.some(point => !finite(point.position) || !point.label)) {
    errors.push('Interaction points need a finite position and label.');
  }
  if (stations.some(station => !finite(station.position) || !['word', 'mines'].includes(station.game))) {
    errors.push('Minigame stations need a finite position and supported game.');
  }
  if (cameras.some(camera => !finite(camera.position) || !finite(camera.lookAt) || !camera.label)) {
    errors.push('CCTV cameras need finite endpoints and a label.');
  }
  if (cameras.some(camera => camera.fov !== undefined && !(camera.fov > 10 && camera.fov < 150))) {
    errors.push('CCTV camera fields of view must be between 10 and 150 degrees.');
  }
  // Turning must never swing a camera round to face the wall it hangs on, or straight up or down.
  if (cameras.some(camera => (camera.pan !== undefined && !(camera.pan >= 0 && camera.pan <= 60)) ||
      (camera.tilt !== undefined && !(camera.tilt >= 0 && camera.tilt <= 45)))) {
    errors.push('CCTV camera turn limits must be 0-60 degrees across and 0-45 degrees up or down.');
  }
  // Elevators: a label, a real car, doors facing along z, and at least two floors listed from the bottom up.
  if (elevators.some(spec => !spec.label || !Number.isFinite(spec.x) || !Number.isFinite(spec.z) ||
      !(spec.width >= 1.6 && spec.depth >= 1.6) || ![1, -1].includes(spec.facing) || spec.floors.length < 2 ||
      spec.floors.length > 30 || spec.floors.some((floor, i) => !floor.label || !Number.isFinite(floor.y) ||
        (i > 0 && floor.y - spec.floors[i - 1].y < 3)))) {
    errors.push('Elevators need a label, a car at least 1.6 m square, doors facing along z, and 2-30 floors at least 3 m apart.');
  }
  if (monitors.some(monitor => !monitor.label || !finite(monitor.position) || !Number.isFinite(monitor.facing.x) ||
      !Number.isFinite(monitor.facing.z) || Math.abs(Math.hypot(monitor.facing.x, monitor.facing.z) - 1) > 1e-6)) {
    errors.push('CCTV monitors need a label, a finite position and a unit facing direction.');
  }
  if (lockers.some(locker => !locker.label || ![locker.front, locker.rest, locker.door.center].every(finite) ||
      [locker.opening.width, locker.opening.height, locker.opening.depth].some(size => !(size > 0)))) {
    errors.push('Lockers need a label, finite anchors and a positive opening.');
  }
  if (doors.some(door => !door.label || !door.leaves.length || !finite(door.center) ||
      door.leaves.some(leaf => !finite(leaf.hinge) || !(leaf.width > 0 && leaf.height > 0 && leaf.thickness > 0)))) {
    errors.push('Doors need a label, at least one leaf, finite hinges and a positive size.');
  }
  return errors;
}
