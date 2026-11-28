// Writes latest.json and SHA256SUMS.txt for the installer files already sitting in a folder.
//   node tools/make_latest.mjs --dir dist/installer --version 0.1.2 [--base-url https://.../download/v0.1.2]
// The release workflow builds the Windows files and the Mac files in separate jobs (a Mac needs a Mac for the
// native window), puts them in one folder, and runs this once so latest.json lists all of them.
import fs from 'node:fs';
import path from 'node:path';
import { KEYS, latestManifest, sumsText, sha256 } from './installer/lib/latest.mjs';

const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const dir = path.resolve(opt('--dir') || 'dist/installer');
const version = opt('--version');
if (!version) { console.error('--version is required'); process.exit(1); }
const entries = fs.readdirSync(dir).filter((n) => KEYS.some(([re]) => re.test(n))).sort().map((name) => {
  const buf = fs.readFileSync(path.join(dir, name));
  return { name, sha: sha256(buf), size: buf.length };
});
if (!entries.length) { console.error(`no installer files in ${dir}`); process.exit(1); }
const { manifest, missing } = latestManifest({ version, base: opt('--base-url'), entries });
fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), sumsText(entries));
fs.writeFileSync(path.join(dir, 'latest.json'), JSON.stringify(manifest, null, 1) + '\n');
for (const e of entries) console.log(`  ${e.name}  ${(e.size / 1048576).toFixed(1)} MB`);
if (missing.length) { console.error(`latest.json has no ${missing.join(', ')}`); process.exitCode = +(process.env.ESPLADDER_ALLOW_MISSING ? 0 : 2); }
