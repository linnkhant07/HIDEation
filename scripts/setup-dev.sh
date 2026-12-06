#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

usage() {
  echo "Usage: ./scripts/setup-dev.sh [--with-os-deps]"
}
case "${1:-}" in
  --help|-h) usage; exit 0 ;;
  ""|--with-os-deps) ;;
  *) usage >&2; exit 2 ;;
esac
if [[ $# -gt 1 ]]; then usage >&2; exit 2; fi

for command in git node npm; do
  command -v "$command" >/dev/null || { echo "Required command missing: $command. See docs/AGENT_TOOLING.md." >&2; exit 1; }
done
node -e 'const major = Number(process.versions.node.split(".")[0]); if (major !== 22 && major < 24) process.exit(1)' ||
  { echo "Install Node.js 22 or 24+ before setup." >&2; exit 1; }
npm_major=$(npm --version | cut -d. -f1)
if [[ "$npm_major" -lt 10 ]]; then echo "Install npm 10 or newer." >&2; exit 1; fi

lock_hash=$(node -e 'console.log(require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync("package-lock.json")).digest("hex"))')
stamp=node_modules/.hop-tooling-lock
if [[ -f "$stamp" && "$(cat "$stamp")" == "$lock_hash" ]] && npm ls --all --silent >/dev/null 2>&1; then
  echo "Locked npm dependencies already installed."
else
  npm ci --ignore-scripts --no-audit --no-fund --cache .hop-tooling/npm ||
    { echo "Unable to install locked npm dependencies. Check registry access and Node/npm versions." >&2; exit 1; }
  printf '%s\n' "$lock_hash" > "$stamp"
fi

if [[ "${1:-}" == --with-os-deps ]]; then
  set -- --with-deps
fi
./scripts/playwright.sh install-browser chromium "$@" ||
  { echo "Unable to install Chromium. Check CDN access and the Playwright host requirements in docs/AGENT_TOOLING.md." >&2; exit 1; }
echo "Development tooling ready. Run ./scripts/setup-agents.sh next."
