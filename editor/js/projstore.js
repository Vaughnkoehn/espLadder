// The project copy a board keeps (firmware 0.2.20 and newer).
//
// A board runs compiled bytecode. That has no tag names, comments, program names or library manifests, so the
// program on a board cannot be turned back into something you can edit. To make recovery exact, every program
// download is followed by a copy of the project file, which the board stores as one opaque blob (GET and
// POST /api/project). The board never looks inside it.
//
// Stored bytes: gzip of a JSON envelope { kind, v, crc, savedAt, name, project }. crc is the CRC of the program
// that was downloaded with it, so a copy that does not belong to the running program can be spotted. When the
// browser has no CompressionStream the envelope is stored as plain JSON; unpackProject accepts both.
//
// Passwords are NEVER stored on the board: boardCopy blanks them. It remembers that a password existed
// (net.passKept, net.wpassFor) so a project read back from a board does not make you retype anything: an empty
// password then means "keep the one the board already has" (see wifiText in netcfg.js).

export const PROJECT_FW = '0.2.20';  // firmware that has /api/project (firmware/src/main.cpp FW_VERSION)
const KIND = 'espladder-project';

// A plain copy of the project that is safe to leave on a board: no passwords, no "recovered" mark.
export function boardCopy(project) {
  const c = JSON.parse(JSON.stringify(project));
  delete c.recovered;
  if (c.net && typeof c.net === 'object') {
    if (c.net.pass) { c.net.pass = ''; c.net.passKept = true; }
    if (c.net.wpass) { c.net.wpass = ''; c.net.wpassFor = c.net.wssid || ''; }
  }
  return c;
}

const hasStreams = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function' && typeof Response === 'function' && typeof Blob === 'function';
async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function packProject(project, crc) {
  const env = { kind: KIND, v: 1, crc: crc >>> 0, savedAt: new Date().toISOString(), name: project.name || '', project: boardCopy(project) };
  const raw = new TextEncoder().encode(JSON.stringify(env));
  return hasStreams() ? pipe(raw, new CompressionStream('gzip')) : raw;
}

// Returns { project, crc, savedAt, name }. Throws an Error with a plain sentence when the bytes are not a project copy.
export async function unpackProject(bytes) {
  let u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u.length > 2 && u[0] === 0x1f && u[1] === 0x8b) {
    if (!hasStreams()) throw new Error('This browser cannot unpack the stored project (it has no DecompressionStream).');
    try { u = await pipe(u, new DecompressionStream('gzip')); } catch { throw new Error('The stored project is damaged and cannot be read.'); }
  }
  let env;
  try { env = JSON.parse(new TextDecoder().decode(u)); } catch { throw new Error('The stored project is damaged and cannot be read.'); }
  const p = env && env.kind === KIND ? env.project : null;
  if (!p || p.format !== 'esp32-ladder' || !Array.isArray(p.tags) || !(Array.isArray(p.programs) || Array.isArray(p.rungs))) throw new Error('The stored data is not an espLadder project.');
  return { project: p, crc: env.crc >>> 0, savedAt: env.savedAt || '', name: env.name || p.name || '' };
}

// The words the Read from controller dialog shows for what a board answered. info is GET /api/info.
//   { state: 'old' | 'none' | 'ok', text }
export function storedState(info) {
  if (!info || info.proj === undefined) return { state: 'old', text: `This board's firmware (${(info && info.fw) || 'unknown'}) cannot keep a copy of the project. Update it to ${PROJECT_FW} or newer (Controller > Firmware), then Download once: from then on the board holds the project and you can read it back.` };
  if (!info.proj) return { state: 'none', text: 'This board has no stored copy of a project. A copy is stored with every Download, so it was loaded before that existed, by something other than this editor, or the copy did not fit. Download your project once from the editor and the board will keep it.' };
  return { state: 'ok', text: '' };
}
