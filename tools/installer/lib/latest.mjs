// latest.json and SHA256SUMS.txt: what an installed espLadder reads to find out a newer version is out
// (helper/update.mjs). Used by build_installer.mjs for a local build and by tools/make_latest.mjs, which the
// release job runs after the Windows and Mac jobs have each built their own files.
import crypto from 'node:crypto';

// Which manifest key a file name belongs to. Order matters only for readability.
export const KEYS = [
  [/^espLadder-Setup-.*\.exe$/, 'windows-setup'],
  [/-windows-portable\.zip$/, 'windows-portable'],
  [/-mac-arm64\.zip$/, 'mac-arm64'],
  [/-mac-x64\.zip$/, 'mac-x64'],
];
export const ALL_KEYS = KEYS.map((k) => k[1]);
export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// entries: [{ name, sha, size }]. Returns { manifest, missing } where missing lists the kinds with no file.
export function latestManifest({ version, base, entries, date = new Date() }) {
  const b = String(base || `https://github.com/Vaughnkoehn/espLadder/releases/download/v${version}`).replace(/\/+$/, '');
  const files = {};
  for (const e of entries) {
    const hit = KEYS.find(([re]) => re.test(e.name));
    if (hit) files[hit[1]] = { url: `${b}/${e.name}`, sha256: e.sha, size: e.size };
  }
  const manifest = {
    product: 'espLadder', version, released: date.toISOString().slice(0, 10),
    notes: '', notesUrl: `https://github.com/Vaughnkoehn/espLadder/releases/tag/v${version}`, files,
  };
  return { manifest, missing: ALL_KEYS.filter((k) => !files[k]) };
}
export const sumsText = (entries) => entries.map((e) => `${e.sha}  ${e.name}`).join('\n') + '\n';
