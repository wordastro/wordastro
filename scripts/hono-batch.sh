#!/bin/sh
# Runs packages/api/tests/batch/*.jsonl API acceptance tests through the Hono CLI without a server (docs/16 §5.3).
# Every file runs in two modes: local Cloudflare bindings (wrangler.jsonc: D1/R2/KV) and --no-bindings
# (node profile: SQLite + disk). Both must report `failed: 0`.
#   sh scripts/hono-batch.sh                    all files, both modes
#   sh scripts/hono-batch.sh no-bindings        Cloudflare-free mode only (no wrangler needed)
#   sh scripts/hono-batch.sh both tests/batch/health.jsonl
# HONO overrides the CLI command (default: bun x hono; @hono/cli must be installed in packages/api).
set -eu

API_DIR="$(cd "$(dirname "$0")/../packages/api" && pwd)"
MODE="${1:-both}"
[ $# -gt 0 ] && shift
HONO="${HONO:-bun x hono}"

case "$MODE" in
  both) FLAGS="bindings no-bindings" ;;
  bindings | no-bindings) FLAGS="$MODE" ;;
  *) echo "mode: both | bindings | no-bindings (got: $MODE)" >&2; exit 2 ;;
esac

if [ ! -f "$API_DIR/src/index.ts" ]; then
  echo "packages/api/src/index.ts is missing: the Hono app arrives in Phase 0 (docs/16 §5.1)." >&2
  exit 1
fi

cd "$API_DIR"
[ $# -eq 0 ] && set -- tests/batch/*.jsonl

status=0
for file in "$@"; do
  for flag in $FLAGS; do
    extra=""
    [ "$flag" = "no-bindings" ] && extra="--no-bindings"
    # The exit code alone is not enough: unless the summary reports `failed: 0`, the step failed.
    if out="$($HONO batch "$file" --compact $extra 2>/dev/null)" &&
      printf '%s' "$out" | grep -Eq '"failed"[[:space:]]*:[[:space:]]*0([^0-9]|$)'; then
      echo "ok    $file [$flag]"
    else
      echo "FAIL  $file [$flag]"
      printf '%s\n' "$out"
      status=1
    fi
  done
done
exit $status
