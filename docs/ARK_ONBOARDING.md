# Ark’s HOP onboarding

## 1. Install the prerequisites

Use macOS, a Playwright-supported Linux distribution, or WSL. In WSL, install and run the tools inside WSL. You’ll need Git, Bash, Node.js 22 or 24+, npm 10+, curl, and tar. Make sure your GitHub account can access the repository.

## 2. Clone and verify

```bash
git clone https://github.com/linnkhant07/HIDEation.git hop
cd hop
./scripts/setup-dev.sh
./scripts/setup-agents.sh
./scripts/verify-setup.sh
```

Setup installs the pinned browser tooling and Game Studio guidance. A successful verification prints `Browser click changed the page to Ready` and writes a screenshot under `.hop-tooling/smoke/`. A nonzero exit means setup or verification needs attention. If Linux reports missing Chromium libraries, run `./scripts/setup-dev.sh --with-os-deps` and rerun the verifier.

## 3. Open your coding agent

Open Codex, Claude Code, Cursor, or Gemini CLI from the repository root. Read [AGENTS.md](../AGENTS.md) before starting an initial task. The [agent tooling guide](AGENT_TOOLING.md#agent-entry-points) shows how each client discovers shared skills and connects to Context7.

For an optional live check, run `./scripts/verify-setup.sh --context7`. A successful check prints that Context7 returned `PerspectiveCamera` documentation. The check uses an anonymous request.

## 4. Start your first task

Create a topic branch from `main`. If your task changes a shared interface, agree on its contract and owner with Linn before implementing it. Include the commands you ran and the behavior you verified when opening a pull request.
