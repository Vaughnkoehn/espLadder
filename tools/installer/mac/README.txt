espLadder for Mac
=================

1. Drag espLadder.app to your Applications folder (or anywhere you like).
2. The first time, right click espLadder.app and choose Open, then Open again.
   This copy is not signed with an Apple developer certificate, so a double click is blocked once.
   On macOS 15 and later, if you only see "cannot be opened", open System Settings, Privacy and Security,
   scroll down and choose Open Anyway next to espLadder.
3. espLadder opens in a window of its own, using the browser you already use. It keeps running in the
   background so you can close the window and open it again. Use "Quit espLadder.command" (double click)
   to stop it. It also stops when you log out.

Your firmware folder, libraries and board definitions live in:
  ~/Library/Application Support/espLadder
An upgrade keeps them. To upgrade, quit espLadder and replace espLadder.app with the new one.

Writing ladder logic and downloading it to a board over WiFi needs nothing more.
To build firmware and flash a board over USB you also need PlatformIO: double click
"Install firmware tools (PlatformIO).command" (needs Python 3.8 or newer and an internet connection).
