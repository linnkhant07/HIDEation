# Doors and interaction

Office Tower has 21 room doors: offices 101–104 and 201–204, the jail (north, south and east), the Floor 2 locker room (north and east), and desk rooms 301–304 (main and side door each). Doors have no locks. Every player on either team can open and close any door while they are free to act, with the same conditions as lockers. Seekers cannot use doors during the head start. Ark owns the door layout. Linn reviews the server rules, physics and synchronized state.

## One interaction system

Every object is used the same way: **point the center dot at it, then press E or left click.** Both do exactly the same thing.

A prompt appears under the dot only while all of these are true:

- The dot is on the object. The first thing the dot hits decides, so nothing behind a wall, a closed door or an elevator car can be targeted.
- The object is within reach: 2.4 m from your chest to the point the server measures from (a door's middle, a locker's front, a button).
- The object is in front of you. Nothing behind you is ever offered, even in third person, where the camera sits behind you.
- The object can be used right now.

Looking away, stepping out of reach or losing sight removes the prompt at once, and E and left click then do nothing. There is no "nearby" fallback. The label changes as soon as the object does, for example from Open Door to Close Door.

Prompts name the action only. A smaller grey line under it can add detail, such as the locker's name or the item inside:

| Target | Prompt | Detail line |
| --- | --- | --- |
| Closed door | `Open Door` | |
| Open door (aim at the swung door) | `Close Door` | |
| Closed locker | `Open Locker` | `Room 102 Locker` |
| Open locker | `Close Locker` | `Room 102 Locker · Empty` |
| Item in an open locker | `Pick Up` | `Small Package` |
| Puzzle station | `Play Codeword` / `Play Minesweeper` | |
| CCTV monitor | `Access CCTV` ([CCTV](CCTV.md)) | |
| Elevator call button | `Call Elevator`, or `Elevator Called` (greyed) once waiting | `Left Elevator` ([Elevators](ELEVATORS.md)) |
| Floor button inside a car | `Select Floor 2`, or `Floor 2 Selected` (greyed) | |
| Door buttons inside a car | `Open Doors` (not while moving) / `Close Doors` (only while open) | |
| Training switch | `Turn On` / `Turn Off` | the switch's name |
| Exit pass (match) | `Pick Up` | `Pass` |
| Confiscated pass (match) | `Recover Pass` | |
| Rescue post (match) | `Rescue Sam` | |
| Open exit (match) | `Escape` | `East Exit` |
| Open exit without a pass (match) | `East Exit` (greyed, does nothing) | `Find a pass to escape` |

Greyed prompts are information only: E and left click do nothing on them. Unpowered elevator buttons (in a blackout) show no prompt at all.

The server checks every use again: the player must be free to act, within reach, with a clear line of sight, and **facing** the object (within 75° of where they look, allowing for the time the request takes to arrive). The server cannot see the center dot, so a client that asks to use something behind the player or through a wall is refused. Captures and powers keep their own range checks.

The aim boxes for objects without a mesh of their own (monitors, buttons, stations, posts, exits, switches) are invisible boxes the size of the drawn object. They are set in the code that offers each action: [play.ts](../packages/client/src/play.ts), [cctv-ui.tsx](../packages/client/src/cctv-ui.tsx) and [depth-ui.tsx](../packages/client/src/depth-ui.tsx). The one aiming ray is in [aim.ts](../packages/client/src/aim.ts), the reach rule in [interaction.ts](../packages/client/src/interaction.ts), and the facing rule shared with the server in [reach.ts](../packages/shared/src/reach.ts).

- Each press runs one action. Pressing E and left click together, or twice within 0.2 s, counts once.
- Click the 3D view once to grab the mouse for looking around. That first click only grabs it and never uses anything. While the mouse is grabbed, every left click is a use. Press Escape to release the mouse. If the browser won't grab the mouse, left click uses straight away and dragging turns the camera.
- Right click does nothing in the game and never opens the browser menu over it.
- F stays the seeker's tag (or splash) key. E and left click never tag.
- The old separate buttons (Play Codeword, Pick up pass, Recover, Rescue, Escape) and the elevator panel pop-up are gone. Name-tag capture still uses its code form.
- Match posts (puzzle stations, the rescue post, the confiscated-pass point in the Floor 2 locker room, exits) are kiosks standing on the floor. Their use point is at the top, 1 m up.

## How doors behave

- Room doors swing both ways, 90° in 0.9 s, **away from whoever opens them**: from the hallway a door opens into the room, and from inside the room it opens out into the hallway. This applies to every room door in the tower, jail doors included; lockers and elevators keep their own doors.
- The server decides the direction from where the player is standing, never from where they look. A player more than 5 cm into the room from the middle of the wall counts as inside. A player in the doorway itself counts as outside, so the door opens into the room.
- The direction is chosen only when a fully shut door starts to open. Closing, from either side, always brings it back the way it came; it never swings through shut to the other side. A door held part-way by a player keeps its direction.
- The shared `angle` carries the direction: positive is open into the room, negative is open out of it. Every player sees the same swing.
- A door is solid the whole time: shut, moving and open. The server and every client give each door panel a collider that turns with it.
- A door ignores presses while it swings, so two players pressing at once cannot fight: the first press handled picks the direction and the other is refused. If it stopped because someone was in the way, a press sends it back.
- When a door swings into a player, either way, it pushes them aside a few centimetres per tick, using the same movement rules as walking. The push slides along walls and can never move a player through a wall, another door or furniture.
- If the player cannot move (for example pinned in a corner), the door stops where it is instead of forcing through. It continues once the way is clear, or it can be closed again.
- Every door closes at the start of each round, after players are placed.

Single doors are 1.0 m wide (desk-room side doors 1.1 m). Open either way, that leaves about 0.92 m to walk through, for a player 0.62 m wide. A wall strip (lintel) fills the doorway above the 2.1 m door. Double doors are supported (`style: 'double'` in `doorway`): both panels open and close together as one door, the same way. No room uses them yet.

### How a shut door seals its doorway

A shut door must hide the room behind it from every angle and camera position, using real solid geometry that blocks sight, aiming and walking, not dark paint:

- **Pivot.** To swing both ways, each panel turns on a pivot line through the middle of its thickness, set 5 cm from its jamb (`DOOR_PIVOT`), so its corners never touch the frame at any angle. Shut, it sits flush with the room side of the wall, as before.
- **Tight fit.** The panel fills its opening up to a 3 mm hairline at the free edge, top and bottom (`DOOR_CLEARANCE`), and about 1 cm at the pivot side. A double door's two leaves are 4 mm apart.
- **Seals.** Thin strips (`spec.seals`) run up both sides and across the top of every doorway (and down the middle of a double door), right behind the shut panel on the hallway side, overlapping its edges and reaching 5 mm into the wall. They cover every gap, so nothing can be seen through a shut door. A fixed frame stop would block one direction of swing, so the seals work like the flexible seals of a real swing door: they are solid **only while the door is fully shut** (`sealsShut`), and give way the moment it starts to move either way. The server's physics, every client's physics and every client's drawing all follow the same shared angle, so everyone agrees. Aiming at a seal of a shut door aims at the door.

There is no strip across the floor, so nothing trips players.

The rescue post stands beside the jail's south door (at x = -9.3) rather than in front of it, clear of the door's outward swing.

## Files

| Part | Owner file |
| --- | --- |
| Door shape, pivot, seals, swing math, which way it opens (`swingSide`), prompts, request format | [doors.ts](../packages/shared/src/doors.ts) |
| Which doorways have doors, hinge side, lintels | [office-map.ts](../packages/shared/src/office-map.ts) (`wallRun`, `room`) |
| Door and seal colliders, push and sight checks | [physics.ts](../packages/shared/src/physics.ts) (`setDoorAngle`, `doorOverlap`, `shove`) |
| Synchronized state: `doors` (open, angle, by) | [state.ts](../packages/shared/src/state.ts) |
| Server rules: reach, permission, swing direction, swing, push, stop when blocked, round reset | [server doors.ts](../packages/server/src/doors.ts) |
| Door look (swap this for handles, knobs, windows, per-room styles) | [door-model.ts](../packages/client/src/door-model.ts) |
| Door animation, seals and highlight | [door-view.ts](../packages/client/src/door-view.ts) |
| Targeting, priority and the E / left click input | [interaction.ts](../packages/client/src/interaction.ts) and [play.ts](../packages/client/src/play.ts) |

Clients send `door` messages: `{ kind: 'toggle', doorId }`. The server owns every change and moves each door a little every tick.

To add a door, give the doorway in `office-map.ts` a `label` (and optionally `hinge: 1` to hinge on the other jamb). `pnpm test` fails if the door would swing, either way, into a wall, furniture, another door, a spawn point or a match anchor.

## Verification

- `tests/doors-map.test.ts`: 21 single doors, every swing (into and out of the room) clear of walls, furniture and other doors, at least 0.9 m to walk through, no spawn or anchor in a swing path.
- `tests/doors.test.ts`: real physics. A closed door blocks walking and an open one lets you through. The open panel is still solid, and presses are ignored mid-swing. A player in the swing path is pushed gently (never more than 12 cm a tick), either way, and a pinned player stops the door. A door opens away from whoever pushes it and closes back the way it came from either side; of two presses at once, the first picks the direction. Seals block sight only while the door is shut. Doors are independent, and bad requests are rejected.
- `tests/doors-room.test.ts`: networked rooms. A door opened from inside a room swings out and one opened from the hallway swings in, the same for every player, and closing from the other side never swings it through. Doors are shared between players, reach is checked, both teams can use doors, seekers can't during the head start, and doors close for a new round.
- `tests/door-gaps.test.ts`: sight lines from many angles, distances and heights at every edge of every shut Office Tower door, of a double door, and between locker doors all hit something solid. The same check finds the old gaps and the gaps a door would have without its seals. Every door swings fully open both ways and back without touching its frame or walls.
- `tests/interaction.test.ts`: center-dot targeting, facing and range, one action per input, door aiming in first and third person, and aiming at a shut door's seal (never an open door's).
- `pnpm test:e2e`: in a browser, walks through two jail doors (the north one opened from inside the jail, so it swings outward) and two office doors in both camera views, opening them with E and left click, and starts the puzzles with E and left click.
