import { describe, expect, it } from 'vitest';
import { MOCK_PLAYERS } from '@hop/shared';
import { PlayerTrail } from '../packages/client/src/player-trail.js';

describe('player render interpolation', () => {
  it('smooths remote steps, takes the shortest turn, and preserves the local prediction', () => {
    const [local, other] = MOCK_PLAYERS;
    const start = { ...other, yaw: Math.PI - 0.1, headYaw: 0.4, position: { x: 0, y: 0, z: 0 } };
    const target = { ...other, yaw: -Math.PI + 0.1, headYaw: -0.8, position: { x: 0.4, y: 0, z: 0 } };
    const trail = new PlayerTrail();
    trail.record(100, [local, start]);
    trail.record(150, [local, target]);
    const [self, remote] = trail.sample(215, [local, target], local.id);
    expect(self).toBe(local);
    expect(remote.position.x).toBeCloseTo(0.2);
    expect(remote.yaw).toBeCloseTo(Math.PI);
    expect(remote.headYaw).toBeCloseTo(-0.2);
  });

  it('holds motion over missing packets and snaps discontinuous positions instead of sliding through them', () => {
    const [local, other] = MOCK_PLAYERS;
    const target = { ...other, position: { ...other.position, z: other.position.z + 5 } };
    const trail = new PlayerTrail();
    trail.record(100, [local, other]);
    trail.record(150, [local, target]);
    expect(trail.sample(215, [local, target], local.id)[1]).toBe(other);
    expect(trail.sample(240, [local, target], local.id)[1]).toBe(target);
  });
});
