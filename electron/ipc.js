export function registerIpcHandlers(ipcMain, container) {
  ipcMain.handle('app:getState', async () => container.getDashboardState());
  ipcMain.handle('app:refreshDashboard', async () => container.refreshDashboardState());
  ipcMain.handle('app:scanLibrary', async (_event, payload) => container.scanLibrary(payload ?? {}));
  ipcMain.handle('app:refreshMonitors', async () => container.refreshMonitors());
  ipcMain.handle('app:applyWallpaper', async (_event, payload) => container.applyWallpaper(payload));
  ipcMain.handle('app:updateSettings', async (_event, payload) => container.updateSettings(payload));
  ipcMain.handle('app:getDiagnostics', async () => container.getDiagnostics());
  ipcMain.handle('app:getWallpaperProperties', async (_event, assetSourcePath) => container.getWallpaperProperties(assetSourcePath));
}