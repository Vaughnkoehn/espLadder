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

// ---------- sealing the app ----------
// The native window is a Mach-O that the linker signs ad hoc on its own, which does not cover the rest of the .app
// (Info.plist, the bundled Node, the helper files). macOS then calls the whole app "damaged" ("code has no resources
// but signature indicates they must be present") and offers only Move to Trash. Signing the finished .app ad hoc
// seals all of it, so a downloaded copy gets the ordinary "unidentified developer" prompt with Open Anyway instead.
// Needs codesign (a Mac). Elsewhere the entries come back unchanged and the caller says so.
export const haveCodesign = () => process.platform === 'darwin' && spawnSync('xcrun', ['--find', 'codesign'], { encoding: 'utf8' }).status === 0;

// entries: [{ name, data, mode }] as build_installer lists them. appPrefix is the .app's folder inside the zip,
// e.g. 'espLadder/espLadder.app/'. Returns the same list with the app's files replaced by the signed ones.
export function sealMacApp(entries, appPrefix) {
  if (!haveCodesign()) return null;
  const top = appPrefix.split('/')[0];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'espladder-seal-'));
  try {
    for (const e of entries) {
      if (!e.name.startsWith(appPrefix)) continue;
      const f = path.join(dir, e.name);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, e.data, { mode: e.mode || 0o644 });
    }
    const app = path.join(dir, appPrefix.replace(/\/$/, ''));
    const r = spawnSync('xcrun', ['codesign', '--force', '--deep', '--sign', '-', app], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`codesign failed:\n${r.stderr || r.stdout}`);
    const v = spawnSync('xcrun', ['codesign', '--verify', '--deep', '--strict', app], { encoding: 'utf8' });
    if (v.status !== 0) throw new Error(`the sealed app does not verify:\n${v.stderr || v.stdout}`);
    const out = [];
    const walk = (d) => {
      for (const n of fs.readdirSync(d, { withFileTypes: true })) {
        const a = path.join(d, n.name);
        if (n.isDirectory()) walk(a);
        else if (n.isFile()) out.push({ name: path.relative(dir, a).split(path.sep).join('/'), data: fs.readFileSync(a), mode: fs.statSync(a).mode & 0o777 });
      }
    };
    walk(app);
    return [...entries.filter((e) => !e.name.startsWith(appPrefix)), ...out];
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
