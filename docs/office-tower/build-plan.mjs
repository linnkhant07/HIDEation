// Checks the five-floor plan and draws docs/office-tower/plan.html. Run `pnpm build` first, then:
//   node docs/office-tower/build-plan.mjs
import fs from 'node:fs';
import { TOWER_MAP, TOWER_PLANS } from '../../packages/shared/dist/index.js';
import { F } from './floor-plans.mjs';

const [W, D, G] = [60, 40, 0.5];
const [NX, NZ] = [W / G, D / G];
const CORE = [['Main stairs', 34, 0, 40, 10, 'stair', 'S', [0, 0, 0, 0]], ['West stairs', 0, 18, 8, 23, 'stair', 'E', [0, 0, 0, 0]],
  ['East stairs', 52, 16, 60, 21, 'stair', 'W', [0, 0, 0, 0]], ['Elevators', 27, 0, 34, 3, 'lift', 'S', [0, 0, 0, 0]]];
const SMALL = 100;
// Floors finished so far, which are read from the map instead of the plan.
const BUILT = TOWER_PLANS.filter(rooms => rooms.length > CORE.length).length;
const problems = [];
const esc = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

for (const f of F) {
  const note = text => problems.push(`Floor ${f.n}: ${text}`);
  const all = f.all = [...f.rooms, ...CORE];
  const index = name => all.findIndex(room => room[0] === name);
  const lab = new Int16Array(NX * NZ).fill(-1);
  all.forEach(([name, x0, z0, x1, z1], i) => {
    for (let z = z0 / G; z < z1 / G; z++) for (let x = x0 / G; x < x1 / G; x++) {
      const c = z * NX + x;
      if (lab[c] >= 0) note(`${name} overlaps ${all[lab[c]][0]}`);
      lab[c] = i;
    }
  });

  // Doors, in the middle of the stretch two spaces share.
  const key = (a, b) => a < b ? `${a},${b}` : `${b},${a}`;
  const open = new Set();
  f.doors = [];
  const ways = all.map(() => 0);
  const put = (i, j, flat, line, a, b) => {
    const kinds = [all[i][5], j < 0 ? '' : all[j][5]];
    const airy = kinds.some(kind => kind === 'open' || kind === 'garden');
    const wide = airy ? Math.min(3, b - a - 0.5) : kinds[0] === 'stair' || kinds[0] === 'jail' ? 2 : kinds[0] === 'lift' ? 3 : 1;
    if (b - a < 1.5) note(`${all[i][0]} has too little shared wall for a door`);
    const at = (a + b) / 2;
    f.doors.push({ flat, line, at, wide, open: wide >= 2 && kinds[0] !== 'jail', rooms: [i, j] });
    ways[i]++; if (j >= 0) ways[j]++;
    for (let u = Math.floor((at - wide / 2) / G); u < (at + wide / 2) / G; u++) {
      const l = line / G;
      open.add(flat ? key((l - 1) * NX + u, l * NX + u) : key(u * NX + l - 1, u * NX + l));
    }
  };
  all.forEach(([name, x0, z0, x1, z1, , spec], i) => {
    for (const d of spec.split(' ').filter(Boolean)) {
      if (/\d/.test(d)) {
        const j = d - 1;
        const [, a0, b0, a1, b1] = all[j];
        const [ox, oz] = [[Math.max(x0, a0), Math.min(x1, a1)], [Math.max(z0, b0), Math.min(z1, b1)]];
        if (ox[1] > ox[0] && (z1 === b0 || z0 === b1)) put(i, j, true, z1 === b0 ? z1 : z0, ...ox);
        else if (oz[1] > oz[0] && (x1 === a0 || x0 === a1)) put(i, j, false, x1 === a0 ? x1 : x0, ...oz);
        else note(`${name} does not touch ${all[j][0]}`);
        continue;
      }
      const flat = d === 'N' || d === 'S';
      const [a, b] = flat ? [x0, x1] : [z0, z1];
      const line = { N: z0, S: z1, W: x0, E: x1 }[d];
      const l = line / G + (d === 'N' || d === 'W' ? -1 : 0);
      let best = [0, 0]; let from = null;
      for (let t = a / G; t <= b / G; t++) {
        const free = t < b / G && l >= 0 && l < (flat ? NZ : NX) && lab[flat ? l * NX + t : t * NX + l] === -1;
        if (free) from ??= t;
        else if (from !== null) { if (t - from > best[1] - best[0]) best = [from, t]; from = null; }
      }
      if (best[0] === best[1]) note(`${name} has no corridor on side ${d}`); else put(i, -1, flat, line, best[0] * G, best[1] * G);
    }
  });

  // Walking: every room reachable, no room the only way to another, corridors at least 2.5 m wide.
  const near = c => { const x = c % NX; return [x ? c - 1 : -1, x < NX - 1 ? c + 1 : -1, c - NX, c + NX].filter(n => n >= 0 && n < NX * NZ && (lab[n] === lab[c] || open.has(key(n, c)))); };
  const reach = (start, without = -2) => {
    const d = new Int32Array(NX * NZ).fill(-1); d[start] = 0;
    const queue = [start];
    for (let h = 0; h < queue.length; h++) for (const n of near(queue[h])) if (d[n] < 0 && lab[n] !== without) { d[n] = d[queue[h]] + 1; queue.push(n); }
    return d;
  };
  const middle = ([, x0, z0, x1, z1]) => Math.floor((z0 + z1) / 2 / G) * NX + Math.floor((x0 + x1) / 2 / G);
  const lobby = 8 / G * NX + 30 / G;
  let d = reach(lobby);
  for (const room of all) if (d[middle(room)] < 0) note(`${room[0]} cannot be reached`);
  if (lab.some((l, c) => l < 0 && d[c] < 0)) note('a piece of corridor is cut off');
  f.rooms.forEach((room, i) => {
    if (ways[i] < 2) note(`${room[0]} has only one way in`);
    const rest = reach(lobby, i);
    all.forEach((other, j) => { if (j !== i && rest[middle(other)] < 0) note(`${room[0]} is the only way to ${other[0]}`); });
  });
  const k = 2.5 / G; const roomy = new Uint8Array(NX * NZ);
  for (let z = 0; z + k <= NZ; z++) for (let x = 0; x + k <= NX; x++) {
    let clear = true;
    for (let i = 0; i < k * k && clear; i++) clear = lab[(z + Math.floor(i / k)) * NX + x + i % k] === -1;
    if (clear) for (let i = 0; i < k * k; i++) roomy[(z + Math.floor(i / k)) * NX + x + i % k] = 1;
  }
  const tight = [...lab.keys()].filter(c => lab[c] === -1 && !roomy[c]);
  if (tight.length) note(`corridor under 2.5 m wide near ${tight[0] % NX * G}, ${Math.floor(tight[0] / NX) * G}`);

  // Stretches of a room's wall with no door, and a metre clear beside each door. Ends stay 0.15 m off the corners.
  const stretches = (i, side) => {
    const [, x0, z0, x1, z1] = all[i];
    const flat = side === 'N' || side === 'S';
    const line = { N: z0, S: z1, W: x0, E: x1 }[side];
    let free = [[(flat ? x0 : z0) + 0.15, (flat ? x1 : z1) - 0.15]];
    for (const door of f.doors) {
      if (!door.rooms.includes(i) && !door.rooms.some(r => r === -1 && false)) continue;
      const cuts = door.flat === flat && door.line === line ? [door.at - door.wide / 2 - 0.1, door.at + door.wide / 2 + 0.1]
        // A door round the corner swings a metre along this wall if it is close to it.
        : door.flat !== flat && Math.abs(door.at - line) < 1.4 && (door.line === (flat ? x0 : z0) || door.line === (flat ? x1 : z1)) ? [door.line - 1.2, door.line + 1.2] : null;
      if (cuts) free = free.flatMap(([a, b]) => [[a, Math.min(b, cuts[0])], [Math.max(a, cuts[1]), b]].filter(([p, q]) => q - p > 0.3));
    }
    return free.sort((a, b) => b[1] - b[0] - a[1] + a[0]);
  };
  const point = (i, side, t, off = 0) => {
    const [, x0, z0, x1, z1] = all[i];
    return { N: [t, z0 + off], S: [t, z1 - off], W: [x0 + off, t], E: [x1 - off, t] }[side];
  };

  f.rooms.forEach(([name, x0, z0, x1, z1, kind, , [, , cubicles]], i) => {
    // Small lockers stand in banks along the north and south walls, 5 high and 0.6 m wide, and in double rows between them.
    if (kind === 'locker') {
      const cols = ['N', 'S'].reduce((sum, side) => sum + stretches(i, side).reduce((s, [a, b]) => s + Math.floor((b - a) / 0.6), 0), 0);
      // One island, with a way round each end, in a room deep enough for aisles either side of it.
      const rows = z1 - z0 >= 5.5 ? 2 * Math.max(0, Math.floor((x1 - x0 - 2.3) / 0.6)) : 0;
      if ((cols + rows) * 5 < SMALL) note(`${name} has room for only ${(cols + rows) * 5} small lockers`);
    }
    // Cubicles are 1.4 m wide and 2.1 m deep, between the swings of the doors at either end.
    if (kind === 'wash' && cubicles * 1.4 + 0.1 > x1 - x0 - (f.n === 1 ? 1.2 : 2.3) + 0.01) note(`${name} is too short for ${cubicles} cubicles`);
  });

  if (f.n <= BUILT) {
    const built = TOWER_PLANS[f.n - 1];
    for (const [name, x0, z0, x1, z1] of f.rooms) if (!built.some(room => room.rect.join() === [x0, z0, x1, z1].join())) note(`${name} differs from the finished map`);
    const here = y => y > (f.n - 1) * 4 && y < f.n * 4;
    f.cams = TOWER_MAP.depth.cameras.filter(c => here(c.position.y)).map(c => [c.position.x + 30, c.position.z + 20, c.lookAt.x + 30, c.lookAt.z + 20, c.label.replace(/^Floor \d /, '')]);
    f.mon = TOWER_MAP.depth.monitors.filter(m => here(m.position.y)).map(m => [m.position.x + 30, m.position.z + 20]);
    f.tall = TOWER_MAP.lockers.filter(l => l.hideable && here(l.front.y)).map(l => [l.front.x + 30, l.front.z - l.facing * 0.4 + 20]);
    f.art2 = TOWER_MAP.pictures.filter(p => here(p.position.y)).map(p => [p.position.x + 30, p.position.z + 20, p.facing.x !== 0]);
    f.small = f.rooms.filter(room => room[5] === 'locker').map(([name, x0, z0, x1, z1]) => [name, TOWER_MAP.lockers.filter(l => !l.hideable && here(l.front.y) &&
      l.front.x + 30 > x0 && l.front.x + 30 < x1 && l.front.z + 20 > z0 && l.front.z + 20 < z1).length]);
    for (const [name, , , , , , , counts] of f.rooms) {
      const [, x0, z0, x1, z1] = all[index(name)];
      const real = f.tall.filter(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1).length;
      if (real !== counts[1]) note(`${name} has ${real} tall lockers, not ${counts[1]}`);
      const desks = TOWER_MAP.desks.filter(({ center: c }) => here(c.y + 0.1) && c.x + 30 > x0 && c.x + 30 < x1 && c.z + 20 > z0 && c.z + 20 < z1).length;
      if (desks !== counts[0]) note(`${name} has ${desks} desks, not ${counts[0]}`);
    }
  } else {
    f.tall = f.rooms.flatMap(([name, , , , , , , [, tall]], i) => {
      const spots = ['N', 'S'].flatMap(side => stretches(i, side).flatMap(([a, b]) => Array.from({ length: Math.floor((b - a) / 1.2) }, (_, n) => point(i, side, n % 2 ? b - 0.5 - (n >> 1) * 1.2 : a + 0.5 + (n >> 1) * 1.2, 0.55))));
      if (spots.length < tall) note(`${name} has no wall for ${tall} tall lockers`);
      return spots.slice(0, tall);
    });
    f.art2 = f.pics.map(([name, side]) => { const i = index(name); const [a, b] = stretches(i, side)[0]; return [...point(i, side, (a + b) / 2, 0.2), side === 'E' || side === 'W']; });
    f.small = f.rooms.filter(room => room[5] === 'locker').map(([name]) => [name, SMALL]);
  }
  for (const [x, z, tx, tz, name] of f.cams) {
    const length = Math.hypot(tx - x, tz - z); const seen = new Set();
    for (let t = 0.3; t < Math.min(length, 8); t += 0.1) seen.add(lab[Math.floor((z + (tz - z) * t / length) / G) * NX + Math.floor((x + (tx - x) * t / length) / G)]);
    if (seen.size > 1) note(`camera ${name} looks into a wall`);
    const own = all[[...seen][0]];
    if (own && ['wash', 'locker'].includes(own[5])) note(`camera ${name} is in a private room`);
  }

  for (const [x, z] of f.mon) for (const { flat, line, at, wide } of f.doors) {
    if (Math.abs((flat ? x : z) - at) < wide / 2 + 0.6 && Math.abs((flat ? z : x) - line) < 1.5) note(`the CCTV monitor at ${x}, ${z} blocks a door`);
  }

  // A rough time for one seeker to walk the whole floor and check every hiding place once.
  let walk = 0; d = reach(lobby);
  for (const left = new Set(f.rooms); left.size;) {
    const next = [...left].sort((a, b) => d[middle(a)] - d[middle(b)])[0];
    walk += d[middle(next)] * G; left.delete(next); d = reach(middle(next));
  }
  const count = n => f.rooms.reduce((sum, room) => sum + room[7][n], 0);
  const area = f.rooms.reduce((sum, r) => sum + (r[3] - r[1]) * (r[4] - r[2]), 0) + lab.filter(l => l < 0).length * G * G;
  f.s = { rooms: f.rooms.length, area, desks: count(0), tall: f.tall.length, cubicles: count(2), cover: count(3) };
  f.s.search = walk / 5.5 + f.rooms.length * 3 + f.s.desks * 1.5 + f.s.tall * 2 + f.s.cubicles * 2 + f.s.cover;
  f.lab = lab;
}

const total = pick => F.reduce((sum, f) => sum + pick(f), 0);
const smallOf = f => f.small.reduce((sum, [, n]) => sum + n, 0);
const sums = { rooms: total(f => f.s.rooms), area: total(f => f.s.area), desks: total(f => f.s.desks), tall: total(f => f.s.tall), small: total(smallOf), cubicles: total(f => f.s.cubicles),
  cover: total(f => f.s.cover), cameras: total(f => f.cams.length), pictures: total(f => f.art2.length), minutes: Math.round(total(f => f.s.search) / 60) };
console.log(problems.join('\n') || 'All plan checks passed.');
console.log(sums);
for (const f of F) console.log(f.n, f.s, 'small', smallOf(f), 'cameras', f.cams.length, 'pictures', f.art2.length);

// ---------- Drawing ----------
const KINDS = { office: ['#f3dfc1', 'Office'], open: ['#fbefb0', 'Open plan'], meet: ['#cfe0f5', 'Meeting'], store: ['#dcd6cf', 'Storage'], locker: ['#f4b6a6', 'Locker room'], wash: ['#a8dfe0', 'Washroom'],
  tech: ['#d5cdec', 'Technical'], lounge: ['#cfe8c5', 'Lounge'], garden: ['#a9d694', 'Garden'], jail: ['#e0625a', 'Jail'], stair: ['#75828f', 'Stairs'], lift: ['#4b5560', 'Elevators'] };
const FLOORING = { corridor: ['#c9c0ae', 'Corridor tile'], open: ['#e6d3a3', 'Polished stone'], carpet: ['#8fa3b3', 'Carpet tile'], meet: ['#7f8fb5', 'Fine carpet'], parquet: ['#b98556', 'Parquet'], store: ['#a7a49e', 'Concrete tile'],
  locker: ['#8aa0a3', 'Rubber tile'], wash: ['#d6ecec', 'Small ceramic tile'], tech: ['#a79fc4', 'Access floor panels'], lounge: ['#d2ab7b', 'Vinyl plank'], garden: ['#9dbb84', 'Garden stone'], jail: ['#8a6f6b', 'Slate tile'] };
// Which flooring a room gets. Open halls for work get carpet tiles; only public ones get stone.
const flooring = (f, [name, , , , , kind]) => kind === 'office' ? (f.n === 3 && !/support|Assistant/.test(name) ? 'parquet' : name === 'Deputy office' ? 'parquet' : 'carpet')
  : kind === 'meet' ? (f.n === 3 || name === 'Conference room' ? 'parquet' : 'meet') : kind === 'open' ? (/Reception|Waiting/.test(name) ? 'open' : /Cafeteria/.test(name) ? 'lounge' : 'carpet') : kind;
const mark = {
  camera: (x, z, tx, tz) => { const a = Math.atan2(tz - z, tx - x); const p = t => `${(x + 2.6 * Math.cos(a + t)).toFixed(2)},${(z + 2.6 * Math.sin(a + t)).toFixed(2)}`; return `<polygon points="${x},${z} ${p(-0.45)} ${p(0.45)}" fill="#c2188b" opacity=".4"/><circle cx="${x}" cy="${z}" r=".45" fill="#c2188b"/>`; },
  monitor: (x, z) => `<rect x="${x - 0.45}" y="${z - 0.45}" width=".9" height=".9" fill="#111"/>`,
  tall: (x, z) => `<rect x="${x - 0.4}" y="${z - 0.4}" width=".8" height=".8" fill="#2b6cb0" stroke="#fff" stroke-width=".1"/>`,
  picture: (x, z, upright) => upright ? `<rect x="${x - 0.17}" y="${z - 0.65}" width=".34" height="1.3" fill="#7a3fb0"/>` : `<rect x="${x - 0.65}" y="${z - 0.17}" width="1.3" height=".34" fill="#7a3fb0"/>`,
};
function label([name, x0, z0, x1, z1, kind], extra) {
  const w = x1 - x0; const per = Math.max(4, Math.floor((w - 1) / 0.56)); const lines = [];
  for (const word of name.split(' ')) { const l = lines.length - 1; if (l >= 0 && `${lines[l]} ${word}`.length <= per) lines[l] += ` ${word}`; else lines.push(word); }
  if (extra) lines.push(...(extra.length <= per ? [extra] : extra.split(/ (?=lockers)/)));
  const size = Math.min(1, (w - 0.8) / Math.max(...lines.map(l => l.length)) / 0.56);
  return lines.map((line, n) => `<text x="${(x0 + x1) / 2}" y="${((z0 + z1) / 2 + (n - (lines.length - 1) / 2) * 1.15 + 0.35).toFixed(2)}" font-size="${size.toFixed(2)}" text-anchor="middle"${['jail', 'lift', 'stair'].includes(kind) ? ' fill="#fff" font-weight="700"' : ''}>${esc(line)}</text>`).join('');
}
function draw(f, floors) {
  let s = `<svg viewBox="-1 -1 62 42" role="img" aria-label="Floor ${f.n} ${floors ? 'flooring' : 'plan'}"><rect width="60" height="40" fill="${floors ? FLOORING.corridor[0] : '#fff'}"/>`;
  for (const room of f.all) {
    const [name, x0, z0, x1, z1, kind] = room;
    const color = floors ? FLOORING[flooring(f, room)]?.[0] ?? KINDS[kind][0] : KINDS[kind][0];
    s += `<rect x="${x0}" y="${z0}" width="${x1 - x0}" height="${z1 - z0}" fill="${color}" stroke="#222" stroke-width="${floors ? 0.12 : 0.22}"/>`;
    if (!floors) s += label(room, kind === 'locker' ? `${f.small.find(([n]) => n === name)[1]} small lockers` : '');
  }
  s += '<rect width="60" height="40" fill="none" stroke="#222" stroke-width=".5"/>';
  if (floors) return `${s}</svg>`;
  for (const { flat, line, at, wide, open } of f.doors) s += flat ? `<rect x="${at - wide / 2}" y="${line - 0.2}" width="${wide}" height=".4" fill="${open ? '#fff' : '#b4521e'}"/>` : `<rect x="${line - 0.2}" y="${at - wide / 2}" width=".4" height="${wide}" fill="${open ? '#fff' : '#b4521e'}"/>`;
  for (const [side, at] of f.n === 1 ? f.exits : []) s += side === 'S' ? `<rect x="${at - 1.5}" y="39.5" width="3" height="1" fill="#1f9d4d"/>` : `<rect x="${side === 'W' ? -0.5 : 59.5}" y="${at - 1.5}" width="1" height="3" fill="#1f9d4d"/>`;
  return `${s}${f.art2.map(p => mark.picture(...p)).join('')}${f.tall.map(p => mark.tall(...p)).join('')}${f.cams.map(c => mark.camera(...c)).join('')}${f.mon.map(m => mark.monitor(...m)).join('')}</svg>`;
}
const swatch = (color, text) => `<span><i style="background:${color}"></i>${text}</span>`;
const list = names => names.join(', ') || 'None';
const roomOf = (f, x, z) => f.all[f.lab[Math.min(NZ - 1, Math.floor(z / G)) * NX + Math.min(NX - 1, Math.floor(x / G))]]?.[0];
const tally = names => [...names.reduce((m, n) => m.set(n, (m.get(n) ?? 0) + 1), new Map())].map(([n, c]) => c > 1 ? `${n} (${c})` : n);
const PRIVATE = { wash: 'washrooms', locker: 'locker rooms' };
function facts(f) {
  const inRooms = f.cams.filter(([x, z]) => roomOf(f, x, z)).map(c => c[4]); const halls = f.cams.filter(([x, z]) => !roomOf(f, x, z)).map(c => c[4]);
  const rows = [
    ['Purpose', f.theme], ['Layout and routes', `${f.shape} Every room has at least two ways in, so no room is a dead end.`],
    ['Getting in and out', f.n === 1 ? `Exits: west, east and south. Two elevators by the main stairs, and stairs to the west and east.` : `Main, west and east stairs, and the two elevators. They are in the same place on every floor.`],
    ['Locker rooms', f.small.map(([n, c]) => `${n}: ${c} small lockers`).join('. ') + '. No big lockers.'],
    ['Big lockers', `${f.tall.length}: ${list(tally(f.rooms.flatMap(r => Array(r[7][1]).fill(r[0]))))}`],
    ['Washrooms', f.rooms.filter(r => r[5] === 'wash').map(r => `${r[0]}: ${r[7][2]} cubicles`).join('. ') + ', all in the new larger size.'],
    ['Hiding places', f.hiding], ['Posters and paintings', `${f.art2.length}. ${f.art}`], ['Flooring', f.flooring], ['Walls and ceilings', f.finish],
    ['CCTV', `${f.cams.length} cameras. Halls, exits and stairs: ${list(halls)}. Rooms: ${list(inRooms)}.${f.mon.length ? ` CCTV monitors: ${f.mon.length}.` : ''}`],
    ['No CCTV on purpose', `${Object.values(PRIVATE).join(' and ')} (private), and the smaller rooms, so hiders still have places nobody is watching.`],
  ];
  return `<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v[0].toUpperCase() + v.slice(1))}</dd></div>`).join('')}</dl>`;
}
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Office Building: five-floor plan</title><style>
:root{color-scheme:light}body{font:16px/1.5 system-ui,sans-serif;max-width:1280px;margin:0 auto;padding:24px 16px 60px;color:#1c1c1c;background:#f6f5f2}h1{margin:0 0 .2em}h2{margin:0 0 .4em;border-top:2px solid #222;padding-top:.6em}
section{margin:44px 0}svg{display:block;width:100%;height:auto;background:#fff}nav a{margin-right:16px}.key{margin:.5em 0;font-size:.92em}.key span{display:inline-block;margin:0 14px 6px 0}.key i{display:inline-block;width:14px;height:14px;border:1px solid #444;margin-right:5px;vertical-align:-2px}
.below{display:grid;grid-template-columns:3fr 2fr;gap:28px;margin-top:16px}@media(max-width:900px){.below{grid-template-columns:1fr}}dl{margin:0}dl div{display:grid;grid-template-columns:10em 1fr;gap:12px;padding:6px 0;border-bottom:1px solid #ddd9d0}@media(max-width:600px){dl div{grid-template-columns:1fr;gap:0}}dt{font-weight:600}dd{margin:0}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;background:#fff}td,th{border:1px solid #ccc;padding:6px 9px;text-align:right}td:first-child,th:first-child{text-align:left}h3{margin:0 0 .4em;font-size:1em}</style>
<h1>Office Building: five-floor plan</h1><p>Floors 1 to ${BUILT} are drawn from the finished map. The others are the approved plan and are not built yet. North is up, and every floor is 60 × 40 m.</p>
<nav>${F.map(f => `<a href="#floor-${f.n}">Floor ${f.n}</a>`).join('')}<a href="#building">Whole building</a></nav>
<p class="key">${Object.values(KINDS).map(([c, t]) => swatch(c, t)).join('')}${[['#fff', 'Corridor or open doorway'], ['#b4521e', 'Door'], ['#1f9d4d', 'Exit'], ['#2b6cb0', 'Big locker'], ['#c2188b', 'CCTV camera and direction'], ['#111', 'CCTV monitor'], ['#7a3fb0', 'Poster or painting']].map(([c, t]) => swatch(c, t)).join('')}</p>
${F.map(f => `<section id="floor-${f.n}"><h2>Floor ${f.n}: ${esc(f.t)}${f.n <= BUILT && !f.t.includes('(built)') ? ' (built)' : ''}</h2>${draw(f)}<div class="below">${facts(f)}<div><h3>Flooring</h3>${draw(f, true)}<p class="key">${[...new Set(['corridor', ...f.rooms.map(r => flooring(f, r))])].map(k => swatch(...FLOORING[k])).join('')}</p></div></div></section>`).join('')}
<section id="building"><h2>The whole building</h2><div class="scroll"><table><tr><th>Floor</th><th>Rooms</th><th>Walkable m²</th><th>Desks</th><th>Big lockers</th><th>Small lockers</th><th>Cubicles</th><th>Other cover</th><th>Cameras</th><th>Pictures</th></tr>
${F.map(f => `<tr><td>Floor ${f.n}</td>${[f.s.rooms, f.s.area, f.s.desks, f.s.tall, smallOf(f), f.s.cubicles, f.s.cover, f.cams.length, f.art2.length].map(n => `<td>${n}</td>`).join('')}</tr>`).join('')}
<tr><th>Total</th>${[sums.rooms, sums.area, sums.desks, sums.tall, sums.small, sums.cubicles, sums.cover, sums.cameras, sums.pictures].map(n => `<th>${n}</th>`).join('')}</tr></table></div>
<ul><li>Stairs and elevators line up on all five floors, so you always arrive in a place you know. Three staircases and two elevators mean no floor can be sealed off from one spot.</li>
<li>One seeker would need roughly ${sums.minutes} minutes to walk every floor and check every hiding place once, not counting small lockers. Two seekers splitting up would need about ${Math.round(sums.minutes / 2)} minutes, so a 15-minute round gives them time for one full check, while hiders can move to places already searched. This is an estimate, not a playtest.</li>
<li>Each floor has its own walking pattern: a ring, open halls with islands, a gallery with two wings, a street grid, and a stepped diagonal walkway.</li>
<li>Exit passes will be spread over all five floors, away from the exits. The exits stay on floor 1.</li></ul></section></html>`;
fs.writeFileSync(new URL('./plan.html', import.meta.url), page);
process.exitCode = problems.length ? 1 : 0;
