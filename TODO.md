# TODO - espLadder
_Last updated: 2026-10-20_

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
- Read a program back from a board: board keeps the project (firmware 0.2.20), Read program from controller, recovered mark, File > Import and Export submenu (2026-10-20).
- 2026-10-20: Installer build (tools/build_installer.mjs): Windows setup .exe, Windows portable zip, Mac zips (arm64, x64), tests in test/installer_test.mjs
