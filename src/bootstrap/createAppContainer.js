import { EventEmitter } from 'node:events';
import { createHyprlandService } from '../infrastructure/hyprland/HyprlandService.js';
import { createSteamWorkshopScanner } from '../infrastructure/steam/SteamWorkshopScanner.js';
import { createMemorySettingsRepository } from '../infrastructure/storage/MemorySettingsRepository.js';
import { createMemoryDashboardRepository } from '../infrastructure/storage/MemoryDashboardRepository.js';
import { createWallpaperProcessController } from '../infrastructure/wallpaper/WallpaperProcessController.js';
import { createGetDashboardState } from '../core/application/GetDashboardState.js';
import { createScanLibrary } from '../core/application/ScanLibrary.js';
import { createRefreshMonitors } from '../core/application/RefreshMonitors.js';
import { createApplyWallpaper } from '../core/application/ApplyWallpaper.js';
import { createUpdateSettings } from '../core/application/UpdateSettings.js';

export function createAppContainer() {
  const events = new EventEmitter();
  const settingsRepository = createMemorySettingsRepository();
  const dashboardRepository = createMemoryDashboardRepository();
  const monitorProvider = createHyprlandService();
  const libraryScanner = createSteamWorkshopScanner();
  const wallpaperController = createWallpaperProcessController();

  const getDashboardState = createGetDashboardState({
    settingsRepository,
    dashboardRepository
  });

  const scanLibrary = createScanLibrary({
    libraryScanner,
    dashboardRepository,
    events
  });

  const refreshMonitors = createRefreshMonitors({
    monitorProvider,
    dashboardRepository,
    events
  });

  // Start hyprland service and refresh monitors on changes
  if (monitorProvider && typeof monitorProvider.start === 'function') {
    void monitorProvider.start();
    if (typeof monitorProvider.on === 'function') {
      monitorProvider.on('changed', () => {
        void refreshMonitors();
      });

      monitorProvider.on('fullscreen', async ({ active }) => {
        const settings = await settingsRepository.load();
        if (!settings?.pauseOnFullscreen) {
          return;
        }

        if (active) {
          await wallpaperController.pause();
        } else {
          const dashboard = await dashboardRepository.load();
          const sel = dashboard.selectedWallpaper;

          if (sel?.wallpaperId && Array.isArray(dashboard.library)) {
            const asset = dashboard.library.find((a) => a.id === sel.wallpaperId || a.sourcePath === sel.wallpaperId);
            if (asset) {
              await applyWallpaper({ wallpaperId: sel.wallpaperId, mode: sel.mode ?? 'single', asset });
              return;
            }
          }

          await wallpaperController.resume();
        }
      });
    }
  }

  const applyWallpaper = createApplyWallpaper({
    wallpaperController,
    dashboardRepository,
    events
  });

  const updateSettings = createUpdateSettings({
    settingsRepository,
    dashboardRepository,
    events
  });

  async function refreshDashboardState() {
    await Promise.all([refreshMonitors(), scanLibrary()]);
    return getDashboardState();
  }

  function subscribe(handler) {
    events.on('dashboard:changed', handler);
    return () => events.off('dashboard:changed', handler);
  }

  return {
    getDashboardState,
    refreshDashboardState,
    scanLibrary,
    refreshMonitors,
    applyWallpaper,
    updateSettings,
    getDiagnostics() {
      return {
        monitorState: typeof monitorProvider?.listMonitors === 'function' ? 'available' : 'unavailable',
        wallpaper: typeof wallpaperController?.getDiagnostics === 'function' ? wallpaperController.getDiagnostics() : null
      };
    },
    async getWallpaperProperties(assetSourcePath) {
      if (typeof wallpaperController?.listWallpaperProperties === 'function') {
        return wallpaperController.listWallpaperProperties(assetSourcePath);
      }

      return [];
    },
    subscribe
  };
}