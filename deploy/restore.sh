#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/common.sh"
DUMP=${1:?Usage: restore.sh backup.dump or --refresh}
created=false
restore_difference=0
report=
finish_restore() {
  local status=$?
  record_operation restore "$status"
  if [[ -n "$report" ]]; then
    rm -f "$report/restored" "$report/source"; rmdir "$report"
  fi
  if [ "$status" -ne 0 ] && [ "$created" = true ]; then
    echo "→ 恢复失败，清理隔离数据库 $RESTORE_DB" >&2
    compose_at "$release" exec -T postgres dropdb -U "$db_user" --if-exists "$RESTORE_DB" || true
  fi
  exit "$status"
}
trap finish_restore EXIT
if [[ "$DUMP" != --refresh && ! -r "$DUMP" ]]; then
  echo '恢复归档不可读' >&2
  exit 1
fi
db_user=$(compose_at "$release" exec -T postgres printenv POSTGRES_USER)
source_db=$(compose_at "$release" exec -T postgres printenv POSTGRES_DB)
RESTORE_DB=rental_restore_$(date +%Y%m%d%H%M%S)_$$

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
  # 停写后在全新隔离库重建最终快照，覆盖试迁期间的新增、更正、删除和文件变更。
  if [[ "$DUMP" == --refresh ]]; then
    compose_at "$release" exec -T postgres pg_dump -U "$db_user" -d "$source_db" -Fc
  elif [[ "$DUMP" == *.age ]]; then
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
echo "已恢复到隔离库 ${RESTORE_DB}，开始核对增量"

# 两次查询均只读。差异可能包含备份后的正常交易，保留隔离库供人工核对。
balances() {
  cat "$release/deploy/restore-balances.sql" "$release/deploy/restore-inventory.sql" |
    compose_at "$release" exec -T postgres psql -XqAt -U "$db_user" -d "$1" -v ON_ERROR_STOP=1 \
    -c "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL TIME ZONE 'Asia/Shanghai'" \
    -f - -c COMMIT
}
report=$(mktemp -d)
balances "$RESTORE_DB" >"$report/restored"
balances "$source_db" >"$report/source"
echo "按公寓、来源、月份比较单量、金额和记录摘要，减号为恢复库，加号为源库"
if diff -u "$report/restored" "$report/source"; then
  echo "资金对账一致，未执行数据切换"
else
  if [[ $? == 1 ]]; then restore_difference=1; fi
  echo "存在数据差异或无法完成比较。保留隔离库待核。停写后可用 restore.sh --refresh 重建最终快照并复核" >&2
  exit 1
fi
