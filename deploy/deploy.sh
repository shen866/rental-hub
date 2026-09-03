#!/usr/bin/env bash
# 生产发布：备份 -> 拉镜像 -> 迁移 -> 更新容器 -> 探活 -> 失败自动回滚
#
# 用法：
#   ./deploy/deploy.sh <image-tag> [git-sha]
#
# 示例：
#   ./deploy/deploy.sh sha-1a2b3c4 1a2b3c4d...
#   SKIP_BACKUP=true ./deploy/deploy.sh sha-1a2b3c4   # 跳过发布前备份（不推荐）
#
# 迁移与应用启动分离：迁移以一次性容器先执行，失败即中止发布，
# 不会出现「新版本跑在旧 schema 上」的中间态。

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/common.sh"

main() {
  require_ready

  local tag="${1:-}"
  local sha="${2:-}"
  [ -n "$tag" ] || die "用法：$0 <image-tag> [git-sha]"

  export IMAGE_TAG="$tag"
  export GIT_SHA="${sha:-$tag}"
  export APP_VERSION="${APP_VERSION:-$tag}"

  local prev_sha
  prev_sha="$(read_current_sha)"
  log "准备发布：${prev_sha:-（首次部署）} -> $tag"

  if [ "${SKIP_BACKUP:-false}" = "true" ]; then
    log "==> [1/5] 跳过备份（SKIP_BACKUP=true）"
  else
    log "==> [1/5] 发布前备份数据库"
    "$SCRIPT_DIR/backup.sh" predeploy
  fi

  log "==> [2/5] 拉取镜像（tag=$tag）"
  dc pull api web migrate

  log "==> [3/5] 执行数据库迁移"
  if ! dc run --rm migrate; then
    log "迁移失败：应用容器保持旧版本，未造成中断"
    exit 1
  fi

  log "==> [4/5] 更新应用容器"
  dc up -d --no-deps api web

  log "==> [5/5] 探活"
  if ! "$SCRIPT_DIR/healthcheck.sh"; then
    log "新版本未就绪，触发自动回滚"
    if [ -n "$prev_sha" ]; then
      "$SCRIPT_DIR/rollback.sh" "$prev_sha" || log "自动回滚失败，请人工介入"
    else
      log "无可用历史版本（首次部署），请人工介入"
    fi
    exit 1
  fi

  write_current_sha "$tag"
  log "发布成功：$tag"
}

main "$@"
