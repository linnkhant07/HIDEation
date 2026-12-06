#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
export PLAYWRIGHT_BROWSERS_PATH="$root/.hop-tooling/browsers"
export PLAYWRIGHT_MCP_BROWSER="${PLAYWRIGHT_MCP_BROWSER:-chromium}"
export NO_UPDATE_NOTIFIER=1
# This pinned CLI exposes a daemon directory override on macOS and Linux.
export PWTEST_DAEMON_SESSION_DIR="$root/.hop-tooling/playwright-daemon"
exec "$root/node_modules/.bin/playwright-cli" "$@"
