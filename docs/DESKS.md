# Desks and hiding under them

Every desk in Office Tower is a workstation with a chair, and any player can hide under one. That covers 68 desks: 12 in each of the four Floor 3 rooms (301–304), 4 in the Floor 1 open area, 8 in the Floor 2 open area, and one in each office (101–104 and 201–204). The jail's CCTV monitor desk is not one of them. Ark owns the desk layout, the pose and the client. Linn reviews the server rules and synchronized state.

## How it plays

- **Getting under.** Aim the center dot at a free desk within reach (2.4 m), in front of you and in clear view. The prompt reads `H Hide Under Desk`. Press H. The server lays you under the desk. If two players press at the same moment, the server lets the first one in. An occupied desk shows no prompt, so a seeker can't learn that someone is there from the prompt.
- **Under the desk.** You lie on your side along the desk, facing out through the open side, with your knees drawn up and your head toward the desk's east end (+x). You can't walk or turn your body, only your head: up to 60° to either side of straight out and 70° up or down (`DESK_LOOK`), in both camera views. Both views stay under the desk. First person looks out from the front of your drawn head and shows your own body without the head. Looking down shows an arm and the floor. Turning toward your feet shows your torso, arms and a little of your legs. Third person looks from the opposite corner, just under the desktop.
- **What others see.** Your body lies under the desk in the same pose for everyone, and your name tag is hidden. Your head turns to follow where you look, left, right, up and down. It stops at the same limits as your own view, so it never faces the back panel. The chair on the open side screens part of you. The desk's end panels hide you from the sides. From behind, a standing player sees only the back panel, which stops 30 cm above the floor. Seen from the open side or its diagonals, part of your body shows. You are never fully hidden or fully exposed (`tests/desk-layout.test.ts`).
- **Getting out.** Press H again (`H Leave Desk`), facing any way. You stand up at the first clear spot nearby. The server tries beside the chair first, then further out, then behind the desk, then past its ends. A spot must be on the desk's own floor, so you never end up on a chair or other furniture. If every spot is blocked, you stay under the desk until there is room.
- **Freed automatically.** The desk is freed when you leave the room or fail to reconnect within 25 seconds, are tagged and sent to jail, are moved by the game (a round start, a release, a fall), or a round starts.
- **Getting caught.** Seekers capture a hider under a desk from the open side. Captures and stuns aim at the hider's torso, head and knees, and at least one must be in range and in clear view. The desktop, panels and chair block them, so a seeker behind the desk or at its ends has to walk round. The same holds for a player trying to capture or stun from under a desk. Unlike a shut locker, a desk never gives full protection.
- **While hidden** you can't use doors, lockers or elevator buttons. While in a locker, you can't hide under a desk.

## Layout

| Where | Desks | Size | Chair side |
| --- | --- | --- | --- |
| Rooms 301–304 | 4 columns × 3 rows each | 1.7 × 1.0 m | South (+z) |
| Floor 1 open area | 2 × 2 | 2.0 × 1.0 m | South |
| Floor 2 open area | 4 × 2 | 2.0 × 1.0 m | South |
| Offices 101–104, 201–204 | 1 each | 2.0 × 1.0 m | North, behind the desk, facing the door |

Floor 3 desks are 1.7 m wide, just enough for a hider lying down (the body is 1.55 m long). The aisles between columns are 0.9 m, and the middle aisle lines up with the main door. The first row stays clear of a north door swinging in. The side door opens into the aisle between the second row's chairs and the third row. Each office desk faces the door with its chair behind it, so the way in from the door stays clear.

## Rules and ownership

| Part | Owner file |
| --- | --- |
| Desk and chair shapes (`workstation`), the space under a desk, reach point, hiding spot, look limits (`DESK_LOOK`, `deskLook`), exit spots, prompts, request format | [desks.ts](../packages/shared/src/desks.ts) |
| Which desks the map has (`desks` on `MapDefinition`) | [contracts.ts](../packages/shared/src/contracts.ts), [office-map.ts](../packages/shared/src/office-map.ts) |
| Synchronized state: `desks` (desk ID to `occupant`) | [state.ts](../packages/shared/src/state.ts) |
| Server checks: reach, line of sight, facing, one hider per desk, freeing, exits on the same floor, no movement while hidden | [server desks.ts](../packages/server/src/desks.ts), [practice-room.ts](../packages/server/src/practice-room.ts) |
| Where captures and stuns aim (`deskBody`) | [desks.ts](../packages/shared/src/desks.ts), [hunt-depth.ts](../packages/server/src/hunt-depth.ts) |
| The body, the knee joint, the arms, the under-desk pose (`DESK_POSE`) and where its eyes are (`eyesOf`) | [avatar.ts](../packages/client/src/avatar.ts) |
| Under-desk camera (`deskPose`) | [camera.ts](../packages/client/src/camera.ts) |
| Aiming at desks, merged desk and chair drawing, posing every hider, hidden name tags | [aim.ts](../packages/client/src/aim.ts), [yard.ts](../packages/client/src/yard.ts) |
| H prompt and requests | [play.ts](../packages/client/src/play.ts) |

Clients send `desk` messages: `{ kind: 'hide' | 'exit', deskId }`. The server owns every change. `hide` needs the desk within reach, in sight and faced, and free. `exit` needs only that you are under that desk. While a player is under a desk, the server keeps them out of physics: their standing collision body would overlap the desktop. Movement input is ignored, and only the look direction is kept, held to `DESK_LOOK` by the same `deskLook` the client uses. Under a desk, `input` messages also carry `pitch`, and the server shares it as the player's `pitch` so everyone sees the head turn. It is 0 everywhere else.

## Adding desks

In a map file, call `workstation({ id, label, x, floor, z, width, depth, facing })` and add the returned `solids` to the map's solids and the returned `desk` to its `desks`. Desks run along x. `facing` is the z side where the chair stands. A desk must be at least 1.7 m wide for the pose to fit. `tests/desk-layout.test.ts` checks every desk for these:

- it has a chair;
- it doesn't overlap walls, doors or other furniture;
- every doorway stays passable;
- it can be reached and aimed at;
- it has a way out;
- the posed body fits under it;
- the chair screens part of the body.

## Verification

- `tests/desk-layout.test.ts` covers the layout, reach and aim, way out, pose fit, visibility, look limits, the first-person eye and own body, and where a tag reaches from for all 68 desks.
- `tests/desk-room.test.ts` runs hiding with real clients:
  - everyone sees the hider in place;
  - the hider stays still but can look around, no further than the limits;
  - a second player can't share the desk, and the hider can't take a second one;
  - leaving lands beside the chair;
  - two players pressing at once;
  - a disconnect frees the desk;
  - a boxed-in desk keeps its hider;
  - a tag through the side panel is refused, and one from beside the chair jails the hider and frees the desk;
  - a round start frees the desk;
  - a seeker can hide too.
- `pnpm test:e2e` walks to a Floor 1 desk, hides with H, checks the player can't walk, pushes the view past every limit in both views, and has a second player look from in front and from behind. It then leaves with H and takes screenshots of each step.

## Known gaps

- **The splash prompt ignores obstacles.** In water blaster mode, the screen offers to splash any hider in range and straight ahead, even behind a wall or a desk panel, and the server then refuses. That can give a hider away. Tags need the center dot on the hider, so they do not have this problem.
- **Blocky pose.** The placeholder body has no spine, and has arms only under a desk, so the pose is stiff rather than curled up. The backpack folds away while lying down. A rigged character model would allow a smoother pose.
