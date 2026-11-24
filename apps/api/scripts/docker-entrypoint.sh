#!/bin/sh
set -eu
case "${1:-serve}" in
  serve) exec node dist/main ;;
  migrate) exec ./node_modules/.bin/typeorm migration:run -d dist/database/data-source.js ;;
  *) echo 'Expected serve or migrate' >&2; exit 2 ;;
esac
