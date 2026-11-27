espLadder for Mac
=================

1. Drag espLadder.app to your Applications folder (or anywhere you like).
2. The first time, right click espLadder.app and choose Open, then Open again.
   This copy is not signed with an Apple developer certificate, so a double click is blocked once.
   On macOS 15 and later, if you only see "cannot be opened", open System Settings, Privacy and Security,
   scroll down and choose Open Anyway next to espLadder.
3. espLadder opens in a window of its own with its own icon in the Dock. Quit it like any app (Command-Q);
   that also stops its helper. (If it was built without the native window it opens in your browser instead and
   keeps running in the background: use "Quit espLadder.command" to stop it.)

Your firmware folder, libraries and board definitions live in:
  ~/Library/Application Support/espLadder
An upgrade keeps them. To upgrade, quit espLadder and replace espLadder.app with the new one.

Writing ladder logic and downloading it to a board over WiFi needs nothing more.
To build firmware and flash a board over USB you also need PlatformIO: double click
"Install firmware tools (PlatformIO).command" (needs Python 3.8 or newer and an internet connection).
