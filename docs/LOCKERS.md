# Lockers, items and inventory

Every locker in Office Building can be opened, searched and closed. The 90 lockers on the Floor 2 locker room wall and one tall locker in each office (101–104 and 201–204) take part. Locker state is shared: every player in the room sees the same doors and contents. Ark owns the locker layout. Linn reviews the server rules and synchronized state.

## How it plays

- Aim the center dot at a locker and press E or left click (they do the same thing; see [Doors and interaction](DOORS.md)). The prompt reads `Open Locker`, with the exact locker's name under it, such as `Locker 07`. The locker must be within reach (2.4 m), in clear view and in front of you.
- An open locker shows its item, if it has one. Aim into it to pick the item up: `Pick Up`, with `Small Package` under it. Aiming at the swung-open door, or into an empty locker, closes it: `Close Locker`, with `Locker 07 · Empty` under it when there is nothing inside.
- Each press does one thing. A locker ignores new presses while its door is moving.
- Press Tab, or click **Inventory**, to show or hide the items you have collected, from lockers and from drawers and cabinets ([Drawers and cabinets](DRAWERS.md)).

## How they look

Every locker is one of six colors: black, white, gray, brown, cyan or red (`LOCKER_COLORS` in [lockers.ts](../packages/shared/src/lockers.ts), the only list, used by both maps). Tall lockers are classic steel, with air vents, raised edges, a metal number plate and a latch set into the door. Small lockers are plain, with a black strip along the top, a small black number plate, a bar handle and a round lock. [locker-models.ts](../packages/client/src/locker-models.ts) builds both; a door taller than 1 m gets the tall design.

Shut lockers are drawn together, so a floor's lockers cost at most six draw calls however many there are.

## Hiding in a large locker

The eight tall office lockers (Rooms 101–104 and 201–204) are big enough to stand in. The small lockers on the locker room wall are not. Hiders and seekers can both hide.

- **Getting in.** Open the locker, take its item if it has one, and aim the center dot into it. Under the E prompt, a second prompt reads `H Hide in Locker`. Press H. You can only get in if the door is fully open, the locker is empty, nobody else is inside, and it is within reach and in front of you. If two players press at the same moment, the server lets the first one in.
- **Inside.** The server places you standing in the middle of the locker, facing out, and you can't walk. You can still look around. The door stays open. E or left click on the door closes or opens it, the same as from outside. The two prompts read `E Close Locker` / `E Open Locker` and `H Exit Locker`.
- **Camera.** You look out from your eyes. You can't see past the walls. With the door shut it is dark and you see nothing outside.
- **What others see.** Your body stays visible and stands inside the locker. With the door open, anyone can see you. With it shut, the door hides you and your name tag is hidden too.
- **Getting caught.** A seeker who opens the door can tag you, like anyone else in reach. While the door is shut, nobody can tag you and you can't tag anyone either. The server enforces this, not just the screen.
- **Getting out.** Press H. If the door is shut, it opens first, and you step out once it has finished opening. You come out standing in front of the locker. If there is no room (a wall, a door or another player in the way), you stay inside, and the prompt stays until there is room. You can leave facing any direction.
- **Freed automatically.** The locker empties when you disconnect, are tagged and sent to jail, are moved by the game (a round start, a release, a fall), or a round starts. An occupied locker never gets a new item.

The office lockers no longer have a shelf: items rest on the locker floor.

Practice rooms roll locker contents once, when the room is created. Collected items stay collected for the life of the room. In a match, both teams can search lockers while they are free to act. Seekers cannot search during the head start. When a round starts, every locker closes and rolls new contents, and every inventory empties.

## Rules and ownership

| Part | Owner file |
| --- | --- |
| Item types | [items.ts](../packages/shared/src/items.ts) |
| Locker shapes, prompts and the use rule | [lockers.ts](../packages/shared/src/lockers.ts) |
| Synchronized state: `lockers` (open, item, by, occupant) and `bags` (item ID to quantity) | [state.ts](../packages/shared/src/state.ts) |
| Server checks: reach, line of sight, door timing, one pickup per item, one hider per locker, leaving | [server lockers.ts](../packages/server/src/lockers.ts) |
| Where a hider stands and where they step out (`hidingSpot`, `exitSpots`, `canHideIn`) | [lockers.ts](../packages/shared/src/lockers.ts) |
| Whether there is room to step out (`standAt`) | [physics.ts](../packages/shared/src/physics.ts) |
| No tagging through a shut locker door | [hunt-depth.ts](../packages/server/src/hunt-depth.ts) |
| The in-locker camera, the darkness and hidden name tags | [camera.ts](../packages/client/src/camera.ts) and [yard.ts](../packages/client/src/yard.ts) |
| The look of the doors, handles and number plates | [locker-models.ts](../packages/client/src/locker-models.ts) |
| Locker doors, animation, highlight and aim | [locker-view.ts](../packages/client/src/locker-view.ts) and [aim.ts](../packages/client/src/aim.ts) |
| Placeholder 3D items | [item-models.ts](../packages/client/src/item-models.ts) |
| Prompt, pickup message and inventory panel | [inventory-ui.tsx](../packages/client/src/inventory-ui.tsx) |

Clients send `locker` messages: `{ kind: 'toggle' | 'pickup' | 'hide' | 'exit', lockerId }`. `exit` skips the reach and facing check: a hider may be turned any way. The server owns every change. After a successful pickup, it sends a private `pickup` message `{ lockerId, itemId }` to the player who took the item.

`LOCKER_ITEM_CHANCE` (0.4) sets how often a locker holds an item. To test, set `HOP_LOCKER_ITEM_CHANCE=1` before `pnpm dev` or `pnpm start` to fill every locker, or `0` to empty them all. The browser tests run with `1`.

## Adding things

- **New item type.** Add an entry to `ITEM_TYPES` in `items.ts` with an ID, name, description, icon, weight (how common it is) and placeholder model size. Keep the item smaller than the smallest locker opening (0.76 m wide, 0.34 m tall and 0.76 m deep for the wall lockers). `pnpm test` fails when an item does not fit. Drawers and cabinets only roll items that fit them, so a small, flat item such as the Envelope is the only one desk drawers can hold ([Drawers and cabinets](DRAWERS.md)).
- **Final 3D model.** Replace the body of `createItemModel` in `item-models.ts`. Load the model for the item type, center it and scale it to `model.size`.
- **Closed doors seal.** In a bank (`lockerGrid`), neighbouring doors are 1.2 cm apart, while the shelves and dividers between lockers are 4 cm thick: each closed door overlaps the boards round its opening, and every gap between doors has a board behind it. Single cabinets (`lockerCabinet`) overlap their sides by 2 cm. Nothing inside a closed locker can be seen. `tests/door-gaps.test.ts` checks this.
- **Hideable lockers.** `lockerCabinet` marks a locker `hideable` when it has no shelf (or one at 1.8 m or higher). It must be at least 0.72 m wide inside, 0.76 m deep and 1.92 m tall, with about 1.6 m of clear floor in front. `tests/locker-hiding-rules.test.ts` checks that a player fits in every hideable locker.
- **New locker.** In a map file, call `lockerCabinet(...)` for a single standing locker or `lockerGrid(...)` for a bank of small lockers. Add the returned `solids` to the map's solids and the returned locker or lockers to the map's `lockers` list. Doors must face north or south (`facing: -1` or `1`).

## Verification

`pnpm test` covers the locker rules (independence, door timing, a single pickup, no refill, round reset, reach) in `tests/locker-rules.test.ts`. `tests/locker-hiding-rules.test.ts` covers the hiding rules: which lockers are hideable, the fit, one hider at a time, refusals, leaving through a shut door, no room to step out, and freeing on leave. `tests/locker-hiding-room.test.ts` runs hiding with real clients: everyone sees the hider, a frozen hider, two players pressing at once, a disconnect, a shut door blocking a tag, a seeker opening the door and tagging, and a seeker hiding. It also checks that every door swings clear of shelves, walls and other doors, and that every item fits. `tests/locker-aim.test.ts` checks that aiming at the edge of any of the 98 doors selects that locker and no neighbour. `tests/lockers.test.ts` runs the rules with six real clients and in a match. `pnpm test:e2e` walks through the jail and into Room 102 in a browser, opening the doors on the way, opens the locker with E, picks up its item with left click, checks the inventory, and reopens the locker to confirm it is empty. It then hides in Room 102's locker and then in Room 101's. It checks that the player can't walk, shuts the door from inside, leaves with H and lands in front of the locker, and takes screenshots of each step.
