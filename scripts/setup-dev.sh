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

for command in git node pnpm curl tar; do
  command -v "$command" >/dev/null || { echo "Required command missing: $command. See docs/ARK_ONBOARDING.md." >&2; exit 1; }
done
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (!(major === 22 && minor >= 12 || major >= 24)) process.exit(1)' ||
  { echo "Install Node.js 22.12+ (22.x) or 24+ before setup." >&2; exit 1; }

required_pnpm=$(node -p 'require("./package.json").packageManager.split("@")[1]')
if ! current_pnpm=$(pnpm --version) || [[ "$current_pnpm" != "$required_pnpm" ]]; then
  echo "Use pnpm $required_pnpm. Install it with npm install --global pnpm@$required_pnpm." >&2
  exit 1
fi
pnpm install --frozen-lockfile --ignore-scripts ||
  { echo "Unable to install locked workspace dependencies. Check registry access and the Node/pnpm versions." >&2; exit 1; }

if [[ "${1:-}" == --with-os-deps ]]; then
  set -- --with-deps
fi
./scripts/playwright.sh install-browser chromium "$@" ||
  { echo "Unable to install Chromium. Check CDN access and the Playwright host requirements in docs/AGENT_TOOLING.md." >&2; exit 1; }
echo "Development tooling ready. Run ./scripts/setup-agents.sh next."
