# Office Tower: the main map

Office Tower is the main map: five floors, 60 × 40 m each. It is separate from the original three-floor map, now called **Office Tower Test Map**, and shares no layout with it. Ark owns the layout.

**Status:** floor 1 is finished. Floors 2–5 have only their slabs, outer walls, stairs and elevators so far. Their plan is in [office-tower/plan.html](office-tower/plan.html), which opens in any browser.

## Opening each map

Choose the map under **Room mode** in the main menu. Guests join with the room code and get the host's map.

| Room mode | Map | Room type |
| --- | --- | --- |
| Office Tower Test Map practice (default for now) | Test map | `practice` |
| Office Tower Test Map match | Test map | `office-hunt` |
| Office Tower practice | Office Tower | `tower-practice` |
| Office Tower match | Office Tower | `tower-hunt` |

## Changing a room's name

Edit the text in [names.ts](../packages/shared/src/tower/names.ts). Signs, doors, lockers and desks all take their names from there. Change only the text on the right, never the ID on the left.

## Your own pictures

Put an image in [packages/client/src/pictures](../packages/client/src/pictures), named after the picture's ID, such as `f1-reception-west.jpg`. It replaces the placeholder. The frame takes the image's shape, so nothing is stretched. Delete the file to go back to the placeholder.

[pictures.ts](../packages/shared/src/tower/pictures.ts) lists every picture's ID, wall, position, largest size and placeholder, one line each. Add or remove a line to add or remove a picture.

## Changing a floor's look

[tower/floors.ts](../packages/shared/src/tower/floors.ts) chooses a material for each kind of room, and for single rooms that differ. To replace a material's pattern with your own seamless image, put it in [packages/client/src/floor-textures](../packages/client/src/floor-textures), named after the material, such as `corridor-tile.jpg`. The built-in patterns and the size of one copy in metres are in [client floors.ts](../packages/client/src/floors.ts).

Coverings are only drawn. Players walk on the flat slab beneath.

## Lockers

Every locker room has 56 small lockers and no big ones. Big lockers, the ones players can hide in, stand in other rooms.

| | ID used by the game | Shown on the door |
| --- | --- | --- |
| Small locker 7 in locker room 1A | `1A07` | `07` |
| Small locker 7 in locker room 1B | `1B07` | `07` |
| Big locker 7 on floor 1 | `1L07` | `07` |

Use the ID in code. The number on the door repeats from room to room.

## Files

All in [packages/shared/src/tower](../packages/shared/src/tower).

| File | What it holds |
| --- | --- |
| `names.ts` | Every room and floor name |
| `floor-1.ts` | Floor 1's plan, furniture, cameras and monitors |
| `furniture.ts` | The furniture kit, used by every floor, and the size of toilet cubicles |
| `pictures.ts` | Where posters and paintings hang |
| `floors.ts` | Which floor material each room gets |
| `build.ts` | Sizes, and walls, doors and windows made from a plan |
| `core.ts` | Slabs, roof, outer walls, stairs and elevators |
| `index.ts` | The finished map, with its spawns, passes and exits |

Plans use metres from the north-west corner: `[x0, z0, x1, z1]`. `doors` lists the sides with a door to the corridor (`n`, `s`, `e`, `w`) and the IDs of neighbouring rooms with a connecting door. Anywhere no room covers is corridor. Desks and lockers can only face north or south.

`solids` are drawn and collided with. `decor` (ceiling lamps, screens, boxes on shelves), `signs`, `pictures` and `floors` are only drawn, so nothing a player could walk into or hide behind may go there.

## Match places

Both teams start inside the jail in the middle of floor 1. The jail has a double door on each side. Jailed hiders can't leave through any of them, open or shut. The exits are west, east and south on floor 1. The passes are all on floor 1 until the other floors are built.

## Verification

`tests/tower-map.test.ts` checks every finished floor: walls up to the ceiling, no overlaps, every door's full swing clear, every room reachable on foot, every desk and tall locker usable, all three stairs walked from floor 1 to 5 and back, both elevators ridden to every floor, clear camera views, and a sealed building. It also checks that cubicle doors shut from every spot a step inside, that locker rooms have at least 50 small lockers and no big ones, that floor coverings leave no gap or overlap, and that pictures hang on solid wall clear of everything else. `tests/tower-decor.test.ts` checks that every material and placeholder exists and that images keep their shape. `tests/tower-room.test.ts` plays the start of a real match, and uses a cubicle, a locker and every camera in a real room. The browser suite opens both maps.

After changing the plan in `docs/office-tower/floor-plans.mjs`, run `pnpm build` and then `node docs/office-tower/build-plan.mjs`. It checks the plan and redraws `plan.html`.
