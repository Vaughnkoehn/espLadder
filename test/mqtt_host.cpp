// Host test for firmware/src/mqtt_core.h. Prints "ok" lines, "FAIL ..." on a mismatch.
#include "mqtt_core.h"
#include <stdio.h>
static int fails = 0;
#define CHECK(c) do { if (!(c)) { printf("FAIL %s line %d\n", #c, __LINE__); fails++; } } while (0)
int main() {
  MqttEntry m[8];
  int n = mqtt_parse_map("0 b 1 Motor\n3 f 3 Temp\r\n5 i 2 /home/set/count\nbad line\n9999 b 1 Out\n7 x 1 Bad\n8 b 4 Bad\n", m, 8, 1024);
  CHECK(n == 3);
  CHECK(m[0].slot == 0 && m[0].type == 'b' && m[0].flags == 1 && !strcmp(m[0].topic, "Motor"));
  CHECK(m[1].slot == 3 && m[1].type == 'f' && m[1].flags == 3);
  CHECK(m[2].slot == 5 && !strcmp(m[2].topic, "/home/set/count"));
  char b[32];
  mqtt_fmt_value(b, sizeof b, 1, 'b'); CHECK(!strcmp(b, "1"));
  mqtt_fmt_value(b, sizeof b, 5, 'b'); CHECK(!strcmp(b, "1"));
  mqtt_fmt_value(b, sizeof b, -42, 'i'); CHECK(!strcmp(b, "-42"));
  mqtt_fmt_value(b, sizeof b, mqtt_asI(21.5f), 'f'); CHECK(!strcmp(b, "21.5"));
  int32_t r;
  CHECK(mqtt_parse_payload("ON", 2, 'b', &r) && r == 1);
  CHECK(mqtt_parse_payload("false", 5, 'b', &r) && r == 0);
  CHECK(mqtt_parse_payload(" 7 ", 3, 'b', &r) && r == 1);
  CHECK(mqtt_parse_payload("12.9", 4, 'i', &r) && r == 12);
  CHECK(mqtt_parse_payload("-3", 2, 'i', &r) && r == -3);
  CHECK(mqtt_parse_payload("1e12", 4, 'i', &r) && r == INT32_MAX);
  CHECK(mqtt_parse_payload("2.5", 3, 'f', &r) && mqtt_asF(r) == 2.5f);
  CHECK(!mqtt_parse_payload("hello", 5, 'f', &r));
  CHECK(!mqtt_parse_payload("", 0, 'i', &r));
  CHECK(!mqtt_parse_payload("nan", 3, 'f', &r));
  char t[96];
  mqtt_full_topic(t, sizeof t, "c5/ab", "Motor", nullptr); CHECK(!strcmp(t, "c5/ab/Motor"));
  mqtt_full_topic(t, sizeof t, "c5/ab", "Motor", "/set"); CHECK(!strcmp(t, "c5/ab/Motor/set"));
  mqtt_full_topic(t, sizeof t, "c5/ab", "/home/x", nullptr); CHECK(!strcmp(t, "home/x"));
  {
    MqttEntry a[4];
    int k = mqtt_parse_map("0 b 2 Light\n1 f 3 SetPoint\n2 f 1 TankLevel\n3 b 1 a/b\n", a, 4, 1024);
    MqttTplCtx ctx = { "Gar\"age", "c5/x", "cid", a, k };
    char o[512];
    const char* t1 = "{\"name\":\"{name}\",\"n\":{count},\"c\":[{{each}}{\"id\":\"{id}\",\"kind\":\"{kind}\",\"w\":{writable},\"ty\":\"{type}\"}{,}{{end}}]}";
    int len = mqtt_render_template(o, sizeof o, t1, ctx);
    CHECK(len == (int)strlen(o) && len > 0);
    CHECK(!strcmp(o, "{\"name\":\"Garage\",\"n\":4,\"c\":[{\"id\":\"Light\",\"kind\":\"switch\",\"w\":true,\"ty\":\"bool\"},{\"id\":\"SetPoint\",\"kind\":\"slider\",\"w\":true,\"ty\":\"real\"},{\"id\":\"TankLevel\",\"kind\":\"sensor\",\"w\":false,\"ty\":\"real\"},{\"id\":\"a/b\",\"kind\":\"sensor\",\"w\":false,\"ty\":\"bool\"}]}"));
    mqtt_render_template(o, sizeof o, "[{{each writable}}{id}{,}{{end}}][{{each readonly}}{id}{,}{{end}}]", ctx);
    CHECK(!strcmp(o, "[Light,SetPoint][TankLevel,a/b]"));
    mqtt_render_template(o, sizeof o, "{{each}}{state}|{set} {{end}}{base}/{client} {unknown} {\"a\":{\"b\":1}}", ctx);
    CHECK(!strcmp(o, "c5/x/Light|c5/x/Light/set c5/x/SetPoint|c5/x/SetPoint/set c5/x/TankLevel|c5/x/TankLevel/set c5/x/a/b|c5/x/a/b/set c5/x/cid {unknown} {\"a\":{\"b\":1}}"));
    CHECK(mqtt_render_template(o, 20, t1, ctx) == -1);
    mqtt_render_template(o, sizeof o, "{{each}}x{{", ctx);
    CHECK(!strcmp(o, "{{each}}x{{"));
    mqtt_render_template(o, sizeof o, "{name}", { nullptr, "b", "c", a, 0 });
    CHECK(!strcmp(o, "espLadder"));
  }
  {
    char f[64];
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "pump/run", nullptr) && !strcmp(f, "c5/ab/pump/run"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "{base}/announce", nullptr) && !strcmp(f, "c5/ab/announce"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "{base}/x/{base}", "/set") && !strcmp(f, "c5/ab/x/c5/ab/set"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "site/{base}", nullptr) && !strcmp(f, "site/c5/ab"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "/site/x", "/set") && !strcmp(f, "site/x/set"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "/{base}/x", nullptr) && !strcmp(f, "c5/ab/x"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "{Base}/x", nullptr) && !strcmp(f, "c5/ab/{Base}/x"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "{base", nullptr) && !strcmp(f, "c5/ab/{base"));
    // {name} and {client} work in every topic, {name} is made safe, a word means "written out in full" (no automatic base)
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "{name}/run", nullptr, "Lanes Scraper", "espLadder-1") && !strcmp(f, "Lanes_Scraper/run"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "{base}/{client}/{name}", "/set", "P#1+/x", "espLadder-1") && !strcmp(f, "c5/ab/espLadder-1/P_1__x/set"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "/{client}", nullptr, "n", "cid") && !strcmp(f, "cid"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "run", nullptr, "n", "cid") && !strcmp(f, "c5/ab/run"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "{name}/x", nullptr) && !strcmp(f, "{name}/x"));  // no value known: stays as typed
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "{client", nullptr, "n", "cid") && !strcmp(f, "c5/ab/{client"));
    CHECK(mqtt_full_topic(f, sizeof f, "c5/ab", "{count}/x", nullptr, "n", "cid") && !strcmp(f, "c5/ab/{count}/x"));
    {  // mqtt_expand: base null leaves {base}, flat turns / in the base into _, bounds
      char e[40];
      CHECK(mqtt_expand(e, sizeof e, "{base}/{name}", nullptr, "My Prog", "c", false) && !strcmp(e, "{base}/My_Prog"));
      CHECK(mqtt_expand(e, sizeof e, "{base}-{client}", "a/b", "n", "c", true) && !strcmp(e, "a_b-c"));
      memset(e, 'Z', sizeof e);
      CHECK(!mqtt_expand(e, 6, "{name}{name}", nullptr, "abc", "c", false) && e[0] == 0 && e[6] == 'Z');
      CHECK(mqtt_expand(e, 7, "{name}{name}", nullptr, "abc", "c", false) && !strcmp(e, "abcabc") && e[7] == 'Z');
    }
    // too small: empty result, never past the end
    char g[12]; memset(g, 'Z', sizeof g);
    CHECK(!mqtt_full_topic(g, 8, "c5/ab", "{base}/announce", nullptr) && g[0] == 0 && g[8] == 'Z' && g[11] == 'Z');
    memset(g, 'Z', sizeof g);
    CHECK(mqtt_full_topic(g, 8, "c5/ab", "x", nullptr) && !strcmp(g, "c5/ab/x") && g[8] == 'Z');
    memset(g, 'Z', sizeof g);
    CHECK(!mqtt_full_topic(g, 8, "c5/ab", "xy", nullptr) && g[0] == 0 && g[8] == 'Z');
    CHECK(!mqtt_full_topic(g, 0, "c5/ab", "x", nullptr));
    CHECK(!mqtt_full_topic(g, 1, "c5/ab", "x", nullptr) && g[0] == 0);
  }
  printf(fails ? "mqtt FAILED\n" : "mqtt ok\n");
  return fails ? 1 : 0;
}
