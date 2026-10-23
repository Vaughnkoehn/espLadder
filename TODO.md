# TODO - espLadder
_Last updated: 2026-10-22_

## In Progress
<!-- Claude manages this section -->

## Up Next
- Install espLadder once (dist/installer/espLadder-Setup-0.1.0.exe) so the update button has something to act
  on: a copy run from the source folder can only be updated with git pull. Build a fresh one first, the one on
  disk predates the app window and the update feature.
- Flash firmware 0.2.20 to a real board, Download, then Controller > Read program from controller (expect "compiles to exactly the program the board is running").
- Owner: try the Windows installer and portable zip (see CLAUDE.md "Installer"), and a Mac if one is at hand

## Backlog
- The rest of wording-review.md (9 judgement calls, a 13-row table of terms used two ways) and ui-review.md
  (19 remaining findings: menu bar keyboard model, dialogs that do not focus or trap or return focus, Help
  ignoring Escape, Undo not surviving a reload, no keyboard path through Controller Tags). Both files are at
  the project root and are untracked.
- Dead UI code: index.html #props is permanently hidden, so renderProps(), moveButtons() and the devrun /
  devstop / wifi branches of onDeviceClick can never run. Delete or revive.
- Rebuild a project from bytecode for boards that have no stored copy (option a, not chosen).
- Code signing certificate for the Windows installer (SmartScreen warning until then)
- Mac: signing and notarization, a .dmg (needs a Mac)
- Optional wording change in the helper's "PlatformIO not found" message (points at pip), owner's call

## Done
- 2026-10-22: Fixed two keyboard bugs found by a UI review. Enter on a focused Cancel in the Download dialog
  used to send the program to the board; it now presses the button you are actually on. Keystrokes no longer
  reach the program behind an open dialog (Delete used to empty the selected rung). Also applied 45 wording
  fixes: text that pointed at buttons and cards that no longer exist, one thing called two names, and setup
  advice that assumed a terminal.
- 2026-10-22: Help > Check for updates, and an update that installs itself. The app looks once a day (nothing is
  downloaded), the button shows what is out, and on Windows it fetches the new setup, checks its SHA-256 and
  installs it, closing and reopening by itself. Portable, Mac and source copies are told where to get it.
  Nothing has to be published: the update source can be a FOLDER (point it at this project's dist/installer and
  the build output is the release channel), set in that window under "Where updates come from".
- 2026-10-22: espLadder opens in a window of its own (no address bar, no tabs, own taskbar icon) instead of a
  browser tab, using the browser you already use so nothing the editor remembered is lost. Falls back to a plain
  tab when the default browser is not a Chromium one. Electron was considered for this and turned down.
- 2026-10-21: A manifest can carry its own library source in a "files" block; the app writes it into the firmware
  lib folder itself, shows that folder on the Libraries page with an Open folder button, and the library manifest
  skill no longer tells anyone to copy folders by hand. Helper ver 7.
- 2026-10-21 FIXED, it broke every firmware build: src/lib_glue.example.cpp defined the same functions as the
  generated src/lib_glue.cpp, so the link failed with duplicate symbols as soon as the editor had written a glue
  (which is always). The example glue moved to firmware/glue-example/ and two tests now guard it.
- Read a program back from a board: board keeps the project (firmware 0.2.20), Read program from controller, recovered mark, File > Import and Export submenu (2026-10-20).
- 2026-10-20: Installer build (tools/build_installer.mjs): Windows setup .exe, Windows portable zip, Mac zips (arm64, x64), tests in test/installer_test.mjs
