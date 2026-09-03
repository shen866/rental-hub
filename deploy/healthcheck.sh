#!/usr/bin/env bash
# 服务探活：轮询指定 URL 直到返回成功或超时
#
# 用法：
#   ./deploy/healthcheck.sh [URL]
#
# 默认探测 API 就绪探针（/api/health/ready）。
# 就绪探针会检查数据库连通性，能反映新版本是否真正可用。

set -euo pipefail

source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/common.sh"

URL="${1:-${HEALTH_URL:-http://127.0.0.1:${API_PORT:-3006}/api/health/ready}}"

main() {
  local elapsed=0
  log "探活目标：$URL（超时 ${HEALTH_TIMEOUT}s）"

  while [ "$elapsed" -lt "$HEALTH_TIMEOUT" ]; do
    if curl -fsS --max-time 5 "$URL" >/dev/null 2>&1; then
      log "服务已就绪（耗时 ${elapsed}s）"
      exit 0
    fi
    sleep "$HEALTH_INTERVAL"
    elapsed=$((elapsed + HEALTH_INTERVAL))
  done

  log "ERROR: 服务在 ${HEALTH_TIMEOUT}s 内未就绪"
  exit 1
}

main "$@"
