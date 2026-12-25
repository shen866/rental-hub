#!/usr/bin/env bash
# 在一次性独立项目中使用本地 PostgreSQL 镜像，拒绝访问开发和生产容器。
set -euo pipefail
cd "$(dirname "$0")/.."
unset BACKUP_DIR RCLONE_REMOTE AGE_RECIPIENT COMPOSE_FILE COMPOSE_PROFILES APARTMENT_PASSWORD APARTMENT_DATABASE_URL
export COMPOSE_PROJECT_NAME="rh-scope-$(openssl rand -hex 8)"
site=$(mktemp -d)
release=$site/releases/current
mkdir -p "$release"
cp -R deploy "$release/"
touch "$release/images.env" "$site/.env"
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
cat > "$release/docker-compose.yml" <<'YAML'
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: rehearsal
    ports: ["127.0.0.1::5432"]
    healthcheck:
      test: ["CMD-SHELL","pg_isready -U postgres -d rehearsal"]
      interval: 1s
      timeout: 2s
      retries: 20
  api:
    image: postgres:16-alpine
    entrypoint: ["/bin/false"]
    healthcheck:
      test: ["CMD","false"]
      interval: 1s
      retries: 1
  web:
    image: postgres:16-alpine
    entrypoint: ["/bin/false"]
YAML
compose() { docker compose -f "$release/docker-compose.yml" "$@"; }
cleanup() {
  if (( $? )); then for log in compare manual auto; do if [[ -r "$site/$log" ]]; then tail -12 "$site/$log"; fi; done; fi
  compose down -v
  rm -rf "$site"
}
trap cleanup EXIT
compose up -d --wait postgres
sql() { compose exec -T postgres psql -v ON_ERROR_STOP=1 -XAtq -U postgres -d "$1" -c "$2"; }
server="postgresql://postgres:$POSTGRES_PASSWORD@$(compose port postgres 5432)"
DATABASE_URL="$server/rehearsal" pnpm --filter @rental-hub/api exec ts-node -e 'import {AppDataSource as db} from "./src/database/data-source"; void db.initialize().then(()=>db.runMigrations()).finally(()=>db.destroy())'
sql rehearsal "UPDATE system_state SET initialized=true; CREATE ROLE scoped_runtime LOGIN;
INSERT INTO users(account,username,\"passwordHash\") VALUES ('testowner','演练','!');
INSERT INTO apartments(name,address) VALUES ('甲','甲路')"
# 用独立凭证清单核对迁入前后的金额、归属及原始标识。
record_expense() {
  sql rehearsal "INSERT INTO expenses (source,\"apartmentId\",\"expenseCategory\",\"occurredDate\",\"billingDate\",\"periodStart\",\"dueDate\",\"totalAmount\")
    SELECT 'MANUAL',id,'维修费','2099-01-01','2099-01-01','2099-01-01','2099-01-01',$2 FROM apartments WHERE name='$1'"
}
inventory() {
  compose exec -T postgres psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d rehearsal < deploy/restore-inventory.sql
}
manifest() {
  sql "$1" 'SELECT a.name,e.id,e."totalAmount" FROM expenses e JOIN apartments a ON a.id=e."apartmentId" ORDER BY a.name COLLATE "C"'
}
record_expense 甲 123.45
"$release/deploy/backup.sh"
sql rehearsal "INSERT INTO apartments(name,address) VALUES ('乙','乙路')"
record_expense 乙 80.01
inventory >"$site/source.before"
manifest rehearsal >"$site/manifest"
[[ $(sql rehearsal 'SELECT count(*),sum("totalAmount") FROM expenses') == '2|203.46' ]]
if "$release/deploy/restore.sh" "$site"/backups/*.dump >"$site/compare" 2>&1; then exit 1; fi
grep '存在数据差异' "$site/compare"
first=$(sql rehearsal "SELECT datname FROM pg_database WHERE datname LIKE 'rental_restore_%'")
[[ $(sql "$first" 'SELECT count(*) FROM apartments') == 1 ]]
[[ $(sql "$first" 'SELECT count(*),sum("totalAmount") FROM expenses') == '1|123.45' ]]
"$release/deploy/restore.sh" --refresh
target=$(sql rehearsal "SELECT datname FROM pg_database WHERE datname LIKE 'rental_restore_%' AND datname<>'$first'")
[[ $target =~ ^rental_restore_[0-9]+_[0-9]+$ ]]
sql "$target" "SELECT json_build_object('database',current_database(),'adminId',u.id,'apartments',json_agg(json_build_object('apartmentId',a.id,'ownerId',u.id))) FROM users u CROSS JOIN apartments a GROUP BY u.id" >"$site/plan"
for pass in 1 2; do
  DATABASE_URL="$server/$target" APARTMENT_RUNTIME_USER=scoped_runtime APARTMENT_SNAPSHOT_PLAN="$site/plan" pnpm --filter @rental-hub/api apartment:prepare
  manifest "$target" >"$site/converted"
  diff -u "$site/manifest" "$site/converted"
  [[ $(sql "$target" 'SELECT count(*) FROM expenses WHERE "scopeId"="apartmentId"') == 2 ]]
  inventory >"$site/source.after"
  diff -u "$site/source.before" "$site/source.after"
done
[[ $(sql "$target" 'SELECT count(*) FROM apartment_access') == 2 ]]
[[ $(sql rehearsal 'SELECT "scopeVersion" FROM system_state') == 0 ]]
mkdir -p "$site/releases/legacy"
printf '%s\n%s\n' "$release" "$site/releases/legacy" >"$site/releases.state"
if "$release/deploy/deploy.sh" rollback >"$site/legacy" 2>&1; then exit 1; fi
grep '已拒绝原地升级' "$site/legacy"
# 在演练源库模拟已切换的数据版本，旧包无版本声明，候选包启动固定失败。
sql rehearsal 'UPDATE system_state SET "scopeVersion"=1,"apartmentMode"=true'
old=$site/releases/old
mkdir "$old"
printf '%s\n%s\n' "$old" "$old" >"$site/releases.state"
if "$release/deploy/deploy.sh" rollback >"$site/manual" 2>&1; then exit 1; fi
grep '拒绝切换应用' "$site/manual"
printf '%s\n%s\n' "$old" "$release" >"$site/releases.state"
if "$release/deploy/deploy.sh" rollback >"$site/auto" 2>&1; then exit 1; fi
grep '失败：切换应用' "$site/auto"
grep '拒绝切换应用' "$site/auto"
[[ $(head -1 "$site/releases.state") == "$old" ]]
echo '备份、增量重建、重复迁移及双路径回退检查通过'
