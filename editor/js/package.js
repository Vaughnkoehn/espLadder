// Program package format (LDR4), little endian.
//  0  "LDR4"
//  4  u8  version (4)
//  5  u8  reserved
//  6  u16 scanMs
//  8  u16 nSlots      data table slots in use
// 10  u16 nIn
// 12  u16 nOut
// 14  u16 nInit
// 16  u16 nProg
// 18  u16 codeLen
// 20  u16 nLib        library instances
// 22  u16 strLen      bytes of string constants
// 24  u16 nRetain     slot indices to save in NVS on the board
// 26  u16 retainPeriod  save period in seconds (0 = retain disabled)
// 28  nIn      * { u16 slot, u8 pin, u8 mode (0 none,1 pullup,2 pulldown), u8 invert }
//     nOut     * { u16 slot, u8 pin, u8 invert }
//     nInit    * { u16 slot, i32 value }          initial data table values (floats as raw bits)
//     nProg    * { u8 mode (0 scan,1 timer,2 start,3 call,4 off), u32 intervalMs, u16 offset, u16 length }
//     nLib     * { u8 nameLen, name bytes, u32 manifestHash, u8 nArgs, nArgs * i32 setting }
//     string constants (NUL terminated strings, operands refer to them by byte offset)
//     nRetain  * u16 slot index (slots to save and restore across power cycles via NVS)
//     code bytes (every program's routine, addressed by offset and length)
//     u32 crc32 (IEEE) of everything above
// Keep in sync with firmware/src/ladder_vm.cpp
// LDR3 (version 3, no retain fields) is still accepted by parsePackage for reading back old programs.

export const PKG_MAGIC = 'LDR4';
export const MODE_CODE = { scan: 0, timer: 1, start: 2, call: 3, off: 4 };

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function toHex(bytes) {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

export function fromHex(hex) {
  const out = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

// progs: [{ mode: 'scan'|..., intervalMs, code: Uint8Array }]
// retains: array of slot indices (u16) to persist in NVS across power cycles
// retainPeriod: save period in seconds (0 = retain disabled)
// Outputs LDR4 when retain is used, LDR3 otherwise (LDR3 is accepted by firmware < 0.2.21).
export function buildPackage({ scanMs, nSlots, inputs, outputs, inits, progs, libs = [], strings = new Uint8Array(0), retains = [], retainPeriod = 0 }) {
  const useV4 = retains.length > 0 || retainPeriod > 0;
  const hdrSize = useV4 ? 28 : 24;
  const codeLen = progs.reduce((a, p) => a + p.code.length, 0);
  const enc = new TextEncoder();
  const libBytes = libs.reduce((a, l) => a + 1 + enc.encode(l.name).length + 4 + 1 + l.args.length * 4, 0);
  const n = hdrSize + inputs.length * 5 + outputs.length * 4 + inits.length * 6 + progs.length * 9 + libBytes + strings.length + retains.length * 2 + codeLen + 4;
  const out = new Uint8Array(n);
  const dv = new DataView(out.buffer);
  if (useV4) { out.set([0x4c, 0x44, 0x52, 0x34], 0); out[4] = 4; } // LDR4
  else        { out.set([0x4c, 0x44, 0x52, 0x33], 0); out[4] = 3; } // LDR3
  dv.setUint16(6, scanMs, true);
  dv.setUint16(8, nSlots, true);
  dv.setUint16(10, inputs.length, true);
  dv.setUint16(12, outputs.length, true);
  dv.setUint16(14, inits.length, true);
  dv.setUint16(16, progs.length, true);
  dv.setUint16(18, codeLen, true);
  dv.setUint16(20, libs.length, true);
  dv.setUint16(22, strings.length, true);
  if (useV4) { dv.setUint16(24, retains.length, true); dv.setUint16(26, retainPeriod, true); }
  let p = hdrSize;
  for (const i of inputs) {
    dv.setUint16(p, i.bit, true);
    out[p + 2] = i.pin; out[p + 3] = i.mode; out[p + 4] = i.invert;
    p += 5;
  }
  for (const o of outputs) {
    dv.setUint16(p, o.bit, true);
    out[p + 2] = o.pin; out[p + 3] = o.invert;
    p += 4;
  }
  for (const i of inits) {
    dv.setUint16(p, i.slot, true);
    dv.setInt32(p + 2, i.value | 0, true);
    p += 6;
  }
  let off = 0;
  for (const pr of progs) {
    out[p] = MODE_CODE[pr.mode] ?? 0;
    dv.setUint32(p + 1, pr.intervalMs >>> 0, true);
    dv.setUint16(p + 5, off, true);
    dv.setUint16(p + 7, pr.code.length, true);
    off += pr.code.length;
    p += 9;
  }
  for (const l of libs) {
    const nb = enc.encode(l.name);
    out[p++] = nb.length; out.set(nb, p); p += nb.length;
    dv.setUint32(p, l.hash >>> 0, true); p += 4;
    out[p++] = l.args.length;
    for (const a of l.args) { dv.setInt32(p, a | 0, true); p += 4; }
  }
  out.set(strings, p); p += strings.length;
  for (const s of retains) { dv.setUint16(p, s, true); p += 2; }
  for (const pr of progs) { out.set(pr.code, p); p += pr.code.length; }
  dv.setUint32(p, crc32(out.subarray(0, p)), true);
  return out;
}

export function parsePackage(bytes) {
  if (bytes.length < 28) throw new Error('package too short');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(...bytes.subarray(0, 4));
  const isV4 = magic === 'LDR4' && bytes[4] === 4;
  const isV3 = magic === 'LDR3' && bytes[4] === 3;
  if (!isV4 && !isV3) throw new Error('bad magic');
  const crc = dv.getUint32(bytes.length - 4, true);
  if (crc !== crc32(bytes.subarray(0, bytes.length - 4))) throw new Error('bad crc');
  const scanMs = dv.getUint16(6, true), nSlots = dv.getUint16(8, true);
  const nIn = dv.getUint16(10, true), nOut = dv.getUint16(12, true), nInit = dv.getUint16(14, true), nProg = dv.getUint16(16, true);
  const nLib = dv.getUint16(20, true), strLen = dv.getUint16(22, true);
  const nRetain = isV4 ? dv.getUint16(24, true) : 0;
  const retainPeriod = isV4 ? dv.getUint16(26, true) : 0;
  let p = isV4 ? 28 : 24;
  const inputs = [], outputs = [], inits = [], progs = [];
  for (let i = 0; i < nIn; i++, p += 5) inputs.push({ bit: dv.getUint16(p, true), pin: bytes[p + 2], mode: bytes[p + 3], invert: bytes[p + 4] });
  for (let i = 0; i < nOut; i++, p += 4) outputs.push({ bit: dv.getUint16(p, true), pin: bytes[p + 2], invert: bytes[p + 3] });
  for (let i = 0; i < nInit; i++, p += 6) inits.push({ slot: dv.getUint16(p, true), value: dv.getInt32(p + 2, true) });
  const modes = ['scan', 'timer', 'start', 'call', 'off'];
  const tbl = [];
  for (let i = 0; i < nProg; i++, p += 9) tbl.push({ mode: modes[bytes[p]] ?? 'off', intervalMs: dv.getUint32(p + 1, true), off: dv.getUint16(p + 5, true), len: dv.getUint16(p + 7, true) });
  const libs = [];
  for (let i = 0; i < nLib; i++) {
    const nl = bytes[p++];
    const name = new TextDecoder().decode(bytes.subarray(p, p + nl)); p += nl;
    const hash = dv.getUint32(p, true); p += 4;
    const na = bytes[p++], args = [];
    for (let k = 0; k < na; k++, p += 4) args.push(dv.getInt32(p, true));
    libs.push({ name, hash, args });
  }
  const strings = bytes.slice(p, p + strLen); p += strLen;
  const retains = [];
  for (let i = 0; i < nRetain; i++, p += 2) retains.push(dv.getUint16(p, true));
  for (const t of tbl) progs.push({ mode: t.mode, intervalMs: t.intervalMs, code: bytes.slice(p + t.off, p + t.off + t.len) });
  return { scanMs, nSlots, inputs, outputs, inits, progs, libs, strings, retains, retainPeriod };
}
