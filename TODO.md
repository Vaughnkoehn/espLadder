# TODO - espLadder
_Last updated: 2026-10-21_

## In Progress
<!-- Claude manages this section -->

## Up Next
- Flash firmware 0.2.20 to a real board, Download, then Controller > Read program from controller (expect "compiles to exactly the program the board is running").
- Owner: try the Windows installer and portable zip (see CLAUDE.md "Installer"), and a Mac if one is at hand

## Backlog
- Rebuild a project from bytecode for boards that have no stored copy (option a, not chosen).
- Code signing certificate for the Windows installer (SmartScreen warning until then)
- Mac: signing and notarization, a .dmg (needs a Mac)
- Optional wording change in the helper's "PlatformIO not found" message (points at pip), owner's call

## Done
- 2026-10-21: A manifest can carry its own library source in a "files" block; the app writes it into the firmware
  lib folder itself, shows that folder on the Libraries page with an Open folder button, and the library manifest
  skill no longer tells anyone to copy folders by hand. Helper ver 7.
- 2026-10-21 FIXED, it broke every firmware build: src/lib_glue.example.cpp defined the same functions as the
  generated src/lib_glue.cpp, so the link failed with duplicate symbols as soon as the editor had written a glue
  (which is always). The example glue moved to firmware/glue-example/ and two tests now guard it.
- Read a program back from a board: board keeps the project (firmware 0.2.20), Read program from controller, recovered mark, File > Import and Export submenu (2026-10-20).
- 2026-10-20: Installer build (tools/build_installer.mjs): Windows setup .exe, Windows portable zip, Mac zips (arm64, x64), tests in test/installer_test.mjs
