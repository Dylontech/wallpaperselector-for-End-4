import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppContainer } from '../src/bootstrap/createAppContainer.js';
import { registerIpcHandlers } from './ipc.js';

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

// Wayland compatibility
app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
app.commandLine.appendSwitch('enable-features', 'UseOzonePlatform');
app.commandLine.appendSwitch('enable-wayland-ime');

const gotTheLock = app.requestSingleInstanceLock();
const container = createAppContainer();

let mainWindow = null;
let unsubscribeStateChanges = null;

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

  return window;
}

if (!gotTheLock) {
  app.quit();
}

app.whenReady().then(async () => {
  registerIpcHandlers(ipcMain, container);
  unsubscribeStateChanges = container.subscribe((nextState) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('app:stateChanged', nextState);
    }
  });
  mainWindow = createMainWindow();
  await container.refreshDashboardState();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }

    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (unsubscribeStateChanges) {
    unsubscribeStateChanges();
    unsubscribeStateChanges = null;
  }

  if (process.platform !== 'darwin') {
    app.quit();
  }
});