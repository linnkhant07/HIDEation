# Shared HOP skills

This directory is the canonical copy used by Codex, Cursor and Gemini CLI. Claude Code uses generated relative links created by `scripts/setup-agents.sh`. [Onboarding and upstream sources](../../docs/AGENT_TOOLING.md)

## Choose by task

| Need | Skill |
| --- | --- |
| Engineering design, diagnosis, review or verification | pstack skills such as `architect`, `correct`, `poteto-tdd`, `sharpen`, `verify-commands`, and `swarm` for authorized parallel work |
| Game architecture, Three.js integration, HUD, assets or playtest planning | `hop-game-studio` |
| Browser interaction and observable behavior checks | `playwright-cli` |
| Library documentation | `context7-mcp` |
| Creative UI direction, critique and refinement | `impeccable` |
| Specialist shader, VFX, gameplay or rendering diagnosis | The matching `threejs-*` specialist |
| Raster asset generation | The host's ImageGen capability or the asset workflow in the onboarding guide |

HOP's project conventions govern all workflows. Use the agent's default capabilities and honor its permission model. Read supporting references from the canonical skill tree so file paths work through every adapter.

## Planned HOP skills

Create each skill in the sprint that establishes its interface and testing surface. Each skill should provide the inputs and commands that work in that sprint, repeatable fixtures or scripts, pass criteria, and a way to collect evidence.

| Planned skill | Create after | Acceptance evidence to encode |
| --- | --- | --- |
| `hop-multiplayer-test` | Session and transport contracts plus a multi-client harness | Seeded 5–6 client runs with join, disconnect, reconnect and synchronized round state |
| `hop-map-builder` | Map schema, unit conventions and map loader | Valid bounds, spawn and hiding locations, collision and traversal checks against a fixture |
| `hop-gameplay-verification` | Runnable round loop plus stable test controls | Reproducible role assignment, objective transitions and round results with browser evidence |
| `hop-minigame-builder` | Minigame lifecycle, registration and result interfaces | Deterministic start, scoring, timer, teardown and exactly one submitted result |
| `hop-ability-builder` | Ability contract with authority, targeting and cooldown semantics | Accepted and rejected activation, bounded timers and multiplayer state convergence |
