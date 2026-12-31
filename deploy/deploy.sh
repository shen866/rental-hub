#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/common.sh"
action=${1:-install}
[[ "$action" == install || "$action" == rollback ]] || { echo 'Usage: deploy.sh [install|rollback]' >&2; exit 2; }
[[ -r "$env_file" ]] || { echo "请先运行 $release/deploy/init.sh" >&2; exit 1; }
lock=$install_dir/.deploy.lock
mkdir "$lock" || { echo "已有发布锁 $lock" >&2; exit 1; }
trap 'record_operation release "$?"; rmdir "$lock"' EXIT
state=$install_dir/releases.state
current=
previous=
if [[ -f "$state" ]]; then
  current=$(sed -n '1p' "$state")
  previous=$(sed -n '2p' "$state")
fi

# Print completion only after the command succeeds. Keep the lock across all stages.
stage() {
  local label=$1
  shift
  echo "开始：$label"
  local status=0
  "$@" || status=$?
  if (( status )); then echo "失败：$label" >&2; return "$status"; fi
  echo "完成：$label"
}

# 旧构建无法识别公寓权限。切换前使用数据库自身的版本标记检查目标发布包。
check_scope_version() {
  local directory=$1 version
  version=$(compose_at "$release" exec -T postgres sh -ec 'psql -XAtq -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' <<'SQL'
SELECT to_regclass('public.system_state') IS NOT NULL AS has_state \gset
\if :has_state
SELECT CASE WHEN initialized AND coalesce((to_jsonb(s)->>'scopeVersion')::int,0)=0
  THEN -1 ELSE coalesce((to_jsonb(s)->>'scopeVersion')::int,0) END FROM system_state s WHERE key='default';
\else
SELECT 0;
\endif
SQL
  ) || return 1
  if [[ "$version" == -1 ]]; then
    echo '存量库必须先在独立恢复副本上完成公寓归属转换，已拒绝原地升级' >&2
    return 1
  fi
  if [[ "$version" != 0 && ( "$version" != 1 || ! -f "$directory/deploy/scope-version" || "$(cat "$directory/deploy/scope-version")" != "$version" ) ]]; then
    echo '公寓数据版本不兼容，已拒绝切换应用' >&2
    return 1
  fi
}

# 迁移容器单次取得建表账号。常驻服务只接收运行连接。
migrate_database() {
  local MIGRATION_DATABASE_URL
  MIGRATION_DATABASE_URL=$(compose_at "$target" exec -T postgres sh -ec 'printf "postgresql://%s:%s@postgres:5432/%s" "$POSTGRES_USER" "$POSTGRES_PASSWORD" "$POSTGRES_DB"') || return 1
  export MIGRATION_DATABASE_URL
  compose_at "$target" run --rm --no-deps -e MIGRATION_DATABASE_URL api bootstrap
}

# Use the release's own compose file, images and smoke check on rollback.
activate() {
  local directory=$1 binding
  check_scope_version "$directory" || return 1
  stage "切换应用并等待就绪" compose_at "$directory" up -d --wait --wait-timeout 150 api web || return 1
  binding=$(compose_at "$directory" port web 8080) || return 1
  local address=${binding%:*}
  [[ "$address" != 0.0.0.0 ]] || address=127.0.0.1
  local base_path=/
  if [[ -f "$directory/base-path" ]]; then base_path=$(cat "$directory/base-path"); fi
  stage "验证经营端、管理端和 API" "$directory/deploy/smoke.sh" "http://$address:${binding##*:}" "$base_path"
}

if [[ "$action" == rollback ]]; then
  [[ -n "$previous" ]] || { echo '尚无上一版本' >&2; exit 1; }
  target=$previous
else
  target=$release
  compose_at "$target" config -q
  compose_at "$target" pull --policy missing postgres
  stage "启动数据库并等待就绪" compose_at "$target" up -d --wait --wait-timeout 120 postgres
  stage "备份数据库" "$release/deploy/backup.sh"
  check_scope_version "$target"
  stage "执行数据库迁移" migrate_database
fi
if ! activate "$target"; then
  echo '健康检查失败' >&2
  if [[ -n "$current" ]]; then
    activate "$current" || { echo '恢复原版本失败，请检查 compose logs' >&2; exit 1; }
  else
    compose_at "$target" stop web api
  fi
  exit 1
fi
if [[ "$target" != "$current" ]]; then
  printf '%s\n%s\n' "$target" "$current" > "$state.tmp"
  mv "$state.tmp" "$state"
fi
echo "运行版本 $target"
