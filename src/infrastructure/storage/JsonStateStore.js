import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function defaultStatePath() {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  return path.join(configHome, 'wallpaper-center', 'state.json');
}

// Small key/value store persisted as one JSON file.
export function createJsonStateStore(filePath = defaultStatePath()) {
  let state = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      state = parsed;
    }
  } catch {
    // first run or unreadable file: start from defaults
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
