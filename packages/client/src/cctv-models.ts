import * as THREE from 'three';
import { CCTV_TURN_SPEED, cameraDirection, turnCamera } from '@hop/shared';
import type { CameraAnchor, CameraTurn, CctvMonitor, TurnInput, Vec3 } from '@hop/shared';

// Placeholder looks for CCTV hardware. Replace these two functions with final models; nothing else reads them.

// A camera pointing along -z from the origin (the lens), with a status light under the lens. The head (lens, body,
// light) turns; the mount arm behind it stays fixed to the wall. The lens sits at the origin, so the feed is drawn
// from exactly where the lens is.
export function createCameraModel() {
  const root = new THREE.Group();
  const head = new THREE.Group();
  const mount = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: '#e4e2dc', roughness: 0.55 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.34), shell);
  body.position.z = 0.2;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 16),
    new THREE.MeshStandardMaterial({ color: '#121417', roughness: 0.2, metalness: 0.4 }));
  lens.rotation.x = Math.PI / 2;
  lens.position.z = 0.03;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.22), shell);
  arm.position.set(0, 0.07, 0.42);
  // The housing would obscure a top light from a player's eye level.
  const light = new THREE.MeshStandardMaterial({ color: '#3a0d0d', emissive: '#000000', emissiveIntensity: 0, roughness: 0.4 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 8), light);
  led.position.set(0, -0.085, 0.065);
  head.add(body, lens, led);
  mount.add(arm);
  root.add(mount, head);
  return {
    root,
    head,
    mount,
    light,
    // Meshes that would sit in front of the feed if drawn from the lens. Hidden while viewing this camera.
    body: [body, lens, led, arm],
    setLive(live: boolean) {
      light.color.set(live ? '#ff5741' : '#3a0d0d');
      light.emissive.set(live ? '#ff1a10' : '#000000');
      light.emissiveIntensity = live ? 2.8 : 0;
    },
  };
}

// A monitor on a short stand, its screen facing +z, centered on the origin.
export function createMonitorModel() {
  const root = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.56, 0.06),
    new THREE.MeshStandardMaterial({ color: '#1d2024', roughness: 0.6 }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.48),
    new THREE.MeshStandardMaterial({ color: '#0b1a14', emissive: '#1e5a3c', emissiveIntensity: 0.55 }));
  screen.position.z = 0.031;
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.08),
    new THREE.MeshStandardMaterial({ color: '#2a2d31' }));
  stand.position.y = -0.4 + 0.16 - 0.02;
  stand.position.z = -0.06;
  root.add(frame, screen, stand);
  return { root };
}

// Places every camera and monitor in the scene and keeps each camera's light in step with its watcher count.
// One camera's synced state: viewers (its light) and how far it is turned from its resting aim.
export type CctvCameraState = { watchers: number } & CameraTurn;

// How far ahead of the server a viewer's own held keys are shown, in seconds, so turning starts at once.
const LEAD_SECONDS = 0.12;
// How fast a shown camera may catch up with where it should be, as a multiple of its turning speed.
const CATCH_UP = 2;

// Places every camera and monitor in the scene. Keeps each camera's light in step with its viewers, and turns each
// camera's head to the shared direction. The feed is drawn along that same direction, so model and feed always match.
export function createCctvViews(scene: THREE.Scene, cameras: readonly CameraAnchor[], monitors: readonly CctvMonitor[]) {
  const views = new Map<string, ReturnType<typeof createCameraModel>>();
  const anchors = new Map(cameras.map(anchor => [anchor.id, anchor]));
  const synced = new Map<string, CameraTurn>();
  const shown = new Map<string, CameraTurn>();
  for (const anchor of cameras) {
    const model = createCameraModel();
    const { x, y, z } = anchor.position;
    model.root.position.set(x, y, z);
    model.root.userData.reach = 40;
    // Object3D.lookAt points +z at the target; the lens faces -z, so look away from the target.
    model.mount.lookAt(2 * x - anchor.lookAt.x, 2 * y - anchor.lookAt.y, 2 * z - anchor.lookAt.z);
    scene.add(model.root);
    views.set(anchor.id, model);
    synced.set(anchor.id, { yaw: 0, pitch: 0 });
    shown.set(anchor.id, { yaw: 0, pitch: 0 });
    point(anchor.id);
  }
  for (const monitor of monitors) {
    const { root } = createMonitorModel();
    root.position.set(monitor.position.x, monitor.position.y, monitor.position.z);
    root.rotation.y = Math.atan2(monitor.facing.x, monitor.facing.z);
    scene.add(root);
  }
  let hidden = '';
  let steering: { cameraId: string; input: TurnInput } | undefined;

  // Turns a camera's head to where it is shown pointing.
  function point(id: string) {
    const model = views.get(id)!;
    model.root.updateMatrixWorld();
    const { x, y, z } = model.root.position;
    const direction = cameraDirection(anchors.get(id)!, shown.get(id)!);
    model.head.lookAt(x - direction.x, y - direction.y, z - direction.z);
  }

  return {
    // Turns each camera's red light on while at least one player watches it, and records its shared direction.
    sync(states: ReadonlyMap<string, CctvCameraState>) {
      for (const [id, model] of views) {
        const state = states.get(id);
        model.setLive((state?.watchers ?? 0) > 0);
        if (state) synced.set(id, { yaw: state.yaw, pitch: state.pitch });
      }
    },
    // The turn keys this player holds for the camera they watch, shown before the server confirms them.
    steer(cameraId?: string, input?: TurnInput) {
      steering = cameraId && input && (input.x || input.y) ? { cameraId, input } : undefined;
    },
    // Moves every shown camera toward its shared direction (or just ahead of it, for this player's own turning).
    update(dt: number) {
      for (const [id, anchor] of anchors) {
        const base = synced.get(id)!;
        const goal = steering?.cameraId === id ? turnCamera(anchor, base, steering.input, LEAD_SECONDS) : base;
        const now = shown.get(id)!;
        const step = CCTV_TURN_SPEED * CATCH_UP * Math.PI / 180 * dt;
        const toward = (from: number, to: number) => from + Math.max(-step, Math.min(step, to - from));
        const next = { yaw: toward(now.yaw, goal.yaw), pitch: toward(now.pitch, goal.pitch) };
        if (next.yaw === now.yaw && next.pitch === now.pitch) continue;
        shown.set(id, next);
        point(id);
      }
    },
    // Where to draw a camera's feed from: its lens, along the direction its head points.
    aim(id: string): { position: Vec3; direction: Vec3 } | undefined {
      const anchor = anchors.get(id);
      return anchor && { position: anchor.position, direction: cameraDirection(anchor, shown.get(id)!) };
    },
    // Hides the camera being looked through, so it does not block its own feed.
    viewFrom(id?: string) {
      if (hidden === (id ?? '')) return;
      for (const mesh of views.get(hidden)?.body ?? []) mesh.visible = true;
      hidden = id ?? '';
      for (const mesh of views.get(hidden)?.body ?? []) mesh.visible = false;
    },
  };
}
