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

if [ "$SKIP_GIT" = false ]; then
  echo "→ 更新代码"
  git fetch --prune origin
  # PR 构建用源分支 commit；push/tag 用 GITEE_COMMIT
  SHA="${GITEE_SOURCE_COMMIT:-${GITEE_COMMIT:-}}"
  if [ -n "$SHA" ]; then
    git fetch origin "$SHA" 2>/dev/null || true
    git checkout --force "$SHA"
  else
    git pull --ff-only
  fi
fi

echo "→ 代码版本：$(git rev-parse --short HEAD)"

echo "→ 安装依赖"
pnpm install --frozen-lockfile

echo "→ 生成 API 客户端（generated 不入库，服务器需要现场生成）"
pnpm --filter @rental-hub/api-client codegen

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
