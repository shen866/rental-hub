#!/bin/sh
# 部署后冒烟：验证 Web 静态页、API 路由与数据库就绪探针。
# 用法：./deploy/smoke.sh http://127.0.0.1:5178
set -eu

BASE_URL="${1:?usage: smoke.sh <base-url>}"
BASE_URL="${BASE_URL%/}"

check_http() {
  name="$1"
  url="$2"
  if ! curl -fsS --max-time 10 --retry 8 --retry-delay 2 --retry-connrefused \
    -o /dev/null "$url"; then
    echo "✗ smoke 失败：${name}（${url}）"
    exit 1
  fi
  echo "✓ $name"
}

check_http "web 首页" "$BASE_URL/"
check_http "api 就绪探针" "$BASE_URL/api/health/ready"

# 就绪探针必须返回 status=ok，而不仅是 HTTP 200
body="$(curl -fsS --max-time 10 "$BASE_URL/api/health/ready")"
case "$body" in
  *'"status":"ok"'*) echo "✓ readiness status=ok" ;;
  *)
    echo "✗ readiness 返回异常：$body"
    exit 1
    ;;
esac
