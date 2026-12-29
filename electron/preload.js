import { contextBridge, ipcRenderer } from 'electron';

const api = {
  getState: () => ipcRenderer.invoke('app:getState'),
  refreshDashboard: () => ipcRenderer.invoke('app:refreshDashboard'),
  scanLibrary: (payload) => ipcRenderer.invoke('app:scanLibrary', payload ?? {}),
  refreshMonitors: () => ipcRenderer.invoke('app:refreshMonitors'),
  applyWallpaper: (payload) => ipcRenderer.invoke('app:applyWallpaper', payload),
  toggleFavorite: (wallpaperId) => ipcRenderer.invoke('app:toggleFavorite', wallpaperId),
  createCollection: (name) => ipcRenderer.invoke('app:createCollection', name),
  deleteCollection: (collectionId) => ipcRenderer.invoke('app:deleteCollection', collectionId),
  toggleInCollection: (collectionId, wallpaperId) => ipcRenderer.invoke('app:toggleInCollection', collectionId, wallpaperId),
  updateSettings: (payload) => ipcRenderer.invoke('app:updateSettings', payload),
  getDiagnostics: () => ipcRenderer.invoke('app:getDiagnostics'),
  getWallpaperProperties: (assetSourcePath, values) => ipcRenderer.invoke('app:getWallpaperProperties', assetSourcePath, values),
  onStateChanged: (callback) => {
    const listener = (_event, nextState) => callback(nextState);
    ipcRenderer.on('app:stateChanged', listener);
    return () => ipcRenderer.removeListener('app:stateChanged', listener);
  }
};

contextBridge.exposeInMainWorld('wallpaperCenter', api);
