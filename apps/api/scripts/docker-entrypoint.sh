#!/bin/sh
set -e

# 容器内工作目录为 /app/apps/api
#
# 用法：
#   ./docker-entrypoint.sh            # 启动应用（是否先迁移由 RUN_MIGRATIONS 决定，默认 true）
#   ./docker-entrypoint.sh migrate    # 仅执行迁移后退出，供部署流水线单独调用
#
# CI/CD 场景由 deploy.sh 先跑一次 migrate 服务，再启动应用容器，
# 并把应用容器的 RUN_MIGRATIONS 设为 false，避免多个副本重复迁移。

RUN_MIGRATIONS="${RUN_MIGRATIONS:-true}"

run_migrations() {
  echo "[api] Running database migrations..."
  npx typeorm migration:run -d dist/database/data-source.js
}

# 仅迁移模式：失败即以非零码退出，阻断发布流程
if [ "$1" = "migrate" ]; then
  run_migrations
  echo "[api] Migrations completed."
  exit 0
fi

if [ "$RUN_MIGRATIONS" = "true" ]; then
  run_migrations
else
  echo "[api] Skipping migrations (RUN_MIGRATIONS=false)."
fi

echo "[api] Starting NestJS application..."
exec node dist/main
