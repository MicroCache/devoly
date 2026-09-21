#!/bin/sh
set -eu

if [ "${1:-}" != "get" ]; then
  exit 0
fi

host=""
while IFS='=' read -r key value; do
  if [ "$key" = "host" ]; then
    host="$value"
  fi
done

case "$host" in
  dev.azure.com|*.visualstudio.com)
    token="${AZURE_DEVOPS_EXT_PAT:-}"
    if [ -z "$token" ] && command -v az >/dev/null 2>&1; then
      token="$(az account get-access-token \
        --resource 499b84ac-1321-427f-aa17-267ca6975798 \
        --query accessToken \
        --output tsv 2>/dev/null || true)"
    fi
    if [ -n "$token" ]; then
      printf 'username=AzureDevOps\npassword=%s\n' "$token"
    fi
    ;;
esac
