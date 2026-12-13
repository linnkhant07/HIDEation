# Lockers, items and inventory

Every locker in Office Tower can be opened, searched and closed. The 90 lockers on the Floor 2 locker room wall and one tall locker in each office (101–104 and 201–204) take part. Locker state is shared: every player in the room sees the same doors and contents. Ark owns the locker layout. Linn reviews the server rules and synchronized state.

## How it plays

- Aim the center dot at a locker and press E or left click (they do the same thing; see [Doors and interaction](DOORS.md)). The prompt reads `Open Locker`, with the exact locker's name under it, such as `Locker 07`. The locker must be within reach (2.4 m), in clear view and in front of you.
- An open locker shows its item, if it has one. Aim into it to pick the item up: `Pick Up`, with `Small Package` under it. Aiming at the swung-open door, or into an empty locker, closes it: `Close Locker`, with `Locker 07 · Empty` under it when there is nothing inside.
- Each press does one thing. A locker ignores new presses while its door is moving.
- Press Tab, or click **Inventory**, to show or hide the items you have collected.

Practice rooms roll locker contents once, when the room is created. Collected items stay collected for the life of the room. In a match, both teams can search lockers while they are free to act. Seekers cannot search during the head start. When a round starts, every locker closes and rolls new contents, and every inventory empties.

## Rules and ownership

| Part | Owner file |
| --- | --- |
| Item types | [items.ts](../packages/shared/src/items.ts) |
| Locker shapes, prompts and the use rule | [lockers.ts](../packages/shared/src/lockers.ts) |
| Synchronized state: `lockers` (open, item, by) and `bags` (item ID to quantity) | [state.ts](../packages/shared/src/state.ts) |
| Server checks: reach, line of sight, door timing, one pickup per item | [server lockers.ts](../packages/server/src/lockers.ts) |
| Locker doors, animation, highlight and aim | [locker-view.ts](../packages/client/src/locker-view.ts) and [aim.ts](../packages/client/src/aim.ts) |
| Placeholder 3D items | [item-models.ts](../packages/client/src/item-models.ts) |
| Prompt, pickup message and inventory panel | [inventory-ui.tsx](../packages/client/src/inventory-ui.tsx) |

Clients send `locker` messages: `{ kind: 'toggle' | 'pickup', lockerId }`. The server owns every change. After a successful pickup, it sends a private `pickup` message `{ lockerId, itemId }` to the player who took the item.

`LOCKER_ITEM_CHANCE` (0.4) sets how often a locker holds an item. To test, set `HOP_LOCKER_ITEM_CHANCE=1` before `pnpm dev` or `pnpm start` to fill every locker, or `0` to empty them all. The browser tests run with `1`.

## Adding things

- **New item type.** Add an entry to `ITEM_TYPES` in `items.ts` with an ID, name, description, icon, weight (how common it is) and placeholder model size. Keep the item smaller than the smallest locker opening (0.76 m wide, 0.34 m tall and 0.76 m deep for the wall lockers). `pnpm test` fails when an item does not fit.
- **Final 3D model.** Replace the body of `createItemModel` in `item-models.ts`. Load the model for the item type, center it and scale it to `model.size`.
- **Closed doors seal.** In a bank (`lockerGrid`), neighbouring doors are 1.2 cm apart, while the shelves and dividers between lockers are 4 cm thick: each closed door overlaps the boards round its opening, and every gap between doors has a board behind it. Single cabinets (`lockerCabinet`) overlap their sides by 2 cm. Nothing inside a closed locker can be seen. `tests/door-gaps.test.ts` checks this.
- **New locker.** In a map file, call `lockerCabinet(...)` for a single standing locker or `lockerGrid(...)` for a bank of small lockers. Add the returned `solids` to the map's solids and the returned locker or lockers to the map's `lockers` list. Doors must face north or south (`facing: -1` or `1`).

## Verification

`pnpm test` covers the locker rules (independence, door timing, a single pickup, no refill, round reset, reach) in `tests/locker-rules.test.ts`. It also checks that every door swings clear of shelves, walls and other doors, and that every item fits. `tests/locker-aim.test.ts` checks that aiming at the edge of any of the 98 doors selects that locker and no neighbour. `tests/lockers.test.ts` runs the rules with six real clients and in a match. `pnpm test:e2e` walks through the jail and into Room 102 in a browser, opening the doors on the way, opens the locker with E, picks up its item with left click, checks the inventory, and reopens the locker to confirm it is empty.
