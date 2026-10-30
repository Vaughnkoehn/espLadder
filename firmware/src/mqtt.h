// MQTT client for the ladder runtime (runs on the Arduino loop task, never on the scan task).
#pragma once
#include <Arduino.h>

String mqtt_get_template();                // user written tag list template
bool mqtt_set_template(const String& text);
void mqtt_set_name(const char* name);  // device name shown in the announce message (program name)
void mqtt_begin(int32_t* dt);   // after LittleFS and WiFi are started
void mqtt_loop();               // call often (every loop pass), it never blocks for long
bool mqtt_connected();
bool mqtt_enabled();
bool mqtt_ready();              // enabled with a broker host set (the "MQTT enabled" device tag)
int mqtt_last_error();          // PubSubClient state() of the last failed connect, 0 when connected, enabled-but-never-tried, or off
bool mqtt_sp_online();          // Sparkplug B session open
String mqtt_config_json();      // settings without the password, plus connection state
bool mqtt_set_config(const String& text);  // "key=value" lines: enabled host port user pass base retain interval announce atopic aretain,
                                           // Sparkplug B: plain sp spgroup spnode spdevice spntp (see sparkplug_core.h)
bool mqtt_set_map(const String& text);     // tag map from the editor, see mqtt_core.h
int mqtt_map_count();

// Used by the generated LIB glue (safe to call from the scan task, they only queue or read a table).
void mqtt_publish(const char* topic, float value, bool retain);
void mqtt_publish_changed(const char* topic, float value, bool retain);
void mqtt_publish_text(const char* topic, const char* text, bool retain);
float mqtt_value(const char* topic);
