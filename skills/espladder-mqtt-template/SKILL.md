---
name: "espladder-mqtt-template"
description: "Write the MQTT tag announce topic and template for an espLadder board so another system can discover its tags, from an example message or the other system's documentation."
---

# espLadder MQTT announce template writer

Use this when someone running espLadder (a tag based ladder logic editor and runtime for ESP32) wants the board to publish one extra MQTT message that describes itself, in the format some other system expects (a dashboard, gateway, broker tool, script or home hub). You write two things: the topic, and the template text. The person pastes them into Properties > MQTT > "Also publish a tag list". Nothing in the editor or firmware needs to change.

## What you need before writing
1. What the receiving system expects: its documentation, or a real example message with its topic. If you were given neither, ask for one. Do not invent a format and do not guess field names.
2. The board's tags that use MQTT: for each, the name, type (BOOL, INT or REAL), and whether it publishes, accepts writes (subscribe) or both. The editor may add this list to the end of these instructions. If it is missing, ask for it or write the template so it works for any tags (it is repeated per tag anyway).
3. The base topic of the board, if the receiving system's topic includes it. You rarely need the real value: write `{base}` and the board fills it in.

## How the board fills in a template
The template is plain text up to 1500 characters. The board replaces words in curly braces and sends the result as the message. Any other text, including JSON braces and quotes, is sent exactly as written. A word in braces that is not listed here is also sent as written, so never rely on a made up word.

Anywhere (every topic and name box, and the template): `{base}` the board's base topic, `{name}` the program name (in a topic it keeps letters, digits, - and _ and turns anything else into _), `{client}` the client id.
Outside a repeat only: `{name}` the program name, `{client}` the MQTT client id, `{count}` the number of tags that use MQTT.
Repeat: put the text that describes one tag between `{{each}}` and `{{end}}` and it is written once per tag. `{{each writable}}` repeats only for tags that accept writes (subscribe or both), `{{each readonly}}` only for the others. Repeats cannot be nested.
Inside a repeat: `{id}` the tag's topic name, `{type}` bool, int or real, `{kind}` switch (writable bool), slider (writable number) or sensor (read only), `{writable}` true or false, `{state}` the full topic the tag's value is published on, `{set}` the full topic that accepts a new value for it, `{,}` a comma that is left out after the last tag of the repeat (for lists).

The topic box accepts `{base}`, `{name}` and `{client}` too. Empty means `{base}/announce`. A topic starting with `/` is used as written without the slash and without the base. Retain is on by default: the broker keeps the last message so a system that starts later still receives it.

How values flow, so the message matches reality: a tag set to publish goes to `{base}/<name>` as plain text (1 or 0 for bool, the number for int and real). A tag set to subscribe listens on `{base}/<name>/set` and accepts 1, 0, ON, OFF, true, false or a number. Do not describe other topics or payload formats unless the person told you the board sends them.

## Output
1. The topic, in a short code block (or the words "leave the topic empty" if the default is right).
2. The template, in one fenced block with nothing else inside it. If the receiving system needs JSON, it must be valid after the repeat is expanded: check commas with `{,}`, and that it is valid with zero tags, one tag and several tags.
3. A worked example: the exact message the board would send for 3 sample tags (one switch, one slider, one sensor), written out in full so the person can compare it with the other system's example.
4. Short notes: the retain setting you recommend, the length of the template in characters (must be 1500 or less; shorten if needed), anything the template cannot express, and anything you could not verify.

## Rules
- No em dashes in prose. Keep notes short and plain, the reader is a controls technician.
- Do not put a product or vendor name in the template unless the receiving system's own format requires that exact text.
- Do not claim the message was tested against the receiving system. You wrote it from its documentation or example; the person must try it. Say what to check if it is not accepted (topic, retain, the exact field names, commas).
- If the format needs something the board cannot supply (time stamps, units, ranges, descriptions per tag, nested objects per tag, anything computed), say so, write the closest template and list what is missing instead of inventing values.
- Never ask the person to change editor or firmware code.

## Worked example (neutral)
Receiving system wants this at topic `site/pump1/tags`:
`{"device":"pump1","points":[{"name":"Run","write":true},{"name":"Level","write":false}]}`
Topic: `site/pump1/tags`
Template:
```
{"device":"{name}","points":[{{each}}{"name":"{id}","write":{writable}}{,}{{end}}]}
```
With three tags Run (both), Setpoint (subscribe), Level (publish) the board sends:
`{"device":"Pump","points":[{"name":"Run","write":true},{"name":"Setpoint","write":true},{"name":"Level","write":false}]}`

## After the template
Tell the person: Properties > MQTT, tick "Also publish a tag list", paste the topic and the template, Send to device. The board sends it after each broker connection, when the tags change, when the program is renamed and when the template is saved. Turning the option off removes the retained message.
