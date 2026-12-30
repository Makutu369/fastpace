#!/usr/bin/env bash
# Starts the whole Fastpace local stack in one terminal:
#   1. Postgres check (+ migrate / seed plans)
#   2. Mock WhatsApp gateway  (:8090)
#   3. Fastpace API            (:8787)
#   4. Scheduling worker
#   5. Dashboard (Vite)        (:5173)
#
# Usage:  pnpm dev        (or: bash scripts/dev.sh)
# Stop:   Ctrl+C
#
# Optional env overrides:
#   DASHBOARD_PORT=5173 API_PORT=8787 GATEWAY_PORT=8090
#   MOCK_PAIR_DELAY_SECONDS=3 MOCK_RECEIPTS=1
#   DATABASE_URL=postgres://recall:recall@127.0.0.1:5433/fastpace_app
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Load local env (e.g. Neon DATABASE_URL) if present.
if [[ -f "$ROOT/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/.env"
  set +a
fi

DASHBOARD_PORT="${DASHBOARD_PORT:-5173}"
API_PORT="${API_PORT:-8787}"
GATEWAY_PORT="${GATEWAY_PORT:-8090}"
MOCK_PAIR_DELAY_SECONDS="${MOCK_PAIR_DELAY_SECONDS:-3}"
TICK_INTERVAL_MS="${TICK_INTERVAL_MS:-1500}"
DATABASE_URL="${DATABASE_URL:-postgres://recall:recall@127.0.0.1:5433/fastpace_app}"
GATEWAY_URL="${GATEWAY_URL:-}"
GATEWAY_API_KEY="${GATEWAY_API_KEY:-dev-api-key}"
GATEWAY_PROVIDER="${GATEWAY_PROVIDER:-neon-baileys}"
GATEWAY_WEBHOOK_SECRET="${GATEWAY_WEBHOOK_SECRET:-dev-webhook-secret}"
BETTER_AUTH_SECRET="${BETTER_AUTH_SECRET:-fastpace-local-development-secret-please-change-me}"
MEDIA_DIR="${MEDIA_DIR:-$ROOT/.dev-media}"

export DATABASE_URL GATEWAY_API_KEY GATEWAY_WEBHOOK_SECRET GATEWAY_PROVIDER

if [[ -t 1 ]]; then
  C_DIM=$'\033[2m'; C_B=$'\033[1m'; C_G=$'\033[32m'; C_Y=$'\033[33m'; C_R=$'\033[31m'; C_C=$'\033[36m'; C_0=$'\033[0m'
else
  C_DIM=""; C_B=""; C_G=""; C_Y=""; C_R=""; C_C=""; C_0=""
fi

say() { printf '%s\n' "$*"; }
port_open() { (exec 3<>"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1; }

wait_for_http() {
  local url=$1 name=$2 tries=${3:-60}
  for ((i = 0; i < tries; i++)); do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 0.5
  done
  say "${C_R}✗ ${name} did not answer at ${url}.${C_0}"
  return 1
}

LOG_DIR="$ROOT/.dev-logs"
mkdir -p "$LOG_DIR" "$MEDIA_DIR"

PIDS=()
NAMES=()
cleanup() {
  trap - EXIT INT TERM
  say ""
  say "${C_DIM}Stopping Fastpace dev processes…${C_0}"
  for pid in "${PIDS[@]:-}"; do
    if [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null; then kill "$pid" 2>/dev/null || true; fi
  done
  sleep 0.4
  for pid in "${PIDS[@]:-}"; do
    if [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null; then kill -9 "$pid" 2>/dev/null || true; fi
  done
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# ------------------------------------------------------------------ preflight
PREFLIGHT_SPECS=("$API_PORT:API" "$DASHBOARD_PORT:dashboard")
if [[ -z "$GATEWAY_URL" ]]; then
  PREFLIGHT_SPECS=("$GATEWAY_PORT:mock gateway" "${PREFLIGHT_SPECS[@]}")
fi
for spec in "${PREFLIGHT_SPECS[@]}"; do
  port="${spec%%:*}"
  name="${spec#*:}"
  if port_open "$port"; then
    say "${C_R}Port ${port} is already in use (${name}).${C_0}"
    say "Stop the process using it, or override with GATEWAY_PORT / API_PORT / DASHBOARD_PORT."
    exit 1
  fi
done

if ! command -v pnpm >/dev/null 2>&1; then
  say "${C_R}pnpm is required but was not found on PATH.${C_0}"
  exit 1
fi

if [[ ! -d "$ROOT/node_modules" ]]; then
  say "${C_DIM}Installing dependencies with pnpm…${C_0}"
  pnpm install
fi

# --------------------------------------------------------------- 1. Postgres
if [[ "$DATABASE_URL" == *"127.0.0.1:5433"* || "$DATABASE_URL" == *"localhost:5433"* ]]; then
  if ! port_open 5433; then
    say "${C_Y}Postgres is not listening on 127.0.0.1:5433 — trying to start Docker container recall-postgres-1…${C_0}"
    if command -v docker >/dev/null 2>&1 && docker start recall-postgres-1 >/dev/null 2>&1; then
      for ((i = 0; i < 40; i++)); do port_open 5433 && break; sleep 0.5; done
    fi
    if ! port_open 5433; then
      say "${C_R}✗ Postgres is not reachable on 127.0.0.1:5433.${C_0}"
      say "Start your Postgres database/container (expected container: recall-postgres-1) and run pnpm dev again."
      exit 1
    fi
  fi
fi

say "${C_DIM}Preparing database (migrate + seed plans)…${C_0}"
if ! pnpm --filter @fastpace/db run setup >"$LOG_DIR/db.log" 2>&1; then
  say "${C_R}✗ Database setup failed. See ${LOG_DIR}/db.log${C_0}"
  tail -n 20 "$LOG_DIR/db.log" || true
  exit 1
fi

# ----------------------------------------------------------- process launcher
start_proc() {
  local name=$1 color=$2 dir=$3
  shift 3
  local log="$LOG_DIR/$name.log"
  : >"$log"
  (cd "$dir" && exec env "$@") \
    > >(awk -v tag="$name" -v c="$color" -v r="$C_0" '{ printf "%s[%s]%s %s\n", c, tag, r, $0; fflush() }') 2>&1 &
  PIDS+=("$!")
  NAMES+=("$name")
}

fail_start() {
  local name=$1
  say "${C_R}✗ ${name} failed to start. Recent output:${C_0}"
  tail -n 25 "$LOG_DIR/$name.log" 2>/dev/null || true
  exit 1
}

# ------------------------------------------------------------ 2. mock gateway
if [[ -z "$GATEWAY_URL" ]]; then
  say "${C_DIM}Starting mock WhatsApp gateway on :${GATEWAY_PORT}…${C_0}"
  start_proc gateway "$C_G" "$ROOT" \
    MOCK_GATEWAY_PORT="$GATEWAY_PORT" \
    GATEWAY_API_KEY="$GATEWAY_API_KEY" \
    GATEWAY_WEBHOOK_SECRET="$GATEWAY_WEBHOOK_SECRET" \
    MOCK_PAIR_DELAY_SECONDS="$MOCK_PAIR_DELAY_SECONDS" \
    node scripts/mock-gateway.mjs
  for ((i = 0; i < 30; i++)); do port_open "$GATEWAY_PORT" && break; sleep 0.2; done
  port_open "$GATEWAY_PORT" || fail_start gateway
  ACTIVE_GATEWAY_URL="http://127.0.0.1:${GATEWAY_PORT}"
  GATEWAY_LABEL="${ACTIVE_GATEWAY_URL} ${C_DIM}(mock — QR pairing auto-connects after ${MOCK_PAIR_DELAY_SECONDS}s)${C_0}"
else
  ACTIVE_GATEWAY_URL="$GATEWAY_URL"
  GATEWAY_LABEL="${ACTIVE_GATEWAY_URL} ${C_DIM}(external)${C_0}"
fi

# ------------------------------------------------------------------- 3. API
say "${C_DIM}Starting API on :${API_PORT}…${C_0}"
start_proc api "$C_C" "$ROOT/apps/api" \
  PORT="$API_PORT" \
  BETTER_AUTH_SECRET="$BETTER_AUTH_SECRET" \
  BETTER_AUTH_URL="http://localhost:${DASHBOARD_PORT}" \
  APP_URL="http://localhost:${DASHBOARD_PORT}" \
  API_PUBLIC_URL="http://127.0.0.1:${API_PORT}" \
  ENVIRONMENT="development" \
  GATEWAY_URL="$ACTIVE_GATEWAY_URL" \
  MEDIA_DIR="$MEDIA_DIR" \
  pnpm exec tsx src/node-dev.ts
wait_for_http "http://127.0.0.1:${API_PORT}/health" "API" 80 || fail_start api

# ---------------------------------------------------------------- 4. worker
say "${C_DIM}Starting scheduling worker…${C_0}"
start_proc worker "$C_Y" "$ROOT/apps/worker" \
  ENVIRONMENT="development" \
  GATEWAY_URL="$ACTIVE_GATEWAY_URL" \
  TICK_INTERVAL_MS="$TICK_INTERVAL_MS" \
  MEDIA_DIR="$MEDIA_DIR" \
  pnpm exec tsx src/node-dev.ts
sleep 0.5
kill -0 "${PIDS[-1]}" 2>/dev/null || fail_start worker

# ------------------------------------------------------------- 5. dashboard
say "${C_DIM}Starting dashboard on :${DASHBOARD_PORT}…${C_0}"
start_proc dashboard "$C_B" "$ROOT/apps/dashboard" \
  API_ORIGIN="http://127.0.0.1:${API_PORT}" \
  pnpm exec react-router dev --port "$DASHBOARD_PORT" --strictPort
for ((i = 0; i < 120; i++)); do port_open "$DASHBOARD_PORT" && break; sleep 0.25; done
port_open "$DASHBOARD_PORT" || fail_start dashboard

# ------------------------------------------------------------------- banner
say ""
say "${C_G}${C_B}Fastpace is up and running.${C_0}"
say "  Dashboard  ${C_C}http://localhost:${DASHBOARD_PORT}${C_0}"
say "  API        ${C_C}http://127.0.0.1:${API_PORT}/health${C_0}"
say "  Gateway    ${C_C}${GATEWAY_LABEL}"
say "  Logs       ${C_DIM}${LOG_DIR}/<name>.log${C_0}"
say "${C_DIM}Press Ctrl+C to stop everything.${C_0}"
say ""

# Watch children so a dead process is reported instead of silently hanging.
while true; do
  for i in "${!PIDS[@]}"; do
    if ! kill -0 "${PIDS[$i]}" 2>/dev/null; then
      say "${C_R}✗ ${NAMES[$i]} exited unexpectedly. Last log lines:${C_0}"
      tail -n 25 "$LOG_DIR/${NAMES[$i]}.log" 2>/dev/null || true
      exit 1
    fi
  done
  sleep 1
done
