import { describe, expect, it } from 'vitest';
import {
  CCTV_PAN, CCTV_PROMPT, CCTV_TILT, CCTV_TURN_SPEED, cameraDirection, cameraNumber, combineTurns, readCctvRequest,
  stepCamera, turnCamera, turnLimits, watcherCounts,
} from '@hop/shared';
import type { CameraAnchor, CctvMonitor, CctvStatus } from '@hop/shared';
import { PracticeState } from '@hop/shared/state';
import { CctvSystem } from '../packages/server/src/cctv.js';
import type { CctvAccess } from '../packages/server/src/cctv.js';

const at = (x: number) => ({ x, y: 3, z: 0 });
const CAMERAS: CameraAnchor[] = [1, 2, 3, 4].map(n => ({ id: `cam-${n}`, label: `Area ${n}`, position: at(n), lookAt: at(n + 10) }));
const MONITOR: CctvMonitor = { id: 'monitor', label: 'Monitor', position: { x: 0, y: 1.15, z: 0 }, facing: { x: 0, z: 1 } };

function rig() {
  const state = new PracticeState();
  const access = new Map<string, CctvAccess>();
  const near = new Set(['a', 'b', 'c', 'd']);
  const facing = new Set(['a', 'b', 'c', 'd']);
  const inbox = new Map<string, CctvStatus[]>();
  const cctv = new CctvSystem(state, CAMERAS, [MONITOR], {
    access: id => access.get(id) ?? 'ok',
    atMonitor: id => near.has(id),
    facing: id => facing.has(id),
    send: (id, status) => inbox.set(id, [...(inbox.get(id) ?? []), status]),
  });
  const lights = () => CAMERAS.map(camera => state.cctv.get(camera.id)!.watchers);
  const last = (id: string) => inbox.get(id)?.at(-1);
  const open = (id: string) => cctv.request(id, { kind: 'open', monitorId: MONITOR.id });
  const select = (id: string, n: number) => cctv.request(id, { kind: 'select', cameraId: `cam-${n}` });
  return { state, cctv, access, near, facing, lights, last, open, select };
}

it('uses the agreed prompt, numbers cameras and wraps switching at both ends', () => {
  expect(CCTV_PROMPT).toBe('Access CCTV');
  expect(cameraNumber(0)).toBe('Camera 01');
  expect(stepCamera(CAMERAS, 'cam-1', 1)?.id).toBe('cam-2');
  expect(stepCamera(CAMERAS, 'cam-4', 1)?.id).toBe('cam-1');
  expect(stepCamera(CAMERAS, 'cam-1', -1)?.id).toBe('cam-4');
  expect(watcherCounts(['x', 'y', 'z'], ['x', 'z', 'x', 'unknown'])).toEqual(new Map([['x', 2], ['y', 0], ['z', 1]]));
  for (const bad of [null, {}, { kind: 'open' }, { kind: 'select', cameraId: 5 }, { kind: 'open', monitorId: 'x'.repeat(65) }]) {
    expect(readCctvRequest(bad)).toBeUndefined();
  }
});

it('starts with every light off and lights only the cameras currently watched', () => {
  const t = rig();
  expect(t.lights()).toEqual([0, 0, 0, 0]);
  expect(t.open('a')).toBe(true);
  expect(t.last('a')).toEqual({ open: true, monitorId: 'monitor', cameraId: 'cam-1' });
  expect(t.lights()).toEqual([1, 0, 0, 0]);
  // A switches 1 -> 2 -> 3: only the current camera is lit.
  t.select('a', 2);
  expect(t.lights()).toEqual([0, 1, 0, 0]);
  t.select('a', 3);
  expect(t.lights()).toEqual([0, 0, 1, 0]);
  // Exiting turns it off.
  expect(t.cctv.request('a', { kind: 'close' })).toBe(true);
  expect(t.last('a')).toEqual({ open: false, reason: 'closed' });
  expect(t.lights()).toEqual([0, 0, 0, 0]);
});

it('tracks every player separately: different cameras, shared cameras, and the last viewer turning a light off', () => {
  const t = rig();
  for (const id of ['a', 'b', 'c']) t.open(id);
  t.select('b', 3);
  t.select('c', 2);
  // A watches 1, B watches 3, C watches 2; nobody watches 4.
  expect(t.lights()).toEqual([1, 1, 1, 0]);
  expect([t.cctv.cameraOf('a'), t.cctv.cameraOf('b'), t.cctv.cameraOf('c')]).toEqual(['cam-1', 'cam-3', 'cam-2']);
  // B joins A on camera 1: camera 1 stays lit with two viewers, camera 3 goes dark.
  t.select('b', 1);
  expect(t.lights()).toEqual([2, 1, 0, 0]);
  // One viewer leaves camera 1: it stays on for the other.
  t.select('a', 4);
  expect(t.lights()).toEqual([1, 1, 0, 1]);
  // B disconnects: camera 1 goes off.
  t.cctv.leave('b');
  expect(t.lights()).toEqual([0, 1, 0, 1]);
  // A's switching never changed C's camera.
  expect(t.cctv.cameraOf('c')).toBe('cam-2');
});

it('clears a session whenever the player loses access, is moved, walks off or a round resets', () => {
  const t = rig();
  for (const id of ['a', 'b', 'c', 'd']) t.open(id);
  t.select('b', 2);
  t.select('c', 3);
  t.select('d', 4);
  expect(t.lights()).toEqual([1, 1, 1, 1]);
  // A blackout (or any loss of access) closes the session on the next tick.
  t.access.set('a', 'blackout');
  t.access.set('b', 'denied');
  t.cctv.tick();
  expect(t.last('a')).toEqual({ open: false, reason: 'blackout' });
  expect(t.last('b')).toEqual({ open: false, reason: 'lost-access' });
  expect(t.lights()).toEqual([0, 0, 1, 1]);
  // No longer at the monitor.
  t.near.delete('c');
  t.cctv.tick();
  expect(t.last('c')).toEqual({ open: false, reason: 'lost-access' });
  // Moved by the game (captured, rescued, respawned).
  t.cctv.moved('d');
  expect(t.last('d')).toEqual({ open: false, reason: 'lost-access' });
  expect(t.lights()).toEqual([0, 0, 0, 0]);
  // A new round ends everyone's session.
  t.access.clear();
  t.near.add('c');
  for (const id of ['a', 'b']) t.open(id);
  t.cctv.reset();
  expect(t.lights()).toEqual([0, 0, 0, 0]);
  expect(t.cctv.watching('a')).toBe(false);
});

it('opens only at the monitor, facing it, and with access, never twice, and ignores switching while closed', () => {
  const t = rig();
  t.near.delete('a');
  expect(t.open('a')).toBe(false);
  expect(t.last('a')).toEqual({ open: false, reason: 'denied' });
  t.near.add('a');
  // At the monitor but turned away from it: refused too.
  t.facing.delete('a');
  expect(t.open('a')).toBe(false);
  expect(t.last('a')).toEqual({ open: false, reason: 'denied' });
  t.facing.add('a');
  t.access.set('a', 'blackout');
  expect(t.open('a')).toBe(false);
  expect(t.last('a')).toEqual({ open: false, reason: 'blackout' });
  t.access.delete('a');
  expect(t.cctv.request('a', { kind: 'open', monitorId: 'elsewhere' })).toBe(false);
  expect(t.select('a', 2)).toBe(false);
  expect(t.cctv.request('a', { kind: 'close' })).toBe(false);
  expect(t.lights()).toEqual([0, 0, 0, 0]);
  expect(t.open('a')).toBe(true);
  t.select('a', 3);
  // Opening again while watching keeps the same session and tells the client so.
  expect(t.open('a')).toBe(false);
  expect(t.last('a')).toEqual({ open: true, monitorId: 'monitor', cameraId: 'cam-3' });
  t.select('a', 1);
  expect(t.cctv.request('a', { kind: 'select', cameraId: 'missing' })).toBe(false);
  expect(t.lights()).toEqual([1, 0, 0, 0]);
});

describe('turning cameras', () => {
  const DEG = Math.PI / 180;
  const aim = (t: ReturnType<typeof rig>, n: number) => {
    const { yaw, pitch } = t.state.cctv.get(`cam-${n}`)!;
    return { yaw: yaw / DEG, pitch: pitch / DEG };
  };
  const ticks = (t: ReturnType<typeof rig>, count: number) => { for (let i = 0; i < count; i++) t.cctv.tick(); };
  const turn = (t: ReturnType<typeof rig>, id: string, x: -1 | 0 | 1, y: -1 | 0 | 1) =>
    t.cctv.request(id, { kind: 'turn', x, y });

  it('reads only whole-step turn requests and keeps turns within the limits at a steady speed', () => {
    expect(readCctvRequest({ kind: 'turn', x: 1, y: -1 })).toEqual({ kind: 'turn', x: 1, y: -1 });
    for (const bad of [{ kind: 'turn', x: 2, y: 0 }, { kind: 'turn', x: 0.5, y: 0 }, { kind: 'turn', x: '1', y: 0 },
      { kind: 'turn', x: 1 }, { kind: 'turn', x: Number.NaN, y: 0 }, { kind: 'turn', x: 1e9, y: -1e9 }]) {
      expect(readCctvRequest(bad)).toBeUndefined();
    }
    const camera = CAMERAS[0];
    expect(turnLimits(camera)).toEqual({ yaw: CCTV_PAN * DEG, pitch: CCTV_TILT * DEG });
    expect(turnLimits({ ...camera, pan: 40, tilt: 10 })).toEqual({ yaw: 40 * DEG, pitch: 10 * DEG });
    // One second of holding right and up: 30 degrees right (negative yaw) and up, capped at the limits.
    const second = turnCamera(camera, { yaw: 0, pitch: 0 }, { x: 1, y: 1 }, 1);
    expect(second.yaw / DEG).toBeCloseTo(-CCTV_PAN);
    expect(second.pitch / DEG).toBeCloseTo(CCTV_TILT);
    const small = turnCamera(camera, { yaw: 0, pitch: 0 }, { x: -1, y: 0 }, 0.1);
    expect(small.yaw / DEG).toBeCloseTo(CCTV_TURN_SPEED * 0.1);
    expect(combineTurns([{ x: 1, y: 0 }, { x: 1, y: 1 }])).toEqual({ x: 1, y: 1 });
    expect(combineTurns([{ x: 1, y: 1 }, { x: -1, y: 0 }])).toEqual({ x: 0, y: 1 });
    // The direction stays a unit vector and turning left from facing +x swings toward -z.
    const rest = cameraDirection(camera, { yaw: 0, pitch: 0 });
    expect(rest.x).toBeCloseTo(1);
    const left = cameraDirection(camera, { yaw: 10 * DEG, pitch: 0 });
    expect(left.z).toBeLessThan(0);
    expect(Math.hypot(left.x, left.y, left.z)).toBeCloseTo(1);
  });

  it('turns only while a viewer holds a key, stops at the limit, and only the camera being watched', () => {
    const t = rig();
    expect(turn(t, 'a', 1, 0)).toBe(false);
    t.open('a');
    expect(turn(t, 'a', -1, 1)).toBe(true);
    ticks(t, 15);
    expect(aim(t, 1).yaw).toBeCloseTo(15, 1);
    expect(aim(t, 1).pitch).toBeCloseTo(CCTV_TILT, 1);
    ticks(t, 60);
    expect(aim(t, 1)).toEqual({ yaw: expect.closeTo(CCTV_PAN, 3), pitch: expect.closeTo(CCTV_TILT, 3) });
    turn(t, 'a', 0, 0);
    ticks(t, 30);
    expect(aim(t, 1).yaw).toBeCloseTo(CCTV_PAN, 3);
    expect([2, 3, 4].map(n => aim(t, n))).toEqual([2, 3, 4].map(() => ({ yaw: 0, pitch: 0 })));
  });

  it('shares one direction per camera: viewers add up to one speed and opposite keys cancel without jitter', () => {
    const t = rig();
    t.open('a');
    t.open('b');
    // Both on camera 1, both turning left: the same speed as one viewer, never double.
    turn(t, 'a', -1, 0);
    turn(t, 'b', -1, 0);
    ticks(t, 6);
    expect(aim(t, 1).yaw).toBeCloseTo(6, 1);
    // Opposite keys: the camera holds perfectly still.
    turn(t, 'b', 1, 0);
    const held = aim(t, 1).yaw;
    for (let i = 0; i < 10; i++) {
      t.cctv.tick();
      expect(aim(t, 1).yaw).toBe(held);
    }
    // B switches away while holding: their key stops counting for camera 1, which turns left again.
    t.select('b', 2);
    expect(t.cctv.cameraOf('b')).toBe('cam-2');
    ticks(t, 3);
    expect(aim(t, 1).yaw).toBeCloseTo(held + 3, 1);
    expect(aim(t, 2)).toEqual({ yaw: 0, pitch: 0 });
  });

  it("stops turning when the viewer exits or disconnects, leaves the camera where it is, and recentres each round", () => {
    const t = rig();
    t.open('a');
    turn(t, 'a', 1, -1);
    ticks(t, 9);
    const left = aim(t, 1);
    expect(left.yaw).toBeCloseTo(-9, 1);
    t.cctv.request('a', { kind: 'close' });
    ticks(t, 30);
    expect(aim(t, 1)).toEqual(left);
    t.open('b');
    turn(t, 'b', -1, 0);
    t.cctv.leave('b');
    ticks(t, 30);
    expect(aim(t, 1)).toEqual(left);
    // A new round (a new game) points every camera back at its resting aim.
    t.cctv.reset();
    expect(CAMERAS.map((_, i) => aim(t, i + 1))).toEqual(CAMERAS.map(() => ({ yaw: 0, pitch: 0 })));
  });
});
