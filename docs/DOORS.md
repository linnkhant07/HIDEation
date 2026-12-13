# Doors and interaction

Office Tower has 21 room doors: offices 101–104 and 201–204, the jail (north, south and east), the Floor 2 locker room (north and east), and desk rooms 301–304 (main and side door each). Doors have no locks. Every player on either team can open and close any door while they are free to act, with the same conditions as lockers. Seekers cannot use doors during the head start. Ark owns the door layout. Linn reviews the server rules, physics and synchronized state.

## One interaction system

E and left click do exactly the same thing everywhere. The prompt at the bottom of the screen always says what that is:

| Target | Prompt |
| --- | --- |
| Closed door | `Press E / Left Click to Open Door` |
| Open door | `Press E / Left Click to Close Door` |
| Closed locker | `Locker 01 - Press E / Left Click to Open` |
| Open locker | `Locker 01 - Press E / Left Click to Close` |
| Item in an open locker | `Small Package - Press E / Left Click to Pick Up` |
| Puzzle station | `Codeword - Press E / Left Click to Play` |
| CCTV monitor | `Press E / Left Click to Access CCTV` ([CCTV](CCTV.md)) |
| Elevator call button | `Left Elevator - Press E / Left Click to Call` ([Elevators](ELEVATORS.md)) |
| Inside an elevator car | `Press E / Left Click to Use Elevator Panel` |
| Exit pass (match) | `Pass - Press E / Left Click to Pick Up` |
| Confiscated pass (match) | `Confiscated Pass - Press E / Left Click to Recover` |
| Rescue post (match) | `Sam - Press E / Left Click to Rescue` |
| Open exit (match) | `East Exit - Press E / Left Click to Escape` (or `East Exit`, `Find a pass to escape`) |

- What the center dot is on wins: an aimed door or locker always comes before something that is merely nearby. With nothing aimed at, the game offers the nearest usable thing in reach that you face. Doors count as nearby from 1.6 m.
- Each press runs one action. Pressing E and left click together, or twice within 0.2 s, counts once.
- Click the 3D view once to grab the mouse for looking around. That first click only grabs it and never uses anything. While the mouse is grabbed, every left click is a use. Press Escape to release the mouse. If the browser won't grab the mouse, left click uses straight away and dragging turns the camera.
- Right click does nothing in the game and never opens the browser menu over it.
- F stays the seeker's tag (or splash) key. E and left click never tag.
- The old separate buttons (Play Codeword, Pick up pass, Recover, Rescue, Escape) are gone. Name-tag capture still uses its code form.

## How doors behave

- A door turns 90° into its room in 0.9 s. It is solid the whole time: closed, moving and open. The server and every client give each door panel a collider that turns with it.
- A door ignores presses while it swings. If it stopped because someone was in the way, a press sends it back.
- When a door swings into a player, it pushes them aside a few centimetres per tick, using the same movement rules as walking. The push slides along walls and can never move a player through a wall, another door or furniture.
- If the player cannot move (for example pinned in a corner), the door stops where it is instead of forcing through. It continues once the way is clear, or it can be closed again.
- Every door closes at the start of each round, after players are placed.

Single doors are 1.0 m wide (desk-room side doors 1.1 m). Open, that leaves about 0.95 m to walk through, for a player 0.62 m wide. A wall strip (lintel) fills the doorway above the 2.1 m door. Double doors are supported (`style: 'double'` in `doorway`): both panels open and close together as one door. No room uses them yet.

## Files

| Part | Owner file |
| --- | --- |
| Door shape, swing math, prompts, request format | [doors.ts](../packages/shared/src/doors.ts) |
| Which doorways have doors, hinge side, lintels | [office-map.ts](../packages/shared/src/office-map.ts) (`wallRun`, `room`) |
| Door colliders, push and sight checks | [physics.ts](../packages/shared/src/physics.ts) (`setDoorAngle`, `doorOverlap`, `shove`) |
| Synchronized state: `doors` (open, angle, by) | [state.ts](../packages/shared/src/state.ts) |
| Server rules: reach, permission, swing, push, stop when blocked, round reset | [server doors.ts](../packages/server/src/doors.ts) |
| Door look (swap this for handles, knobs, windows, per-room styles) | [door-model.ts](../packages/client/src/door-model.ts) |
| Door animation and highlight | [door-view.ts](../packages/client/src/door-view.ts) |
| Targeting, priority and the E / left click input | [interaction.ts](../packages/client/src/interaction.ts) and [play.ts](../packages/client/src/play.ts) |

Clients send `door` messages: `{ kind: 'toggle', doorId }`. The server owns every change and moves each door a little every tick.

To add a door, give the doorway in `office-map.ts` a `label` (and optionally `hinge: 1` to hinge on the other jamb). `pnpm test` fails if the door would swing into a wall, furniture, another door, a spawn point or a match anchor.

## Verification

- `tests/doors-map.test.ts`: 21 single doors, every swing clear of walls, furniture and other doors, at least 0.9 m to walk through, no spawn or anchor in a swing path.
- `tests/doors.test.ts`: real physics. A closed door blocks walking and an open one lets you through. The open panel is still solid, and presses are ignored mid-swing. A player in the swing path is pushed gently (never more than 12 cm a tick), and a pinned player stops the door. Doors are independent, and bad requests are rejected.
- `tests/doors-room.test.ts`: networked rooms. Doors are shared between players, reach is checked, both teams can use doors, seekers can't during the head start, and doors close for a new round.
- `tests/interaction.test.ts`: aimed beats nearby, facing and range, one action per input, and door aiming in first and third person.
- `pnpm test:e2e`: in a browser, walks through two jail doors and two office doors in both camera views, opening them with E and left click, and starts the puzzles with E and left click.
