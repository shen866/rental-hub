#!/usr/bin/env bash
set -euo pipefail
base=${1%/}
public_prefix=${2:-/}
public_prefix=${public_prefix%/}
get() { curl -fsS --max-time 10 --retry 4 --retry-delay 1 --retry-connrefused "$1"; }
fail() { echo "$1" >&2; exit 1; }

# 外层代理已去掉部署前缀。检查 HTML 中的公开地址，再按容器内部地址读取资源。
check_entry() {
  local page=$1 path=$2 js css asset result
  js=$(sed -nE 's@.*<script[^>]*src="([^"]+\.js)"[^>]*>.*@\1@p' <<< "$page" | head -1)
  css=$(sed -nE 's@.*<link[^>]*href="([^"]+\.css)"[^>]*>.*@\1@p' <<< "$page" | head -1)
  [[ "$js" == "$public_prefix$path"/assets/*.js && "$css" == "$public_prefix$path"/assets/*.css ]] ||
    fail "前端资源路径异常 $path/"
  for asset in "$js" "$css"; do
    result=$(curl -fsS --max-time 15 -o /dev/null -w '%{http_code} %{content_type} %{size_download}' "$base${asset#"$public_prefix"}")
    case "$asset" in
      *.js) [[ "$result" =~ ^200\ (application|text)/javascript.*\ [1-9][0-9]*$ ]] || fail "JS 资源异常 $asset" ;;
      *.css) [[ "$result" =~ ^200\ text/css.*\ [1-9][0-9]*$ ]] || fail "CSS 资源异常 $asset" ;;
    esac
  done
  result=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' "$base$path/assets/missing-smoke.js")
  [[ "$result" == 404 ]] || fail "缺失资源未返回 404 $path/assets/"
}

client=$(get "$base/")
check_entry "$client" ''
admin=$(get "$base/admin/")
check_entry "$admin" /admin
redirect=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code} %{redirect_url}' "$base/admin")
[[ "$redirect" == "308 $base/admin/" ]] || fail '管理端入口重定向异常'
redirect=$(curl -sS --max-time 10 -o /dev/null -w '%{http_code} %{redirect_url}' "$base/admin?from=smoke")
[[ "$redirect" == "308 $base/admin/?from=smoke" ]] || fail '管理端入口丢失查询参数'
for path in /login /system/quota /profile/system; do
  [[ "$(get "$base$path")" == "$client" ]] || fail "经营端路由异常 $path"
done
for path in /admin/ops /admin/accounts/users /admin/services/ai/models /admin/audit; do
  [[ "$(get "$base$path")" == "$admin" ]] || fail "管理端路由异常 $path"
done
body=$(get "$base/api/health/ready")
[[ "$body" == *'"status":"ok"'* ]] || fail 'API 数据库未就绪'
echo '经营端、管理端入口和静态资源及 API 数据库就绪检查通过'
