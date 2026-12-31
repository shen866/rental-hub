#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/common.sh"
partial=
trap 'record_operation backup "$?"; if [[ -n "$partial" ]]; then rm -f "$partial"; fi' EXIT
BACKUP_RETAIN_DAYS=${BACKUP_RETAIN_DAYS:-30}
[[ "$BACKUP_RETAIN_DAYS" =~ ^[0-9]+$ ]] || {
  echo "BACKUP_RETAIN_DAYS 必须为非负整数" >&2
  exit 2
}
mkdir -p "$backup_dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
dump="$backup_dir/backup-$stamp-$$.dump"

# Stream encrypted dumps directly to a private temporary file.
partial=$(mktemp "$backup_dir/.partial.XXXXXXXX")
dump_database() {
  compose_at "$release" exec -T postgres sh -ec 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc'
}
if [[ -n "${AGE_RECIPIENT:-}" ]]; then
  dump="$dump.age"
  dump_database | age -r "$AGE_RECIPIENT" > "$partial"
else
  dump_database > "$partial"
fi
mv "$partial" "$dump"
if [ -n "${RCLONE_REMOTE:-}" ]; then
  command -v rclone >/dev/null 2>&1 || {
    echo "✗ 配置了 RCLONE_REMOTE 但未安装 rclone"
    exit 1
  }
  rclone copy "$dump" "$RCLONE_REMOTE" --immutable
fi

# 只轮换本脚本生成的归档，保留同目录中的人工副本、校验和与备注。
find "$backup_dir" -maxdepth 1 -type f -mtime +"$BACKUP_RETAIN_DAYS" \
  \( -name 'backup-*.dump' -o -name 'backup-*.dump.age' \) -print0 |
  while IFS= read -r -d '' file; do
    if [[ ${file##*/} =~ ^backup-[0-9]{8}T[0-9]{6}Z-[0-9]+\.dump(\.age)?$ ]]; then
      rm -- "$file"
    fi
  done

echo "✓ 备份完成：$dump"
