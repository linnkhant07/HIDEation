import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CCTV_FOV, DEFAULT_MAP, OFFICE_MAP, ROOMS, unpackLook } from '@hop/shared';
import { deskHidingSpot, deskLook } from '@hop/shared';
import type { Box, CameraAnchor, DeskSpec, ElevatorState, HuntMap, LockerSpec, MapDefinition, MapSign, PlayerState, TurnInput, Vec3 } from '@hop/shared';

import { TELEPORT_DISTANCE } from './player-trail';
import { createCeilings, createSlopes } from './ceilings';
import { createFloors } from './floors';
import { drawnTexture } from './images';
import { createPictures } from './pictures';
import { createPlans } from './plans';
import { createWalls } from './walls';
import { DRAW_MARK, DRAW_OPEN, OUTDOOR_FAR, OUTDOOR_FOG, createOutdoors } from './outdoors';
import { createLockerViews } from './locker-view';
import { createStorageViews } from './storage-view';
import type { StorageHit, StorageSnapshot } from './storage-view';
import { createAim, createPlayerAim, createUseSpots, deskPartIds } from './aim';
import type { AimHit } from './aim';
import type { UseAction } from './interaction';
import { createDoorViews } from './door-view';
import { createCctvViews } from './cctv-models';
import type { CctvCameraState } from './cctv-models';
import { createElevatorViews } from './elevator-models';
import { deskPose, firstPersonPose, thirdPersonPose } from './camera';
import { SNEAK_HEIGHT, createAvatar, deskSlide, eyesOf, poseLook, poseUnderDesk, poseWalk, settleOwnBody } from './avatar';
import type { Avatar } from './avatar';
import { createBodyClearance } from './body-clearance';
import { writeNameTag } from './name-tag';
import type { LockerHit, LockerSnapshot } from './locker-view';
import { BOX_FACES, hiddenFaces } from './hidden-faces';

const NAMEPLATE_HEIGHT = 2.12;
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
  sprite.position.y = NAMEPLATE_HEIGHT;
  sprite.scale.set(1.48, 0.26, 1);
  return sprite;
}

function release(object: THREE.Object3D) {
  object.traverse(node => {
    if ((node instanceof THREE.Mesh || node instanceof THREE.Line) && !node.userData.shared) node.geometry.dispose();
    if (node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Sprite) {
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
        material.dispose();
      }
    }
  });
}

// A player's height now, as a share of standing.
const crouched = ({ crouch }: Avatar) => THREE.MathUtils.lerp(1, SNEAK_HEIGHT, crouch);

function avatar(player: PlayerState, local: boolean): Avatar {
  const actor = createAvatar(unpackLook(player.look));
  void writeNameTag(actor, player.name);
  if (!local) actor.root.add(nameplate(player.name));
  actor.root.position.set(player.position.x, player.position.y, player.position.z);
  return actor;
}

// A sign flat on a wall, with its text shrunk to fit.
function wallSign({ text, position, facing, width, height, color, ink = '#ffffff', font = 'system-ui', plain = false }: MapSign) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = Math.round(384 * height / width);
  const pen = canvas.getContext('2d')!;
  // A plain sign is only its words, large, on a see-through background.
  if (!plain) {
    pen.fillStyle = color;
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.strokeStyle = '#f2f0e8';
    pen.lineWidth = 5;
    pen.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  }
  const size = Math.floor(canvas.height * (plain ? 0.9 : 0.52));
  pen.font = `700 ${size}px ${font}`;
  const fit = Math.min(1, (canvas.width - 36) / pen.measureText(text).width);
  pen.font = `700 ${Math.floor(size * fit)}px ${font}`;
  pen.fillStyle = ink;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
    // Pulled toward the viewer in the depth test as well, so the wall behind never shows through from far off.
    new THREE.MeshBasicMaterial(plain ? { map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 } : { map: texture }));
  sign.position.set(position.x, position.y, position.z);
  sign.rotation.y = Math.atan2(facing.x, facing.z);
  sign.updateMatrix();
  sign.userData.reach = 32;
  // A sign belongs to every floor it reaches, from its bottom edge to its top, so a number on a half landing shows from
  // the floor below and the floor above it.
  sign.userData.span = [position.y - height / 2, position.y + height / 2];
  return sign;
}

const PLAYER_FOV = 58;

// A post's use point is 1 m above the floor; the post reaches from the floor to just above it.
const POST_TOP = 0.31;
const POST_HEIGHT = 1 + POST_TOP;

// The light on the roof, which is stronger than indoors. The views out of the windows are drawn in it too.
const ROOF_SUN = 2.7;
const ROOF_FILL = 1.7;
// How high above its floor a storey's view out of the windows is drawn: a standing player's eyes.
const VIEW_EYE = 1.7;

// `everything` draws every storey whatever the camera's height, as the building looks from outside: for the menu's
// picture of it, taken from high above the roof, where the roof's things would otherwise count as another floor.
// Fittings and the details on furniture inside one floor of the tower, which cannot be made out from another floor. Not what
// shows through a stairwell or an outer wall: the stairs, lift frames, windows, lamps, ceilings and the walls' own edges.
const smallDetail = /^f\d+-(?!stairs|lift|outer|window|lamp|ceiling|skirting)/;

const ALL_FACES = (1 << BOX_FACES) - 1;
// A box's geometry with only the faces that can be seen: four corners and two triangles each.
function withoutFaces(box: THREE.BufferGeometry, mask: number) {
  const faces = Array.from({ length: BOX_FACES }, (_, face) => face).filter(face => !(mask & 1 << face));
  const kept = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const { array, itemSize } = box.getAttribute(name);
    const values = new Float32Array(faces.length * 4 * itemSize);
    faces.forEach((face, i) => values.set(array.slice(face * 4 * itemSize, (face + 1) * 4 * itemSize), i * 4 * itemSize));
    kept.setAttribute(name, new THREE.BufferAttribute(values, itemSize));
  }
  kept.setIndex(faces.flatMap((_, i) => [0, 2, 1, 2, 3, 1].map(corner => i * 4 + corner)));
  box.dispose();
  return kept;
}

export function createYard(host: HTMLElement, map: MapDefinition = DEFAULT_MAP, { everything = false } = {}) {
  const scene = new THREE.Scene();
  const indoorBackground = new THREE.Color(0x8f9a82);
  const indoorFog = new THREE.FogExp2(0x8f9a82, 0.021);
  // A map with no outdoors of its own, seen from outside: clear air under a pale sky.
  const clearSky = new THREE.Color(0xc3d6df);
  const clearFog = new THREE.Fog(clearSky, 82, 98);
  scene.background = indoorBackground;
  scene.fog = indoorFog;
  const camera = new THREE.PerspectiveCamera(PLAYER_FOV, 1, 0.05, 100);
  // The stencil opens the outside windows for what is drawn for real beyond them (see outdoors.ts).
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.domElement.setAttribute('aria-label', `${map.name} 3D view`);
  host.append(renderer.domElement);

  const fill = new THREE.HemisphereLight(0xfff3d6, 0x364c4a, 2.2);
  scene.add(fill);
  const sun = new THREE.DirectionalLight(0xffd7a4, 2.15);
  sun.position.set(-7, 14, 10);
  scene.add(sun);
  // Outdoors (a rooftop, from `map.sky.from` up): the sun casts shadows there, from the rooftop's objects onto the deck only.
  // The light keeps its direction, so nothing indoors looks different.
  const sky = map.sky;
  const daylight = { sun: sun.color, sunIntensity: ROOF_SUN, sunFrom: new THREE.Vector3(-7, 14, 10), sky: fill.color, ground: fill.groundColor, fillIntensity: ROOF_FILL };
  const outdoors = sky ? createOutdoors(scene, 60, 40, sky.from, daylight, Math.min(8, renderer.capabilities.getMaxAnisotropy())) : undefined;
  if (sky) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.target.position.set(0, sky.from, 0);
    sun.position.set(-7 * 4, sky.from + 14 * 4, 10 * 4);
    scene.add(sun.target);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 140 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
  }

  // Desk parts are aimed at to hide under the desk.
  const deskParts = deskPartIds(map);
  // A map is thousands of boxes, so they are drawn together: one mesh per storey and 20 m square of the map (so whatever
  // is out of view is skipped), with each box's color in its corners, plus one set of outlines for each square. Each solid also keeps a box of its
  // own for aiming, which is never drawn and is not part of the scene.
  const hidden = new THREE.MeshBasicMaterial();
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x172b22, transparent: true, opacity: 0.32 });
  const merged = new Map<string, { look: Box['look']; roof: boolean; parts: THREE.BufferGeometry[] }>();
  const outlines = new Map<string, { roof: boolean; parts: THREE.BufferGeometry[] }>();
  const storeyOf = (y: number) => Math.floor((y + 0.5) / 4);
  // Whatever runs through several storeys, such as an outer wall, is kept apart: it shows from every floor.
  const squareOf = ({ id, center, size }: Box) =>
    `${id.startsWith('roof')} ${size.y > 4.5 ? 'tall' : storeyOf(center.y)} ${Math.floor(center.x / 20)} ${Math.floor(center.z / 20)}`;
  const decor = new Set(map.decor);
  const isSmall = (box: Box) => decor.has(box) && smallDetail.test(box.id);
  // Outside window panes, where the map has outdoors: they show the views out over the city, by square like the rest.
  const panes = new Map<string, THREE.BufferGeometry[]>();
  // A pane's id is `f<floor>-window-<room>-<side><n>`, as the tower's floors make them.
  const isPane = (box: Box) => box.look === 'glow' && /^f\d+-window-.+-[nsew]\d+$/.test(box.id);
  // Faces that another box covers completely are left out: furniture is built of touching boxes, so that is many of them.
  // A box covers another's face only if it is always drawn with it: on the same storey, or through all of them, and not a
  // small detail over something bigger, which can be drawn without it.
  const placeOf = new Map([...map.solids, ...map.decor ?? []].map(box => {
    const [onRoof, storey] = squareOf(box).split(' ');
    return [box, { onRoof, storey, small: isSmall(box) }] as const;
  }));
  const covered = hiddenFaces([...placeOf.keys()], (cover, box) => {
    const [a, b] = [placeOf.get(cover)!, placeOf.get(box)!];
    return a.onRoof === b.onRoof && (a.storey === b.storey || a.storey === 'tall') && (!a.small || b.small);
  });
  const draw = (box: Box, geometry: THREE.BufferGeometry, outlined: boolean) => {
    const { center } = box;
    const roof = box.id.startsWith('roof');
    const square = squareOf(box);
    let placed = geometry.clone().translate(center.x, center.y, center.z);
    const side = outdoors && isPane(box);
    if (side) {
      if (!panes.has(square)) panes.set(square, []);
      panes.get(square)!.push(placed);
      return;
    }
    if (outlined) {
      if (!outlines.has(square)) outlines.set(square, { roof, parts: [] });
      outlines.get(square)!.parts.push(new THREE.EdgesGeometry(placed));
    }
    const mask = covered.get(box) ?? 0;
    if (mask === ALL_FACES) return;
    if (mask) placed = withoutFaces(placed, mask);
    const { r, g, b } = new THREE.Color(box.color);
    placed.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: placed.getAttribute('position').count }, () => [r, g, b]).flat(), 3));
    // Kept apart on the roof: a box that casts no shadow there.
    const key = `${square} ${box.look ?? ''} ${isSmall(box) ? 'small' : ''} ${box.shade === false ? 'unshaded' : ''}`;
    if (!merged.has(key)) merged.set(key, { look: box.look, roof, parts: [] });
    merged.get(key)!.parts.push(placed);
  };
  const solids = map.solids.map(box => {
    const { id, center, size } = box;
    const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
    const mesh = new THREE.Mesh(geometry, hidden);
    mesh.position.set(center.x, center.y, center.z);
    mesh.updateMatrixWorld();
    const desk = deskParts.get(id);
    if (desk) mesh.userData.desk = desk;
    draw(box, geometry, true);
    return mesh;
  });
  for (const box of map.decor ?? []) {
    const geometry = new THREE.BoxGeometry(box.size.x, box.size.y, box.size.z);
    draw(box, geometry, false);
    geometry.dispose();
  }
  // Left out of the view from above, which would otherwise show nothing but the roof.
  const roof: THREE.Object3D[] = [];
  const materials = {
    plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, transparent: true, opacity: 0.22, depthWrite: false }),
  };
  const add = (object: THREE.Object3D, onRoof: boolean) => {
    object.matrixAutoUpdate = false;
    scene.add(object);
    if (onRoof) roof.push(object);
  };
  // Walls, slabs and furniture of one storey, hidden from two floors away.
  const blocks: { object: THREE.Object3D; storey: number }[] = [];
  // Small details, hidden from any other floor, like doors and lockers.
  const smallParts: { object: THREE.Object3D; storey: number }[] = [];
  const block = (object: THREE.Object3D, key: string, onRoof: boolean) => {
    add(object, onRoof);
    const storey = Number(key.split(' ')[1]);
    if (!onRoof && Number.isFinite(storey)) (key.split(' ')[5] === 'small' ? smallParts : blocks).push({ object, storey });
  };
  for (const [key, { look, roof: onRoof, parts }] of merged) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), materials[look ?? 'plain']);
    block(mesh, key, onRoof);
    // Out on the roof, everything up there casts a shadow, all but glass, lamps and small details. Only the deck's floor takes them: on
    // walls and objects, which would shade themselves, the shadow map leaves stripes that shimmer as the player moves.
    if (sky && !look && !key.endsWith('unshaded') && Number(key.split(' ')[1]) >= storeyOf(sky.from)) mesh.castShadow = true;
    for (const part of parts) part.dispose();
  }
  if (outdoors) {
    for (const [key, parts] of panes) {
      const geometry = mergeGeometries(parts);
      block(new THREE.Mesh(geometry, outdoors.window), key, false);
      // The same panes twice more, which open them for the street furniture outside to show through.
      for (const [material, order] of [[outdoors.mark, DRAW_MARK], [outdoors.open, DRAW_OPEN]] as const) {
        const opening = new THREE.Mesh(geometry, material);
        opening.renderOrder = order;
        block(opening, key, false);
      }
      for (const part of parts) part.dispose();
    }
  }
  for (const [key, { roof: onRoof, parts }] of outlines) {
    block(new THREE.LineSegments(mergeGeometries(parts), edgeMaterial), key, onRoof);
    for (const part of parts) part.dispose();
  }
  for (const sign of map.signs ?? []) add(wallSign(sign), false);
  const sharp = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const floorCovers = createFloors(map.floors ?? [], sharp);
  // Each floor covering is one mesh per material and height, so the rooftop's take shadows without any indoors doing so.
  if (sky) for (const cover of floorCovers) if (new THREE.Box3().setFromObject(cover).min.y > sky.from - 0.1) cover.receiveShadow = true;
  for (const cover of [...floorCovers, ...createCeilings(map.ceilings ?? [], sharp), ...createWalls(map.walls ?? [], sharp)]) {
    add(cover, false);
    // The stairwells can be seen into from the floors above and below.
    if (cover.name !== 'stairwell') cover.userData.storey = true;
  }
  for (const slope of createSlopes(map.slopes ?? [], sharp)) add(slope, false);
  for (const picture of createPictures(map.pictures ?? [], sharp)) scene.add(picture);
  for (const plan of createPlans(map.plans ?? [], sharp)) scene.add(plan);
  // Locker numbers repeat from room to room, so each is drawn once, in white, on one sheet that every locker shares.
  const tags = [...new Set((map.lockers ?? []).map(locker => locker.tag))];
  const [columns, rows] = [16, Math.max(1, Math.ceil(tags.length / 16))];
  const sheet = drawnTexture(columns * 128, rows * 64, pen => {
    pen.font = '700 48px system-ui';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillStyle = '#ffffff';
    tags.forEach((text, i) => pen.fillText(text, (i % columns) * 128 + 64, Math.floor(i / columns) * 64 + 34, 120));
  });
  sheet.anisotropy = sharp;
  const cellOf = (text: string) => { const i = tags.indexOf(text); return [(i % columns) / columns, 1 - (Math.floor(i / columns) + 1) / rows, 1 / columns, 1 / rows] as const; };
  const lockers = createLockerViews(scene, map.lockers ?? [], { texture: sheet, cell: cellOf });
  const doors = createDoorViews(scene, map.doors ?? []);
  const cctv = createCctvViews(scene, map.depth?.cameras ?? [], map.depth?.monitors ?? []);
  const elevators = createElevatorViews(scene, map.elevators ?? []);
  const useSpots = createUseSpots(scene);
  const storage = createStorageViews(scene, map.storage ?? []);
  const lockerAim = createAim(lockers, [...solids, ...elevators.blockers], doors, useSpots, storage);
  const playerAim = createPlayerAim([...solids, ...elevators.blockers, ...lockers.doors, ...doors.targets]);
  const keepClear = createBodyClearance(map.solids, () => [...doors.targets, ...lockers.doors] as THREE.Mesh[]);
  let aimReady = false;
  let self = '';
  // The floor whose view out of the windows was drawn last.
  let viewFloor = -1;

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

  // Maps without floor finishes of their own get a grid and a ring at each starting place.
  if (!map.floors) {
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
  const direction = new THREE.Vector3();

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

  // The desk each player lies (or last lay) under, and where they stood when they got under it.
  const desksUsed = new Map<string, { desk: DeskSpec; from: THREE.Vector3 }>();
  // Players shut in closed lockers, the locker this player hides in, and whether its door is shut.
  let concealed: ReadonlySet<string> = new Set();
  let hiding: LockerSpec | undefined;
  let enclosed = false;
  // Everyone lying under a desk, and the desk this player lies under.
  let underDesks: ReadonlyMap<string, DeskSpec> = new Map();
  let underDesk: DeskSpec | undefined;
  // Third person: whether the camera is behind the player, and how it checks for walls behind them.
  let third: ((from: Vec3, to: Vec3) => boolean) | undefined;

  // `yaw` and `pitch` are where this player looks, which free look can turn away from where their body faces.
  // Small things that can't be made out from far off (locker numbers, door handles, signs, pictures) say how far they can
  // be seen, in metres, as `userData.reach`. Beyond that, or on another floor, they are not drawn. Doors, lockers
  // and finishes have `userData.storey` instead: they are drawn at any distance, but not from another floor. From halfway up the stairs both
  // floors count as near.
  const details: { object: THREE.Object3D; at: THREE.Vector3; reach: number; storeys: readonly number[] }[] = [];
  const storeyParts: { object: THREE.Object3D; storey: number }[] = [...smallParts];
  // How far a storey's middle is above the camera. CCTV cameras hang near the ceiling, so for them a little above is already
  // the next floor.
  const above = (storey: number) => storey * 4 + 1 - camera.position.y;
  const near = (storey: number, feed: boolean) => above(storey) > -3.35 && above(storey) < (feed ? 1.2 : 3.35);
  scene.updateMatrixWorld();
  scene.traverse(object => {
    const reach = object.userData.reach as number | undefined;
    if (!reach && !object.userData.storey) return;
    // A finish is one mesh for its whole storey, placed by its shape.
    const at = object instanceof THREE.Mesh && object.userData.storey ? new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()) : object.getWorldPosition(new THREE.Vector3());
    if (reach) {
      const [low, high] = (object.userData.span as [number, number] | undefined) ?? [at.y, at.y];
      const storeys = Array.from({ length: storeyOf(high) - storeyOf(low) + 1 }, (_, i) => storeyOf(low) + i);
      details.push({ object, at, reach, storeys });
    }
    else storeyParts.push({ object, storey: storeyOf(at.y) });
  });

  function render(players: readonly PlayerState[], localId: string, yaw: number, pitch: number,
    active: ReadonlySet<string>, dt: number, fixed?: CameraAnchor,
    blackout = false, marker?: Vec3) {
    sun.intensity = blackout ? 0.18 : 2.15;
    fill.intensity = blackout ? 0.38 : 2.2;
    renderer.toneMappingExposure = blackout ? 0.43 : 1;
    // Shut inside a locker it is nearly dark: only a little light gets round the door. The prompts stay readable.
    renderer.domElement.style.filter = enclosed ? 'brightness(0.07)' : '';
    lockers.update(performance.now());
    storage.update(performance.now());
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
      desksUsed.delete(id);
      scene.remove(actor.root);
      release(actor.root);
    }
    let own: Avatar | undefined;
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
      actor.neck.visible = true;
      if (isLocal) own = actor;
      const blend = 1 - Math.exp(-(isLocal ? 22 : 32) * dt);
      const x = root.position.x;
      const z = root.position.z;
      direction.set(player.position.x, player.position.y, player.position.z);
      const jumped = root.position.distanceToSquared(direction) > TELEPORT_DISTANCE ** 2;
      const desk = underDesks.get(player.id);
      // Others see a hider get down in front of the desk before sliding in, and come out the same way: never through the
      // desktop. The hider's own view is under the desk at once.
      if (desk && !isLocal && desksUsed.get(player.id)?.desk !== desk) desksUsed.set(player.id, { desk, from: root.position.clone() });
      const used = desksUsed.get(player.id);
      if (used && (desk || actor.tuck)) deskSlide(root.position, used.desk, desk ? used.from : direction, actor.tuck);
      else {
        desksUsed.delete(player.id);
        if (jumped) root.position.copy(direction);
        else root.position.lerp(direction, blend);
      }
      // Under a desk the body lies along it, whichever way the hider looks.
      const along = desk ?? (actor.tuck > 0.2 ? used?.desk : undefined);
      const angle = (along ? deskHidingSpot(along).bodyYaw : player.yaw) - root.rotation.y;
      root.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (along ? (jumped ? 1 : blend) : isLocal ? 1 : blend);
      actor.crouch = THREE.MathUtils.lerp(actor.crouch, player.sneak && !desk ? 1 : 0, blend);
      // A hider shut in a closed locker keeps their body (the door hides it) but not the name above it.
      for (const child of root.children) if (child.userData.nameplate) {
        child.visible = !concealed.has(player.id);
        child.position.y = NAMEPLATE_HEIGHT * crouched(actor);
      }
      // Nor their hat, which could come through the door. It is back as soon as the door opens, and stays on under a desk,
      // where everyone can see them.
      for (const part of [actor.hat, actor.top]) if (part) part.visible = !!desk || !concealed.has(player.id);
      if (poseUnderDesk(actor, desk?.facing, desk ? deskLook(desk, player) : player, dt)) {
        actor.stride = 0;
        continue;
      }

      const travel = jumped ? 0 : Math.hypot(root.position.x - x, root.position.z - z);
      const speed = dt > 0 ? travel / dt : 0;
      const reach = player.sneak ? 0.23 : player.movement === 'run' ? 0.73 : 0.50;
      const cycle = player.sneak ? 0.95 : player.movement === 'run' ? 1.8 : 1.35;
      const swing = player.grounded ? reach * THREE.MathUtils.smoothstep(speed, 0.15, 1.6) : 0;
      actor.stride = jumped ? 0 : THREE.MathUtils.lerp(actor.stride, swing, 1 - Math.exp(-13 * dt));
      actor.phase = (actor.phase + travel * 2 * Math.PI / cycle) % (2 * Math.PI);
      poseWalk(actor);
      poseLook(actor, player, isLocal ? 1 : blend);
      if (isLocal && !third) settleOwnBody(actor);
      else keepClear(actor, jumped ? 1 : 1 - Math.exp(-30 * dt));
    }
    for (const [id, light] of indicators) {
      light.color.setHex(active.has(id) ? 0xbbfa85 : 0xe5ae4f);
      light.emissive.setHex(active.has(id) ? 0x70e83a : 0xbd6925);
    }
    cctv.update(dt);
    // Before joining, a building with ceilings is shown from its entrance camera: from above there is only its roof.
    if (!own && map.ceilings) fixed ??= map.depth?.cameras[0];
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
    } else if (own) {
      const { root, tuck } = own;
      // Under a desk and in a locker the view is always first person.
      const behind = third && !underDesk && !hiding && tuck === 0;
      const { eye, target } = underDesk
        ? deskPose(underDesk, yaw, pitch, eyesOf(own))
        : behind ? thirdPersonPose(root.position, yaw, pitch, crouched(own), third)
          : firstPersonPose(root.position, yaw, pitch, crouched(own));
      camera.position.set(eye.x, eye.y, eye.z);
      camera.lookAt(target.x, target.y, target.z);
      // The player sees their own body, all but the head and neck they look out of. It is left out where the camera would be
      // inside it: while getting under or out from a desk, and in a locker. From behind, all of it shows.
      own.neck.visible = !!behind;
      root.visible = !hiding && tuck === (underDesk ? 1 : 0);
    } else {
      camera.position.set(24, 20, 25);
      camera.lookAt(0, 0, -1);
    }
    for (const mesh of roof) mesh.visible = !!feed || !!own;
    for (const { object, at, reach, storeys } of details) {
      object.visible = storeys.some(storey => near(storey, !!feed)) && Math.hypot(at.x - camera.position.x, at.z - camera.position.z) < reach;
    }
    // From outside, before joining, everything shows.
    const outside = everything || (!feed && !own);
    for (const { object, storey } of storeyParts) object.visible = outside || near(storey, !!feed);
    for (const { object, storey } of blocks) object.visible = outside || (above(storey) > -6.5 && above(storey) < 5.9);
    // Up on the roof: sky, skyline and haze instead of the indoor fog, and a stronger sun.
    const open = !!sky && camera.position.y > sky.from + 0.3;
    outdoors?.update(open, camera.position);
    scene.fog = open ? OUTDOOR_FOG : everything ? clearFog : indoorFog;
    scene.background = open ? null : everything ? clearSky : indoorBackground;
    const far = open ? OUTDOOR_FAR : 100;
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    if (open && !blackout) {
      sun.intensity = ROOF_SUN;
      fill.intensity = ROOF_FILL;
    }
    // Below the roof, the windows show the view from the floor the camera is on: drawn again when it moves to another.
    const floor = Math.min(storeyOf(sky?.from ?? 0) - 1, Math.max(0, storeyOf(camera.position.y)));
    if (outdoors && !open && floor !== viewFloor) {
      viewFloor = floor;
      const [indoorSun, indoorFill] = [sun.intensity, fill.intensity];
      [sun.intensity, fill.intensity] = [ROOF_SUN, ROOF_FILL];
      outdoors.paintViews(renderer, floor * 4 + VIEW_EYE);
      [sun.intensity, fill.intensity] = [indoorSun, indoorFill];
    }
    aimReady = !fixed && !!own;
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
    // Third person, with the check for walls between the head and the camera; undefined for first person.
    setThirdPerson: (clear?: (from: Vec3, to: Vec3) => boolean) => { third = clear; },
    lockerMoving: (id: string) => lockers.moving(id, performance.now()),
    // Drawers and cabinet doors: `instant` shows them as they are without playing the slide or swing (on joining).
    syncStorage: (states: ReadonlyMap<string, StorageSnapshot>, instant = false) => storage.sync(states, performance.now(), instant),
    storageMoving: (id: string) => storage.moving(id, performance.now()),
    highlightStorage: (hit?: StorageHit) => storage.highlight(hit),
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
