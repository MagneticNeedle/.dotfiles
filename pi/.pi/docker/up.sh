#!/usr/bin/env bash
# Thin docker compose wrapper: supplies pi's local tokens from the untracked
# secrets dir so nothing secret lives in the tracked compose file.
set -euo pipefail
cd "$(dirname "$0")"

secrets="${PI_SECRETS_DIR:-$HOME/.config/pi/secrets}"

: "${CRAWL4AI_API_TOKEN:=$(cat "$secrets/crawl4ai.token" 2>/dev/null || true)}"
if [[ -z "${CRAWL4AI_API_TOKEN:-}" ]]; then
	echo "missing $secrets/crawl4ai.token (or CRAWL4AI_API_TOKEN)." >&2
	echo "create it: mkdir -p '$secrets' && openssl rand -hex 32 > '$secrets/crawl4ai.token' && chmod 600 '$secrets/crawl4ai.token'" >&2
	exit 1
fi
export CRAWL4AI_API_TOKEN

exec docker compose "$@"
