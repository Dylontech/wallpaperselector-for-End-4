import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { findSwitchScript, isShellPatched } from '../end4/end4.js';
import { prepareExtension } from './engineExtension.js';
import { cleanPropertyText, readProjectProperties, visibleProperties } from './projectProperties.js';
import { findBrowserLibrary, prepareBrowserFolder, prepareWebWallpaper } from './webWallpaper.js';

const commandExists = async (command) => {
  try {
    const { execFile } = await import('node:child_process');
    const execFileAsync = promisify(execFile);
    await execFileAsync('bash', ['-lc', `command -v ${command} >/dev/null 2>&1`]);
    return true;
  } catch {
    return false;
  }
};

async function findMissingCommands(commands) {
  const found = await Promise.all(commands.map(commandExists));
  return commands.filter((_command, index) => !found[index]);
}

// swww was renamed to awww, with the same commands. Some systems still have the old one.
export async function findImageBackend(exists = commandExists) {
  for (const command of ['awww', 'swww']) {
    if (await exists(command)) {
      return command;
    }
  }
  return null;
}

export const ENGINE = 'linux-wallpaperengine';
const KILL_GRACE_MS = 1500;
const DRAW_GRACE_MS = 5000;

// Every engine of this user, including ones started by an earlier session.
async function listEnginePids() {
  try {
    const { stdout } = await promisify(execFile)('pgrep', [
      '-U', String(process.getuid()), '-f', `(^|/)${ENGINE}( |$)`
    ]);
    return stdout.split('\n').filter(Boolean).map(Number);
  } catch {
    return []; // pgrep exits with 1 when nothing matches
  }
}

// Process ids of the engines that are drawing, or null when Hyprland cannot tell.
async function listVisibleEnginePids() {
  try {
    const { stdout } = await promisify(execFile)('hyprctl', ['layers', '-j']);
    return Object.values(JSON.parse(stdout))
      .flatMap((monitor) => Object.values(monitor.levels).flat())
      .filter((layer) => layer.namespace === ENGINE)
      .map((layer) => layer.pid);
  } catch {
    return null;
  }
}

// Loading a wallpaper takes a moment, and the screen would be empty meanwhile.
async function waitUntilVisible(child) {
  for (let waited = 0; waited < DRAW_GRACE_MS && child.exitCode === null && child.signalCode === null; waited += 100) {
    const visible = await listVisibleEnginePids();
    if (visible === null || visible.includes(child.pid)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function signalPids(pids, signal) {
  return pids.filter((pid) => {
    try {
      return process.kill(pid, signal);
    } catch {
      return false; // already gone
    }
  });
}

// An engine that is stuck (e.g. waiting for the audio server) ignores SIGTERM.
async function killPids(pids) {
  let alive = signalPids(pids, 'SIGTERM');
  for (let waited = 0; alive.length > 0 && waited < KILL_GRACE_MS; waited += 50) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    alive = signalPids(alive, 0);
  }
  signalPids(alive, 'SIGKILL');
}

function normalizeAssetPath(asset) {
  return asset?.previewPath ?? asset?.thumbnailSourcePath ?? asset?.sourcePath ?? null;
}

// Parses the output of `linux-wallpaperengine --list-properties`:
//
//   name - slider
//   	Text: Label
//   	Min: 0
//   	Max: 100
//   	Step: 0
//   	Value: 49.000000
//
// Combos list their choices after a "Values:" line as "<value> = <label>".
export function parseWallpaperProperties(lines) {
  const props = [];
  let current = null;

  for (const line of lines) {
    const nameMatch = line.match(/^(\S.*?) - (\w+)\s*$/);
    if (nameMatch) {
      current = {
        name: nameMatch[1],
        type: nameMatch[2],
        description: '',
        value: null,
        min: null,
        max: null,
        step: null,
        options: []
      };
      props.push(current);
      continue;
    }

    if (!current) {
      continue;
    }

    const fieldMatch = line.match(/^\s*(Text|Value|Min|Max|Step):\s*(.*)$/);
    if (fieldMatch) {
      const [, field, raw] = fieldMatch;
      if (field === 'Text') {
        current.description = cleanPropertyText(raw);
      } else if (field === 'Value') {
        current.value = raw.trim();
      } else {
        const number = parseFloat(raw);
        current[field.toLowerCase()] = Number.isFinite(number) ? number : null;
      }
      continue;
    }

    const optionMatch = line.match(/^\s+(.*?) = (.*)$/);
    if (optionMatch && current.type === 'combo') {
      current.options.push({ value: optionMatch[1], label: cleanPropertyText(optionMatch[2]) });
    }
  }

  // "text" entries are static labels, not editable properties.
  return props.filter((prop) => prop.type !== 'text');
}

async function pathExists(targetPath) {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isFile() || stat.isDirectory();
  } catch {
    return false;
  }
}

async function discoverWallpaperEngineAssetsDir() {
  const envAssetsDir = process.env.WC_WPE_ASSETS_DIR;
  if (envAssetsDir && await pathExists(envAssetsDir)) {
    return envAssetsDir;
  }

  try {
    const { execFile } = await import('node:child_process');
    const execFileAsync = promisify(execFile);
    const { stdout } = await execFileAsync('bash', ['-lc', 'command -v linux-wallpaperengine']);
    const binaryPath = stdout.trim();
    if (binaryPath) {
      const binaryDir = path.dirname(binaryPath);
      const nearbyCandidates = [
        path.join(binaryDir, 'assets'),
        path.join(binaryDir, '..', 'assets'),
        path.join(binaryDir, '..', '..', 'assets')
      ];

      for (const candidate of nearbyCandidates) {
        if (await pathExists(candidate)) {
          return candidate;
        }
      }
    }
  } catch {
    // ignore binary lookup errors
  }

  const steamCommonRoots = [
    path.join(os.homedir(), '.steam/steam/steamapps/common'),
    path.join(os.homedir(), '.local/share/Steam/steamapps/common'),
    path.join(os.homedir(), '.var/app/com.valvesoftware.Steam/.local/share/Steam/steamapps/common'),
    path.join(os.homedir(), 'snap/steam/common/.local/share/Steam/steamapps/common')
  ];

  for (const commonRoot of steamCommonRoots) {
      const candidates = [
        path.join(commonRoot, 'Wallpaper Engine', 'assets'),
        path.join(commonRoot, 'wallpaper_engine', 'assets'),
        path.join(commonRoot, 'WallpaperEngine', 'assets')
      ];

      for (const candidate of candidates) {
        if (await pathExists(candidate)) {
          return candidate;
        }
      }
  }

  return null;
}

async function discoverHyprlandOutputs() {
  try {
    const { execFile } = await import('node:child_process');
    const execFileAsync = promisify(execFile);
    const { stdout } = await execFileAsync('hyprctl', ['monitors', '-j']);
    const parsed = JSON.parse(stdout);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .map((monitor) => monitor?.name)
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function buildWallpaperEngineArgs({ assetsDir, wallpaperPath, outputs, properties, settings = {}, layer }) {
  const args = settings.playMusic ? ['--volume', String(settings.volume ?? 50)] : ['--silent'];
  args.push('--assets-dir', assetsDir);
  if (layer) {
    args.push('--layer', layer);
  }
  const { scaling } = settings;
  const visibleOutputs = Array.isArray(outputs) ? outputs.filter(Boolean) : [];

  if (visibleOutputs.length > 1) {
    args.push('--screen-span', visibleOutputs.join(','));
  } else if (visibleOutputs.length === 1) {
    args.push('--screen-root', visibleOutputs[0]);
  }

  args.push(settings.pauseOnFullscreen !== false ? '--fullscreen-pause-only-active' : '--no-fullscreen-pause');

  if (settings.fps) {
    args.push('--fps', String(settings.fps));
  }
  if (settings.particles === false) {
    args.push('--disable-particles');
  }
  if (settings.parallax === false) {
    args.push('--disable-parallax');
  }
  if (settings.mouseInteractive === false) {
    args.push('--disable-mouse');
  }

  if (scaling && ['fill', 'fit', 'stretch'].includes(scaling)) {
    args.push('--scaling', scaling);
  }

  if (properties && typeof properties === 'object') {
    for (const [key, value] of Object.entries(properties)) {
      if (value !== null && value !== undefined) {
        args.push('--set-property', `${key}=${value}`);
      }
    }
  }

  args.push('--bg', wallpaperPath);
  return args;
}

// Only "fill" and "default" crop the wallpaper, and the engine reports no mouse
// position when mouse interaction is off.
export function wantsMousePan(settings = {}) {
  return settings.mousePan !== false
    && settings.mouseInteractive !== false
    && !['fit', 'stretch'].includes(settings.scaling);
}

// Fitting a phone-shaped wallpaper leaves most of the screen empty. Fill the
// width instead and let the mouse reveal the rest, unless the user turned it off.
export function settingsForAsset(settings = {}, asset) {
  const filled = { ...settings, scaling: 'fill' };
  return asset?.portrait && wantsMousePan(filled) ? filled : settings;
}

export const isWebWallpaper = (asset) => String(asset?.type).toLowerCase() === 'web';

const STARTUP_GRACE_MS = 1500;
const LOG_DIR = path.join(os.homedir(), '.cache', 'wallpaper-center', 'logs');

function describeStartupFailure({ stderr, code, signal, error }) {
  const lines = (stderr ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  const lastStderrLine = lines.findLast((line) => /error|fail|cannot|could not/i.test(line)) ?? lines.at(-1);

  if (lastStderrLine) {
    return lastStderrLine;
  }
  if (error?.message) {
    return error.message;
  }
  if (signal) {
    return `terminado por la señal ${signal}`;
  }
  return `código de salida ${code}`;
}

async function openBackendLog(command) {
  const logPath = path.join(LOG_DIR, `${path.basename(command)}.log`);
  try {
    await fs.mkdir(LOG_DIR, { recursive: true });
    await fs.writeFile(logPath, '');
    return { logPath, handle: await fs.open(logPath, 'a') };
  } catch {
    return { logPath: null, handle: null };
  }
}

// Waits a short grace period after spawning so backends that die at startup
// (missing shared library, no running daemon, wrong arguments, …) are reported
// as failures instead of silent successes.
//
// Backends must outlive this app: they run in their own session and write
// stderr to a file, because a pipe would kill them with SIGPIPE once we exit.
export async function spawnBackend(command, args, env = {}) {
  const { logPath, handle } = await openBackendLog(command);
  const child = spawn(command, args, {
    detached: true,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', handle ? handle.fd : 'ignore']
  });

  const settled = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ state: 'running' }), STARTUP_GRACE_MS);
    child.once('error', (error) => {
      clearTimeout(timer);
      resolve({ state: 'failed', error });
    });
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({ state: code === 0 ? 'completed' : 'failed', code, signal });
    });
  });

  await handle?.close();

  const stderr = settled.state === 'failed' && logPath
    ? await fs.readFile(logPath, 'utf8').catch(() => '')
    : '';

  return {
    child,
    state: settled.state,
    started: settled.state !== 'failed',
    failureDetail: settled.state === 'failed'
      ? describeStartupFailure({ stderr, code: settled.code, signal: settled.signal, error: settled.error })
      : null
  };
}

export function createWallpaperProcessController() {
  let activeProcess = null;
  let activeBackend = null;
  let lastApplyTrace = null;
  let queue = Promise.resolve();

  async function stopActiveProcess() {
    if (!activeProcess) {
      return;
    }

    try {
      activeProcess.kill('SIGTERM');
    } catch {
      // ignore
    }
    activeProcess = null;
    activeBackend = null;
  }

  function setTrace(nextTrace) {
    lastApplyTrace = {
      timestamp: new Date().toISOString(),
      ...nextTrace
    };
  }

  function adoptProcess(attempt, backend) {
    activeBackend = backend;
    activeProcess = attempt.state === 'running' ? attempt.child : null;
    if (!activeProcess) {
      // The backend already finished (e.g. `awww img`): nothing left to track.
      return;
    }

    activeProcess.unref();
    activeProcess.once('exit', () => {
      if (activeProcess === attempt.child) {
        activeProcess = null;
        activeBackend = null;
      }
    });
  }

  // Starts the new backend before touching the current one, so a failed attempt
  // keeps the wallpaper the user already had.
  async function launch({ backend, command, args, env, trace, failurePrefix }) {
    const previousEngines = await listEnginePids();
    if (activeBackend !== ENGINE) {
      await stopActiveProcess(); // e.g. a switchwall.sh that is still working
    }

    let attempt = await spawnBackend(command, args, env);
    if (!attempt.started && env) {
      // An engine update may break the extension: the wallpaper matters more.
      attempt = await spawnBackend(command, args);
    }
    if (!attempt.started) {
      return finish({ backend, args, ...trace }, {
        started: false,
        reason: `${failurePrefix}: ${attempt.failureDetail}`
      });
    }

    adoptProcess(attempt, backend);
    if (backend === ENGINE && previousEngines.length > 0) {
      await waitUntilVisible(attempt.child);
    }
    await killPids(previousEngines);
    return finish({ backend, args, ...trace }, { started: true, backend });
  }

  function finish(trace, result) {
    setTrace({ args: [], outputs: [], ...trace, result });
    return result;
  }

  async function applyNow(selectedWallpaper, settings, asset) {
    const target = normalizeAssetPath(asset);
    const trace = { selectedWallpaperId: selectedWallpaper?.wallpaperId ?? null, assetPath: asset?.sourcePath ?? null };
    const fail = (backend, reason) => finish({ backend, ...trace }, { started: false, reason });

    if (!selectedWallpaper?.wallpaperId || !target) {
      return fail(null, 'No se encontró una ruta válida para el wallpaper.');
    }

    if (asset.sourceType === 'steam-workshop' || asset.sourceType === 'local-folder') {
      if (!(await commandExists(ENGINE))) {
        return fail(ENGINE, 'linux-wallpaperengine no está instalado. Instálalo para aplicar wallpapers de Steam o carpetas localizadas.');
      }

      const assetsDir = await discoverWallpaperEngineAssetsDir();
      if (!assetsDir) {
        return fail(ENGINE, 'No se encontró la carpeta assets de Wallpaper Engine. Busca Wallpaper Engine en Steam o configura sus assets manualmente.');
      }

      const outputs = await discoverHyprlandOutputs();
      const properties = settings?.wallpaperProperties?.[selectedWallpaper.wallpaperId];
      const web = isWebWallpaper(asset);
      const effectiveSettings = settingsForAsset(settings, asset);
      const extensions = web
        ? await Promise.all([prepareExtension('webBrowser'), findBrowserLibrary()])
        : [wantsMousePan(effectiveSettings) ? await prepareExtension('mousePan') : null];
      if (web && extensions.includes(null)) {
        return fail(ENGINE, 'Los wallpapers web necesitan un compilador de C (cc) y la biblioteca libcef.so de linux-wallpaperengine.');
      }

      const preload = [...extensions, process.env.LD_PRELOAD].filter(Boolean).join(':');
      return launch({
        backend: ENGINE,
        command: ENGINE,
        args: buildWallpaperEngineArgs({
          assetsDir,
          // The engine does not hand properties to web pages, so their copy does.
          wallpaperPath: web ? await prepareWebWallpaper(asset.sourcePath, properties) : asset.sourcePath,
          outputs,
          properties: web ? undefined : properties,
          settings: effectiveSettings,
          layer: await isShellPatched() ? 'background' : undefined
        }),
        env: preload
          ? {
              LD_PRELOAD: preload,
              ...(effectiveSettings !== settings && { WC_COVER: '1' }),
              ...(web && { TMPDIR: await prepareBrowserFolder() }),
              ...(web && !settings?.playMusic && { WC_MUTE_BROWSER: '1' })
            }
          : undefined,
        trace: { ...trace, assetsDir, outputs },
        failurePrefix: 'linux-wallpaperengine falló al iniciar'
      });
    }

    const isImage = asset.type === 'image' || /\.(png|jpe?g|webp|gif)$/i.test(target);
    const isVideo = asset.type === 'video' || /\.(mp4|webm|mkv|mov|avi|ogv)$/i.test(target);

    // end-4 (Quickshell «ii») paints its own background and switches wallpapers
    // through switchwall.sh, which also handles video wallpapers via mpvpaper.
    // A bare awww/hyprpaper backend would be hidden behind the shell background.
    if (isImage || isVideo) {
      const end4Script = await findSwitchScript();
      if (end4Script) {
        // switchwall.sh reports success even when it cannot play the video.
        const missing = isVideo ? await findMissingCommands(['mpvpaper', 'ffmpeg']) : [];
        if (missing.length > 0) {
          return fail('end4-switchwall', `Para usar videos locales falta instalar: ${missing.join(', ')}.`);
        }
        return launch({
          backend: 'end4-switchwall',
          command: 'bash',
          args: [end4Script, '--image', target],
          trace,
          failurePrefix: 'switchwall.sh de end-4 falló'
        });
      }
    }

    if (isImage) {
      const backend = await findImageBackend();
      if (!backend) {
        return fail('awww', 'awww no está instalado. Necesitas awww (antes llamado swww) para aplicar fondos de imagen locales.');
      }
      return launch({
        backend,
        command: backend,
        args: ['img', target],
        trace,
        failurePrefix: `${backend} falló al aplicar la imagen`
      });
    }

    if (asset.previewKind === 'html') {
      return fail('html', 'Los wallpapers HTML locales todavía necesitan empaquetarse como proyecto Wallpaper Engine o un backend compatible.');
    }

    return fail(null, 'No hay backend de fondo configurado para este tipo de wallpaper.');
  }

  return {
    // An engine that is still loading, or stuck, shows nothing.
    async isEngineVisible() {
      return ((await listVisibleEnginePids()) ?? (await listEnginePids())).length > 0;
    },
    async isEngineRunning() {
      return (await listEnginePids()).length > 0;
    },
    // Resolves when no apply is in progress.
    idle: () => queue,
    // Runs one apply at a time so quick clicks cannot leave two backends alive.
    apply(selectedWallpaper, settings, asset) {
      const next = queue.then(() => applyNow(selectedWallpaper, settings, asset));
      queue = next.catch(() => {});
      return next;
    },
    // Stops every engine, including ones started by an earlier session.
    stop() {
      const next = queue.then(async () => {
        await stopActiveProcess();
        await killPids(await listEnginePids());
        return { stopped: true };
      });
      queue = next.catch(() => {});
      return next;
    },
    // "values" are the ones the user changed: they decide which properties show.
    async listWallpaperProperties(assetSourcePath, values = {}) {
      if (!assetSourcePath) {
        return [];
      }
      const own = await readProjectProperties(assetSourcePath);
      if (own) {
        return visibleProperties(own, values);
      }
      const { stdout } = await promisify(execFile)(ENGINE, ['--list-properties', assetSourcePath], { timeout: 15000 })
        .catch((error) => error); // it may print them and crash afterwards
      return parseWallpaperProperties((stdout ?? '').split('\n').filter(Boolean));
    },
    getDiagnostics() {
      return {
        activeBackend,
        lastApplyTrace
      };
    }
  };
}