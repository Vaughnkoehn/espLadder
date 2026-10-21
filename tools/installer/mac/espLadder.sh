#!/bin/sh
# espLadder.app start script: starts the helper in the background, waits until it answers, and opens the browser.
# If an espLadder helper is already running, launch.mjs just opens the browser on it.
RES="$(cd "$(dirname "$0")/../Resources" && pwd)"
SUPPORT="$HOME/Library/Application Support/espLadder"
mkdir -p "$SUPPORT/logs"
OUT="$SUPPORT/logs/helper.out"
: > "$OUT"
nohup "$RES/runtime/node" "$RES/app/launcher/launch.mjs" >> "$OUT" 2>&1 &
PID=$!
i=0
while [ $i -lt 60 ]; do
  if grep -q -E '^(READY|ALREADY-RUNNING)$' "$OUT" 2>/dev/null; then exit 0; fi
  if ! kill -0 "$PID" 2>/dev/null; then break; fi
  sleep 0.5; i=$((i + 1))
done
MSG=$(grep -E '^ERROR:' "$OUT" | tail -1 | sed 's/^ERROR: //')
[ -z "$MSG" ] && MSG="espLadder did not start. Details are in: $OUT"
osascript -e "display dialog \"$(printf '%s' "$MSG" | sed 's/\/\\/g; s/"/\\"/g')\" with title \"espLadder\" buttons {\"OK\"} default button \"OK\" with icon caution" >/dev/null 2>&1
exit 1
