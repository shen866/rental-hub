#!/usr/bin/env bash
#
# 发布服务器本地已构建的镜像：读取 build.sh 写入的 tag，执行 deploy.sh。
#
# 用法：
#   ./deploy/release.sh --env staging
#   ./deploy/release.sh --env production
#   ./deploy/release.sh --env production --tag sha-abc1234
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="$ROOT_DIR/deploy/.state"

DEPLOY_ENV="${DEPLOY_ENV:-production}"
TAG="${IMAGE_TAG:-}"

while [ $# -gt 0 ]; do
  case "$1" in
    --env)
      DEPLOY_ENV="${2:?--env 需要值（staging|production）}"
      shift 2
      ;;
    --tag)
      TAG="${2:?--tag 需要值}"
      shift 2
      ;;
    -h | --help)
      sed -n '3,9p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "未知参数：$1"
      exit 1
      ;;
  esac
done

if [ -z "$TAG" ]; then
  TAG="$(cat "$STATE_DIR/built-tag" 2>/dev/null || true)"
fi
if [ -z "$TAG" ]; then
  echo "✗ 没有可发布的镜像 tag，请先执行 ./deploy/build.sh"
  exit 1
fi

IMAGE_PREFIX="${IMAGE_PREFIX:-$(cat "$STATE_DIR/built-prefix" 2>/dev/null || echo rental-hub)}"

exec env IMAGE_PREFIX="$IMAGE_PREFIX" \
  "$ROOT_DIR/deploy/deploy.sh" --env "$DEPLOY_ENV" --tag "$TAG"
