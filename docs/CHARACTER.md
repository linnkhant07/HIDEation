# Characters

Players choose how they look on the main menu. Ark owns the design. The two default characters are **MALE** and **FEMALE**, cartoon figures in a red track jacket over a white T-shirt, with a white name tag on the back like the ones in *Running Man*. They replaced the capsule placeholder on 2026-12-22, and customizing was added on 2026-12-23.

**AKMK**, **KK**, **KMSM**, **LKTY**, **SKTN**, **TZ** and **ZJA** are ready-made characters modelled on real people, who agreed to it. Ark approved the looks of LKTY and AKMK on 2026-12-22 and the others on 2026-12-23. Their photos are not in this repository, and a real person needs to agree before being added.

## What players see

- **First screen.** The player's character, caught in a flashlight with a shocked face. The round yellow button opens customizing. **Player Name** is required: Create Private Room, Practice and Join stay off until it is filled in.
- **Customizing.** The character stands on a plate and turns when dragged (or with the arrow keys). At the top is the same Player Name, and a switch between Close-Up, which follows the part being changed, and Full Body. The tabs are Head, Tops, Bottoms, Feet and Accessories.
  - **Head → Characters** picks MALE, FEMALE or one of the special characters. Switching to another one replaces the head and takes off all accessories, except that AKMK and KK come with square glasses and TZ with dark brown Classic ones. Tops, bottoms, socks and shoes stay. **Head → Customize** is the player's own head: hair, face, eyes, nose, ears and mouth, with a moustache or beard. It starts exactly as MALE or FEMALE, never as a special character, keeps the clothes and accessories except the glasses that came with the character, and **Reset to** puts it back.
  - **Tops** are two layers that combine: the inner one (T-shirt to Tank Top) and the outer one (none, Track Jacket to Cardigan), each with short or long sleeves.
  - **Bottoms**, **Socks**, **Shoes** and **Accessories** (hats, glasses, masks, neck, gloves, wrist) go on any character. Clothes come in their own color, which is first in the color row. Only clothes with stripes offer stripe colors.
  - Most colors can be mixed freely behind the rainbow **+**. Eyebrows and moustaches follow the hair until changed.
- **Save** keeps the look in this browser (`hop.look` in `localStorage`) for next time. Leaving with unsaved changes asks first. The name is not part of the look and needs no saving.
- **Without a saved look** a player gets MALE in a track jacket and sweatpants of a random color whose jacket nobody else in the room wears. Players who choose may wear the same.
- **Name tag.** The player's own name, on the upper back. Long names are drawn narrower, then smaller. No hair reaches it.
- **Names.** Up to 12 characters: English letters, digits, spaces and `. _ - '`. The menu drops anything else as it is typed and the server applies the same rule (`cleanName`). With nothing usable left, the server turns the player away.
- **Moving.** Arms and legs swing with the distance covered. Running bends the elbows and leans forward. Sneaking is a crouch 77% as tall as standing (`SNEAK_HEIGHT`), the same height as before, and the camera comes down with it.

## The contract

`PlayerLook` in [looks.ts](../packages/shared/src/looks.ts) is everything a player can choose, and `LOOK_CHOICES` and `LOOK_COLORS` are all there is to choose from.

1. The client sends `look` with the join options, next to `name`, or leaves it out when nothing was ever saved.
2. The server passes it through `cleanLook`. A missing or unknown value becomes MALE's; it is never an error. The colors in `MIXED_COLORS` may be any `#rrggbb` color, in lower case.
3. `look` in `PlayerState` is that look packed into one short text (`packLook`). Read it with `unpackLook`. It is set on joining and never changes after that. It replaced `suit`.

`HUNT_PROTOCOL` went from 3 to 4 with this, and to 5 with the five characters added on 2026-12-23, so match rooms turn older clients away with the usual "update" message. (It is 6 since the [lobby](LOBBY.md) was added and the name-tag and water capture modes removed the same day.) Adding a field or a choice changes the packed text: raise it again.

## Fairness

Every character uses the same `SKELETON`: 1.71 m tall and 0.57 m wide. Only a mohawk (1.77 m) and hats (up to 1.82 m) stand higher, and all fit in a locker. How a character looks never changes movement, collisions, tagging or hiding. Those use their own simple shapes in [physics.ts](../packages/shared/src/physics.ts), [aim.ts](../packages/client/src/aim.ts) and `deskBody` in [desks.ts](../packages/shared/src/desks.ts).

Hats and hands reach further than the shape players move by, so what others see is adjusted, never where the player is:

- **Walls and doors.** A character close to one is drawn up to 35 cm further back from it ([body-clearance.ts](../packages/client/src/body-clearance.ts)).
- **Lockers.** The hat is not drawn while the door is fully shut, and is back as it opens.
- **Desks.** A hider lies down in front of the desk and then slides in, in 0.3 s, and comes out the same way (`deskSlide` in `avatar.ts`).

## Where things are

| What | File |
|---|---|
| What can be chosen, and the rules for it | [looks.ts](../packages/shared/src/looks.ts) |
| Suit colours, name rules, the random suit | [players.ts](../packages/shared/src/players.ts) |
| The customizing screen, and saving the look | [customize.tsx](../packages/client/src/customize.tsx) |
| The menu's 3D view and the pictures on the choices | [stage.ts](../packages/client/src/stage.ts) |
| The shared body, and putting a character together from a look | [character.ts](../packages/client/src/character.ts) |
| The default heads and every choice for an own head | [heads.ts](../packages/client/src/heads.ts) |
| Tops, bottoms with socks, and shoes | [tops.ts](../packages/client/src/tops.ts), [bottoms.ts](../packages/client/src/bottoms.ts), [shoes.ts](../packages/client/src/shoes.ts) |
| Hats, masks, neckwear, gloves and wristwear | [accessories.ts](../packages/client/src/accessories.ts) |
| Glasses | [glasses.ts](../packages/client/src/glasses.ts) |
| The special characters' heads and hair | [friends.ts](../packages/client/src/friends.ts) |
| Colours, and painted parts | [pieces.ts](../packages/client/src/pieces.ts) |
| Rounded shapes the model is built from | [body-shapes.ts](../packages/client/src/body-shapes.ts) |
| Drawing the name on the tag | [name-tag.ts](../packages/client/src/name-tag.ts) |
| Walking, running, sneaking, looking and lying poses | [avatar.ts](../packages/client/src/avatar.ts) |
| Putting players in the scene | [yard.ts](../packages/client/src/yard.ts) |

The menu's 3D view draws only when something changes, so it costs nothing while it stands still. It is thrown away when a room starts.

## The body

The joints are `hips` → `spine` → `neck` → `head`, `spine` → `shoulder` → `elbow` → `wrist`, and `hips` → `hip` → `knee` → `ankle`, left and right. Each part is a separate named mesh on its joint: head, face, hair, neck, torso, pelvis, upper arms, forearms, hands, thighs, shins, feet and name tag. The parts are rounded and overlap, so bends stay closed.

One character is about 21 to 30 meshes. The default one is about 34,000 triangles, and the heaviest outfit found is 122,000. The knitted Thief mask is 19,000: `ribs` in [accessories.ts](../packages/client/src/accessories.ts) leaves out the points nobody would miss. The shapes are built once and shared by everyone who wears them; only the colours differ.

## Adding a character or a choice

1. Every character has the same body and can wear any clothes. Only the head is their own.
2. For a person, add their measurements, colours and hair to [friends.ts](../packages/client/src/friends.ts) with `makeHead`. The top of the hair is always at 1.71 m. Check their shocked face on the first screen too.
3. Add the name to `LOOK_CHOICES.character` in [looks.ts](../packages/shared/src/looks.ts), the head to `FRIENDS` in [character.ts](../packages/client/src/character.ts). Its card appears under **Special** by itself, in alphabetical order. Raise `HUNT_PROTOCOL`.
4. For a new hairstyle, face, nose and so on, add it to `LOOK_CHOICES` and to its table in [heads.ts](../packages/client/src/heads.ts). The type check fails until both have it, and its picture appears by itself.
5. Leave `SKELETON` alone. The poses, the first-person camera and the desk and locker fits depend on it.

## Tests

- `tests/players.test.ts`: names, suits, the look rules, a new own head being exactly a default one, equal size for every head, the name tag clear of hair, and feet on the floor through every step.
- `tests/looks.test.ts`: every top over every other, everything worn fitting under the tightest desks and in a locker, and staying out of walls and doors.
- `tests/multiplayer.test.ts`: nobody joins without a name, everyone in a full room sees the look each player chose, and the rest get different suits.
- `tests/free-look.test.ts` and `tests/desk-layout.test.ts`: looking around, lying under every desk, every head under the tightest ones, and the first-person camera staying clear of the body.
- `tests/browser.spec.ts`: customizing, mixing a color, saving, reloading and joining a room with it.

## Known limits

- There is no jump or tag animation. The game has no jump, and tagging was not animated before either.
- The look can't be changed inside a room. Leave, change it, and join again.
- The Grasshopper and Giraffe hats (`PUNISHMENT_HATS`) are drawn but nobody can choose them. They are kept for a punishment that is not built yet. They are over 2.1 m tall, so lockers, desks and doorways need checking then.

The name tag's lettering is M PLUS Rounded 1c ExtraBold, under the [SIL Open Font License](../packages/client/src/fonts/LICENSE.txt).
