#!/usr/bin/env bash
set -euo pipefail
umask 077
export GIT_SSH_COMMAND="ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -i $HOME/.ssh/gitee"
ref=$(timeout 30 git ls-remote --exit-code git@gitee.com:shen0000/rental-hub.git refs/heads/main)
revision=${ref%%[[:space:]]*}
[[ $revision =~ ^[0-9a-f]{40}$ ]]

# 记录已处理的提交，手工回滚后不自动重发同一版本。
stamp=$HOME/.rental-hub-auto-revision
if [[ -f $stamp && $(cat "$stamp") == "$revision" ]]; then exit 0; fi
if ! /usr/local/bin/rental-hub-ci "$revision"; then
  echo "等待 GitHub main 与镜像一致且 CI 通过"
  exit 0
fi

# 发布器持有备份共用锁，并在构建后再次核对两个远端与 CI。
SSH_ORIGINAL_COMMAND="deploy $revision" /usr/local/bin/rental-hub-release
printf '%s\n' "$revision" > "$stamp.tmp"
mv "$stamp.tmp" "$stamp"
