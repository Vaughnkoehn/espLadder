# TODO - espLadder
_Last updated: 2026-10-20_

## In Progress
<!-- Claude manages this section -->

## Up Next
- Owner: try the Windows installer and portable zip (see CLAUDE.md "Installer"), and a Mac if one is at hand

## Backlog
- Code signing certificate for the Windows installer (SmartScreen warning until then)
- Mac: signing and notarization, a .dmg (needs a Mac)
- Optional wording change in the helper's "PlatformIO not found" message (points at pip), owner's call

## Done
- 2026-10-20: Installer build (tools/build_installer.mjs): Windows setup .exe, Windows portable zip, Mac zips (arm64, x64), tests in test/installer_test.mjs
