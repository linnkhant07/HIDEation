# HOP

**Hide or get Punished** is a browser-based 3D hide-and-seek game for five to six players by Linnkar Studios. Sprint 0 provides the multiplayer Office Building with private invitation codes and a synchronized training beacon.

## Run locally

Use Node.js 22.12+ on the 22.x line, or Node.js 24+, and pnpm 10.34.9.

```sh
./scripts/setup-dev.sh
pnpm dev
```

Open [localhost:5173](http://localhost:5173), create a private room, and share its code with up to five guests. Use WASD to move, click the 3D view once to look with the mouse (Escape releases it and opens the menu) or use the arrow keys, Shift to sprint, C to sneak, E or left click to use whatever the prompt shows (doors, lockers, stations, rescue, exits), H to hide in or leave a large office locker, F to tag the hider under the center dot as a seeker, Tab for the inventory, hold Left Alt to look around without turning your body, V to switch between first and third person, and Enter to chat with everyone in the room. The development game server listens on port 2567.

For LAN play, open `http://<host-lan-ip>:5173` on each device and join using the room code. The devices must be on the same network and able to reach TCP ports 5173 and 2567. The browser uses the page’s hostname for the game server.

## Verify

| Command | Expected result |
| --- | --- |
| `pnpm typecheck` | Workspace and test type checks exit 0. |
| `pnpm test` | Vitest reports passing physics and six-client multiplayer scenarios on test-only geometry. A failed assertion or missing suite exits nonzero. |
| `pnpm test:e2e` | Playwright reports passing Chromium tests. A failed browser assertion exits nonzero. |
| `pnpm build && pnpm start` | The built UI and WebSocket server run together on port 2567. `GET /healthz` returns HTTP 200. |

- [Ark’s onboarding and Sprint 1 handoff](docs/ARK_ONBOARDING.md)
- [Architecture, map contract, and staging](docs/SPRINT_0.md)
- [Engineering conventions](AGENTS.md), [agent tooling](docs/AGENT_TOOLING.md), and [dependency pins](docs/tooling-manifest.json)

The [Sprint 1A match engine](docs/SPRINT_1A.md) runs in a separate hunt room on a fixture map and can be exercised with the SDK test clients.

[Sprint 2 game depth](docs/SPRINT_2.md) adds two practice and match minigames, powers, tagging, and blackout on the fixture and Office Building.

[Match lobby](docs/LOBBY.md) covers gathering players, teams, settings and what happens from Start Game until everyone is back.

[Office Building](docs/OFFICE_TOWER.md): the main map, five floors and a rooftop. Choose it after Create Private Room or Practice. The original map stays available as Test Map.

[Test Map rooms and walls](docs/OFFICE_MAP.md): every room is enclosed from floor to ceiling. Read it before adding a room.

[Lockers, items and inventory](docs/LOCKERS.md): every Office Building locker can be opened and searched, and players can hide in the tall office lockers with H. Press Tab for the inventory.

[Desks](docs/DESKS.md): every Office Building desk has a chair, and players can hide under any desk with H. The hider lies under it for everyone to see, partly screened by the chair.

[Characters](docs/CHARACTER.md): customizing on the menu, what a player's look may be, name tags, name rules, and how to add more characters and choices.

[Doors and interaction](docs/DOORS.md): Office Building rooms have solid doors that anyone can open and close. E and left click share one interaction system.

[CCTV](docs/CCTV.md): walk up to the monitor in the first-floor jail and press E or left click to watch four live security cameras and turn them with W A S D. Jailed hiders can walk inside the jail but cannot leave it.

[Elevators](docs/ELEVATORS.md): two elevators in the north-east corner of Office Building serve all three floors. Look at a call button on any landing and press E, step in, and press a floor button beside the doors. A blackout stops them where they are.

[First-person camera and free look](docs/CAMERA.md): hold Left Alt to look around while walking straight on. Limits are in `packages/shared/src/look.ts`.

[Sprint 3A voice and private playtesting](docs/SPRINT_3A.md) covers proximity chat, radio, reconnects, and HTTPS staging.
