# espLadder

Ladder logic editor and runtime for ESP32. Tag based, Allen-Bradley instruction style.
The full getting started guide is inside the app: open it and click **Help**.

## Run the editor
1. Install Node 18+ (and VS Code with the PlatformIO extension if you want to build and flash firmware).
2. `node helper/serve.js`
3. Open http://localhost:9091

No install step, no dependencies.

## First time on a board
1. Connect the board by USB. In the left list open **Properties**, pick the board in **Board**.
2. Open the **Firmware** card, choose the USB port under Upload via, click **Build and upload**.
3. A board with no WiFi set starts its own network (espLadder-xxxx, password ladder123). Join it, open **ESP32 over WiFi** in Properties and set Device address to 192.168.4.1. In **WiFi setup** enter your WiFi and click Send. The board restarts and joins your network (the OLED shows its address).
4. Pick your board in the list next to the Download button (under WiFi devices), press **Download**, then **Run**.

## Without hardware
- **Simulate** mode runs the compiled bytecode in the browser. Click inputs to toggle them.
- `node test/mock_device.js` starts a fake ESP32 on port 9092 for testing Download and Online mode (use `localhost:9092` as the device address).
- `node test/run.js` runs the compiler tests and the firmware VM cross-check (needs g++).

## Layout
See CLAUDE.md for architecture, formats, decisions and status. The getting started text lives in `editor/js/start.js`.
