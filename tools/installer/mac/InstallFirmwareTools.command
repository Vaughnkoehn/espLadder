#!/bin/sh
# Installs PlatformIO (needed to build firmware and flash a board over USB). Looks for espLadder.app next to this file,
# then in /Applications and ~/Applications.
HERE="$(cd "$(dirname "$0")" && pwd)"
for d in "$HERE" /Applications "$HOME/Applications"; do
  S="$d/espLadder.app/Contents/Resources/app/tools/install-platformio.sh"
  if [ -f "$S" ]; then sh "$S"; echo; printf 'Press Return to close this window. '; read _; exit 0; fi
done
echo "Could not find espLadder.app. Keep this file next to it, or put the app in Applications."
printf 'Press Return to close this window. '; read _
