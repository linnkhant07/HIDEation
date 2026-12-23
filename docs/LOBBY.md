# Match lobby

A match is gathered in a menu, with no 3D map behind it. **Create Private Room**, choosing a map and pressing **Select Map** opens it, and guests arrive there with the room code. Practice has no lobby: it opens the map at once, is for one player, and shows no room code.

## What players see

- **Players** as their character in a circle with their name, HOST on the host, a green tick on everyone who is ready, and a dashed circle for each open place.
- **Random / Selected**, at the top. Only the host can switch; others see which one is on.
  - **Random:** the host sets how many hiders and seekers there are, and the game picks who. Until the host changes it, the game chooses the number: 1v1, 2v1, 3v1, 3v2, 4v2.
  - **Selected:** players jump between the two teams with **Join**. The teams begin with the numbers of the random game.
  - Either team can have one to five players, so six can play anything from 1v5 to 5v1.
- **Settings:** head start (15 to 120 s), round time (3 to 30 min), hider speed and seeker speed (75 to 150%). Everyone can look; only the host can change them. **Reset to Default** brings back what the map starts with.
- **Start Game** for the host, and **Ready** in the same place for everyone else. The host can start once there are at least two players, everyone else is ready, and neither selected team is empty.

## From the lobby to the round and back

| Phase | What happens | Room code |
| --- | --- | --- |
| `waiting` | The lobby. | works |
| `loading` | The loading screen. Players are already in place, and nobody can move. The head start begins when everyone's map is on screen, or after 30 s (`loadSeconds`). | refused |
| `head-start`, `hunting` | The round. | refused |
| `finished` | The result stays up for 8 s (`resultSeconds`). | refused |
| `waiting` | Everyone is back in the lobby and gets ready again. Teams, settings and scores stay. | works |

A player who loses the connection is not ready until they are back and press Ready again. When the host leaves, the next player becomes the host.

## Contract

The server owns every rule ([hunt-room.ts](../packages/server/src/hunt-room.ts)); the client only shows the room's state ([lobby.tsx](../packages/client/src/lobby.tsx)). `startBlock` in [hunt.ts](../packages/shared/src/hunt.ts) says why a game cannot start, and both sides use it.

- `round.seats`: each player's `ready` and `team`. `team` counts only while `round.teamMode` is `selected`.
- `hunt` messages: `ready`, `team`, `settings`, `reset`, `start`, and `loaded`, which each player sends when their map is on screen. `rematch` is gone.
- Every match map needs five seeker spawns.
- `HUNT_PROTOCOL` is 6, so older clients are turned away with the usual "update" message.
- Practice rooms have one place. The browser tests open six with `HOP_PRACTICE_SEATS=6`, so that two players can meet without playing a round.

## Not built yet

- Changing the map from the lobby.

## Checks

`tests/lobby-room.test.ts` covers the rules with real clients. The duel in `tests/browser.spec.ts` goes from the lobby through a round and back.
