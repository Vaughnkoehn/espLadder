// espLadder updates: finding out that a newer version exists, fetching it, and handing it to the installer.
//
// WHERE UPDATES COME FROM: one small JSON file (latest.json) written by tools/build_installer.mjs beside the
// installers it builds. The source is either an https address (publishing: upload dist/installer/* somewhere
// and leave latest.json next to them) or A FOLDER ON THIS COMPUTER, a share, or a synced folder. The folder
// case is the one to use while nothing is published: point it at this project's own dist/installer and that
// build output IS the release channel, with nothing uploaded and nothing made public. Set it in the editor
// (Help > Check for updates, "Where updates come from"), or with ESPLADDER_UPDATE_URL, or "url" in the data
// folder's update.json. The default is this project's GitHub release, which answers only while it is public.
//
// WHAT IS NEVER DONE: nothing is downloaded without the person pressing a button, and nothing downloaded is
// ever run unless its SHA-256 matches the one in the manifest. Both the manifest and the file must be https.
//
// WHAT CAN BE INSTALLED IN PLACE: the Windows install, because it has a setup program that already knows how to
// upgrade over a running copy, and the Mac app when it was started by its own native shell (the shell sets
// ESPLADDER_SHELL=1 for the helper): the helper prints UPDATE-RUN <zip> and the shell unpacks the zip, swaps the
// .app and opens it again. The portable zip, and a Mac copy started any other way, are told that a newer version
// is out and where to get it. installKind() is what says which of those a copy is.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const DEFAULT_URL = 'https://github.com/Vaughnkoehn/espLadder/releases/latest/download/latest.json';
export const MAX_BYTES = 250_000_000;        // a sane ceiling; the Windows setup is about 24 MB
export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
// The line the helper prints on stdout for the tray program to act on. The tray owns the job object that holds
// the helper, so it is the one process that can start the setup and let it outlive everything here.
export const RUN_LINE = 'UPDATE-RUN';

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ---------- versions ----------

// "v0.1.10" -> [0, 1, 10]. Anything that is not a number stops the list, so 1.2.3-beta reads as [1, 2, 3].
export function parseVersion(v) {
  const m = /^v?(\d+(?:\.\d+)*)/.exec(String(v || '').trim());
  return m ? m[1].split('.').map(Number) : null;
}
// Is a newer than b? A version with a suffix (0.2.0-beta) loses to the plain one, and equal versions are not newer.
export function newerThan(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d > 0;
  }
  // a suffix only counts when it is not more version digits, or 0.2.0 would look like it had one
  const pre = (v) => /^v?\d+(?:\.\d+)*([^0-9.].*)$/.exec(String(v).trim());
  const pa = pre(a), pb = pre(b);
  return !!pb && !pa;   // 0.2.0 beats 0.2.0-beta, and nothing beats 0.2.0
}

// ---------- which copy is this ----------

// app = the folder holding helper/ and editor/ (the repo in a dev copy, app/ in an install).
// 'dev' is a copy run from the source folder: it has no VERSION.json and nothing to update.
export function installKind({ app, platform = process.platform, env = process.env } = {}) {
  if (env.ESPLADDER_KIND) return env.ESPLADDER_KIND;            // tests only
  if (!app || !fs.existsSync(path.join(app, 'VERSION.json'))) return 'dev';
  if (fs.existsSync(path.join(path.resolve(app, '..'), 'portable.txt'))) return 'portable';
  if (platform === 'darwin') return 'mac';
  if (platform === 'win32') return 'windows';
  return 'linux';
}
export function appVersion(app) {
  try { return JSON.parse(fs.readFileSync(path.join(app, 'VERSION.json'), 'utf8')).version || ''; } catch { return ''; }
}
// Which file in the manifest belongs to this copy. null means there is nothing published for it.
export function assetKey(kind, arch = process.arch) {
  if (kind === 'windows') return 'windows-setup';
  if (kind === 'portable') return 'windows-portable';
  if (kind === 'mac') return arch === 'x64' ? 'mac-x64' : 'mac-arm64';
  return null;
}
// Which copies can replace themselves, see the note at the top. The Mac needs the native shell to do the swap.
export const canApply = (kind, env = process.env) => kind === 'windows' || (kind === 'mac' && env.ESPLADDER_SHELL === '1');

// ---------- the manifest ----------

const httpsOk = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);
export const PLAIN_NAME = /^[A-Za-z0-9._-]{1,120}$/;

// ---------- where to look ----------
// Two kinds of source. An https address is the published case. A FOLDER on this computer (or a share, or a
// synced folder) is the private case: point it at the dist/installer the build already writes and that folder
// is the release channel, with nothing uploaded anywhere and nothing to make public. Plain http is never
// allowed, because the checksums that make the rest of this safe would come from the same place as the file.
export function sourceKind(s) {
  const v = String(s || '').trim();
  if (!v) return 'bad';
  if (/^https:\/\//i.test(v)) return 'https';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(v) && !/^[a-zA-Z]:[\\/]/.test(v)) return 'bad';   // http://, ftp://, anything else
  return 'local';
}
// A local source may be the folder that holds latest.json, or latest.json itself.
export function localManifest(s) {
  const v = String(s).trim().replace(/^file:\/\//i, '');
  try { if (fs.statSync(v).isDirectory()) return path.join(v, 'latest.json'); } catch { /* not a folder */ }
  return v;
}
// Says plainly what is wrong with a source, or '' when it is usable. Used before one is saved.
export function checkSource(s) {
  const k = sourceKind(s);
  if (k === 'bad') return 'that is not an https address or a folder on this computer';
  if (k === 'https') return '';
  const given = String(s).trim().replace(/^file:\/\//i, '');
  if (!fs.existsSync(given)) return `there is nothing at ${given} on this computer`;
  const f = localManifest(s);
  if (!fs.existsSync(f)) return `there is no latest.json in ${path.dirname(f)} (build one with node tools/build_installer.mjs)`;
  return '';
}

// Everything here ends in a program that gets run, so it is checked hard and the first thing that is wrong is
// said plainly rather than guessed around. A local manifest may name its files by name instead of by address.
export function checkManifest(m, local = false) {
  const errors = [];
  if (!m || typeof m !== 'object') return ['the update file is not a JSON object'];
  if (m.product && m.product !== 'espLadder') errors.push(`the update file is for ${String(m.product).slice(0, 40)}, not espLadder`);
  if (!parseVersion(m.version)) errors.push('the update file has no version number');
  if (!m.files || typeof m.files !== 'object') errors.push('the update file lists no downloads');
  else for (const [k, f] of Object.entries(m.files)) {
    if (!f || typeof f !== 'object') { errors.push(`${k}: not a download entry`); continue; }
    const named = local && PLAIN_NAME.test(String(f.url || ''));
    if (!httpsOk(f.url) && !named) errors.push(`${k}: the address is missing or is not https`);
    if (!/^[a-f0-9]{64}$/i.test(String(f.sha256 || ''))) errors.push(`${k}: no SHA-256 checksum`);
    if (f.size !== undefined && (!Number.isInteger(f.size) || f.size <= 0 || f.size > MAX_BYTES)) errors.push(`${k}: the size is not believable`);
  }
  if (m.notesUrl && !httpsOk(m.notesUrl)) errors.push('the release notes address is not https');
  return errors;
}

// The file that belongs beside a local latest.json. The manifest written by the build names full addresses, so
// only the last part of one is used: the file has to be IN that folder, and a path cannot lead out of it.
export function localFileFor(file, manifestFile) {
  let name = String(file.url || '');
  if (/^https:\/\//i.test(name)) { try { name = path.basename(new URL(name).pathname); } catch { name = ''; } }
  if (!PLAIN_NAME.test(name)) return null;
  const abs = path.join(path.dirname(manifestFile), name);
  return fs.existsSync(abs) ? abs : null;
}

// ---------- settings and the remembered answer ----------
// update.json in the user's data folder: { url, auto, lastCheck, last }. "auto" is the once a day look at
// startup, which never downloads anything, it only lets the editor say an update is out.
export function settingsPath(data) { return path.join(data || os.tmpdir(), 'update.json'); }
export function readSettings(data) {
  let s = {};
  try { s = JSON.parse(fs.readFileSync(settingsPath(data), 'utf8')) || {}; } catch { s = {}; }
  const saved = s.url && sourceKind(s.url) !== 'bad' ? s.url : DEFAULT_URL;
  return { url: process.env.ESPLADDER_UPDATE_URL || saved, auto: s.auto !== false, lastCheck: +s.lastCheck || 0, last: s.last || null };
}
export function writeSettings(data, patch) {
  const s = { ...readSettings(data), ...patch };
  const out = { url: s.url, auto: s.auto, lastCheck: s.lastCheck, last: s.last };
  try { fs.mkdirSync(path.dirname(settingsPath(data)), { recursive: true }); fs.writeFileSync(settingsPath(data), JSON.stringify(out, null, 1) + '\n'); } catch { /* a read only data folder just means nothing is remembered */ }
  return s;
}
export const dueForCheck = (s, now = Date.now()) => s.auto && now - s.lastCheck >= CHECK_EVERY_MS;

// ---------- asking ----------

// Returns what the editor shows: the two versions, whether the new one is newer, and what could be done about it.
export async function checkForUpdate({ app, data, url, kind = null, arch = process.arch, fetchImpl = fetch } = {}) {
  const k = kind || installKind({ app });
  const current = appVersion(app);
  const where = url || readSettings(data).url;
  const src = sourceKind(where);
  if (src === 'bad') throw new Error('the update address is not an https address or a folder on this computer');
  const manifestFile = src === 'local' ? localManifest(where) : '';
  let m;
  try {
    if (src === 'local') {
      if (!fs.existsSync(manifestFile)) throw new Error(`there is no latest.json in ${path.dirname(manifestFile)} (build one with node tools/build_installer.mjs)`);
      m = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    } else {
      const res = await fetchImpl(where, { redirect: 'follow', headers: { Accept: 'application/json' } });
      if (res.status === 404) throw new Error('no update file was found at that address (if the releases are private, nothing here can reach them)');
      if (!res.ok) throw new Error(`the update address answered HTTP ${res.status}`);
      m = JSON.parse(await res.text());
    }
  } catch (e) {
    if (e instanceof SyntaxError) throw new Error('that update file is not readable JSON');
    throw e;
  }
  const errors = checkManifest(m, src === 'local');
  if (errors.length) throw new Error(errors[0]);
  const key = assetKey(k, arch);
  let file = key && m.files[key] ? { key, ...m.files[key] } : null;
  if (file && src === 'local') {
    const abs = localFileFor(file, manifestFile);
    if (!abs) throw new Error(`${path.basename(path.dirname(manifestFile))} has a latest.json for ${m.version} but the file it names is not in that folder`);
    file = { ...file, local: abs, size: file.size || fs.statSync(abs).size };
  }
  const out = {
    kind: k, current, latest: m.version, newer: newerThan(m.version, current),
    notes: typeof m.notes === 'string' ? m.notes.slice(0, 4000) : '', notesUrl: m.notesUrl || '',
    released: m.released || '', file, canApply: canApply(k) && !!file, checkedAt: Date.now(),
  };
  if (data) writeSettings(data, { lastCheck: out.checkedAt, last: out.newer ? out : null });
  return out;
}

// ---------- fetching the file ----------

// Downloads to dir and returns the path. Refuses anything whose SHA-256 is not the one the manifest gave, so
// nothing that is run afterwards came from the network unchecked. onProgress gets (bytesSoFar, total).
export async function downloadFile(file, dir, onProgress = () => {}, fetchImpl = fetch) {
  if (!/^[a-f0-9]{64}$/i.test(String(file && file.sha256 || ''))) throw new Error('that download has no checksum, so it will not be fetched');
  // A local source is a copy rather than a download, and gets exactly the same checksum gate.
  if (file.local) {
    const buf = fs.readFileSync(file.local);
    if (buf.length > MAX_BYTES) throw new Error('that file is far larger than an espLadder release, so it will not be used');
    const mine = sha256(buf);
    if (mine.toLowerCase() !== String(file.sha256).toLowerCase()) throw new Error(`${path.basename(file.local)} does not match the checksum in latest.json (the folder holds a different build), so it will not be used`);
    onProgress(buf.length, buf.length);
    fs.mkdirSync(dir, { recursive: true });
    const to = path.join(dir, path.basename(file.local));
    fs.writeFileSync(to, buf);
    return { path: to, bytes: buf.length, sha256: mine };
  }
  if (!httpsOk(file.url)) throw new Error('that download is not an https address');
  const res = await fetchImpl(file.url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`the download answered HTTP ${res.status}`);
  const total = file.size || +res.headers.get('content-length') || 0;
  if (total > MAX_BYTES) throw new Error('that download is far larger than an espLadder release, so it will not be fetched');
  const chunks = [];
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    got += value.length;
    if (got > MAX_BYTES) { reader.cancel().catch(() => {}); throw new Error('the download kept going past a believable size and was stopped'); }
    chunks.push(Buffer.from(value));
    onProgress(got, total);
  }
  const buf = Buffer.concat(chunks);
  const have = sha256(buf);
  if (have.toLowerCase() !== String(file.sha256).toLowerCase()) throw new Error(`the download does not match its checksum (expected ${file.sha256}, got ${have}), so it will not be used`);
  const name = path.basename(new URL(file.url).pathname) || 'espLadder-update';
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(name)) throw new Error('that download has an odd file name and was refused');
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, name);
  fs.writeFileSync(dest, buf);
  return { path: dest, bytes: buf.length, sha256: have };
}

// Old downloads, once a newer one has landed. Keeps the folder from growing a copy per release.
export function cleanOldDownloads(dir, keep) {
  try {
    for (const f of fs.readdirSync(dir)) {
      if (path.join(dir, f) === keep) continue;
      try { fs.unlinkSync(path.join(dir, f)); } catch { /* in use, leave it */ }
    }
  } catch { /* no folder yet */ }
}
