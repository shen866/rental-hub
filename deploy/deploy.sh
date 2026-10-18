#!/usr/bin/env bash
#
# 幂等部署脚本：备份 -> 一次性迁移 -> 切换镜像 -> 健康门禁 -> 失败自动回滚。
#
# 用法（在服务器仓库根目录执行）：
#   ./deploy/deploy.sh --env production --tag sha-abc1234
#   ./deploy/deploy.sh --env staging --tag sha-abc1234
#   ./deploy/deploy.sh --env production --rollback
#
# 环境变量：
#   ENV_FILE           覆盖默认 env 文件（默认 production 用 .env，staging 用 .env.staging）
#   IMAGE_PREFIX       镜像前缀，默认 rental-hub（服务器本地构建）
#   COMPOSE_PROJECT_NAME  默认 production=rental-hub，staging=rental-hub-staging
#   BACKUP_DIR         预发布备份目录，默认 /opt/rental-hub-backups
#   AGE_RECIPIENT      设置后用 age 加密备份
#   REGISTRY_TOKEN     设置后部署前登录 registry（REGISTRY_USER 默认 x）
#
# 约定：
#   - 迁移只做 expand（加表/加可空列）；破坏性变更拆到下一次发布，保证旧镜像可回滚
#   - 当前/上一个版本记录在 deploy/.state/，不进入 git
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="$ROOT_DIR/deploy/.state"
mkdir -p "$STATE_DIR"

DEPLOY_ENV="${DEPLOY_ENV:-production}"
IMAGE_TAG="${IMAGE_TAG:-}"
DO_ROLLBACK=false
SKIP_BACKUP=false
SKIP_PULL=true

usage() {
  cat <<'EOF'
幂等部署脚本：备份 -> 一次性迁移 -> 切换镜像 -> 健康门禁 -> 失败自动回滚。

用法（在服务器仓库根目录执行）：
  ./deploy/deploy.sh --env production --tag sha-abc1234
  ./deploy/deploy.sh --env staging --tag sha-abc1234
  ./deploy/deploy.sh --env production --rollback

环境变量：
  ENV_FILE              覆盖默认 env 文件（production=.env，staging=.env.staging）
  IMAGE_PREFIX          镜像前缀，默认 rental-hub（本地构建）
  COMPOSE_PROJECT_NAME  默认 production=rental-hub，staging=rental-hub-staging
  BACKUP_DIR            预发布备份目录，默认 /opt/rental-hub-backups
  AGE_RECIPIENT         设置后用 age 加密备份
  REGISTRY_TOKEN        设置后部署前登录 registry（REGISTRY_USER 默认 x）
  SOPS_AGE_KEY_FILE     SOPS 私钥路径，默认 /etc/rental-hub/age.key

参数：
  --skip-backup         跳过预发布备份（仅应急）
  --pull                从 registry 拉取镜像（默认使用服务器本地镜像）
  --skip-pull           兼容旧参数，保持默认本地镜像行为
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --env)
      DEPLOY_ENV="${2:?--env 需要值（staging|production）}"
      shift 2
      ;;
    --tag)
      IMAGE_TAG="${2:?--tag 需要值（如 sha-abc1234）}"
      shift 2
      ;;
    --rollback)
      DO_ROLLBACK=true
      shift
      ;;
    --skip-backup)
      SKIP_BACKUP=true
      shift
      ;;
    --pull)
      SKIP_PULL=false
      shift
      ;;
    --skip-pull)
      SKIP_PULL=true
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "未知参数：$1"
      usage
      exit 1
      ;;
  esac
done

case "$DEPLOY_ENV" in
  staging | production) ;;
  *)
    echo "✗ --env 只支持 staging / production"
    exit 1
    ;;
esac

if [ "$DO_ROLLBACK" = false ] && [ -z "$IMAGE_TAG" ]; then
  echo "✗ 非回滚模式必须指定 --tag"
  exit 1
fi

for cmd in docker curl; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "✗ 缺少命令：$cmd"
    exit 1
  }
done
docker compose version >/dev/null 2>&1 || {
  echo "✗ 缺少 docker compose 插件"
  exit 1
}

# ---------------------------------------------------------------- 串行化部署
# Linux 用 flock；macOS 没有 flock 时退化为原子 mkdir 锁（仅本地验证需要）。
if command -v flock >/dev/null 2>&1; then
  exec 9>"$STATE_DIR/deploy.lock"
  if ! flock -n 9; then
    echo "✗ 已有部署在执行（$STATE_DIR/deploy.lock）"
    exit 1
  fi
else
  LOCK_DIR="$STATE_DIR/deploy.lock.d"
  if ! mkdir "$LOCK_DIR" 2>/dev/null; then
    echo "✗ 已有部署在执行（${LOCK_DIR}）"
    exit 1
  fi
  trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT
fi

# ---------------------------------------------------------------- 环境变量
REQUESTED_TAG="$IMAGE_TAG"

if [ -z "${ENV_FILE:-}" ]; then
  if [ "$DEPLOY_ENV" = production ]; then
    ENV_FILE="$ROOT_DIR/.env"
  else
    ENV_FILE="$ROOT_DIR/.env.$DEPLOY_ENV"
  fi
fi

# 优先使用 SOPS 加密环境文件；解密结果只落在 .state（0600），不覆盖服务器上的明文配置
# 命名约定：production -> env/prod.enc.env，staging -> env/staging.enc.env
SOPS_ENV_NAME="$DEPLOY_ENV"
if [ "$DEPLOY_ENV" = production ]; then
  SOPS_ENV_NAME=prod
fi
ENC_FILE="$ROOT_DIR/env/$SOPS_ENV_NAME.enc.env"
if [ -f "$ENC_FILE" ]; then
  command -v sops >/dev/null 2>&1 || {
    echo "✗ 发现 $ENC_FILE 但未安装 sops"
    exit 1
  }
  # SSH 非交互 shell 通常拿不到 ~/.bashrc 里的 export，这里给一个固定默认值
  if [ -z "${SOPS_AGE_KEY_FILE:-}" ] && [ -f /etc/rental-hub/age.key ]; then
    export SOPS_AGE_KEY_FILE=/etc/rental-hub/age.key
  fi
  ENV_FILE="$STATE_DIR/$DEPLOY_ENV.env"
  (umask 077; sops --decrypt --input-type dotenv --output-type dotenv "$ENC_FILE" >"$ENV_FILE")
  echo "→ 已解密 SOPS 环境文件：env/$SOPS_ENV_NAME.enc.env"
fi

if [ ! -f "$ENV_FILE" ]; then
  echo "✗ 找不到环境文件：$ENV_FILE"
  echo "  请参考 .env.example 创建，或使用 env/$SOPS_ENV_NAME.enc.env + SOPS"
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

IMAGE_TAG="${REQUESTED_TAG:-${IMAGE_TAG:-}}"
IMAGE_PREFIX="${IMAGE_PREFIX:-rental-hub}"
WEB_HTTP_PORT="${WEB_HTTP_PORT:-5178}"
BACKUP_DIR="${BACKUP_DIR:-/opt/rental-hub-backups}"

if [ -z "${COMPOSE_PROJECT_NAME:-}" ]; then
  if [ "$DEPLOY_ENV" = production ]; then
    COMPOSE_PROJECT_NAME=rental-hub
  else
    COMPOSE_PROJECT_NAME="rental-hub-$DEPLOY_ENV"
  fi
fi
export IMAGE_PREFIX WEB_HTTP_PORT BACKUP_DIR IMAGE_TAG COMPOSE_PROJECT_NAME

compose() {
  docker compose \
    --env-file "$ENV_FILE" \
    -p "$COMPOSE_PROJECT_NAME" \
    -f "$ROOT_DIR/docker-compose.yml" \
    "$@"
}

# ---------------------------------------------------------------- 步骤
login_registry() {
  if [ "$SKIP_PULL" = true ]; then
    return 0
  fi
  if [ -n "${REGISTRY_TOKEN:-}" ]; then
    local registry="${REGISTRY_HOST:-${IMAGE_PREFIX%%/*}}"
    echo "→ 登录镜像仓库 $registry"
    echo "$REGISTRY_TOKEN" |
      docker login "$registry" -u "${REGISTRY_USER:-x}" --password-stdin >/dev/null
  fi
}

ensure_postgres() {
  echo "→ 启动 postgres 并等待健康"
  compose up -d --wait --wait-timeout 120 postgres
}

backup_database() {
  if [ "$SKIP_BACKUP" = true ]; then
    echo "→ 跳过预发布备份（--skip-backup）"
    return 0
  fi

  if [ -z "$(compose ps -q postgres 2>/dev/null || true)" ]; then
    echo "→ postgres 尚未运行，跳过预发布备份（首次部署）"
    return 0
  fi

  mkdir -p "$BACKUP_DIR"
  local stamp dump
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  dump="$BACKUP_DIR/pre-deploy-$stamp.dump"

  echo "→ 备份数据库到 $dump"
  if ! compose exec -T postgres pg_dump \
    -U "${DB_USER:-postgres}" \
    -d "${DB_NAME:-rental_hub}" \
    -Fc >"$dump"; then
    rm -f "$dump"
    echo "✗ 数据库备份失败，中止发布"
    return 1
  fi
  chmod 600 "$dump"

  if [ -n "${AGE_RECIPIENT:-}" ]; then
    command -v age >/dev/null 2>&1 || {
      echo "✗ 配置了 AGE_RECIPIENT 但未安装 age，拒绝生成明文备份"
      return 1
    }
    age -r "$AGE_RECIPIENT" -o "$dump.age" "$dump"
    rm -f "$dump"
    dump="$dump.age"
    chmod 600 "$dump"
  fi

  # 只清理本脚本产生的预发布备份，保留最近 7 天
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'pre-deploy-*.dump*' -mtime +7 -delete || true
  echo "→ 备份完成：$dump"
}

run_migrations() {
  echo "→ 执行一次性数据库迁移"
  compose run --rm --no-deps api migrate
}

pull_images() {
  if [ "$SKIP_PULL" = true ]; then
    echo "→ 使用服务器本地镜像 $IMAGE_PREFIX/{api,web}:$IMAGE_TAG"
    return 0
  fi
  echo "→ 拉取镜像 $IMAGE_PREFIX/{api,web}:$IMAGE_TAG"
  compose pull api web
}

verify_local_images() {
  if [ "$SKIP_PULL" = false ]; then
    return 0
  fi
  local service
  for service in api web; do
    if ! docker image inspect "$IMAGE_PREFIX/$service:$IMAGE_TAG" >/dev/null 2>&1; then
      echo "✗ 本地镜像不存在：$IMAGE_PREFIX/$service:$IMAGE_TAG"
      echo "  请先执行 ./deploy/build.sh 构建，或使用 --pull 从 registry 拉取"
      return 1
    fi
  done
}

switch_to() {
  local tag="$1"
  export IMAGE_TAG="$tag"

  echo "→ 切换 api"
  compose up -d --no-deps --wait --wait-timeout 180 api || return 1

  echo "→ 切换 web"
  compose up -d --no-deps --wait --wait-timeout 120 web || return 1
}

smoke() {
  "$ROOT_DIR/deploy/smoke.sh" "http://127.0.0.1:${WEB_HTTP_PORT}"
}

write_state() {
  local previous="$1" current="$2"
  if [ -n "$previous" ]; then
    echo "$previous" >"$STATE_DIR/previous"
  fi
  echo "$current" >"$STATE_DIR/current"
  {
    echo "env=$DEPLOY_ENV"
    echo "tag=$current"
    echo "previous=$previous"
    echo "at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  } >"$STATE_DIR/last-deploy"
}

rollback_to() {
  local target="$1"
  export IMAGE_TAG="$target"
  echo "↩ 回滚到 $target"
  if ! verify_local_images; then
    return 1
  fi
  if switch_to "$target" && smoke; then
    echo "✓ 回滚完成"
    return 0
  fi
  echo "✗ 回滚失败，需要人工介入（检查 $ENV_FILE 与容器日志）"
  return 1
}

# ---------------------------------------------------------------- 主流程
CURRENT="$(cat "$STATE_DIR/current" 2>/dev/null || true)"

if [ "$DO_ROLLBACK" = true ]; then
  PREVIOUS="$(cat "$STATE_DIR/previous" 2>/dev/null || true)"
  if [ -z "$PREVIOUS" ]; then
    echo "✗ 没有可回滚的上一版本（$STATE_DIR/previous 为空）"
    exit 1
  fi
  # compose 文件要求 IMAGE_TAG 必填；回滚时先指向目标版本，后续 switch_to 会再次赋值
  export IMAGE_TAG="$PREVIOUS"
  login_registry
  ensure_postgres
  rollback_to "$PREVIOUS"
  write_state "$CURRENT" "$PREVIOUS"
  exit 0
fi

echo "==== 部署 $DEPLOY_ENV: $IMAGE_TAG ===="
login_registry
pull_images
verify_local_images
ensure_postgres
backup_database
run_migrations

if switch_to "$IMAGE_TAG" && smoke; then
  write_state "$CURRENT" "$IMAGE_TAG"
  echo "✓ 部署成功：${IMAGE_TAG}（上一版本：${CURRENT:-无}）"
  exit 0
fi

echo "✗ 新版本健康检查失败"
if [ -z "$CURRENT" ]; then
  echo "✗ 首次部署失败，没有可回滚版本"
  exit 1
fi

if rollback_to "$CURRENT"; then
  # 回滚后 current 仍是旧版本，previous 保持不变
  echo "✗ 已回滚到 ${CURRENT}，本次发布失败"
  exit 1
fi

exit 1
