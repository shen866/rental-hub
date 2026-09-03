#!/usr/bin/env bash
# 部署脚本公共函数与路径约定（由 deploy/*.sh source 引入，不直接执行）

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
STATE_DIR="$ROOT_DIR/deploy/.state"
CURRENT_SHA_FILE="$STATE_DIR/current-sha"

# 备份保留份数（按发布时间倒序保留，超出即清理最旧的）
MAX_BACKUPS="${MAX_BACKUPS:-14}"
# 探活超时秒数：新版本启动 + 就绪探针通过的等待上限
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"
# 探活间隔秒数
HEALTH_INTERVAL="${HEALTH_INTERVAL:-5}"

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

die() {
  log "ERROR: $*"
  exit 1
}

# 定位 compose 命令：优先 Docker v2 插件，回落到独立的 docker-compose
detect_compose() {
  if docker compose version >/dev/null 2>&1; then
    echo "docker compose"
  elif command -v docker-compose >/dev/null 2>&1; then
    echo "docker-compose"
  else
    die "未找到 docker compose 命令，请先安装 Docker Compose"
  fi
}

# 统一注入 compose 文件与环境变量文件，避免各脚本重复拼接参数
dc() {
  local compose_cmd
  compose_cmd="$(detect_compose)"
  $compose_cmd -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

# 加载 .env 到当前进程：compose 的 --env-file 只在 compose 内部插值，
# 脚本自身引用 DB_USER/DB_NAME 等变量时需要显式导入
load_env() {
  [ -f "$ENV_FILE" ] || return 0
  set -a
  # shellcheck disable=SC1090
  . "$ENV_FILE"
  set +a
}

# 发布前置检查：脚本依赖存在且环境文件就绪
require_ready() {
  command -v docker >/dev/null 2>&1 || die "未找到 docker 命令"
  [ -f "$COMPOSE_FILE" ] || die "compose 文件不存在：$COMPOSE_FILE"
  [ -f "$ENV_FILE" ] || die "环境文件不存在：$ENV_FILE（可从 deploy/env.production.example 复制）"
  mkdir -p "$STATE_DIR"
  load_env
}

# 读取当前正在运行的版本（首次部署时为空）
read_current_sha() {
  [ -f "$CURRENT_SHA_FILE" ] && cat "$CURRENT_SHA_FILE" || echo ""
}

write_current_sha() {
  mkdir -p "$STATE_DIR"
  printf '%s' "$1" >"$CURRENT_SHA_FILE"
}
