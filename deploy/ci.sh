#!/usr/bin/env bash
#
# 服务器侧质量门禁：更新代码 -> 安装依赖 -> lint / 类型 / 单测。
# 由 Gitee Go PR 流水线和 release 流水线的 verify 阶段调用。
#
# 用法：
#   ./deploy/ci.sh                # Gitee Go 中自动使用 GITEE_COMMIT
#   ./deploy/ci.sh --skip-git     # 本地验证当前工作区，不 fetch/checkout
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# Gitee Go Agent 可能使用非登录 shell；补上 mise / 用户级安装的 PATH
export PATH="$HOME/.local/bin:$HOME/.local/share/mise/shims:$PATH"

SKIP_GIT=false
for arg in "$@"; do
  case "$arg" in
    --skip-git) SKIP_GIT=true ;;
    -h | --help)
      sed -n '3,10p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "未知参数：$arg"
      exit 1
      ;;
  esac
done

for cmd in pnpm git; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "✗ 缺少命令：$cmd（服务器需要 Node 22 + pnpm）"
    exit 1
  }
done

WORKTREE_DIR=""
cleanup_worktree() {
  status=$?
  trap - EXIT
  if [ -n "$WORKTREE_DIR" ]; then
    git -C "$ROOT_DIR" worktree remove --force "$WORKTREE_DIR" || true
  fi
  exit "$status"
}

if [ "$SKIP_GIT" = false ]; then
  echo "→ 创建干净 worktree"
  git fetch --prune origin
  # PR 构建用源分支 commit；push/tag 用 GITEE_COMMIT
  REQUESTED_SHA="${GITEE_SOURCE_COMMIT:-${GITEE_COMMIT:-}}"
  if [ -n "$REQUESTED_SHA" ]; then
    git fetch origin "$REQUESTED_SHA" 2>/dev/null || true
    SHA="$(git rev-parse --verify "${REQUESTED_SHA}^{commit}")"
  else
    git pull --ff-only
    SHA="$(git rev-parse HEAD)"
  fi
  WORKTREE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/rental-hub-ci.XXXXXXXX")"
  trap cleanup_worktree EXIT
  git worktree add --detach "$WORKTREE_DIR" "$SHA"
  cd "$WORKTREE_DIR"
else
  SHA="$(git rev-parse HEAD)"
fi

echo "→ 代码版本：$SHA"

echo "→ 安装依赖"
pnpm install --frozen-lockfile

echo "→ 校验 OpenAPI 与 API 客户端契约（generated 在干净 worktree 现场生成）"
# 契约导出会初始化 AppModule；干净 worktree 没有本地 .env，使用非生产占位配置。
NODE_ENV=development \
  JWT_SECRET=openapi-generation-only \
  DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rental_hub \
  pnpm codegen:check

if [ ! -d packages/api-client/src/generated/models ]; then
  echo "✗ API 客户端生成失败：packages/api-client/src/generated/models 不存在"
  exit 1
fi

echo "→ 静态检查"
pnpm lint:ci
pnpm test:architecture
pnpm format:check
pnpm typecheck

echo "→ 单元测试"
pnpm test

echo "✓ 质量门禁通过"
