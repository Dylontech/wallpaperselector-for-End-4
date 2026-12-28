import { EventEmitter } from 'node:events';
import { createHyprlandService } from '../infrastructure/hyprland/HyprlandService.js';
import { createSteamWorkshopScanner } from '../infrastructure/steam/SteamWorkshopScanner.js';
import { createJsonStateStore } from '../infrastructure/storage/JsonStateStore.js';
import { createSettingsRepository } from '../infrastructure/storage/SettingsRepository.js';
import { createMemoryDashboardRepository } from '../infrastructure/storage/MemoryDashboardRepository.js';
import { ENGINE, createWallpaperProcessController } from '../infrastructure/wallpaper/WallpaperProcessController.js';
import { createGetDashboardState } from '../core/application/GetDashboardState.js';
import { createScanLibrary } from '../core/application/ScanLibrary.js';
import { createRefreshMonitors } from '../core/application/RefreshMonitors.js';
import { createApplyWallpaper } from '../core/application/ApplyWallpaper.js';
import { createCurateLibrary, loadCuration } from '../core/application/CurateLibrary.js';
import { createCycleFavorite } from '../core/application/CycleFavorite.js';
import { createUpdateSettings } from '../core/application/UpdateSettings.js';

export function createAppContainer() {
  const events = new EventEmitter();
  const store = createJsonStateStore();
  const settingsRepository = createSettingsRepository(store);
  const dashboardRepository = createMemoryDashboardRepository({
    settings: settingsRepository.current(),
    selectedWallpaper: store.get('selectedWallpaper'),
    ...loadCuration(store)
  });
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

  // Watches monitors. Only needed while the window is open.
  function start() {
    monitorProvider.on('changed', () => {
      void refreshMonitors();
    });
    void monitorProvider.start();
  }

  const applyWallpaper = createApplyWallpaper({
    wallpaperController,
    settingsRepository,
    dashboardRepository,
    store,
    events
  });

  const curateLibrary = createCurateLibrary({ dashboardRepository, store, events });
  const cycleThroughFavorites = createCycleFavorite({ dashboardRepository, store, applyWallpaper });

  async function cycleFavorite(step) {
    const { library } = await dashboardRepository.load();
    if (library.length === 0) {
      await scanLibrary();
    }
    return cycleThroughFavorites(step);
  }

  const saveSettings = createUpdateSettings({
    settingsRepository,
    dashboardRepository,
    events
  });

  async function updateSettings(partialSettings) {
    const previous = await settingsRepository.load();
    const next = await saveSettings(partialSettings);
    if (previous.pauseOnFullscreen !== next.pauseOnFullscreen) {
      // Fullscreen pausing is an engine startup flag, so restart a running engine.
      const { selectedWallpaper } = await dashboardRepository.load();
      if (selectedWallpaper?.backend === ENGINE && await wallpaperController.isEngineRunning()) {
        await applyWallpaper(selectedWallpaper);
      }
    }
    return next;
  }

  // The engine does not survive a reboot: do not show its wallpaper as active.
  async function dropStaleSelection() {
    const { selectedWallpaper } = await dashboardRepository.load();
    if (selectedWallpaper?.backend === ENGINE && !(await wallpaperController.isEngineRunning())) {
      await dashboardRepository.save({ selectedWallpaper: null });
    }
  }

  async function refreshDashboardState() {
    await dropStaleSelection();
    await Promise.all([refreshMonitors(), scanLibrary()]);
    return getDashboardState();
  }

  function subscribe(handler) {
    events.on('dashboard:changed', handler);
    return () => events.off('dashboard:changed', handler);
  }

  return {
    start,
    idle: () => wallpaperController.idle(),
    getDashboardState,
    refreshDashboardState,
    scanLibrary,
    refreshMonitors,
    applyWallpaper,
    cycleFavorite,
    ...curateLibrary,
    updateSettings,
    getDiagnostics() {
      return {
        monitorState: typeof monitorProvider?.listMonitors === 'function' ? 'available' : 'unavailable',
        wallpaper: typeof wallpaperController?.getDiagnostics === 'function' ? wallpaperController.getDiagnostics() : null
      };
    },
    async getWallpaperProperties(assetSourcePath) {
      const { library } = await dashboardRepository.load();
      if (!library.some((item) => item.sourcePath === assetSourcePath)) {
        return [];
      }
      return wallpaperController.listWallpaperProperties(assetSourcePath);
    },
    subscribe
  };
}