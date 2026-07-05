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
    await runIfAvailable('pkill', ['-x', 'linux-wallpaperengine']);
  }
let pausedAsset = null;
  let pausedSelectedWallpaper = null;
  let pausedSettings = null;
function normalizeAssetPath(asset) {
  return asset?.previewPath ?? asset?.thumbnailSourcePath ?? asset?.sourcePath ?? null;
}

function parseWallpaperProperties(lines) {
  const props = [];
  let current = null;

  for (const line of lines) {
    const nameMatch = line.match(/^([a-z0-9_]+)\s*-\s*(\w+)/i);
    if (nameMatch) {
      if (current) {
        props.push(current);
      }

      current = {
        name: nameMatch[1].trim(),
        type: nameMatch[2].trim(),
        description: '',
        value: null,
        min: null,
        max: null,
        step: null,
        options: []
      };
      continue;
    }

    if (!current) {
      continue;
    }

    const descMatch = line.match(/^\s*Description:\s*(.+)/i);
    if (descMatch) {
      current.description = descMatch[1].trim();
      continue;
    }

    const valueMatch = line.match(/^\s*Value:\s*(.+)/i);
    if (valueMatch) {
      current.value = valueMatch[1].trim();
      continue;
    }

    const minMatch = line.match(/^\s*Minimum value:\s*(.+)/i);
    if (minMatch) {
      current.min = parseFloat(minMatch[1]);
      continue;
    }

    const maxMatch = line.match(/^\s*Maximum value:\s*(.+)/i);
    if (maxMatch) {
      current.max = parseFloat(maxMatch[1]);
      continue;
    }

    const stepMatch = line.match(/^\s*Step:\s*(.+)/i);
    if (stepMatch) {
      current.step = parseFloat(stepMatch[1]);
      continue;
    }

    const optionMatch = line.match(/^\s*(\d+)\s*->\s*(.+)/i);
    if (optionMatch && current.type === 'combolist') {
      current.options.push({ value: parseInt(optionMatch[1]), label: optionMatch[2].trim() });
    }
  }

  if (current) {
    props.push(current);
  }

  return props;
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

function buildWallpaperEngineArgs({ assetsDir, wallpaperPath, outputs, scaling, properties }) {
  const args = ['--silent', '--assets-dir', assetsDir];
  const visibleOutputs = Array.isArray(outputs) ? outputs.filter(Boolean) : [];

  if (visibleOutputs.length > 1) {
    args.push('--screen-span', visibleOutputs.join(','));
  } else if (visibleOutputs.length === 1) {
    args.push('--screen-root', visibleOutputs[0]);
  }

  args.push('--fullscreen-pause-only-active');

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

export function createWallpaperProcessController() {
  let activeProcess = null;
  let activeBackend = null;
  let lastApplyTrace = null;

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

  return {
    async pause() {
      if (!activeProcess) {
        return { paused: false, reason: 'No active wallpaper to pause' };
      }

      await stopActiveProcess();
      return { paused: true, stopped: true };
    },
    async resume() {
      if (pausedAsset && pausedSelectedWallpaper) {
        return this.apply(pausedSelectedWallpaper, pausedSettings ?? {}, pausedAsset);
      }

      return { resumed: false, reason: 'No wallpaper to resume' };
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
        const properties = settings?.wallpaperProperties;
        const args = buildWallpaperEngineArgs({
          assetsDir,
          wallpaperPath: asset.sourcePath,
          outputs,
          scaling,
          properties
        });

        await killStaleLinuxWallpaperEngine();
        activeBackend = 'linux-wallpaperengine';
        activeProcess = spawn('linux-wallpaperengine', args, {
          detached: false,
          stdio: 'ignore'
        });
        activeProcess.unref();
        pausedAsset = asset;
        pausedSelectedWallpaper = selectedWallpaper;
        pausedSettings = settings;
        const result = { started: true, backend: activeBackend };
          setTrace({ backend: activeBackend, assetsDir, args, selectedWallpaperId: selectedWallpaper.wallpaperId, assetPath: asset?.sourcePath ?? null, outputs, result });
        return result;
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

        pausedAsset = asset;
        pausedSelectedWallpaper = selectedWallpaper;
        pausedSettings = settings;
        activeBackend = 'swww';
        const args = ['img', target];
        activeProcess = spawn('swww', args, {
          detached: false,
          stdio: 'ignore'
        });
        activeProcess.on('exit', () => {
          activeProcess = null;
          activeBackend = null;
        });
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

      activeBackend = command;
      const args = [selectedWallpaper.wallpaperId];
      activeProcess = spawn(command, args, {
        detached: false,
        stdio: 'ignore'
      });
      activeProcess.unref();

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