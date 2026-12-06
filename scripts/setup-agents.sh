#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-}" in
  --help|-h)
    echo "Usage: ./scripts/setup-agents.sh [--with-impeccable]"
    exit 0 ;;
  ""|--with-impeccable) ;;
  *) echo "Unknown argument: $1" >&2; exit 2 ;;
esac
if [[ $# -gt 1 ]]; then echo "Expected at most one argument." >&2; exit 2; fi
command -v node >/dev/null || { echo "Run ./scripts/setup-dev.sh first." >&2; exit 1; }

mkdir -p .hop-tooling .claude/skills
for skill in .agents/skills/*/SKILL.md; do
  if [[ ! -f "$skill" ]]; then echo "Shared skill files are missing." >&2; exit 1; fi
  directory=${skill%/SKILL.md}
  name=${directory##*/}
  link=".claude/skills/$name"
  target="../../$directory"
  if [[ -L "$link" && "$(readlink "$link")" == "$target" ]]; then continue; fi
  if [[ -e "$link" || -L "$link" ]]; then
    echo "Cannot create Claude adapter at $link because that path already exists. Move the existing entry and rerun." >&2
    exit 1
  fi
  ln -s "$target" "$link"
done

revision=$(node -p 'require("./docs/tooling-manifest.json").gameStudio.revision')
destination=".hop-tooling/game-studio"
if [[ ! -f "$destination/.revision" || "$(cat "$destination/.revision")" != "$revision" ||
      ! -s "$destination/skills/game-studio/SKILL.md" || ! -s "$destination/references/threejs-stack.md" ]]; then
  stage=$(mktemp -d .hop-tooling/game-studio.XXXXXX)
  trap 'rm -rf -- "$stage"' EXIT
  archive_url=$(node -p 'require("./docs/tooling-manifest.json").gameStudio.archive')
  curl -fsSL --retry 2 --connect-timeout 15 --max-time 120 "$archive_url" -o "$stage/source.tgz" ||
    { echo "Game Studio download failed. Check access to codeload.github.com." >&2; exit 1; }
  node - "$stage/source.tgz" <<'NODE'
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { sha256 } = require('./docs/tooling-manifest.json').gameStudio;
if (createHash('sha256').update(readFileSync(process.argv[2])).digest('hex') !== sha256) {
  throw new Error('Game Studio archive checksum mismatch');
}
NODE
  tar -xzf "$stage/source.tgz" -C "$stage" --strip-components=2 "plugins-$revision/plugins/game-studio"
  test -s "$stage/game-studio/skills/game-studio/SKILL.md"
  test -s "$stage/game-studio/references/threejs-stack.md"
  printf '%s\n' "$revision" > "$stage/game-studio/.revision"
  if [[ -e "$destination" || -L "$destination" ]]; then
    mv "$destination" "$stage/previous"
  fi
  if ! mv "$stage/game-studio" "$destination"; then
    if [[ -e "$stage/previous" || -L "$stage/previous" ]]; then mv "$stage/previous" "$destination"; fi
    exit 1
  fi
fi
echo "Game Studio $revision and shared skills are ready."

if [[ "${1:-}" == --with-impeccable ]]; then
  IMPECCABLE_HOME="$PWD/.hop-tooling/impeccable" .agents/skills/impeccable/scripts/impeccable --version ||
    { echo "Optional Impeccable engine setup failed. See docs/AGENT_TOOLING.md." >&2; exit 1; }
else
  echo "Optional Impeccable engine: use --with-impeccable, or read the design references directly."
fi
echo "Start your preferred agent from the repository root. Accept project trust and Context7 approval only if prompted. ImageGen depends on the host."
