import { expect, it } from 'vitest';
import { CCTV_PROMPT, cameraNumber, readCctvRequest, stepCamera, watcherCounts } from '@hop/shared';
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
  const inbox = new Map<string, CctvStatus[]>();
  const cctv = new CctvSystem(state, CAMERAS, [MONITOR], {
    access: id => access.get(id) ?? 'ok',
    atMonitor: id => near.has(id),
    send: (id, status) => inbox.set(id, [...(inbox.get(id) ?? []), status]),
  });
  const lights = () => CAMERAS.map(camera => state.cctv.get(camera.id)!.watchers);
  const last = (id: string) => inbox.get(id)?.at(-1);
  const open = (id: string) => cctv.request(id, { kind: 'open', monitorId: MONITOR.id });
  const select = (id: string, n: number) => cctv.request(id, { kind: 'select', cameraId: `cam-${n}` });
  return { state, cctv, access, near, lights, last, open, select };
}

it('uses the agreed prompt, numbers cameras and wraps switching at both ends', () => {
  expect(CCTV_PROMPT).toBe('Press E / Right Click to Access CCTV');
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

it('opens only at the monitor and with access, never twice, and ignores switching while closed', () => {
  const t = rig();
  t.near.delete('a');
  expect(t.open('a')).toBe(false);
  expect(t.last('a')).toEqual({ open: false, reason: 'denied' });
  t.near.add('a');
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
