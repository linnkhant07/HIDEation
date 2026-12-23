# Sprint 3A voice and private playtesting

Choose **Join voice** in an Office Building or fixture room and grant microphone access. The microphone starts only after this action. **Mute mic** stops sending audio and **Leave voice** closes the audio connections.

- Proximity voice fades up to 9 m and cuts across a height difference of 1.75 m. Free players and prisoners have separate proximity groups.
- During a hunt, hiders can earn a radio through a puzzle. Choose **Use radio** to transmit to equipped hiders only, including between jail and the rest of the map. Equipped hiders can receive radio calls while using proximity voice. Seekers have no radio access. Escaped players and seekers during the head start are outside the hunt's voice routes.
- Reconnecting within 25 seconds preserves the room seat, player, team, and carried items. A network interruption reopens voice when reconnecting. A page reload restores the game seat and asks you to join voice again. Explicitly leaving releases the seat.

Colyseus authorizes links by server position, team, jail status, radio ownership, and room membership. It rejects stale and unauthorized offers and ICE candidates. Browsers exchange encrypted WebRTC audio over authorized links. This keeps media out of the game server and adds no provider credentials for local tests. Peer-to-peer voice can expose network addresses to connected peers. Configure TURN for players behind restrictive networks.

## Private HTTPS staging

Build once and run one game instance so its in-memory rooms stay on the same process. Use an HTTPS reverse proxy or tunnel that forwards WebSocket upgrades.

```sh
pnpm build
export HOP_PLAYTEST_KEY="$(openssl rand -hex 24)"
export HOST=127.0.0.1 PORT=2567
pnpm start
```

Use the existing Dockerfile for a portable origin. Keep the container's default bind address and put its port behind the HTTPS proxy. Pass the invite key and TURN secret through the hosting platform's secret store. The browser needs `https://` or localhost to open a microphone. Share the HTTPS address with the fragment `#playtest=<invite-key>` only with invited players. The browser removes that fragment after reading it and uses the key for matchmaking. Everyone still needs the host's room code to join. Restart with a new key to rotate the invite. Keep the key and TURN secret out of source control.

Set `HOP_STUN_URL` for Internet peer discovery. For a TURN relay with shared-secret authentication, set `HOP_TURN_URL` to its TURN URL or comma-separated URLs and set `HOP_TURN_SECRET` to its shared secret. The game issues hour-long relay credentials to opted-in room participants. A temporary tunnel needs the game server and tunnel process to stay online.

Verify that `GET /healthz` returns `{"status":"ok"}` through HTTPS, then create a room with the invite and join from another browser. A non-200 health response or a failed WebSocket join blocks the playtest. Use `pnpm test` for routing, reconnect, and gameplay regressions, and `pnpm test:e2e` to check received audio and distant silence in Chromium. The audio test feeds a generated tone into two real browser WebRTC connections.
