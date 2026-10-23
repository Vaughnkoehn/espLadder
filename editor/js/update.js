// Client for the helper's update endpoints (helper/update.mjs does the real work).
// Only the local app has these: the hosted artifact has no helper, and a copy run from the source folder has
// nothing to install over itself.

// { kind, version, canApply, auto, url, last } where kind is dev, windows, portable, mac or linux and
// last is the answer the once a day background check remembered, or null.
export async function updateInfo() {
  try {
    const r = await fetch('/api/update/info');
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// Asks the release address right now. Throws with the reason in plain words.
export async function updateCheck() {
  const r = await fetch('/api/update/check', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error('the running helper is older than this editor. Close it and start node helper/serve.js again');
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

// Where to look: an https address, or a folder on this computer (a build's own dist/installer, a share, a
// synced folder). The helper checks it before saving, so a typo is reported here and now.
export async function setUpdateSource(where) {
  const r = await fetch('/api/update/source', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: where });
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error('the running helper is older than this editor. Close it and start node helper/serve.js again');
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j.url;
}

export async function setAutoCheck(on) {
  const r = await fetch(`/api/update/auto?on=${on ? 1 : 0}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  if (!r.ok) throw new Error('that setting could not be saved');
}

// Downloads, checks the checksum and hands it to the installer, streaming its progress to onText.
// espLadder closes while this runs, so the last lines may never arrive: that is success, not a failure.
export async function updateApply(onText) {
  const r = await fetch('/api/update/apply', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => ({}));
    onText(`${j.error || `Helper refused: ${r.status}`}\n`);
    return -1;
  }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let all = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const s = dec.decode(value, { stream: true });
      all += s;
      onText(s);
    }
  } catch { /* the helper is being replaced under us, which is what was asked for */ }
  const m = /\[exit code (-?\d+)\]\s*$/.exec(all);
  return m ? +m[1] : -1;
}

// What a copy that cannot install over itself should do instead.
export const MANUAL = {
  portable: 'This is the portable copy. Download the new zip, unpack it somewhere new, then copy your data folder across if you keep it beside the program.',
  mac: 'On a Mac, download the new zip, quit espLadder with "Quit espLadder.command", then replace espLadder.app with the new one. Your files in ~/Library/Application Support/espLadder are kept.',
  linux: 'There is no Linux package yet. Run it from the source folder with node helper/serve.js.',
  dev: 'There is nothing to install over, so update it with git pull.',
};

// The Help menu label, which is where an update first shows itself.
export function updateMenuLabel(info) {
  const v = info && info.last && info.last.latest;
  return v ? `Check for updates... (${v} is out)` : 'Check for updates...';
}
