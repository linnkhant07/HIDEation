# Elevators

Office Building has two elevators side by side in the north-east corner, the **Left Elevator** and the **Right Elevator**. Each has its own shaft, car, doors and call buttons, and serves all three floors. Ark owns the shaft placement and map layout. Linn reviews the server rules, physics and synchronized state.

In the main Office Building map the same two elevators serve floors 1 to 5 and the rooftop, whose button and displays read **R** (see [OFFICE_TOWER.md](OFFICE_TOWER.md#the-rooftop-r)).

To make room, Rooms 104 and 204 are 6 m wide (x 8 to 14) instead of 10 m. The lobbies in front of the elevators are open to the east corridor on each floor.

## Using an elevator

1. Walk up to the elevator doors. Each elevator has a call button to the right of its doors on every floor. Point the center dot at it: the prompt reads `Call Elevator`, with the elevator's name under it. Press E or left click.
2. The button lights up yellow and its prompt reads `Elevator Called` (greyed). The car comes to your floor and its doors open. If the car is already on your floor, the doors open right away, and pressing again keeps them open longer. Either way, the button stays lit until the doors on your floor are fully open. Pressed while they already are, it lights for a moment (0.4 s, `CALL_FLASH`) to show the press was taken.
3. Walk in. Beside the doors, on the inside of the front wall, are real buttons: one per floor (numbered, highest at the top), and below them ◀▶ Open Doors and ▶◀ Close Doors. Point the dot at one and press E or left click. You keep moving freely; there is no pop-up panel.
4. A chosen floor's button lights up, and its prompt reads `Floor 2 Selected` (greyed). The doors close after 3 seconds (sooner with Close Doors), and the car travels to each chosen floor in turn.
5. When the car arrives, its doors and that floor's landing doors open together. Step out.

The car's doors run just outside its front wall, so when they open they slide behind the wall instead of across its inside, and never cover the buttons.

Above every landing door, and above the doors inside the car, a display shows the floor the car is at, with ▲ or ▼ while it moves, or `OUT OF SERVICE` in a blackout.

## How the cars behave

| Situation | What happens |
| --- | --- |
| Call or floor button for the floor the car is at | The doors open, or stay open longer. The car does not move |
| Several floors chosen | The car keeps going the way it is travelling and stops at each chosen or calling floor on the way, then turns round for the rest |
| A floor it is about to pass is called | It stops there if it can still slow down in time. Otherwise it serves that floor on the way back |
| Someone stands in the doorway | Closing doors open again. The car does not leave while the doorway is blocked |
| **Open doors** | Opens or holds the doors while the car is stopped at a floor. Ignored while moving |
| **Close doors** | Starts closing open doors now, unless someone is in the doorway |
| Both elevators called | Each only answers its own buttons. One being busy never affects the other |

Cars speed up and slow down smoothly (0.8 m/s², top speed 1.6 m/s) and stop exactly level with the floor. One floor takes about 5 seconds door to door, and two floors about 7.5 seconds.

You ride with the car: anyone standing inside moves up and down with it. The car is enclosed. Its walls, ceiling and doors are solid, and each landing's doors stay shut unless the car is stopped at that floor, so nobody can walk into an empty shaft.

## Blackout

A blackout (match only, 8 seconds) cuts power to both elevators:

- Each car stops where it is, even between floors, without moving to the nearest floor.
- Doors stop where they are. Closed doors stay closed, so riders stuck between floors stay inside. If the doors were fully open at a floor, riders can still walk out.
- Every button is refused and shows no prompt, and every display shows `OUT OF SERVICE`.
- When the power returns, each car carries on from exactly where it stopped, with its chosen floors and calls still waiting. Doors that were opening or closing carry on doing so.

## Rounds

Each round is a new game. At the start of every match round, both cars return to floor 1 with their doors shut and no calls. Practice rooms keep their elevators as they are.

## Multiplayer

The server is the only authority. It runs every car 30 times a second, carries the riders, and checks every button press:

- A call needs the button within reach (2.4 m) and in sight.
- Floor and door buttons need you to be standing inside that car, within reach of that button.
- Every press needs you to be free to act, with the same conditions as doors and lockers, and to be facing the button (see [Doors and interaction](DOORS.md)). Seekers cannot use elevators during the head start, and jailed or stunned players cannot use them at all.
- Anything malformed is ignored.

Every client receives each car's height, speed, door opening, phase and calls, and runs the same car simulation between updates. This keeps movement smooth and lets your own position on a moving car match the server's. Other riders are drawn on the car as you see it, so they never sink into the floor. Players who join late see the cars where they are now. When a rider disconnects, the car carries on with its queue.

## Settings

| Setting | Where | Default |
| --- | --- | --- |
| Top speed, acceleration, door time, dwell, pause before leaving | `ELEVATOR_TIMING` in [elevators.ts](../packages/shared/src/elevators.ts), or `timing` per elevator | 1.6 m/s, 0.8 m/s², 1.2 s, 3 s, 0.6 s |
| Car size, door width and height | `CAR_HEIGHT`, `CAR_DOOR_WIDTH`, `CAR_DOOR_HEIGHT` in elevators.ts; `width`, `depth` per elevator | 2.5 m, 1.1 m, 2.1 m; 2.2 × 2.2 m |
| Elevators, floors and positions | `ELEVATORS` in [office-map.ts](../packages/shared/src/office-map.ts) | Two cars, floors 1–3 |
| Looks | [elevator-models.ts](../packages/client/src/elevator-models.ts) | Placeholder boxes |
| Button layout inside the car | `carButtons` in elevators.ts | One column of up to 8 floors, then Open and Close below |

To add an elevator, add an `ElevatorSpec` to the map's `elevators`, build its shaft with `elevatorShaft`, and cut a hole for it in every floor slab and the roof. `validateMap` checks unique IDs, sizes, a facing of ±1, and 2–30 floors at least 3 m apart. Models can be swapped in elevator-models.ts without touching the game rules.

## Checks

- `tests/elevator-rules.test.ts`: travel times, smooth speed, doors, same-floor calls, queue order, door buttons, doorway safety, blackout while waiting, opening, closing and moving, request checks.
- `tests/elevator-physics.test.ts`: walking in only through open doors, riding up, staying inside during a mid-shaft blackout, closed landing doors on other floors, the right car moving independently, and the doorway holding the doors.
- `tests/elevator-room.test.ts`: five networked clients. One car moves while the other stays put, reach and rider checks, two riders going to different floors, and every client agreeing. In a match: a mid-trip blackout stops both cars between floors, the rider cannot get out, buttons are refused, and the trip finishes after power returns.
- `tests/browser.spec.ts`, "calls an elevator…": in the browser, aim at and press the call button, walk in, aim at Open Doors and Select Floor 2, check that looking off the panel removes the prompt, ride up and step out.
