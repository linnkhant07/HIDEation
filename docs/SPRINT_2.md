# Sprint 2 game depth

Run `./scripts/setup-dev.sh` on a fresh checkout, then `pnpm dev`. Open [localhost:5173](http://localhost:5173).

- **Office Tower practice** has two mint-colored stations just behind the spawn row. Approach a station and press E or click its prompt to play Codeword or Minesweeper. CCTV is used at the jail monitor ([CCTV](CCTV.md)). Practice puzzles award no powers.
- **Office Tower match** uses the tower layout and match anchors. **Fixture match** exercises the same systems in a small arena. Join with the room code before the host starts the round. The code selects the map and mode. A hunt supports two to six players.
- Before starting or rematching, the host can set the hider and seeker speed from 75% to 150% of each team's base movement and choose a supported team split. Automatic splits for two through six players are 1v1, 2v1, 3v1, 3v2, and 4v2. The server fills both teams when the round starts.
- The host selects Tag, Name-tag code, or Water blaster before starting a round. Seekers can press F to tag or fire when the target prompt appears. A tag needs the hider under the center dot and within 1.65 m. Name-tag mode reveals a four-digit code only to a seeker in reach and sight of that hider. Enter the visible code to attempt capture.
- During the hunt, play a station to earn a team-appropriate power. Each player can earn one reward per station per round. Open Match tools for inventory, cooldowns, target selection, and radio peers. Nearby prompts cover pass pickup and recovery, jail rescue, and escape. Use the jail post and stay within reach for two seconds to release a prisoner. The latch is audible nearby, and the released hider has brief recapture protection.

## Server rules and client contract

- **Puzzles.** Send `puzzle` requests to start at a station, play an ordered move, or cancel. The private `puzzle` reply exposes the visible board and acknowledged sequence. Sessions expire in 75 seconds. The server checks station reach, role, current round, and reward capacity before accepting a move. Replayed moves cannot grant a second reward.
- **Powers.** A second life automatically prevents the next valid capture and grants brief protection. Proximity warns an equipped active hider on entry within 5 m and rearms past 6 m. A vertical cutoff prevents warnings across floors. Stun lasts two seconds and checks reach and line of sight. A hint pins an available pass. A scan pins an opponent's position at the moment of use and privately notifies that opponent. Active tools share a three-second cooldown. Radio ownership and reachable peer/jail state are published privately for the later voice integration.
- **Capture.** Successful tags, name-tag checks, and aimed water hits use the same jail, inventory, and recapture rules and emit a `capture` event. The server validates team, status, range, line of sight, cooldown, and aim. For a tag, the client checks the center dot and the server checks that the seeker faces the hider (within 75°), because it does not receive the camera. Rejected attempts do not jail anyone.
- **CCTV and blackout.** CCTV now works only at a physical monitor; see [CCTV](CCTV.md). The earlier remote feed request is removed. A host can trigger one eight-second blackout per round, which dims the scene, plays a cue after browser audio is unlocked, and closes every CCTV feed until it ends. Escaped players cannot use cameras, radio, or powers. Normal room snapshots still carry existing player transforms.
- **Maps.** [The shared contract](../packages/shared/src/depth.ts) defines stations, cameras, monitors, private tool profiles, notices, and requests. [Office Tower](../packages/shared/src/office-map.ts) and the [hunt fixture](../packages/shared/src/hunt-fixture.ts) provide public anchors. Changes to Ark's unreleased TTC content live separately.

## Verification

`pnpm test` checks puzzle rules, duplicate rewards, tool validation, capture rules, and real five- and six-client match scenarios. `pnpm test:e2e` covers browser room flows, the two practice puzzles, and CCTV at the jail monitor. An assertion failure exits nonzero. Use the Office Tower mode for the joint playtest with friends.
