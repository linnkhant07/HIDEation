#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

context7=false
case "${1:-}" in
  --context7) context7=true ;;
  --help|-h) echo "Usage: ./scripts/verify-setup.sh [--context7]"; exit 0 ;;
  "") ;;
  *) echo "Unknown argument: $1" >&2; exit 2 ;;
esac
if [[ $# -gt 1 ]]; then echo "Expected at most one argument." >&2; exit 2; fi

require_file() {
  if [[ ! -s "$1" ]]; then
    echo "Missing or empty: $1. Run the onboarding scripts in docs/AGENT_TOOLING.md." >&2
    exit 1
  fi
}

echo "Shared instructions and skills"
for file in AGENTS.md CLAUDE.md GEMINI.md .codex/config.toml .cursor/mcp.json .gemini/settings.json .mcp.json \
    .agents/skills/{architect,correct,sharpen,poteto-tdd,principle-sequence-verifiable-units,verify-commands,swarm,pstack-harness,context7-mcp,hop-game-studio,impeccable,playwright-cli,threejs-aaa-graphics-builder,threejs-aaa-vfx-builder,threejs-debug-profiler,threejs-gameplay-systems}/SKILL.md \
    .hop-tooling/game-studio/skills/{game-studio,three-webgl-game,game-playtest}/SKILL.md \
    .hop-tooling/game-studio/references/{threejs-stack,playtest-checklist}.md; do
  require_file "$file"
done
revision=$(node -p 'require("./docs/tooling-manifest.json").gameStudio.revision')
[[ "$(cat .hop-tooling/game-studio/.revision)" == "$revision" ]] ||
  { echo "Game Studio revision differs from the manifest. Rerun setup-agents." >&2; exit 1; }
[[ "$(cat CLAUDE.md)" == '@AGENTS.md' && "$(cat GEMINI.md)" == '@./AGENTS.md' ]] ||
  { echo "An agent entry point no longer imports AGENTS.md." >&2; exit 1; }
for skill in .agents/skills/*/SKILL.md; do
  directory=${skill%/SKILL.md}
  link=".claude/skills/${directory##*/}"
  if [[ ! -L "$link" || "$(readlink "$link")" != "../../$directory" ]]; then
    echo "Missing or incorrect Claude skill adapter: $link" >&2
    exit 1
  fi
  require_file "$link/SKILL.md"
done

echo "Browser interaction and screenshot"
[[ -x ./node_modules/.bin/playwright-cli ]] ||
  { echo "Run ./scripts/setup-dev.sh to install locked packages." >&2; exit 1; }
expected=$(node -p 'require("./package.json").devDependencies["@playwright/cli"]')
[[ "$(./scripts/playwright.sh --version)" == "$expected" ]] ||
  { echo "Unexpected Playwright CLI version. Rerun setup-dev." >&2; exit 1; }
mkdir -p .hop-tooling/smoke
run_dir=$(mktemp -d .hop-tooling/smoke/run.XXXXXX)
session="hop-setup-${run_dir##*.}"
pw() { ./scripts/playwright.sh -s="$session" "$@"; }
trap 'pw close >/dev/null 2>&1 || true' EXIT
page=$(node -e 'console.log("data:text/html," + encodeURIComponent(`<!doctype html><title>HOP Setup</title><button onclick="this.textContent=\x27Ready\x27">Start</button>`))')
PLAYWRIGHT_MCP_BROWSER=chromium pw open "$page" --idle-timeout=30000 > "$run_dir/open.log"
pw click button > "$run_dir/click.log"
pw eval '() => document.querySelector("button").textContent' --raw > "$run_dir/result.log"
if ! grep -Eq '^("Ready"|Ready)$' "$run_dir/result.log"; then
  cat "$run_dir/"{open,click,result}.log >&2
  echo "The Playwright click did not produce the expected page state." >&2
  exit 1
fi
screenshot="$run_dir/playwright.png"
pw screenshot --filename="$screenshot" > "$run_dir/screenshot.log"
if ! node -e 'const data = require("node:fs").readFileSync(process.argv[1]); if (data.length < 32 || data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") process.exit(1)' "$screenshot"; then
  cat "$run_dir/screenshot.log" >&2
  echo "Expected a PNG at $screenshot" >&2
  exit 1
fi
pw close >/dev/null
trap - EXIT
echo "Browser click changed the page to Ready. Screenshot saved at $screenshot."

echo "Context7 documentation retrieval"
if "$context7"; then
  node scripts/context7-smoke.mjs
else
  echo "Optional live check skipped. Use --context7 to retrieve Three.js documentation."
fi
echo "Check agent-native skill discovery and ImageGen in the agent you launch. See docs/AGENT_TOOLING.md."
