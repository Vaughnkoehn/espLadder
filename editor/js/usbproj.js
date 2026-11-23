// Reads the project copy a board keeps (the same bytes GET /api/project gives over WiFi) through the USB cable, for a
// board that is not on a network. The firmware (main.cpp, serialProjLine) answers two requests:
//   ESPLADDER-PROJ INFO          -> ESPLADDER-PROJ INFO <has program 0|1> <program crc> <project bytes> <firmware>
//   ESPLADDER-PROJ GET <off> <n> -> ESPLADDER-PROJ DATA <off> <hex>      (or ESPLADDER-PROJ ERR format|range)
// One piece is asked for and answered at a time. The port comes from helperserial.js (the helper's serial bridge, or Web Serial).

export const PROJ_USB_FW = '0.2.28';   // firmware that answers these lines
export const PROJ_CHUNK = 192;         // bytes asked for at a time; the firmware's limit

export const projUsbInfo = () => 'ESPLADDER-PROJ INFO\n';
export const projUsbGet = (off, n) => `ESPLADDER-PROJ GET ${off} ${n}\n`;

// One board line to { kind: 'INFO', hasProgram, crc, proj, fw } | { kind: 'DATA', off, bytes } | { kind: 'ERR', code }, or null.
export function parseProjLine(line) {
  const t = String(line).trim();
  let m = /^ESPLADDER-PROJ INFO (\d) (\d+) (\d+) (\S+)$/.exec(t);
  if (m) return { kind: 'INFO', hasProgram: m[1] === '1', crc: Number(m[2]), proj: Number(m[3]), fw: m[4] };
  m = /^ESPLADDER-PROJ DATA (\d+) ((?:[0-9a-fA-F]{2})+)$/.exec(t);
  if (m) return { kind: 'DATA', off: Number(m[1]), bytes: Uint8Array.from(m[2].match(/../g), (h) => parseInt(h, 16)) };
  m = /^ESPLADDER-PROJ ERR (\S+)$/.exec(t);
  if (m) return { kind: 'ERR', code: m[1] };
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Reads the stored copy through a port from pickUsbPort. say(text) reports progress. Resolves
// { ok: true, info: { fw, crc, hasProgram, proj }, bytes } where info has the same fields GET /api/info has (proj = bytes stored,
// 0 for none, and bytes is null then), or { err, text }.
export async function readProjectOverUsb(port, say = () => {}, timeoutMs = 20000) {
  if (!port) return { err: 'cancelled', text: 'No port was picked.' };
  let reader = null, writer = null;
  try {
    await port.open({ baudRate: 115200 });
    try { await port.setSignals({ dataTerminalReady: false, requestToSend: false }); } catch { /* not every cable lets go of them */ }
    reader = port.readable.getReader();
    writer = port.writable.getWriter();
    const inbox = []; let wake = null, gone = false, buf = '';
    const dec = new TextDecoder();
    const poke = () => { if (wake) { const w = wake; wake = null; w(); } };
    (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const r = parseProjLine(buf.slice(0, i));
            buf = buf.slice(i + 1);
            if (r) { inbox.push(r); poke(); }
          }
        }
      } catch { /* the port went away */ }
      gone = true; poke();
    })();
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
    const silent = { err: 'silent', text: `The board did not answer. It needs firmware ${PROJ_USB_FW} or newer (Controller Properties, Firmware, Build and upload), and the port must be the board's.` };

    // opening a port can restart a board (the cable's DTR and RTS lines), so INFO is repeated while it boots
    say('Waiting for the board to answer over USB');
    let info = null;
    const t0 = Date.now();
    while (!info && Date.now() - t0 < timeoutMs) {
      try { await send(projUsbInfo()); } catch { break; }
      info = await next(['INFO', 'ERR'], 700);
    }
    if (!info || info.kind !== 'INFO') return silent;
    const out = { fw: info.fw, crc: info.crc, hasProgram: info.hasProgram, proj: info.proj };
    if (!info.proj) return { ok: true, info: out, bytes: null };

    const bytes = new Uint8Array(info.proj);
    for (let off = 0; off < info.proj; off += PROJ_CHUNK) {
      const n = Math.min(PROJ_CHUNK, info.proj - off);
      let r = null;
      for (let tries = 0; tries < 3 && !r; tries++) {   // asking again for the same piece is harmless
        await send(projUsbGet(off, n));
        r = await next(['DATA', 'ERR'], 3000);
        if (r && r.kind === 'DATA' && (r.off !== off || r.bytes.length !== n)) r = null;   // a late answer to an earlier ask
      }
      if (!r) return { err: 'timeout', text: 'The board stopped answering while the project was coming over. Check the cable and try again.' };
      if (r.kind === 'ERR') return { err: r.code, text: r.code === 'range' ? 'The stored project changed while it was being read. Try again.' : 'The board could not read a line. Check the cable and try again.' };
      bytes.set(r.bytes, off);
      say(`Reading the project over USB (${Math.min(100, Math.round(((off + n) / info.proj) * 100))}%)`);
    }
    return { ok: true, info: out, bytes };
  } catch (e) {
    return { err: 'open', text: `Could not use the port: ${e && e.message ? e.message : e}. Close anything else using it (a serial monitor, another build).` };
  } finally {
    try { if (reader) { await reader.cancel(); reader.releaseLock(); } } catch { /* already gone */ }
    try { if (writer) writer.releaseLock(); } catch { /* already gone */ }
    try { await port.close(); } catch { /* the board restarted */ }
  }
}
