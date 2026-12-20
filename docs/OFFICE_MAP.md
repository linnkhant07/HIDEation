# Office Tower Test Map: rooms and walls

This is the original three-floor map, kept for testing. The main map is the separate [Office Tower](OFFICE_TOWER.md).

Every room in it is enclosed from floor to ceiling. All of it is built in [office-map.ts](../packages/shared/src/office-map.ts), and each wall, slab and roof box is both what you see and what you collide with. Ark owns the layout.

## Heights

Everything takes its height from these settings, so walls and ceilings can't drift apart.

| Setting | Meaning | Value |
| --- | --- | --- |
| `FLOORS` | Number of floors | 3 |
| `STOREY` | From one floor to the next | 4 m |
| `SLAB_T` | Thickness of each slab and the roof | 0.6 m |
| `CEILING_H` | Floor to ceiling, and the height of room walls (`STOREY - SLAB_T`) | 3.4 m |

The outer walls, the roof and the elevator shafts follow from them. Stairs, railings, cameras and furniture are placed by hand, so changing `STOREY` or `FLOORS` means moving those too.

## Adding a room

Build it with `room(...)`. Its walls reach the ceiling, the wall above each door fills the space up to it, and the corners are solid. Then add its ID to the list in `tests/room-walls.test.ts`.

**A space meant to be open above its walls** passes a lower `height` as the last argument, and goes in `OPEN_ABOVE` in the same test. No room does today. The lobby, corridors and open-plan desks are open because they have no room walls at all.

The view from above, shown before you join a room and at `/?fixture`, leaves the roof out so you can see in.

## Verification

`tests/room-walls.test.ts` checks every room on every floor: walls and corners solid up to the ceiling with gaps only at doors, a ceiling over the whole room, no wall overlapping another wall, a slab or the stairs, and a complete roof.
