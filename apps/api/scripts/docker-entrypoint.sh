#!/bin/sh
set -e

# 容器内工作目录为 /app/apps/api
#
# 用法：
#   ./docker-entrypoint.sh            # 启动应用（启动前先执行迁移）
#   ./docker-entrypoint.sh migrate    # 仅执行迁移后退出，供手工运维调用
#
# 生产 compose 默认 RUN_MIGRATIONS=true：单实例部署，启动时自动迁移，
# 迁移失败进程即退出，容器保持 unhealthy。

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
