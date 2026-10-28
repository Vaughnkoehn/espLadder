// Shared constants and helpers for the project model.
// Tag based: programs reference tags by name only. There are no file addresses (no I:0/0, B3:0/0).
// Each tag has a kind: input (reads a pin), output (drives a pin) or memory (internal).
// The compiler assigns every tag a slot in the data table (its position in project.tags);
// users never see or type slot numbers.
export const DT_SIZE = 1024;      // size of the data table in slots (one 32 bit value per slot)
export const OPS = {
  SOR: 0x01, EOR: 0x02,
  XIC: 0x10, XIO: 0x11,
  OTE: 0x20, OTL: 0x21, OTU: 0x22,
  BRS: 0x30, BRN: 0x31, BRE: 0x32,
  EQU: 0x40, NEQ: 0x41, GRT: 0x42, LES: 0x43, GEQ: 0x44, LEQ: 0x45,
  ADD: 0x50, SUB: 0x51, MUL: 0x52, DIV: 0x53, MOV: 0x54, CLR: 0x55,
  TON: 0x60, TOF: 0x61, RTO: 0x62, CTU: 0x63, CTD: 0x64, RES: 0x65, ONS: 0x66,
  JSR: 0x70, RET: 0x71,
  LIB: 0x80,
  SCL: 0x56,
};
export const CONTACTS = ['XIC', 'XIO'];
export const COILS = ['OTE', 'OTL', 'OTU'];
export const COMPARES = ['EQU', 'NEQ', 'GRT', 'LES', 'GEQ', 'LEQ'];
export const MATHS = ['ADD', 'SUB', 'MUL', 'DIV'];
export const TIMERS = ['TON', 'TOF', 'RTO'];
export const COUNTERS = ['CTU', 'CTD'];
export const CMP_SYM = { EQU: '=', NEQ: '<>', GRT: '>', LES: '<', GEQ: '>=', LEQ: '<=' };
export const MATH_SYM = { ADD: '+', SUB: '-', MUL: '*', DIV: '/' };
export const KINDS = ['input', 'output', 'memory', 'device'];
// Device tags: the firmware keeps these tags up to date with values about the board itself. Read only in ladder.
// id is sent to the board as pin 200 + id (firmware/src/ladder_vm.h LVM_DEV_BASE). Keep in sync with main.cpp devValue().
export const DEV_BASE = 200;
export const DEVICE_SOURCES = [
  { id: 0, name: 'Scan time, last (us)', type: 'INT', fast: true },
  { id: 1, name: 'Scan time, longest since load (us)', type: 'INT', fast: true },
  { id: 2, name: 'Scan time, average (us)', type: 'INT', fast: true },
  { id: 3, name: 'Scan overrun (scan took longer than its period)', type: 'BOOL', fast: true },
  { id: 4, name: 'Scan overrun count', type: 'INT', fast: true },
  { id: 5, name: 'Free heap (bytes)', type: 'INT' },
  { id: 6, name: 'Lowest free heap ever (bytes)', type: 'INT' },
  { id: 7, name: 'Uptime (seconds)', type: 'INT' },
  { id: 8, name: 'WiFi signal (dBm)', type: 'INT' },
  { id: 9, name: 'WiFi connected', type: 'BOOL' },
  { id: 10, name: 'Last restart reason (1 power on, 3 software, 4 crash, 5 to 7 watchdog, 9 brownout)', type: 'INT' },
  { id: 11, name: 'Chip temperature (deg C)', type: 'REAL' },
  { id: 12, name: 'Battery voltage (V, Heltec V3)', type: 'REAL' },
  { id: 13, name: 'Library core busy (%) (libraries, WiFi and the web server share that core)', type: 'INT' },
  { id: 14, name: 'MQTT enabled (broker host set and the switch is on)', type: 'BOOL' },
  { id: 15, name: 'MQTT connected to the broker', type: 'BOOL' },
  { id: 16, name: 'MQTT last connect error (0 none, 4 bad login, 5 not allowed, 3 broker unavailable, -2 no answer, -4 timed out)', type: 'INT' },
  { id: 17, name: 'Sparkplug B online (birth sent, session open)', type: 'BOOL' },
];
export const deviceSource = (id) => DEVICE_SOURCES.find((s) => s.id === id) || null;
export const kindsFor = (type) => (type === 'BOOL' ? KINDS : ['memory', 'device']);
export const TYPES = ['BOOL', 'INT', 'REAL', 'TIMER', 'COUNTER'];
export const TYPE_SIZE = { BOOL: 1, INT: 1, REAL: 1, TIMER: 5, COUNTER: 7 };
// Members of structured tags. Each member is its own slot after the tag's base slot.
export const MEMBERS = {
  TIMER: { PRE: 0, ACC: 1, EN: 2, TT: 3, DN: 4 },
  COUNTER: { PRE: 0, ACC: 1, CU: 2, CD: 3, DN: 4, OV: 5, UN: 6 },
};
export const BOOL_MEMBERS = { TIMER: ['EN', 'TT', 'DN'], COUNTER: ['CU', 'CD', 'DN', 'OV', 'UN'] };
export const PROG_MODES = ['scan', 'timer', 'start', 'call', 'off'];
export const PROG_MODE_NAMES = { scan: 'Every scan', timer: 'Timer based', start: 'Once at start', call: 'Called only (JSR)', off: 'Disabled' };
// Parameters of each instruction (element fields). Tag fields name a tag, others take a tag, a member or a number.
export const INSTR = {
  XIC: ['tag'], XIO: ['tag'], OTE: ['tag'], OTL: ['tag'], OTU: ['tag'],
  EQU: ['a', 'b'], NEQ: ['a', 'b'], GRT: ['a', 'b'], LES: ['a', 'b'], GEQ: ['a', 'b'], LEQ: ['a', 'b'],
  ADD: ['a', 'b', 'dest'], SUB: ['a', 'b', 'dest'], MUL: ['a', 'b', 'dest'], DIV: ['a', 'b', 'dest'],
  SCL: ['a', 'inLo', 'inHi', 'outLo', 'outHi', 'dest'],
  MOV: ['a', 'dest'], CLR: ['dest'],
  TON: ['tag'], TOF: ['tag'], RTO: ['tag'], CTU: ['tag'], CTD: ['tag'], RES: ['tag'], ONS: ['tag'],
  JSR: ['prog'], RET: [],
  LIB: [], // library function: fields come from the library manifest (see libs.js)
};
export const PARAM_LABEL = { tag: 'Tag', a: 'Source A', b: 'Source B', dest: 'Destination', prog: 'Program', inLo: 'Input Low', inHi: 'Input High', outLo: 'Output Low', outHi: 'Output High' };
export const INSTR_NAMES = {
  XIC: 'Examine If Closed',
  XIO: 'Examine If Open',
  OTE: 'Output Energize',
  OTL: 'Output Latch',
  OTU: 'Output Unlatch',
  EQU: 'Equal', NEQ: 'Not equal', GRT: 'Greater than', LES: 'Less than', GEQ: 'Greater or equal', LEQ: 'Less or equal',
  ADD: 'Add', SUB: 'Subtract', MUL: 'Multiply', DIV: 'Divide', SCL: 'Scale', MOV: 'Move', CLR: 'Clear',
  TON: 'Timer On Delay', TOF: 'Timer Off Delay', RTO: 'Retentive Timer On',
  CTU: 'Count Up', CTD: 'Count Down', RES: 'Reset timer or counter', ONS: 'One Shot',
  JSR: 'Jump to Subroutine (run a program)', RET: 'Return',
  LIB: 'Library function',
  BR: 'Branch',
};
// Instructions that sit in a rung as a box (not a contact or coil symbol)
export const isBox = (t) => !!INSTR[t] && !CONTACTS.includes(t) && !COILS.includes(t);
// Instructions that belong at the right edge of a rung
export const isOutputLike = (t) => COILS.includes(t) || MATHS.includes(t) || TIMERS.includes(t) || COUNTERS.includes(t) || ['SCL', 'MOV', 'CLR', 'RES', 'JSR', 'RET', 'LIB'].includes(t);

export const validName = (n) => /^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(n);

export function tagByName(project, name) {
  return project.tags.find((t) => t.name === name);
}

// Slot layout: tags get slots in list order. BOOL, INT and REAL use one slot, TIMER five, COUNTER seven.
const slotCache = new WeakMap();
export function slotMap(project) {
  const sig = project.tags.map((t) => `${t.name}:${t.type || 'BOOL'}`).join('|');
  const c = slotCache.get(project.tags);
  if (c && c.sig === sig) return c;
  const bases = new Map(), baseOfIndex = [];
  let n = 0;
  project.tags.forEach((t, i) => {
    baseOfIndex.push(n);
    if (!bases.has(t.name)) bases.set(t.name, { base: n, idx: i, type: t.type || 'BOOL' });
    n += TYPE_SIZE[t.type || 'BOOL'] || 1;
  });
  const m = { sig, bases, baseOfIndex, total: n };
  slotCache.set(project.tags, m);
  return m;
}
export const slotBase = (project, tagIdx) => slotMap(project).baseOfIndex[tagIdx];

// Data table slot of a tag reference ("Name" or "Name.MEMBER"), or -1.
export function tagSlot(project, ref) {
  const m = slotMap(project);
  const dot = ref.indexOf('.');
  if (dot < 0) { const b = m.bases.get(ref); return b ? b.base : -1; }
  const b = m.bases.get(ref.slice(0, dot));
  const off = b && MEMBERS[b.type] ? MEMBERS[b.type][ref.slice(dot + 1)] : undefined;
  return off === undefined ? -1 : b.base + off;
}

// What an operand text means: a number, a tag or a tag member. Returns
// { kind:'const', float, value } | { kind:'slot', slot, float, bool, tag, member } | { error }.
export function parseRef(project, text) {
  const t = String(text ?? '').trim();
  if (!t) return { error: 'is empty' };
  if (/^[+-]?\d+$/.test(t)) return { kind: 'const', float: false, value: parseInt(t, 10) };
  if (/^[+-]?(\d+\.\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) || /^[+-]?\d+[eE][+-]?\d+$/.test(t)) return { kind: 'const', float: true, value: parseFloat(t) };
  const dot = t.indexOf('.');
  const name = dot < 0 ? t : t.slice(0, dot);
  const tag = tagByName(project, name);
  if (!tag) return { error: `uses unknown tag "${name}"` };
  const type = tag.type || 'BOOL';
  if (dot < 0) {
    if (type === 'TIMER' || type === 'COUNTER') return { error: `"${name}" is a ${type.toLowerCase()}, pick a member such as ${name}.ACC` };
    return { kind: 'slot', slot: slotMap(project).bases.get(name).base, float: type === 'REAL', bool: type === 'BOOL', tag, member: null };
  }
  const member = t.slice(dot + 1);
  const off = MEMBERS[type]?.[member];
  if (off === undefined) return { error: `"${name}" has no member "${member}"` };
  return { kind: 'slot', slot: slotMap(project).bases.get(name).base + off, float: false, bool: BOOL_MEMBERS[type].includes(member), tag, member };
}

// Projects hold a list of programs (files). project.rungs always means the rungs of the program being
// edited. It is an accessor, so it is not saved; call adopt() after any JSON.parse of a project.
// A leg that holds nothing but another branch is the same as that branch's legs sitting next to it, so draw them lined up.
// Returns true when something was merged (element paths change then).
export function flattenBranches(project) {
  let hit = false;
  const walk = (seq) => {
    for (const el of seq) {
      if (el.t !== 'BR' || !Array.isArray(el.legs)) continue;
      el.legs.forEach(walk);
      const out = [];
      for (const leg of el.legs) {
        if (leg.length === 1 && leg[0].t === 'BR' && Array.isArray(leg[0].legs)) { out.push(...leg[0].legs); hit = true; } else out.push(leg);
      }
      el.legs = out;
    }
  };
  for (const pr of project.programs || []) for (const r of pr.rungs || []) walk(r.elements || []);
  return hit;
}
export function adopt(project) {
  if (!project.programs) {
    project.programs = [{ name: 'Main', mode: 'scan', intervalMs: 100, rungs: project.rungs || [{ comment: '', elements: [] }] }];
    project.version = Math.max(project.version || 0, 3);
  }
  if (!(project.active >= 0 && project.active < project.programs.length)) project.active = 0;
  if (!Array.isArray(project.libs)) project.libs = [];
  if (!project.manifests) project.manifests = {};
  // Forces (see editor/js/force.js): a list of {ref, value} plus the master switch. They are saved with the project.
  if (!Array.isArray(project.forces)) project.forces = [];
  if (project.forcesOn === undefined) project.forcesOn = true;
  if (!project.retainPeriod) project.retainPeriod = 30;
  Object.defineProperty(project, 'rungs', {
    configurable: true, enumerable: false,
    get() { return this.programs[this.active].rungs; },
    set(v) { this.programs[this.active].rungs = v; },
  });
  flattenBranches(project);
  return project;
}
export const currentProgram = (project) => project.programs[project.active];

export function newTag(project, kind, type = 'BOOL') {
  const base = type === 'TIMER' ? 'Timer' : type === 'COUNTER' ? 'Counter' : type === 'INT' ? 'Int' : type === 'REAL' ? 'Real' : kind === 'input' ? 'Input' : kind === 'output' ? 'Output' : 'Tag';
  let n = 1;
  while (tagByName(project, `${base}${n}`)) n++;
  const t = { name: `${base}${n}`, type, kind: type === 'BOOL' ? kind : 'memory', desc: '', pin: null, pull: type === 'BOOL' && kind === 'input' ? 'up' : 'none', invert: false };
  if (type === 'TIMER') t.preset = 1000;
  if (type === 'COUNTER') t.preset = 10;
  if (type === 'INT' || type === 'REAL') t.init = 0;
  return t;
}

// Paths: rung seq = "r0", element = "r0.2", leg seq of a branch element = "r0.2.1"
export function getSeq(project, seqPath) {
  const parts = seqPath.split('.');
  let seq = project.rungs[+parts[0].slice(1)].elements;
  for (let i = 1; i < parts.length; i += 2) seq = seq[+parts[i]].legs[+parts[i + 1]];
  return seq;
}
export function splitElPath(elPath) {
  const parts = elPath.split('.');
  const idx = +parts.pop();
  return { seqPath: parts.join('.'), idx };
}
export function getEl(project, elPath) {
  const { seqPath, idx } = splitElPath(elPath);
  return getSeq(project, seqPath)[idx];
}

export function newProject(board) {
  const b = board || { id: 'heltec_wifi_kit_32_v3', led: 35 };
  const stopPin = b.stopPin ?? (b.id.endsWith('v2') ? 13 : 1), startPin = b.startPin ?? 0;
  const tag = (name, kind, pin, pull, invert, desc) => ({ name, type: 'BOOL', kind, desc, pin, pull, invert });
  return adopt({
    format: 'esp32-ladder',
    version: 3,
    name: 'New project',
    board: b.id,
    scanMs: 10,
    deviceHost: 'espladder.local',
    tags: [
      tag('Start', 'input', startPin, 'up', true, b.startPin === undefined ? 'PRG button (pressed = on)' : 'BOOT button (pressed = on)'),
      tag('Stop', 'input', stopPin, 'up', true, 'Ground this pin to stop'),
      tag('Motor', 'output', b.led, 'none', false, 'On-board LED'),
    ],
    programs: [{
      name: 'Main', mode: 'scan', intervalMs: 100,
      rungs: [
        {
          comment: 'Seal-in start/stop. Press PRG to start, ground the Stop pin to stop.',
          elements: [
            { t: 'BR', legs: [[{ t: 'XIC', tag: 'Start' }], [{ t: 'XIC', tag: 'Motor' }]] },
            { t: 'XIO', tag: 'Stop' },
            { t: 'OTE', tag: 'Motor' },
          ],
        },
      ],
    }],
    active: 0,
    libs: [], // reserved for LIB blocks (milestone 3)
  });
}
// File > New: nothing in it, no tags and one empty rung (the first start gets the Start/Stop example from newProject)
export function emptyProject(board) {
  const p = newProject(board);
  p.tags = [];
  p.programs = [{ name: 'Main', mode: 'scan', intervalMs: 100, rungs: [{ comment: '', elements: [] }] }];
  p.active = 0;
  return adopt(p);
}
export const EDITOR_FW = '0.2.0';  // firmware version this editor expects (firmware/src/main.cpp FW_VERSION)
export const MQTT_DEV_FW = '0.2.23';  // device sources 14 to 17 (MQTT status) need at least this firmware
export const CORE_LOAD_FW = '0.2.18';  // device source 13 (Library core busy) needs at least this firmware
export const RETAIN_FW = '0.2.21';   // retained tag values (NVS save/restore across power cycles)
