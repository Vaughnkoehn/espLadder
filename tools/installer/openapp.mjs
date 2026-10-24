// espLadder: opens the editor in a window of its own instead of a browser tab.
//
// Chrome, Edge and the other Chromium browsers take --app=<url>, which gives a plain window: no address bar,
// no tabs, no bookmarks bar, and its own taskbar icon. Nothing extra is installed and no second browser profile
// is made, so this costs nothing and can be turned off again with one environment variable.
//
// It only ever does this with the browser that is ALREADY the default for http links, which is the same browser
// a tab would have opened in. That part matters: the editor keeps the open project, custom boards, the theme, the
// remembered device addresses and the console setting in that browser's localStorage, so opening a DIFFERENT
// browser would look to the user as though the work had been lost. When the default browser is not a Chromium one
// (Firefox, Safari), nothing changes and a normal tab opens, exactly as it did before.
//
//   node openapp.mjs [url]      open the editor (default http://localhost:9091)
//
// Environment:
//   ESPLADDER_NO_OPEN   open nothing at all (tests and scripted installs)
//   ESPLADDER_BROWSER   "tab" to always open a plain browser tab, or the full path of a Chromium browser to use
//                       for the window (this is how to get a window when the default browser is Firefox)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dataDir } from './paths.mjs';

export const DEFAULT_URL = 'http://localhost:9091';
// Only the first window ever gets a size. After that the browser remembers what the user dragged it to, and
// passing a size every time would undo that.
export const FIRST_SIZE = '1500,950';

// ---------- which browser is the default, per platform ----------

// Windows writes the user's choice of browser as a ProgId. Chromium browsers register one of these.
const WIN_PROGIDS = [
  [/^ChromeHTML/i, 'chrome.exe'],
  [/^MSEdge(HTM|DHTML)/i, 'msedge.exe'],
  [/^BraveHTML/i, 'brave.exe'],
  [/^VivaldiHTM/i, 'vivaldi.exe'],
  [/^Opera(GX)?Stable/i, 'opera.exe'],
];
// A ProgId this does not know (FirefoxURL, the old AppX Edge, anything else) gives '', which means a plain tab.
export function winExeForProgId(progId) {
  const hit = WIN_PROGIDS.find(([re]) => re.test(String(progId || '').trim()));
  return hit ? hit[1] : '';
}

// macOS records the default handler as a bundle id. The binary inside each bundle takes the same --app flag.
const MAC_BUNDLES = [
  [/^com\.google\.chrome/i, 'Google Chrome.app/Contents/MacOS/Google Chrome'],
  [/^com\.microsoft\.edgemac/i, 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
  [/^com\.brave\.browser/i, 'Brave Browser.app/Contents/MacOS/Brave Browser'],
  [/^com\.vivaldi\.vivaldi/i, 'Vivaldi.app/Contents/MacOS/Vivaldi'],
];
export function macAppForBundle(id) {
  const hit = MAC_BUNDLES.find(([re]) => re.test(String(id || '').trim()));
  return hit ? hit[1] : '';
}

// Linux reports a .desktop file name.
const LINUX_DESKTOPS = [
  [/chromium/i, 'chromium'],
  [/chrome/i, 'google-chrome'],
  [/edge/i, 'microsoft-edge'],
  [/brave/i, 'brave-browser'],
  [/vivaldi/i, 'vivaldi'],
];
export function linuxBinForDesktop(name) {
  const hit = LINUX_DESKTOPS.find(([re]) => re.test(String(name || '').trim()));
  return hit ? hit[1] : '';
}

function run(cmd, args) {
  try {
    const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 4000 });
    return r.status === 0 && r.stdout ? r.stdout : '';
  } catch { return ''; }
}

// The full path of a browser exe on Windows. App Paths is where every browser registers itself, including
// per-user installs; the fixed folders below are only a safety net.
function winBrowserPath(exe) {
  const key = 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\' + exe;
  for (const root of ['HKCU', 'HKLM']) {
    const out = run('reg', ['query', root + '\\' + key, '/ve']);
    const m = out.match(/REG_(?:SZ|EXPAND_SZ)\s+(.+)/);
    const p = m ? m[1].trim().replace(/^"|"$/g, '') : '';
    if (p && fs.existsSync(p)) return p;
  }
  const folder = { 'chrome.exe': 'Google\\Chrome\\Application', 'msedge.exe': 'Microsoft\\Edge\\Application' }[exe];
  if (!folder) return '';
  for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) {
    if (!base) continue;
    const p = path.join(base, folder, exe);
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function macBrowserPath(rel) {
  for (const base of ['/Applications', path.join(os.homedir(), 'Applications')]) {
    const p = path.join(base, rel);
    if (fs.existsSync(p)) return p;
  }
  return '';
}

// The default browser, when it is one that takes --app. '' means "open a plain tab".
export function findAppBrowser({ platform = process.platform, env = process.env } = {}) {
  const forced = (env.ESPLADDER_BROWSER || '').trim();
  if (forced.toLowerCase() === 'tab') return '';
  if (forced) return fs.existsSync(forced) ? forced : '';

  if (platform === 'win32') {
    const out = run('reg', ['query', 'HKCU\\SOFTWARE\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http\\UserChoice', '/v', 'ProgId']);
    const m = out.match(/ProgId\s+REG_SZ\s+(.+)/);
    const exe = winExeForProgId(m ? m[1] : '');
    return exe ? winBrowserPath(exe) : '';
  }
  if (platform === 'darwin') {
    const plist = path.join(os.homedir(), 'Library', 'Preferences', 'com.apple.LaunchServices', 'com.apple.launchservices.secure.plist');
    let id = '';
    try {
      const list = JSON.parse(run('plutil', ['-convert', 'json', '-o', '-', plist])).LSHandlers || [];
      id = (list.find((h) => h && h.LSHandlerURLScheme === 'http') || {}).LSHandlerRoleAll || '';
    } catch { id = ''; }
    const rel = macAppForBundle(id);
    return rel ? macBrowserPath(rel) : '';
  }
  const bin = linuxBinForDesktop(run('xdg-settings', ['get', 'default-web-browser']));
  if (!bin) return '';
  const which = run('which', [bin]).trim().split('\n')[0];
  return which && fs.existsSync(which) ? which : '';
}

// ---------- what to run ----------

export function appCommand(browser, url, size = '') {
  const args = ['--app=' + url];
  if (size) args.push('--window-size=' + size);
  return { cmd: browser, args };
}

export function tabCommand(url, platform = process.platform) {
  if (platform === 'win32') return { cmd: 'rundll32', args: ['url.dll,FileProtocolHandler', url] };
  if (platform === 'darwin') return { cmd: 'open', args: [url] };
  return { cmd: 'xdg-open', args: [url] };
}

// The first window of all gets a sensible size, later ones keep whatever the user dragged them to.
// The mark lives in the user's data folder; if that cannot be written the size is simply skipped.
export function firstSize(root, env = process.env) {
  try {
    const mark = path.join(dataDir({ root, env }), 'appwindow.json');
    if (fs.existsSync(mark)) return '';
    fs.mkdirSync(path.dirname(mark), { recursive: true });
    fs.writeFileSync(mark, JSON.stringify({ firstOpened: new Date().toISOString(), size: FIRST_SIZE }, null, 1) + '\n');
    return FIRST_SIZE;
  } catch { return ''; }
}

// windowsHide puts SW_HIDE in the STARTUPINFO, and Chromium shows its FIRST window the way the STARTUPINFO
// says, so a browser started with it makes the app window and never shows it (the window is really there, with
// the right title, just invisible, which is exactly how this looked the first time it was tried). It is only
// wanted for the tab fallback, where it stops rundll32 flashing a console. Do not put it back on the browser.
export function spawnOptions(browser) {
  return { detached: true, stdio: 'ignore', windowsHide: !browser };
}

// Opens the editor. Returns 'window', 'tab' or 'none', which the launcher writes in its log.
export function openApp(url = DEFAULT_URL, { root, env = process.env, platform = process.platform } = {}) {
  if (env.ESPLADDER_NO_OPEN) return 'none';
  const browser = findAppBrowser({ platform, env });
  const { cmd, args } = browser ? appCommand(browser, url, firstSize(root, env)) : tabCommand(url, platform);
  try {
    const c = spawn(cmd, args, spawnOptions(browser));
    c.on('error', () => {});
    c.unref();
  } catch { return 'none'; }   // the address is on screen in the tray tooltip
  return browser ? 'window' : 'tab';
}

// Run straight from the tray program on Windows, which has no helper process of its own to ask.
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  console.log(openApp(process.argv[2] || DEFAULT_URL, { root: path.resolve(here, '..', '..') }));
}
