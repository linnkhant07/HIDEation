import * as THREE from 'three';
import type { MapPlan, PlanDrawing, PlanMark } from '@hop/shared';
import { drawnTexture } from './images';

// ---------- Floor plans on the walls ----------
//
// The map lists each plan's rooms, ways in and marks (tower/floor-plan.ts); here they are drawn onto a board, north up:
// a title band with a key, the rooms filled by kind and named, the corridors pale, and the marks on top. Only drawn:
// they never collide, and the center dot passes through them.

const PIXELS = 1536;
const BORDER = 0.04;
const DEPTH = 0.03;
const FONT = 'system-ui, "Segoe UI", sans-serif';

const FILL: Record<string, string> = {
  office: '#dfe8f1', open: '#e2edde', meeting: '#f1e5d3', store: '#e7e2d8', locker: '#dcdcf1', washroom: '#d3ebee',
  technical: '#e5e0ec', lounge: '#f3e4cd', garden: '#d2e8c8', jail: '#f2d2cd', stairs: '#c7d0d8', lift: '#c7d0d8',
};
const INK = '#25303b';
const WALLS = '#46505c';
const CORRIDOR = '#efede7';
const HEADER = '#1f2a36';
const MARK = { locker: '#3d6fb6', camera: '#2b2f36', exit: '#2f8a4c', here: '#d9412f' } as const;
const KEY: readonly [PlanMark['kind'], string][] = [['locker', 'Big locker'], ['camera', 'Camera'], ['exit', 'Exit'], ['here', 'You are here']];

export const PLAN_PIXELS = { width: PIXELS, height: 1085 };
// Also draws the menu's floor plans (map-menu.tsx).
export function drawPlan(plan: PlanDrawing, pen: CanvasRenderingContext2D, width: number, height: number) {
  const pad = 34;
  const header = 92;
  const scale = Math.min((width - 2 * pad) / plan.size.x, (height - header - pad - 14) / plan.size.z);
  const left = (width - plan.size.x * scale) / 2;
  const top = header + 14 + (height - header - pad - 14 - plan.size.z * scale) / 2;
  const px = (x: number) => left + x * scale;
  const pz = (z: number) => top + z * scale;

  // The board and its title band.
  pen.fillStyle = '#f8f6f1';
  pen.fillRect(0, 0, width, height);
  pen.fillStyle = HEADER;
  pen.fillRect(0, 0, width, header);
  pen.fillStyle = '#ffffff';
  pen.font = `700 44px ${FONT}`;
  pen.textBaseline = 'middle';
  pen.textAlign = 'left';
  pen.fillText(plan.title, pad, header / 2 + 2);

  // The key, on the right of the band, with a north arrow.
  pen.font = `500 22px ${FONT}`;
  const used = KEY.filter(([kind]) => plan.marks.some(mark => mark.kind === kind));
  let x = width - pad - 46;
  north(pen, x + 18, header / 2);
  for (const [kind, label] of [...used].reverse()) {
    x -= pen.measureText(label).width + 22;
    pen.fillStyle = '#e8edf2';
    pen.fillText(label, x, header / 2 + 1);
    x -= 24;
    // A pale chip behind each key icon, so dark ones show on the band.
    pen.fillStyle = '#e8edf2';
    pen.beginPath();
    pen.arc(x, header / 2, 17, 0, Math.PI * 2);
    pen.fill();
    icon(pen, kind, x, header / 2, 0.9);
    x -= 34;
  }

  // The floor: a soft shadow, the corridors, then every room.
  pen.save();
  pen.shadowColor = 'rgba(20, 30, 40, 0.22)';
  pen.shadowBlur = 18;
  pen.shadowOffsetY = 6;
  pen.fillStyle = CORRIDOR;
  pen.fillRect(px(0), pz(0), plan.size.x * scale, plan.size.z * scale);
  pen.restore();
  for (const { kind, rect: [x0, z0, x1, z1] } of plan.rooms) {
    pen.fillStyle = FILL[kind] ?? '#e4e4e4';
    pen.fillRect(px(x0), pz(z0), (x1 - x0) * scale, (z1 - z0) * scale);
    if (kind === 'stairs') steps(pen, px(x0), pz(z0), (x1 - x0) * scale, (z1 - z0) * scale);
  }
  pen.strokeStyle = WALLS;
  pen.lineWidth = 3;
  for (const { open, rect: [x0, z0, x1, z1] } of plan.rooms) if (!open) pen.strokeRect(px(x0), pz(z0), (x1 - x0) * scale, (z1 - z0) * scale);
  pen.lineWidth = 6;
  pen.strokeRect(px(0), pz(0), plan.size.x * scale, plan.size.z * scale);

  // Ways in: a gap in the wall, with a warm line across it where a door hangs.
  for (const { axis, line, center, width: wide, door } of plan.ways) {
    const [a, b] = [center - wide / 2, center + wide / 2];
    pen.fillStyle = CORRIDOR;
    if (axis === 'x') pen.fillRect(px(a), pz(line) - 4, (b - a) * scale, 8);
    else pen.fillRect(px(line) - 4, pz(a), 8, (b - a) * scale);
    if (!door) continue;
    pen.fillStyle = '#c27b34';
    if (axis === 'x') pen.fillRect(px(a) + 2, pz(line) - 1.5, (b - a) * scale - 4, 3);
    else pen.fillRect(px(line) - 1.5, pz(a) + 2, 3, (b - a) * scale - 4);
  }

  // Room names, as large as fits.
  pen.textAlign = 'center';
  for (const { name, rect: [x0, z0, x1, z1] } of plan.rooms) if (name) label(pen, name, px(x0), pz(z0), (x1 - x0) * scale, (z1 - z0) * scale);

  // The marks, with "you are here" last and labelled.
  for (const mark of plan.marks) if (mark.kind !== 'here') icon(pen, mark.kind, px(mark.x), pz(mark.z), 0.8);
  for (const mark of plan.marks) if (mark.kind === 'here') {
    const [hx, hz] = [px(mark.x), pz(mark.z)];
    icon(pen, 'here', hx, hz, 1.2);
    // Its label just below, ending under the dot: the board hangs on the lobby's east wall, so the lobby is to the west.
    pen.font = `700 20px ${FONT}`;
    const text = 'You are here';
    const w = pen.measureText(text).width + 16;
    pen.fillStyle = 'rgba(255, 255, 255, 0.94)';
    rounded(pen, hx + 12 - w, hz + 20, w, 30, 8);
    pen.fill();
    pen.fillStyle = MARK.here;
    pen.textAlign = 'center';
    pen.fillText(text, hx + 12 - w / 2, hz + 36);
  }
}

// A room's name in its middle: wrapped onto as few lines as fit, as large as fits, between 11 and 22 pixels.
function label(pen: CanvasRenderingContext2D, name: string, x: number, y: number, w: number, h: number) {
  const words = name.split(' ');
  for (let size = 22; size >= 11; size--) {
    pen.font = `600 ${size}px ${FONT}`;
    const lines: string[] = [];
    for (const word of words) {
      const last = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && pen.measureText(last).width <= w - 10) lines[lines.length - 1] = last;
      else lines.push(word);
    }
    const tall = lines.length * size * 1.15;
    if (lines.some(line => pen.measureText(line).width > w - 8) || tall > h - 6) continue;
    pen.fillStyle = INK;
    lines.forEach((line, i) => pen.fillText(line, x + w / 2, y + h / 2 - tall / 2 + size * 1.15 * (i + 0.5) + 1));
    return;
  }
}

// Treads across a staircase, so it reads as stairs.
function steps(pen: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  pen.save();
  pen.strokeStyle = 'rgba(70, 80, 92, 0.35)';
  pen.lineWidth = 1.5;
  const across = w > h;
  for (let t = 10; t < (across ? w : h) - 6; t += 10) {
    pen.beginPath();
    if (across) { pen.moveTo(x + t, y + 6); pen.lineTo(x + t, y + h - 6); }
    else { pen.moveTo(x + 6, y + t); pen.lineTo(x + w - 6, y + t); }
    pen.stroke();
  }
  pen.restore();
}

function icon(pen: CanvasRenderingContext2D, kind: PlanMark['kind'], x: number, y: number, scale: number) {
  const r = 11 * scale;
  pen.save();
  pen.translate(x, y);
  if (kind === 'locker') {
    pen.fillStyle = MARK.locker;
    rounded(pen, -r * 0.75, -r, r * 1.5, r * 2, 3 * scale);
    pen.fill();
    pen.fillStyle = 'rgba(255, 255, 255, 0.85)';
    pen.fillRect(-r * 0.45, -r * 0.55, r * 0.9, 2 * scale);
    pen.fillRect(r * 0.2, -r * 0.1, 2.5 * scale, r * 0.5);
  } else if (kind === 'camera') {
    pen.fillStyle = 'rgba(43, 47, 54, 0.18)';
    pen.beginPath();
    pen.arc(0, 0, r * 1.25, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = MARK.camera;
    rounded(pen, -r * 0.8, -r * 0.5, r * 1.3, r, 3 * scale);
    pen.fill();
    pen.beginPath();
    pen.moveTo(r * 0.45, 0);
    pen.lineTo(r * 0.95, -r * 0.45);
    pen.lineTo(r * 0.95, r * 0.45);
    pen.fill();
  } else if (kind === 'exit') {
    pen.fillStyle = MARK.exit;
    rounded(pen, -r * 1.9, -r * 0.85, r * 3.8, r * 1.7, 4 * scale);
    pen.fill();
    pen.fillStyle = '#ffffff';
    pen.font = `800 ${Math.round(13 * scale)}px ${FONT}`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText('EXIT', 0, 1);
  } else {
    pen.fillStyle = 'rgba(217, 65, 47, 0.22)';
    pen.beginPath();
    pen.arc(0, 0, r * 1.5, 0, Math.PI * 2);
    pen.fill();
    pen.fillStyle = MARK.here;
    pen.strokeStyle = '#ffffff';
    pen.lineWidth = 3 * scale;
    pen.beginPath();
    pen.arc(0, 0, r * 0.8, 0, Math.PI * 2);
    pen.fill();
    pen.stroke();
  }
  pen.restore();
}

function north(pen: CanvasRenderingContext2D, x: number, y: number) {
  pen.save();
  pen.fillStyle = '#ffffff';
  pen.beginPath();
  pen.moveTo(x, y - 22);
  pen.lineTo(x + 10, y + 4);
  pen.lineTo(x, y - 2);
  pen.lineTo(x - 10, y + 4);
  pen.closePath();
  pen.fill();
  pen.font = `700 18px ${FONT}`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText('N', x, y + 20);
  pen.restore();
}

function rounded(pen: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  pen.beginPath();
  pen.moveTo(x + r, y);
  pen.arcTo(x + w, y, x + w, y + h, r);
  pen.arcTo(x + w, y + h, x, y + h, r);
  pen.arcTo(x, y + h, x, y, r);
  pen.arcTo(x, y, x + w, y, r);
  pen.closePath();
}

export function createPlans(plans: readonly MapPlan[], anisotropy: number): THREE.Mesh[] {
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const edge = new THREE.MeshStandardMaterial({ color: '#c3c7cc', roughness: 0.45, metalness: 0.4 });
  return plans.map(plan => {
    const { id, position, facing, width, height } = plan;
    const texture = drawnTexture(PIXELS, Math.round(PIXELS * (height - 2 * BORDER) / (width - 2 * BORDER)), (pen, w, h) => drawPlan(plan, pen, w, h));
    texture.anisotropy = anisotropy;
    const frame = new THREE.Mesh(unit, edge);
    // Unlit, like a printed board under the lobby lights, so it reads the same on every floor.
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture, color: '#ececec' }));
    face.position.z = 0.5 + 0.002 / DEPTH;
    face.scale.set((width - 2 * BORDER) / width, (height - 2 * BORDER) / height, 1);
    frame.add(face);
    frame.name = id;
    frame.userData.reach = 35;
    face.userData.reach = 35;
    frame.position.set(position.x + facing.x * DEPTH / 2, position.y, position.z + facing.z * DEPTH / 2);
    frame.rotation.y = Math.atan2(facing.x, facing.z);
    frame.scale.set(width, height, DEPTH);
    for (const part of [frame, face]) { part.updateMatrix(); part.matrixAutoUpdate = false; }
    frame.updateMatrixWorld(true);
    return frame;
  });
}
