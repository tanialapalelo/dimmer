#!/usr/bin/env bash
# Builds and runs the whole app on this computer until you press Ctrl+C.
# Signing keys are made on the spot and never written down; opening the app
# again after a restart refreshes this browser's reminders.
set -euo pipefail
cd "$(dirname "$0")/.."

(cd web && pnpm install --frozen-lockfile --silent && pnpm build >/dev/null)
go build -o bin/server ./cmd/server

eval "$(./bin/server -vapid)"
export VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY
# AI plans need a key. It is asked for only in a terminal, and never written down.
if [ -z "${ANTHROPIC_API_KEY:-}" ] && [ -t 0 ]; then
  read -rsp "Anthropic API key for AI plans (Enter to go without): " ANTHROPIC_API_KEY; echo
  export ANTHROPIC_API_KEY
fi
export INVITE_CODE="${INVITE_CODE:-$(openssl rand -hex 8)}"
export PORT="${APP_PORT:-8137}" SITE_URL="https://dimmer.example"
export DATABASE_URL="postgres://dimmer:dimmer-dev@localhost:${DB_PORT:-5446}/dimmer?sslmode=disable"

echo "Dimmer: http://localhost:$PORT"
echo "Invite code: $INVITE_CODE"
exec ./bin/server
