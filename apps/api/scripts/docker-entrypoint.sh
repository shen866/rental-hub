#!/bin/sh
set -e

# 容器内工作目录为 /app/apps/api
echo "[api] Running database migrations..."
npx typeorm migration:run -d dist/database/data-source.js

echo "[api] Starting NestJS application..."
exec node dist/main
