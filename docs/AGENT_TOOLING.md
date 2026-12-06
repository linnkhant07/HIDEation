# HOP developer onboarding

## Start from a fresh checkout

Install Git, Bash, Node.js 22.12+ on the 22.x line or Node.js 24+, and pnpm 10.34.9. Game Studio setup uses curl and tar. Run these commands in macOS, a Playwright-supported Linux distribution, or WSL with the tools installed inside WSL. Launch the agent in the same environment. On Linux, if Chromium reports missing system libraries, run `./scripts/setup-dev.sh --with-os-deps` to request Playwright's distribution-specific packages. That option can require administrator privileges.

```sh
git clone https://github.com/linnkhant07/HIDEation.git hop
cd hop
./scripts/setup-dev.sh
./scripts/setup-agents.sh
./scripts/verify-setup.sh
```

Run `pnpm dev` to start the game. Open your preferred coding agent at the repository root. Restart the session after skill or configuration changes. The tooling scripts work even if no coding agent is installed. Each developer can install and sign in to their chosen client under its own terms.

- **On clone** you get the shared skills, license notices, agent instructions, and project Context7 configurations. [Tooling manifest](tooling-manifest.json)
- **After setup** you have locked Playwright packages in `node_modules/` and Chromium in `.hop-tooling/browsers/`, a pinned Game Studio copy in `.hop-tooling/game-studio/`, and generated relative links in `.claude/skills/`. Run setup in each new checkout or worktree.
- **Optional** `./scripts/setup-agents.sh --with-impeccable` adds the engine to `.hop-tooling/impeccable/`. Use `export IMPECCABLE_HOME="$PWD/.hop-tooling/impeccable"` from the repository root before launching the agent from that shell, or use the same prefix when calling the skill's launcher. The design references can also be applied directly. The skill's upstream launcher uses a user cache if called without the project cache override.
- **Optional** `./scripts/verify-setup.sh --context7` makes an anonymous public documentation request. If remote access or the anonymous quota is unavailable, consult the upstream library documentation for the installed version. A personal Context7 key is optional. Configure it in the client's personal secret store if needed.
- **Optional** use the host's ImageGen capability when present. Procedural assets, licensed assets, and local placeholders support the same development workflow. Keep source and usage rights for imported assets. HOP tooling requires no AI provider subscription or API key.

## Agent entry points

| Agent | Instructions and skill discovery | Context7 |
| --- | --- | --- |
| Codex | `AGENTS.md` and `.agents/skills/`. Open the trusted project and inspect `/skills` or use a named skill. | `.codex/config.toml`. Check `codex mcp get context7`. |
| Claude Code | `CLAUDE.md` imports `AGENTS.md`. Setup links each canonical skill into `.claude/skills/`. Check a named skill in the slash picker. | `.mcp.json`. Approve the project server when prompted. |
| Cursor | `AGENTS.md` and `.agents/skills/` in the local editor. Check a named skill in the slash picker. | `.cursor/mcp.json`. Review the server under MCP settings. |
| Gemini CLI | `GEMINI.md` imports `AGENTS.md` and the workspace discovers `.agents/skills/`. Check `/memory show` and `/skills list` in a trusted workspace. | `.gemini/settings.json`. Inspect `/mcp`. |

[Codex skills](https://learn.chatgpt.com/docs/build-skills) · [Claude Code skills](https://code.claude.com/docs/en/skills) · [Claude Code memory](https://code.claude.com/docs/en/memory) · [Cursor skills](https://cursor.com/docs/skills) · [Gemini CLI skills](https://geminicli.com/docs/cli/skills/) · [Gemini CLI context](https://geminicli.com/docs/cli/gemini-md/) · [Context7 client setup](https://context7.com/docs/resources/all-clients)

## Using and maintaining the tools

- **Playwright** uses `./scripts/playwright.sh` in place of the upstream `playwright-cli` command. From the repository root, for example, run `./scripts/playwright.sh open http://localhost:5173 --browser=chromium` once a local dev server exists. The wrapper uses the npm-pinned executable and the checkout's browser and daemon files. The verification script opens a self-contained test page, clicks a button, asserts its changed text, and captures a PNG under `.hop-tooling/smoke/`. [Playwright CLI](https://github.com/microsoft/playwright-cli)
- **Game Studio** is available through `hop-game-studio`. Setup verifies the source archive SHA-256 and extracts only the Game Studio plugin directory, preserving its sibling skill and reference paths. The plugin descriptor declares MIT. A separate license file was absent from the reviewed plugin tree, so the onboarding script fetches the pinned official repository source. [OpenAI Game Studio](https://github.com/openai/plugins/tree/981b02c0c44058b595f3b4180002c3ae3c806d40/plugins/game-studio)
- **pstack** supplies selected engineering skills. Use `architect` for shared decisions, `correct` and `sharpen` for code quality and regression diagnosis, `poteto-tdd` and `verify-commands` for verification, and `swarm` for permitted parallel work. Use the agent's default worker configuration if the upstream role resolver is unavailable. When a workflow references a skill outside the HOP subset, use the equivalent manual step in `AGENTS.md`. Keep credentials and private sources within approved project boundaries. Project setup installs skills without running pstack's interactive model setup, registering personas, or enabling automation. [pstack](https://github.com/mdsmithaustin/pstack)
- **Impeccable** owns creative UI critique and refinement. Use the project skill or its readable references. Setup leaves its automatic hooks disabled. The optional launcher downloads a checksum-pinned engine. [Impeccable](https://github.com/pbakaus/impeccable)
- **Three.js Game Skills** supplement Game Studio for rendering, VFX, mechanics, and performance diagnostics. Use the relevant specialist when needed. The included upstream example scaffold is a reference. HOP chooses its own runtime stack in Sprint 0. [Three.js Game Skills](https://github.com/majidmanzarpour/threejs-game-skills)
- **ImageGen** is already a system skill in supported Codex environments. Check for an image-generation tool in the client. No shared key or second copy is installed. [OpenAI skills catalog](https://github.com/openai/skills)

The [manifest](tooling-manifest.json) records pins, source locations, licensing, and dependencies. To update an upstream skill, review changes in the instructions and supporting files, retain notices in `.agents/licenses/`, update the manifest and applicable lockfile, and rerun onboarding plus verification from a fresh checkout. Generated files in the cache and Claude adapter directories are local.

## Verification scope

The standard verifier checks shared instructions, selected skill files, Claude link targets, the Game Studio revision and key resources, and real Playwright browser behavior. The optional Context7 check tests the hosted service directly. Native client discovery, workspace trust and optional host capabilities need their own checks in each agent. The verifier launches no coding agent and uses no agent account.

On macOS, a managed agent sandbox can prevent Chromium from starting even when the binaries are installed. Run the verifier from a regular terminal or approve the individual test command if your agent offers that option.
