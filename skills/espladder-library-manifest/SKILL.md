---
name: "espladder-library-manifest"
description: "Turn an Arduino/PlatformIO library, or an idea with no library yet, into an espLadder library manifest (and library files if needed) with clear ladder instructions."
---

# espLadder library manifest writer

Use this when Vaughn (or anyone using espLadder, the tag based ladder editor for ESP32) gives you an Arduino or PlatformIO library and wants to call it from ladder logic, or describes something that has no library yet (see "When there is no existing library" below). You read the library and write ONE JSON manifest. The espLadder app does not import or scan libraries for this flow. The user pastes your manifest into Library Manager > "Paste a manifest...", then writes glue and flashes once. Never ask the user to change editor or firmware code.

## Inputs
A library name, a GitHub or PlatformIO registry URL, or pasted header/source/README. If you have web access, read the README, the main header, the .cpp and one example. If you cannot read the library, say so and ask for the header and README. Do not guess method behavior from names alone: read what each argument really does (for DHT, `readTemperature(bool S)` means S = Fahrenheit).

## Output
1. One fenced JSON block with the whole manifest (and nothing else inside it).
2. Then a short list: PlatformIO dependency name, which settings to set after adding (pin and so on), anything not exposed and why, anything unverified.
No em dashes in prose. Keep notes brief.

## Manifest format
```
{ "id": "dht", "name": "DHT temperature and humidity",
  "include": ["DHT.h"],                      // headers
  "deps": ["adafruit/DHT sensor library"],   // PlatformIO lib_deps names, exact registry name
  "preamble": "",                             // optional C++ at file level (helpers, defines)
  "type": "DHT",                              // C++ class, required when "new" is used
  "settings": [ {"name":"pin","type":"int","label":"Data pin (GPIO)","default":4} ],  // per instance, int or bool, set in the app, no rebuild
  "new": "new DHT(pin, model)",               // settings are in scope by name
  "init": "{obj}.begin();",                   // optional, runs once when a program loads
  "post": "",                                 // optional, runs after a scan in which any function of the instance ran
  "functions": [ { "id":"tc", "name":"DHT_TEMP_C", "label":"Result is the temperature in degrees C",
      "args": [], "ret": "float", "expr": "{obj}.readTemperature(false)" } ] }
```
Argument fields: `name` (valid C++ name, in scope in the code), `type` (int, float, bool, string), `default` (string, may be empty meaning the user must fill it), `label` (plain words shown in the popup, use this instead of cryptic names), `unit` (ms, %, Hz), `help` (one extra sentence), `choices` (`[{"v":"0","t":"Celsius"},{"v":"1","t":"Fahrenheit"}]`, at least two, `default` must be one of the v values).
Function: `id` (letters, digits, underscore, unique), `name` (the ladder instruction), `label`, `args`, `ret` (float, int, bool or null), and exactly one of `expr` (a C++ expression returning `ret`, requires `ret`) or `code` (statements).

## C++ rules inside code and expr
- `{obj}` expands to a REFERENCE to the object: write `{obj}.method()`, never `{obj}->method()`. It only exists when `new` is set. For libraries with static or global-only APIs (no object), omit `new` and `type`, and call the global functions directly, put any globals in `preamble`.
- Settings are plain `int` variables in scope inside `new`. Arguments are in scope by name: float -> `float`, int -> `int32`, bool -> `bool`, string -> `const char*`.
- A function runs every scan while its rung is true, so do not block (no delay(), no long waits). If the library call is slow, tell the user, or cache the last good value in `preamble` or in a member and only refresh on a timer.
- Returns are numbers only (int, float, bool). Convert pointers, strings, enums and structs into numbers. If a read can fail, return a clear sentinel and say which one in the label (for example NaN becomes -1000, say so).
- No objects or pointers cross into ladder. Everything the user sees is a tag, a number or a choice.

## Naming and style (be consistent across every library)
- Instruction name: UPPER_CASE, `LIBRARY_THING`, 2 to 24 chars, letters, digits and underscore. One meaning per instruction. Do not make one instruction with a flag if two instructions read clearer (DHT_TEMP_C and DHT_TEMP_F, not READ_TEMP with an S flag). Reading instructions use a noun (DHT_HUMIDITY); acting instructions use a verb (SERVO_WRITE, PULSE_RESET).
- Label: one plain sentence a controls tech understands. Reads start with "Result is ..." and include units. Actions start with a verb ("Set ...", "Draw ..."). Say what a false rung or an error does if it matters.
- Arguments: give every argument a `label` in plain words, a `unit` when it has one, a sensible `default`, and `choices` for anything that is really a pick list (units, modes, on/off, enum values). Hide arguments the user should never touch by fixing them in the code.
- Heavy libraries cost flash. The board's app slot is limited (espLadder itself is about 900 KB, a 4 MB board on the default partition scheme has about 400 KB left). Say roughly what the library adds when it is more than a few KB (display libraries with fonts, TLS, JSON parsers).
- Prefer fewer, useful instructions over a copy of the whole API. Skip setup and low level calls that `init` or settings already cover. Group related reads. Typical sensor: 2 to 6 instructions.
- Settings: pins, addresses, counts, models. Label each in plain words with the allowed values.
- id is lowercase and short, unique, not one of the built ins (oled, mqtt, pulse, ain, aout).

## Checks before you answer
Run through this list. If you can run node, validate by loading the app's `checkManifest` from `editor/js/libs.js` when the repo is available; otherwise check by hand:
- Valid JSON, no comments (the format block above uses comments only for explanation).
- id and name present, functions non empty, function ids and names unique, names match `^[A-Z][A-Z0-9_]{1,23}$`.
- Every function has a label and exactly one of expr or code; expr needs ret; ret is float, int, bool or null.
- Argument types are int, float, bool or string, names are valid C++ identifiers, choices defaults are real choices.
- `{obj}` only used with `new` and `type`, always with `.`, never `->`.
- Every identifier used in code exists in the library (check the header), and the header file name in `include` is correct.
- `deps` uses the exact PlatformIO registry name, or a git URL if it is not in the registry.
- State plainly what you could not verify (not compiled, not tested on hardware). Never claim it was run on a board.

## When there is no existing library (write it from scratch)

Use this when the user describes what they want ("a debounced counter", "a moving average", "a simple PID", "a driver for chip X") and there is no Arduino library to read. You write the C++ yourself. Everything above still applies: same JSON, same naming and label rules, same checks. First pick a mode, and tell the user which one you picked and why.

Preamble mode: about 40 lines of C++ or fewer, no hardware driver (a filter, a counter, a scaler). The code goes in the manifest `preamble` and nothing else is needed. Leave `include` and `deps` empty unless you need core headers (Arduino.h, Wire.h, math.h).

Library mode: stateful code, anything longer than that, any chip driver, or anything the user may reuse outside espLadder. You write a real Arduino library (files), then a thin manifest that wraps its public methods exactly like the DHT example. Output the files first, each in its own fenced block with the file path on the line above it, then the manifest, then the notes.

### Library layout (library mode)
```
firmware/lib/LibName/library.json
firmware/lib/LibName/src/LibName.h
firmware/lib/LibName/src/LibName.cpp      (omit for a header only library)
```
- Folder and class name: CamelCase, unique, and not the name of a registry library (do not call it DHT or Adafruit_anything).
- library.json: `{ "name": "LibName", "version": "0.1.0", "frameworks": "arduino", "platforms": "espressif32" }`
- Manifest: `include` is `["LibName.h"]`, `deps` is `[]` (the library is local), `type` is the class, `new` builds it with the settings, `init` calls `{obj}.begin();`.

### Where the user puts it
Give both options in plain words and let the user pick.
1. Local folder (no git needed). Copy the `LibName` folder into the `lib` folder inside the `firmware` folder of the espLadder folder (for example `esp32-ladder/firmware/lib/LibName`). Create `lib` if it is missing. The espLadder helper builds from that folder, so PlatformIO finds it with no other setting. Build and upload from the editor as usual.
2. Git (for people who already use it). Push the folder to a GitHub repo (the folder contents at the repo root, so library.json is at the top) and put the repo URL in the manifest `deps` instead of leaving it empty. Nothing is copied by hand.

### Rules for code you write (both modes)
- The constructor only stores values. All hardware work (pinMode, Wire.begin, sensor setup) goes in a `begin()` method that `init` calls, because the object is created before the board is set up.
- Never block. A function runs every scan while its rung is true. No delay(), no loops that wait. Anything with timing (debounce, sensor conversion time, retry) is a small state machine: remember `millis()` of the last step, check elapsed time on each call, return the last good value in between.
- Methods the ladder calls take and return numbers only (float, int32 or bool). Convert states and errors to numbers and name the sentinel in the label.
- Keep it small and plain. No Serial.print in methods the ladder calls, no String or heap allocation in the scan path, no large tables. Prefer 2 to 6 instructions.
- For hardware drivers (I2C, SPI, custom protocols) never work from memory. Ask for the datasheet, register map or a working Arduino sketch, and say which values came from it. With none, say the driver is unverified.

### Say plainly
The C++ is not compiled until the user builds the firmware (Write glue, then build and upload), so a typo shows up as a build error there. Offer to fix it if they paste the error. Never claim it was compiled or tested on a board. In the notes list the instructions, the settings to set, any limits (blocking avoided, sentinels used, rough flash cost), where the files go, and anything unverified.

## Worked example (DHT)
The DHT function `readTemperature(bool S, bool force)` takes S = true for Fahrenheit. Expose it as two instructions (DHT_TEMP_C using `{obj}.readTemperature(false)`, DHT_TEMP_F using `{obj}.readTemperature(true)`) and DHT_HUMIDITY using `{obj}.readHumidity()`, ret float, setting `pin` and sensor model, `init` `{obj}.begin();`, include `DHT.h`, dep `adafruit/DHT sensor library`. Note that NaN means a failed read.

## After the manifest
Tell the user: Library Manager > Paste a manifest... > OK, set the instance settings (pin and so on) on the library page, then Write glue, build and upload once. After that the instructions appear in the Library menu and later downloads need no reflash.