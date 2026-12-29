import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const configHome = () => process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
const shellDir = () => path.join(configHome(), 'quickshell', 'ii');
const exists = (file) => fs.access(file).then(() => true, () => false);

export async function findSwitchScript() {
  const candidates = [
    process.env.WC_END4_SWITCHWALL,
    path.join(shellDir(), 'scripts', 'colors', 'switchwall.sh')
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (await exists(candidate)) {
      return candidate;
    }
  }
  return null;
}

// True when install-end4.sh patched the shell. Its background then becomes
// transparent, so the engine can stay below its clock and widgets.
export function isShellPatched() {
  return exists(path.join(shellDir(), 'services', 'WallpaperCenter.qml'));
}

async function readAccentColor() {
  try {
    const config = JSON.parse(await fs.readFile(path.join(configHome(), 'illogical-impulse', 'config.json'), 'utf8'));
    return config.appearance?.palette?.accentColor || null;
  } catch {
    return null;
  }
}

// Recolors the shell, terminal and apps from a wallpaper. It sets end-4's accent
// color instead of its wallpaper, so the lock screen picture does not change.
export function createSystemColors({ store }) {
  let next = null;
  let running = null;

  async function applyNow(imagePath) {
    const script = await findSwitchScript();
    if (!script || !imagePath || !/\.(png|jpe?g|webp)$/i.test(imagePath)) {
      return;
    }

    // An accent color picked by the user in end-4's settings wins.
    const current = await readAccentColor();
    if (current && current !== store.get('systemColor')) {
      return;
    }

    const { stdout } = await run('matugen', [
      'image', imagePath, '--dry-run', '--json', 'hex', '--source-color-index', '0'
    ]);
    const color = JSON.parse(stdout).colors.source_color.default.color;
    if (color === current) {
      return;
    }
    store.set('systemColor', color);
    await run('bash', [script, '--color', color]);
  }

  async function drain() {
    while (next) {
      const imagePath = next;
      next = null;
      await applyNow(imagePath).catch((error) => console.error('Could not update the system colors:', error.message));
    }
  }

  // Only the last wallpaper matters while an update is in progress.
  return function applySystemColors(imagePath) {
    next = imagePath;
    running ??= drain().finally(() => { running = null; });
    return running;
  };
}
