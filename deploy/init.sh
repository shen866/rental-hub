#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/common.sh"
if [[ -e "$env_file" ]]; then
  echo "使用已有配置 $env_file"
  exit 0
fi
tmp=$(mktemp "$install_dir/.env.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
for key in DB_PASSWORD APARTMENT_PASSWORD JWT_SECRET SETUP_TOKEN; do
  value=$(openssl rand -hex 32)
  printf '%s=%s\n' "$key" "$value" >> "$tmp"
done
printf 'COMPOSE_PROJECT_NAME=%s\nWEB_BIND=%s\nWEB_HTTP_PORT=%s\n' \
  "${COMPOSE_PROJECT_NAME:-rental-hub}" "${WEB_BIND:-127.0.0.1}" "${WEB_HTTP_PORT:-5178}" >> "$tmp"
ln "$tmp" "$env_file"
echo "已生成 ${env_file}（首次初始化需要其中的 SETUP_TOKEN）"
