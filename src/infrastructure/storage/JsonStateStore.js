import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function defaultStatePath() {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(configHome, 'wallpaper-center', 'state.json');
}

// Start from defaults, but keep the damaged file: the next save would replace it
// and the favorites in it could still be recovered by hand.
function setAside(filePath, reason) {
  const backupPath = `${filePath}.${Date.now()}.bak`;
  try {
    fs.renameSync(filePath, backupPath);
    console.error(`Could not read the saved state (${reason.message}). It was kept in ${backupPath}`);
  } catch (error) {
    console.error('Could not keep the damaged state:', error.message);
  }
}

// Small key/value store persisted as one JSON file.
export function createJsonStateStore(filePath = defaultStatePath()) {
  let state = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected a JSON object');
    }
    state = parsed;
  } catch (error) {
    if (error.code !== 'ENOENT') { // a missing file is just the first run
      setAside(filePath, error);
    }
  }

  return {
    get: (key) => state[key] ?? null,
    set(key, value) {
      state = { ...state, [key]: value };
      try {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        // Write and rename so a crash never leaves a truncated file.
        fs.writeFileSync(`${filePath}.tmp`, JSON.stringify(state, null, 2));
        fs.renameSync(`${filePath}.tmp`, filePath);
      } catch (error) {
        console.error('Could not save state:', error);
      }
    }
  };
}
