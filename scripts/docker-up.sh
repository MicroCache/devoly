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

if [ -z "${GIT_AUTHOR_NAME:-}" ] || [ -z "${GIT_AUTHOR_EMAIL:-}" ]; then
  git_identity="$(git var GIT_AUTHOR_IDENT)"
  GIT_AUTHOR_NAME="${git_identity%% <*}"
  identity_email="${git_identity#*<}"
  GIT_AUTHOR_EMAIL="${identity_email%%>*}"
  export GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL
fi

GIT_COMMITTER_NAME="${GIT_COMMITTER_NAME:-$GIT_AUTHOR_NAME}"
GIT_COMMITTER_EMAIL="${GIT_COMMITTER_EMAIL:-$GIT_AUTHOR_EMAIL}"
export GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL

exec docker compose up --build "$@"
