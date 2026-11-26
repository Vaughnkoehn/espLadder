// Builds a runnable espLadder.app for THIS Mac, for trying the native window without making the whole installer.
//   node tools/build_mac_app.mjs          writes dist/espLadder.app (no helper inside: it opens a window on a helper
//                                          you start yourself with `npm start`, see ESPLADDER_URL below)
//   open dist/espLadder.app               the window, with its own Dock icon
// The app looks for ESPLADDER_URL. A .app started from Finder has no environment, so this dev build is written with
// a tiny launcher that sets it; the real installer app (build_installer.mjs --mac) bundles Node and the helper instead.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compileMacApp } from './installer/lib/macapp.mjs';
import { makeIcns } from './installer/lib/icon.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).version;
const arch = os.arch() === 'x64' ? 'x64' : 'arm64';
const exe = compileMacApp(arch);
if (!exe) { console.error('This needs a Mac with Xcode or the Command Line Tools (xcode-select --install).'); process.exit(1); }

const app = path.join(repo, 'dist', 'espLadder.app');
fs.rmSync(app, { recursive: true, force: true });
fs.mkdirSync(path.join(app, 'Contents', 'MacOS'), { recursive: true });
fs.mkdirSync(path.join(app, 'Contents', 'Resources'), { recursive: true });
const plist = fs.readFileSync(path.join(repo, 'tools', 'installer', 'mac', 'Info-app.plist'), 'utf8').replaceAll('@VERSION@', version + '-dev');
fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), plist);
fs.writeFileSync(path.join(app, 'Contents', 'Resources', 'espLadder.icns'), makeIcns());
// the real binary is renamed and a small script sets ESPLADDER_URL, so a double click works without a terminal
const bin = path.join(app, 'Contents', 'MacOS');
fs.writeFileSync(path.join(bin, 'espLadder-bin'), exe, { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'espLadder'), '#!/bin/sh\nDIR="$(cd "$(dirname "$0")" && pwd)"\nESPLADDER_URL="${ESPLADDER_URL:-http://localhost:9091}" exec "$DIR/espLadder-bin"\n', { mode: 0o755 });
spawnSync('codesign', ['--force', '--deep', '-s', '-', app], { stdio: 'ignore' });
console.log(`Built ${path.relative(repo, app)} (${arch}). Start the helper with "npm start", then: open dist/espLadder.app`);
