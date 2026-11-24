# Sourced by scripts in an extracted release. Compose owns dotenv parsing.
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
