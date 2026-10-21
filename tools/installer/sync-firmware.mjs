// Keeps the firmware project in the user's data folder in step with the one that shipped in this install.
//
// The helper builds from that folder and the editor writes into it (library glue, the LIBS and BOARD blocks of
// platformio.ini, board_custom.h, firmware/lib), so an upgrade must not simply overwrite it, and it must not leave
// it stale either (a stale copy means the wrong firmware gets built and flashed).
//
//   first run   copy the shipped project over
//   same build  do nothing
//   upgrade     back up the whole working folder, replace every file the app owns, keep what the user owns
//
// User owned (kept on upgrade): firmware/lib/ (only files that are missing are added), include/board_custom.h,
// src/lib_glue.cpp and .h, and the text between the LIBS-BEGIN/END and BOARD-BEGIN/END markers in platformio.ini.
// Everything else is app owned and is replaced; a file the user had edited is reported in firmware-upgrade-note.txt
// and its old version is in the backup folder. Files the new build no longer ships are removed, because PlatformIO
// compiles every file under src/ and a leftover one can break the build.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const STAMP = '.espladder-template.json';
const KEEP = new Set(['include/board_custom.h', 'src/lib_glue.cpp', 'src/lib_glue.h']);
export const userOwned = (rel) => KEEP.has(rel) || rel.startsWith('lib/');
const BLOCKS = ['LIBS', 'BOARD'];
const blockRe = (n) => new RegExp(`(; ${n}-BEGIN[^\\n]*\\n)([\\s\\S]*?)(\\s*; ${n}-END)`);
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.pio' || e.name === STAMP) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, base, out);
    else out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out.sort();
}

// platformio.ini with the machine written blocks emptied: what is left is the part the app owns
export const iniCore = (text) => BLOCKS.reduce((t, n) => t.replace(blockRe(n), (m, a, _inner, c) => a + c.trim()), text);
// the new ini, carrying over the user's text between each pair of markers; null when the old one has no markers
export function spliceIni(oldText, newText) {
  let out = newText, ok = true;
  for (const n of BLOCKS) {
    const o = oldText.match(blockRe(n));
    if (!o) { ok = false; continue; }
    // the new marker comment, then the old text and the old closing line, so the block stays laid out as the helper wrote it
    if (blockRe(n).test(out)) out = out.replace(blockRe(n), (m, a) => a + o[2] + o[3]); else ok = false;
  }
  return ok ? out : null;
}

const copy = (src, dest) => { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(src, dest); };
const stamp = (id, files, ini) => JSON.stringify({ id, files, ini, when: new Date().toISOString() }, null, 1);

// The shipped project is described by TEMPLATE.json next to it: { id, files: { rel: sha256 } } (written by the build).
export function syncFirmware({ templateDir, targetDir, backupDir, now = new Date() }) {
  const tpl = JSON.parse(fs.readFileSync(path.join(templateDir, 'TEMPLATE.json'), 'utf8'));
  const stampFile = path.join(targetDir, STAMP);
  const have = fs.existsSync(path.join(targetDir, 'platformio.ini'));
  const tplIni = fs.readFileSync(path.join(templateDir, 'platformio.ini'), 'utf8');
  const tplFiles = Object.keys(tpl.files);
  const iniHash = sha(iniCore(tplIni));

  if (!have) {
    for (const rel of tplFiles) copy(path.join(templateDir, rel), path.join(targetDir, rel));
    fs.writeFileSync(stampFile, stamp(tpl.id, tpl.files, iniHash));
    return { action: 'created', id: tpl.id };
  }

  let prior = null;
  try { prior = JSON.parse(fs.readFileSync(stampFile, 'utf8')); } catch { /* no stamp: a folder that was not made by this installer */ }
  if (prior && prior.id === tpl.id) return { action: 'current', id: tpl.id };

  // upgrade: back up first (everything except the build cache), so nothing the user had is ever lost
  const tag = `${prior ? prior.id : 'unknown'}-${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}`;
  const dest = path.join(backupDir, tag);
  for (const rel of walk(targetDir)) copy(path.join(targetDir, rel), path.join(dest, rel));

  const notes = [];
  const old = prior ? prior.files : {};
  for (const rel of tplFiles) {
    const from = path.join(templateDir, rel), to = path.join(targetDir, rel);
    const exists = fs.existsSync(to);
    if (rel === 'platformio.ini') {
      if (!exists) { copy(from, to); continue; }
      const cur = fs.readFileSync(to, 'utf8');
      if (prior && prior.ini && sha(iniCore(cur)) !== prior.ini) notes.push('platformio.ini: you had changed it outside the library and board blocks; your version is in the backup');
      const merged = spliceIni(cur, tplIni);
      if (merged === null) { notes.push('platformio.ini: the library or board markers were missing, so it was replaced by the new one; your version is in the backup'); fs.writeFileSync(to, tplIni); }
      else fs.writeFileSync(to, merged);
    } else if (userOwned(rel)) {
      if (!exists) copy(from, to);
    } else {
      if (exists && sha(fs.readFileSync(to)) !== (old[rel] || '') && sha(fs.readFileSync(to)) !== tpl.files[rel]) notes.push(`${rel}: you had changed it; your version is in the backup`);
      copy(from, to);
    }
  }
  // files the old build shipped and the new one does not
  for (const rel of Object.keys(old)) {
    if (tpl.files[rel] || userOwned(rel)) continue;
    const to = path.join(targetDir, rel);
    if (fs.existsSync(to)) { fs.unlinkSync(to); if (sha(fs.readFileSync(path.join(dest, rel))) !== old[rel]) notes.push(`${rel}: removed (no longer part of espLadder), it had been changed; your version is in the backup`); }
  }
  fs.writeFileSync(stampFile, stamp(tpl.id, tpl.files, iniHash));

  // keep the three newest backups
  try {
    const all = fs.readdirSync(backupDir).sort();
    for (const d of all.slice(0, Math.max(0, all.length - 3))) fs.rmSync(path.join(backupDir, d), { recursive: true, force: true });
  } catch { /* ignore */ }

  const noteFile = path.join(path.dirname(backupDir), 'firmware-upgrade-note.txt');
  const text = [`espLadder updated the firmware project at ${now.toISOString()}.`, `Before the change, a full copy (without the build cache) was saved in: ${dest}`, '', ...(notes.length ? ['Things to know:', ...notes.map((n) => `  - ${n}`)] : ['Nothing of yours was replaced: your libraries, board definition and library list were kept.'])].join('\n') + '\n';
  fs.writeFileSync(noteFile, text);
  return { action: 'upgraded', id: tpl.id, from: prior ? prior.id : null, backup: dest, notes };
}
