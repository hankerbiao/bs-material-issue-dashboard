#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "▶ Building Go backend..."
(cd "$ROOT_DIR/backend" && go build -o server ./cmd/server)

echo "▶ Starting Go + SQLite backend on http://127.0.0.1:8080 ..."
(cd "$ROOT_DIR/backend" && ./server) &
BACKEND_PID=$!

cleanup() {
  echo ""
  echo "▶ Stopping services..."
  kill "$BACKEND_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "▶ Starting AffectUI + React frontend on http://127.0.0.1:5173 ..."
(cd "$ROOT_DIR/frontend" && npm run dev)
