# First- and third-person camera

The game has one player character and one movement system. Only the camera changes between views. Press V, or click the 🎥 **1P / 3P** button in the bottom-right corner, to switch. A switch takes 0.35 seconds and never moves or turns the player.

- **Third person** keeps the original camera: behind and above the right shoulder, trailing the player slightly. It pulls in front of walls, shelves and locker doors. The center dot sits over the shoulder, about half a metre right of the character. To aim at a locker, stand a little to its left. Inside a large locker it moves to the top back corner of the locker and looks over your head instead (see [Lockers](LOCKERS.md)).
- **First person** puts the camera at eye height (lower while sneaking) and hides your own character. You can look further up and down than in third person.

Locker targeting always uses the center of the screen, so it follows whichever view is active. Reach (2.4 m from the chest) and every other rule stay the same in both views.

## Settings

All settings are in [camera.ts](../packages/client/src/camera.ts):

- `DEFAULT_CAMERA_MODE` sets the view a game starts in (`'third'` or `'first'`). The choice lasts until the browser tab closes.
- `CAMERA_MODES` lists the views players can use. Remove one to drop that view. With only one left, the button disappears and V does nothing.
- `CAMERA_SWITCH_SECONDS` and `PITCH_LIMITS` control the switch speed and how far each view can look up and down.

## Verification

`tests/camera.test.ts` checks both camera positions, the smooth blend, the mode toggle, and locker targeting from both views on all five rows of the locker wall. The browser test `uses office lockers in third and first person…` opens and picks up items in both views. It also checks that switching leaves the server position unchanged and keeps the inventory.
