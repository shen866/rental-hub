#!/usr/bin/env bash
# 在 Jenkins 主机用普通用户执行，模拟外部依赖，不触发发布或备份。
set -euo pipefail
job=${1:-/usr/local/bin/rental-hub-job}
[[ -x "$job" ]]
sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT
export PATH="$sandbox:$PATH" ALERT_FILE="$sandbox/alerts"
cat > "$sandbox/mock" <<'EOF'
#!/bin/bash
case "${0##*/}" in
  curl) echo 200 ;;
  ssh) [[ $* == *' check' && ${fault:-} != remote ]] ;;
  logger) echo "$*" >> "$ALERT_FILE" ;;
  df) printf 'header\na b c d %s%% /var\n' "${usage:-40}" ;;
  systemctl)
    if [[ $1 == show ]]; then
      if [[ ${fault:-} == pull ]]; then echo failed; else echo success; fi
    fi ;;
  stat) echo $(( $(date +%s) - ${age_seconds:-0} )) ;;
  *) exit 2 ;;
esac
EOF
chmod 700 "$sandbox/mock"
for cmd in curl ssh logger df systemctl stat; do
  ln -s mock "$sandbox/$cmd"
done

verify_monitor() {
  : > "$ALERT_FILE"
  local result=0
  "$job" monitor > "$sandbox/output" || result=$?
  if [[ $1 == healthy ]]; then
    [[ $result == 0 && ! -s $ALERT_FILE ]]
  else
    [[ $result != 0 ]]
    grep -q 'rental-hub-monitor.*ALERT:' "$ALERT_FILE"
    [[ $(wc -l < "$ALERT_FILE") == 1 ]]
  fi
}

usage=84 age_seconds=93500 verify_monitor healthy
fault=remote verify_monitor failure
fault=pull verify_monitor failure
usage=85 verify_monitor failure
age_seconds=93600 verify_monitor failure
verify_monitor healthy
echo 'Jenkins 监控告警及恢复验证通过'
