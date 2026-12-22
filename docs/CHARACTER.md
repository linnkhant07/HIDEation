# Characters

Every player is drawn as the default character: a cartoon man in a zip-up tracksuit with white stripes, and a white name tag on his back like the ones in *Running Man*. He is also the template for later characters. Ark owns the design. It replaced the capsule placeholder on 2026-12-22.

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
| The model: skeleton, body parts, face, hair, clothes, colours | [character.ts](../packages/client/src/character.ts) |
| Rounded shapes the model is built from | [body-shapes.ts](../packages/client/src/body-shapes.ts) |
| Drawing the name on the tag | [name-tag.ts](../packages/client/src/name-tag.ts) |
| Walking, running, sneaking, looking and lying poses | [avatar.ts](../packages/client/src/avatar.ts) |
| Putting players in the scene | [yard.ts](../packages/client/src/yard.ts) |

`suit` in `PlayerState` is an index into `SUITS`. The server sets it on joining and it never changes after that.

## The body

The joints are `hips` → `spine` → `neck` → `head`, `spine` → `shoulder` → `elbow` → `wrist`, and `hips` → `hip` → `knee` → `ankle`, left and right. Each part is a separate named mesh on its joint: head, face, hair, neck, torso, pelvis, upper arms, forearms, hands, thighs, shins, feet and name tag. The parts are rounded and overlap, so bends stay closed.

One character is 20 meshes and about 25,000 triangles. The shapes are built once and shared by everyone; only the colours differ.

## Adding a character

1. Add its colours as a `Look`: skin, hair and eyes.
2. For a different face or hairstyle, write another function like `face()` or `hair()` that returns a `Piece`, add it to the kit, and let the look choose it. Keep the top of the hair at 1.71 m.
3. For different clothes, do the same with `torso()`, the arms, the legs and `foot()`. Stay inside the present outline.
4. Leave `SKELETON` alone. The poses, the first-person camera and the desk and locker fits depend on it.
5. To let players choose, add a character ID next to `suit` in `PlayerState`, set by the server.

## Tests

- `tests/players.test.ts`: names, suits, equal size, and feet on the floor through every step.
- `tests/free-look.test.ts` and `tests/desk-layout.test.ts`: looking around, lying under every desk, and the first-person camera staying clear of the body.

## Known limits

- There is no jump or tag animation. The game has no jump, and tagging was not animated before either.
- Players can't choose their suit yet.

The name tag's lettering is M PLUS Rounded 1c ExtraBold, under the [SIL Open Font License](../packages/client/src/fonts/LICENSE.txt).
