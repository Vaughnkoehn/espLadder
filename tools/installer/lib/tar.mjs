// Pulls one file out of a .tar.gz held in memory (used for the macOS Node tarballs). No dependencies.
import zlib from 'node:zlib';

export function extractFromTgz(tgz, wanted) {
  const tar = zlib.gunzipSync(tgz);
  let pos = 0, longName = null;
  while (pos + 512 <= tar.length) {
    const h = tar.subarray(pos, pos + 512);
    if (h.every((b) => b === 0)) break;
    const cstr = (a, b) => { const s = h.subarray(a, b); const z = s.indexOf(0); return s.subarray(0, z < 0 ? s.length : z).toString('utf8'); };
    let name = cstr(0, 100);
    const prefix = cstr(345, 500);
    if (prefix) name = `${prefix}/${name}`;
    const size = parseInt(cstr(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(h[156] || 48);
    const data = tar.subarray(pos + 512, pos + 512 + size);
    pos += 512 + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = data.toString('utf8').replace(/\0+$/, ''); continue; }   // GNU long name for the next entry
    if (type === 'x' || type === 'g') continue;                                              // pax headers carry nothing we need
    if (longName) { name = longName; longName = null; }
    if ((type === '0' || type === '\0') && name === wanted) return Buffer.from(data);
  }
  throw new Error(`${wanted} was not found in the archive`);
}
