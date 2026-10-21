// Client for the local helper (helper/serve.js). Only available when the page is served by it.
export async function helperEnv() {
  try {
    const r = await fetch('/api/env');
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export async function helperPorts() {
  try {
    const r = await fetch('/api/ports');
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
}

// Streams text output of a POST to onText. Resolves with the exit code.
export async function helperStream(url, onText) {
  const r = await fetch(url, { method: 'POST' });
  if (!r.ok || !r.body) {
    onText(`Helper refused: ${r.status} ${await r.text()}\n`);
    return -1;
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let all = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const s = dec.decode(value, { stream: true });
    all += s;
    onText(s);
  }
  const m = /\[exit code (-?\d+)\]\s*$/.exec(all);
  return m ? +m[1] : -1;
}

// The app sets this: it writes a custom board's firmware settings before anything is built.
let beforeBuild = null;
export const setBeforeBuild = (f) => { beforeBuild = f; };
export async function boardApply(def) {
  const r = await fetch('/api/board/apply', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(def) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error('the running helper is older than this editor. Close it and start node helper/serve.js again');
  if (!r.ok) throw new Error(j.error || r.status);
}

// action: 'build' | 'upload'.
export async function helperRun(action, env, port, onText) {
  if (beforeBuild) await beforeBuild();
  const q = new URLSearchParams({ env });
  if (port) q.set('port', port);
  return helperStream(`/api/${action}?${q}`, onText);
}

const getJson = async (url) => { const r = await fetch(url); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; };
export async function libApply(glue) {
  const r = await fetch('/api/libs/apply', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ cpp: glue.cpp, header: glue.header, deps: glue.deps }) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 404) throw new Error('the running helper is older than this editor. Close it and start node helper/serve.js again');
  if (!r.ok) throw new Error(j.error || r.status);
}

// ---------- exports ----------
// Builds the firmware with files (under src/) in place, streams the log. Resolves with the exit code.
export async function exportBin(env, files, onText) {
  if (beforeBuild) await beforeBuild();
  const r = await fetch(`/api/export/bin?${new URLSearchParams({ env })}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ files }) });
  if (!r.ok || !r.body) { onText(`Helper refused: ${r.status} ${await r.text()}\n`); return -1; }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let all = '';
  for (;;) { const { value, done } = await reader.read(); if (done) break; const s = dec.decode(value, { stream: true }); all += s; onText(s); }
  const m = /\[exit code (-?\d+)\]\s*$/.exec(all);
  return m ? +m[1] : -1;
}
export async function exportBinFile(env) {
  const r = await fetch(`/api/export/bin/file?${new URLSearchParams({ env })}`);
  if (!r.ok) throw new Error('no binary');
  return r.blob();
}

// espLadder boards on the local network (the helper scans this computer's /24 networks)
export async function helperDiscover(extra) {
  try {
    const r = await fetch('/api/discover' + (extra ? '?extra=' + encodeURIComponent(extra) : ''));
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
}
