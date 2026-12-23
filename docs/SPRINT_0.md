# Sprint 0 foundation

## Package boundaries

- `packages/client` contains Vite, React menus and HUD, a Three.js scene and third-person camera, and a Colyseus client. The local player predicts movement using the shared Rapier controller, replays pending inputs after server acknowledgments, and smooths the rendered position. Remote avatars interpolate toward server snapshots.
- `packages/server` contains the Colyseus room, input and interaction validation, and the authoritative Rapier world. It applies at most one move per player per 30 Hz tick and sends state patches at 20 Hz. Room IDs are randomly generated ten-character invite codes, and rooms are private and capped at six seats.
- `packages/shared` contains plain TypeScript contracts, fixtures, the default map, Colyseus schema definitions, and the movement controller. Office Building is the default practice map. Toggle interactions are implemented. Inventory, capture, and rewards are shapes for future work.

Clients send an input sequence, movement axes, camera yaw, and sprint or sneak intent. The server owns player position and interaction state. Interaction requests carry an object ID. The server checks range and line of sight before toggling the beacon. Room state lives in memory and is lost when the room empties or the server restarts.

## Map contract

- Distances are in metres with Y up. A box uses a center position and full dimensions. Spawn positions are the player’s feet. At yaw zero, forward is negative Z.
- Give each box and interaction a unique ID. Provide at least six spawns clear of solid geometry. Keep stairs shallow enough for the current controller’s 0.25 m step height and give each step at least 0.34 m of tread.
- The same solid boxes build the Three.js meshes and the server and client Rapier colliders. Decorative scene primitives do not add collision. An interaction has an ID, label, position, and supported kind. The shipped beacon uses the toggle kind.
- Interactive lockers are listed in the map's optional `lockers` field and built with `lockerGrid` or `lockerCabinet`, which also return their shelf and wall boxes. Their doors are drawn by the client and have no collider. See [Lockers, items and inventory](LOCKERS.md).
- Room doors are listed in the map's optional `doors` field and built with `doorway`. Unlike locker doors, room doors are solid: the server and each client give every door panel a collider that turns with it. See [Doors and interaction](DOORS.md).
- Elevators are listed in the map's optional `elevators` field (`ElevatorSpec`). Each also needs its shaft solids from `elevatorShaft` and a hole cut in every floor slab it passes through. The car, its doors and each floor's landing doors are colliders that the server and each client move. See [Elevators](ELEVATORS.md).
- Desks a player can hide under are listed in the map's optional `desks` field and built with `workstation`, which also returns the desk's and chair's solids. See [Desks](DESKS.md).
- Optional `barriers` are invisible boxes that only confined (jailed) players collide with. They never block other players or sight. Office Building puts one in each jail doorway with `doorwayBarrier`.
- `depth.cameras` are fixed security cameras (position, aim point, optional `fov` of 10–150°). `depth.monitors` are the screens where players watch them. See [CCTV](CCTV.md).
- `validateMap` checks basic geometry, IDs, and spawn overlaps, and the server rejects an invalid startup map. Use the fixture preview and walk the routes in a room to check traversability, visibility, and interaction placement. Automated physics and multiplayer checks use minimal test-only geometry. The browser smoke test opens the current default and checks room flow independently of the layout.

## Local and staging

`pnpm dev` serves Vite on port 5173 and the game on port 2567. LAN testers use the host’s IP in the browser. If the API runs on a different address or port during development, set `VITE_SERVER_URL` before starting Vite.

The [Dockerfile](../Dockerfile) builds and serves both UI and WebSockets from one Node process. Run it as one instance and configure a TLS reverse proxy to forward HTTP and WebSocket upgrades to the same port. The built client uses the page’s origin.

```sh
docker build -t hop-staging .
docker run --rm -p 127.0.0.1:2567:2567 hop-staging
curl --fail http://localhost:2567/healthz
```

The health check should return `{"status":"ok"}`; a nonzero curl exit or failed WebSocket room creation means the deployment is unhealthy.

## Known limits

The yard uses keyboard and mouse controls and simple procedural geometry. Sneak lowers movement speed and the visible avatar while the collision capsule keeps its standing height. Players pass through each other and collide with the map. Invite codes provide room access without player accounts. Reloading or losing a connection requires rejoining. Sprint 0 does not persist room state or implement roles, capture, inventory, or rewards.
