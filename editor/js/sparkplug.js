import { expandWords } from './mqtt.js';
// Sparkplug B (MQTT) settings: shared validation and topic names. Sparkplug B is an open specification (Eclipse Sparkplug).
// {base}, {name} and {client} work in the ids and in metric names (see expandWords in mqtt.js); a / in the base topic becomes _ there.
// The same rules are enforced by the firmware (sp_valid_id and sp_valid_host in firmware/src/sparkplug_core.h).
// Settings object: { on, group, node, device, plain, ntp }. Empty group and node mean the board's defaults, empty device means the
// tags are metrics of the edge node itself, empty ntp means no time sync (messages then carry no timestamps).
export const SP_ID_MAX = 39;
export const SP_DEF_GROUP = 'espLadder';
export const SP_DEF_NTP = 'pool.ntp.org';
export const SP_NS = 'spBv1.0';
const bytes = (s) => new TextEncoder().encode(s).length;   // the firmware limits are in bytes (UTF-8)

// Group, node and device ids: any text except + / # (reserved by the topic structure), no control characters, no quote or backslash.
export function spCheckId(s, what) {
  s = String(s ?? '');
  if (bytes(s) > SP_ID_MAX) return `${what}: at most ${SP_ID_MAX} characters (an accented letter counts as 2).`;
  if (/[\x00-\x1f\x7f+/#"\\]/.test(s)) return `${what}: no + / # " \\ and no control characters.`;
  return '';
}
export function spCheckHost(s) {
  s = String(s ?? '');
  if (bytes(s) > 47) return 'Time server: at most 47 characters.';
  if (!/^[A-Za-z0-9.-]*$/.test(s)) return 'Time server: letters, digits, dots and dashes only (empty = no time sync).';
  return '';
}
// Returns a list of problems, empty when the settings are fine.
export function spCheck(o = {}) {
  return [spCheckId(o.group, 'Group id'), spCheckId(o.node, 'Edge node id'), spCheckId(o.device, 'Device id'), spCheckHost(o.ntp)].filter(Boolean);
}
// Topic for a message type: NBIRTH NDEATH NDATA NCMD (node) or DBIRTH DDEATH DDATA DCMD (device, needs an id).
export function spTopic(type, group, node, device) {
  const t = [SP_NS, group, type, node];
  if (device) t.push(device);
  return t.join('/');
}
// A tag's metric name is its topic from the tag table. A leading / is dropped, then a leading {base}/ (the base topic is a plain MQTT
// idea). Other braces stay as typed. Mirrors sp_metric_name in firmware/src/sparkplug_core.h.
export const spMetricName = (topic, words) => { let t = String(topic || '').replace(/^\//, ''); if (t.startsWith('{base}/') && t.length > 7) t = t.slice(7); return words ? expandWords(t, words) : t; };
// Text for POST /api/mqtt. Empty group, node and device are sent as empty so the board falls back to its defaults.
export function spText(o = {}) {
  const c = (s) => String(s ?? '').replace(/[\r\n]/g, '').trim();
  return `sp=${o.on ? 1 : 0}\nspgroup=${c(o.group)}\nspnode=${c(o.node)}\nspdevice=${c(o.device)}\nspntp=${c(o.ntp)}\n`;
}
// The ids a board will use, with its defaults filled in (defaults come from GET /api/mqtt: spdefgroup, spdefnode).
export function spEffective(o = {}, defs = {}) {
  return { group: String(o.group || '').trim() || defs.group || SP_DEF_GROUP, node: String(o.node || '').trim() || defs.node || 'espLadder-xxxxxx', device: String(o.device || '').trim() };
}
// One line for the settings card: what the board is called to a receiving application. words ({ base, name, client }, optional) fills in
// the three braces words the way the board does.
export function spSummary(o = {}, defs = {}, words) {
  const e = spEffective(o, defs);
  if (words) for (const k of ['group', 'node', 'device']) e[k] = expandWords(e[k], words, true);
  return e.device ? `Tags appear as metrics of device "${e.device}" under edge node "${e.node}" in group "${e.group}".` : `Tags appear as metrics of edge node "${e.node}" in group "${e.group}".`;
}
// Status text from GET /api/mqtt.
export function spStatus(c = {}) {
  if (!c.sp) return '';
  return c.sponline ? ` Sparkplug B: online (bdSeq ${c.spbdseq}).` : ' Sparkplug B: on, not online yet (needs the broker connection).';
}
