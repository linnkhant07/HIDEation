import { beforeAll, describe, expect, it } from 'vitest';
import { IDLE, MOCK_PLAYERS, PRACTICE_MAP, validateMap } from '@hop/shared';
import { initializePhysics, LobbyPhysics } from '@hop/shared/physics';

beforeAll(initializePhysics);

describe('shared practice map and movement', () => {
  it('provides six safe spawn points and stable IDs for map authors', () => {
    expect(validateMap(PRACTICE_MAP)).toEqual([]);
    expect(MOCK_PLAYERS).toHaveLength(6);
    const floor = PRACTICE_MAP.solids[0];
    const broken = { ...PRACTICE_MAP, solids: [...PRACTICE_MAP.solids, floor], spawns: [floor.center] };
    expect(validateMap(broken)).toEqual(expect.arrayContaining([
      expect.stringContaining('unique'), expect.stringContaining('intersects'),
      'Provide at least 6 finite spawn points.',
    ]));
  });

  it('applies gravity, separates walk/sprint/sneak, and normalizes diagonal movement', () => {
    const world = new LobbyPhysics(PRACTICE_MAP);
    try {
      const spawn = { x: 1, y: 2, z: 9 };
      const actor = world.addCharacter(spawn);
      for (let tick = 0; tick < 30; tick++) world.move(actor, IDLE);
      expect(actor.pose.grounded).toBe(true);
      expect(actor.pose.position.y).toBeCloseTo(0.018, 1);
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

  it('climbs the fixture stairs and keeps a capsule out of a wall', () => {
    const world = new LobbyPhysics(PRACTICE_MAP);
    try {
      const stairs = world.addCharacter(PRACTICE_MAP.spawns[5]);
      const obstacle = world.addCharacter(PRACTICE_MAP.spawns[0]);
      for (let tick = 0; tick < 65; tick++) {
        world.move(stairs, { ...IDLE, z: -1 });
        world.move(obstacle, { ...IDLE, z: -1 });
      }
      expect(stairs.pose.position.y).toBeGreaterThan(1.35);
      expect(stairs.pose.position.z).toBeLessThan(-1);
      expect(obstacle.pose.position.z).toBeGreaterThan(-0.34);
      expect(obstacle.pose.position.z).toBeLessThan(-0.22);
    } finally {
      world.dispose();
    }
  });
});
