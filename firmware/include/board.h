// Per-board constants. Pin numbers written from memory of the pinouts, verify on your board.
// BOARD_HAS_OLED 1 means a 128x64 SSD1306 on I2C with the pins below; boards without one skip the status screen.
#pragma once

#if defined(BOARD_HELTEC_V3)
  #define BOARD_ID "heltec_wifi_kit_32_v3"
  #define BOARD_CHIP "ESP32-S3"
  #define BOARD_HAS_OLED 1
  #define OLED_SDA 17
  #define OLED_SCL 18
  #define OLED_RST 21
  #define VEXT_PIN 36   // LOW powers the OLED rail
  #define LED_PIN 35
#elif defined(BOARD_HELTEC_V2)
  #define BOARD_ID "heltec_wifi_kit_32_v2"
  #define BOARD_CHIP "ESP32"
  #define BOARD_HAS_OLED 1
  #define OLED_SDA 4
  #define OLED_SCL 15
  #define OLED_RST 16
  #define VEXT_PIN 21   // LOW powers the OLED rail
  #define LED_PIN 25
#elif defined(BOARD_ESP32_DEVKIT)
  #define BOARD_ID "esp32_devkit_v1"
  #define BOARD_CHIP "ESP32"
  #define BOARD_HAS_OLED 0
  #define LED_PIN 2
#elif defined(BOARD_ESP32S3_DEVKITC)
  #define BOARD_ID "esp32_s3_devkitc_1"
  #define BOARD_CHIP "ESP32-S3"
  #define BOARD_HAS_OLED 0
  #define LED_PIN 2     // no plain LED on this board, wire one here
#elif defined(BOARD_ESP32C3_DEVKITM)
  #define BOARD_ID "esp32_c3_devkitm_1"
  #define BOARD_CHIP "ESP32-C3"
  #define BOARD_HAS_OLED 0
  #define LED_PIN 3     // the on-board LED is an RGB part, wire a plain one here
#elif defined(BOARD_D1_MINI32)
  #define BOARD_ID "wemos_d1_mini32"
  #define BOARD_CHIP "ESP32"
  #define BOARD_HAS_OLED 0
  #define LED_PIN 2
#elif defined(BOARD_CUSTOM)
  #include "board_custom.h"   // written by the helper from a pasted board definition
#else
  #error "Define a board, for example -DBOARD_HELTEC_V3"
#endif
