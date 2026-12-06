---
name: hop-game-studio
description: Use OpenAI Game Studio for HOP browser-game architecture, Three.js, game UI, asset pipelines, and playtest planning.
---

1. If `.hop-tooling/game-studio/skills/game-studio/SKILL.md` is missing, run `./scripts/setup-agents.sh` from the repository root.
2. Read that skill and the relevant sibling guidance. Use `web-game-foundations` and `three-webgl-game` for engine and scene boundaries, `web-3d-asset-pipeline` for assets, `game-ui-frontend` for HUD design, and `game-playtest` for playtest coverage. Follow references relative to the file containing them.
3. Apply HOP's accepted decisions. Use the pinned Playwright CLI for browser interaction and Impeccable when the task calls for visual refinement. Use the host's image capability when available or a local placeholder asset.
