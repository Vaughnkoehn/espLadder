# espLadder UI review: where it does not behave like a desktop program

> Status 2026-10-22: every finding below was fixed except the two listed at the end of "Still open" in TODO.md. The text below is the review as written, before the fixes.

Reviewed 2026-10-22 against the working folder as it was on disk (uncommitted `app.js`, `update.js`, `serve.js` edits included). I ran the helper on port 9094, drove the editor in the browser pane (800 x 600 window), and used `test/mock_device.js` on port 9195 as the board. Nothing was written to the repo except this file.

Two things about how I tested, so you can judge the coverage:
- The editor found a real board on this network on its own and put it in the port list by itself. I never pressed Download, Run, Stop or Online against it. I pointed the editor at the mock (and at dead addresses) before testing any of those.
- A native `confirm()` or `prompt()` can hang the browser pane, so I replaced them with recorders. The text quoted for the native dialogs below is what the code passed to them, not a screenshot of the real box.

## Summary

21 findings under "Worth fixing", 5 under "Deliberate, but still awkward". Most of them come from three patterns:

1. **Every popup is hand built, with its own key handler.** There is no shared "open a dialog" routine, so each one decides separately whether to focus a field, what Enter does, whether Escape works, what a click on the backdrop throws away, and where focus goes after. That one cause is findings 3 to 6 and 16, and it is the one that costs the most: with Preferences open, pressing Delete deletes a rung in the program behind it.
2. **Menus are context menus wearing a menu bar.** `openMenu` was built for right-click lists. It has no keyboard model and no idea that a bar of menus is a group, so hover-switching, arrow keys, accelerators and shortcut hints are all missing (findings 1 and 2).
3. **Editing and safety nets follow different rules in every place.** Escape and click-away mean something different in each of the six editing surfaces (finding 9), delete confirms on some things and not others (12), and Undo, the safety net everything leans on, is not saved, so a reload brings back what you undid (13).

## Worth fixing

Ordered by how often a person meets it.

### 1. The menu bar does not behave like a menu bar
- **Did:** clicked File (menu opened), moved the pointer onto Insert and waited 1 s. Then clicked File, pressed ArrowDown twice. Then clicked File, pressed Tab, then Enter. Then clicked File twice in a row.
- **Happened:** File's menu stayed open and Insert only lit up on hover. ArrowDown highlighted nothing (focus stayed on the File button). Tab moved focus along the bar to Edit while File's menu stayed on screen, and Enter on Edit did not swap menus. Clicking File while File was open left the menu open instead of closing it. (Clicking Edit while File is open does swap, and Escape closes.)
- **A desktop program:** once one menu is open, hovering the next title opens it; arrow keys move up, down and across; Left and Right switch menu; clicking the open title closes it; Alt+letter opens a menu.
- **Where:** `openMenu` / `buildMenu` `editor/js/app.js:927-982`, bar wiring `app.js:3834-3841`. The global pointerdown at `app.js:3889` closes any menu before the click on the same title reopens it.
- **Size:** a rework of `buildMenu` (remember "a bar menu is open", add a keydown handler, give items `tabindex`). About 60 lines in one place. Hover-switch alone is about 10 lines.

### 2. Shortcuts: most are not shown, and the usual ones are missing
- **Did:** opened File, Edit, Insert and the rung and instruction right-click menus and read them.
- **Happened:** only Save, Undo, Redo and Console show a shortcut, and they show it inside the label (`Save (Ctrl+S)`), not in a right-hand column. Cut, Copy, Paste and Delete rung work on Ctrl+X, Ctrl+C, Ctrl+V and Delete but the Edit menu does not say so. Alt+Up and Alt+Down (move rung), Alt+Left and Alt+Right (nudge) and the letter keys I, N, E, L, U, B (insert an instruction, `app.js:3990`) are shown nowhere. Not bound at all: Ctrl+N (New), Ctrl+O (Open), Ctrl+Shift+S (Save As), Ctrl+A.
- **A desktop program:** the shortcut sits right-aligned in the menu, and Ctrl+N, Ctrl+O, Ctrl+Shift+S exist.
- **Where:** labels at `app.js:3335-3349` (File), `3358-3369` (Edit), `3427-3443` (Controller); key handler `app.js:3975-3995`.
- **Size:** one line per item for the labels, a few lines in the key handler for the missing keys. A right-aligned column is one small change in `buildMenu`.

### 3. Dialogs open with nothing focused, and focus is not trapped or returned
- **Did:** opened each dialog and read `document.activeElement`, then pressed Tab, then closed it and read it again.
- **Happened:**
  - Controller Properties, Preferences, Skills for your AI, Check for updates and Help open with focus on the page body.
  - In Properties the first Tab lands on the File button behind the dialog. No dialog traps Tab.
  - Add a library and the Trends tag picker focus the search box (good). Add a board focuses its text box (good). Download confirm and Read program focus the action button, so the address field you would want to edit needs a click.
  - After any of them closes (Escape, x, or backdrop), focus is on the page body, not on the menu item or button that opened it.
- **A desktop program:** a dialog puts focus on its first field or default button, keeps Tab inside, and hands focus back to where you came from.
- **Where:** `openDevice` `app.js:2332`, `openPrefs` `3306`, `openSkillPopup` `2779`, `openUpdatePopup` `2804`, `openHelp` `3289`. No `.focus()` in any of them.
- **Size:** one shared `openModal(el, {focus, onClose})` helper, then 10 call sites. Medium.

### 4. The Help window ignores Escape
- **Did:** Help > Help topics, pressed Escape twice.
- **Happened:** it stayed open. The close x and a backdrop click work.
- **A desktop program:** Escape closes a window like this. Every other popup here does.
- **Where:** `openHelp` `app.js:3289-3304` has no key handler, and the global Escape at `app.js:3977` only covers Preferences and Properties.
- **Size:** one line.

### 5. Keystrokes reach the program behind a dialog
- **Did:** selected rung 0 by clicking its number, opened File > Preferences (focus on body), pressed Delete.
- **Happened:** the rung behind the dialog was emptied (I pressed Ctrl+Z afterwards to restore it). I only tried Delete with Preferences. By the code, Ctrl+Z, Backspace and the I, N, E, L, U, B insert keys go through the same way for every popup except Controller Properties, and Preferences, Help, Skills and Updates all open with focus on the body.
- **A desktop program:** a modal dialog swallows the keyboard.
- **Where:** `app.js:3978` returns early only for `devModal`. Everything below it runs for any other popup.
- **Size:** one line (return if any `.modal` is visible), plus the `.tagdlg` popups if you want them covered too.

### 6. Enter in dialogs: wrong in one place, missing in several
- **Did:** opened Download (Controller menu or toolbar), pressed Tab once (focus Download to Cancel), pressed Enter, against the mock board.
- **Happened:** the program was sent to the board. The toast said "Downloaded 68 bytes to the device" and the mock now reports a program. Enter on a focused Cancel performed the Download.
- **A desktop program:** Enter presses the focused button. The default button only answers when focus is on nothing that takes Enter itself.
- **Where:** the capture-phase handler at `app.js:2356-2359` runs `go()` on any Enter. The Arduino OTA dialog does the same at `app.js:1909`.
- **Size:** one line each (ignore Enter when `e.target` is a button).
- **The other half:** Preferences (Close is styled as the default), Check for updates (Check now), Skills (Copy), and the search boxes in Add a library and the tag picker do nothing on Enter. In the tag picker I typed `mot` and pressed Enter: 0 of 16 chosen. The Cross reference box does take Enter, so the app already has both behaviours.

### 7. Controller Tags: you cannot keyboard through the table
- **Did:** clicked a Description cell, typed `second`, pressed Tab. Then typed in another cell and pressed Enter. Then deleted a row from its `...` menu with the table scrolled right. Then typed `abc` in a Description cell and pressed Escape.
- **Happened:** after Tab or Enter the whole table redraws and focus drops to the page body, so the next Tab starts again from the File button. Every cell needs a mouse click. Deleting a row also scrolls the table back to the left. Escape left `abc` in the box (and it was kept).
- **A desktop program:** Tab and Enter move to the next cell, and Escape reverts the cell.
- **Where:** `onTagsChange` `app.js:1677` redraws; `onTagsKey` `app.js:1663-1675` handles Escape only for the Value and ACC boxes.
- **Size:** a function. The Value column already avoids the redraw (`forceChanged(..., {inPlace: true})`), so the same idea applies to the other columns; Escape is a few lines.

### 8. Inserting a box instruction: wrong first field, Tab skips Preset, and the Console jumps up
- **Did:** selected the empty rung, Insert > Timer > TON. Typed `T1` in Tag, pressed Tab.
- **Happened:** a parameter popup opened with the Instruction field focused (the one you almost never change), not Tag. After typing a new tag name, Tab skipped Preset and landed on OK, because Preset is disabled until the tag exists and the browser picks the next field before the change handler creates the tag. At the same moment the Console panel opened by itself with "Error: Main rung 1: TON has no tag", over the lower part of the page, for an instruction that was one second old.
- **A desktop program:** the first thing you need is focused, Tab visits every field, and a half-filled new item does not raise an error panel.
- **Where:** focus `app.js:3706` (first `input` is the Instruction field, `3626`), disabled Preset `3610`, Console opening `app.js:144` (`changed()`).
- **Size:** focus is one line (focus Tag). The Tab skip needs Preset to stay enabled (grey it with a message instead of `disabled`). The Console pop-up on a brand new empty instruction is a small rule in `changed()`.

### 9. Six editing surfaces, six sets of Escape and click-away rules
| Surface | Enter | Escape | Click elsewhere | Tab |
|---|---|---|---|---|
| Name or PRE/ACC typed on a rung (`editInline`, `app.js:385-390`) | commits | cancels | **commits** | commits, then focus jumps to the File button (the box is appended to the end of `body`) |
| Rename a program or set scan time (`miniPrompt`, `app.js:3513`) | commits | cancels | **discards** | n/a |
| Parameter popup (`openParamDialog`, `app.js:3699`) | closes | closes | closes | edits are already live, so neither is a cancel |
| New tag popup (`openNewTagDialog`, `app.js:1473`) | closes | closes | stays open | the tag already exists; neither cancels it |
| Tags table cells | commits | **nothing** | commits | commits and loses focus (finding 7) |
| Tags Value cells | commits | reverts | commits | commits |

- **Also:** single-clicking the name of an already selected box edits it, but single-clicking the name of an already selected contact does nothing (I clicked it twice; it needed a double-click). While the PRE box is open the old number still draws beside the input ("1000" twice).
- **A desktop program:** one rule: Enter and click-away commit, Escape reverts, Tab commits and moves on.
- **Size:** a rework if you want one rule; each row alone is a small fix.

### 10. What Download will hit is not on the screen
- **Did:** at startup the port list read `USB: auto`. About a minute later it read the address and name of a real board found on the network, with no click from me. Separately, I chose "Enter address..." and typed `localhost:9195`. Then I opened Controller Properties > Connection, typed `localhost:9196` in Device address, pressed Enter, then Tab, and read the saved project.
- **Happened:**
  - After Enter address the list reads `USB: auto` again while Download goes to `localhost:9195`. Only names that look like an IPv4 address make it into the list. The control's tooltip says "USB port used when a firmware build and upload is needed".
  - Typing a new Device address and pressing Enter or Tab saves nothing. The new address is only kept when you click one of the card's buttons. Close the window instead and Download still goes to the old address.
  - The auto-pick is a real controller on a live network.
- **A desktop program:** the selected target is visible, and a field commits when you leave it.
- **Where:** `index.html:28`, `portSel` handler `app.js:3858-3876`, `onDeviceClick` `app.js:2632-2636`.
- **Size:** the label is one function (`drawPortList`); committing the address on blur is one line.

### 11. Download to an unreachable board: nothing for half a minute, then a toast
- **Did:** added the MQTT library (so Download checks the board first), pointed the editor at `192.0.2.1`, pressed Download, then screenshot at about 9, 16 and 25 s.
- **Happened:** no dialog, no busy panel, no message at any of those times. The Download button stayed enabled. At roughly 30 s a 3.5 s toast said "Could not reach 192.0.2.1". No line was added to the Console, so after the toast the only trace was the red pill from the earlier test. (With nothing listening on `localhost:9999` it fails at once and logs.)
- **A desktop program:** a visible busy state from the click, and a failure that stays visible.
- **Also:** `download()` has no re-entry guard and the Controller > Download item is never disabled (only the toolbar button is, `app.js:2066`), so a second Download starts while one is in flight. The Firmware card's Build and Build and upload buttons have no guard either (`fw()`, `app.js:2076`). I read this in code; I did not start two builds.
- **Where:** `ensureLibFirmware` is called before `busyShow` in `download()` `app.js:2435-2441`; `toast` `app.js:152`.
- **Size:** moving `busyShow` up is one line; a guard is one line each.

### 12. Delete and remove: which ones confirm is not a rule
| Action | Confirm | Message | Undo |
|---|---|---|---|
| Delete rung or instruction (key, menu, Edit menu) | none | none | yes |
| Delete program (chip menu) | none | toast | yes |
| Delete a tag that a rung uses | none | toast "Tag Start is still used in the program" | yes |
| Remove a library instance | only if used (native) | | yes |
| Remove all forces | native confirm | | yes |
| Remove one force, toggle Forces enabled (menu or Forces page) | none | | |
| New project | native confirm | | yes |
| Open a file, Open a recovered project | none | toast | yes |
| Stop the controller | none | toast | no |
- **Happened:** deleting `Start` (used by a rung) removed it, broke the rung, popped the Console and said "still used", which reads like a refusal. Meanwhile an unused library instance is removed silently and a used one asks. `Forces enabled` is the one switch that starts or stops every installed force on a running machine, and it is the one that does not ask.
- **A desktop program:** a rule you can predict. Either everything undoable acts silently with a visible "Undo", or the heavy ones (program, tag in use, master force switch, Stop) ask.
- **Where:** `app.js:1742-1744`, `2963-2969`, `3255-3258`, `3436`, `3817`, `544-552`.
- **Size:** one line each once you pick the rule.

### 13. Undo is not saved
- **Did:** Controller Tags > `...` > Delete Start. Pressed Ctrl+Z (Start came back on screen). Reloaded the page.
- **Happened:** Start was gone again. Undo and Redo call `changed(true)`, which skips writing the project, so the saved copy is still the one without it. Closing the window after an undo does the same.
- **A desktop program:** what you see is what is saved. File > New says "Undo can bring them back", and that is only true until the next reload.
- **Where:** `undo` `app.js:131-138` (`changed(true)` at 137), `changed` `app.js:139-141`.
- **Size:** one line (`persist()` in `undo`).

### 14. Save never overwrites, and says nothing
- **Did (code read, I did not trigger a download):** Ctrl+S and File > Save run `saveFile`.
- **Happened:** it builds a download link every time, so a second Ctrl+S makes `name (1).ladder.json` in Downloads. There is no toast or status. Save As uses the file picker when the browser has one but Save does not reuse that handle. Open replaces the current project with no question (Undo brings it back until reload, see 13).
- **A desktop program:** Save writes to the file you opened or last saved, and says so.
- **Where:** `saveFile` `app.js:3457-3465`, `saveAsFile` `3259-3276`, `loadText` `3466`.
- **Size:** a function (keep the `showSaveFilePicker` handle, save back to it, toast the name).

### 15. Native browser dialogs still in use (12 call sites)
The rest of the app is styled, these are not. They look and sit like the browser's own boxes (top of the window, system font, no app styling), and the toolbar's rename and address prompts are on the paths used every session.

| Where | Kind | Asks |
|---|---|---|
| `app.js:3256` File > New project | confirm | Start a new project? Unsaved changes in the current one are lost (Undo can bring them back). |
| `app.js:3251` File > Rename project, and the project name in the toolbar | prompt | Project name |
| `app.js:3273` File > Save As, only when the browser has no file picker | prompt | Save as (file name) |
| `app.js:3869` port list > Enter address... | prompt | Device address (IP or name) |
| `app.js:3438` Controller > Remove all forces | confirm | Remove all N forces? |
| `app.js:1355` Forces page > Remove all forces | confirm | same |
| `app.js:2303` Online mode, a Download that cannot keep tag values | confirm | The editor does not know what is running on the device... Continue? (a second text for removed or reordered tags) |
| `app.js:2874` Check for updates > Download and install | confirm | Install espLadder X? ... closes and opens again by itself |
| `app.js:1926` Arduino OTA first install | confirm | Install espLadder on IP through its Arduino OTA? ... old firmware is replaced |
| `app.js:2699` pasting a manifest that carries C++ files | confirm | This manifest brings N files... Write them now? |
| `app.js:2714` same, folder exists and espLadder did not make it | confirm | X already exists... Overwrite the files this manifest brings? (no undo) |
| `app.js:2967` Library > Remove, when the library is used | confirm | X is used by N instruction(s). Remove anyway? |

There are no `alert()` calls. The two that hurt most are the ones on the main path: New project, and Enter address (the only way to type a board name).
- **Size:** one `askConfirm` / `askText` helper that reuses the dialog shell of the Download confirm (it already has Enter, Escape and a primary button), then 12 call sites. Medium.

### 16. A click on the backdrop throws away what you typed or pasted
- **Did:** Controller > Properties > Board > Add board..., pasted a line of text, clicked the dark area outside the dialog.
- **Happened:** the dialog closed and the text was gone, with no warning. The same backdrop rule is in Check for updates (the "Where updates come from" box), Skills and Add a library (its search text). I only tested Add board. The Properties window itself keeps what you typed in its fields (I typed an SSID, clicked outside, reopened, still there), so the app is not consistent.
- **A desktop program:** a click outside either does nothing (modal) or asks first when there is something to lose. A board definition or manifest is exactly the long AI output people paste.
- **Where:** `app.js:2895` (Add board), `2825` (Updates), `2793` (Skills), `2943` (Add library).
- **Size:** one line per dialog (ignore the backdrop when the textarea has content), or one line in the shared helper.

### 17. You cannot copy, cut or paste an instruction
- **Did:** selected an instruction, opened the Edit menu and the instruction's right-click menu, read the key handler.
- **Happened:** Cut, Copy and Paste in the Edit menu are rung-only and grey out for an instruction; Ctrl+C and Ctrl+X only act when `sel.kind === 'rung'`; the right-click menu has Edit tag, Change type, Move left, Move right, Delete, Cross reference and the force items, and no copy or duplicate.
- **A desktop program:** Ctrl+C and Ctrl+V work on whatever is selected. In Studio 5000 you copy a contact.
- **Where:** `app.js:3986-3988`, `3361-3363`.
- **Size:** a function (a one-instruction clipboard), plus the menu items.

### 18. Parts of the window cannot be reached with the keyboard
- **Did:** checked what the sidebar, program chips, status pill and rung number strip are made of.
- **Happened:** the sidebar's Controller Tags, Trends, Library Manager, library and I/O rows are `div`s with a click handler (cursor: pointer), the program chips and the status pill are `span`s, and the rung number strip is an SVG rect. None has a `tabindex` or a role. Only the five section headings and the `+ Program` button take Tab.
- **A desktop program:** every clickable thing is reachable with Tab and Enter.
- **Where:** `renderSide` `app.js:3713-3724`, `renderProgBar` `app.js:3725`.
- **Size:** one function (render them as `button`s, or add `tabindex="0"` and an Enter handler).

### 19. Submenus swap the instant the pointer touches another item
- **Did:** Insert menu, hovered Timer (submenu with TON, TOF, RTO), then moved to Counter.
- **Happened:** the submenu changed on the first pixel, no delay. Moving diagonally from Timer toward TOF or RTO crosses Counter, so the Counter submenu replaces the one you were heading for. (I tested the hover swap, not a slow diagonal drag.)
- **A desktop program:** a short delay or a safe zone toward the open submenu.
- **Where:** the `pointerover` handler `app.js:968-973`.
- **Size:** about 10 lines (a 200 ms close timer).

### 20. Typed names create tags you did not mean to keep, and the New tag popup cannot be cancelled
- **Did:** typed `T1` as the tag in a new TON, then changed it to `T2`. Also edited a contact's name to `Qqq` and clicked away.
- **Happened:** `T1` stayed in the tag list unused; the suggestions list later offered it. The `Qqq` edit created a tag and then raised the "New tag" popup, whose Escape, Enter and OK all just close it, so you cannot say "no, not that". Ctrl+Z undid both steps at once, which is good.
- **A desktop program:** a new item you did not confirm does not stay.
- **Where:** `commitTag` `app.js:607-622`, popup `app.js:1473`, param popup `app.js:3686`.
- **Size:** a function (delete a just-created tag that nothing uses when it is renamed or when the popup is cancelled).

### 21. Read program from controller: raw error text, and the button stays live
- **Did:** Controller > Read program from controller..., set the address to `192.0.2.1`, Enter.
- **Happened:** "Reading from 192.0.2.1..." for about 5 s, then "Could not read from 192.0.2.1: signal is aborted without reason." The browser's own abort text is shown to the user. The Read button stays enabled while it waits, so Enter again starts a second read.
- **A desktop program:** a plain message and a disabled or busy button while it works.
- **Where:** `app.js:2218-2235` (`e.message` at 2234).
- **Size:** one line (map AbortError and TimeoutError to a sentence, disable the button).

## Deliberate, but still awkward

- **Run and Stop live only in the Controller menu, with no confirm.** CLAUDE.md: removed from the toolbar on purpose ("almost never use"). I would still raise that Stop is a red item directly under Download, acts on whatever board is selected (finding 10), asks nothing, and its toast ("Stopped") does not name the board. I tested it against the mock: one click, "Stopped", done. Every other action that can stop a machine confirms. A confirm only on Stop, or only when the target is a WiFi board that is running, keeps the menu move and removes the risk (`runStop`, `app.js:2111-2115`).
- **The insert-key badges were removed from the toolbar on purpose** (I, N, E, L, U, B still work). The keys are now documented nowhere, and the Insert menu, which is not the crowded toolbar, is the natural place for them (finding 2).
- **The Console only opens by itself for compile errors, and hides after about 7 seconds.** Documented. The consequence: a failed Download is a 3.5 s toast plus a small red "1 console error" pill (finding 11), and a Console you opened yourself by clicking the status pill was gone within 9 s of me moving the mouse off it (I opened it, moved away, waited 9 s, it was closed). The auto-hide makes sense for pop-ups the app raised, not for one you asked for. `armConsoleHide` `app.js:84`.
- **Download asks every time, with "Don't remind me" per mode.** This is right and I would keep it. The only thing that undermines it is the focus: the dialog opens with Download focused, and finding 6 (Enter on Cancel downloads).
- **The per-rung Delete and the per-rung arrows were removed on purpose.** Delete now lives on the Delete key, the right-click menu and the Edit menu, and none of them says "rung deleted" or offers Undo. With the buttons gone, a silent delete (finding 12) matters more than it did.

## Fine as it is

What I checked and found solid, so you can see where my coverage ends.

- **Escape** closes menus and submenus, Properties, Preferences, Skills, Updates, Add a library, Add a board, the tag picker, Read program and the Download confirm; a popup opened from inside Properties closes alone and leaves Properties open.
- **Disabled menu items** are visibly grey, mode and theme show a tick, a long menu fits (the Insert menu is 13 rows and its submenus open to the right and flip left at the edge). Disabled danger items stay reddish but dim.
- **Inline name editing on a rung:** Escape cancels, Enter commits, click-away commits, the suggestion list works with arrows and Enter, and one Ctrl+Z reverts the rename plus the tag it created.
- **Icon-only controls** have tooltips and names. A scan of every button, link, input and select found only the hidden file input and the library instance-name box without an accessible name.
- **Download confirm** shows the size, scan time and an editable address, Enter downloads (when focus is on the default), Escape cancels, and the busy panel shows the step and seconds and does not block clicks (a successful Download to the mock showed it).
- **Add a library:** search box focused, it stays open so several can be added, and a row changes to "Added". **Skills Copy:** the button turns to "Copied", with a "Press Ctrl+C" fallback. **Cross reference:** type, arrow keys, Enter and row click all work. **Controller Tags:** header sort has a visible arrow and highlight, the `...` row menu is sensible, and Trends > Start is disabled in Edit mode with the reason printed under it.
- **Properties keeps typed text** across a backdrop close (the cards are kept in the page). The Read program address field takes Enter to read.
- **Program chip menu:** Delete program is disabled for the only program; the Value column in the tag table (Enter commits, Escape reverts) is as documented (code read, I did not run Simulate with it).
- **Typing in a text field does not fire an editor shortcut** (the key handler returns for INPUT, SELECT and TEXTAREA, `app.js:3979-3980`); I typed `Qqq`, `T1`, `second` and `mot` into five different fields and nothing was inserted.
- **Not covered:** Online mode against a board, Export .bin and the firmware Build and upload (they run `pio` and write into `firmware/`, so I left them alone), dragging instructions and rungs, the rung number strip drag, branch editing, and any window narrower or wider than 800 px.
