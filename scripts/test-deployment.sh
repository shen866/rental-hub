#!/usr/bin/env bash
# 可选参数为已准备好构建依赖的旧版源码目录，默认使用当前源码做两次独立发布。
set -euo pipefail
cd "$(dirname "$0")/.."
baseline=${1:-.}
command -v jq >/dev/null
unset API_IMAGE WEB_IMAGE POSTGRES_IMAGE DB_USER DB_NAME DB_PASSWORD JWT_SECRET SETUP_TOKEN
unset BACKUP_DIR AGE_RECIPIENT AGE_KEY_FILE RCLONE_REMOTE BACKUP_RETAIN_DAYS VITE_BASE_PATH
unset IMPORT_LLM_SECRET IMPORT_LLM_PRIVATE_ENDPOINT COMPOSE_FILE IMAGE_PULL_POLICY
unset JWT_EXPIRES_IN BCRYPT_SALT_ROUNDS CORS_ORIGINS TRUST_PROXY token
export COMPOSE_PROJECT_NAME="rh-drill-$(openssl rand -hex 8)"
export WEB_BIND=127.0.0.1 WEB_HTTP_PORT=0
site=$(mktemp -d)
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
    GROUP BY e.id'
  [[ $(sql "$1" "$query") == '123.45|123.45|1|123.45' ]]
}
check_release() {
  [[ $(current) == "$1" && ! -d "$site/.deploy.lock" ]]
  cmp "$site/.env" "$site/original.env"
  for service in api web; do
    [[ $(docker inspect -f '{{.Config.Image}}' "$(compose ps -q "$service")") == "rental-hub/$service:${1##*/}" ]]
  done
  "$1/deploy/smoke.sh" "$(origin)"
  token=$(login)
  check_payment rental_hub
}

echo '空库安装，初始化管理员与已付款支出'
"$baseline/scripts/install-docker.sh" "$site"
old=$(current)
release=$old
cp "$site/.env" "$site/original.env"
credentials=$(jq -nc --arg password "Test$(openssl rand -hex 10)9" '{account:"drill-owner",password:$password}')
jq --arg key "$(sed -n 's/^SETUP_TOKEN=//p' "$site/.env")" \
  '. + {organizationName:"验收公寓",username:"演练管理员",confirmPassword:.password,setupToken:$key}' \
  <<<"$credentials" | post setup | jq -e '.data.userId != null'
token=$(login)
apt=$(post staff/apartments <<<'{"name":"验收楼","address":"测试地址"}' | jq -er '.data.id')
post staff/expenses/manual <<EOF_JSON | jq -e '.data.id != null'
{"apartmentId":"$apt","expenseCategory":"维修费","amount":123.45,"occurredDate":"2026-01-01","paid":true,"method":"CASH"}
EOF_JSON
check_payment rental_hub
before=$(sql rental_hub 'SELECT count(*) FROM migrations')

echo '存量升级，校验原密钥、原账号、迁移及付款'
"$PWD/scripts/install-docker.sh" "$site"
new=$(current)
release=$new
[[ "$new" != "$old" && $(sed -n '2p' "$state") == "$old" ]]
check_release "$new"
[[ $(sql rental_hub 'SELECT "sessionVersion" FROM users') == 0 ]]
after=$(sql rental_hub 'SELECT count(*) FROM migrations')
echo "迁移记录 $before → $after"
[[ "$after" -ge "$before" ]]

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

echo '手动回退后保留迁移，再切回新版'
"$new/deploy/deploy.sh" rollback
check_release "$old"
[[ $(sql rental_hub 'SELECT count(*) FROM migrations') == "$after" ]]
"$old/deploy/deploy.sh" rollback
check_release "$new"

echo '数据库中断时存活探针正常，就绪探针拒绝流量'
base=$(origin)
compose stop postgres
curl -fsS --max-time 10 "$base/api/health" >/dev/null
[[ $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$base/api/health/ready") == 503 ]]
export BACKUP_DIR="$site/snapshots"
if "$new/deploy/backup.sh"; then exit 1; fi
[[ -z $(ls -A "$BACKUP_DIR") ]]
compose up -d --wait --wait-timeout 90 postgres
check_release "$new"

echo '轮换过期归档，保留同名前缀的其他文件'
expired=$BACKUP_DIR/backup-20200101T000000Z-1.dump
touch -t 202001010000 "$expired" "$expired.age" "$expired.notes" "$BACKUP_DIR/backup-manual.dump"
BACKUP_RETAIN_DAYS=-1 expect_failure 'BACKUP_RETAIN_DAYS' "$new/deploy/backup.sh"
"$new/deploy/backup.sh"
[[ ! -e "$expired" && ! -e "$expired.age" && -f "$expired.notes" && -f "$BACKUP_DIR/backup-manual.dump" ]]
dumps=("$BACKUP_DIR"/backup-*Z-*.dump)
[[ ${#dumps[@]} == 1 && -s ${dumps[0]} ]]

echo '截断归档必须失败并清理隔离库'
head -c 1024 "${dumps[0]}" >"$site/broken.dump"
expect_failure '恢复失败，清理隔离数据库' "$new/deploy/restore.sh" "$site/broken.dump"
[[ $(sql rental_hub "SELECT count(*) FROM pg_database WHERE datname LIKE 'rental_restore_%'") == 0 ]]
check_release "$new"

archive=${dumps[0]}
if command -v age >/dev/null && command -v age-keygen >/dev/null; then
  echo '验证加密备份与错误私钥'
  age-keygen -o "$site/key" 2>/dev/null
  age-keygen -o "$site/wrong" 2>/dev/null
  AGE_RECIPIENT=$(age-keygen -y "$site/key") "$new/deploy/backup.sh"
  encrypted=("$BACKUP_DIR"/*.dump.age)
  archive=${encrypted[0]}
  AGE_KEY_FILE="$site/wrong" expect_failure '恢复失败，清理隔离数据库' "$new/deploy/restore.sh" "$archive"
  [[ $(sql rental_hub "SELECT count(*) FROM pg_database WHERE datname LIKE 'rental_restore_%'") == 0 ]]
  export AGE_KEY_FILE="$site/key"
fi

echo '备份后追加数据，验证恢复时间点、原库隔离与恢复库启动'
later=$(post staff/apartments <<<'{"name":"备份后新增","address":"测试地址"}' | jq -er '.data.id')
"$new/deploy/restore.sh" "$archive"
restored=$(sql rental_hub "SELECT datname FROM pg_database WHERE datname LIKE 'rental_restore_%'")
[[ $restored =~ ^rental_restore_[0-9]+_[0-9]+$ ]]
check_payment "$restored"
[[ $(sql "$restored" 'SELECT id FROM apartment_overview') == "$apt" ]]
[[ $(sql rental_hub 'SELECT count(*) FROM apartment_overview') == 2 ]]
compose stop web api
printf 'DB_NAME=%s\n' "$restored" >>"$site/.env"
"$new/deploy/deploy.sh"
token=$(login)
endpoint=$(origin)/api/v1/staff/apartments
curl -fsS --max-time 10 -H "Authorization: Bearer $token" "$endpoint/$apt" | jq -e --arg id "$apt" '.data.id == $id'
[[ $(curl -sS --max-time 10 -H "Authorization: Bearer $token" -o /dev/null -w '%{http_code}' "$endpoint/$later") == 404 ]]
check_payment "$restored"
[[ $(sql rental_hub 'SELECT count(*) FROM apartment_overview') == 2 ]]
echo '部署、升级、故障回退与备份恢复演练通过'
