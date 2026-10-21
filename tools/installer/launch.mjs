// espLadder launcher. Runs under the bundled Node, from the tray program on Windows and the app on a Mac.
//   1. brings the firmware project in the user's data folder up to date (sync-firmware.mjs)
//   2. if an espLadder helper already answers on the port, just opens the browser on it
//   3. otherwise starts the helper in this process, then opens the browser
// It prints a few plain lines the tray program reads: DATA=<folder>, then READY, ALREADY-RUNNING or ERROR: <text>.
// Exit codes: 0 reused a running helper, 2 the port is taken by something else, 3 the firmware folder could not be prepared.
// Flags: --no-open (do not open the browser), --prepare (only bring the firmware folder up to date, then exit).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dataDir } from './paths.mjs';
import { syncFirmware } from './sync-firmware.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(APP, '..');
const PORT = +process.env.PORT || 9091;
const URL_ = `http://localhost:${PORT}`;
const noOpen = process.argv.includes('--no-open');
const DATA = dataDir({ root: ROOT });

fs.mkdirSync(path.join(DATA, 'logs'), { recursive: true });
const logFile = path.join(DATA, 'logs', 'launcher.log');
try { if (fs.statSync(logFile).size > 256 * 1024) fs.renameSync(logFile, logFile + '.old'); } catch { /* no log yet */ }
const say = (s) => { console.log(s); try { fs.appendFileSync(logFile, `${new Date().toISOString()} ${s}\n`); } catch { /* ignore */ } };
const die = (code, s) => { say(`ERROR: ${s}`); process.exit(code); };

// 'free' nothing is listening, 'espladder' a helper answers, 'other' something else holds the port
export function probe(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/env', headers: { Host: `localhost:${port}` }, timeout: 1500 }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; if (b.length > 20000) res.destroy(); });
      res.on('end', () => { try { resolve(JSON.parse(b).helper === true ? 'espladder' : 'other'); } catch { resolve('other'); } });
      res.on('error', () => resolve('other'));
    });
    req.on('timeout', () => { req.destroy(); resolve('other'); });
    req.on('error', (e) => resolve(e.code === 'ECONNREFUSED' ? 'free' : 'other'));
  });
}

function openBrowser(url) {
  if (noOpen || process.env.ESPLADDER_NO_OPEN) return;   // the variable is for tests and scripted installs
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { const c = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }); c.on('error', () => {}); c.unref(); } catch { /* the address is on screen in the tray tooltip */ }
}

say(`DATA=${DATA}`);
let sync;
try {
  sync = syncFirmware({ templateDir: path.join(APP, 'firmware-template'), targetDir: path.join(DATA, 'firmware'), backupDir: path.join(DATA, 'firmware-backups') });
} catch (e) { die(3, `Could not prepare the firmware folder in ${DATA}: ${e.message}`); }
if (sync.action !== 'current') say(`firmware ${sync.action}${sync.backup ? `, old copy saved in ${sync.backup}` : ''}`);

if (process.argv.includes('--prepare')) { say('PREPARED'); process.exit(0); }   // the installer uses this to fill the firmware folder, nothing else

const state = await probe(PORT);
if (state === 'espladder') { say('ALREADY-RUNNING'); openBrowser(URL_); process.exit(0); }
if (state === 'other') die(2, `Port ${PORT} is being used by another program, so espLadder cannot start. Close that program and try again.`);

process.env.ESPLADDER_FIRMWARE = path.join(DATA, 'firmware');
// EACCES on Windows means the port is held exclusively by another program or reserved by the system
const taken = (e) => e && (e.code === 'EADDRINUSE' || e.code === 'EACCES');
process.on('uncaughtException', (e) => die(taken(e) ? 2 : 1, taken(e) ? `Port ${PORT} is being used by another program (or reserved by Windows), so espLadder cannot start. Close that program or restart the computer and try again.` : String(e && e.stack || e)));
await import(pathToFileURL(path.join(APP, 'helper', 'serve.js')).href);
for (let i = 0; i < 50 && (await probe(PORT)) !== 'espladder'; i++) await new Promise((r) => setTimeout(r, 200));
if ((await probe(PORT)) !== 'espladder') die(1, 'The espLadder helper did not start.');
say('READY');
openBrowser(URL_);
