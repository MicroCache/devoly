#!/bin/sh
set -eu

# Compose bind mounts must exist before startup or Docker creates root-owned paths.
mkdir -p "$HOME/.azure" "$HOME/.config/gh" "$HOME/.config/glab-cli"

if [ -z "${GH_TOKEN:-}" ]; then
  if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
    GH_TOKEN="$(gh auth token)"
    export GH_TOKEN
  fi
fi

exec docker compose up --build "$@"
