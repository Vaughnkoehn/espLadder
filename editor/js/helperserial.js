// A serial port reached through the local helper (helper/serve.js, helper/serialbridge.py) instead of the browser.
// It offers just the part of the Web Serial port that usbprog.js and usbwifi.js use (open, setSignals, readable.getReader(),
// writable.getWriter(), close), so those two files work the same with either. This is what lets USB work in any browser
// or app window, not only Chrome and Edge.

const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (t) => { const s = atob(t); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const post = async (path, body) => {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: body ?? '' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !j.closed) throw new Error(j.error || `helper answered ${r.status}`);
  return j;
};

// Does the running helper have the serial bridge, and PlatformIO to run it? env is what helperEnv() returned.
export const helperSerialSupported = (env) => !!(env && env.serial && env.pio);

export class HelperPort {
  constructor(portName) { this.portName = portName; this.id = null; this.closed = true; }
  async open({ baudRate = 115200 } = {}) {
    const j = await post('/api/serial/open', JSON.stringify({ port: this.portName, baud: baudRate }));
    this.id = j.id; this.closed = false;
    const self = this;
    this.readable = { getReader: () => {
      let cancelled = false;
      return {
        async read() {
          while (!cancelled && !self.closed) {
            let j2;
            try { j2 = await post(`/api/serial/read?id=${self.id}&wait=1500`); } catch { self.closed = true; break; }
            if (j2.data) return { value: unb64(j2.data), done: false };
            if (j2.closed) { self.closed = true; break; }
          }
          return { done: true };
        },
        async cancel() { cancelled = true; },
        releaseLock() {},
      };
    } };
    this.writable = { getWriter: () => ({
      write: async (u8) => { const j2 = await post(`/api/serial/write?id=${self.id}`, b64(u8)); if (!j2.ok) throw new Error('the port closed'); },
      releaseLock() {},
    }) };
  }
  async setSignals() { /* the bridge already holds both lines low */ }
  async close() {
    if (this.closed && !this.id) return;
    this.closed = true;
    const id = this.id; this.id = null;
    if (id) try { await post(`/api/serial/close?id=${id}`); } catch { /* the helper is gone */ }
  }
}

// Which of the helper's ports is the board? wanted is the port picked beside Download, if any. Otherwise the only USB
// port that has a name; with several, the person must pick one. Resolves { port } or { error }.
export function chooseHelperPort(ports, wanted) {
  const list = Array.isArray(ports) ? ports : [];
  if (wanted) return list.some((p) => p.port === wanted) ? { port: wanted } : { error: `${wanted} is not plugged in. Refresh the port list beside Download.` };
  // macOS also lists Bluetooth and debug "ports" with no description; those are never the board
  const real = list.filter((p) => p.desc && p.desc !== 'n/a');
  if (real.length === 1) return { port: real[0].port };
  if (!real.length) return { error: 'No USB board found. Plug it in with a data cable, refresh the port list, and try again.' };
  return { error: 'More than one USB device is plugged in. Pick the board\'s port in the list beside Download.' };
}

const webSerial = () => typeof navigator !== 'undefined' && 'serial' in navigator && (typeof window === 'undefined' || window.isSecureContext !== false);
// Can this page reach a board over USB at all: through the helper (any browser or app window), or Web Serial (Chrome, Edge).
export const serialSupported = (env) => helperSerialSupported(env) || webSerial();

// The port to use, not yet opened. With the helper it is chosen from the helper's list (wanted = the port picked beside
// Download, or empty); without it the browser's own picker opens, which only works from a click, so call this first thing
// in a click handler. Resolves null when nobody picked, and throws an Error with words for the person when there is no
// board to use.
export async function pickSerialPort(env, wanted) {
  if (helperSerialSupported(env)) {
    let ports = [];
    try { const r = await fetch('/api/ports'); ports = r.ok ? await r.json() : []; } catch { /* the helper went away */ }
    const c = chooseHelperPort(ports, wanted);
    if (c.error) throw new Error(c.error);
    return new HelperPort(c.port);
  }
  if (!webSerial()) return null;
  try { return await navigator.serial.requestPort(); } catch { return null; }
}
