#!/usr/bin/env bash
#
# 定时全量备份：pg_dump -> 可选 age 加密 -> 可选 rclone 异地同步 -> 清理过期文件。
#
# 用法（服务器 cron）：
#   0 3 * * * deploy cd /opt/rental-hub && ./deploy/backup.sh
#
# 环境变量：
#   DEPLOY_ENV          默认 production（staging 用 staging）
#   ENV_FILE            覆盖默认 env 文件
#   BACKUP_DIR          默认 /opt/rental-hub-backups
#   BACKUP_RETAIN_DAYS  默认 30
#   AGE_RECIPIENT       设置后加密备份
#   RCLONE_REMOTE      设置后同步，如 b2:rental-hub-backups
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="$ROOT_DIR/deploy/.state"
mkdir -p "$STATE_DIR"

DEPLOY_ENV="${DEPLOY_ENV:-production}"
ENV_FILE="${ENV_FILE:-}"
if [ -z "$ENV_FILE" ]; then
  if [ "$DEPLOY_ENV" = production ]; then
    ENV_FILE="$ROOT_DIR/.env"
  else
    ENV_FILE="$ROOT_DIR/.env.$DEPLOY_ENV"
  fi
fi

SOPS_ENV_NAME="$DEPLOY_ENV"
if [ "$DEPLOY_ENV" = production ]; then
  SOPS_ENV_NAME=prod
fi
ENC_FILE="$ROOT_DIR/env/$SOPS_ENV_NAME.enc.env"
if [ -f "$ENC_FILE" ]; then
  command -v sops >/dev/null 2>&1 || {
    echo "✗ 发现 $ENC_FILE 但未安装 sops"
    exit 1
  }
  if [ -z "${SOPS_AGE_KEY_FILE:-}" ] && [ -f /etc/rental-hub/age.key ]; then
    export SOPS_AGE_KEY_FILE=/etc/rental-hub/age.key
  fi
  ENV_FILE="$STATE_DIR/$DEPLOY_ENV.env"
  (umask 077; sops --decrypt --input-type dotenv --output-type dotenv "$ENC_FILE" >"$ENV_FILE")
fi

[ -f "$ENV_FILE" ] || {
  echo "✗ 找不到环境文件：$ENV_FILE"
  exit 1
}

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

IMAGE_PREFIX="${IMAGE_PREFIX:-ghcr.io/shen866/rental-hub}"
IMAGE_TAG="${IMAGE_TAG:-$(cat "$STATE_DIR/current" 2>/dev/null || echo unused)}"
BACKUP_DIR="${BACKUP_DIR:-/opt/rental-hub-backups}"
COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-rental-hub}"
BACKUP_RETAIN_DAYS="${BACKUP_RETAIN_DAYS:-30}"
export IMAGE_PREFIX IMAGE_TAG

mkdir -p "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump="$BACKUP_DIR/backup-$stamp.dump"

echo "→ 备份数据库到 $dump"
if ! docker compose \
  --env-file "$ENV_FILE" \
  -p "$COMPOSE_PROJECT_NAME" \
  -f "$ROOT_DIR/docker-compose.yml" \
  exec -T postgres pg_dump \
  -U "${DB_USER:-postgres}" \
  -d "${DB_NAME:-rental_hub}" \
  -Fc >"$dump"; then
  rm -f "$dump"
  echo "✗ 备份失败"
  exit 1
fi
chmod 600 "$dump"

if [ -n "${AGE_RECIPIENT:-}" ]; then
  command -v age >/dev/null 2>&1 || {
    echo "✗ 配置了 AGE_RECIPIENT 但未安装 age，拒绝生成明文备份"
    rm -f "$dump"
    exit 1
  }
  age -r "$AGE_RECIPIENT" -o "$dump.age" "$dump"
  rm -f "$dump"
  dump="$dump.age"
  chmod 600 "$dump"
fi

if [ -n "${RCLONE_REMOTE:-}" ]; then
  command -v rclone >/dev/null 2>&1 || {
    echo "✗ 配置了 RCLONE_REMOTE 但未安装 rclone"
    exit 1
  }
  rclone copy "$dump" "$RCLONE_REMOTE" --immutable
fi

find "$BACKUP_DIR" -maxdepth 1 -type f -name 'backup-*.dump*' -mtime +"$BACKUP_RETAIN_DAYS" -delete || true

echo "✓ 备份完成：$dump"
