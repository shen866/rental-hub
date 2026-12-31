# Sourced by scripts in a release directory. Compose owns dotenv parsing.
release=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
if [[ $(basename "$(dirname "$release")") != releases || ! -f "$release/images.env" ]]; then
  echo '请在安装目录的 releases/<版本> 中运行，或从源码执行 scripts/install-docker.sh <安装目录>' >&2
  exit 2
fi
install_dir=$(dirname "$(dirname "$release")")
env_file=$install_dir/.env
backup_dir=${BACKUP_DIR:-$install_dir/backups}
umask 077

compose_at() {
  local directory=$1
  shift
  docker compose --env-file "$env_file" --env-file "$directory/images.env" \
    -f "$directory/docker-compose.yml" "$@"
}

# 只有这个脱敏目录以只读方式挂入 API。不要挂载安装目录、备份目录或 Docker 套接字。
export OPS_STATUS_DIR="$install_dir/ops-status"
record_operation() {
  local task=$1 code=$2 result=failure
  if [[ $code == 0 ]]; then result=success; fi
  if [[ $task == restore && ${restore_difference:-0} == 1 ]]; then result=difference; fi
  # 同目录原子替换。状态写入失败不得改变原任务的退出码。
  (
    mkdir -p "$OPS_STATUS_DIR" && chmod 755 "$OPS_STATUS_DIR" || exit 1
    tmp=$(mktemp "$OPS_STATUS_DIR/.result.XXXXXXXX") || exit 1
    trap 'rm -f "$tmp"' EXIT
    printf '%s %s\n' "$result" "$(date -u +%FT%TZ)" >"$tmp" &&
      chmod 644 "$tmp" && mv -f "$tmp" "$OPS_STATUS_DIR/$task"
  ) || echo "未能更新运维状态 $task" >&2
}
