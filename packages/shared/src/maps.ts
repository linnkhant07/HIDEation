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
  const ids = [...map.solids, ...map.interactions, ...stations, ...cameras, ...monitors, ...barriers, ...lockers, ...doors].map(({ id }) => id);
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
