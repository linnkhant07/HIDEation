# First-person camera and free look

The game is first person only. The camera sits at the player's eyes, lower while sneaking, and the mouse or arrow keys turn it. CCTV is the one other view (see [CCTV](CCTV.md)).

## Three directions

| Direction | Value | Set by |
| --- | --- | --- |
| Body | `yaw` | The mouse, except during free look |
| Movement | WASD relative to `yaw` | The keys. Looking never steers |
| Look | `yaw + headYaw`, and `pitch` | The mouse, always |

## Free look

Hold **Left Alt** and move the mouse to look around without turning your body. You can stand, walk or run meanwhile, and you keep going the way your body faces. Let go and the view swings back to straight ahead in about 0.2 seconds.

- **Limits.** 120° to either side (`FREE_LOOK_YAW`) and about 69° up or down (`LOOK_PITCH`). You can see well over your shoulder, not straight back.
- **What others see.** Your head turns and nods where you look, in free look or not. The neck turns up to 80° (`NECK_YAW`). Past that the shoulders turn the rest, and the legs keep facing where the body does.
- **Using and tagging.** The target must be under the center dot and within 75° of where your body faces, as before. You can't use or tag something behind you by looking back at it.
- **Hiding.** Free look does nothing in a locker or under a desk. A desk has its own limits (see [Desks](DESKS.md)).
- **Other Alt shortcuts.** While Left Alt is held, the game's keys stay the game's. Other keys, such as Alt+Tab, are left to the browser and the system.

## Your own body

Looking down shows your own body, without the head and neck you look out of. While you sneak it is drawn 16 cm further back for you than for others, because a crouched body leans forward under the camera. The body is left out inside a locker and for the 0.3 seconds it takes to get under a desk or out again.

## Network

`input` messages carry optional `headYaw` and `pitch` beside `yaw`. The server limits both with `limitLook`, and shares them on the player, so they sync only when they change. `headYaw` is always 0 in a locker and under a desk. A message with a value that isn't a possible angle is ignored.

| Part | Owner file |
| --- | --- |
| Limits (`limitLook`) | [look.ts](../packages/shared/src/look.ts) |
| Message and player fields | [contracts.ts](../packages/shared/src/contracts.ts), [state.ts](../packages/shared/src/state.ts) |
| Server check | [practice-room.ts](../packages/server/src/practice-room.ts) |
| Alt, mouse and swinging back | [play.ts](../packages/client/src/play.ts) |
| Camera position | [camera.ts](../packages/client/src/camera.ts) |
| Head, shoulders and own body (`poseLook`, `settleOwnBody`) | [avatar.ts](../packages/client/src/avatar.ts) |

## Verification

- `tests/camera.test.ts`: eye position, and aiming at all five rows of the locker wall.
- `tests/free-look.test.ts`: limits, message checks, head, shoulders and legs, and the camera staying clear of the player's own body.
- `tests/free-look-room.test.ts`: two real clients looking around at once while one walks, and the server's limits.
- `pnpm test:e2e`: no camera button, V does nothing, running straight on while looking back, swinging back on release, and a second player watching the head turn.

## Known gaps

- Standing still, your chest hides your legs from your own view. They show while you walk, run or sneak.
- Automated tests can't show how every browser treats Left Alt. Check Alt+D and Alt+arrow keys by hand in the browsers you play in.
