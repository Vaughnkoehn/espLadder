// Run with: node test/installer_test.mjs
// Tests the installer's own code: the zip writer, the firmware sync (first run, upgrade, what survives), the data folder rules,
// and the launcher end to end (stages the real app, starts it on a spare port, checks it serves, reuses, and refuses a taken port).
// tools/build_installer.mjs runs this first. test/run.js is separate and unchanged.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { makeZip } from '../tools/installer/lib/zip.mjs';
import { extractFromTgz } from '../tools/installer/lib/tar.mjs';
import { makeIco, makeIcns } from '../tools/installer/lib/icon.mjs';
import { syncFirmware, spliceIni, iniCore, STAMP } from '../tools/installer/sync-firmware.mjs';
import { dataDir } from '../tools/installer/paths.mjs';
import { stageApp, buildFirmwareTemplate } from '../tools/installer/stage.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passes = 0, fails = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('FAIL', msg); } };
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `espladder-inst-${n}-`));
const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const get = (f) => fs.readFileSync(f, 'utf8');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const cleanup = [];

// ---------- zip writer, read back by Python's own zipfile when Python is there ----------
{
  const entries = [
    { name: 'a/run.sh', data: Buffer.from('#!/bin/sh\necho hi\n'), mode: 0o755 },
    { name: 'a/data.bin', data: crypto.randomBytes(70000) },
    { name: 'a/zeros.txt', data: Buffer.alloc(100000) },
    { name: 'a/empty.txt', data: Buffer.alloc(0) },
    { name: 'a/näme ü.txt', data: Buffer.from('unicode') },
    { name: 'a/dir/', data: Buffer.alloc(0) },
  ];
  const d = tmp('zip'); cleanup.push(d);
  const zf = path.join(d, 't.zip'); fs.writeFileSync(zf, makeZip(entries));
  const py = ['python', 'python3', 'py'].find((c) => spawnSync(c, ['-I', '-c', 'pass']).status === 0);
  if (py) {
    const code = 'import zipfile,sys,hashlib,json\nz=zipfile.ZipFile(sys.argv[1])\nbad=z.testzip()\nout={"bad":bad,"items":{i.filename:[hashlib.sha256(z.read(i.filename)).hexdigest() if not i.is_dir() else "",(i.external_attr>>16)&0o777] for i in z.infolist()}}\nprint(json.dumps(out))';
    const r = spawnSync(py, ['-I', '-c', code, zf], { encoding: 'utf8' });
    let j = null; try { j = JSON.parse(r.stdout); } catch { /* reported below */ }
    ok(j && j.bad === null, `zip passes Python testzip (${r.stderr})`);
    if (j) for (const e of entries) {
      const got = j.items[e.name];
      ok(got !== undefined, `zip has ${e.name}`);
      if (got && !e.name.endsWith('/')) ok(got[0] === sha(e.data), `zip content of ${e.name}`);
      if (got && e.mode) ok(got[1] === e.mode, `zip mode of ${e.name} is ${got && got[1].toString(8)}`);
    }
  } else console.log('note: no Python found, zip read-back check skipped');
}

// ---------- tar.gz reader, against the system tar when there is one ----------
{
  const d = tmp('tar'); cleanup.push(d);
  put(path.join(d, 'src', 'pkg', 'bin', 'node'), 'NODEBINARY'); put(path.join(d, 'src', 'pkg', 'other'), 'x');
  const tarExe = process.platform === 'win32' ? path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';   // Windows' own bsdtar; Git's GNU tar does not take drive letters
  const r = spawnSync(tarExe, ['-czf', path.join(d, 't.tgz'), '-C', path.join(d, 'src'), 'pkg'], { encoding: 'utf8' });
  if (r.status === 0) {
    ok(extractFromTgz(fs.readFileSync(path.join(d, 't.tgz')), 'pkg/bin/node').toString() === 'NODEBINARY', 'tgz extract');
    let threw = false; try { extractFromTgz(fs.readFileSync(path.join(d, 't.tgz')), 'pkg/none'); } catch { threw = true; }
    ok(threw, 'tgz extract of a missing file throws');
  } else console.log(`note: tar failed, tgz check skipped (${r.error ? r.error.message : r.stderr})`);
}

// ---------- icons ----------
{
  const ico = makeIco(); ok(ico.readUInt16LE(2) === 1 && ico.readUInt16LE(4) === 6, 'ico has 6 images');
  const icns = makeIcns(); ok(icns.toString('ascii', 0, 4) === 'icns' && icns.readUInt32BE(4) === icns.length, 'icns header');
}

// ---------- data folder rules ----------
{
  ok(dataDir({ root: '/x', env: { ESPLADDER_DATA: path.resolve('/custom') }, platform: 'win32' }) === path.resolve('/custom'), 'override wins');
  ok(dataDir({ root: '/nope', env: { LOCALAPPDATA: 'C:\\L' }, platform: 'win32' }) === path.join('C:\\L', 'espLadder'), 'windows data folder');
  ok(dataDir({ root: '/nope', env: {}, platform: 'darwin', home: '/Users/u' }) === path.join('/Users/u', 'Library', 'Application Support', 'espLadder'), 'mac data folder');
  ok(dataDir({ root: '/nope', env: {}, platform: 'linux', home: '/home/u' }) === path.join('/home/u', '.local', 'share', 'espLadder'), 'linux data folder');
  const r = tmp('port'); cleanup.push(r); put(path.join(r, 'portable.txt'), '');
  ok(dataDir({ root: r, env: { LOCALAPPDATA: 'C:\\L' }, platform: 'win32' }) === path.join(r, 'data'), 'portable.txt keeps data beside the program');
}

// ---------- firmware sync ----------
const INI = (base, libs, board) => `[env]\nframework = arduino\n${base}lib_deps =\n    foo/Bar\n    ; LIBS-BEGIN (helper)\n${libs}    ; LIBS-END\n\n[env:one]\nboard = esp32dev\n\n; BOARD-BEGIN (helper)\n${board}; BOARD-END\n`;
function makeTemplate(dir, files) {
  fs.rmSync(dir, { recursive: true, force: true });
  const hashes = {};
  for (const [rel, text] of Object.entries(files)) { put(path.join(dir, rel), text); hashes[rel] = sha(Buffer.from(text)); }
  const id = sha(Buffer.from(JSON.stringify(Object.entries(hashes).sort()))).slice(0, 12);
  put(path.join(dir, 'TEMPLATE.json'), JSON.stringify({ id, files: hashes }));
  return id;
}
{
  const base = tmp('sync'); cleanup.push(base);
  const T = path.join(base, 'tpl'), F = path.join(base, 'data', 'firmware'), B = path.join(base, 'data', 'firmware-backups');
  const v1 = { 'platformio.ini': INI('', '', ''), 'src/main.cpp': 'main v1', 'src/old.cpp': 'old file', 'src/lib_glue.cpp': 'glue stub', 'include/board.h': 'board v1', 'include/board_custom.h': 'custom stub', 'lib/README.md': 'readme' };
  const id1 = makeTemplate(T, v1);
  const sync = () => syncFirmware({ templateDir: T, targetDir: F, backupDir: B });

  let r = sync();
  ok(r.action === 'created' && get(path.join(F, 'src/main.cpp')) === 'main v1' && fs.existsSync(path.join(F, STAMP)), 'first run copies the template');
  r = sync(); ok(r.action === 'current', 'same build changes nothing');

  // the user works: a library, a board definition, glue, a build cache, and an edit to main.cpp
  put(path.join(F, 'platformio.ini'), INI('', '    https://example.test/lib.git\n', '[env:mine]\nboard = esp32dev\n'));
  put(path.join(F, 'lib/MyLib/MyLib.h'), 'mine'); put(path.join(F, 'include/board_custom.h'), 'my board'); put(path.join(F, 'src/lib_glue.cpp'), 'my glue');
  put(path.join(F, '.pio/build/x/firmware.bin'), 'cache'); put(path.join(F, 'src/main.cpp'), 'main edited by user');

  const v2 = { 'platformio.ini': INI('upload_speed = 1\n', '', ''), 'src/main.cpp': 'main v2', 'src/new.cpp': 'new file', 'src/lib_glue.cpp': 'glue stub 2', 'include/board.h': 'board v2', 'include/board_custom.h': 'custom stub 2', 'lib/README.md': 'readme 2' };
  const id2 = makeTemplate(T, v2);
  r = sync();
  ok(r.action === 'upgraded' && r.from === id1 && r.id === id2, 'upgrade is detected');
  ok(get(path.join(F, 'src/main.cpp')) === 'main v2', 'app owned file is replaced (never a stale firmware)');
  ok(get(path.join(F, 'src/new.cpp')) === 'new file', 'new file arrives');
  ok(!fs.existsSync(path.join(F, 'src/old.cpp')), 'file the new build dropped is removed (it would still compile)');
  ok(get(path.join(F, 'include/board.h')) === 'board v2', 'board.h replaced');
  ok(get(path.join(F, 'lib/MyLib/MyLib.h')) === 'mine', 'user library survives');
  ok(get(path.join(F, 'lib/README.md')) === 'readme', 'lib/README.md is not overwritten');
  ok(get(path.join(F, 'include/board_custom.h')) === 'my board', 'custom board header survives');
  ok(get(path.join(F, 'src/lib_glue.cpp')) === 'my glue', 'library glue survives');
  ok(fs.existsSync(path.join(F, '.pio/build/x/firmware.bin')), 'build cache survives');
  const ini = get(path.join(F, 'platformio.ini'));
  ok(ini.includes('upload_speed = 1') && ini.includes('https://example.test/lib.git') && ini.includes('[env:mine]'), 'ini: new base text plus the user LIBS and BOARD blocks');
  ok(fs.existsSync(path.join(r.backup, 'src/main.cpp')) && get(path.join(r.backup, 'src/main.cpp')) === 'main edited by user' && !fs.existsSync(path.join(r.backup, '.pio')), 'backup holds the old files, not the cache');
  ok(r.notes.some((n) => n.startsWith('src/main.cpp')), 'an edited app file is reported');
  ok(get(path.join(base, 'data', 'firmware-upgrade-note.txt')).includes('src/main.cpp'), 'note file written');
  ok(sync().action === 'current', 'after an upgrade it is current');

  // a folder this installer did not make (no stamp): backed up, replaced, nothing lost
  fs.rmSync(path.join(F, STAMP)); put(path.join(F, 'src/main.cpp'), 'hand made');
  makeTemplate(T, { ...v2, 'src/main.cpp': 'main v3' });
  r = sync(); ok(r.action === 'upgraded' && get(path.join(F, 'src/main.cpp')) === 'main v3' && get(path.join(r.backup, 'src/main.cpp')) === 'hand made', 'folder with no stamp is backed up then replaced');

  // only the newest three backups are kept
  for (let i = 0; i < 5; i++) { makeTemplate(T, { ...v2, 'src/main.cpp': `main v${10 + i}` }); syncFirmware({ templateDir: T, targetDir: F, backupDir: B, now: new Date(Date.UTC(2030, 0, 1, 0, 0, i)) }); }
  ok(fs.readdirSync(B).length === 3, `three backups kept (${fs.readdirSync(B).length})`);

  // ini without markers is replaced and said so
  ok(spliceIni('[env]\nfoo\n', INI('', '', '')) === null, 'ini without markers cannot be spliced');
  ok(iniCore(INI('', 'x\n', 'y\n')) === iniCore(INI('', '', '')), 'iniCore ignores what is between the markers');
  ok(spliceIni(INI('', 'x\n', 'y\n'), INI('base\n', '', '')) === INI('base\n', 'x\n', 'y\n'), 'splice puts the user blocks into the new ini exactly as the helper wrote them');
  ok(spliceIni(INI('', '', ''), INI('base\n', '', '')) === INI('base\n', '', ''), 'splice of empty blocks is the new ini');
}

// ---------- the firmware project a new user gets is clean ----------
{
  const d = tmp('tpl'); cleanup.push(d);
  const t = await buildFirmwareTemplate(repo, path.join(d, 'fw'));
  const fw = path.join(d, 'fw');
  const ini = get(path.join(fw, 'platformio.ini'));
  const boards = JSON.parse(get(path.join(repo, 'editor/boards.json'))).boards;
  ok(boards.every((b) => b.pioEnv === 'esp32_wroom_da' || ini.includes(`[env:${b.pioEnv}]`)), 'every built-in board has its env in the template ini');
  ok(/; LIBS-BEGIN[^\n]*\n\s*; LIBS-END/.test(ini) && /; BOARD-BEGIN[^\n]*\n\s*; BOARD-END/.test(ini), 'template ini has empty LIBS and BOARD blocks');
  ok(!/secplus|AS5600|EspSoftwareSerial|esp32_wroom_da/.test(ini), 'no personal libraries or custom board in the template ini');
  ok(fs.readdirSync(path.join(fw, 'lib')).join() === 'README.md', 'firmware/lib holds only its README');
  ok(get(path.join(fw, 'src/lib_glue.h')).includes('LIB_JSON "{}"'), 'library glue is the empty one');
  {
    // Two files in src defining the glue link as a duplicate symbol and every build in the installed copy fails.
    const srcFiles = fs.readdirSync(path.join(fw, 'src'));
    const glue = srcFiles.filter((f) => f.endsWith('.cpp') && /\bint\s+lvm_lib_attach\s*\(/.test(get(path.join(fw, 'src', f))));
    ok(glue.join() === 'lib_glue.cpp', `the template ships exactly one library glue (found ${JSON.stringify(glue)})`);
  }
  ok(get(path.join(fw, 'src/embedded_program.h')).includes('EMBED_NAME') && get(path.join(fw, 'src/embedded_program.h')).includes('EMBED_LEN = 0'), 'embedded program is the empty one');
  ok(!get(path.join(fw, 'include/board_custom.h')).includes('BOARD_ID'), 'custom board header is a stub');
  ok(!fs.existsSync(path.join(fw, '.pio')), 'no build cache');
  ok(fs.existsSync(path.join(fw, 'src/main.cpp')) && fs.existsSync(path.join(fw, 'src/ladder_vm.cpp')), 'the firmware source is there');
  ok(Object.entries(t.files).every(([rel, h]) => sha(fs.readFileSync(path.join(fw, rel))) === h), 'TEMPLATE.json hashes match the files');
  ok(!/ratgdo|gdo|garage/i.test(Object.keys(t.files).join(' ')), 'no product specific library files shipped');
}

// ---------- shipped text rules: no em dashes anywhere the owner or a user reads ----------
{
  const files = ['launch.mjs', 'sync-firmware.mjs', 'paths.mjs', 'EspLadder.cs', 'espLadder.iss', 'install-platformio.ps1', 'install-platformio.sh', 'README-windows.txt', 'mac/README.txt', 'mac/espLadder.sh', 'mac/Quit.command', 'mac/InstallFirmwareTools.command'];
  const bad = files.filter((f) => get(path.join(repo, 'tools/installer', f)).includes('\u2014'));
  ok(bad.length === 0, `no em dashes in ${bad.join(', ')}`);
}

// ---------- the launcher, end to end ----------
const freePort = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const httpGet = (port, p, headers = {}, method = 'GET') => new Promise((res) => { const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { Host: `localhost:${port}`, ...headers }, timeout: 5000 }, (x) => { let b = ''; x.on('data', (d) => { b += d; }); x.on('end', () => res({ status: x.statusCode, body: b })); }); r.on('error', () => res({ status: 0, body: '' })); r.end(); });
const waitFor = (child, re, ms) => new Promise((res) => { let out = ''; const t = setTimeout(() => res({ ok: false, out }), ms); child.stdout.on('data', (d) => { out += d; if (re.test(out)) { clearTimeout(t); res({ ok: true, out }); } }); child.on('exit', () => { clearTimeout(t); res({ ok: re.test(out), out, exited: true }); }); });
const exited = (child, ms) => new Promise((res) => { if (child.exitCode !== null) return res(child.exitCode); const t = setTimeout(() => res(null), ms); child.on('exit', (c) => { clearTimeout(t); res(c); }); });
{
  const stage = tmp('stage'); cleanup.push(stage);
  await stageApp({ repo, out: path.join(stage, 'app'), version: '0.0.0-test' });
  const data = tmp('data'); cleanup.push(data);
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), ESPLADDER_DATA: data };
  delete env.ESPLADDER_FIRMWARE;
  const launch = path.join(stage, 'app', 'launcher', 'launch.mjs');
  const start = (extra = []) => spawn(process.execPath, [launch, '--no-open', ...extra], { env, cwd: stage });

  const prep = start(['--prepare']); const pr = await waitFor(prep, /PREPARED/, 15000);
  ok(pr.ok && fs.existsSync(path.join(data, 'firmware', 'platformio.ini')), '--prepare fills the firmware folder');
  ok((await exited(prep, 5000)) === 0 && (await httpGet(port, '/api/env')).status === 0, '--prepare exits and starts no server');

  const a = start(); const r1 = await waitFor(a, /^READY$/m, 20000);
  ok(r1.ok, `launcher reaches READY (${r1.out})`);
  const env1 = await httpGet(port, '/api/env');
  const j = (() => { try { return JSON.parse(env1.body); } catch { return {}; } })();
  ok(env1.status === 200 && j.helper === true, 'helper answers /api/env');
  ok(path.resolve(j.firmware) === path.join(data, 'firmware'), `helper builds from the data folder firmware (${j.firmware})`);
  const idx = await httpGet(port, '/');
  ok(idx.status === 200 && /<title>/i.test(idx.body), 'editor page is served');
  ok((await httpGet(port, '/js/app.js')).status === 200, 'editor script is served');
  ok((await httpGet(port, '/api/env', { Host: 'evil.example' })).status === 403, 'a wrong Host header is still refused');
  ok((await httpGet(port, '/api/libs/apply', { Origin: 'http://evil.example' }, 'POST')).status === 403, 'a wrong Origin on POST is still refused');
  ok((await httpGet(port, '/..%2f..%2fpackage.json')).status !== 200 || !/"private"/.test((await httpGet(port, '/..%2f..%2fpackage.json')).body), 'path traversal does not leave the editor folder');

  const b = start(); const r2 = await waitFor(b, /ALREADY-RUNNING/, 15000);
  ok(r2.ok && (await exited(b, 5000)) === 0, 'a second launch reuses the running helper and exits 0');

  // something else on the port: refuse, say so, exit 2
  const port2 = await freePort();
  const blocker = http.createServer((q, s) => { s.end('not espLadder'); }).listen(port2, '127.0.0.1');
  await new Promise((r) => blocker.once('listening', r));
  const c = spawn(process.execPath, [launch, '--no-open'], { env: { ...env, PORT: String(port2) }, cwd: stage });
  const r3 = await waitFor(c, /ERROR:/, 15000);
  ok(r3.ok && /Port \d+ is being used/.test(r3.out) && (await exited(c, 5000)) === 2, `a taken port gives a plain error and exit 2 (${r3.out.trim()})`);
  blocker.close();

  a.kill();
  await exited(a, 5000);
  let closed = false; for (let i = 0; i < 20 && !closed; i++) { closed = (await httpGet(port, '/api/env')).status === 0; if (!closed) await new Promise((r) => setTimeout(r, 200)); }
  ok(closed, 'stopping the launcher frees the port');
  ok(fs.existsSync(path.join(data, 'logs', 'launcher.log')), 'launcher writes a log');
}

for (const d of cleanup) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* temp */ } }
console.log(`${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
