# Sprint 3A voice and private playtesting

Choose **Join voice** in an Office Building or fixture room and grant microphone access. The microphone starts only after this action. **Mute mic** stops sending audio and **Leave voice** closes the audio connections.

- Proximity voice fades up to 9 m and cuts across a height difference of 1.75 m. Everyone nearby hears everyone else, whatever their team, and prisoners talk to each other and to anyone near the jail.
- Walkie-talkies have one channel per team. Seekers carry one from the start of the round, including while held during the head start, when they cannot be heard nearby. Hiders earn theirs through a puzzle. Choose **Use walkie-talkie** to transmit only to your team's equipped players, anywhere on the map. Escaped players are outside the hunt's voice routes.
- Everyone in voice stays linked, and each browser sends its microphone only on the routes the server gives it, so walking into range is heard at once. A link that fails is started again automatically.
- Reconnecting within 25 seconds preserves the room seat, player, team, and carried items. A network interruption reopens voice when reconnecting. A page reload restores the game seat and asks you to join voice again. Explicitly leaving releases the seat.

Colyseus computes routes from server position, team, radio ownership, and room membership, and rejects stale offers and ICE candidates. Browsers exchange encrypted WebRTC audio over authorized links. This keeps media out of the game server and adds no provider credentials for local tests. Peer-to-peer voice can expose network addresses to connected peers. Configure TURN for players behind restrictive networks.

## Private HTTPS staging

Build once and run one game instance so its in-memory rooms stay on the same process. Use an HTTPS reverse proxy or tunnel that forwards WebSocket upgrades.

```sh
pnpm build
export HOP_PLAYTEST_KEY="$(openssl rand -hex 24)"
export HOST=127.0.0.1 PORT=2567
pnpm start
```

Use the existing Dockerfile for a portable origin. Keep the container's default bind address and put its port behind the HTTPS proxy. Pass the invite key and TURN secret through the hosting platform's secret store. The browser needs `https://` or localhost to open a microphone. Share the HTTPS address with the fragment `#playtest=<invite-key>` only with invited players. The browser removes that fragment after reading it and uses the key for matchmaking. Everyone still needs the host's room code to join. Restart with a new key to rotate the invite. Keep the key and TURN secret out of source control.

The server hands browsers Google's public STUN server for Internet peer discovery unless `HOP_STUN_URL` names another one; set it to `none` for an offline LAN. For a TURN relay with shared-secret authentication, set `HOP_TURN_URL` to its TURN URL or comma-separated URLs and set `HOP_TURN_SECRET` to its shared secret. The game issues hour-long relay credentials to opted-in room participants. A temporary tunnel needs the game server and tunnel process to stay online.

Verify that `GET /healthz` returns `{"status":"ok"}` through HTTPS, then create a room with the invite and join from another browser. A non-200 health response or a failed WebSocket join blocks the playtest. Use `pnpm test` for routing, reconnect, and gameplay regressions, and `pnpm test:e2e` to check received audio and distant silence in Chromium. The audio test feeds a generated tone into two real browser WebRTC connections.
