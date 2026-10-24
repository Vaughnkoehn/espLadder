# Desktop feel study: why espLadder can still read as a web page

Scope: everything that affects whether the program *looks and behaves* like something installed on the
computer, as opposed to correctness of any feature. I read the launcher, the installer script, the editor's
HTML/CSS/JS and the two prior review files (`ui-review.md`, `wording-review.md`) rather than guessing, and
grepped the actual source for each claim below so this reflects the code as it is today (2026-10-24), not the
state CLAUDE.md described it in on 2026-10-22. I did not have a real Windows desktop to click through, so a
few items below are "look at the real taskbar" rather than fully proven; I say which.

## Already solved, do not redo this

A lot of the hard part is done and verified in CLAUDE.md. For context before the gaps below:

- **Its own window, not a browser tab.** `tools/installer/openapp.mjs` launches the default browser with
  `--app=<url>` when it is a Chromium browser, giving no address bar, no tabs, no bookmarks bar. Falls back to
  a plain tab on Firefox/Safari. Chosen over Electron specifically to avoid a 90-120 MB bundle (CLAUDE.md,
  "A window of its own instead of a browser tab").
- **A real per-user installer.** Inno Setup wizard, Start Menu group, desktop shortcut, uninstaller,
  "My espLadder files" shortcut, a PlatformIO install page. No administrator needed.
- **A tray presence.** `EspLadder.cs` is a small always-there icon with Open / My espLadder files / Quit, a
  Windows job object that kills the helper if the tray dies, and single-instance via a named mutex.
- **Self-update.** Help > Check for updates, a background once-a-day check, download + SHA-256 check +
  silent reinstall on Windows.
- **No browser-style dialogs left.** `confirm()`/`prompt()`/`alert()` are gone from `editor/js/app.js` (grep
  confirms zero live call sites); everything goes through `askDialog`/`askConfirm` (`app.js:130-230`ish),
  styled to match the app.
- **A menu bar that behaves like one.** `initMenuBar()` (`app.js:3593`): hover-switches between open menus,
  arrow keys, Left/Right crosses the bar, shortcuts right-aligned, Ctrl+O/Ctrl+Shift+S/Ctrl+A bound.
- **Save behaves like a desktop Save.** `saveFile()`/`saveAsFile()` (`app.js:3499-3520`) keep a
  `fileHandle` from `showSaveFilePicker` and write back to the same file on every Ctrl+S, instead of dropping
  a new `name (1).ladder.json` into Downloads each time.
- **Modal manners.** Confirmed in CLAUDE.md and in the code: focus goes to the first field, Tab is trapped,
  Enter presses the button that actually has focus (not whichever was clicked to open the dialog), Escape
  closes everything including Help, and keystrokes don't leak through to the program behind an open dialog.

None of this needs attention. The rest of this document is what's left.

## What's still giving it away

Ordered by how much it affects the "is this a real program" impression, not by how hard it is to fix.

### 1. There is no icon anywhere the user actually looks at it
**High impact, low cost.**

`editor/index.html` has no `<link rel="icon">`, `helper/serve.js` serves no `/favicon.ico`, and neither does
the hosted artifact (`dist/ladder-artifact.html`). Grepping all three for `favicon` or `apple-touch-icon`
returns nothing.

The installer *does* have a real icon: `tools/installer/lib/icon.mjs` draws a slate rounded square with a
small ladder and packs it as `.ico`/`.icns`, baked into `espLadder.exe` (Setup wizard, Start Menu entry,
desktop shortcut) and picked up by the tray's `NotifyIcon`. So the shortcut you click to start the program
looks right.

But the window you actually stare at all day is a Chromium `--app=` window pointed at a page with no
favicon. Chromium uses the page's own favicon for that window's title bar icon, taskbar button, and Alt+Tab
thumbnail; with none set, it falls back to a generic document icon. That generic icon is the single most
glanced-at signal of "is this a real installed program," and right now it doesn't match the branding the rest
of the install already has.

**Fix:** export `renderPng`/`toPng` from `icon.mjs` at a couple of sizes to `editor/favicon.ico` (or
`.png` + `<link rel="icon">`), reusing the art that already exists, no new design needed. Also add it to the
artifact build and to whatever list of static files `helper/serve.js` serves.

### 2. The window title never changes
**Medium impact, low cost.**

`editor/index.html:6` is a static `<title>espLadder</title>`. Nothing in `app.js` ever writes
`document.title`.

A real desktop editor's title bar and taskbar tooltip say what's open: `espLadder - garage.ladder.json`,
usually with a mark for unsaved changes. Right now every project, every save state, every window looks
identical from Alt+Tab or the taskbar thumbnail preview, which is a small but constant "this is just a
webpage" tell for anyone running more than one thing at once.

**Fix:** set `document.title` from the project name (plus a dirty/recovered marker) in the same places
`changed()` and `saveFile()` already run.

### 3. "Its own taskbar icon" was claimed but the icon itself was never checked
**Verification only.**

TODO.md's 2026-10-22 entry says the app window opens with "no address bar, no tabs, own taskbar icon." The
matching CLAUDE.md verification for that work only confirms the window's class, title and size
(`class=Chrome_WidgetWin_1 title=espLadder visible=True size=1500x950`) — it does not say anything about the
icon. Combined with finding 1, the icon actually shown is very likely Chromium's generic document icon, not
espLadder's. Worth a five-second look at the real taskbar next time it's run now that this is called out
directly, rather than assuming the earlier note covered it.

### 4. Double-clicking a project file does nothing special
**Medium impact, medium cost, has a real wrinkle.**

`espLadder.iss` has no `[Registry]` section, so `.ladder.json` files are not associated with espLadder.
Double-clicking one in Explorer just offers to open it as JSON; there's no custom icon for it either.

A program that's "installed" is usually also the thing that owns its document type: a distinct icon in
Explorer, double-click opens it, right-click offers "Open with espLadder." Right now a saved project is,
to Windows, a text file.

**The wrinkle:** Windows associates by the file's *last* extension, which here is plain `.json`
(`garage.ladder.json` ends in `.json`, not `.ladder.json`). Registering that association would make espLadder
the default handler for every `.json` file on the machine, not just ladder projects, which is almost
certainly not wanted. Doing this properly either means picking a distinct extension (e.g. `.espladder`) for
new saves while still opening old `.ladder.json` files by content, or accepting the collision. This is a real
decision, not just a few lines in the installer script, so it's worth asking about before building it rather
than doing it as a drive-by fix.

### 5. Exports still go through the browser's download mechanism
**Low-to-medium impact, low cost.**

The project file Save/Save As already moved to `showSaveFilePicker` (finding resolved earlier, see "Already
solved"), but two other paths didn't come along: the program hex dump (`app.js:2239`) and firmware `.bin`
export (`app.js:2731`) still build a `Blob` + `<a download>` and click it, which drops the file in the
browser's Downloads folder with whatever download-bubble/shelf UI the browser shows, rather than asking
"Save as..." the way the rest of the app now does.

**Fix:** same pattern already used in `saveAsFile()`, pointed at these two call sites.

### 6. Riding on the installed browser has a ceiling
**Low impact, nothing to fix, just a known tradeoff worth naming.**

Because the window really is Edge/Chrome with `--app=`, anything that browser does on its own — a
self-update, a "set as default browser" nag, a crash-restore bubble, a download notification in the
corner — can surface inside what otherwise looks like espLadder's own window. CLAUDE.md records that this
was weighed against Electron on purpose and the 23 MB installer was chosen over a 90-120 MB one; this is the
one category of "stops looking like a program" that no further polish removes without going to
Electron/Tauri. Not a recommendation to change course, just flagging it as the ceiling.

One concrete instance of it: the update window's "Release notes" link (`app.js:3082`) opens with
`target="_blank"`, which may pop a full browser window/tab rather than something that looks like part of
espLadder, visibly breaking the illusion for that one click.

### 7. First run of the installer shows "Unknown publisher"
**Low-to-medium impact, already tracked.**

No code signing certificate yet, so `espLadder-Setup-*.exe` triggers Windows SmartScreen's "Windows
protected your PC" on the very first run — the opposite of looking like a trustworthy, polished desktop
program, and it happens at the exact moment someone forms their first impression. Already in TODO.md's
Backlog; connecting it here because first impressions are what this question is really about.

### 8. The biggest lever might not be code at all
Every item above (window chrome, tray icon, update checker) only takes effect when espLadder is started via
the installed `espLadder.exe` or the portable zip's launcher. If day-to-day use is still
`node helper/serve.js` plus a bookmarked browser tab — which is the documented dev workflow in CLAUDE.md —
then the program is, in practice, a tab with a bookmark today, no matter how much of the above exists.
TODO.md's own Up Next already has "install espLadder once" unresolved. Worth confirming that before anything
else: is the Setup.exe or portable zip actually what gets double-clicked day to day yet?

## If three things got fixed first

1. **Add the favicon** (finding 1). Cheapest, highest visual payoff, and the art already exists.
2. **Set `document.title`** to the project name (finding 2). A few lines, touches a real desktop convention.
3. **Look at the real taskbar icon** on the next run from the installed copy (finding 3), now that it's
   called out directly instead of assumed covered.

File association (4) and code signing (7) are real improvements but both involve a decision with
trade-offs (which extension to own, whether to pay for a certificate), so they're sized separately rather
than bundled into a "quick polish" pass.

Nothing in this document has been changed in the app yet. Findings 1, 2 and 5 are small enough to do in one
pass if wanted; say so and I will.
