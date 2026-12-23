# CCTV

Office Building has four security cameras and one CCTV monitor. The monitor stands against the west wall of the first-floor jail. CCTV is only reachable by walking up to the monitor and pressing E or left click: there is no menu button, keyboard shortcut or remote access. Ark owns the camera and monitor placement and the jail layout. Linn reviews the server rules, physics and synchronized state.

## Using it

1. Stand within reach of the monitor (2.4 m from your chest, with a clear line to the screen) and point the center dot at its screen. The prompt reads `Access CCTV`. Turned away from it, nothing is offered and the server refuses.
2. Press E or left click. The screen opens on Camera 01.
3. Switch with **← Previous camera** / **Next camera →** or the left and right arrow keys. Switching wraps from the last camera to the first.
4. Turn the camera you are watching with **W A S D**: A and D pan left and right, W and S tilt up and down. Hold a key to keep turning, at 30° a second, until the camera reaches its limit.
5. Leave with **Exit CCTV** or Escape.

## Turning cameras

Every camera turns up to 25° left or right of its starting direction and 15° up or down. A camera can set its own limits with `pan` and `tilt` (degrees each way) in its entry in [office-map.ts](../packages/shared/src/office-map.ts); the map check allows pan 0–60° and tilt 0–45°.

There is one direction per physical camera, kept by the server and shared with everyone. When one viewer turns Camera 02, every viewer of Camera 02 sees the feed turn, and every player in the building sees the camera's head turn on its mount. If two viewers hold opposite keys at once, the turns cancel and the camera holds still rather than jittering. The server ignores anything other than -1, 0 or 1 for each axis.

Releasing every key, switching camera, leaving CCTV, a blackout or a disconnect stops that viewer's turning. The camera stays pointing where it was left until the next round, when every camera returns to its starting direction.

Your own screen starts turning the moment you press a key and catches up with the server's direction within a fraction of a second, so turning feels immediate even with network delay.

Settings: `CCTV_PAN`, `CCTV_TILT` and `CCTV_TURN_SPEED` in [cctv.ts](../packages/shared/src/cctv.ts).

While watching you stand still: movement keys, doors, lockers and puzzles are ignored. Other players see you standing at the monitor. The game's own panels are hidden behind the CCTV screen.

The top bar shows a blinking REC mark, the camera number and name (`Camera 02 · Ground Floor Corridor`), `2 / 4`, and the time.

## Who can use it

| Situation | CCTV |
| --- | --- |
| Practice room, or before and after a match | Anyone at the monitor |
| Free hider during a match | Yes |
| Seeker during a match | Yes, after the head start |
| Jailed hider | Yes, from inside the jail |
| Stunned or escaped player | No |
| During a blackout | No one. Open feeds close, and the monitor refuses until it ends |

Free hiders can use the monitor, as agreed for this feature. To limit it to jailed hiders and seekers, change `cctvAccess` in [hunt-room.ts](../packages/server/src/hunt-room.ts) and the matching client check in [cctv-ui.tsx](../packages/client/src/cctv-ui.tsx).

## Cameras

Each camera is a small white box on the wall or ceiling with a red light on top. The light is on only while at least one player watches that camera.

| # | ID | Name | Position (x, y, z) | Looks at | Field of view |
| --- | --- | --- | --- | --- | --- |
| 01 | `cam-lobby` | Ground Floor Lobby | 9, 3.1, 14.1 (south-east corner, by the entrance) | -3, 0.5, 6.5 | 75° |
| 02 | `cam-corridor` | Ground Floor Corridor | 19.1, 3, -4.5 (east wall) | -12, 0.8, -4.5 | 60° |
| 03 | `cam-floor2` | Second Floor Hall | 15, 7, -5.3 | -4, 4.3, 6 | 70° |
| 04 | `cam-floor3` | Third Floor Aisle | 0, 10.8, -14.1 (north wall) | 0, 8.3, 8 | 65° |

Floors are at y = 0, 4 and 8. Yaw 0 faces -z (north).

The feed is drawn from the camera's exact position and direction, every frame, using the same 3D scene as the game, so players move in it live. The camera's own body is hidden while you look through it.

## The jail

The jail is now 9.5 × 8 m (x -13.5 to -4, z -3 to 5). Its doors stay where they were: north and south at x = -8, east at z = 0.5. Inside are the bench, the monitor desk and an equipment rack. The rescue post and release point sit just outside the south door.

Jailed hiders can walk anywhere inside the jail but cannot leave it. Each jail doorway has an invisible **barrier**: a wall that only jailed players collide with. It blocks them whether the door is open or shut. Everyone else walks through the doorways normally, and barriers never block sight. Seekers are not restricted. Rescue still moves the hider out.

## Multiplayer

- The server owns every session: which player watches which camera from which monitor. Each player has their own session, so several players can watch different cameras, or the same one, at once.
- The red lights come from a synchronized count of viewers per camera (`state.cctv`). The server recomputes the counts from the sessions after every change, never adjusting them by hand, so a light can't get stuck on.
- A session ends when the player exits, disconnects, walks or is moved away from the monitor (capture, rescue, respawn), loses access (stunned, escaped), when a blackout starts, or when a new round starts. Every ending recomputes the lights.
- Player positions already reach every client, so each client draws the feed itself. Opening and switching are instant locally and confirmed by the server.

Clients send `cctv` messages: `{ kind: 'open', monitorId }`, `{ kind: 'select', cameraId }` and `{ kind: 'close' }`. The server replies with `{ open: true, monitorId, cameraId }` or `{ open: false, reason }`, where the reason is `closed`, `blackout`, `lost-access` or `denied`. A second `open` while watching repeats the current view.

The old remote CCTV (the `camera` depth request and the CCTV button in Match tools) is removed.

## Adding a camera or monitor

Add an entry to `depth.cameras` in [office-map.ts](../packages/shared/src/office-map.ts):

```ts
{ id: 'cam-stairs', label: 'West Stairs', position: position(-18, 3, 10), lookAt: position(-17, 0, 0), fov: 70 },
```

The order of the list is the switching order. `fov` is optional (10–150°, default 70). Nothing else needs changing: the server, the lights and the switcher pick it up. Add the area it must see to `tests/cctv-map.test.ts`, which checks that each camera sits clear of walls and sees its targets.

To add a monitor, add an entry to `depth.monitors` (`id`, `label`, `position` of the screen, `facing` as a unit vector) and a desk with `monitorDesk(monitor)` in `solids`. Any monitor shows every camera.

`pnpm test` rejects duplicate IDs, a monitor without a unit facing, or a field of view out of range.

## Files

| Part | Owner file |
| --- | --- |
| Request and status formats, prompt, switching order, viewer counts, monitor desk | [cctv.ts](../packages/shared/src/cctv.ts) |
| Camera and monitor anchors (`CameraAnchor`, `MapDepth.monitors`) | [depth.ts](../packages/shared/src/depth.ts) |
| Camera, monitor, jail and barrier placement | [office-map.ts](../packages/shared/src/office-map.ts) |
| Barriers (`MapDefinition.barriers`) | [contracts.ts](../packages/shared/src/contracts.ts), [doors.ts](../packages/shared/src/doors.ts) (`doorwayBarrier`), [physics.ts](../packages/shared/src/physics.ts) |
| Synchronized viewer counts (`state.cctv`) | [state.ts](../packages/shared/src/state.ts) |
| Sessions, cleanup and lights | [server cctv.ts](../packages/server/src/cctv.ts) |
| Who may watch, who is confined | [practice-room.ts](../packages/server/src/practice-room.ts), [hunt-room.ts](../packages/server/src/hunt-room.ts) |
| CCTV screen, prompt, buttons and keys | [cctv-ui.tsx](../packages/client/src/cctv-ui.tsx) |
| Camera and monitor looks (swap these for final models) | [cctv-models.ts](../packages/client/src/cctv-models.ts) |
| Drawing the feed from the camera | [yard.ts](../packages/client/src/yard.ts) |

## Verification

- `tests/cctv-rules.test.ts`: the prompt text, numbering and wrap-around, and lights for one viewer, switching, several viewers on one camera, the last viewer leaving, and disconnects. Sessions end on blackout, lost access, walking away, being moved and a new round. Opening needs the monitor and access.
- `tests/cctv-map.test.ts`: four named cameras, each clear of walls and seeing its area. The jail is the new size with its doors on the same lines, and the monitor is reachable. Jailed players can't leave through any open jail doorway, free players can, and jailed players still walk around inside.
- `tests/cctv-room.test.ts`: real networked rooms. Three players watch three different cameras and every client sees the same lights. Remote and far-away requests are refused. Watchers stand still, and the lights follow switching, exiting and disconnects. In a match, free hiders, seekers and jailed hiders can watch. Capture ends a session, and a blackout closes every feed and blocks reopening.
- `tests/cctv-models.test.ts`: each camera model sits at its anchor with the lens aimed at its target. Lights follow the viewer counts, and only the camera being looked through is hidden.
- `tests/hunt.test.ts`: a jailed hider can walk inside the cell but not out through its open front.
- `pnpm test:e2e` (`opens the jail CCTV only at its monitor…`): in a browser, no prompt away from the monitor. Walk into the jail, open with E, switch through all four cameras with the buttons and arrows, exit with Escape, reopen with left click, and close with Exit. Screenshots of each feed are saved in `test-results/`.
