// Where an installed espLadder keeps the things that belong to the user.
// The install folder only holds the program. The firmware project is edited and built in place (libraries, board
// definitions, build cache), so it lives in the user's data folder, where it is writable and survives an upgrade.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// root = the folder that holds app/ and runtime/ (on a Mac, Contents/Resources inside the .app)
export function dataDir({ root, env = process.env, platform = process.platform, home = os.homedir() }) {
  if (env.ESPLADDER_DATA) return path.resolve(env.ESPLADDER_DATA);
  // portable zip: a file called portable.txt next to the program keeps everything inside that folder
  if (root && fs.existsSync(path.join(root, 'portable.txt'))) return path.join(root, 'data');
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'espLadder');
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'espLadder');
  return path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'espLadder');
}
