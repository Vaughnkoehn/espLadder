// MQTT helpers with no Arduino dependency, so they are compiled and tested on a PC (test/mqtt_host.cpp).
// Map text (sent by the editor, one line per tag): "{slot} {type} {flags} {topic}"
//   type: b bool, i int, f float.  flags: 1 publish, 2 subscribe, 3 both.  topic: relative to the base topic,
//   or absolute when it starts with '/'.
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>

#define MQTT_MAX_MAP 64
#define MQTT_TOPIC_LEN 64

struct MqttEntry {
  uint16_t slot;
  char type;     // 'b', 'i', 'f'
  uint8_t flags; // 1 publish, 2 subscribe
  char topic[MQTT_TOPIC_LEN];
};

static inline float mqtt_asF(int32_t v) { float f; memcpy(&f, &v, 4); return f; }
static inline int32_t mqtt_asI(float f) { int32_t v; memcpy(&v, &f, 4); return v; }

// Parses the map text. Returns the number of entries; bad lines are skipped. maxSlot is the data table size.
static inline int mqtt_parse_map(const char* text, MqttEntry* out, int max, int maxSlot) {
  int n = 0;
  const char* p = text;
  while (*p && n < max) {
    char line[128];
    int l = 0;
    while (*p && *p != '\n') { if (l < (int)sizeof(line) - 1) line[l++] = *p; p++; }
    if (*p == '\n') p++;
    line[l] = 0;
    if (l && line[l - 1] == '\r') line[--l] = 0;
    int slot, flags;
    char type;
    char topic[MQTT_TOPIC_LEN];
    if (sscanf(line, "%d %c %d %63s", &slot, &type, &flags, topic) != 4) continue;
    if (slot < 0 || slot >= maxSlot || (type != 'b' && type != 'i' && type != 'f') || flags < 1 || flags > 3) continue;
    out[n].slot = (uint16_t)slot; out[n].type = type; out[n].flags = (uint8_t)flags;
    strncpy(out[n].topic, topic, MQTT_TOPIC_LEN - 1); out[n].topic[MQTT_TOPIC_LEN - 1] = 0;
    n++;
  }
  return n;
}

// Text for a value. bool gives 1 or 0, int the number, float the shortest %g form.
static inline int mqtt_fmt_value(char* buf, size_t n, int32_t raw, char type) {
  if (type == 'f') return snprintf(buf, n, "%g", (double)mqtt_asF(raw));
  if (type == 'b') return snprintf(buf, n, "%d", raw ? 1 : 0);
  return snprintf(buf, n, "%ld", (long)raw);
}

// Tag list message from a user written template (nothing in here is specific to any product; the user decides the topic and the format).
// Outside a repeat block: {name} program name, {base} base topic, {client} client id, {count} number of tags.
// {{each}} ... {{end}} repeats the text for every MQTT tag; {{each writable}} only for tags that accept writes, {{each readonly}} for the rest.
// Inside the block: {id} the tag's topic as set in the tag table, {type} bool|int|real, {kind} switch|slider|sensor,
// {writable} true|false, {state} full topic the value is published on, {set} full topic that accepts writes, {,} a comma except after the last tag of the block.
// Any other brace text is copied unchanged, so JSON braces are fine. Returns the length, or -1 when the result does not fit in cap.
static inline bool mqtt_full_topic(char* out, size_t n, const char* base, const char* topic, const char* suffix, const char* name = nullptr, const char* client = nullptr);
struct MqttTplCtx { const char* name; const char* base; const char* client; const MqttEntry* m; int n; };
static inline bool mqtt_tpl_match(const MqttEntry& e, int filter) { bool w = (e.flags & 2) != 0; return filter == 0 || (filter == 1 && w) || (filter == 2 && !w); }
static inline int mqtt_render_template(char* out, size_t cap, const char* tpl, const MqttTplCtx& c) {
  size_t l = 0; bool ok = true;
  auto put = [&](const char* s, size_t k) { if (l + k + 1 > cap) { ok = false; return; } memcpy(out + l, s, k); l += k; out[l] = 0; };
  auto puts = [&](const char* s) { put(s, strlen(s)); };
  if (cap) out[0] = 0;
  char nm[40]; size_t nl = 0;
  for (const char* q = c.name ? c.name : ""; *q && nl < sizeof(nm) - 1; q++) if ((unsigned char)*q >= 32 && *q != '"' && *q != '\\') nm[nl++] = *q;
  nm[nl] = 0;
  char num[12];
  const char* p = tpl;
  while (*p && ok) {
    if (!strncmp(p, "{{each", 6)) {
      const char* e = strstr(p, "}}");
      const char* end = strstr(p, "{{end}}");
      if (e && end && e < end) {
        char opt[16]; size_t ol = 0;
        for (const char* q = p + 6; q < e && ol < sizeof(opt) - 1; q++) if (*q != ' ') opt[ol++] = *q;
        opt[ol] = 0;
        int filter = !strcmp(opt, "writable") ? 1 : !strcmp(opt, "readonly") ? 2 : 0;
        const char* body = e + 2;
        int last = -1;
        for (int i = 0; i < c.n; i++) if (mqtt_tpl_match(c.m[i], filter)) last = i;
        for (int i = 0; i < c.n && ok; i++) {
          if (!mqtt_tpl_match(c.m[i], filter)) continue;
          const MqttEntry& en = c.m[i];
          bool w = (en.flags & 2) != 0;
          for (const char* q = body; q < end && ok;) {
            if (*q == '{') {
              const char* r = (const char*)memchr(q, '}', (size_t)(end - q));
              size_t k = r ? (size_t)(r - q) - 1 : 0;
              char t[96];
              if (r && k < sizeof t) {
                memcpy(t, q + 1, k); t[k] = 0;
                const char* v = nullptr;
                if (!strcmp(t, "id")) v = en.topic;
                else if (!strcmp(t, "type")) v = en.type == 'b' ? "bool" : en.type == 'i' ? "int" : "real";
                else if (!strcmp(t, "kind")) v = w ? (en.type == 'b' ? "switch" : "slider") : "sensor";
                else if (!strcmp(t, "writable")) v = w ? "true" : "false";
                else if (!strcmp(t, ",")) v = i == last ? "" : ",";
                else if (!strcmp(t, "state") || !strcmp(t, "set")) { char f[160]; mqtt_full_topic(f, sizeof f, c.base, en.topic, t[0] == 's' && t[1] == 'e' ? "/set" : nullptr, c.name, c.client); puts(f); q = r + 1; continue; }
                if (v) { puts(v); q = r + 1; continue; }
              }
            }
            put(q, 1); q++;
          }
        }
        p = end + 7;
        continue;
      }
    }
    if (*p == '{') {
      const char* r = strchr(p, '}');
      size_t k = r ? (size_t)(r - p) - 1 : 0;
      char t[24];
      if (r && k < sizeof t) {
        memcpy(t, p + 1, k); t[k] = 0;
        const char* v = nullptr;
        if (!strcmp(t, "name")) v = nl ? nm : "espLadder";
        else if (!strcmp(t, "base")) v = c.base;
        else if (!strcmp(t, "client")) v = c.client;
        else if (!strcmp(t, "count")) { snprintf(num, sizeof num, "%d", c.n); v = num; }
        if (v) { puts(v); p = r + 1; continue; }
      }
    }
    put(p, 1); p++;
  }
  return ok ? (int)l : -1;
}

static inline bool mqtt_ieq(const char* a, size_t n, const char* word) {
  size_t k = strlen(word);
  if (n != k) return false;
  for (size_t i = 0; i < n; i++) if (tolower((unsigned char)a[i]) != word[i]) return false;
  return true;
}

// Reads a payload as a number: 1 0 true false on off yes no, or any decimal number. false if it is not understood.
static inline bool mqtt_parse_number(const char* p, size_t len, double* out) {
  while (len && isspace((unsigned char)*p)) { p++; len--; }
  while (len && isspace((unsigned char)p[len - 1])) len--;
  if (!len || len > 31) return false;
  if (mqtt_ieq(p, len, "true") || mqtt_ieq(p, len, "on") || mqtt_ieq(p, len, "yes")) { *out = 1; return true; }
  if (mqtt_ieq(p, len, "false") || mqtt_ieq(p, len, "off") || mqtt_ieq(p, len, "no")) { *out = 0; return true; }
  char tmp[32];
  memcpy(tmp, p, len); tmp[len] = 0;
  char* end = nullptr;
  double v = strtod(tmp, &end);
  if (end == tmp || *end) return false;
  *out = v;
  return true;
}

// Converts a payload to the raw slot value for a tag type. false when the payload is not understood.
static inline bool mqtt_parse_payload(const char* p, size_t len, char type, int32_t* raw) {
  double v;
  if (!mqtt_parse_number(p, len, &v)) return false;
  if (v != v) return false;
  if (type == 'f') { *raw = mqtt_asI((float)v); return true; }
  if (type == 'b') { *raw = v != 0 ? 1 : 0; return true; }
  if (v >= 2147483647.0) *raw = INT32_MAX; else if (v <= -2147483648.0) *raw = INT32_MIN; else *raw = (int32_t)v;
  return true;
}

// The three words every topic and name box understands: {base} the base topic, {name} the program name, {client} the client id.
// A word whose value is null is left as typed (so a box that must not use {base}, like the Base topic itself, passes base = null).
// {name} is made safe for a topic: anything but letters, digits, - and _ becomes _. flat = true also turns / in the base topic into _
// (for Sparkplug B ids, which cannot hold a slash). Any other brace text stays as typed. Returns false (empty result) when it does not fit.
static inline int mqtt_word_at(const char* t) {
  if (!strncmp(t, "{base}", 6)) return 1;
  if (!strncmp(t, "{name}", 6)) return 2;
  if (!strncmp(t, "{client}", 8)) return 3;
  return 0;
}
static inline bool mqtt_has_word(const char* t) { for (; *t; t++) if (*t == '{' && mqtt_word_at(t)) return true; return false; }
static inline bool mqtt_expand(char* out, size_t n, const char* in, const char* base, const char* name, const char* client, bool flat) {
  if (!n) return false;
  size_t l = 0; bool ok = true;
  auto put = [&](const char* s, size_t k) { if (l + k + 1 > n) { ok = false; return; } memcpy(out + l, s, k); l += k; };
  while (*in && ok) {
    int w = *in == '{' ? mqtt_word_at(in) : 0;
    const char* v = w == 1 ? base : w == 2 ? name : w == 3 ? client : nullptr;
    if (!w || !v) { put(in, 1); in++; continue; }
    for (const char* q = v; *q && ok; q++) {
      char c = *q;
      if (w == 2 && !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_')) c = '_';
      if (w == 1 && flat && c == '/') c = '_';
      put(&c, 1);
    }
    in += w == 3 ? 8 : 6;
  }
  if (!ok) l = 0;
  out[l] = 0;
  return ok;
}

// Full topic from a topic typed by the user. {base}, {name} and {client} anywhere in it are replaced (see mqtt_expand).
// A topic starting with / is used as written (without that /). A topic that contains one of the three words is also used as written, so
// {base}/x is the base topic plus /x, not prefixed with the base a second time, and {name}/x is just that. A topic with no braces word and
// no leading / goes under the base topic, {base}/{topic}. suffix (for example /set) is added last.
// Other brace words stay as typed. Returns false and an empty string when the result does not fit in n (never writes past the end).
static inline bool mqtt_full_topic(char* out, size_t n, const char* base, const char* topic, const char* suffix, const char* name, const char* client) {
  if (!n) return false;
  size_t l = 0;
  bool ok = true;
  auto put = [&](const char* s, size_t k) { if (l + k + 1 > n) { ok = false; return; } memcpy(out + l, s, k); l += k; };
  const char* t = topic;
  bool rooted = t[0] == '/';
  if (rooted) t++;
  if (!rooted && !mqtt_has_word(t)) { put(base, strlen(base)); put("/", 1); }
  if (!ok) { out[0] = 0; return false; }
  if (!mqtt_expand(out + l, n - l, t, base, name, client, false)) { out[0] = 0; return false; }
  l += strlen(out + l);
  if (suffix) { size_t k = strlen(suffix); if (l + k + 1 > n) { out[0] = 0; return false; } memcpy(out + l, suffix, k); l += k; }
  out[l] = 0;
  return true;
}
