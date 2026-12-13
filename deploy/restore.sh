#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/common.sh"
DUMP=${1:?Usage: restore.sh backup.dump}
[[ -r "$DUMP" ]]
db_user=$(compose_at "$release" exec -T postgres printenv POSTGRES_USER)
source_db=$(compose_at "$release" exec -T postgres printenv POSTGRES_DB)
RESTORE_DB=rental_restore_$(date +%Y%m%d%H%M%S)_$$
created=false
cleanup_failed_restore() {
  status=$?
  if [ "$status" -ne 0 ] && [ "$created" = true ]; then
    echo "→ 恢复失败，清理隔离数据库 $RESTORE_DB" >&2
    compose_at "$release" exec -T postgres dropdb -U "$db_user" --if-exists "$RESTORE_DB" || true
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

printf '确认：仅恢复到隔离库 %s；生产库 %s 不会被修改。\n' "$RESTORE_DB" "$source_db"
compose_at "$release" exec -T postgres createdb -U "$db_user" "$RESTORE_DB"
created=true

restore_dump() {
  if [[ "$DUMP" == *.age ]]; then
    age -d -i "$AGE_KEY_FILE" "$DUMP"
  else
    cat "$DUMP"
  fi
}

echo "→ 单事务恢复，任一 SQL 错误即整体回滚"
restore_dump | compose_at "$release" exec -T postgres pg_restore \
  -U "$db_user" \
  -d "$RESTORE_DB" \
  --no-owner \
  --no-privileges \
  --exit-on-error \
  --single-transaction

compose_at "$release" exec -T postgres psql \
  -U "$db_user" \
  -d "$RESTORE_DB" \
  -v ON_ERROR_STOP=1 \
  -c 'SELECT 1' >/dev/null

created=false
trap - EXIT
cat <<EOF
✓ 隔离恢复完成：$RESTORE_DB
生产服务与生产数据库未改动。
下一步：按《生产部署与运维》在隔离库执行迁移、启动隔离应用并验收；确认后人工切换。
https://app.notion.com/p/43505f375f058144be73efdd374ade3a
EOF
