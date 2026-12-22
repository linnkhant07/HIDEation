# Characters

Every player is drawn as the default character: a cartoon man in a zip-up tracksuit with white stripes, and a white name tag on his back like the ones in *Running Man*. He is also the template for later characters. Ark owns the design. It replaced the capsule placeholder on 2026-12-22.

Two more characters are ready but not yet used in play, because there is no menu to choose them: **LKTY** and **AKMK**, modelled on real people. Ark approved both looks on 2026-12-22. Their photos are not in this repository, and a real person needs to agree before being added.

## What players see

- **Suits.** Green, red, blue, purple, yellow, orange and black. The server gives everyone who joins a random suit nobody else in the room wears. There are seven suits for at most six players.
- **Name tag.** The player's own name, on the upper back. Long names are drawn narrower, then smaller.
- **Names.** Up to 12 characters: English letters, digits, spaces and `. _ - '`. The menu drops anything else as it is typed and the server applies the same rule (`cleanName`). With nothing usable left, the player is `Guest 1` to `Guest 6`.
- **Moving.** Arms and legs swing with the distance covered. Running bends the elbows and leans forward. Sneaking is a crouch 77% as tall as standing (`SNEAK_HEIGHT`), the same height as before, and the camera comes down with it.

## Fairness

Every character uses the same `SKELETON`: 1.71 m tall and 0.57 m wide. How a character looks never changes movement, collisions, tagging or hiding. Those use their own simple shapes in [physics.ts](../packages/shared/src/physics.ts), [aim.ts](../packages/client/src/aim.ts) and `deskBody` in [desks.ts](../packages/shared/src/desks.ts).

## Where things are

| What | File |
|---|---|
| Suit colours, name rules, who gets which suit | [players.ts](../packages/shared/src/players.ts) |
| The shared body, the default head, and the list of characters (`CHARACTERS`) | [character.ts](../packages/client/src/character.ts) |
| LKTY's and AKMK's heads, hair and glasses | [friends.ts](../packages/client/src/friends.ts) |
| Colours, and painted parts | [pieces.ts](../packages/client/src/pieces.ts) |
| Rounded shapes the model is built from | [body-shapes.ts](../packages/client/src/body-shapes.ts) |
| Drawing the name on the tag | [name-tag.ts](../packages/client/src/name-tag.ts) |
| Walking, running, sneaking, looking and lying poses | [avatar.ts](../packages/client/src/avatar.ts) |
| Putting players in the scene | [yard.ts](../packages/client/src/yard.ts) |

`suit` in `PlayerState` is an index into `SUITS`. The server sets it on joining and it never changes after that.

## The body

The joints are `hips` → `spine` → `neck` → `head`, `spine` → `shoulder` → `elbow` → `wrist`, and `hips` → `hip` → `knee` → `ankle`, left and right. Each part is a separate named mesh on its joint: head, face, hair, neck, torso, pelvis, upper arms, forearms, hands, thighs, shins, feet and name tag. The parts are rounded and overlap, so bends stay closed.

One character is 20 meshes and about 25,000 to 32,000 triangles; glasses add two meshes. The shapes are built once and shared by everyone who wears them; only the colours differ.

## Adding a character

1. Every character has the same body and can wear any suit. Only the head is their own.
2. For a person, add their measurements, colours and hair to [friends.ts](../packages/client/src/friends.ts) with `makeHead`. For something quite different, write a `Head` of your own. The top of the hair is always at 1.71 m.
3. Add the head to `CHARACTERS` in [character.ts](../packages/client/src/character.ts). `createAvatar(suit, name)` then draws it, and the tests check its size and that it fits under the desks.
4. Leave `SKELETON` alone. The poses, the first-person camera and the desk and locker fits depend on it.
5. Still to do before players can choose: a character next to `suit` in `PlayerState`, set by the server, and a menu.

## Tests

- `tests/players.test.ts`: names, suits, equal size for every character, and feet on the floor through every step.
- `tests/free-look.test.ts` and `tests/desk-layout.test.ts`: looking around, lying under every desk, and the first-person camera staying clear of the body.

## Known limits

- There is no jump or tag animation. The game has no jump, and tagging was not animated before either.
- Players can't choose their suit or character yet. Everyone is the default character.

The name tag's lettering is M PLUS Rounded 1c ExtraBold, under the [SIL Open Font License](../packages/client/src/fonts/LICENSE.txt).
