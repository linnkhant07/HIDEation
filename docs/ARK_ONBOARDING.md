# Ark’s HOP onboarding

## Run the game

Use macOS, a Playwright-supported Linux distribution, or WSL. Install Git, Bash, Node.js 22.12+ on the 22.x line or Node.js 24+, pnpm 10.34.9, curl, and tar. From WSL, run the commands inside WSL.

```sh
git clone https://github.com/linnkhant07/HIDEation.git hop
cd hop
# Switch to the Sprint 0 branch here if it has yet to be merged.
./scripts/setup-dev.sh
./scripts/setup-agents.sh
./scripts/verify-setup.sh
pnpm dev
```

Open [localhost:5173](http://localhost:5173) and create a room. The setup verifier prints `Browser click changed the page to Ready`. A nonzero exit indicates a failed check. If Linux reports missing Chromium libraries, run `./scripts/setup-dev.sh --with-os-deps` and repeat verification. For agent discovery and optional Context7, see the [agent tooling guide](AGENT_TOOLING.md#agent-entry-points).

## Sprint 1 handoff

1. Create your map branch from the agreed Sprint 0 baseline. Edit Office Building in [office-map.ts](../packages/shared/src/office-map.ts), and the public types are in [contracts.ts](../packages/shared/src/contracts.ts).
2. To preview while the server is offline, run `pnpm --filter @hop/shared build` and then `pnpm --parallel --filter @hop/shared --filter @hop/client dev`. Open [the fixture preview](http://localhost:5173/?fixture). It renders the same map geometry with six mocked players.
3. Use [fixtures.ts](../packages/shared/src/fixtures.ts) for contract-shaped player, interaction, inventory, and match data. Keep map features procedural and keep each solid’s render mesh and collider driven by the same box.
4. Keep at least six safe spawns. Walk new routes in a room before handing off a map change. The physics and multiplayer tests run on separate test geometry, so you can change the live layout freely. Run `pnpm test` and include the result plus a fixture screenshot with your map PR.
5. Ark owns map geometry, layout, and spawn and interaction placement. Linn owns room simulation and server gameplay. Coordinate contract changes and the first integration run together. See the [map contract and test expectations](SPRINT_0.md#map-contract).
