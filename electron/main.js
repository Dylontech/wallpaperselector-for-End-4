import { app, BrowserWindow, ipcMain } from 'electron';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppContainer } from '../src/bootstrap/createAppContainer.js';
import { registerIpcHandlers } from './ipc.js';
import { startShortcutServer } from './shortcutServer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Disable GPU acceleration by default (prevents crash on systems without
// a compatible GPU/GL stack). Set WC_ENABLE_GPU=1 to re-enable.
if (process.env.WC_ENABLE_GPU !== '1') {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('in-process-gpu');
}

// Wayland itself is detected automatically
app.commandLine.appendSwitch('enable-wayland-ime');

const gotTheLock = app.requestSingleInstanceLock();
const container = createAppContainer();

// Command line switches meant for keyboard shortcuts.
const CYCLE_SWITCHES = { '--next-favorite': 1, '--prev-favorite': -1 };

let mainWindow = null;
let activeCycles = 0;
let lingerTimer = null;

// Without a window, stay ready for a while so the next key press is instant.
const LINGER_MS = 5 * 60 * 1000;

function getCycleStep(argv) {
  const name = argv.find((arg) => Object.hasOwn(CYCLE_SWITCHES, arg));
  return name ? CYCLE_SWITCHES[name] : 0;
}

function createMainWindow() {
  const window = new BrowserWindow({
    width: 1400,
    height: 920,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#0b0d10',
    title: 'Wallpaper Center',
    show: true,
    titleBarStyle: 'hiddenInset',
    vibrancy: 'fullscreen-ui',
    visualEffectState: 'active',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    window.loadURL(devUrl);
  } else {
    window.loadFile(path.join(__dirname, '../dist/renderer/index.html'));
  }

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // The preload bridge is exposed to whatever this window shows: never leave the app.
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) {
      event.preventDefault();
    }
  });

  return window;
}

async function openMainWindow() {
  if (mainWindow) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
    return;
  }

  mainWindow = createMainWindow();
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  container.start();
  await container.refreshDashboardState();
}

// Quitting halfway through a change could leave two wallpapers running.
async function quitWhenIdle() {
  await container.idle();
  if (!mainWindow && activeCycles === 0) {
    app.quit();
  }
}

// Works without a window: a shortcut can start the app just for this.
async function cycleFavorite(step) {
  activeCycles += 1;
  try {
    const result = await container.cycleFavorite(step);
    if (!result.started) {
      execFile('notify-send', ['-a', 'Wallpaper Center', 'Wallpaper Center', result.reason], () => {});
    }
  } catch (error) {
    console.error('Could not change wallpaper:', error);
  } finally {
    activeCycles -= 1;
    clearTimeout(lingerTimer);
    lingerTimer = setTimeout(quitWhenIdle, LINGER_MS);
  }
}

function handleLaunch(argv) {
  const step = getCycleStep(argv);
  return step === 0 ? openMainWindow() : cycleFavorite(step);
}

if (!gotTheLock) {
  // The running instance receives our arguments through "second-instance".
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    void handleLaunch(argv);
  });
  app.on('window-all-closed', () => {
    void quitWhenIdle();
  });

  app.whenReady().then(() => {
    registerIpcHandlers(ipcMain, container);
    startShortcutServer((step) => void cycleFavorite(step));
    container.subscribe((nextState) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('app:stateChanged', nextState);
      }
    });
    return handleLaunch(process.argv);
  });
}
