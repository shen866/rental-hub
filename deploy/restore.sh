#!/usr/bin/env bash
#
# 将备份恢复到随机隔离数据库；不停止生产服务、不修改生产连接、不自动切换。
# 验收通过后，由运维人员按照 deploy/README.md 手动切换。
#
# 用法：
#   ./deploy/restore.sh /opt/rental-hub-backups/backup-xxx.dump
#   ./deploy/restore.sh /opt/rental-hub-backups/backup-xxx.dump.age
#
# 环境变量：DEPLOY_ENV / ENV_FILE / COMPOSE_PROJECT_NAME；age 备份可用 AGE_KEY_FILE。
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="$ROOT_DIR/deploy/.state"
DUMP="${1:-}"

if [ -z "$DUMP" ] || [ $# -ne 1 ]; then
  echo "用法：$0 <backup.dump|backup.dump.age>" >&2
  exit 2
fi
if [ ! -f "$DUMP" ] || [ ! -r "$DUMP" ]; then
  echo "✗ 备份文件不存在或不可读：$DUMP" >&2
  exit 1
fi

for cmd in docker date; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "✗ 缺少命令：$cmd" >&2
    exit 1
  }
done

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
    echo "✗ 发现 $ENC_FILE 但未安装 sops" >&2
    exit 1
  }
  if [ -z "${SOPS_AGE_KEY_FILE:-}" ] && [ -f /etc/rental-hub/age.key ]; then
    export SOPS_AGE_KEY_FILE=/etc/rental-hub/age.key
  fi
  mkdir -p "$STATE_DIR"
  ENV_FILE="$STATE_DIR/$DEPLOY_ENV.env"
  (umask 077; sops --decrypt --input-type dotenv --output-type dotenv "$ENC_FILE" >"$ENV_FILE")
fi

[ -f "$ENV_FILE" ] || {
  echo "✗ 找不到环境文件：$ENV_FILE" >&2
  exit 1
}
set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

IMAGE_PREFIX="${IMAGE_PREFIX:-rental-hub}"
IMAGE_TAG="${IMAGE_TAG:-$(cat "$STATE_DIR/current" 2>/dev/null || echo unused)}"
COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-rental-hub}"
DB_USER="${DB_USER:-postgres}"
SOURCE_DB="${DB_NAME:-rental_hub}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RESTORE_DB="$(printf '%s_restore_%s_%s' "$SOURCE_DB" "$STAMP" "$$" | cut -c1-63)"
export IMAGE_PREFIX IMAGE_TAG

compose() {
  docker compose \
    --env-file "$ENV_FILE" \
    -p "$COMPOSE_PROJECT_NAME" \
    -f "$ROOT_DIR/docker-compose.yml" \
    "$@"
}

created=false
cleanup_failed_restore() {
  status=$?
  if [ "$status" -ne 0 ] && [ "$created" = true ]; then
    echo "→ 恢复失败，清理隔离数据库 $RESTORE_DB" >&2
    compose exec -T postgres dropdb -U "$DB_USER" --if-exists "$RESTORE_DB" || true
  fi
  exit "$status"
}
trap cleanup_failed_restore EXIT

case "$DUMP" in
  *.age)
    command -v age >/dev/null 2>&1 || {
      echo "✗ age 加密备份需要安装 age" >&2
      exit 1
    }
    AGE_KEY_FILE="${AGE_KEY_FILE:-/etc/rental-hub/age.key}"
    [ -r "$AGE_KEY_FILE" ] || {
      echo "✗ age 私钥不存在或不可读：$AGE_KEY_FILE" >&2
      exit 1
    }
    ;;
esac

printf '确认：仅恢复到隔离库 %s；生产库 %s 不会被修改。\n' "$RESTORE_DB" "$SOURCE_DB"
compose exec -T postgres createdb -U "$DB_USER" "$RESTORE_DB"
created=true

restore_dump() {
  if [[ "$DUMP" == *.age ]]; then
    age -d -i "$AGE_KEY_FILE" "$DUMP"
  else
    cat "$DUMP"
  fi
}

echo "→ 单事务恢复，任一 SQL 错误即整体回滚"
restore_dump | compose exec -T postgres pg_restore \
  -U "$DB_USER" \
  -d "$RESTORE_DB" \
  --no-owner \
  --no-privileges \
  --exit-on-error \
  --single-transaction

compose exec -T postgres psql \
  -U "$DB_USER" \
  -d "$RESTORE_DB" \
  -v ON_ERROR_STOP=1 \
  -c 'SELECT 1' >/dev/null

created=false
trap - EXIT
cat <<EOF
✓ 隔离恢复完成：$RESTORE_DB
生产服务与生产数据库未改动。
下一步：按 deploy/README.md 在隔离库执行迁移、启动隔离应用并验收；确认后人工切换。
EOF
