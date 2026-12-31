#!/usr/bin/env bash
# Builds and runs the whole app on this computer until you press Ctrl+C.
set -euo pipefail
cd "$(dirname "$0")/.."

(cd web && pnpm install --frozen-lockfile --silent && pnpm build >/dev/null)
go build -o bin/server ./cmd/server

# AI plans need a key. It is asked for only in a terminal, and never written down.
if [ -z "${ANTHROPIC_API_KEY:-}" ] && [ -t 0 ]; then
  read -rsp "Anthropic API key for AI plans (Enter to go without): " ANTHROPIC_API_KEY; echo
  export ANTHROPIC_API_KEY
fi
export PORT="${APP_PORT:-8137}"
export SITE_URL="http://localhost:$PORT"
export DATABASE_URL="postgres://dimmer:dimmer-dev@localhost:${DB_PORT:-5446}/dimmer?sslmode=disable"

echo "Dimmer: http://localhost:$PORT"
exec ./bin/server
