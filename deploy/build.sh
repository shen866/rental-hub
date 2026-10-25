#!/usr/bin/env bash
#
# 服务器本地构建镜像：api / web 打到本机 Docker，不推 registry。
# 构建结果标签写入 deploy/.state/built-tag，供 release.sh 使用。
#
# 用法：
#   ./deploy/build.sh                 # Gitee Go 中自动使用 GITEE_COMMIT
#   ./deploy/build.sh --skip-git      # 本地验证当前工作区
#   ./deploy/build.sh --tag sha-abc1234
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# 读取根目录 .env（构建期变量，如子路径部署的 VITE_BASE_PATH）；与 deploy.sh 行为一致
if [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ROOT_DIR/.env"
  set +a
fi

SKIP_GIT=false
TAG=""
while [ $# -gt 0 ]; do
  case "$1" in
    --skip-git)
      SKIP_GIT=true
      shift
      ;;
    --tag)
      TAG="${2:?--tag 需要值}"
      shift 2
      ;;
    -h | --help)
      sed -n '3,11p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "未知参数：$1"
      exit 1
      ;;
  esac
done

command -v docker >/dev/null 2>&1 || {
  echo "✗ 缺少 docker"
  exit 1
}

if [ "$SKIP_GIT" = false ]; then
  git fetch --prune origin
  if [ -n "${GITEE_COMMIT:-}" ]; then
    git checkout --force "$GITEE_COMMIT"
  else
    git pull --ff-only
  fi
fi

if [ -z "$TAG" ]; then
  SHA="${GITEE_COMMIT:-$(git rev-parse HEAD)}"
  TAG="sha-$(printf '%s' "$SHA" | cut -c1-7)"
fi

IMAGE_PREFIX="${IMAGE_PREFIX:-rental-hub}"
mkdir -p "$ROOT_DIR/deploy/.state"

echo "→ 构建 api：$IMAGE_PREFIX/api:$TAG"
docker build -f apps/api/Dockerfile -t "$IMAGE_PREFIX/api:$TAG" .

echo "→ 构建 web：$IMAGE_PREFIX/web:$TAG（base=${VITE_BASE_PATH:-/}）"
docker build \
  --build-arg "VITE_BASE_PATH=${VITE_BASE_PATH:-/}" \
  -f apps/web/Dockerfile \
  -t "$IMAGE_PREFIX/web:$TAG" .

printf '%s\n' "$TAG" >"$ROOT_DIR/deploy/.state/built-tag"
printf '%s\n' "$IMAGE_PREFIX" >"$ROOT_DIR/deploy/.state/built-prefix"

echo "✓ 构建完成：$IMAGE_PREFIX/{api,web}:$TAG"
