import { spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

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

  async function runIfAvailable(command, args) {
    const available = await commandExists(command);
    if (!available) {
      return false;
    }

    const { execFile } = await import('node:child_process');
    const execFileAsync = promisify(execFile);
    try {
      await execFileAsync(command, args, { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  }

  async function killStaleLinuxWallpaperEngine() {
    await runIfAvailable('pkill', ['-f', 'linux-wallpaperengine']);
  }

function normalizeAssetPath(asset) {
  return asset?.previewPath ?? asset?.thumbnailSourcePath ?? asset?.sourcePath ?? null;
}

function cleanPropertyText(text) {
  return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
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

async function discoverEnd4SwitchScript() {
  const envScript = process.env.WC_END4_SWITCHWALL;
  if (envScript && await pathExists(envScript)) {
    return envScript;
  }

  const xdgConfigHome = process.env.XDG_CONFIG_HOME
    || path.join(os.homedir(), '.config');
  const candidates = [
    path.join(os.homedir(), '.config', 'quickshell', 'ii', 'scripts', 'colors', 'switchwall.sh'),
    path.join(xdgConfigHome, 'quickshell', 'ii', 'scripts', 'colors', 'switchwall.sh')
  ];

  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      return candidate;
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

export function buildWallpaperEngineArgs({ assetsDir, wallpaperPath, outputs, scaling, properties, pauseOnFullscreen = true }) {
  const args = ['--silent', '--assets-dir', assetsDir];
  const visibleOutputs = Array.isArray(outputs) ? outputs.filter(Boolean) : [];

  if (visibleOutputs.length > 1) {
    args.push('--screen-span', visibleOutputs.join(','));
  } else if (visibleOutputs.length === 1) {
    args.push('--screen-root', visibleOutputs[0]);
  }

  args.push(pauseOnFullscreen ? '--fullscreen-pause-only-active' : '--no-fullscreen-pause');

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

const STARTUP_GRACE_MS = 1500;
const LOG_DIR = path.join(os.homedir(), '.cache', 'wallpaper-center', 'logs');

function describeStartupFailure({ stderr, code, signal, error }) {
  const lastStderrLine = (stderr ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .pop();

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
export async function spawnBackend(command, args) {
  const { logPath, handle } = await openBackendLog(command);
  const child = spawn(command, args, {
    detached: true,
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
  let engineRequest = null;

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
      // The backend already finished (e.g. `swww img`): nothing left to track.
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

  return {
    // Restarts the running engine so changed settings take effect.
    async reapply(settings) {
      if (activeBackend !== 'linux-wallpaperengine' || !activeProcess || !engineRequest) {
        return null;
      }

      return this.apply(engineRequest.selectedWallpaper, settings, engineRequest.asset);
    },
    async apply(selectedWallpaper, settings, asset) {
      await stopActiveProcess();

      if (!selectedWallpaper?.wallpaperId) {
        const result = { started: false, reason: 'Missing wallpaper id' };
        setTrace({ backend: null, args: [], selectedWallpaperId: null, assetPath: null, outputs: [], result });
        return result;
      }

      const sourcePath = normalizeAssetPath(asset);
      const sourceType = asset?.sourceType ?? null;
      const previewKind = asset?.previewKind ?? 'file';
      const isWorkshopWallpaper = sourceType === 'steam-workshop' || sourceType === 'local-folder';
      const isImage = ['image', 'local-file'].includes(asset?.type) || /\.(png|jpe?g|webp)$/i.test(sourcePath ?? '');
      const isVideo = asset?.type === 'video' || /\.(mp4|webm|mkv|mov|avi|ogv)$/i.test(sourcePath ?? '');

      if (isWorkshopWallpaper) {
        const hasLinuxWallpaperEngine = await commandExists('linux-wallpaperengine');
        if (!hasLinuxWallpaperEngine) {
          const result = {
            started: false,
            reason: 'linux-wallpaperengine no está instalado. Instálalo para aplicar wallpapers de Steam o carpetas localizadas.'
          };
            setTrace({ backend: 'linux-wallpaperengine', assetsDir: null, args: [], selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: asset?.sourcePath ?? null, outputs: [], result });
          return result;
        }

        const assetsDir = await discoverWallpaperEngineAssetsDir();
        if (!assetsDir) {
          const result = {
            started: false,
            reason: 'No se encontró la carpeta assets de Wallpaper Engine. Busca Wallpaper Engine en Steam o configura sus assets manualmente.'
          };
            setTrace({ backend: 'linux-wallpaperengine', assetsDir: null, args: [], selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: asset?.sourcePath ?? null, outputs: [], result });
          return result;
        }

        const outputs = await discoverHyprlandOutputs();
        const scaling = settings?.scaling;
        const properties = settings?.wallpaperProperties?.[selectedWallpaper.wallpaperId];
        const args = buildWallpaperEngineArgs({
          assetsDir,
          wallpaperPath: asset.sourcePath,
          outputs,
          scaling,
          properties,
          pauseOnFullscreen: settings?.pauseOnFullscreen !== false
        });

        await killStaleLinuxWallpaperEngine();
        const attempt = await spawnBackend('linux-wallpaperengine', args);
        if (!attempt.started) {
          const result = {
            started: false,
            reason: `linux-wallpaperengine falló al iniciar: ${attempt.failureDetail}`
          };
          setTrace({ backend: 'linux-wallpaperengine', assetsDir, args, selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: asset?.sourcePath ?? null, outputs, result });
          return result;
        }

        adoptProcess(attempt, 'linux-wallpaperengine');
        engineRequest = { selectedWallpaper, asset };
        const result = { started: true, backend: activeBackend };
          setTrace({ backend: activeBackend, assetsDir, args, selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: asset?.sourcePath ?? null, outputs, result });
        return result;
      }

      // end-4 (Quickshell «ii») paints its own background and switches wallpapers
      // through switchwall.sh, which also handles video wallpapers via mpvpaper.
      // A bare swww/hyprpaper backend would be hidden behind the shell background.
      if (isImage || isVideo) {
        const end4Script = await discoverEnd4SwitchScript();
        if (end4Script) {
          const target = sourcePath ?? asset?.sourcePath;
          if (!target) {
            const result = { started: false, reason: 'No se encontró una ruta válida para el wallpaper.' };
            setTrace({ backend: 'end4-switchwall', args: [], selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: null, outputs: [], result });
            return result;
          }

          const args = [end4Script, '--image', target];
          const attempt = await spawnBackend('bash', args);
          if (!attempt.started) {
            const result = {
              started: false,
              reason: `switchwall.sh de end-4 falló: ${attempt.failureDetail}`
            };
            setTrace({ backend: 'end4-switchwall', args, selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: target, outputs: [], result });
            return result;
          }

          await killStaleLinuxWallpaperEngine();
          adoptProcess(attempt, 'end4-switchwall');
          const result = { started: true, backend: activeBackend };
          setTrace({ backend: activeBackend, args, selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: target, outputs: [], result });
          return result;
        }
      }

      if (isImage) {
        const target = sourcePath ?? asset?.sourcePath;
        const hasSwww = await commandExists('swww');
        if (!hasSwww) {
          const result = {
            started: false,
            reason: 'swww no está instalado. Necesitas swww para aplicar fondos de imagen locales.'
          };
          setTrace({ backend: 'swww', args: [], selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: target ?? null, outputs: [], result });
          return result;
        }

        if (!target) {
          const result = { started: false, reason: 'No se encontró una ruta de imagen válida.' };
          setTrace({ backend: 'swww', args: [], selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: null, outputs: [], result });
          return result;
        }

        const args = ['img', target];
        const attempt = await spawnBackend('swww', args);
        if (!attempt.started) {
          const result = {
            started: false,
            reason: `swww falló al aplicar la imagen: ${attempt.failureDetail}`
          };
          setTrace({ backend: 'swww', args, selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: target, outputs: [], result });
          return result;
        }

        await killStaleLinuxWallpaperEngine();
        adoptProcess(attempt, 'swww');
        const result = { started: true, backend: activeBackend };
        setTrace({ backend: activeBackend, args, selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: target, outputs: [], result });
        return result;
      }

      if (previewKind === 'html') {
        const result = {
          started: false,
          reason: 'Los wallpapers HTML locales todavía necesitan empaquetarse como proyecto Wallpaper Engine o un backend compatible.'
        };
        setTrace({ backend: 'html', args: [], selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: asset?.sourcePath ?? null, outputs: [], result });
        return result;
      }

      const command = settings?.renderCommand;
      if (!command) {
        const result = { started: false, reason: 'No hay backend de fondo configurado para este tipo de wallpaper.' };
        setTrace({ backend: null, args: [], selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: asset?.sourcePath ?? null, outputs: [], result });
        return result;
      }

      const args = [selectedWallpaper.wallpaperId];
      const attempt = await spawnBackend(command, args);
      if (!attempt.started) {
        const result = {
          started: false,
          reason: `${command} falló al iniciar: ${attempt.failureDetail}`
        };
        setTrace({ backend: command, args, selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: asset?.sourcePath ?? null, outputs: [], result });
        return result;
      }

      adoptProcess(attempt, command);
      const result = { started: true, backend: activeBackend };
      setTrace({ backend: activeBackend, args, selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: asset?.sourcePath ?? null, outputs: [], result });
      return result;
    },
    async stop() {
      await stopActiveProcess();
      return { stopped: true };
    },
    async listWallpaperProperties(assetSourcePath) {
      const hasEngine = await commandExists('linux-wallpaperengine');
      if (!hasEngine || !assetSourcePath) {
        return [];
      }

      try {
        const { execFile } = await import('node:child_process');
        const execFileAsync = promisify(execFile);
        const { stdout } = await execFileAsync('linux-wallpaperengine', ['--list-properties', assetSourcePath]);
        const lines = stdout.split('\n').filter(Boolean);
        return parseWallpaperProperties(lines);
      } catch {
        return [];
      }
    },
    getDiagnostics() {
      return {
        activeBackend,
        lastApplyTrace
      };
    }
  };
}