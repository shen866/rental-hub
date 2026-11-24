#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/common.sh"
action=${1:-install}
[[ "$action" == install || "$action" == rollback ]] || { echo 'Usage: deploy.sh [install|rollback]' >&2; exit 2; }
[[ -r "$env_file" ]] || { echo "请先运行 $release/deploy/init.sh" >&2; exit 1; }
lock=$install_dir/.deploy.lock
mkdir "$lock" || { echo "已有发布锁 $lock" >&2; exit 1; }
trap 'rmdir "$lock"' EXIT
state=$install_dir/releases.state
current=
previous=
if [[ -f "$state" ]]; then
  current=$(sed -n '1p' "$state")
  previous=$(sed -n '2p' "$state")
fi

# Use the release's own compose file, images and smoke check on rollback.
activate() {
  local directory=$1 binding
  compose_at "$directory" up -d --wait --wait-timeout 150 api web || return 1
  binding=$(compose_at "$directory" port web 8080) || return 1
  local address=${binding%:*}
  [[ "$address" != 0.0.0.0 ]] || address=127.0.0.1
  local base_path=/
  if [[ -f "$directory/base-path" ]]; then base_path=$(cat "$directory/base-path"); fi
  "$directory/deploy/smoke.sh" "http://$address:${binding##*:}" "$base_path"
}

if [[ "$action" == rollback ]]; then
  [[ -n "$previous" ]] || { echo '尚无上一版本' >&2; exit 1; }
  target=$previous
else
  target=$release
  compose_at "$target" config -q
  # Digest references are immutable. Fetch missing layers before touching the DB.
  compose_at "$target" pull --policy missing
  compose_at "$target" up -d --wait --wait-timeout 120 postgres
  "$release/deploy/backup.sh"
  compose_at "$target" run --rm --no-deps api migrate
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
