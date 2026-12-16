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
  echo '{"systemMessage":"The automatic continuation deadline passed; stopping."}'
  exit 0
fi
# Background work wakes the session on completion, so let it idle meanwhile.
for p in $(pgrep -f "devret.sh --yaz"); do
  [ "$(readlink /proc/$p/cwd)" = "$(pwd -P)" ] && exit 0
done
# Subagent marker; ignored once older than 60 minutes so a forgotten marker cannot stall the loop.
if [ -f .orkestra/ajan-calisiyor ] && [ -n "$(find .orkestra/ajan-calisiyor -mmin -60 2>/dev/null)" ]; then exit 0; fi
MAX=400
F=.orkestra/oto-devam-sayac
n=$(cat "$F" 2>/dev/null || echo 0)
n=$((n + 1))
if [ "$n" -gt "$MAX" ]; then
  rm -f .orkestra/oto-devam "$F" .orkestra/oto-devam-bitis
  echo '{"systemMessage":"The automatic continuation limit was reached; stopping."}'
  exit 0
fi
echo "$n" > "$F"
left=$(( (end - now) / 60 ))
printf '{"decision":"block","reason":"Auto-continue (%s, ~%s min left). Do not ask the user. Take the next open item in .orkestra/kaldigim-yer.md and docs/15-yol-haritasi.md; when a phase ends continue to the next phase. Delegate simple code and risky code per the orchestrator rules; review the diff and run bun run ci, check:names, check:english and HEADED=1 Playwright e2e. Mark finished items (+), make an English commit, and push with SKIP_CI=1 after CI ran. If a decision is needed pick the reasonable documented option and note it in docs/kararlar-oto.md. Note any blocker unresolved after two rounds in docs/kararlar-oto.md and move on."}\n' "$n" "$left"
