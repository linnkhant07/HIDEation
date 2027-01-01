// The built game with its Office Building practice rooms starting on another level, for measuring and browser tests:
// `HOP_LEVEL=<1-6> PORT=<port> node scripts/level-server.mjs` (6 is the rooftop). HOP_SPAWNS overrides where, as
// `x,z;x,z` in plan coordinates (0-60 by 0-40), one for each player in the order they join.
import { TOWER_MAP, floorY } from '../packages/shared/dist/index.js';
import { createServer } from '../packages/server/dist/server.js';

const SPOTS = { 1: '26.6,19', 2: '18.5,7.6', 3: '30,11', 4: '31.5,11.5', 5: '35,28.2', 6: '27,21.6' };
const level = Number(process.env.HOP_LEVEL ?? 1);
const spots = (process.env.HOP_SPAWNS ?? SPOTS[level]).split(';').map(spot => spot.split(',').map(Number));
const spawns = TOWER_MAP.spawns.map((spawn, i) => spots[i] ? { x: spots[i][0] - 30, y: floorY(level) + 0.06, z: spots[i][1] - 20 } : spawn);
const { server } = await createServer({
  serveClient: true, practiceSeats: 6, lockerItemChance: 1, storageItemChance: 1, towerMap: { ...TOWER_MAP, spawns },
});
await server.listen(Number(process.env.PORT ?? 4876), '127.0.0.1');
console.log(`Level ${level} on http://127.0.0.1:${process.env.PORT ?? 4876}`);
