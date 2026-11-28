// Builds the espLadder installers into dist/installer/.
//   node tools/build_installer.mjs                 Windows installer + portable zip (what this machine can build)
//   node tools/build_installer.mjs --mac           also the two macOS zips (downloads Node for macOS, checked against nodejs.org's SHA-256 list)
//   node tools/build_installer.mjs --no-windows    only the macOS zips
// Options: --version 1.2.3 (default: package.json), --skip-tests, --no-download (never fetch anything, fail if a tool is missing)
// Environment: ESPLADDER_SIGN_CMD, a code signing command with $f where the file name goes, for example
//   signtool sign /fd sha256 /a /tr http://timestamp.digicert.com /td sha256 $f   (signs espLadder.exe and, through Inno, the setup and uninstaller; untested, no certificate here)
// Needs only Node and, for the Windows installer, Inno Setup 6 (downloaded once into tools/.cache) and the C# compiler that ships with Windows.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stageApp } from './installer/stage.mjs';
import { makeZip } from './installer/lib/zip.mjs';
import { extractFromTgz } from './installer/lib/tar.mjs';
import { fetchCached, fetchText, sha256 } from './installer/lib/fetch.mjs';
import { makeIco, makeIcns } from './installer/lib/icon.mjs';
import { compileMacApp, sealMacApp } from './installer/lib/macapp.mjs';
import { latestManifest } from './installer/lib/latest.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const I = path.join(repo, 'tools', 'installer');
const CACHE = path.join(repo, 'tools', '.cache');
const OUT = path.join(repo, 'dist', 'installer');
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const version = opt('--version') || JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).version;
const doWin = !flag('--no-windows') && process.platform === 'win32';
const doMac = flag('--mac');
const noDownload = flag('--no-download');
const INNO = { version: '6.7.3', url: 'https://github.com/jrsoftware/issrc/releases/download/is-6_7_3/innosetup-6.7.3.exe', signer: 'Pyrsys B.V.' };
const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
const step = (s) => console.log(`\n== ${s}`);
const run = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { encoding: 'utf8', ...o }); if (r.status !== 0) throw new Error(`${path.basename(cmd)} failed (${r.status}):\n${r.stdout || ''}${r.stderr || ''}`); return r.stdout; };
const ps = (script) => run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script]);
const outputs = [];
const write = (file, buf) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); outputs.push({ file, size: buf.length ?? fs.statSync(file).size, sha: sha256(buf) }); };

function listFiles(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const a = path.join(dir, e.name);
    if (e.isDirectory()) listFiles(a, base, out); else out.push({ abs: a, rel: path.relative(base, a).split(path.sep).join('/') });
  }
  return out;
}
const entriesOf = (dir, prefix, modeOf = () => 0o644) => listFiles(dir).map((f) => ({ name: `${prefix}${f.rel}`, data: fs.readFileSync(f.abs), mode: modeOf(f.rel) }));

function ensureInno() {
  for (const p of [path.join(CACHE, 'innosetup', 'ISCC.exe'), 'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe', path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Inno Setup 6', 'ISCC.exe')]) if (fs.existsSync(p)) return p;
  if (noDownload) throw new Error('Inno Setup 6 is not installed and --no-download was given');
  const exe = path.join(CACHE, `innosetup-${INNO.version}.exe`);
  console.log(`Inno Setup ${INNO.version} is needed (free, jrsoftware.org). Fetching it into ${path.relative(repo, CACHE)}`);
  return fetchCached(INNO.url, exe).then(() => {
    const sig = ps(`$s = Get-AuthenticodeSignature '${exe}'; "$($s.Status)|$($s.SignerCertificate.Subject)"`).trim();
    if (!sig.startsWith('Valid|') || !sig.includes(INNO.signer)) throw new Error(`The Inno Setup download is not signed by ${INNO.signer} (${sig}), not running it`);
    const dir = path.join(CACHE, 'innosetup');
    run(exe, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER', '/NOICONS', '/SP-', '/TASKS=', `/DIR=${dir}`]);
    return path.join(dir, 'ISCC.exe');
  });
}

function signFile(file) {
  const cmd = process.env.ESPLADDER_SIGN_CMD;
  if (!cmd) return;
  run('cmd', ['/c', cmd.replace(/\$f/g, `"${file}"`)], { windowsVerbatimArguments: true });
  console.log(`  signed ${path.basename(file)}`);
}

// ---------------------------------------------------------------------------------------------------------------
if (!doWin && !doMac) { console.log('Nothing to build: this is not Windows and --mac was not given.'); process.exit(1); }
console.log(`espLadder installer ${version}, Node ${process.version}`);

if (!flag('--skip-tests')) {
  step('Installer tests');
  const r = spawnSync(process.execPath, [path.join(repo, 'test', 'installer_test.mjs')], { encoding: 'utf8' });
  process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
  if (r.status !== 0) { console.error('The installer tests failed, nothing was built.'); process.exit(1); }
}

step('App folder (helper, editor, launcher, clean firmware project)');
const STAGE = path.join(OUT, 'stage');
fs.rmSync(OUT, { recursive: true, force: true });
const app = await stageApp({ repo, out: path.join(STAGE, 'app'), version });
console.log(`  firmware project id ${app.templateId}`);
const ico = makeIco();
fs.writeFileSync(path.join(STAGE, 'espLadder.ico'), ico);

if (doWin) {
  step('Windows');
  const win = path.join(STAGE, 'win');
  fs.mkdirSync(path.join(win, 'runtime'), { recursive: true });
  // the bundled Node, renamed so Task Manager and the firewall prompt say espLadder; the file is untouched, so its own signature stays valid
  const sig = ps(`$s = Get-AuthenticodeSignature '${process.execPath}'; "$($s.Status)|$($s.SignerCertificate.Subject)"`).trim();
  console.log(`  Node ${process.version} (${mb(fs.statSync(process.execPath).size)}), signature: ${sig.split('|')[0]}`);
  fs.copyFileSync(process.execPath, path.join(win, 'runtime', 'espLadder-helper.exe'));
  fs.cpSync(path.join(STAGE, 'app'), path.join(win, 'app'), { recursive: true });
  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  if (!fs.existsSync(csc)) throw new Error('The C# compiler that ships with Windows was not found at ' + csc);
  run(csc, ['-nologo', '-target:winexe', '-optimize+', `-out:${path.join(win, 'espLadder.exe')}`, `-win32icon:${path.join(STAGE, 'espLadder.ico')}`, '-reference:System.Windows.Forms.dll', '-reference:System.Drawing.dll', path.join(I, 'EspLadder.cs')]);
  console.log('  espLadder.exe (tray launcher) compiled');
  signFile(path.join(win, 'espLadder.exe'));
  fs.copyFileSync(path.join(I, 'README-windows.txt'), path.join(win, 'README.txt'));

  step('Windows portable zip');
  const portable = [...entriesOf(win, 'espLadder/'), { name: 'espLadder/portable.txt', data: Buffer.from('While this file is here, espLadder keeps its firmware folder and files in the data folder next to this one instead of in your user profile.\r\n') }];
  write(path.join(OUT, `espLadder-${version}-windows-portable.zip`), makeZip(portable));
  console.log(`  ${mb(outputs.at(-1).size)}`);

  step('Windows installer (Inno Setup)');
  const iscc = await ensureInno();
  const args = [`/DAppVersion=${version}`, `/DSourceDir=${win}`, `/DOutDir=${OUT}`, `/DOutName=espLadder-Setup-${version}`, `/DIconFile=${path.join(STAGE, 'espLadder.ico')}`, '/Q'];
  if (process.env.ESPLADDER_SIGN_CMD) args.push('/DSignCmd=1', `/Ssign=${process.env.ESPLADDER_SIGN_CMD.replace(/\$f/g, '$f')}`);
  run(iscc, [...args, path.join(I, 'espLadder.iss')]);
  const setup = path.join(OUT, `espLadder-Setup-${version}.exe`);
  outputs.push({ file: setup, size: fs.statSync(setup).size, sha: sha256(fs.readFileSync(setup)) });
  console.log(`  ${mb(outputs.at(-1).size)}`);
}

if (doMac) {
  step('macOS');
  const sums = await fetchText(`https://nodejs.org/dist/${process.version}/SHASUMS256.txt`);
  const icns = makeIcns();
  // The native window needs swiftc (a Mac with Xcode or the Command Line Tools). Without it the old shell launcher
  // is used, which opens a browser window instead.
  const plistFor = (native) => fs.readFileSync(path.join(I, 'mac', native ? 'Info-app.plist' : 'Info.plist'), 'utf8').replaceAll('@VERSION@', version);
  for (const arch of ['arm64', 'x64']) {
    const name = `node-${process.version}-darwin-${arch}.tar.gz`;
    const line = sums.split('\n').find((l) => l.endsWith(`  ${name}`));
    if (!line) throw new Error(`${name} is not in nodejs.org's checksum list`);
    if (noDownload && !fs.existsSync(path.join(CACHE, name))) throw new Error(`${name} is not cached and --no-download was given`);
    const tgz = await fetchCached(`https://nodejs.org/dist/${process.version}/${name}`, path.join(CACHE, name), line.split(/\s+/)[0]);
    const node = extractFromTgz(fs.readFileSync(tgz), `node-${process.version}-darwin-${arch}/bin/node`);
    console.log(`  ${arch}: Node ${mb(node.length)}, checksum verified`);
    const R = 'espLadder/espLadder.app/Contents/';
    const exec = (rel) => rel.endsWith('.sh') ? 0o755 : 0o644;
    const mac = (f) => fs.readFileSync(path.join(I, 'mac', f));
    const native = compileMacApp(arch);
    console.log(`  ${arch}: ${native ? 'native window (WebKit)' : 'NO swiftc on this machine: using the browser-window launcher'}`);
    const plist = plistFor(!!native);
    const entries = [
      { name: R + 'Info.plist', data: Buffer.from(plist) },
      { name: R + 'MacOS/espLadder', data: native || mac('espLadder.sh'), mode: 0o755 },
      { name: R + 'Resources/espLadder.icns', data: icns },
      { name: R + 'Resources/runtime/node', data: node, mode: 0o755 },
      ...entriesOf(path.join(STAGE, 'app'), R + 'Resources/app/', exec),
      { name: 'espLadder/Quit espLadder.command', data: mac('Quit.command'), mode: 0o755 },
      { name: 'espLadder/Install firmware tools (PlatformIO).command', data: mac('InstallFirmwareTools.command'), mode: 0o755 },
      { name: 'espLadder/README.txt', data: mac('README.txt') },
    ];
    // A native app has to be sealed or macOS calls it damaged (see lib/macapp.mjs). The browser-launcher fallback is a
    // plain script and needs nothing.
    let finalEntries = entries;
    if (native) {
      finalEntries = sealMacApp(entries, R.replace(/Contents\/$/, ''));
      if (!finalEntries) throw new Error('This Mac build needs codesign to seal the app (Xcode or the Command Line Tools). Without it macOS reports the app as damaged.');
      console.log(`  ${arch}: app sealed and verified`);
    }
    write(path.join(OUT, `espLadder-${version}-mac-${arch}.zip`), makeZip(finalEntries));
    console.log(`  ${arch}: ${mb(outputs.at(-1).size)}`);
  }
}

fs.rmSync(STAGE, { recursive: true, force: true });
write(path.join(OUT, 'SHA256SUMS.txt'), Buffer.from(outputs.filter((o) => !o.file.endsWith('SHA256SUMS.txt')).map((o) => `${o.sha}  ${path.basename(o.file)}`).join('\n') + '\n'));
// latest.json: the one file an installed espLadder reads to find out a newer version is out (helper/update.mjs).
// Releasing is uploading everything in dist/installer to the release, this file included. The addresses in it are
// where the files will be once uploaded, so --base-url is what to change if they go anywhere else. The release
// workflow builds the Windows and Mac files in separate jobs and writes the combined one with tools/make_latest.mjs.
{
  const entries = outputs.map((o) => ({ name: path.basename(o.file), sha: o.sha, size: o.size })).filter((e) => !/^(SHA256SUMS\.txt|latest\.json)$/.test(e.name));
  const { manifest, missing } = latestManifest({ version, base: opt('--base-url'), entries });
  write(path.join(OUT, 'latest.json'), Buffer.from(JSON.stringify(manifest, null, 1) + '\n'));
  if (missing.length) console.log(`  NOTE: latest.json has no ${missing.join(', ')}. A copy of that kind will be told there is no download for it. Build with --mac to include the Mac zips.`);
}

step('Done');
for (const o of outputs) console.log(`  ${path.relative(repo, o.file)}  ${mb(o.size)}`);
