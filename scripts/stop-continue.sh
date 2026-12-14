#!/bin/sh
# Stop hook: keeps the session working through the roadmap until the deadline, without asking
# the user. Enable it with `.orkestra/oto-devam` and a unix deadline in
# `.orkestra/oto-devam-bitis`; create `.orkestra/DUR` (or let the deadline pass) to stop.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
cat >/dev/null
[ -f .orkestra/DUR ] && exit 0
[ -f .orkestra/oto-devam ] || exit 0
now=$(date +%s)
end=$(cat .orkestra/oto-devam-bitis 2>/dev/null || echo 0)
if [ "$now" -ge "$end" ]; then
  rm -f .orkestra/oto-devam .orkestra/oto-devam-sayac .orkestra/oto-devam-bitis
  echo '{"systemMessage":"Otomatik devam süresi doldu, durduruldu."}'
  exit 0
fi
# Background work wakes the session on completion, so let it idle meanwhile.
pgrep -f "devret.sh --yaz" >/dev/null && exit 0
# Subagent marker; ignored once older than 60 minutes so a forgotten marker cannot stall the loop.
if [ -f .orkestra/ajan-calisiyor ] && [ -n "$(find .orkestra/ajan-calisiyor -mmin -60 2>/dev/null)" ]; then exit 0; fi
MAX=400
F=.orkestra/oto-devam-sayac
n=$(cat "$F" 2>/dev/null || echo 0)
n=$((n + 1))
if [ "$n" -gt "$MAX" ]; then
  rm -f .orkestra/oto-devam "$F" .orkestra/oto-devam-bitis
  echo '{"systemMessage":"Otomatik devam sınırı doldu, durduruldu."}'
  exit 0
fi
echo "$n" > "$F"
left=$(( (end - now) / 60 ))
printf '{"decision":"block","reason":"Otomatik devam (%s, kalan ~%s dk). KULLANICIYA SORMA. .orkestra/kaldigim-yer.md ve docs/15-yol-haritasi.md sirasindaki bir sonraki ( ) maddeye gec; faz bitince sonraki faza gec. Basit kod OpenCode, zor/riskli kod opus-yazici; sen yonlendir ve denetle (diff, bun run ci, check:names, check:english, HEADED=1 Playwright e2e). Biten maddeye (+) koy, Ingilizce commit at, SKIP_CI=1 ile pushla (ci zaten calistiysa). Karar gerekiyorsa belgelere en uygun makul secenegi kendin sec ve docs/kararlar-oto.md dosyasina bir satir yaz. 2 turda cozulmeyen sorunu docs/kararlar-oto.md dosyasina not edip sonraki maddeye gec."}\n' "$n" "$left"
