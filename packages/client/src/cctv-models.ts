import * as THREE from 'three';
import type { CameraAnchor, CctvMonitor } from '@hop/shared';

// Placeholder looks for CCTV hardware. Replace these two functions with final models; nothing else reads them.

// A camera body pointing along -z from the origin (the lens), with a small status light on top.
// The lens sits at the origin so the feed is drawn from exactly where the lens is.
export function createCameraModel() {
  const root = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: '#e4e2dc', roughness: 0.55 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.34), shell);
  body.position.z = 0.2;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 16),
    new THREE.MeshStandardMaterial({ color: '#121417', roughness: 0.2, metalness: 0.4 }));
  lens.rotation.x = Math.PI / 2;
  lens.position.z = 0.03;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.22), shell);
  arm.position.set(0, 0.07, 0.42);
  // Off: a dull dark red. On: a small glowing red dot, like a real recording light.
  const light = new THREE.MeshStandardMaterial({ color: '#3a0d0d', emissive: '#000000', roughness: 0.4 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), light);
  led.position.set(0.05, 0.075, 0.06);
  root.add(body, lens, arm, led);
  return {
    root,
    // Meshes that would sit in front of the feed if drawn from the lens. Hidden while viewing this camera.
    body: [body, lens, arm, led],
    setLive(live: boolean) {
      light.color.set(live ? '#ff2a1f' : '#3a0d0d');
      light.emissive.set(live ? '#ff1a10' : '#000000');
      light.emissiveIntensity = live ? 1.6 : 0;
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
export function createCctvViews(scene: THREE.Scene, cameras: readonly CameraAnchor[], monitors: readonly CctvMonitor[]) {
  const views = new Map<string, ReturnType<typeof createCameraModel>>();
  for (const anchor of cameras) {
    const model = createCameraModel();
    model.root.position.set(anchor.position.x, anchor.position.y, anchor.position.z);
    // Object3D.lookAt points +z at the target; the lens faces -z, so look away from the target.
    const { x, y, z } = anchor.position;
    model.root.lookAt(2 * x - anchor.lookAt.x, 2 * y - anchor.lookAt.y, 2 * z - anchor.lookAt.z);
    scene.add(model.root);
    views.set(anchor.id, model);
  }
  for (const monitor of monitors) {
    const { root } = createMonitorModel();
    root.position.set(monitor.position.x, monitor.position.y, monitor.position.z);
    root.rotation.y = Math.atan2(monitor.facing.x, monitor.facing.z);
    scene.add(root);
  }
  let hidden = '';
  return {
    // Turns each camera's red light on while at least one player watches it.
    sync(watchers: ReadonlyMap<string, number>) {
      for (const [id, model] of views) model.setLive((watchers.get(id) ?? 0) > 0);
    },
    // Hides the body of the camera being looked through, so it does not block its own feed.
    viewFrom(id?: string) {
      if (hidden === (id ?? '')) return;
      for (const mesh of views.get(hidden)?.body ?? []) mesh.visible = true;
      hidden = id ?? '';
      for (const mesh of views.get(hidden)?.body ?? []) mesh.visible = false;
    },
  };
}
