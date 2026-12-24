# Drawers and cabinets

Status: **built on every level**: floor 1 (approved by Ark on 2026-12-22, with a new flat item, the Envelope), floors 2 to 5 and the rooftop (approved by Ark on 2026-12-23). A floor turns it on with `furnish(n, out, { detail: true })`. Ark owns the furniture, the layout and the client views. Linn has to review the shared-contract changes, which are marked **[contract]** below.

Drawers and cabinet doors on Office Building furniture can be opened and closed with E or left click, the same way as doors and lockers. Some of them hold an item, which can be picked up the same way as from a locker. Every player in the room sees the same drawers open and the same items. Hiding under desks and in lockers with H works exactly as it does now.

## How it plays

- Aim the center dot at a drawer or cabinet door within reach (2.4 m), in clear view and in front of you, and press E or left click. The prompt reads `Open Drawer` or `Open Cabinet`, with its name under it, such as `Admin Office Desk 3 · Drawer` or `Staff Room Kitchen · Cupboard 2`.
- An open drawer or cabinet shows its item, if it has one. Aim into it to pick the item up: `Pick Up`, with the item's name under it. Aiming at the drawer front, the cabinet door, or into an empty one closes it: `Close Drawer` / `Close Cabinet`, with `· Empty` added when there is nothing inside.
- Each press does one thing. A drawer or door ignores new presses while it is moving (0.3 s).
- A drawer slides straight out. A cabinet door swings on its hinge, at most 100°.
- Taken items go into the same inventory as locker items (Tab).

### Who can use them

The same players who can use lockers right now (`canUseObjects` on the server): not while under a desk, in a locker (except that locker), at a CCTV monitor, in a puzzle, jailed, stunned, or a seeker during the head start. A hider under a desk can't open that desk's drawer; they have to come out first, as with doors and lockers.

### Hiding stays as it is

- Drawers and cabinet doors are **not solid**: players never collide with them, and they never block sight, aim or tagging on the server. So an open drawer or door can't trap a player, block a doorway, block a desk's or locker's way out, or move anyone. The furniture body around them (sides, back, top, shelves) stays solid, as now.
- A desk's drawer front counts as part of the desk for the hide key: aiming at a shut or open desk drawer still offers `H Hide Under Desk` beside the E prompt. Leaving with H does not depend on aim, so it works whatever the drawer is doing.
- The desk drawer sits under the desktop at the hider's feet end (west, −x), on the open side, above the lying body. A test checks that the drawer, shut and open, stays clear of every posed hider body point and of the hider's view out through the open side, and that hiding and leaving with H work with the drawer shut and open.
- Lockers are untouched: the locker system, its doors, its items and hiding in it keep their own code.

Known trade-off of "not solid": an open fridge or cupboard door looks like cover but doesn't stop a tag. The doors are small (≤ 0.75 m) and only in kitchens, stores and offices, so it should rarely matter. If playtests say otherwise, open doors can become solid later, with the push and stall rules doors already have.

## What can be opened (furniture kit)

All of them come from the shared furniture kit (`packages/shared/src/tower/furniture.ts`), so every floor reuses them. Floor files only choose where they go and which side is the front.

| Kit piece | Opens | Holds items |
| --- | --- | --- |
| `desk` | one shallow drawer under the desktop, at the west end of the open side | flat items only (see Items) |
| `cabinet` (filing cabinet) | every drawer, about 0.33 m tall each, in columns about 0.8 m wide | yes |
| `sideboard` (new, replaces low wooden `cabinet`s in meeting rooms) | two or three hinged doors | yes |
| `kitchen` (new, for counters with base units) | base-unit doors and a drawer row | yes |
| `cupboard` (tall cupboards, wall cupboards, fridges) | one or two hinged doors | yes |
| `shelves` with a cupboard base (office shelving only) | doors on the bottom 0.8 m | yes |
| `workbench` | a row of drawers over a row of doors | yes |
| `toolChest` (Tool Cart, Tool Cabinet) | four drawers | yes |
| `racks` (server racks) | some racks' dark glass doors, with servers behind | yes |
| `machine` (vending machine, arcade machines) | a small flap or coin door | yes |
| `commsCabinet` | four slatted doors | yes |
| `gardenBox` | two doors | yes |

Store and archive shelving, copiers, coolers, counters and crates get detail only, nothing that opens: they are cover, and opening them would make holes to see through.

## Items

- Each drawer and cabinet rolls its contents at the same moments as lockers: once when a practice room is created, and at every round start. The chance is lower than a locker's: 20% (`STORAGE_ITEM_CHANCE`, server override `HOP_STORAGE_ITEM_CHANCE`, which the browser tests set to 1).
- Only an item type that fits inside, with a 1 cm margin, can be rolled for a given drawer or cabinet (`storageFits`). A desk drawer is 6 cm deep inside, so it only ever holds the new flat **Envelope** (24 × 2 × 16 cm). The Envelope is an ordinary item type, so lockers can hold it too.
- The hunt's passes (`tower-pass-*` in `itemSpawns`) stay where they are and are not affected.

## Shared contracts **[contract]** (Linn to review)

1. **Map contract** (`contracts.ts`, `MapDefinition`): a new optional field `storage?: readonly StorageSpec[]`. Maps without it (the Test Map, the old office map) are unchanged.
2. **New shared module** `packages/shared/src/storage.ts`, the one owner of the rules:
   ```ts
   type StorageSpec = Readonly<{
     id: string;            // e.g. 'f1-cabinet-3-d2'
     label: string;         // shown under the prompt
     kind: 'drawer' | 'door';
     front: Vec3;           // middle of the opening, on the furniture's front face
     facing: Flat;          // unit vector out of the front: ±x or ±z
     opening: { width: number; height: number; depth: number };
     panel: { width: number; height: number; color: string };   // 2 cm thick (PANEL_THICKNESS)
     handle: string;        // handle colour
     noun?: string;         // what the prompt calls a door: 'Cabinet' unless 'Fridge', 'Cupboard'
     travel: number;        // drawer: how far it slides out (0 for a door)
     hinge: 1 | -1;         // door: hinge edge, to the right (+1) or left (-1) of a player facing it
     rest: Vec3;            // where an item sits: middle of the surface it rests on
     desk?: string;         // the desk it belongs to, so H still aims at that desk
   }>;
   type StorageRequest = { kind: 'toggle'; storageId: string; open: boolean } | { kind: 'pickup'; storageId: string };   // message 'storage'
   readStorageRequest, storageReach, storagePrompt, storageAction, storagePose (where the moving part is at 0..1 open),
   storageFits, rollStorageItem, storageSweep (the space the moving part passes through, for map tests)
   STORAGE_ANIMATION_MS = 300, STORAGE_ITEM_CHANCE = 0.2, STORAGE_OPEN_ANGLE = 100°
   ```
3. **Synchronized state** (`state.ts`): `PracticeState.storage: MapSchema<StorageSlot>`, with `StorageSlot { open: boolean; item: string; by: string }`, like `LockerSlot` without `occupant`. Bags are shared with lockers.
4. **Pickup message**: the private `pickup` message becomes `{ itemId, lockerId?, storageId? }`. The inventory only reads `itemId`, so it keeps working.
5. **`HUNT_PROTOCOL` goes from 2 to 3**, because the state schema changes. An old client is turned away at join with the existing "update" error instead of failing on unknown state.

### Added with floors 2 to 5 and the rooftop (2026-12-23) **[contract]** (Linn to review)

The rules, messages and synchronized state do not change, so `HUNT_PROTOCOL` stays as it is.

6. **`StorageSpec.panel.style?: 'louvres' | 'window'`** (`storage.ts`): only how a door looks, with slats across it or a dark pane with lights behind it. Left out, it is plain as before.
7. **`Box.shade?: false`** (`contracts.ts`): the box casts no shadow on a sunlit roof. For small details there, so that they add nothing to the shadow map.
8. **More slots in `PracticeState.storage`**: 146 with floor 1 alone, about 620 with every level. What a player is sent on joining grows from about 57 KB, most of it lockers, to about 74 KB. `Encoder.BUFFER_SIZE` in `packages/server/src/server.ts` is 128 KB for it (the default is 8 KB, which grows by itself but logs a warning, as it already did).
9. **`createServer({ towerMap })`**: the Office Building practice room with other spawns, for tests and measurements that start on an upper level (`scripts/level-server.mjs`). The game never sets it.

## Server rules (`packages/server/src/storage.ts`, new `StorageSystem`)

Same shape as `LockerSystem`, without hiding:

- **The server owns** every drawer's and door's `open` flag and its item. Clients only ask.
- **toggle**: accepted if the player may use objects, the drawer is within reach and in clear view (`canUseAt`, the same reach and facing check as lockers), and it is not still moving (300 ms since its last change). Then `open` flips and `by` is set.
- **pickup**: accepted only if the drawer is open, has an item, and is in reach. The item moves into the player's bag, the slot empties, and the player gets the private `pickup` message.
- **Two players at the same drawer**: Colyseus handles one message at a time, and a `toggle` says which way the player wants it (`open: true` or `false`, from the prompt they saw). The first request handled wins. A second one that asks for the state the drawer is already in, or arrives while it is still moving, is ignored. So the drawer never flickers or gets shut again by a player who meant to open it, and everyone sees the same thing. The first pickup takes the item; the second is refused because the slot is empty.
- **Round start** (match): every drawer and door shuts and rolls new contents, with `lockers.reset()`. Bags empty, as now.
- Nobody stands inside a drawer, so leaving, jail, falls and moves need nothing extra.

## Late join and reconnect

- **Late join**: Colyseus sends the whole state on join, so a new player sees every drawer and door as it is now, open ones already open (shown at once, without playing the slide), and the items in the open ones.
- **Reconnect** within the 25 s the server allows: the player keeps their bag and position, and gets the current state again. Drawers are not tied to any player, so nothing is freed or changed when someone drops. `by` only records who last moved it.
- **Leave for good**: the bag goes, as now. Drawers stay as they are.

## Client (`packages/client/src/storage-view.ts`, new)

- Shut, still drawer fronts and cabinet doors are drawn as copies in one shared mesh per storey (instanced, like shut locker doors): about one extra draw call per visible floor. Only the ones that are moving, open or highlighted get a mesh of their own.
- Items in an open drawer use the existing item models.
- The aim ray (`aim.ts`) gets a new hit kind `storage` with its `storageId`, `part` and optional `desk`. A desk drawer hit also counts as a desk hit for H.
- `play.ts` adds the E prompt and sends `storage` requests, with the same one-press-per-swing guard as lockers.

## Tests

- Rules: `storage-rules.test.ts`: request parsing, prompts, actions, item fit, poses at 0 and 1.
- Room: `storage-room.test.ts`: open and close; refused while moving, out of reach, behind a wall, or while under a desk; two players pressing at once end in one state everyone sees; pickup once, second pickup refused; round start shuts and refills; late join sees the current state; reconnect keeps the bag.
- Hiding: hide under a desk and leave with H with its drawer shut and with it open; locker hiding tests unchanged and passing.
- Map: every drawer and door, shut and open, touches its furniture, stays out of walls, doors and door swings, windows and the glass entrance (`tower-windows.test.ts`), desk cavities, locker fronts and exit spots; every item rolled fits.
- Browser: the Office Building test opens a drawer. Two-player check: both see the same drawer open and the same item, and the item is gone for both after one picks it up.

## Floor 1

146 things open on floor 1: a drawer under each of the 34 desks, 86 filing-cabinet drawers, and 26 doors (sideboards in Meeting Room A, the Conference Room and the south corridor, the Staff Room kitchen, fridge and wall cupboard, the cleaner's cupboard in the men's washroom, and the Deputy Office bookcase). Store shelving, copiers, coolers, counters and crates only got detail.

Two pieces moved so their drawers and doors open clear: the Archive filing cabinet 1.2 m south along the east wall (its drawers opened in front of the tall locker by the door), and the corridor sideboard 10 cm east (its end door swung into the wall). Room layouts did not change, so the floor plan boards are as before.

## Floor 2

194 things open on floor 2: a drawer under each of the 66 desks, 86 filing-cabinet drawers, the Break Kitchen's and the Breakout Lounge snack bar's counters (13 doors and 13 drawers), two fridge doors, 8 cupboard doors (a wall cupboard over each counter, and the washroom's), and doors in the Meeting Room 2A and 2B sideboards and the Manager Office bookcase. New detail: papers pinned to the cubicle screens, labels on the bins, and poufs. Nothing moved.

## Floor 3

88 things open on floor 3: a drawer under each of the 22 desks, 21 bookcase doors (Director Suite, Partner Office 1 and the three Law Library rows), 18 sideboard doors (the Executive Lounge's drinks cabinet, the meeting rooms and the directors' offices), 11 filing-cabinet drawers, the Pantry counter (7 doors and 7 drawers), and its two fridge doors. New detail: books on both sides of the Law Library rows, armchairs, rug borders, a globe, three different sculptures in the Gallery, bench pads, name cards and microphones in the Boardroom, and a coffee machine. Nothing moved. The Director Suite bookcase is divided into four columns, not five, and the Meeting Room 3A sideboard into three doors, so that every door opens clear of the seats beside it.

## Floor 4

94 things open on floor 4: a drawer under each of the 46 desks, 14 server-rack doors (12 in the Server Hall, 2 in the Network Lab), the Maintenance Workshop's workbench (4 doors, 4 drawers) and tool cart (4 drawers), the Staff Break Room's counter (5 doors, 5 drawers), wall cupboard and fridge (2 doors each), and 8 filing-cabinet drawers. New detail: server racks with doors, lights and cables, cooling units, air handlers, ducts, a pump and a tank in the plant rooms, and the Test Lab's test rig. Nothing moved. Only some racks open, so that no two doors that face each other across an aisle meet.

## Floor 5

86 things open on floor 5: a drawer under each of the 21 desks, the Kitchen's counter and island and the Cafeteria's serving counter (21 doors and 21 drawers), the Craft Workshop's workbench (3 doors, 3 drawers), 8 filing-cabinet drawers in the Photo Studio, the Kitchen's wall cupboard and fridge and the Large Meeting Room sideboard (2 doors each), the coin doors of the two arcade machines, and the vending machine's flap. New detail: the piano, drum kit and amplifier, the Photo Studio's camera and lamps, the pool table, arcade machines and vending machine, beanbags, the fountain and flowers, the cooker, hood and food, and the Cafeteria's tables. Nothing moved, but the piano's keys now face its stool, on the side a player sits.

## Rooftop

13 things open on the rooftop: the comms cabinet's four slatted doors, a drawer under the shed's workbench (Envelope only, like any desk), and three new pieces: the red Tool Cabinet in the shed (4 drawers), the yellow Equipment Locker in the pump shelter (2 doors), and the garden Storage Box against the north hedge (2 doors). The Storage Box stands 1.5 m east of where it was first planned, because a tree pit there left too little room in front of it. The nearest new solid piece is over 3 m from the roof's edge, so none of them helps anyone over the parapet. The picnic tables are hiding places without a drawer.

New detail: a mat, notice board and clock in the lift lobby, the canopy, skylights, lamp posts, air-conditioning units, vents, water tanks (their ladders are drawn on, not climbable), the pump, the crane, hedges, trees, picnic lunches and the solar rows' boxes. All of it is `shade: false`, and no light was added.

## Details

Every detail stands a few millimetres proud of what it touches. Two faces in the same plane, in different colours, flicker as the view moves, so `tests/tower-detail.test.ts` fails if one piece of furniture has any, shut drawers and doors included.

## Keeping it cheap to draw

- **Faces nobody can see are not drawn** (`packages/client/src/hidden-faces.ts`): the side of a box that another box covers completely, such as a drawer front's back against its cabinet, is left out when the map's meshes are built. Pictures of the rooms are the same with and without it.
- **Small details are drawn only on the player's own floor**, like doors and lockers (`smallDetail` in `yard.ts`). Stairs, lift frames, windows, lamps, ceilings and skirting are not counted as small, because they can be seen through a stairwell.

## Measuring a level

`pnpm floor-stats <game|shut|open> <level> [out-dir]` builds the game and measures one level (6 is the rooftop) on software rendering. `game` starts the real game on that level: loading time from "Practice" until the loading screen clears, draw calls and triangles, and frames per second. Diagnostics never shows less than 10 FPS (`play.ts` caps the time of a frame), so frames are also counted in the page, in a small window. `shut` and `open` take a picture of each fixed view in `packages/client/src/floor-stats.ts` and count its draw calls and triangles. The numbers are for comparing before and after on the same machine, with nothing else running.

## Rules and ownership

| Part | Owner file |
| --- | --- |
| Shapes, prompts, the use rule, item fit, poses, the swept space, builders (`storageUnit`, `underDrawer`) | [storage.ts](../packages/shared/src/storage.ts) |
| Item types, including the Envelope | [items.ts](../packages/shared/src/items.ts) |
| Synchronized state: `storage` (open, item, by) | [state.ts](../packages/shared/src/state.ts) |
| Server checks: reach, facing, timing, wanted state, one pickup per item, round reset | [server storage.ts](../packages/server/src/storage.ts) |
| Furniture with drawers and doors, and the small details | [furniture.ts](../packages/shared/src/tower/furniture.ts) |
| Drawers and doors drawn, animated, highlighted and aimed at | [storage-view.ts](../packages/client/src/storage-view.ts), [aim.ts](../packages/client/src/aim.ts), [play.ts](../packages/client/src/play.ts) |
| Tests | `tests/storage-room.test.ts`, `tests/storage-map.test.ts`, `tests/tower-detail.test.ts`, `tests/hidden-faces.test.ts`, `tests/tower-storage-room.test.ts` (each level's own furniture with six players), the drawer test in `tests/browser.spec.ts`, `tests/levels.spec.ts` (each upper level in the browser with two players) |
