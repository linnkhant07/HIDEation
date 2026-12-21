# Sprint 1A match engine

The server exposes a private `hunt` room on the shared [hunt fixture](../packages/shared/src/hunt-fixture.ts). The existing browser entry point still hosts Office Tower practice rooms. Ark can author map anchors independently using the [hunt map contract](../packages/shared/src/hunt.ts).

## Round rules

- The host starts with two to six players. Automatic splits range from one hider and one seeker at two players to four hiders and two seekers at six. The server assigns roles again each round. The host may change the split and speed from the lobby. `HOP_SEEKERS` sets an optional initial preference where the player count allows it.
- Hiders get a head start while seekers are held in place, and the hunt then runs for the round time. By default these are 15 seconds and 3 minutes, and 45 seconds and 15 minutes in Office Tower. Before a round, the host can choose a head start of 15 to 120 seconds in steps of 5 and a round of 3 to 30 minutes. The server checks both and ignores changes from anyone else or during a round. Timers given to the server at start-up, as tests do, are kept until the host changes them. Only the host can start a rematch. The room keeps one point per round win and resets roles, items, and objectives between rounds.
- During the hunt, seekers tag a nearby hider in line of sight. A tag transfers the hider to jail and moves their passes to the confiscation locker. An active hider can recover one pass at a time and use the rescue anchor to release a prisoner. Released hiders receive five seconds of recapture protection.
- Four item anchors and two of the fixture's three exits are sampled each round. A hider must reach an open exit and spend one pass to escape. The round ends when the timer expires or every remaining hider is jailed or escaped. Any escape earns the hider team the point. Seekers win otherwise. If every seeker leaves while a hider is still active, hiders win.
- Seeker speeds are 4.2 m/s walking, 7.2 running, and 1.65 sneaking. Sneak takes priority over run. Player snapshots expose authoritative horizontal speed, movement mode, position, and grounded status for spatial bells.

## Client and map handoff

Create `hunt` or join its code through the Colyseus SDK with `{ huntProtocol: 1, name }` and the shared `HuntState` schema. Send `input` as in practice. Send a typed `HuntAction` as a `hunt` message. All item, tag, rescue, and escape requests carry a target ID. The server checks phase, role, status, range, and line of sight.

`state.round` exposes phase, timer, roles, individual inventory, item state, open exits, scores, and results. Item and exit IDs refer to anchors in the map. Jail spawn and release use feet coordinates. Interaction anchors use the point the player reaches from chest height. In this fixture build, player positions and inventories are replicated to room clients. Room state is in memory.

Run `pnpm test tests/hunt.test.ts` to drive the fixture with six SDK clients. A failure exits nonzero. The scenario checks head-start movement, capture, confiscation, recovery, rescue, recapture protection, closed and open exits, scoring, and rematch.
