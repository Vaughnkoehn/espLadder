// Default: no embedded program. The ladder editor writes this file when you export a project or build a binary.
#pragma once
#include <stdint.h>
#include <stddef.h>
#define EMBED_CRC 0u
static const uint8_t EMBED_PROG[] = { 0 };
static const size_t EMBED_LEN = 0;
static const char EMBED_MQTT[] = "";
static const char EMBED_NAME[] = "";
static const char EMBED_AP[] = "";
