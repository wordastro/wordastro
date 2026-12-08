#!/bin/sh
# packages/api/tests/batch/*.jsonl API kabul testlerini Hono CLI ile, sunucu açmadan koşar (docs/16 §5.3).
# Her dosya iki modda: yerel Cloudflare binding'leriyle (wrangler.jsonc: D1/R2/KV) ve --no-bindings
# (node profili: SQLite + disk). İkisi de `failed: 0` olmalı.
#   sh scripts/hono-batch.sh                    tüm dosyalar, iki mod
#   sh scripts/hono-batch.sh no-bindings        yalnız Cloudflare'siz mod (wrangler gerekmez)
#   sh scripts/hono-batch.sh both tests/batch/health.jsonl
# HONO ile CLI komutu değiştirilebilir (varsayılan: bunx hono; @hono/cli packages/api'de kurulu olmalı).
set -eu

API_DIR="$(cd "$(dirname "$0")/../packages/api" && pwd)"
MODE="${1:-both}"
[ $# -gt 0 ] && shift
HONO="${HONO:-bunx hono}"

case "$MODE" in
  both) FLAGS="bindings no-bindings" ;;
  bindings | no-bindings) FLAGS="$MODE" ;;
  *) echo "mod: both | bindings | no-bindings (verilen: $MODE)" >&2; exit 2 ;;
esac

if [ ! -f "$API_DIR/src/index.ts" ]; then
  echo "packages/api/src/index.ts yok: Hono uygulaması Faz 0'da gelir (docs/16 §5.1)." >&2
  exit 1
fi

cd "$API_DIR"
[ $# -eq 0 ] && set -- tests/batch/*.jsonl

status=0
for file in "$@"; do
  for flag in $FLAGS; do
    extra=""
    [ "$flag" = "no-bindings" ] && extra="--no-bindings"
    # Çıkış kodu tek başına yetmez: özet `failed: 0` değilse adım başarısız sayılır.
    if out="$($HONO batch "$file" --compact $extra 2>/dev/null)" &&
      printf '%s' "$out" | grep -Eq '"failed"[[:space:]]*:[[:space:]]*0([^0-9]|$)'; then
      echo "ok    $file [$flag]"
    else
      echo "KALDI $file [$flag]"
      printf '%s\n' "$out"
      status=1
    fi
  done
done
exit $status
