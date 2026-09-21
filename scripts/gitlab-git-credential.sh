#!/bin/sh
set -u

operation="${1:-}"
input="$(cat)"

if [ "$operation" = "get" ] && [ -n "${GITLAB_TOKEN:-}" ]; then
  host="$(printf '%s\n' "$input" | sed -n 's/^host=//p' | head -n 1)"
  configured_host="${GITLAB_HOST:-gitlab.com}"
  configured_host="${configured_host#*://}"
  configured_host="${configured_host%%/*}"
  configured_host="${configured_host%%:*}"
  if [ "$host" = "$configured_host" ]; then
    printf 'username=oauth2\npassword=%s\n' "$GITLAB_TOKEN"
    exit 0
  fi
fi

printf '%s\n' "$input" | glab auth git-credential "$operation" 2>/dev/null || true
