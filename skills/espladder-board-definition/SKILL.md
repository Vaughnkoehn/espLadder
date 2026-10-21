---
name: "espladder-board-definition"
description: "Turn an ESP32 board name or pinout link into an espLadder board definition JSON to paste into Add board."
---

# espLadder board definition

Use this when the user wants to program a new ESP32 board with espLadder (a ladder logic editor and runtime). Output ONE JSON object in a code block, nothing else needed, that the user pastes into Controller Properties > Board > Add board.

## Steps

1. Identify the exact board and module (for example ESP32-S3-WROOM-1 N16R8, LOLIN S3 Mini, XIAO ESP32C3). If it is unclear, ask one short question. Use the manufacturer pinout page or the PlatformIO board page when you can look them up. Do not guess pins from memory when a source is available, and say so when you had to.
2. Find the PlatformIO board id (the `board =` value, for example `esp32dev`, `esp32-s3-devkitc-1`, `lolin_s3_mini`, `seeed_xiao_esp32c3`). Check it exists in the PlatformIO registry.
3. Fill in the format below.

## Format

```json
{
  "format": "espladder-board",
  "id": "lolin_s3_mini",
  "name": "LOLIN S3 Mini (ESP32-S3)",
  "pioEnv": "lolin_s3_mini",
  "chip": "ESP32-S3",
  "led": 47,
  "startPin": 0,
  "stopPin": 4,
  "oled": null,
  "pins": [
    { "pin": 0, "caps": "io", "warn": "BOOT button, boot strap" },
    { "pin": 4, "caps": "io" },
    { "pin": 34, "caps": "i" }
  ],
  "reserved": [
    { "pin": 19, "why": "USB D-" }
  ],
  "pio": {
    "board": "lolin_s3_mini",
    "flags": ["-DARDUINO_USB_CDC_ON_BOOT=1"],
    "extra": ["board_build.partitions = default.csv"]
  }
}
```

## Rules the app enforces (it rejects anything else)

- `format` is exactly `espladder-board`.
- `id` and `pioEnv`: 3 to 40 lowercase letters, digits, underscores. They must not equal a built in board: heltec_wifi_kit_32_v3 / heltec_v3, heltec_wifi_kit_32_v2 / heltec_v2, esp32_devkit_v1 / esp32_devkit, esp32_s3_devkitc_1 / esp32_s3_devkitc, esp32_c3_devkitm_1 / esp32_c3_devkitm, wemos_d1_mini32 / d1_mini32.
- `chip` is one of ESP32, ESP32-S2, ESP32-S3, ESP32-C3, ESP32-C6, ESP32-H2.
- `led` is the GPIO of the on-board plain LED and MUST also appear in `pins`. If the only LED is an addressable RGB part (WS2812), pick a free GPIO the user can wire an LED to and say so in that pin's `warn`.
- `startPin` (a button, usually BOOT) and `stopPin` (a free pin the example grounds to stop) are optional GPIO numbers, used only for the example project.
- `oled` is `null` when there is no built in screen. Otherwise `{ "sda": n, "scl": n, "rst": n }` for an SSD1306 128x64 on I2C, plus `"vext": n` if a pin must be driven LOW to power it. Only add an oled when the board really has one.
- `pins` lists every GPIO the user may use as an input or output. `caps` is `io` (input or output) or `i` (input only, like ESP32 GPIO 34 to 39). Put short `warn` text (80 characters at most) on boot strapping pins, buttons, LEDs and anything needing care. Leave out pins used for flash, PSRAM, USB and UART0 and list those in `reserved` instead, each with a short `why`. A pin must not be in both lists.
- `pio.board` is the PlatformIO board id. `pio.flags` takes only `-DNAME` or `-DNAME=value` (letters, digits, underscore, dot, dash). Use it for things like `-DARDUINO_USB_CDC_ON_BOOT=1` when the board uses its native USB for serial. `pio.extra` takes only lines starting with `board_`, `upload_` or `monitor_`, written `key = value` (for example `board_build.partitions = default_8MB.csv`, `board_upload.flash_size = 8MB`, `upload_speed = 460800`). Never add lib_deps, build scripts, URLs or shell text.

## Chip notes

- Original ESP32: GPIO 6 to 11 are flash (reserved), 34 to 39 are input only, ADC2 pins do not work with WiFi. Strapping pins 0, 2, 5, 12, 15 deserve a warn.
- ESP32-S3: 19 and 20 are USB, 26 to 32 flash, 33 to 37 are PSRAM on octal PSRAM modules (R8), 0, 3, 45, 46 strapping. 43 and 44 are UART0.
- ESP32-C3: 11 to 17 flash on most modules, 18 and 19 USB, 20 and 21 UART0, 2, 8, 9 strapping.

## Output

Give the JSON in one code block, then two or three short lines: which pinout source you used, anything you were unsure about (pins to check against the board), and that the first firmware build needs PlatformIO to download the platform. Do not use em dashes. Remind the user the pin lists are only as good as the source and to check them against the board.