import { createServer } from './server.js';

const port = Number(process.env.PORT ?? 2567);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
const host = process.env.HOST ?? '0.0.0.0';
const seekerSetting = process.env.HOP_SEEKERS;
const lockerSetting = process.env.HOP_LOCKER_ITEM_CHANCE;
const storageSetting = process.env.HOP_STORAGE_ITEM_CHANCE;
const seatSetting = process.env.HOP_PRACTICE_SEATS;
const { server } = await createServer({
  serveClient: process.env.HOP_SERVE_CLIENT === '1',
  playtestKey: process.env.HOP_PLAYTEST_KEY,
  huntRules: seekerSetting === undefined ? undefined : { seekers: Number(seekerSetting) },
  lockerItemChance: lockerSetting === undefined ? undefined : Number(lockerSetting),
  storageItemChance: storageSetting === undefined ? undefined : Number(storageSetting),
  practiceSeats: seatSetting === undefined ? undefined : Number(seatSetting),
});
await server.listen(port, host);
console.log(`HOP listening on http://${host}:${port}`);
