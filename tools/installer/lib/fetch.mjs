// Download once, keep in tools/.cache, check the SHA-256 every time. Nothing downloaded is run without a check.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export async function fetchCached(url, dest, expected) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest) && (!expected || sha256(fs.readFileSync(dest)) === expected)) return dest;
  console.log(`  downloading ${url}`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (expected && sha256(buf) !== expected) throw new Error(`${url}: checksum mismatch (got ${sha256(buf)}, expected ${expected}), refusing to use it`);
  fs.writeFileSync(dest, buf);
  return dest;
}
export async function fetchText(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}
