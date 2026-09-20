#!/bin/sh
set -eu

if [ "${1:-}" != "get" ] || [ -z "${AZURE_DEVOPS_EXT_PAT:-}" ]; then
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
    printf 'username=AzureDevOps\npassword=%s\n' "$AZURE_DEVOPS_EXT_PAT"
    ;;
esac
