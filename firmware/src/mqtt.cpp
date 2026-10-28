// MQTT: broker settings live on the device (Preferences), the tag map comes from the editor with each program.
// Tag publish: topic {base}/{name} (state). Tag subscribe: {base}/{name}/set writes the tag. LWT: {base}/status.
// {base} may also be typed anywhere in a tag topic, the announce topic and the template (see mqtt_full_topic).
// Sparkplug B (optional, see sparkplug_core.h): NBIRTH/NDATA/NCMD/NDEATH on spBv1.0/{group}/{type}/{node}. It replaces the status LWT;
// the simple per tag topics are a separate switch (cfg.plain, key "plain"), on by default.
#include <WiFi.h>
#include <PubSubClient.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <sys/time.h>
#include "mqtt.h"
#include "mqtt_core.h"
#include "sparkplug_core.h"

#define MQ_MAP_PATH "/mqttmap.txt"
#define MQ_TPL_PATH "/mqtttpl.txt"
#define MQ_TPL_MAX 1500
#define MQ_QUEUE 16
#define MQ_SUBS 16

struct Cfg { bool enabled; char host[64]; uint16_t port; char user[40]; char pass[64]; char base[48]; bool retain; uint16_t intervalS; bool ann; bool aret; char atopic[48];
  bool spOn; bool plain; char spGroup[40]; char spNode[40]; char spDev[40]; char spNtp[48]; };
struct OutMsg { char topic[96]; char payload[64]; bool retain; };
struct DynSub { bool used; bool subscribed; char topic[96]; float value; };
struct Chg { bool used; char topic[96]; float last; };

static Cfg cfg;                 // shared with the web task, guarded by mux
static Cfg cur;                 // the loop task's copy (PubSubClient keeps a pointer to cur.host)
static char baseStr[64];        // effective base topic, guarded by mux
static MqttEntry sharedMap[MQTT_MAX_MAP];
static int nShared = 0;
static uint32_t mapGen = 1, seenGen = 0;
static MqttEntry localMap[MQTT_MAX_MAP];
static int nLocal = 0;
static int32_t lastPub[MQTT_MAX_MAP];
static uint32_t lastPubMs[MQTT_MAX_MAP];
static bool pubKnown[MQTT_MAX_MAP];
static OutMsg q[MQ_QUEUE];
static int qHead = 0, qCount = 0;
static DynSub subs[MQ_SUBS];
static Chg chg[MQ_SUBS];
static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
static volatile bool reconf = true, isConn = false;
static int32_t* dtp = nullptr;
// PubSubClient writes the will message with strlen, so the NDEATH will (bdSeq 0 has a zero byte) goes in as a zero free copy and this
// wrapper puts the real bytes back into the CONNECT packet (sp_will_check in sparkplug_core.h). Without Sparkplug it is a plain WiFiClient.
class MqWifiClient : public WiFiClient {
 public:
  using WiFiClient::write;
  SpWillPatch will;
  size_t write(const uint8_t* b, size_t n) override {
    int off = sp_will_check(will, b, n);
    if (off < 0) return WiFiClient::write(b, n);
    size_t k = WiFiClient::write(b, (size_t)off);
    k += WiFiClient::write(will.w, will.n);
    return k + WiFiClient::write(b + off + will.n, n - (size_t)off - will.n);
  }
};
static MqWifiClient wifiClient;
static PubSubClient client(wifiClient);
static char clientId[32];
static char defBase[32];
static uint32_t lastTry = 0;
static bool triedOnce = false;
static volatile int lastErr = -99;  // PubSubClient state() after the last failed connect; -99 = nothing tried yet under the current settings
static Preferences mp;
static char annName[40];
static volatile bool annDue = false;

// Sparkplug B session state (loop task only, except spOnline and spBd which the web task reads for the status line)
static char spBaseS[64], spNameS[40];                          // {base} and {name} as used in the current session's ids and metric names
static char spGroupEff[40], spNodeEff[40], spDevEff[40];      // ids of the current session (defaults filled in)
static char spWillTopic[144], spNcmdTopic[144], spDcmdTopic[144];
static uint8_t spWill[16]; static size_t spWillLen;           // NDEATH payload, also sent by hand on a clean shutdown
static uint16_t spBdCtr = 0;                                  // next bdSeq, in RAM: a fresh boot starts at 0 as the specification says
static volatile uint8_t spBd = 0;
static uint8_t spSeqNext = 0;
static bool spSession = false, spBirthDue = false, ntpStarted = false;
static volatile bool spOnline = false, spRebirthReq = false;
static uint32_t spWaitUntil = 0;
static int32_t spLast[MQTT_MAX_MAP];
static uint32_t spLastMs[MQTT_MAX_MAP];
static bool spKnown[MQTT_MAX_MAP];

static void rebuildBase() {  // call with mux held
  // {name} (program name) and {client} (client id) work in the Base topic; {base} would loop, so it stays as typed there
  char t[sizeof baseStr];
  if (!mqtt_expand(t, sizeof t, cfg.base[0] ? cfg.base : defBase, nullptr, annName, clientId, false)) strcpy(t, defBase);
  strcpy(baseStr, t);
}

static void loadCfg() {
  memset(&cfg, 0, sizeof(cfg));
  cfg.port = 1883; cfg.intervalS = 60;
  mp.begin("mqtt", true);
  cfg.enabled = mp.getBool("en", false);
  mp.getString("host", "").toCharArray(cfg.host, sizeof(cfg.host));
  cfg.port = mp.getUShort("port", 1883);
  mp.getString("user", "").toCharArray(cfg.user, sizeof(cfg.user));
  mp.getString("pass", "").toCharArray(cfg.pass, sizeof(cfg.pass));
  mp.getString("base", "").toCharArray(cfg.base, sizeof(cfg.base));
  cfg.retain = mp.getBool("ret", false);
  cfg.intervalS = mp.getUShort("int", 60);
  cfg.ann = mp.getBool("ann", false);
  cfg.aret = mp.getBool("aret", true);
  mp.getString("atopic", "").toCharArray(cfg.atopic, sizeof(cfg.atopic));
  cfg.spOn = mp.getBool("sp", false);
  // simple per tag topics: their own switch. Boards saved before it existed keep what they did (on, unless Sparkplug B was on without the old Also plain topics box)
  cfg.plain = mp.isKey("plain") ? mp.getBool("plain", true) : (!cfg.spOn || mp.getBool("spplain", false));
  mp.getString("spgrp", "").toCharArray(cfg.spGroup, sizeof(cfg.spGroup));
  mp.getString("spnode", "").toCharArray(cfg.spNode, sizeof(cfg.spNode));
  mp.getString("spdev", "").toCharArray(cfg.spDev, sizeof(cfg.spDev));
  mp.getString("spntp", SP_DEF_NTP).toCharArray(cfg.spNtp, sizeof(cfg.spNtp));
  mp.end();
}

static void loadMapFile() {
  File f = LittleFS.open(MQ_MAP_PATH, "r");
  if (!f) return;
  String t = f.readString();
  f.close();
  MqttEntry tmp[MQTT_MAX_MAP];
  int n = mqtt_parse_map(t.c_str(), tmp, MQTT_MAX_MAP, 1024);
  portENTER_CRITICAL(&mux);
  memcpy(sharedMap, tmp, sizeof(MqttEntry) * n);
  nShared = n; mapGen++;
  portEXIT_CRITICAL(&mux);
}

void mqtt_begin(int32_t* dt) {
  dtp = dt;
  uint8_t mac[6];
  WiFi.macAddress(mac);
  snprintf(defBase, sizeof(defBase), "espLadder/%02x%02x%02x", mac[3], mac[4], mac[5]);
  snprintf(clientId, sizeof(clientId), "espLadder-%02x%02x%02x", mac[3], mac[4], mac[5]);
  loadCfg();
  portENTER_CRITICAL(&mux); rebuildBase(); portEXIT_CRITICAL(&mux);
  loadMapFile();
  client.setBufferSize(384);
}

void mqtt_set_name(const char* name) {
  portENTER_CRITICAL(&mux);
  strncpy(annName, name ? name : "", sizeof(annName) - 1); annName[sizeof(annName) - 1] = 0;
  char old[sizeof baseStr]; strcpy(old, baseStr);
  rebuildBase();
  if (strcmp(old, baseStr)) reconf = true;  // the base topic holds {name}: reconnect so subscriptions follow the new topic
  annDue = true;
  portEXIT_CRITICAL(&mux);
}

bool mqtt_connected() { return isConn; }
bool mqtt_enabled() { return cfg.enabled; }
bool mqtt_ready() { return cfg.enabled && cfg.host[0]; }
int mqtt_last_error() { return (isConn || !cfg.enabled || lastErr == -99) ? 0 : (int)lastErr; }
bool mqtt_sp_online() { return spOnline; }
int mqtt_map_count() { return nShared; }

static bool cleanText(const String& s) {
  for (size_t i = 0; i < s.length(); i++) { char c = s[i]; if (c == '"' || c == '\\' || (uint8_t)c < 32) return false; }
  return true;
}

String mqtt_config_json() {
  Cfg c; char base[64]; int n;
  portENTER_CRITICAL(&mux); c = cfg; strcpy(base, baseStr); n = nShared; portEXIT_CRITICAL(&mux);
  return String("{\"enabled\":") + (c.enabled ? "true" : "false") + ",\"host\":\"" + c.host + "\",\"port\":" + c.port + ",\"user\":\"" + c.user +
         "\",\"hasPass\":" + (c.pass[0] ? "true" : "false") + ",\"base\":\"" + c.base + "\",\"baseeff\":\"" + base + "\",\"retain\":" + (c.retain ? "true" : "false") +
         ",\"announce\":" + (c.ann ? "true" : "false") + ",\"atopic\":\"" + c.atopic + "\",\"aretain\":" + (c.aret ? "true" : "false") + ",\"interval\":" + c.intervalS + ",\"connected\":" + (isConn ? "true" : "false") + ",\"clientId\":\"" + clientId + "\",\"tags\":" + n +
         ",\"sp\":" + (c.spOn ? "true" : "false") + ",\"spgroup\":\"" + c.spGroup + "\",\"spnode\":\"" + c.spNode + "\",\"spdevice\":\"" + c.spDev +
         "\",\"plain\":" + (c.plain ? "true" : "false") + ",\"spntp\":\"" + c.spNtp + "\",\"spdefgroup\":\"" SP_DEF_GROUP "\",\"spdefnode\":\"" + clientId +
         "\",\"sponline\":" + (spOnline ? "true" : "false") + ",\"spbdseq\":" + (int)spBd +
         ",\"wifi\":" + (WiFi.status() == WL_CONNECTED ? "true" : "false") + ",\"err\":" + (int)lastErr + "}";
}

bool mqtt_set_config(const String& text) {
  Cfg c;
  portENTER_CRITICAL(&mux); c = cfg; portEXIT_CRITICAL(&mux);
  int p = 0;
  while (p < (int)text.length()) {
    int e = text.indexOf('\n', p);
    if (e < 0) e = text.length();
    String line = text.substring(p, e);
    p = e + 1;
    line.trim();
    int eq = line.indexOf('=');
    if (eq <= 0) continue;
    String k = line.substring(0, eq), v = line.substring(eq + 1);
    if (!cleanText(v)) return false;
    if (k == "enabled") c.enabled = v == "1";
    else if (k == "host") { if (v.length() >= sizeof(c.host)) return false; v.toCharArray(c.host, sizeof(c.host)); }
    else if (k == "port") { long x = v.toInt(); if (x < 1 || x > 65535) return false; c.port = (uint16_t)x; }
    else if (k == "user") { if (v.length() >= sizeof(c.user)) return false; v.toCharArray(c.user, sizeof(c.user)); }
    else if (k == "pass") { if (v.length() >= sizeof(c.pass)) return false; v.toCharArray(c.pass, sizeof(c.pass)); }
    else if (k == "base") { if (v.length() >= sizeof(c.base)) return false; v.toCharArray(c.base, sizeof(c.base)); }
    else if (k == "retain") c.retain = v == "1";
    else if (k == "announce") c.ann = v == "1";
    else if (k == "aretain") c.aret = v == "1";
    else if (k == "atopic") { if (v.length() >= sizeof(c.atopic)) return false; v.toCharArray(c.atopic, sizeof(c.atopic)); }
    else if (k == "interval") { long x = v.toInt(); if (x < 0 || x > 86400) return false; c.intervalS = (uint16_t)x; }
    else if (k == "sp") c.spOn = v == "1";
    else if (k == "plain") c.plain = v == "1";
    else if (k == "spgroup") { if (!sp_valid_id(v.c_str())) return false; v.toCharArray(c.spGroup, sizeof(c.spGroup)); }
    else if (k == "spnode") { if (!sp_valid_id(v.c_str())) return false; v.toCharArray(c.spNode, sizeof(c.spNode)); }
    else if (k == "spdevice") { if (!sp_valid_id(v.c_str())) return false; v.toCharArray(c.spDev, sizeof(c.spDev)); }
    else if (k == "spntp") { if (!sp_valid_host(v.c_str())) return false; v.toCharArray(c.spNtp, sizeof(c.spNtp)); }
  }
  mp.begin("mqtt", false);
  mp.putBool("en", c.enabled); mp.putString("host", c.host); mp.putUShort("port", c.port);
  mp.putString("user", c.user); mp.putString("pass", c.pass); mp.putString("base", c.base);
  mp.putBool("ret", c.retain); mp.putUShort("int", c.intervalS); mp.putBool("ann", c.ann); mp.putBool("aret", c.aret); mp.putString("atopic", c.atopic);
  mp.putBool("sp", c.spOn); mp.putBool("plain", c.plain); mp.putString("spgrp", c.spGroup); mp.putString("spnode", c.spNode); mp.putString("spdev", c.spDev); mp.putString("spntp", c.spNtp);
  mp.end();
  portENTER_CRITICAL(&mux);
  cfg = c; rebuildBase(); reconf = true;
  portEXIT_CRITICAL(&mux);
  return true;
}

bool mqtt_set_map(const String& text) {
  if (text.length() > 8192) return false;
  MqttEntry tmp[MQTT_MAX_MAP];
  int n = mqtt_parse_map(text.c_str(), tmp, MQTT_MAX_MAP, 1024);
  bool same;
  portENTER_CRITICAL(&mux);
  same = n == nShared && memcmp(tmp, sharedMap, sizeof(MqttEntry) * n) == 0;
  portEXIT_CRITICAL(&mux);
  if (same) return true;  // nothing changed, do not disturb subscriptions or republish
  File f = LittleFS.open(MQ_MAP_PATH, "w");
  if (f) { f.print(text); f.close(); }
  portENTER_CRITICAL(&mux);
  memcpy(sharedMap, tmp, sizeof(MqttEntry) * n);
  nShared = n; mapGen++;
  portEXIT_CRITICAL(&mux);
  return true;
}

// ---------- hooks for the LIB glue ----------
static void fullTopic(char* out, size_t n, const char* topic) {
  char base[64], nm[40];
  portENTER_CRITICAL(&mux); strcpy(base, baseStr); strcpy(nm, annName); portEXIT_CRITICAL(&mux);
  mqtt_full_topic(out, n, base, topic, nullptr, nm, clientId);  // empty when it does not fit
}
static void enqueue(const char* topic, const char* payload, bool retain) {
  if (!cfg.enabled) return;
  OutMsg m;
  fullTopic(m.topic, sizeof(m.topic), topic);
  if (!m.topic[0]) return;
  strncpy(m.payload, payload, sizeof(m.payload) - 1); m.payload[sizeof(m.payload) - 1] = 0;
  m.retain = retain;
  portENTER_CRITICAL(&mux);
  if (qCount < MQ_QUEUE) { q[(qHead + qCount) % MQ_QUEUE] = m; qCount++; }  // when full the message is dropped
  portEXIT_CRITICAL(&mux);
}
void mqtt_publish(const char* topic, float value, bool retain) {
  char b[32]; snprintf(b, sizeof b, "%g", (double)value);
  enqueue(topic, b, retain);
}
void mqtt_publish_text(const char* topic, const char* text, bool retain) { enqueue(topic, text, retain); }
void mqtt_publish_changed(const char* topic, float value, bool retain) {
  char full[96];
  fullTopic(full, sizeof full, topic);
  bool send = false;
  portENTER_CRITICAL(&mux);
  Chg* slot = nullptr;
  for (int i = 0; i < MQ_SUBS; i++) if (chg[i].used && !strcmp(chg[i].topic, full)) { slot = &chg[i]; break; }
  if (!slot) for (int i = 0; i < MQ_SUBS; i++) if (!chg[i].used) { slot = &chg[i]; slot->used = true; strcpy(slot->topic, full); slot->last = value; send = true; break; }
  if (slot && !send && slot->last != value) { slot->last = value; send = true; }
  portEXIT_CRITICAL(&mux);
  if (send) mqtt_publish(topic, value, retain);
}
float mqtt_value(const char* topic) {
  char full[96];
  fullTopic(full, sizeof full, topic);
  float v = 0;
  portENTER_CRITICAL(&mux);
  DynSub* s = nullptr;
  for (int i = 0; i < MQ_SUBS; i++) if (subs[i].used && !strcmp(subs[i].topic, full)) { s = &subs[i]; break; }
  if (!s) for (int i = 0; i < MQ_SUBS; i++) if (!subs[i].used) { s = &subs[i]; s->used = true; s->subscribed = false; s->value = 0; strcpy(s->topic, full); break; }
  if (s) v = s->value;
  portEXIT_CRITICAL(&mux);
  return v;
}

// ---------- Sparkplug B (loop task) ----------
static bool plainTags() { return cur.plain; }   // simple per tag topics: their own switch, independent of Sparkplug B
static uint64_t spNowMs() { struct timeval tv; gettimeofday(&tv, nullptr); return sp_time_ms((int64_t)tv.tv_sec, (int32_t)tv.tv_usec); }  // 0 until the clock is set
static bool spTopicFor(char* out, size_t n, const char* type, bool dev) { return sp_topic(out, n, spGroupEff, type, spNodeEff, dev ? spDevEff : nullptr) > 0; }
static bool spSink(void*, const uint8_t* p, size_t n) { return client.write(p, n) == n; }

// Session ids, topics, bdSeq and the will payload for one CONNECT. bdSeq goes up on every CONNECT packet, also a failed one.
static void spPrepare() {
  // {base}, {name} and {client} work in the ids (a / in the base topic becomes _). An id that is empty or not valid after that gets the
  // default (group, node) or is left out (device). Fixed for the session: a rename shows from the next connect.
  portENTER_CRITICAL(&mux); strcpy(spBaseS, baseStr); strcpy(spNameS, annName); portEXIT_CRITICAL(&mux);
  auto spId = [](char* out, const char* raw, const char* def) {
    char t[96];
    if (raw[0] && mqtt_expand(t, sizeof t, raw, spBaseS, spNameS, clientId, true) && t[0] && sp_valid_id(t)) strcpy(out, t); else strcpy(out, def);
  };
  spId(spGroupEff, cur.spGroup, SP_DEF_GROUP);
  spId(spNodeEff, cur.spNode, clientId);
  spId(spDevEff, cur.spDev, "");
  spBd = sp_bd_take(&spBdCtr);
  spWillLen = (size_t)sp_build_will(spWill, sizeof spWill, spBd);
  spTopicFor(spWillTopic, sizeof spWillTopic, "NDEATH", false);
  spTopicFor(spNcmdTopic, sizeof spNcmdTopic, "NCMD", false);
  spDcmdTopic[0] = 0;
  if (spDevEff[0]) spTopicFor(spDcmdTopic, sizeof spDcmdTopic, "DCMD", true);
}

// One message, streamed: the size pass first (PubSubClient needs the length before the first byte), then the bytes in 128 byte chunks.
// No heap and no big buffer, so 64 tags (about 5 KB) work. The values come from a snapshot, so both passes see the same numbers.
static bool spPublish(const char* type, bool dev, uint64_t ts, int seq, SpCtx& x) {
  char topic[144];
  if (!spTopicFor(topic, sizeof topic, type, dev)) return false;
  size_t n = sp_payload_size(ts, seq, sp_src, &x);
  if (!client.beginPublish(topic, (unsigned int)n, false)) return false;
  uint8_t chunk[128];
  SpW w = sp_w_chunks(chunk, sizeof chunk, spSink, nullptr);
  sp_encode_payload(w, ts, seq, sp_src, &x);
  bool ok = sp_w_end(w);
  client.endPublish();
  return ok;
}

// Birth sequence: NBIRTH (seq 0, same bdSeq as the will) and, with a device id, DBIRTH. Used after connect, on a rebirth request
// and when the tag map changes. A new session is not started, so bdSeq stays.
static bool spBirth() {
  int32_t vals[MQTT_MAX_MAP];
  for (int i = 0; i < nLocal; i++) vals[i] = dtp[localMap[i].slot];
  uint64_t ts = spNowMs();
  bool dev = spDevEff[0] != 0;
  sp_seq_birth(&spSeqNext);
  SpCtx nb = { localMap, dev ? 0 : nLocal, vals, nullptr, ts, true, (int)spBd, true, spBaseS, spNameS, clientId, true };
  if (!spPublish("NBIRTH", false, ts, sp_seq_take(&spSeqNext), nb)) return false;
  if (dev) {
    SpCtx db = { localMap, nLocal, vals, nullptr, ts, true, -1, false, spBaseS, spNameS, clientId, true };
    if (!spPublish("DBIRTH", true, ts, sp_seq_take(&spSeqNext), db)) return false;
  }
  uint32_t now = millis();
  for (int i = 0; i < nLocal; i++) { spLast[i] = vals[i]; spLastMs[i] = now; spKnown[i] = true; }
  spOnline = true;
  return true;
}

// Clean shutdown: DDEATH and NDEATH by hand before the DISCONNECT (a DISCONNECT stops the broker from sending the will).
static void spDeath() {
  if (!spSession) return;
  bool born = spOnline;
  spSession = false; spOnline = false;
  if (!client.connected()) return;
  char t[144]; uint8_t b[24];
  if (born && spDevEff[0] && spTopicFor(t, sizeof t, "DDEATH", true)) {
    SpCtx e = { localMap, 0, nullptr, nullptr, 0, false, -1, false, spBaseS, spNameS, clientId };
    uint64_t ts = spNowMs();
    int n = sp_encode_buf(b, sizeof b, ts, sp_seq_take(&spSeqNext), sp_src, &e);
    if (n > 0) client.publish(t, b, (unsigned int)n, false);
  }
  if (spTopicFor(t, sizeof t, "NDEATH", false)) client.publish(t, spWill, (unsigned int)spWillLen, false);
}

// Commands: only metric names are understood (no aliases are used). Node Control/Rebirth = true asks for a new birth sequence.
// Tags are written through NCMD in node mode and through DCMD when a device id is set, with the same conversion as plain topics.
static bool spMetricIs(const char* topic, const char* name) {  // does this tag's metric name (words replaced) equal name
  char t[96];
  return sp_metric_full(t, sizeof t, topic, spBaseS, spNameS, clientId) ? !strcmp(t, name) : !strcmp(sp_metric_name(topic), name);
}
struct SpCmd { bool node; };
static void spOnMetric(void* c, const SpIn& m) {
  if (!m.name[0]) return;
  double v;
  if (!sp_in_number(m, &v)) return;
  bool node = ((SpCmd*)c)->node;
  if (node && !strcmp(m.name, SP_REBIRTH_NAME)) { if (v != 0) spRebirthReq = true; return; }
  if (node == (spDevEff[0] != 0)) return;
  for (int i = 0; i < nLocal; i++) {
    if (!(localMap[i].flags & 2) || !spMetricIs(localMap[i].topic, m.name)) continue;
    int32_t raw;
    if (sp_num_to_raw(v, localMap[i].type, &raw)) dtp[localMap[i].slot] = raw;
    return;
  }
}

// Called every loop pass while a Sparkplug session is up: pending birth, then report by exception in one message per pass.
static void spLoop(uint32_t now) {
  if (!spSession || !client.connected()) return;
  if (spRebirthReq) { spRebirthReq = false; spBirthDue = true; }
  if (spBirthDue) {
    if (cur.spNtp[0] && !spNowMs() && (int32_t)(spWaitUntil - now) > 0) return;  // give SNTP a few seconds so the birth carries real timestamps
    if (spBirth()) spBirthDue = false;
    return;
  }
  int32_t vals[MQTT_MAX_MAP];
  uint8_t sel[MQTT_MAX_MAP];
  int cnt = 0;
  for (int i = 0; i < nLocal; i++) {
    sel[i] = 0;
    if (!(localMap[i].flags & 1)) continue;
    vals[i] = dtp[localMap[i].slot];
    if (sp_tag_due(spKnown[i], vals[i], spLast[i], now, spLastMs[i])) { sel[i] = 1; cnt++; }
  }
  if (!cnt) return;
  bool dev = spDevEff[0] != 0;
  uint64_t ts = spNowMs();
  SpCtx x = { localMap, nLocal, vals, sel, ts, false, -1, false, spBaseS, spNameS, clientId };
  uint8_t seq = spSeqNext;  // only used up when the message went out
  if (!spPublish(dev ? "DDATA" : "NDATA", dev, ts, seq, x)) return;
  spSeqNext = (uint8_t)(seq + 1);
  for (int i = 0; i < nLocal; i++) if (sel[i]) { spLast[i] = vals[i]; spLastMs[i] = now; spKnown[i] = true; }
}

// ---------- connection (loop task) ----------
static void onMessage(char* topic, uint8_t* payload, unsigned int len) {
  if (cur.spOn && spSession) {
    bool nc = !strcmp(topic, spNcmdTopic);
    if (nc || (spDcmdTopic[0] && !strcmp(topic, spDcmdTopic))) { SpCmd c = { nc }; sp_decode(payload, len, spOnMetric, &c); return; }
  }
  char base[64], nm[40];
  portENTER_CRITICAL(&mux); strcpy(base, baseStr); strcpy(nm, annName); portEXIT_CRITICAL(&mux);
  for (int i = 0; i < nLocal; i++) {
    if (!plainTags() || !(localMap[i].flags & 2)) continue;
    char full[128];
    if (!mqtt_full_topic(full, sizeof full, base, localMap[i].topic, "/set", nm, clientId) || strcmp(full, topic)) continue;
    int32_t raw;
    if (mqtt_parse_payload((const char*)payload, len, localMap[i].type, &raw)) dtp[localMap[i].slot] = raw;
    return;
  }
  double v;
  if (!mqtt_parse_number((const char*)payload, len, &v)) return;
  portENTER_CRITICAL(&mux);
  for (int i = 0; i < MQ_SUBS; i++) if (subs[i].used && !strcmp(subs[i].topic, topic)) subs[i].value = (float)v;
  portEXIT_CRITICAL(&mux);
}

static void subscribeAll() {
  char base[64], nm[40], full[128];
  portENTER_CRITICAL(&mux); strcpy(base, baseStr); strcpy(nm, annName); portEXIT_CRITICAL(&mux);
  for (int i = 0; plainTags() && i < nLocal; i++) if ((localMap[i].flags & 2) && mqtt_full_topic(full, sizeof full, base, localMap[i].topic, "/set", nm, clientId)) client.subscribe(full);
  portENTER_CRITICAL(&mux);
  for (int i = 0; i < MQ_SUBS; i++) subs[i].subscribed = false;
  portEXIT_CRITICAL(&mux);
}

// Tag list message from the user's template (see mqtt_render_template in mqtt_core.h), published to the user's topic
// (default {base}/announce). Whatever was published before to a different topic, or after the option is switched off, is cleared once.
String mqtt_get_template() {
  File f = LittleFS.open(MQ_TPL_PATH, "r");
  if (!f) return "";
  String t = f.readString();
  f.close();
  return t;
}
bool mqtt_set_template(const String& text) {
  if (text.length() > MQ_TPL_MAX) return false;
  File f = LittleFS.open(MQ_TPL_PATH, "w");
  if (!f) return false;
  f.print(text);
  f.close();
  annDue = true;
  return true;
}
static void announce() {
  char base[64], topic[110], nm[40];
  portENTER_CRITICAL(&mux); strcpy(base, baseStr); strcpy(nm, annName); portEXIT_CRITICAL(&mux);
  if (!mqtt_full_topic(topic, sizeof topic, base, cur.atopic[0] ? cur.atopic : "announce", nullptr, nm, clientId)) return;
  mp.begin("mqtt", false);
  String last = mp.getString("alast", "");
  if (last.length() && (!cur.ann || last != topic)) {  // clear the old retained message
    client.publish(last.c_str(), (const uint8_t*)"", 0, true);
    mp.putString("alast", "");
    last = "";
  }
  if (!cur.ann) { mp.end(); return; }
  String tpl = mqtt_get_template();
  const size_t CAP = 6144;
  char* buf = tpl.length() ? (char*)malloc(CAP) : nullptr;
  if (!buf) { mp.end(); return; }
  MqttTplCtx ctx = { nm, base, clientId, localMap, nLocal };
  int n = mqtt_render_template(buf, CAP, tpl.c_str(), ctx);
  if (n > 0 && client.beginPublish(topic, n, cur.aret)) {
    for (int off = 0; off < n; off += 128) client.write((const uint8_t*)buf + off, (size_t)min(128, n - off));
    client.endPublish();
    if (cur.aret) mp.putString("alast", topic);
  }
  mp.end();
  free(buf);
}

void mqtt_loop() {
  uint32_t now = millis();
  if (reconf) {
    portENTER_CRITICAL(&mux); cur = cfg; reconf = false; portEXIT_CRITICAL(&mux);
    spDeath();  // Sparkplug: NDEATH by hand first, the DISCONNECT below would suppress the will
    if (client.connected()) client.disconnect();
    isConn = false; triedOnce = false; ntpStarted = false; lastErr = -99;
    client.setServer(cur.host, cur.port);
    client.setCallback(onMessage);
  }
  if (!cur.enabled || !cur.host[0] || WiFi.status() != WL_CONNECTED) {
    spDeath();
    if (client.connected()) client.disconnect();
    isConn = false;
    return;
  }
  if (cur.spOn && cur.spNtp[0] && !ntpStarted) { configTime(0, 0, cur.spNtp); ntpStarted = true; }  // SNTP runs in its own task, this returns at once
  if (seenGen != mapGen) {
    portENTER_CRITICAL(&mux);
    memcpy(localMap, sharedMap, sizeof(MqttEntry) * nShared);
    nLocal = nShared; seenGen = mapGen;
    portEXIT_CRITICAL(&mux);
    for (int i = 0; i < MQTT_MAX_MAP; i++) pubKnown[i] = false;
    if (client.connected()) { subscribeAll(); annDue = true; if (spSession) spBirthDue = true; }  // new tag list: Sparkplug needs a new birth
  }
  if (!client.connected()) {
    isConn = false;
    if (triedOnce && now - lastTry < 5000) return;
    triedOnce = true; lastTry = now;
    char base[64], will[96];
    portENTER_CRITICAL(&mux); strcpy(base, baseStr); portEXIT_CRITICAL(&mux);
    snprintf(will, sizeof will, "%s/status", base);
    wifiClient.setTimeout(2);
    spSession = false; spOnline = false;
    bool ok;
    if (cur.spOn) {
      // one MQTT connection has one will: it is the Sparkplug NDEATH (QoS 1, not retained), not the plain <base>/status
      spPrepare();
      sp_will_arm(wifiClient.will, spWillTopic, spWill, spWillLen);
      const char* wm = (const char*)wifiClient.will.wc;  // zero free copy, see MqWifiClient
      ok = cur.user[0] ? client.connect(clientId, cur.user, cur.pass, spWillTopic, 1, false, wm)
                       : client.connect(clientId, nullptr, nullptr, spWillTopic, 1, false, wm);
      wifiClient.will.armed = false;
    } else {
      ok = cur.user[0] ? client.connect(clientId, cur.user, cur.pass, will, 0, true, "offline")
                       : client.connect(clientId, nullptr, nullptr, will, 0, true, "offline");
    }
    if (!ok) { lastErr = client.state(); return; }
    if (cur.spOn) {
      client.publish(will, (const uint8_t*)"", 0, true);  // clear the retained status a plain session left, nothing keeps it true now
      subscribeAll();
      client.subscribe(spNcmdTopic, 1);                   // before NBIRTH, QoS 1, as the specification says
      if (spDcmdTopic[0]) client.subscribe(spDcmdTopic, 1);
      spSession = true; spBirthDue = true; spWaitUntil = millis() + 5000;
    } else {
      client.publish(will, "online", true);
      subscribeAll();
    }
    for (int i = 0; i < MQTT_MAX_MAP; i++) pubKnown[i] = false;  // republish everything after a (re)connect
    isConn = true;
    annDue = true;
  }
  client.loop();
  if (cur.spOn) spLoop(now);
  if (annDue && client.connected()) { annDue = false; announce(); }
  // subscriptions requested by LIB calls
  char sub[96];
  for (int i = 0; i < MQ_SUBS; i++) {
    bool need = false;
    portENTER_CRITICAL(&mux);
    if (subs[i].used && !subs[i].subscribed) { subs[i].subscribed = true; strcpy(sub, subs[i].topic); need = true; }
    portEXIT_CRITICAL(&mux);
    if (need) client.subscribe(sub);
  }
  // queued publishes from LIB calls
  for (int k = 0; k < 8; k++) {
    OutMsg m; bool have = false;
    portENTER_CRITICAL(&mux);
    if (qCount) { m = q[qHead]; qHead = (qHead + 1) % MQ_QUEUE; qCount--; have = true; }
    portEXIT_CRITICAL(&mux);
    if (!have) break;
    client.publish(m.topic, m.payload, m.retain);
  }
  // tag publishes: on change (at most every 100 ms per tag) and every interval seconds
  char base[64], nm[40], full[128], val[32];
  portENTER_CRITICAL(&mux); strcpy(base, baseStr); strcpy(nm, annName); portEXIT_CRITICAL(&mux);
  for (int i = 0; plainTags() && i < nLocal; i++) {
    if (!(localMap[i].flags & 1)) continue;
    int32_t v = dtp[localMap[i].slot];
    bool changed = !pubKnown[i] || v != lastPub[i];
    bool due = cur.intervalS && now - lastPubMs[i] >= (uint32_t)cur.intervalS * 1000UL;
    if (!(changed && (!pubKnown[i] || now - lastPubMs[i] >= 100)) && !due) continue;
    if (!mqtt_full_topic(full, sizeof full, base, localMap[i].topic, nullptr, nm, clientId)) continue;
    mqtt_fmt_value(val, sizeof val, v, localMap[i].type);
    client.publish(full, val, cur.retain);
    lastPub[i] = v; lastPubMs[i] = now; pubKnown[i] = true;
  }
}
