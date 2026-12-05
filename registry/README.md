# espLadder shared registry

Board definitions and libraries that anyone using espLadder can install from inside the app, without pasting JSON.
This folder is the source. `tools/registry.mjs` checks it, builds the published copy, and signs it.

## How an entry gets in
1. Add a folder, named after the id: `boards/<id>/` or `libraries/<id>/`.
   - `board.json` (a board definition) or `manifest.json` (a library manifest): the same JSON the app's paste boxes take.
   - `meta.json`: `{ "version": "1.0.0", "description": "10 to 200 plain characters", "author": "name or handle", "tags": ["sensor"] }`
2. Open a pull request. CI runs `node tools/registry.mjs check`. It must pass.
3. A maintainer reads it and merges. Libraries get read line by line; see below.
4. A maintainer publishes (see "Publishing").

## What CI refuses
- Anything `checkBoard` or `checkManifest` refuses when pasted into the app.
- Libraries that use networking, over the air updates, flash or partition access, radio, inline assembly, `system()`, token pasting (`##`), digraphs, or an `#include` that is not listed in the manifest or one of the library's own files.
- A bundled `library.json` with a build script, a source filter, extra dependencies, or build flags other than `-DNAME`.
- Dependencies that are not pinned: `owner/Name@1.2.3` (exact) or `https://github.com/owner/repo#<full 40 character commit>`.
- A changed entry that kept its version number (published versions never change) or went back to an older version.
- Two libraries that define the same instruction name.

## Boards that need libraries
A board may list `requires` (library ids, with an optional minimum `version` and default `settings`). After the user loads the board, the app offers to add those libraries. CI only **warns** (`WARN` lines) when a required library is not in this registry, is revoked, is older than the minimum, or when a `settings` key is not one the library declares. It never fails the check, because a board that works on its own should still publish.

## What CI does not prove
The lint is a tripwire, not a proof. C++ can't be proven safe by a script, and a careful author can write something that passes.
The real controls are that **a person reads every library before it is merged**, that versions are pinned so the code can't change afterwards, and that a bad entry can be pulled (below). Entries marked `REVIEW` in the CI output tripped a flag (storage access, a network looking dependency, bundled source, a git dependency): read those twice. A pinned dependency is still someone else's code, so open it at that version.

## Review checklist for a library
- Does each instruction do what its label says, and nothing else?
- Anything that runs when the rung is false, on its own, or on a timer?
- Does `off` leave outputs safe?
- Any blocking `delay()` or loop that waits?
- Dependencies: open each one at the pinned version.
- Bundled files: read all of them. No binary blobs (the app already refuses anything but source and JSON).

## Publishing
Only the holder of the signing key can publish; the app trusts nothing else.
Make the key once, and paste the printed public half into `REGISTRY_PUBKEY` in `helper/registry.mjs`:
```
node tools/registry.mjs keygen --out ~/espladder-registry-key.pem
```
To publish, merge the entries to `main` first, then on `main` with the latest pulled:
```
node tools/publish-registry.mjs --dry-run     # signs and checks everything, shows what would change, pushes nothing
node tools/publish-registry.mjs               # the same, then asks before pushing to the gh-pages branch
```
The script refuses to run unless this folder matches `origin/main` exactly, so what is signed is what was reviewed. It checks the new index against the one that is live (a published version never changes, versions never go backwards), checks the signature against the public key the app carries, and only ever adds a commit to `gh-pages`. GitHub Pages serves that branch at `REGISTRY_BASE`. Keep the private key off GitHub and out of CI, and back it up: if it is lost, every installed app has to be updated with a new key.

## Pulling a bad entry
Add it to `revoked.json` (`[{ "kind": "library", "id": "x", "version": "1.0.0", "reason": "..." }]`, version optional) and publish again. Apps stop listing it, refuse to install it, and can warn that an installed one was withdrawn. Each build has a higher index number than the last, and apps refuse to go backwards, so an old copy of the index can't bring it back.

## Repository settings that matter (GitHub)
Protect `main`: require a pull request and one approval, require the `registry` check, and don't let anyone (including admins) push directly. Turn on 2FA or passkeys for every maintainer.
