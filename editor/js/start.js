// Getting started guide shown at the top of the Help popup (openHelp in app.js).
// Each section: id, title, paras (plain text paragraphs), steps (optional ordered list), tip (optional one line).
// Keep it generic: written for someone seeing espLadder for the first time, no product or vendor names.
export const START = [
  { id: 'gs-what', title: 'What espLadder is',
    paras: [
      'espLadder lets you program an ESP32 board with ladder logic. You draw rungs in this editor, press Download, and the board runs them on a fixed scan (10 ms by default). Inputs are read, the rungs run top to bottom, outputs are written, and it repeats.',
      'Instructions look like the ones on an Allen-Bradley PLC (XIC, XIO, OTE, OTL, OTU, timers, counters, compare, math), but there are no file addresses. You name things. A tag called Motor is just Motor, and you decide which pin, if any, it belongs to.',
    ] },
  { id: 'gs-need', title: 'What you need',
    paras: [
      'If you installed espLadder, double click it: that is all you need to edit programs and try them in Simulate mode, with no board. Running it from the source folder instead needs Node 18 or newer, then node helper/serve.js and http://localhost:9091.',
      'To load a program onto a real board you also need a USB cable for the first time, and PlatformIO (the VS Code extension is fine) to install the espLadder runtime on the board. After that first flash, programs and firmware updates go over WiFi.',
    ] },
  { id: 'gs-try', title: '1. Try it with no board',
    steps: [
      'The editor opens with an empty program: no tags and one empty rung. Under Controller Tags add three yes/no (BOOL) tags called Start, Stop and Motor. On the rung, put Start in parallel with Motor, then Stop, then a Motor coil. This is the classic start/stop seal-in.',
      'In the toolbar, change the mode box from Edit to Simulate.',
      'Double-click the Start input to turn it on (double-tap on a tablet or phone). Any contact or coil on the rung works, or use the Value column of Controller Tags. The rung lights up and Motor stays on after you let go. Turn Stop on and Motor drops out.',
      'Switch back to Edit. Click a rung number and use the toolbar to add instructions, or drag them onto a rung. Right-click a box (touch and hold on a tablet or phone) and choose Edit parameters to type values in, or click its name once it is selected.',
    ] },
  { id: 'gs-board', title: '2. Set up a real board (first time only)',
    steps: [
      'Connect the board by USB. Open the Controller menu, choose Properties, and pick your board in Board. If it is not listed, use Add board.',
      'In Properties, open the Firmware card. Under Upload via pick the USB port, then click Build and upload. This installs the espLadder runtime. It takes a few minutes the first time.',
      'A board with no WiFi set starts its own hotspot called espLadder-xxxx (password ladder123). Join it with this computer.',
      'In Properties, open Connection and set Device address to 192.168.4.1. Then open Network, type your WiFi name and password under Join your WiFi, and click Send. The board restarts and joins your network. If the board has a screen, it shows its new address.',
      'Close Properties. Next to the Download button there is a list. Your board should appear under WiFi devices. Pick it. If it is missing, choose Enter address and type the address the board shows.',
    ],
    tip: 'Boards only use 2.4 GHz WiFi. Use the address, not the .local name, if the name does not resolve on your network.' },
  { id: 'gs-loop', title: '3. The everyday loop',
    steps: [
      'Edit the program.',
      'Press Download (down arrow). The editor compiles the program, shows any errors, and sends it. This is quick and needs no build.',
      'Open the Controller menu and press Run to start the program on the board, or Stop to stop it and drop the outputs. The board remembers whether it was running and starts the same way after a power cycle.',
      'To watch it live, set the mode to Online. Contacts and coils light up from the real board. Changes in Online mode are only sent when you press Download.',
    ] },
  { id: 'gs-tags', title: 'Tags: the part that is different from a PLC',
    paras: [
      'Everything a program touches is a tag, listed under Controller Tags. Each tag has a data type and, for yes/no tags, a kind.',
      'BOOL is a bit. Its kind says where it lives: input reads a pin, output drives a pin, memory is internal. Pin, pull and invert only matter for input and output. Invert flips the logic, useful for a button that connects the pin to ground when pressed. INT and REAL hold numbers. A TIMER has PRE, ACC, EN, TT and DN. A COUNTER has PRE, ACC, CU, CD, DN, OV and UN. You use them as Name.ACC or Name.DN.',
      'You can type a new tag name straight onto a rung and the editor will offer to create it. In Online mode, you can rename, reorder and delete tags freely and the next Download keeps the running values: timers keep counting, outputs stay as they are. Only tags you added get their start values. If the table fills up over time, Controller > Compact the data table renumbers everything, which does restart the board.',
    ] },
  { id: 'gs-programs', title: 'Programs and when they run',
    paras: [
      'A project has one or more programs, listed under Tasks in the left list. Right-click a program to choose when it runs: Every scan, Timer based (with an interval), Once at start, Called only, or Disabled. A Called only program runs when another program uses the JSR instruction with its name, and RET ends the current program early.',
      'A scan must finish before the next one is due. If your programs take longer than the scan time, the board slows down and the screen and web page can stall. The scan time is set by right-clicking Main Task in the left list, and the board reports its measured scan and overrun count as device tags you can add to a program.',
    ] },
  { id: 'gs-modes', title: 'Edit, Simulate and Online',
    paras: [
      'Edit is for building the program and does not touch the board. Simulate runs the compiled program in this page with no board. Library instructions other than the screen preview do nothing in Simulate, so use Controller Tags to type in the values they would return. Online connects to the board and shows its live state, and typing a value in the Value column of Controller Tags forces that tag on the board.',
    ] },
  { id: 'gs-libs', title: 'Libraries and what needs a reflash',
    paras: [
      'There are three different kinds of change, and only one of them needs a firmware build.',
      'A program change, which is anything you do on a rung, is a Download and takes seconds. Adding a new library for the first time needs a firmware build and flash once, and the editor offers to do it for you when you press Download. After that, rung edits are plain downloads again. A firmware update is a separate thing and is done from Properties, Firmware.',
      'Libraries are added in Library Manager. Built in ones are the screen, MQTT, pulse input, analog input and PWM or DAC output. To add your own Arduino or PlatformIO library, or a board that is not listed, ask your AI to write it with the matching espLadder skill (Properties, Board, has a Need the skill button that lists all three skills with a Copy button), then paste the result in.',
    ] },
  { id: 'gs-save', title: 'Saving your work',
    paras: [
      'Use File, then Save. You get a .ladder.json file you can open again from File, then Open. The project, its tags, libraries and settings all travel in that file. The board keeps its own copy of the last program, so it runs without this computer.',
      'The project file stores WiFi and network passwords in plain text, so do not share it with people who should not have them.',
    ] },
  { id: 'gs-stuck', title: 'When something does not work',
    paras: [
      'Messages appear in the Console at the bottom of the window. Click Help next to a message, or the (error N) link, to jump to an explanation below. The usual suspects are: the board is not on this network, the helper window is an old copy (close it and start it again), or the board has older firmware than the editor expects (the editor will say so and offer to update it).',
    ] },
];
