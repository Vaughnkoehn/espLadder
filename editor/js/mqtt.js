// Builds the MQTT tag map the device needs (see firmware/src/mqtt_core.h). Tags opt in with tag.mqtt = 'pub' | 'sub' | 'both'
// and an optional tag.topic (default: the tag name). Publish goes to {base}/{topic}, subscribe listens on {base}/{topic}/set.
// Three braces words work in every topic and name box: {base} the base topic, {name} the program name, {client} the client id
// (the Base topic box itself takes {name} and {client}, not {base}). Mirrors mqtt_expand in firmware/src/mqtt_core.h.
import { slotBase } from './model.js';

export const MQTT_MODES = [['', 'off'], ['pub', 'publish'], ['sub', 'subscribe'], ['both', 'both']];
const TYPE_CHAR = { BOOL: 'b', INT: 'i', REAL: 'f' };

export const mqttTopicOf = (t) => (t.topic && t.topic.trim()) || t.name;
export const MQTT_WORDS = ['{base}', '{name}', '{client}'];
const WORD_RE = /\{(?:base|name|client)\}/g;
export const validTopic = (s) => /^\/?[A-Za-z0-9_\-]+(\/[A-Za-z0-9_\-]+)*$/.test(String(s).replace(WORD_RE, 'B'));
// Brace text that is not one of the three words (for example {Base} or a lone brace). The device would send it as typed, so the editor warns.
// For the Base topic box pass allowBase = false: {base} there would loop, so it counts as stray too.
export const strayBraces = (s, allowBase = true) => {
  const t = String(s).replace(allowBase ? WORD_RE : /\{(?:name|client)\}/g, '');
  const m = t.match(/\{[^}]*\}?|\}/g);
  return m ? [...new Set(m)] : [];
};
// The text the board shows to others with the words filled in. A word whose value is undefined stays as typed. Mirrors mqtt_expand:
// {name} keeps letters, digits, - and _ (anything else becomes _); flat turns / in the base topic into _ (Sparkplug B ids).
export function expandWords(s, w = {}, flat = false) {
  return String(s ?? '').replace(WORD_RE, (m) => {
    if (m === '{base}') return w.base === undefined ? m : flat ? String(w.base).replace(/\//g, '_') : String(w.base);
    if (m === '{name}') return w.name === undefined ? m : String(w.name).replace(/[^A-Za-z0-9_-]/g, '_');
    return w.client === undefined ? m : String(w.client);
  });
}
// A topic as typed in the tag table: with none of the three words and no leading / it goes under the base topic.
export const topicFull = (base, topic, w = {}) => {
  const t = String(topic);
  const rooted = t.startsWith('/');
  const body = rooted ? t.slice(1) : t;
  return expandWords((rooted || /\{(?:base|name|client)\}/.test(body) ? '' : '{base}/') + body, { ...w, base });
};

// What a person can do about a failed broker connect: PubSubClient's state() codes (see lastErr in firmware/src/mqtt.cpp).
const MQTT_ERR = {
  '-4': 'the broker did not answer within its keepalive time (host reachable? a firewall blocking the port?)',
  '-3': 'the connection was made, then dropped',
  '-2': 'could not open a connection to the broker (check the host and port)',
  1: 'the broker does not support this version of MQTT',
  2: 'the broker rejected the client ID',
  3: 'the broker is not accepting connections right now',
  4: 'the broker rejected the user name or password',
  5: 'the client is not authorized to connect',
};
// One sentence on the connection, from GET /api/mqtt (c.enabled, c.connected, c.wifi, c.err). wifi and err are
// missing on firmware older than 0.2.22, so this falls back to the old generic wording there.
export function mqttConnStatus(c = {}) {
  if (!c.enabled) return 'Disabled.';
  if (c.connected) return 'Connected to the broker.';
  if (c.wifi === false) return 'Waiting for the board to join WiFi (no network yet).';
  const why = MQTT_ERR[c.err];
  return why ? `Not connected: ${why}. Retrying every 5 s.` : 'Not connected yet (retrying every 5 s).';
}

// Returns { text, count, problems[] }.
export function buildMqttMap(project) {
  const lines = [], problems = [];
  project.tags.forEach((t, i) => {
    if (!t.mqtt) return;
    const c = TYPE_CHAR[t.type || 'BOOL'];
    if (!c) { problems.push(`${t.name}: MQTT works on BOOL, INT and REAL tags only`); return; }
    const topic = mqttTopicOf(t);
    const stray = strayBraces(topic);
    if (stray.length) { problems.push(`${t.name}: topic "${topic}" has ${stray.join(' ')}, only {base}, {name} and {client} are understood in a topic`); return; }
    if (!validTopic(topic)) { problems.push(`${t.name}: topic "${topic}" may only use letters, digits, - _ / and the words {base}, {name}, {client}`); return; }
    if (topic.length > 60) { problems.push(`${t.name}: topic is too long`); return; }
    let flags = t.mqtt === 'both' ? 3 : t.mqtt === 'sub' ? 2 : 1;
    // A physical input (pin or device tag) is only ever read by the board. A remote write would fight the real signal, so the
    // subscribe flag is dropped here (simple topics and Sparkplug B alike). Publish stays. The tag data is not changed.
    if ((t.kind === 'input' || t.kind === 'device') && (flags & 2)) {
      flags &= 1;
      problems.push(`${t.name}: ${t.kind === 'input' ? 'an input' : 'a device tag'} cannot be written from MQTT, so it is published only` + (flags ? '' : ' (nothing is sent for it)'));
      if (!flags) return;
    }
    lines.push(`${slotBase(project, i)} ${c} ${flags} ${topic}`);
  });
  if (lines.length > 64) problems.push('At most 64 tags can use MQTT');
  return { text: lines.join('\n') + (lines.length ? '\n' : ''), count: lines.length, problems };
}
