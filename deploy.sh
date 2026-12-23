#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# 来料检验数据看板 — 一键构建与 Nginx + Go 部署脚本
# Deployment target is supplied with REMOTE_USER and REMOTE_HOST.
# 用法：
#   REMOTE_USER=root REMOTE_HOST=10.17.150.235 ./deploy.sh
#   SKIP_FRONTEND=1 ... ./deploy.sh  # 仅更新后端
#   SKIP_BACKEND=1  ... ./deploy.sh  # 仅更新前端
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
REMOTE_USER="${REMOTE_USER:?请设置 REMOTE_USER}"
REMOTE_HOST="${REMOTE_HOST:?请设置 REMOTE_HOST}"
REMOTE_DIR="${REMOTE_DIR:-/data/bs-issue-portal}"
APP_SUBPATH="${APP_SUBPATH:-bytedance-iqc}"
APP_PORT="${APP_PORT:-8095}"
BACKEND_PORT="${BACKEND_PORT:-18095}"
NGINX_SITE_NAME="${NGINX_SITE_NAME:-${APP_SUBPATH}}"
NGINX_WEB_ROOT="${NGINX_WEB_ROOT:-/srv/www/${APP_SUBPATH}}"
SKIP_FRONTEND="${SKIP_FRONTEND:-0}"
SKIP_BACKEND="${SKIP_BACKEND:-0}"

SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=8)
REMOTE="${REMOTE_USER}@${REMOTE_HOST}"

echo "============================================================"
echo "▶ 目标服务器:   ${REMOTE}:${REMOTE_DIR}"
echo "▶ Nginx 地址:   http://${REMOTE_HOST}:${APP_PORT}/${APP_SUBPATH}/"
echo "▶ 静态资源目录: ${NGINX_WEB_ROOT}"
echo "▶ 后端监听:     127.0.0.1:${BACKEND_PORT}"
echo "============================================================"

# 1. Build frontend with subpath base
if [[ "$SKIP_FRONTEND" != "1" ]]; then
  echo "▶ [1/5] 构建前端生产包 (VITE_BASE_PATH=/${APP_SUBPATH}/)..."
  (cd "$ROOT_DIR/frontend" && VITE_BASE_PATH="/${APP_SUBPATH}/" npm run build)
else
  echo "▶ [1/5] 跳过前端构建 (SKIP_FRONTEND=1)"
fi

# 2. Cross-compile Go backend for Linux amd64 (pure Go SQLite, CGO_ENABLED=0)
BUILD_TMP="$(mktemp -d)"
trap 'rm -rf "$BUILD_TMP"' EXIT

if [[ "$SKIP_BACKEND" != "1" ]]; then
  echo "▶ [2/5] 交叉编译 Linux amd64 Go 后端..."
  (cd "$ROOT_DIR/backend" && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o "$BUILD_TMP/server" ./cmd/server)
else
  echo "▶ [2/5] 跳过后端编译 (SKIP_BACKEND=1)"
fi

# 3. Generate remote service management script (backend loopback-only behind Nginx)
cat > "$BUILD_TMP/service.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-18095}"
DB_PATH="${DB_PATH:-$BASE_DIR/backend/data/portal.db}"
BIN="$BASE_DIR/backend/server"
LOG_DIR="$BASE_DIR/logs"
PID_FILE="$BASE_DIR/server.pid"
LOG_FILE="$LOG_DIR/server.log"

mkdir -p "$BASE_DIR/backend/data" "$LOG_DIR"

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
  pkill -f "$BIN" 2>/dev/null || true
}

start_svc() {
  if is_running; then
    echo "Server already running (PID $(cat "$PID_FILE"))"
    return 0
  fi
  echo "Starting IQC Inspection Portal API on ${HOST}:${PORT} ..."
  cd "$BASE_DIR/backend"
  nohup env HOST="$HOST" PORT="$PORT" DB_PATH="$DB_PATH" "$BIN" >> "$LOG_FILE" 2>&1 < /dev/null &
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
      echo "Running (PID $(cat "$PID_FILE")), Listen: ${HOST}:${PORT}"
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

# 4. Generate Nginx site config
cat > "$BUILD_TMP/${NGINX_SITE_NAME}.nginx.conf" <<EOF
server {
    listen ${APP_PORT};
    server_name _;
    charset utf-8;
    client_max_body_size 25m;

    access_log /var/log/nginx/${NGINX_SITE_NAME}.access.log;
    error_log /var/log/nginx/${NGINX_SITE_NAME}.error.log;

    location = / {
        return 302 /${APP_SUBPATH}/;
    }

    location = /${APP_SUBPATH} {
        return 301 /${APP_SUBPATH}/;
    }

    location = /api/health {
        proxy_pass http://127.0.0.1:${BACKEND_PORT}/api/health;
    }

    location /${APP_SUBPATH}/api/ {
        proxy_pass http://127.0.0.1:${BACKEND_PORT}/api/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }

    location ^~ /${APP_SUBPATH}/assets/ {
        alias ${NGINX_WEB_ROOT}/assets/;
        add_header Cache-Control "public, max-age=31536000, immutable";
        access_log off;
    }

    location /${APP_SUBPATH}/ {
        alias ${NGINX_WEB_ROOT}/;
        index index.html;
        try_files \$uri \$uri/ /${APP_SUBPATH}/index.html;
        add_header Cache-Control "no-cache";
    }

    location ~ /\. {
        deny all;
    }
}
EOF

# 5. Sync files to remote server (preserving remote database and logs)
echo "▶ [3/5] 同步文件至 ${REMOTE} ..."
ssh "${SSH_OPTS[@]}" "$REMOTE" "mkdir -p '${REMOTE_DIR}/backend/data' '${REMOTE_DIR}/logs' '${NGINX_WEB_ROOT}'"

if [[ "$SKIP_BACKEND" != "1" ]]; then
  ssh "${SSH_OPTS[@]}" "$REMOTE" "if [ -x '${REMOTE_DIR}/service.sh' ]; then '${REMOTE_DIR}/service.sh' stop; fi" || true
  rsync -avz -e "ssh ${SSH_OPTS[*]}" "$BUILD_TMP/server" "${REMOTE}:${REMOTE_DIR}/backend/server"
fi

if [[ "$SKIP_FRONTEND" != "1" ]]; then
  rsync -avz --delete -e "ssh ${SSH_OPTS[*]}" "$ROOT_DIR/frontend/dist/" "${REMOTE}:${NGINX_WEB_ROOT}/"
  ssh "${SSH_OPTS[@]}" "$REMOTE" "chmod -R a+rX '${NGINX_WEB_ROOT}'"
fi

rsync -avz -e "ssh ${SSH_OPTS[*]}" "$BUILD_TMP/service.sh" "${REMOTE}:${REMOTE_DIR}/service.sh"
rsync -avz -e "ssh ${SSH_OPTS[*]}" "$BUILD_TMP/${NGINX_SITE_NAME}.nginx.conf" "${REMOTE}:/etc/nginx/sites-available/${NGINX_SITE_NAME}"

echo "▶ [4/5] 启动后端服务并重载 Nginx..."
ssh "${SSH_OPTS[@]}" "$REMOTE" "
  HOST='127.0.0.1' PORT='${BACKEND_PORT}' '${REMOTE_DIR}/service.sh' restart
  ln -sfn '/etc/nginx/sites-available/${NGINX_SITE_NAME}' '/etc/nginx/sites-enabled/${NGINX_SITE_NAME}'
  nginx -t
  systemctl reload nginx
"

echo "▶ [5/5] 验证 Nginx 前端与 API 代理..."
sleep 1
if curl -fsS --max-time 5 "http://${REMOTE_HOST}:${APP_PORT}/${APP_SUBPATH}/api/health" >/dev/null 2>&1; then
  echo "============================================================"
  echo "✅ 部署成功！外部可访问地址："
  echo "   前端看板: http://${REMOTE_HOST}:${APP_PORT}/${APP_SUBPATH}/"
  echo "   健康检查: http://${REMOTE_HOST}:${APP_PORT}/${APP_SUBPATH}/api/health"
  echo "============================================================"
else
  echo "⚠️ 服务已启动，但本机直接访问 http://${REMOTE_HOST}:${APP_PORT}/${APP_SUBPATH}/api/health 未响应。"
  ssh "${SSH_OPTS[@]}" "$REMOTE" "curl -fsS http://127.0.0.1:${APP_PORT}/${APP_SUBPATH}/api/health && echo ' (远程本机健康检查正常)'"
fi
