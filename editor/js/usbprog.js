// Loads a compiled program into a board over the USB cable, for a board that is not on a network.
// The firmware (main.cpp, serialProgLine) takes lines on its serial port and answers each one:
//   ESPLADDER-PROG BEGIN <length> <name as hex, or ->   -> READY
//   ESPLADDER-PROG DATA <offset> <hex>                  -> ACK <bytes so far>
//   ESPLADDER-PROG END                                  -> OK <crc>, or ERR <why>
// One chunk is sent and acknowledged at a time, so the board's small serial buffer never overflows.
// The port is reached through the local helper (helperserial.js), so any browser or app window works; with no helper the
// page falls back to Web Serial, which Chrome and Edge offer on localhost and https pages only.
import { serialSupported, pickSerialPort } from './helperserial.js';

export const PROG_USB_FW = '0.2.27';   // firmware that reads these lines
export const CHUNK_BYTES = 64;         // 128 hex characters a line, well inside the board's 256 byte serial buffer

const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
const nameHex = (s) => { const b = new TextEncoder().encode(String(s ?? '').slice(0, 32)); return b.length ? hex(b) : '-'; };

export const progUsbBegin = (len, name) => `ESPLADDER-PROG BEGIN ${len} ${nameHex(name)}\n`;
export const progUsbData = (off, chunk) => `ESPLADDER-PROG DATA ${off} ${hex(chunk)}\n`;
export const PROG_USB_END = 'ESPLADDER-PROG END\n';

// One board line to { kind: 'READY' | 'ACK' | 'OK' | 'ERR', n, crc, code }, or null for anything else the board prints.
export function parseProgLine(line) {
  const m = /^ESPLADDER-PROG (READY|ACK|OK|ERR)(?: (\S+))?$/.exec(String(line).trim());
  if (!m) return null;
  const [, kind, arg] = m;
  if (kind === 'ACK') return { kind, n: Number(arg) };
  if (kind === 'OK') return { kind, crc: Number(arg) };
  if (kind === 'ERR') return { kind, code: /^\d+$/.test(arg || '') ? Number(arg) : (arg || 'unknown') };
  return { kind };
}

export const PROG_ERR_TEXT = {
  size: 'The board refused the program size (24 bytes up to about 66 KB).',
  memory: 'The board has no free memory for a program this size. Restart it and try again.',
  format: 'The board could not read a line. Check the cable and try again.',
  order: 'The board lost a piece of the program on the way. Try again.',
  short: 'The board did not get the whole program. Try again.',
  none: 'The board was not expecting data. Try again.',
};

export const usbProgSupported = serialSupported;

// The board's port, not yet opened (see pickSerialPort). env is the helper's /api/env answer, wanted the port picked beside
// Download. Resolves null when none was picked; throws an Error with words when there is no board to use.
export const pickUsbPort = pickSerialPort;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Sends the program through a port from pickUsbPort. say(text) reports progress. Resolves { ok: true, crc } or { err, text }
// where err is the board's word or number (9 and 10 are library errors, see errText in app.js).
export async function sendProgramOverUsb(port, bytes, name, say = () => {}, timeoutMs = 20000) {
  if (!port) return { err: 'cancelled', text: 'No port was picked.' };
  if (!bytes || bytes.length < 24) return { err: 'input', text: 'There is no compiled program to send.' };
  let reader = null, writer = null;
  try {
    await port.open({ baudRate: 115200 });
    // both lines low keeps the cable from putting the board into its flashing mode
    try { await port.setSignals({ dataTerminalReady: false, requestToSend: false }); } catch { /* not every cable lets go of them */ }
    reader = port.readable.getReader();
    writer = port.writable.getWriter();
    const inbox = []; let wake = null, gone = false, buf = '';
    const dec = new TextDecoder();
    const poke = () => { if (wake) { const w = wake; wake = null; w(); } };
    const pump = (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const r = parseProgLine(buf.slice(0, i));
            buf = buf.slice(i + 1);
            if (r) { inbox.push(r); poke(); }
          }
        }
      } catch { /* the port went away */ }
      gone = true; poke();
    })();
    // the next reply of one of these kinds within ms, or null; replies of other kinds (a late READY) stay behind
    const next = async (kinds, ms) => {
      const t0 = Date.now();
      for (;;) {
        const k = inbox.findIndex((r) => kinds.includes(r.kind));
        if (k >= 0) return inbox.splice(k, 1)[0];
        const left = ms - (Date.now() - t0);
        if (gone || left <= 0) return null;
        await Promise.race([new Promise((res) => { wake = res; }), sleep(left)]);
      }
    };
    const send = (line) => writer.write(new TextEncoder().encode(line));
    const fail = (r) => ({ err: r.code, text: typeof r.code === 'number' ? '' : (PROG_ERR_TEXT[r.code] || `The board answered: ${r.code}.`) });
    const silent = { err: 'silent', text: `The board did not answer. It needs firmware ${PROG_USB_FW} or newer (Controller Properties, Firmware, Build and upload), and the port must be the board's.` };

    // opening a port can restart a board (the cable's DTR and RTS lines), so BEGIN is repeated while it boots
    say('Waiting for the board to answer over USB');
    let ready = null;
    const t0 = Date.now();
    while (!ready && Date.now() - t0 < timeoutMs) {
      try { await send(progUsbBegin(bytes.length, name)); } catch { break; }
      ready = await next(['READY', 'ERR'], 700);
    }
    if (!ready) return silent;
    if (ready.kind === 'ERR') return fail(ready);

    for (let off = 0; off < bytes.length; off += CHUNK_BYTES) {
      const line = progUsbData(off, bytes.subarray(off, Math.min(off + CHUNK_BYTES, bytes.length)));
      let r = null;
      for (let tries = 0; tries < 3 && !r; tries++) {   // a repeated chunk is acknowledged, never added twice
        await send(line);
        r = await next(['ACK', 'ERR'], 3000);
      }
      if (!r) return { err: 'timeout', text: 'The board stopped answering while the program was going over. Check the cable and try again.' };
      if (r.kind === 'ERR') return fail(r);
      say(`Sending the program over USB (${Math.min(100, Math.round(((off + CHUNK_BYTES) / bytes.length) * 100))}%)`);
    }
    say('Saving the program on the board');
    await send(PROG_USB_END);
    const end = await next(['OK', 'ERR'], 10000);
    if (!end) return { err: 'timeout', text: 'The board did not confirm the program. Check it with Controller > Check connection, or try again.' };
    if (end.kind === 'ERR') return fail(end);
    return { ok: true, crc: end.crc };
  } catch (e) {
    return { err: 'open', text: `Could not use the port: ${e && e.message ? e.message : e}. Close anything else using it (a serial monitor, another build).` };
  } finally {
    try { if (reader) { await reader.cancel(); reader.releaseLock(); } } catch { /* already gone */ }
    try { if (writer) writer.releaseLock(); } catch { /* already gone */ }
    try { await port.close(); } catch { /* the board restarted */ }
  }
}
