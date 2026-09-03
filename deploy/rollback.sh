#!/usr/bin/env bash
# 版本回滚：将应用容器切回指定镜像 tag
#
# 用法：
#   ./deploy/rollback.sh <image-tag>
#   ./deploy/rollback.sh previous    # 回滚到上一次成功发布的版本
#
# 重要：仅回滚应用镜像，数据库 schema 不会自动回退。
# 若本次发布包含破坏性 schema 变更（删表/删列/改类型），
# 必须先从 backups/ 恢复数据再回滚镜像，详见 deploy/README.md。

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

main() {
  require_ready

  local target="${1:-}"
  [ -n "$target" ] || die "用法：$0 <image-tag|previous>"

  local tag="$target"
  if [ "$target" = "previous" ]; then
    tag="$(read_current_sha)"
    [ -n "$tag" ] || die "无历史版本记录，无法回滚"
  fi

  log "开始回滚到：$tag"
  log "提示：数据库 schema 不会自动回退，含破坏性变更时需先恢复数据"

  export IMAGE_TAG="$tag"
  dc pull api web || log "镜像拉取失败，回退使用本地缓存"

  dc up -d --no-deps api web

  "$SCRIPT_DIR/healthcheck.sh"

  write_current_sha "$tag"
  log "回滚完成：$tag"
}

main "$@"
