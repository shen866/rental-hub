#!/usr/bin/env bash
# 数据库备份：发布前自动调用，也可手动执行
#
# 用法：
#   ./deploy/backup.sh [备份文件名前缀]
#
# 产物为 pg_dump 自定义格式压缩包，存放于 backups/，超出 MAX_BACKUPS 份自动清理。

set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

PREFIX="${1:-manual}"
TIMESTAMP="$(date '+%Y%m%d-%H%M%S')"
BACKUP_FILE="$BACKUP_DIR/${PREFIX}-${TIMESTAMP}.sql.gz"

prune_old_backups() {
  local keep=$MAX_BACKUPS
  # 按文件名倒序（时间戳递增）保留最近 keep 份，其余删除
  ls -1 "$BACKUP_DIR"/*.sql.gz 2>/dev/null | sort -r | tail -n +$((keep + 1)) | while read -r old; do
    log "清理过期备份：$(basename "$old")"
    rm -f "$old"
  done
}

main() {
  require_ready
  mkdir -p "$BACKUP_DIR"

  log "开始备份数据库 -> $BACKUP_FILE"
  # 通过 postgres 容器执行 pg_dump，避免宿主机安装客户端；
  # 容器内 pg_dump 以 postgres 用户运行，连接串走 unix socket 免密
  dc exec -T postgres pg_dump \
    -U "${DB_USER:-postgres}" \
    -d "${DB_NAME:-rental_hub}" \
    --no-owner --no-acl | gzip >"$BACKUP_FILE"

  log "备份完成：$(du -h "$BACKUP_FILE" | cut -f1)"
  prune_old_backups
}

main "$@"
