#!/bin/sh
set -e

# 容器内工作目录为 /app
#
# 用法：
#   ./docker-entrypoint.sh            # 启动应用（默认不执行迁移）
#   ./docker-entrypoint.sh migrate    # 仅执行迁移后退出，供部署脚本调用
#
# 迁移与应用启动解耦：部署脚本先执行 migrate，成功后再切换 api 容器。
# 仅当显式设置 RUN_MIGRATIONS=true 时才会在启动前迁移（不推荐，仅用于特殊场景）。

RUN_MIGRATIONS="${RUN_MIGRATIONS:-false}"

run_migrations() {
  echo "[api] Running database migrations..."
  ./node_modules/.bin/typeorm migration:run -d dist/database/data-source.js
}

if [ "$1" = "migrate" ]; then
  run_migrations
  echo "[api] Migrations completed."
  exit 0
fi

if [ "$RUN_MIGRATIONS" = "true" ]; then
  run_migrations
else
  echo "[api] Skipping migrations (one-shot migrate step is handled by deploy.sh)."
fi

echo "[api] Starting NestJS application..."
exec node dist/main
