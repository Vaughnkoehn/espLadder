// Compiles the native Mac shell (installer/mac/EspLadderApp.swift) with the swiftc that comes with Xcode or the
// Command Line Tools. Only possible on a Mac; elsewhere compileMacApp returns null and the installer builder falls
// back to the shell-script launcher (installer/mac/espLadder.sh), which opens a browser window instead.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'mac', 'EspLadderApp.swift');
export const MIN_MACOS = '13.5';

export function haveSwiftc() {
  return process.platform === 'darwin' && spawnSync('xcrun', ['--find', 'swiftc'], { encoding: 'utf8' }).status === 0;
}

// arch is 'arm64' or 'x64'. Returns the executable's bytes, or null when this machine cannot compile it.
export function compileMacApp(arch) {
  if (!haveSwiftc()) return null;
  const target = `${arch === 'x64' ? 'x86_64' : 'arm64'}-apple-macos${MIN_MACOS}`;
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'espladder-swift-')), 'espLadder');
  const r = spawnSync('xcrun', ['swiftc', '-O', '-swift-version', '5', '-target', target, '-o', out, SRC], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`swiftc failed for ${target}:\n${r.stderr || r.stdout}`);
  const bytes = fs.readFileSync(out);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
  return bytes;
}
