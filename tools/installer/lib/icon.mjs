// Draws the espLadder icon (a rounded slate square with a small ladder) and packs it as .ico and .icns. No dependencies.
import zlib from 'node:zlib';
import { crc32 } from './zip.mjs';

// the picture in unit coordinates: returns coverage 0..1 at a point, [r,g,b] of what is there
function shade(x, y) {
  const inRound = (() => { const r = 0.2, cx = Math.min(Math.max(x, r), 1 - r), cy = Math.min(Math.max(y, r), 1 - r); return (x - cx) ** 2 + (y - cy) ** 2 <= r * r; })();
  if (!inRound) return null;
  const rail = (x > 0.27 && x < 0.34 || x > 0.66 && x < 0.73) && y > 0.18 && y < 0.82;
  const rung = x > 0.3 && x < 0.7 && [0.32, 0.5, 0.68].some((c) => Math.abs(y - c) < 0.032);
  if (rail || rung) return [241, 245, 249];
  return [51, 65, 85];
}

export function renderPng(size) {
  const SS = 4, px = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
      const c = shade((i + (si + 0.5) / SS) / size, (j + (sj + 0.5) / SS) / size);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
    }
    const o = (j * size + i) * 4, n = SS * SS;
    px[o] = a ? Math.round(r / a) : 0; px[o + 1] = a ? Math.round(g / a) : 0; px[o + 2] = a ? Math.round(b / a) : 0; px[o + 3] = Math.round(255 * a / n);
  }
  return { size, rgba: px };
}
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
export function toPng({ size, rgba }) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let j = 0; j < size; j++) rgba.copy(raw, j * (size * 4 + 1) + 1, j * size * 4, (j + 1) * size * 4);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// classic icons use a bitmap, 256 uses a PNG
function toDib({ size, rgba }) {
  const hdr = Buffer.alloc(40); hdr.writeUInt32LE(40, 0); hdr.writeInt32LE(size, 4); hdr.writeInt32LE(size * 2, 8); hdr.writeUInt16LE(1, 12); hdr.writeUInt16LE(32, 14);
  const pix = Buffer.alloc(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const s = (j * size + i) * 4, d = ((size - 1 - j) * size + i) * 4; pix[d] = rgba[s + 2]; pix[d + 1] = rgba[s + 1]; pix[d + 2] = rgba[s]; pix[d + 3] = rgba[s + 3]; }
  return Buffer.concat([hdr, pix, Buffer.alloc(Math.ceil(size / 32) * 4 * size)]);
}
export function makeIco(sizes = [16, 24, 32, 48, 64, 256]) {
  const imgs = sizes.map((s) => { const im = renderPng(s); return { s, data: s >= 256 ? toPng(im) : toDib(im) }; });
  const head = Buffer.alloc(6 + 16 * imgs.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(imgs.length, 4);
  let off = head.length;
  imgs.forEach((im, k) => { const o = 6 + 16 * k; head[o] = im.s >= 256 ? 0 : im.s; head[o + 1] = im.s >= 256 ? 0 : im.s; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(im.data.length, o + 8); head.writeUInt32LE(off, o + 12); off += im.data.length; });
  return Buffer.concat([head, ...imgs.map((i) => i.data)]);
}
export function makeIcns() {
  const parts = [['ic07', 128], ['ic08', 256], ['ic09', 512]].map(([t, s]) => { const png = toPng(renderPng(s)); const h = Buffer.alloc(8); h.write(t, 0, 'ascii'); h.writeUInt32BE(png.length + 8, 4); return Buffer.concat([h, png]); });
  const body = Buffer.concat(parts); const h = Buffer.alloc(8); h.write('icns', 0, 'ascii'); h.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([h, body]);
}
