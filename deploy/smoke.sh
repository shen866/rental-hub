#!/usr/bin/env bash
set -euo pipefail
base=${1%/}
public_prefix=${2:-/}
public_prefix=${public_prefix%/}
get() { curl -fsS --max-time 10 --retry 4 --retry-delay 1 --retry-connrefused "$1"; }
for prefix in '' /mobile; do
  page=$(get "$base$prefix/")
  asset=$(sed -nE 's@.*<script[^>]*src="([^"]+\.js)"[^>]*>.*@\1@p' <<< "$page" | head -1)
  [[ "$asset" == "$public_prefix$prefix"/assets/*.js ]] || { echo "前端资源路径异常 $prefix/" >&2; exit 1; }
  get "$base${asset#"$public_prefix"}" >/dev/null
done
body=$(get "$base/api/health/ready")
[[ "$body" == *'"status":"ok"'* ]]
echo '桌面端、移动端资源及 API 数据库就绪检查通过'
