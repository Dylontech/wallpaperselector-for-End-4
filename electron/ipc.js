export function registerIpcHandlers(ipcMain, container) {
  ipcMain.handle('app:getState', async () => container.getDashboardState());
  ipcMain.handle('app:refreshDashboard', async () => container.refreshDashboardState());
  ipcMain.handle('app:scanLibrary', async (_event, payload) => container.scanLibrary(payload ?? {}));
  ipcMain.handle('app:refreshMonitors', async () => container.refreshMonitors());
  ipcMain.handle('app:applyWallpaper', async (_event, payload) => container.applyWallpaper(payload));
  ipcMain.handle('app:toggleFavorite', async (_event, wallpaperId) => container.toggleFavorite(wallpaperId));
  ipcMain.handle('app:createCollection', async (_event, name) => container.createCollection(name));
  ipcMain.handle('app:deleteCollection', async (_event, collectionId) => container.deleteCollection(collectionId));
  ipcMain.handle('app:toggleInCollection', async (_event, collectionId, wallpaperId) => container.toggleInCollection(collectionId, wallpaperId));
  ipcMain.handle('app:updateSettings', async (_event, payload) => container.updateSettings(payload));
  ipcMain.handle('app:getDiagnostics', async () => container.getDiagnostics());
  ipcMain.handle('app:getWallpaperProperties', async (_event, assetSourcePath, values) => container.getWallpaperProperties(assetSourcePath, values));
}
