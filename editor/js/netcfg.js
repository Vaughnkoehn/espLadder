// Device hotspot (access point) settings of a board: { mode, ssid, pass, ip, host, bake }.
// mode 0 = join my WiFi, hotspot only if that fails (default), 1 = hotspot only (standalone), 2 = both.
// Empty ssid / ip / host mean the board's defaults (espLadder-xxxx, 192.168.4.1, espladder-xxxxxx). Empty pass keeps the board's current one.
// The same rules are enforced by the firmware (applyApText in main.cpp).
export const NET_MODES = [
  'Join your WiFi, hotspot only if that fails',
  'Hotspot only (standalone)',
  'Both: join your WiFi and keep the hotspot on',
];
const PRINTABLE = /^[\x20-\x7e]*$/;
const ip4 = (s) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s || '')); if (!m) return null; const o = m.slice(1).map(Number); return o.some((x) => x > 255) ? null : o; };
const unicast = (o) => !!o && o[0] >= 1 && o[0] <= 223 && o[0] !== 127 && o[3] >= 1 && o[3] <= 254;
const toInt = (o) => ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
const maskOk = (o) => { if (!o) return false; const m = toInt(o), inv = (~m) >>> 0; return m !== 0 && ((inv & ((inv + 1) >>> 0)) >>> 0) === 0; };
export function checkNet(n = {}) {
  const bad = [];
  const mode = +(n.mode ?? 0);
  if (![0, 1, 2].includes(mode)) bad.push('Mode must be 0, 1 or 2.');
  const ssid = String(n.ssid || ''), pass = String(n.pass || ''), ip = String(n.ip || ''), host = String(n.host || '');
  if (ssid && (ssid.length > 32 || !PRINTABLE.test(ssid) || /["\\]/.test(ssid))) bad.push('Hotspot name: 1 to 32 plain characters, no quote or backslash.');
  if (pass && (pass.length < 8 || pass.length > 63 || !PRINTABLE.test(pass) || /["\\]/.test(pass))) bad.push('Password: 8 to 63 plain characters, no quote or backslash.');
  if (ip) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
    const o = m ? m.slice(1).map(Number) : null;
    if (!o || o.some((x) => x > 255) || o[0] < 1 || o[0] > 223 || o[0] === 127 || o[3] < 1 || o[3] > 254) bad.push('Board address must look like 192.168.4.1 (last number 1 to 254).');
  }
  if (host && !/^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/.test(host)) bad.push('Web name: lowercase letters, digits and dashes only, up to 32, not starting or ending with a dash.');
  // fixed address on the board's WiFi
  const fip = String(n.fip || ''), fgw = String(n.fgw || ''), fmask = String(n.fmask || ''), fdns = String(n.fdns || '');
  for (const [v, what] of [[fip, 'Fixed address'], [fgw, 'Gateway'], [fdns, 'DNS']]) if (v && !unicast(ip4(v))) bad.push(`${what} must look like 192.168.1.50 (last number 1 to 254).`);
  if (fmask && !maskOk(ip4(fmask))) bad.push('Subnet mask must look like 255.255.255.0.');
  const ws = String(n.wssid || ''), wp = String(n.wpass || '');
  if (ws && (ws.length > 32 || !PRINTABLE.test(ws) || /["\\]/.test(ws))) bad.push('WiFi SSID: 1 to 32 plain characters, no quote or backslash.');
  if (ws && wp && (wp.length < 8 || wp.length > 63 || !PRINTABLE.test(wp) || /["\\]/.test(wp))) bad.push('WiFi password: 8 to 63 plain characters, or empty for an open network.');
  if (n.fixed) {
    if (!fip || !fgw) bad.push('A fixed address needs the address and the gateway (your router).');
    else if (unicast(ip4(fip)) && unicast(ip4(fgw))) {
      const mk = maskOk(ip4(fmask)) ? toInt(ip4(fmask)) : toInt([255, 255, 255, 0]);
      if (((toInt(ip4(fip)) & mk) >>> 0) !== ((toInt(ip4(fgw)) & mk) >>> 0)) bad.push('The fixed address and the gateway must be on the same network (same first three numbers for a 255.255.255.0 mask).');
      if (fip === fgw) bad.push('The fixed address cannot be the gateway.');
    }
  }
  return bad;
}
// "key=value" lines for POST /api/ap and for EMBED_AP in the firmware build
// Address settings for the board's WiFi side (web name and fixed address). Never baked into a .bin: another network needs other numbers.
export function addrText(n = {}) {
  return [`host=${n.host || ''}`, `fixed=${n.fixed ? 1 : 0}`, `fip=${n.fip || ''}`, `fgw=${n.fgw || ''}`, `fmask=${n.fmask || ''}`, `fdns=${n.fdns || ''}`].join('\n') + '\n';
}
// The router login, sent together with addrText in one request. Empty ssid keeps the board's current WiFi. Never baked into a .bin.
export function wifiText(n = {}) {
  if (!n.wssid) return '';
  // A project read back from a board has no router password (the board's stored copy never holds one, see projstore.js).
  // Same network name and nothing typed means "keep the password the board has": send nothing, since an empty wpass
  // would set an open network.
  if (!n.wpass && n.wpassFor && n.wpassFor === n.wssid) return '';
  return `wssid=${n.wssid}\nwpass=${n.wpass || ''}\n`;
}
export function netText(n = {}) {
  const l = [`mode=${+(n.mode ?? 0)}`, `ssid=${n.ssid || ''}`, `ip=${n.ip || ''}`, `host=${n.host || ''}`];
  if (n.pass) l.push(`pass=${n.pass}`);
  return l.join('\n') + '\n';
}
