#!/usr/bin/env bash
# 可选参数为已准备好构建依赖的旧版源码目录，默认使用当前源码做两次独立发布。
set -euo pipefail
cd "$(dirname "$0")/.."
baseline=${1:-.}
strict_recovery=${RENTAL_RECOVERY_DRILL:-0}
[[ $strict_recovery == 0 || $strict_recovery == 1 ]] || exit 2
if [[ $strict_recovery == 1 ]]; then
  command -v age >/dev/null && command -v age-keygen >/dev/null || {
    echo '严格恢复演练需要 age 和 age-keygen' >&2
    exit 1
  }
fi
command -v jq >/dev/null
unset APARTMENT_PASSWORD APARTMENT_DATABASE_URL
unset API_IMAGE WEB_IMAGE POSTGRES_IMAGE DB_USER DB_NAME DB_PASSWORD JWT_SECRET SETUP_TOKEN
unset BACKUP_DIR AGE_RECIPIENT AGE_KEY_FILE RCLONE_REMOTE BACKUP_RETAIN_DAYS VITE_BASE_PATH
unset IMPORT_LLM_SECRET IMPORT_LLM_PRIVATE_ENDPOINT COMPOSE_FILE IMAGE_PULL_POLICY
unset JWT_EXPIRES_IN BCRYPT_SALT_ROUNDS CORS_ORIGINS TRUST_PROXY token
export COMPOSE_PROJECT_NAME="rh-drill-$(openssl rand -hex 8)"
export WEB_BIND=127.0.0.1 WEB_HTTP_PORT=0
site=$(mktemp -d)
export OPS_STATUS_DIR="$site/ops-status"
state=$site/releases.state
current() { head -1 "$state"; }
compose() {
  docker compose -p "$COMPOSE_PROJECT_NAME" --env-file "$site/.env" \
    --env-file "$release/images.env" -f "$release/docker-compose.yml" "$@"
}

# 只销毁本次演练新建的项目、数据卷与临时发布目录。
cleanup() {
  for release in "$site"/releases/local.*; do
    if [[ -f "$release/images.env" && -f "$site/.env" ]]; then
      compose down -v --remove-orphans || return 1
      break
    fi
  done
  for release in "$site"/releases/local.*; do
    [[ -f "$release/images.env" ]] || continue
    docker image rm "rental-hub/api:${release##*/}" "rental-hub/web:${release##*/}" >/dev/null 2>&1 || true
  done
  rm -rf "$site"
}
trap cleanup EXIT
trap 'echo "演练失败，行号 $LINENO" >&2' ERR

expect_failure() {
  local reason=$1
  shift
  if "$@" >"$site/failure.log" 2>&1; then
    echo "未如期失败 $reason" >&2
    return 1
  fi
  grep -Fq "$reason" "$site/failure.log" || { tail -15 "$site/failure.log" >&2; return 1; }
}
sql() {
  compose exec -T postgres psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d "$1" -c "$2"
}
origin() { printf 'http://%s' "$(compose port web 8080)"; }
post() {
  curl -fsS --max-time 15 -H 'Content-Type: application/json' \
    -H "Authorization: Bearer ${token:-}" -d @- "$(origin)/api/v1/$1"
}
login() {
  post staff/auth/login <<<"$credentials" | jq -er '.data.accessToken'
}
check_payment() {
  local query='SELECT e."totalAmount", e."paidAmount", count(d.id), sum(d.amount)
    FROM expenses e JOIN disbursements d ON d."expenseId" = e.id
    WHERE e.source = $$MANUAL$$ AND e.payee IS DISTINCT FROM $$演练标记$$ GROUP BY e.id'
  [[ $(sql "$1" "$query") == '123.45|123.45|1|123.45' ]]
}
check_release() {
  [[ $(current) == "$1" && ! -d "$site/.deploy.lock" ]]
  cmp "$site/.env" "$site/original.env"
  for service in api web; do
    [[ $(docker inspect -f '{{.Config.Image}}' "$(compose ps -q "$service")") == "rental-hub/$service:${1##*/}" ]]
  done
  "$1/deploy/smoke.sh" "$(origin)"
  token=$(enter)
  check_payment rental_hub
}

echo '空库安装，初始化管理员与已付款支出'
"$baseline/scripts/install-docker.sh" "$site"
old=$(current)
release=$old
cp "$site/.env" "$site/original.env"
credentials=$(jq -nc --arg password "Test$(openssl rand -hex 10)9" '{account:"13900000000",password:$password}')
jq --arg key "$(sed -n 's/^SETUP_TOKEN=//p' "$site/.env")" \
  '. + {username:"演练管理员",confirmPassword:.password,setupToken:$key}' \
  <<<"$credentials" | post setup | jq -e '.data.userId != null'
# 系统管理员初始化后即可建寓，建寓前核对实际生效的账号额度。
[[ $(sql rental_hub 'SELECT apartments,owned FROM effective_quotas JOIN system_admin ON id="userId"') == '-1|0' ]]
# 仅用本次空库初始化的账号。指定拆分前基线时没有管理端，保留原升级演练。
if [[ ${E2E_DEPLOY_BROWSER:-0} == 1 && $baseline == . ]]; then
  TEST_APP_ORIGIN=$(origin) TEST_RELEASE=${old##*/} node apps/admin/test/deployed.mjs <<<"$credentials"
fi
provision() {
  token=$(login)
  post staff/auth/apartments <<<"{\"name\":\"$1\",\"address\":\"测试地址\",\"requestId\":\"$(sql rental_hub 'SELECT gen_random_uuid()')\"}" | jq -er '.data.apartmentId'
}
enter() {
  token=$(login)
  post staff/auth/apartment-session <<<"{\"apartmentId\":\"$apt\"}" | jq -er '.data.apartmentToken'
}
apt=$(provision 验收楼)
[[ $(sql rental_hub 'SELECT "apartmentId" FROM owned_apartments JOIN system_admin USING ("userId")') == "$apt" ]]
token=$(enter)
post staff/expenses/manual <<EOF_JSON | jq -e '.data.id != null'
{"apartmentId":"$apt","expenseCategory":"维修费","amount":123.45,"occurredDate":"2026-01-01","paid":true,"method":"CASH"}
EOF_JSON
check_payment rental_hub
before=$(sql rental_hub 'SELECT count(*) FROM migrations')

echo '存量升级，校验原密钥、原账号、迁移及付款'
"$PWD/scripts/install-docker.sh" "$site"
new=$(current)
[[ $(cat "$OPS_STATUS_DIR/release") == "success "* ]]
release=$new
[[ "$new" != "$old" && $(sed -n '2p' "$state") == "$old" ]]
check_release "$new"
[[ $(sql rental_hub 'SELECT "sessionVersion" FROM users') == 0 ]]
after=$(sql rental_hub 'SELECT count(*) FROM migrations')
echo "迁移记录 $before → $after"
[[ "$after" -ge "$before" ]]

# 标记走真实付款接口，保存凭证号、付款号、实际日期和金额，回退与恢复后逐笔核对。
marker_rows() {
  sql "$1" 'SELECT e."totalAmount",e.id,d.id,d."paidAt",d.amount
    FROM expenses e LEFT JOIN disbursements d ON d."expenseId"=e.id
    WHERE e.payee=$$演练标记$$ ORDER BY e."totalAmount",d.id'
}
write_marker() {
  local n=$1 key
  key=$(sql rental_hub 'SELECT gen_random_uuid()')
  post staff/expenses/manual <<EOF_MARKER | jq -e '.data.id != null' >/dev/null
{"apartmentId":"$apt","payee":"演练标记","expenseCategory":"维修费","amount":$n,"occurredDate":"2026-01-01","paid":true,"method":"CASH","requestId":"$key"}
EOF_MARKER
}
verify_markers() {
  local db=$1 n=$2
  marker_rows "$db" >"$site/actual"
  head -n "$n" "$site/markers" >"$site/expected"
  diff -u "$site/expected" "$site/actual"
  awk -F'|' -v n="$n" 'NR!=$1 || !$2 || !$3 || !$4 || NR!=$5 {exit 1} END {if(NR!=n) exit 1}' "$site/actual"
}
write_marker 1
marker_rows rental_hub >"$site/markers"
verify_markers rental_hub 1
echo "新版已写入第一笔，暂停演练写入 $(date -u +%FT%TZ)"
echo '验证发布互斥、备份失败、迁移失败及切换失败自动回退'
mkdir "$site/.deploy.lock"
expect_failure '已有发布锁' "$new/deploy/deploy.sh"
rmdir "$site/.deploy.lock"
BACKUP_DIR="$site/.env" expect_failure '失败：备份数据库' "$new/deploy/deploy.sh"
cp -R "$new" "$site/releases/fault"
fault=$site/releases/fault
sed '/^  api:$/a\
    entrypoint: ["/bin/false"]
' "$new/docker-compose.yml" >"$fault/docker-compose.yml"
expect_failure '失败：执行数据库迁移' "$fault/deploy/deploy.sh"
check_release "$new"
cp "$new/docker-compose.yml" "$fault/"
cp "$old/images.env" "$fault/"
echo /invalid-prefix >"$fault/base-path"
expect_failure '前端资源路径异常' "$fault/deploy/deploy.sh"
check_release "$new"
verify_markers rental_hub 1

echo '手动回退后保留迁移，再切回新版'
"$new/deploy/deploy.sh" rollback
check_release "$old"
verify_markers rental_hub 1
echo "回退核账通过，恢复演练写入 $(date -u +%FT%TZ)"
write_marker 2
marker_rows rental_hub | tail -1 >>"$site/markers"
verify_markers rental_hub 2
[[ $(sql rental_hub 'SELECT count(*) FROM migrations') == "$after" ]]
"$old/deploy/deploy.sh" rollback
check_release "$new"

verify_markers rental_hub 2
echo '候选版本建房、签约、收款、续租、终表结算与重启'
base=$(origin)
today=$(sql rental_hub "SELECT (now() AT TIME ZONE 'Asia/Shanghai')::date")
end=$(sql rental_hub "SELECT date '$today' + 365")
extended=$(sql rental_hub "SELECT date '$today' + 730")
landlord=$(post staff/landlords <<<'{"name":"演练房东","phone":"13900000001"}' | jq -er '.data.id')
post staff/master-leases <<EOF_JSON | jq -e '.data.id != null'
{"apartmentId":"$apt","landlordId":"$landlord","confirmTakeover":true,"startDate":"$today","endDate":"$extended","rentStartDate":"$today","rentCycle":"MONTHLY","rentAmount":600,"depositAmount":0}
EOF_JSON
room=$(post "staff/apartments/$apt/rooms/batch" <<<'{"rooms":[{"roomNo":"101"}]}' | jq -er '.data[0].id')
lease=$(post staff/leases <<EOF_JSON | jq -er '.data.id'
{"roomId":"$room","tenant":{"name":"演练租客","phone":"13900000002"},"startDate":"$today","endDate":"$end","rentAmount":1000,"rentCycle":"MONTHLY","roomDepositAmount":1000,"waterUnitPrice":4,"powerUnitPrice":0.8,"initialWaterReading":0,"initialPowerReading":0}
EOF_JSON
)
payment=$(sql rental_hub 'SELECT gen_random_uuid()')
for _ in 1 2; do
  post "staff/leases/$lease/payments" <<EOF_JSON >/dev/null
{"requestId":"$payment","amount":2000,"method":"CASH"}
EOF_JSON
done
post "staff/leases/$lease/renew" <<EOF_JSON | jq -e --arg id "$lease" '.data.leaseId == $id'
{"endDate":"$extended","rentAmount":1100}
EOF_JSON
plan="staff/leases/$lease/checkout-plan"
post "$plan" <<EOF_JSON >/dev/null
{"terminateDate":"$today","terminationReason":"MUTUAL"}
EOF_JSON
post "$plan/settle" <<'EOF_JSON' | jq -e '.data.settlementNetAmount == -960'
{"finalWaterReading":5,"finalPowerReading":25,"refundMethod":"CASH","expectedNetAmount":-960}
EOF_JSON
check_business() {
  [[ $(sql "$1" 'SELECT count(*),sum(amount) FROM payments') == '2|1040.00' ]]
  [[ $(sql "$1" 'SELECT "utilityAmount","settlementNetAmount" FROM settlements') == '40.00|-960.00' ]]
  [[ $(sql "$1" 'SELECT status FROM leases') == TERMINATED ]]
}
check_business rental_hub
echo '验证请求追踪、浏览器异常和日志脱敏'
curl -fsS -X POST "$base/client-errors/error/main.js/12/3" >/dev/null
curl -fsS -D "$site/headers" -H "Authorization: Bearer $token" "$base/api/v1/staff/apartments/$apt?probe=secret-789" >/dev/null
trace=$(awk 'tolower($1)=="x-request-id:" {print $2}' "$site/headers" | tr -d '\r')
[[ $trace =~ ^[a-f0-9-]{36}$ ]]
compose logs --no-color api web >"$site/trace.log" 2>&1
grep -F "$trace" "$site/trace.log" | grep -qF "$apt"
grep -qF 'clientError=/client-errors/error/main.js/12/3' "$site/trace.log"
if grep -Eq 'secret-789|13900000002|payload=|Bearer ' "$site/trace.log"; then exit 1; fi
echo '中断演练容器内的 API 进程，等待 Docker 自动重启并恢复就绪'
api_container=$(compose ps -q api)
restarts=$(docker inspect -f '{{.RestartCount}}' "$api_container")
# 仅向随机演练项目内的 node dist/main 发送信号，容器退出可能使 exec 同时断开。
compose exec -T api sh -ec '
  for file in /proc/[0-9]*/cmdline; do
    [ "$(tr "\000" " " < "$file")" = "node dist/main " ] || continue
    pid=${file#/proc/}
    kill -9 "${pid%/cmdline}"
    exit
  done
  exit 1
' || true
for _ in {1..60}; do
  if [[ $(docker inspect -f '{{.RestartCount}}' "$api_container") -gt $restarts ]] &&
    curl -fs --max-time 3 "$base/api/health/ready" >/dev/null; then break; fi
  sleep 1
done
[[ $(docker inspect -f '{{.RestartCount}}' "$api_container") -gt $restarts ]]
check_release "$new"
check_business rental_hub

echo '数据库中断时存活探针正常，就绪探针拒绝流量'
base=$(origin)
compose stop postgres
curl -fsS --max-time 10 "$base/api/health" >/dev/null
[[ $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$base/api/health/ready") == 503 ]]
export BACKUP_DIR="$site/snapshots"
if "$new/deploy/backup.sh"; then exit 1; fi
[[ $(cat "$OPS_STATUS_DIR/backup") == "failure "* ]]
[[ -z $(ls -A "$BACKUP_DIR") ]]
compose up -d --wait --wait-timeout 90 postgres
check_release "$new"
check_business rental_hub

echo '轮换过期归档，保留同名前缀的其他文件'
expired=$BACKUP_DIR/backup-20200101T000000Z-1.dump
touch -t 202001010000 "$expired" "$expired.age" "$expired.notes" "$BACKUP_DIR/backup-manual.dump"
BACKUP_RETAIN_DAYS=-1 expect_failure 'BACKUP_RETAIN_DAYS' "$new/deploy/backup.sh"
write_marker 3
marker_rows rental_hub | tail -1 >>"$site/markers"
verify_markers rental_hub 3
last_confirmed=$(date +%s)
inventory() {
  cat deploy/restore-balances.sql deploy/restore-inventory.sql |
    compose exec -T postgres psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d "$1" \
      -c "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL TIME ZONE 'Asia/Shanghai'" -f - -c COMMIT
}
echo '隔离计时器触发当前发布版本的备份'
( sleep 1; exec "$(current)/deploy/backup.sh" ) &
backup_pid=$!
wait "$backup_pid"
[[ $(cat "$OPS_STATUS_DIR/backup") == "success "* ]]
[[ ! -e "$expired" && ! -e "$expired.age" && -f "$expired.notes" && -f "$BACKUP_DIR/backup-manual.dump" ]]
dumps=("$BACKUP_DIR"/backup-*Z-*.dump)
[[ ${#dumps[@]} == 1 && -s ${dumps[0]} ]]

echo '截断归档必须失败并清理隔离库'
head -c 1024 "${dumps[0]}" >"$site/broken.dump"
expect_failure '恢复失败，清理隔离数据库' "$new/deploy/restore.sh" "$site/broken.dump"
[[ $(cat "$OPS_STATUS_DIR/restore") == "failure "* ]]
[[ $(sql rental_hub "SELECT count(*) FROM pg_database WHERE datname LIKE 'rental_restore_%'") == 0 ]]
check_release "$new"

archive=${dumps[0]}
if command -v age >/dev/null && command -v age-keygen >/dev/null; then
  echo '验证加密备份与错误私钥'
  age-keygen -o "$site/key" 2>/dev/null
  age-keygen -o "$site/wrong" 2>/dev/null
  if [[ $strict_recovery == 1 ]]; then
    echo "第 3 笔已确认，等待隔离备份定时触发 $(date -u +%FT%TZ)"
    sleep 60
    inventory rental_hub >"$site/checkpoint"
  fi
  AGE_RECIPIENT=$(age-keygen -y "$site/key") "$(current)/deploy/backup.sh"
  encrypted=("$BACKUP_DIR"/*.dump.age)
  archive=${encrypted[0]}
  AGE_KEY_FILE="$site/wrong" expect_failure '恢复失败，清理隔离数据库' "$new/deploy/restore.sh" "$archive"
  [[ $(sql rental_hub "SELECT count(*) FROM pg_database WHERE datname LIKE 'rental_restore_%'") == 0 ]]
  export AGE_KEY_FILE="$site/key"
  if [[ $strict_recovery == 1 ]]; then
    [[ ${#encrypted[@]} == 1 && -s $archive ]]
    head -c 1024 "$archive" >"$site/truncated.dump.age"
    expect_failure '恢复失败，清理隔离数据库' "$new/deploy/restore.sh" "$site/truncated.dump.age"
    [[ $(sql rental_hub "SELECT count(*) FROM pg_database WHERE datname LIKE 'rental_restore_%'") == 0 ]]
    remaining=$((last_confirmed+300-$(date +%s)))
    (( remaining > 0 )) || { echo '备份及负向演练超过五分钟窗口'; exit 1; }
    sleep "$remaining"
    token=$(enter)
  fi
fi

echo '备份后追加数据，验证恢复时间点、原库隔离与恢复库启动'
write_marker 4
marker_rows rental_hub | tail -1 >>"$site/markers"
verify_markers rental_hub 4
later=$(provision 备份后新增)
fault_time=$(date +%s)
echo "模拟故障并停止演练写入 $(date -u +%FT%TZ)"
expect_failure '存在数据差异' "$new/deploy/restore.sh" "$archive"
[[ $(cat "$OPS_STATUS_DIR/restore") == "difference "* ]]
restored=$(sql rental_hub "SELECT datname FROM pg_database WHERE datname LIKE 'rental_restore_%'")
[[ $restored =~ ^rental_restore_[0-9]+_[0-9]+$ ]]
verify_markers "$restored" 3
if [[ $strict_recovery == 1 ]]; then
  inventory "$restored" >"$site/recovered"
  diff -u "$site/checkpoint" "$site/recovered"
  echo "截点账务及逐表摘要一致，共 $(wc -l <"$site/recovered") 行"
fi
echo "截点后增量（金额、应付号、付款号、付款日期和实付）"
tail -1 "$site/markers"
check_payment "$restored"
check_business "$restored"
[[ $(sql "$restored" 'SELECT id FROM apartment_overview') == "$apt" ]]
[[ $(sql rental_hub 'SELECT count(*) FROM apartment_overview') == 2 ]]
compose stop web api
"$new/deploy/restore.sh" --refresh
[[ $(cat "$OPS_STATUS_DIR/restore") == "success "* ]]
refreshed=$(sql rental_hub "SELECT datname FROM pg_database WHERE datname LIKE 'rental_restore_%' AND datname <> '$restored'")
[[ $refreshed =~ ^rental_restore_[0-9]+_[0-9]+$ ]]
[[ $(sql "$refreshed" 'SELECT count(*) FROM apartment_overview') == 2 ]]
check_payment "$refreshed"
verify_markers "$refreshed" 4
printf 'DB_NAME=%s\n' "$restored" >>"$site/.env"
"$new/deploy/deploy.sh"
token=$(enter)
endpoint=$(origin)/api/v1/staff/apartments
curl -fsS --max-time 10 -H "Authorization: Bearer $token" "$endpoint/$apt" | jq -e --arg id "$apt" '.data.id == $id'
[[ $(curl -sS --max-time 10 -H "Authorization: Bearer $token" -o /dev/null -w '%{http_code}' "$endpoint/$later") == 404 ]]
check_payment "$restored"
check_business "$restored"
[[ $(sql rental_hub 'SELECT count(*) FROM apartment_overview') == 2 ]]
verify_markers "$restored" 3
verify_markers rental_hub 4
# 恢复库按同一金额追加独立凭证，确认写入只落在恢复库。
write_marker 4
[[ $(marker_rows "$restored" | wc -l) -eq 4 ]]
[[ $(marker_rows "$restored" | tail -1) != "$(tail -1 "$site/markers")" ]]
verify_markers rental_hub 4
rpo=$((fault_time-last_confirmed))
rto=$(($(date +%s)-fault_time))
echo "恢复读写并核账 $(date -u +%FT%TZ)，本地演练 RPO=${rpo}s RTO=${rto}s"
(( rpo >= 0 && rpo <= 3600 && rto >= 0 && rto <= 7200 ))
echo '部署、升级、故障回退与备份恢复演练通过'
