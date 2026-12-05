// Board definitions pasted from an AI (skill espladder-board-definition). Shared by the editor and the helper.
// Format (JSON):
// { "format": "espladder-board", "id": "my_board", "name": "My board (ESP32-S3)", "pioEnv": "my_board", "chip": "ESP32-S3",
//   "led": 2,                                           // optional: the pin of a plain on-board LED, if there is one
//   "startPin": 0, "stopPin": 4,                         // no longer used (they were for the old example project); older definitions still load
//   "oled": null  or  { "sda": 17, "scl": 18, "rst": 21, "vext": 36 },   // vext optional (LOW powers the screen)
//   "pins": [ { "pin": 0, "caps": "io", "warn": "BOOT button" }, { "pin": 34, "caps": "i" } ],   // caps io = input or output, i = input only
//   "reserved": [ { "pin": 6, "why": "Flash" } ],
//   "pio": { "board": "esp32dev", "flags": ["-DARDUINO_USB_CDC_ON_BOOT=0"], "extra": ["board_build.partitions = default_8MB.csv"] },
//   "requires": [ "tca9554", { "id": "tca9554", "version": "1.0.0", "settings": { "address": 32 } } ] }   // optional: libraries the board needs
// A requires entry is a library id, or { id, version (a minimum like "1.0.0"), settings (default values for the instance) }.
// It is data only: the editor offers to add the libraries after the board is loaded, and never blocks the board.
const CHIPS = ['ESP32', 'ESP32-S2', 'ESP32-S3', 'ESP32-C3', 'ESP32-C6', 'ESP32-H2'];
const isPin = (n) => Number.isInteger(n) && n >= 0 && n <= 48;
const SAFE_FLAG = /^-D[A-Za-z0-9_]+(=[A-Za-z0-9_.\-]+)?$/;
const REQ_ID = /^[a-z][a-z0-9_]{1,39}$/i;
const REQ_VERSION = /^\d+(\.\d+){0,2}$/;
const SAFE_EXTRA = /^(board_[a-z_.]+|upload_[a-z_]+|monitor_[a-z_]+) *= *[A-Za-z0-9_.,:\/\\\- ]{1,120}$/;

// Returns { errors: [text], board } (board is the cleaned definition when there are no errors).
export function checkBoard(def, builtin = []) {
  const errors = [];
  const e = (m) => errors.push(m);
  if (!def || typeof def !== 'object' || Array.isArray(def)) return { errors: ['Not a board definition (expected a JSON object)'] };
  if (def.format !== 'espladder-board') e('"format" must be "espladder-board"');
  if (typeof def.id !== 'string' || !/^[a-z0-9_]{3,40}$/.test(def.id)) e('"id" needs 3 to 40 lowercase letters, digits or underscores');
  if (typeof def.name !== 'string' || !def.name.trim() || def.name.length > 80) e('"name" is missing or too long');
  if (typeof def.pioEnv !== 'string' || !/^[a-z0-9_]{3,40}$/.test(def.pioEnv)) e('"pioEnv" needs 3 to 40 lowercase letters, digits or underscores');
  if (!CHIPS.includes(def.chip)) e(`"chip" must be one of ${CHIPS.join(', ')}`);
  for (const b of builtin) {
    if (b.id === def.id) e(`"id" ${def.id} is already a built in board, pick another`);
    if (b.pioEnv === def.pioEnv) e(`"pioEnv" ${def.pioEnv} is already a built in board, pick another`);
  }
  if (def.led !== undefined && !isPin(def.led)) e('"led" must be a GPIO number, or left out when the board has no plain LED');
  for (const k of ['startPin', 'stopPin']) if (def[k] !== undefined && !isPin(def[k])) e(`"${k}" must be a GPIO number`);
  if (def.oled !== null && def.oled !== undefined) {
    const o = def.oled;
    if (typeof o !== 'object') e('"oled" must be null or {sda, scl, rst}');
    else {
      for (const k of ['sda', 'scl', 'rst']) if (!isPin(o[k])) e(`"oled.${k}" must be a GPIO number`);
      if (o.vext !== undefined && !isPin(o.vext)) e('"oled.vext" must be a GPIO number');
    }
  }
  const seen = new Set();
  if (!Array.isArray(def.pins) || !def.pins.length) e('"pins" must list the usable GPIO pins');
  else def.pins.forEach((p, i) => {
    if (!p || !isPin(p.pin)) return e(`pins[${i}] needs a "pin" number`);
    if (p.caps !== 'io' && p.caps !== 'i') e(`pin ${p.pin}: "caps" must be "io" or "i"`);
    if (p.warn !== undefined && (typeof p.warn !== 'string' || p.warn.length > 80)) e(`pin ${p.pin}: "warn" must be short text`);
    if (seen.has(p.pin)) e(`pin ${p.pin} is listed twice`);
    seen.add(p.pin);
  });
  if (!Array.isArray(def.reserved)) e('"reserved" must be a list (it can be empty)');
  else def.reserved.forEach((p, i) => {
    if (!p || !isPin(p.pin) || typeof p.why !== 'string' || p.why.length > 80) return e(`reserved[${i}] needs "pin" and a short "why"`);
    if (seen.has(p.pin)) e(`pin ${p.pin} is both usable and reserved`);
  });
  if (Array.isArray(def.pins) && def.led !== undefined && isPin(def.led) && !def.pins.some((p) => p.pin === def.led)) e(`"led" pin ${def.led} is not in "pins"`);
  const pio = def.pio;
  if (!pio || typeof pio !== 'object') e('"pio" is missing');
  else {
    if (typeof pio.board !== 'string' || !/^[A-Za-z0-9_.\-]{2,60}$/.test(pio.board)) e('"pio.board" must be a PlatformIO board name like esp32dev');
    if (pio.flags !== undefined && (!Array.isArray(pio.flags) || pio.flags.some((f) => typeof f !== 'string' || !SAFE_FLAG.test(f)))) e('"pio.flags" must be a list of -DNAME or -DNAME=value flags');
    if (pio.extra !== undefined && (!Array.isArray(pio.extra) || pio.extra.some((f) => typeof f !== 'string' || !SAFE_EXTRA.test(f)))) e('"pio.extra" lines must look like "board_build.partitions = default_8MB.csv" (board_*, upload_* or monitor_* keys only)');
  }
  // requires: optional, kept as a normalised list of { id, version?, settings? }
  let requires;
  if (def.requires !== undefined) {
    if (!Array.isArray(def.requires) || def.requires.length > 8) e('"requires" must be a list of at most 8 library ids');
    else {
      requires = [];
      const ids = new Set();
      def.requires.forEach((r, i) => {
        const o = typeof r === 'string' ? { id: r } : r;
        if (!o || typeof o !== 'object' || Array.isArray(o) || typeof o.id !== 'string' || !REQ_ID.test(o.id)) return e(`requires[${i}] needs a library "id" (letters, digits, underscore)`);
        if (ids.has(o.id)) return e(`requires lists "${o.id}" twice`);
        ids.add(o.id);
        const out = { id: o.id };
        if (o.version !== undefined) {
          if (typeof o.version !== 'string' || !REQ_VERSION.test(o.version)) e(`requires "${o.id}": "version" must be a minimum like 1.0.0`);
          else out.version = o.version;
        }
        if (o.settings !== undefined) {
          const st = o.settings;
          if (!st || typeof st !== 'object' || Array.isArray(st) || Object.keys(st).length > 16) e(`requires "${o.id}": "settings" must be an object of numbers`);
          else {
            out.settings = {};
            for (const [k, v] of Object.entries(st)) {
              if (!/^[A-Za-z_]\w{0,31}$/.test(k) || !(typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))) e(`requires "${o.id}": setting "${k}" must be a number or true/false`);
              else out.settings[k] = typeof v === 'boolean' ? (v ? 1 : 0) : v;
            }
          }
        }
        requires.push(out);
      });
    }
  }
  if (errors.length) return { errors };
  const board = {
    format: 'espladder-board', // keeps the cleaned board valid when it is checked again (the build hook sends it to the helper)
    id: def.id, name: def.name.trim(), pioEnv: def.pioEnv, chip: def.chip,
    ...(def.led !== undefined ? { led: def.led } : {}),
    ...(def.startPin !== undefined ? { startPin: def.startPin } : {}), ...(def.stopPin !== undefined ? { stopPin: def.stopPin } : {}),
    oled: def.oled || null,
    pins: def.pins.map((p) => ({ pin: p.pin, caps: p.caps, ...(p.warn ? { warn: p.warn } : {}) })),
    reserved: def.reserved.map((p) => ({ pin: p.pin, why: p.why })),
    pio: { board: pio.board, flags: pio.flags || [], extra: pio.extra || [] },
    ...(requires && requires.length ? { requires } : {}),
    custom: true,
  };
  return { errors: [], board };
}

// firmware/include/board_custom.h for a definition
export function boardHeader(b) {
  const o = b.oled;
  return `// GENERATED by the ladder helper from a pasted board definition (${b.name}). Do not edit, the next build overwrites it.
#pragma once
#define BOARD_ID "${b.id}"
#define BOARD_CHIP "${b.chip}"
#define BOARD_HAS_OLED ${o ? 1 : 0}
${o ? `#define OLED_SDA ${o.sda}\n#define OLED_SCL ${o.scl}\n#define OLED_RST ${o.rst}\n${o.vext !== undefined ? `#define VEXT_PIN ${o.vext}\n` : ''}` : ''}${b.led !== undefined ? `#define LED_PIN ${b.led}\n` : ''}`;
}

// The platformio.ini section between BOARD-BEGIN and BOARD-END
export function boardIni(b) {
  const oledDep = b.oled ? `lib_deps =\n    \${env.lib_deps}\n    olikraus/U8g2@^2.35.0\n` : '';
  return `[env:${b.pioEnv}]
board = ${b.pio.board}
${b.pio.extra.map((x) => x + '\n').join('')}${oledDep}build_flags =
    \${env.build_flags}
    -DBOARD_CUSTOM
${b.pio.flags.map((f) => `    ${f}\n`).join('')}`;
}
