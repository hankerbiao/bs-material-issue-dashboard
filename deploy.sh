#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# BS 物料异常问题单看板 — 一键构建与快速部署脚本
# Deployment target is supplied with REMOTE_USER and REMOTE_HOST.
# 用法：
#   ./deploy.sh                  # 全量构建前后端并部署重启
#   SKIP_FRONTEND=1 ./deploy.sh  # 仅更新后端（跳过前端打包）
#   SKIP_BACKEND=1 ./deploy.sh   # 仅更新前端（跳过后端编译）
#   APP_PORT=8095 ./deploy.sh    # 指定服务端口
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
REMOTE_USER="${REMOTE_USER:?请设置 REMOTE_USER}"
REMOTE_HOST="${REMOTE_HOST:?请设置 REMOTE_HOST}"
REMOTE_DIR="${REMOTE_DIR:-/data/bs-issue-portal}"
APP_PORT="${APP_PORT:-8095}"
SKIP_FRONTEND="${SKIP_FRONTEND:-0}"
SKIP_BACKEND="${SKIP_BACKEND:-0}"

SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=8)
REMOTE="${REMOTE_USER}@${REMOTE_HOST}"

echo "============================================================"
echo "▶ 目标服务器: ${REMOTE}:${REMOTE_DIR}"
echo "▶ 服务端口:   0.0.0.0:${APP_PORT}"
echo "============================================================"

# 1. Build frontend
if [[ "$SKIP_FRONTEND" != "1" ]]; then
  echo "▶ [1/4] 构建前端生产包 (frontend/dist)..."
  (cd "$ROOT_DIR/frontend" && npm run build)
else
  echo "▶ [1/4] 跳过前端构建 (SKIP_FRONTEND=1)"
fi

# 2. Cross-compile Go backend for Linux amd64 (pure Go SQLite, CGO_ENABLED=0)
BUILD_TMP="$(mktemp -d)"
trap 'rm -rf "$BUILD_TMP"' EXIT

if [[ "$SKIP_BACKEND" != "1" ]]; then
  echo "▶ [2/4] 交叉编译 Linux amd64 Go 后端..."
  (cd "$ROOT_DIR/backend" && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$BUILD_TMP/server" ./cmd/server)
else
  echo "▶ [2/4] 跳过后端编译 (SKIP_BACKEND=1)"
fi

# 3. Generate remote service management script
cat > "$BUILD_TMP/service.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${PORT:-8095}"
DB_PATH="${DB_PATH:-$BASE_DIR/backend/data/portal.db}"
STATIC_DIR="${STATIC_DIR:-$BASE_DIR/frontend/dist}"
BIN="$BASE_DIR/backend/server"
LOG_DIR="$BASE_DIR/logs"
PID_FILE="$BASE_DIR/server.pid"
LOG_FILE="$LOG_DIR/server.log"

mkdir -p "$BASE_DIR/backend/data/uploads" "$LOG_DIR"

is_running() {
  if [[ -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      return 0
    fi
  fi
  return 1
}

stop_svc() {
  if is_running; then
    local pid
    pid="$(cat "$PID_FILE")"
    echo "Stopping server (PID $pid)..."
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 20); do
      if ! kill -0 "$pid" 2>/dev/null; then
        break
      fi
      sleep 0.2
    done
    kill -9 "$pid" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
  # Also ensure no stale binary from this directory is holding the port
  pkill -f "$BIN" 2>/dev/null || true
}

start_svc() {
  if is_running; then
    echo "Server already running (PID $(cat "$PID_FILE"))"
    return 0
  fi
  echo "Starting BS Issue Portal on 0.0.0.0:${PORT} ..."
  cd "$BASE_DIR/backend"
  nohup env PORT="$PORT" DB_PATH="$DB_PATH" STATIC_DIR="$STATIC_DIR" "$BIN" >> "$LOG_FILE" 2>&1 < /dev/null &
  echo $! > "$PID_FILE"
  sleep 1
  if is_running; then
    echo "Started successfully (PID $(cat "$PID_FILE"))"
  else
    echo "Failed to start! Last logs:"
    tail -n 30 "$LOG_FILE" || true
    exit 1
  fi
}

case "${1:-status}" in
  start)   start_svc ;;
  stop)    stop_svc ;;
  restart) stop_svc; start_svc ;;
  status)
    if is_running; then
      echo "Running (PID $(cat "$PID_FILE")), Port: $PORT"
    else
      echo "Stopped"
      exit 1
    fi
    ;;
  logs)
    tail -n 60 -f "$LOG_FILE"
    ;;
  *)
    echo "Usage: $0 {start|stop|restart|status|logs}"
    exit 1
    ;;
esac
EOF
chmod +x "$BUILD_TMP/service.sh"

# 4. Sync files to remote server (preserving remote database, uploads, and logs)
echo "▶ [3/4] 同步文件至 ${REMOTE}:${REMOTE_DIR} ..."
ssh "${SSH_OPTS[@]}" "$REMOTE" "mkdir -p '${REMOTE_DIR}/backend/data/uploads' '${REMOTE_DIR}/frontend/dist' '${REMOTE_DIR}/logs'"

# Stop before replacing binary so Linux doesn't fail with ETXTBSY ("Text file busy")
if [[ "$SKIP_BACKEND" != "1" ]]; then
  ssh "${SSH_OPTS[@]}" "$REMOTE" "if [ -x '${REMOTE_DIR}/service.sh' ]; then '${REMOTE_DIR}/service.sh' stop; fi" || true
  rsync -avz -e "ssh ${SSH_OPTS[*]}" "$BUILD_TMP/server" "${REMOTE}:${REMOTE_DIR}/backend/server"
fi

if [[ "$SKIP_FRONTEND" != "1" ]]; then
  rsync -avz --delete -e "ssh ${SSH_OPTS[*]}" "$ROOT_DIR/frontend/dist/" "${REMOTE}:${REMOTE_DIR}/frontend/dist/"
fi

rsync -avz -e "ssh ${SSH_OPTS[*]}" "$BUILD_TMP/service.sh" "${REMOTE}:${REMOTE_DIR}/service.sh"

echo "▶ [4/4] 启动并验证远程服务..."
ssh "${SSH_OPTS[@]}" "$REMOTE" "PORT='${APP_PORT}' '${REMOTE_DIR}/service.sh' restart"

# Health check
sleep 1
if curl -fsS --max-time 5 "http://${REMOTE_HOST}:${APP_PORT}/api/health" >/dev/null 2>&1; then
  echo "============================================================"
  echo "✅ 部署成功！外部可访问地址："
  echo "   前端看板: http://${REMOTE_HOST}:${APP_PORT}/"
  echo "   健康检查: http://${REMOTE_HOST}:${APP_PORT}/api/health"
  echo "   首次登录后请立即修改管理员初始口令。"
  echo "============================================================"
else
  echo "⚠️ 远程服务已启动，但本机直接访问 http://${REMOTE_HOST}:${APP_PORT}/api/health 未响应（请检查服务器防火墙/安全组）。"
  ssh "${SSH_OPTS[@]}" "$REMOTE" "curl -fsS http://127.0.0.1:${APP_PORT}/api/health && echo ' (远程本机健康检查正常)'"
fi
