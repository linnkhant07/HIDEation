import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CCTV_FOV, DEFAULT_MAP, OFFICE_MAP, ROOMS } from '@hop/shared';
import { deskHidingSpot, deskLook } from '@hop/shared';
import type { CameraAnchor, DeskSpec, ElevatorState, HuntMap, LockerSpec, MapDefinition, PlayerState, TurnInput, Vec3 } from '@hop/shared';

import { TELEPORT_DISTANCE } from './player-trail';
import { createLockerViews } from './locker-view';
import { createAim, createPlayerAim, createUseSpots, deskPartIds } from './aim';
import type { AimHit } from './aim';
import type { UseAction } from './interaction';
import { createDoorViews } from './door-view';
import { createCctvViews } from './cctv-models';
import type { CctvCameraState } from './cctv-models';
import { createElevatorViews } from './elevator-models';
import { blendPose, deskPose, firstPersonPose, lockerPose, thirdPersonPose } from './camera';
import { createAvatar, eyesOf, poseUnderDesk } from './avatar';
import type { Avatar } from './avatar';
import type { LockerHit, LockerSnapshot } from './locker-view';

const COLORS = [0xffcd61, 0x7bbda6, 0xf58b74, 0x94b9ed, 0xe3abdd, 0xcfec89];

function nameplate(name: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 68;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#142019ee';
  pen.roundRect(2, 2, 380, 64, 15);
  pen.fill();
  pen.font = '700 32px system-ui';
  pen.fillStyle = '#fff8e3';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(name, 192, 36, 352);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
  sprite.userData.nameplate = true;
  sprite.position.y = 2.12;
  sprite.scale.set(1.48, 0.26, 1);
  return sprite;
}

function release(object: THREE.Object3D) {
  object.traverse(node => {
    if (node instanceof THREE.Mesh || node instanceof THREE.Line) node.geometry.dispose();
    if (node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Sprite) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
        material.dispose();
      }
    }
  });
}

function avatar(player: PlayerState, local: boolean): Avatar {
  const actor = createAvatar(COLORS[player.slot]);
  if (!local) actor.root.add(nameplate(player.name));
  actor.root.position.set(player.position.x, player.position.y, player.position.z);
  return actor;
}

// Every solid that belongs to a desk or its chair.
function furnitureIds(map: MapDefinition) {
  const prefixes = (map.desks ?? []).map(desk => `${desk.id}-`);
  return new Set(map.solids.filter(solid => prefixes.some(prefix => solid.id.startsWith(prefix))).map(solid => solid.id));
}

const PLAYER_FOV = 58;

// A post's use point is 1 m above the floor; the post reaches from the floor to just above it.
const POST_TOP = 0.31;
const POST_HEIGHT = 1 + POST_TOP;

export function createYard(host: HTMLElement, map: MapDefinition = DEFAULT_MAP) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8f9a82);
  scene.fog = new THREE.FogExp2(0x8f9a82, 0.021);
  const camera = new THREE.PerspectiveCamera(PLAYER_FOV, 1, 0.05, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.domElement.setAttribute('aria-label', `${map.name} 3D view`);
  host.append(renderer.domElement);

  const fill = new THREE.HemisphereLight(0xfff3d6, 0x364c4a, 2.2);
  scene.add(fill);
  const sun = new THREE.DirectionalLight(0xffd7a4, 2.15);
  sun.position.set(-7, 14, 10);
  scene.add(sun);

  // Desk parts are aimed at to hide under the desk.
  const deskParts = deskPartIds(map);
  // Desks and chairs (hundreds of small boxes) are drawn as one mesh per color plus one set of edges, so they cost a
  // few draw calls. Each part keeps an invisible box of its own for aiming and the camera's wall check.
  const furniture = furnitureIds(map);
  const hidden = new THREE.MeshBasicMaterial();
  const merged = new Map<string, THREE.BufferGeometry[]>();
  const mergedEdges: THREE.BufferGeometry[] = [];
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x172b22, transparent: true, opacity: 0.32 });
  const solids = map.solids.map(({ id, center, size, color }) => {
    const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
    if (furniture.has(id)) {
      const mesh = new THREE.Mesh(geometry, hidden);
      mesh.position.set(center.x, center.y, center.z);
      mesh.visible = false;
      const desk = deskParts.get(id);
      if (desk) mesh.userData.desk = desk;
      scene.add(mesh);
      const placed = geometry.clone().translate(center.x, center.y, center.z);
      merged.set(color, [...(merged.get(color) ?? []), placed]);
      mergedEdges.push(new THREE.EdgesGeometry(placed));
      return mesh;
    }
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
    mesh.position.set(center.x, center.y, center.z);
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial.clone()));
    scene.add(mesh);
    return mesh;
  });
  for (const [color, parts] of merged) {
    scene.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ color, roughness: 0.9 })));
    for (const part of parts) part.dispose();
  }
  if (mergedEdges.length) {
    scene.add(new THREE.LineSegments(mergeGeometries(mergedEdges), edgeMaterial));
    for (const part of mergedEdges) part.dispose();
  }

  const lockers = createLockerViews(scene, map.lockers ?? [], (text, width) => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const pen = canvas.getContext('2d')!;
    pen.font = '700 40px system-ui';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineWidth = 6;
    pen.strokeStyle = '#000000';
    pen.fillStyle = '#ffffff';
    pen.strokeText(text, 64, 34, 120);
    pen.fillText(text, 64, 34, 120);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(width, width / 2),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true }));
  });
  const doors = createDoorViews(scene, map.doors ?? []);
  const cctv = createCctvViews(scene, map.depth?.cameras ?? [], map.depth?.monitors ?? []);
  const elevators = createElevatorViews(scene, map.elevators ?? []);
  const useSpots = createUseSpots(scene);
  const lockerAim = createAim(lockers, [...solids, ...elevators.blockers], doors, useSpots);
  const playerAim = createPlayerAim([...solids, ...elevators.blockers, ...lockers.doors, ...doors.targets]);
  let aimReady = false;
  let self = '';

  for (const room of map.id === OFFICE_MAP.id ? ROOMS : []) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#1b2330';
    pen.fillRect(0, 0, 256, 128);
    pen.strokeStyle = '#f1c40f';
    pen.lineWidth = 8;
    pen.strokeRect(4, 4, 248, 120);
    pen.font = '700 80px system-ui';
    pen.fillStyle = '#ffffff';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(String(room.number), 128, 70);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6),
      new THREE.MeshBasicMaterial({ map: texture }));
    sign.position.set(room.sign.x, room.sign.y, room.sign.z);
    if (room.facing < 0) sign.rotation.y = Math.PI;
    scene.add(sign);
  }

  const grid = new THREE.GridHelper(32, 32, 0xb3ae83, 0x66786a);
  grid.position.y = 0.013;
  grid.scale.z = 0.84;
  scene.add(grid);

  for (const spawn of map.spawns) {
    const pad = new THREE.Mesh(new THREE.RingGeometry(0.54, 0.61, 22),
      new THREE.MeshBasicMaterial({ color: 0xd1b879, side: THREE.DoubleSide }));
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(spawn.x, 0.023, spawn.z);
    scene.add(pad);
  }

  const indicators = new Map(map.interactions.map(point => {
    const group = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.78, 8),
      new THREE.MeshStandardMaterial({ color: 0x29372e }));
    post.position.y = -0.43;
    const light = new THREE.MeshStandardMaterial({ color: 0xe5ae4f, emissive: 0xbd6925, emissiveIntensity: 0.45 });
    group.add(post, new THREE.Mesh(new THREE.OctahedronGeometry(0.33), light));
    group.position.set(point.position.x, point.position.y, point.position.z);
    scene.add(group);
    return [point.id, light] as const;
  }));

  const depthMarkers = new Map<string, THREE.Mesh>();
  // Posts (stations, rescue, pass recovery, exits) are kiosks standing on the floor: their use point is 1 m up, at
  // the top, and the body reaches down to the floor so they never float. Pins (passes) float on purpose.
  const addMarker = (id: string, position: Vec3, color: number, shape: 'post' | 'pin') => {
    const geometry = shape === 'post' ? new THREE.BoxGeometry(0.42, POST_HEIGHT, 0.32) : new THREE.OctahedronGeometry(0.25);
    const point = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.2 }));
    point.position.set(position.x, shape === 'post' ? position.y + POST_TOP - POST_HEIGHT / 2 : position.y, position.z);
    scene.add(point);
    depthMarkers.set(id, point);
    return point;
  };
  for (const station of map.depth?.stations ?? []) addMarker(station.id, station.position, 0x65cdb4, 'post');
  const hunt = 'itemSpawns' in map ? map as HuntMap : undefined;
  for (const exit of hunt?.exits ?? []) addMarker(exit.id, exit.position, 0x9de96c, 'post').visible = false;
  for (const item of hunt?.itemSpawns ?? []) addMarker(item.id, item.position, 0xffc963, 'pin').visible = false;
  if (hunt) {
    addMarker('locker-marker', hunt.locker, 0xe9a269, 'post');
    addMarker('rescue-marker', hunt.rescue, 0x6ad3ee, 'post');
  }
  const clue = addMarker('private-marker', { x: 0, y: 0, z: 0 }, 0xfbf686, 'pin');
  clue.visible = false;

  const actors = new Map<string, ReturnType<typeof avatar>>();
  const follow = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const direction = new THREE.Vector3();
  let cameraReady = false;

  const resize = () => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  // Players shut in closed lockers, the locker this player hides in, and whether its door is shut.
  let concealed: ReadonlySet<string> = new Set();
  let hiding: LockerSpec | undefined;
  let enclosed = false;
  // Everyone lying under a desk, and the desk this player lies under.
  let underDesks: ReadonlyMap<string, DeskSpec> = new Map();
  let underDesk: DeskSpec | undefined;

  function render(players: readonly PlayerState[], localId: string, yaw: number, pitch: number,
    active: ReadonlySet<string>, dt: number, fixed?: CameraAnchor,
    blackout = false, marker?: Vec3, cameraBlend = 1) {
    sun.intensity = blackout ? 0.18 : 2.15;
    fill.intensity = blackout ? 0.38 : 2.2;
    renderer.toneMappingExposure = blackout ? 0.43 : 1;
    // Shut inside a locker it is nearly dark: only a little light gets round the door. The prompts stay readable.
    renderer.domElement.style.filter = enclosed ? 'brightness(0.07)' : '';
    lockers.update(performance.now());
    doors.update(dt);
    for (const point of [...(hunt?.exits ?? []), ...(hunt?.itemSpawns ?? [])]) {
      const mesh = depthMarkers.get(point.id)!;
      mesh.visible = active.has(point.id);
    }
    clue.visible = !!marker && !fixed;
    if (marker) {
      clue.position.set(marker.x, marker.y + 1.2, marker.z);
      clue.rotation.y += dt;
    }
    const ids = new Set(players.map(player => player.id));
    for (const [id, actor] of actors) {
      if (ids.has(id)) continue;
      actors.delete(id);
      scene.remove(actor.root);
      release(actor.root);
    }
    let local: THREE.Vector3 | undefined;
    let localRoot: THREE.Object3D | undefined;
    let snapCamera = false;
    for (const player of players) {
      const isLocal = player.id === localId;
      let actor = actors.get(player.id);
      if (!actor) {
        actor = avatar(player, isLocal);
        actors.set(player.id, actor);
        scene.add(actor.root);
      }
      const root = actor.root;
      root.visible = true;
      actor.head.visible = true;
      // A hider shut in a closed locker keeps their body (the door hides it) but not the name tag above it.
      for (const child of root.children) if (child.userData.nameplate) child.visible = !concealed.has(player.id);
      const blend = 1 - Math.exp(-(isLocal ? 22 : 32) * dt);
      const x = root.position.x;
      const z = root.position.z;
      direction.set(player.position.x, player.position.y, player.position.z);
      const jumped = root.position.distanceToSquared(direction) > TELEPORT_DISTANCE ** 2;
      if (jumped) root.position.copy(direction);
      else root.position.lerp(direction, blend);
      // Under a desk the body lies along it, whichever way the hider looks.
      const desk = underDesks.get(player.id);
      const angle = (desk ? deskHidingSpot(desk).bodyYaw : player.yaw) - root.rotation.y;
      root.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (desk && jumped ? 1 : blend);
      root.scale.y = THREE.MathUtils.lerp(root.scale.y, player.sneak && !desk ? 0.77 : 1, blend);
      if (poseUnderDesk(actor, desk?.facing, desk ? deskLook(desk, player) : player, dt)) {
        actor.stride = 0;
        if (isLocal) {
          local = root.position;
          localRoot = root;
          snapCamera = jumped;
        }
        continue;
      }

      const travel = jumped ? 0 : Math.hypot(root.position.x - x, root.position.z - z);
      const speed = dt > 0 ? travel / dt : 0;
      const reach = player.sneak ? 0.23 : player.movement === 'run' ? 0.73 : 0.50;
      const cycle = player.sneak ? 0.95 : player.movement === 'run' ? 1.8 : 1.35;
      const swing = player.grounded ? reach * THREE.MathUtils.smoothstep(speed, 0.15, 1.6) : 0;
      actor.stride = jumped ? 0 : THREE.MathUtils.lerp(actor.stride, swing, 1 - Math.exp(-13 * dt));
      actor.phase = (actor.phase + travel * 2 * Math.PI / cycle) % (2 * Math.PI);
      const step = Math.sin(actor.phase) * actor.stride;
      actor.legs[0].hip.rotation.x = step;
      actor.legs[1].hip.rotation.x = -step;
      actor.upper.position.y = Math.abs(step) * 0.075;
      if (isLocal) {
        local = root.position;
        localRoot = root;
        snapCamera = jumped;
      }
    }
    for (const [id, light] of indicators) {
      light.color.setHex(active.has(id) ? 0xbbfa85 : 0xe5ae4f);
      light.emissive.setHex(active.has(id) ? 0x70e83a : 0xbd6925);
    }
    cctv.update(dt);
    cctv.viewFrom(fixed?.id);
    // A CCTV feed uses its camera's own field of view; the player's view uses the default.
    const fov = fixed ? fixed.fov ?? CCTV_FOV : PLAYER_FOV;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    const feed = fixed && cctv.aim(fixed.id);
    if (feed) {
      // The feed looks exactly where the physical camera's head points.
      const { position: from, direction } = feed;
      camera.position.set(from.x, from.y, from.z);
      camera.lookAt(from.x + direction.x, from.y + direction.y, from.z + direction.z);
      cameraReady = false;
    } else if (local) {
      // One camera for both perspectives: blend 0 is first person, 1 is third person.
      const crouch = localRoot?.scale.y ?? 1;
      const third = thirdPersonPose(local, yaw, pitch);
      // Hidden in a locker, third person looks out over the hider's head from inside it (no wall check needed).
      const own = actors.get(localId)!;
      const face = underDesk && eyesOf(own);
      const pose = underDesk && face
        ? blendPose(deskPose(underDesk, yaw, pitch, 'first', face), deskPose(underDesk, yaw, pitch, 'third', face), cameraBlend)
        : blendPose(firstPersonPose(local, yaw, pitch, crouch), hiding ? lockerPose(hiding, yaw, pitch) : third, cameraBlend);
      eye.set(pose.eye.x, pose.eye.y, pose.eye.z);
      let hit: THREE.Intersection | undefined;
      if (cameraBlend > 0 && !hiding && !underDesk) {
        // Keep the camera in front of walls, shelves, locker doors and room doors between the player and the camera.
        follow.set(third.pivot.x, third.pivot.y, third.pivot.z);
        direction.copy(eye).sub(follow);
        const length = direction.length();
        if (length > 0.001) {
          ray.set(follow, direction.normalize());
          ray.far = length;
          hit = ray.intersectObjects([...solids, ...lockers.doors, ...doors.targets, ...elevators.blockers], false)[0];
          if (hit) eye.copy(follow).addScaledVector(direction, Math.max(0.12, hit.distance - 0.2));
        }
      }
      // Third person trails the player slightly. First person and the switch itself stay exact.
      if (!cameraReady || hit || snapCamera || cameraBlend < 1) camera.position.copy(eye);
      else camera.position.lerp(eye, 1 - Math.exp(-28 * dt));
      camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
      // Hide your own body once the camera is close enough to see inside it.
      const outside = cameraBlend > 0.35;
      // Lying under a desk, first person sees its own body, all but the head it looks out of.
      const ownBody = !!underDesk && own.tuck === 1 && cameraBlend === 0;
      if (localRoot) localRoot.visible = outside || ownBody;
      own.head.visible = outside || !ownBody;
      cameraReady = true;
    } else {
      camera.position.set(24, 20, 25);
      camera.lookAt(0, 0, -1);
    }
    aimReady = !fixed && !!local;
    self = localId;
    renderer.render(scene, camera);
  }

  // What is under the center of the screen, if it is the first thing the camera sees there.
  function aim(): AimHit | undefined {
    if (!aimReady) return;
    return lockerAim.fromCamera(camera);
  }

  // The other players under the center of the screen, nearest first, as last drawn.
  function aimPlayers() {
    if (!aimReady) return [];
    return playerAim.fromCamera(camera, Array.from(actors).filter(([id]) => id !== self).map(([id, { root }]) =>
      ({ id, feet: root.position.clone(), height: root.scale.y, desk: underDesks.get(id) })));
  }

  return {
    render,
    aim,
    aimPlayers,
    syncLockers: (states: ReadonlyMap<string, LockerSnapshot>) => lockers.sync(states, performance.now()),
    setConcealed: (ids: ReadonlySet<string>) => { concealed = ids; },
    setHiding: (locker: LockerSpec | undefined, shut: boolean) => {
      hiding = locker;
      enclosed = !!locker && shut;
    },
    // Who lies under which desk (their bodies are posed there), and the desk this player is under, if any.
    setDeskHiders: (hiders: ReadonlyMap<string, DeskSpec>, own: DeskSpec | undefined) => {
      underDesks = hiders;
      underDesk = own;
    },
    lockerMoving: (id: string) => lockers.moving(id, performance.now()),
    highlightLocker: (hit?: LockerHit) => lockers.highlight(hit),
    syncDoors: (angles: ReadonlyMap<string, number>) => doors.sync(angles),
    syncCctv: (states: ReadonlyMap<string, CctvCameraState>) => cctv.sync(states),
    steerCctv: (cameraId?: string, input?: TurnInput) => cctv.steer(cameraId, input),
    showElevators: (states: ReadonlyMap<string, ElevatorState>, powered: ReadonlyMap<string, boolean>) =>
      elevators.show(states, powered),
    elevatorDisplays: () => elevators.displays(),
    highlightDoor: (id?: string) => doors.highlight(id),
    // The aim boxes for monitors, buttons, stations, posts and exits, from this frame's actions.
    setUseSpots: (actions: readonly UseAction[]) => useSpots.set(actions),
    dispose() {
      observer.disconnect();
      playerAim.dispose();
      release(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

export const positionText = (value: Vec3) => [value.x, value.y, value.z].map(n => n.toFixed(2)).join(', ');
