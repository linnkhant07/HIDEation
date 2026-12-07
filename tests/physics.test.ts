import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_MAP, IDLE, MAX_PLAYERS, validateMap } from '@hop/shared';
import { initializePhysics, LobbyPhysics } from '@hop/shared/physics';
import { TEST_MAP, WALL } from './test-map.js';

beforeAll(initializePhysics);

describe('map contract and movement', () => {
  it('accepts the current default and rejects duplicate IDs and unsafe spawn points', () => {
    expect(validateMap(DEFAULT_MAP)).toEqual([]);
    const broken = { ...TEST_MAP, solids: [...TEST_MAP.solids, WALL], spawns: [WALL.center] };
    expect(validateMap(broken)).toEqual(expect.arrayContaining([
      expect.stringContaining('unique'), expect.stringContaining('intersects'),
      `Provide at least ${MAX_PLAYERS} finite spawn points.`,
    ]));
  });

  it('applies gravity, separates walk/sprint/sneak, and normalizes diagonal movement', () => {
    const world = new LobbyPhysics(TEST_MAP);
    try {
      const actor = world.addCharacter({ ...TEST_MAP.spawns[0], y: 2 });
      for (let tick = 0; tick < 30; tick++) world.move(actor, IDLE);
      expect(actor.pose.grounded).toBe(true);
      expect(actor.pose.position.y).toBeCloseTo(0, 1);
      const start = actor.pose;
      const walk = world.move(actor, { ...IDLE, z: -1 });
      world.reset(actor, start);
      const sneak = world.move(actor, { ...IDLE, z: -1, sneak: true, sprint: true });
      world.reset(actor, start);
      const sprint = world.move(actor, { ...IDLE, z: -1, sprint: true });
      world.reset(actor, start);
      const diagonal = world.move(actor, { ...IDLE, x: 1, z: -1 });
      expect(sprint.position.z).toBeLessThan(walk.position.z);
      expect(sneak.position.z).toBeGreaterThan(walk.position.z);
      expect(Math.hypot(diagonal.position.x - start.position.x, diagonal.position.z - start.position.z))
        .toBeCloseTo(start.position.z - walk.position.z, 4);
    } finally {
      world.dispose();
    }
  });

  it('climbs a low step and stops at a tall obstacle', () => {
    const step = { ...WALL, center: { x: 4, y: 0.1, z: 2 }, size: { x: 2, y: 0.2, z: 3 } };
    const world = new LobbyPhysics({ ...TEST_MAP, solids: [...TEST_MAP.solids, step] });
    try {
      const climber = world.addCharacter(TEST_MAP.spawns[4]);
      const walker = world.addCharacter(TEST_MAP.spawns[0]);
      for (let tick = 0; tick < 32; tick++) world.move(climber, { ...IDLE, z: -1 });
      expect(climber.pose.grounded).toBe(true);
      expect(climber.pose.position.y).toBeCloseTo(step.size.y, 1);
      for (let tick = 0; tick < 90; tick++) world.move(walker, { ...IDLE, z: -1 });
      const wallFace = WALL.center.z + WALL.size.z / 2;
      expect(walker.pose.position.z).toBeGreaterThan(wallFace);
      expect(walker.pose.position.z).toBeLessThan(wallFace + 0.5);
    } finally {
      world.dispose();
    }
  });
});
