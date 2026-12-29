import { EventEmitter } from 'node:events';
import { createHyprlandService } from '../infrastructure/hyprland/HyprlandService.js';
import { createSteamWorkshopScanner } from '../infrastructure/steam/SteamWorkshopScanner.js';
import { createJsonStateStore } from '../infrastructure/storage/JsonStateStore.js';
import { createSettingsRepository } from '../infrastructure/storage/SettingsRepository.js';
import { createMemoryDashboardRepository } from '../infrastructure/storage/MemoryDashboardRepository.js';
import { ENGINE, createWallpaperProcessController } from '../infrastructure/wallpaper/WallpaperProcessController.js';
import { createSystemColors } from '../infrastructure/end4/end4.js';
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

  const scan = createScanLibrary({
    libraryScanner,
    dashboardRepository,
    events
  });
  let scanning = null;

  // Callers that arrive during a scan share it.
  function scanLibrary() {
    scanning ??= scan().finally(() => { scanning = null; });
    return scanning;
  }

  // Right after starting, requests can arrive before the first scan ends.
  async function ensureLibrary() {
    if ((await dashboardRepository.load()).library.length === 0) {
      await scanLibrary();
    }
  }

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

  const applySystemColors = createSystemColors({ store });
  const applySelection = createApplyWallpaper({
    wallpaperController,
    settingsRepository,
    dashboardRepository,
    store,
    events
  });

  async function updateSystemColors(wallpaperId) {
    const { library, settings } = await dashboardRepository.load();
    if (settings.systemColors) {
      await applySystemColors(library.find((item) => item.id === wallpaperId)?.thumbnailPath);
    }
  }

  // "live" tells the shell that an animated wallpaper is on screen. The service
  // checks it regularly, because the engine can take a while to draw.
  async function setLive(live) {
    if ((await dashboardRepository.load()).live !== live) {
      events.emit('dashboard:changed', await dashboardRepository.save({ live }));
    }
  }

  async function checkLive() {
    await setLive(await wallpaperController.isEngineVisible());
  }

  async function applyWallpaper(payload) {
    await ensureLibrary();
    const result = await applySelection(payload);
    if (result.started) {
      await checkLive();
      if (result.selectedWallpaper.backend === ENGINE) {
        void updateSystemColors(result.selectedWallpaper.wallpaperId);
      }
    }
    return result;
  }

  // Another program took over the background, or the user wants none.
  async function stopWallpaper() {
    await wallpaperController.stop();
    store.set('selectedWallpaper', null);
    await dashboardRepository.save({ selectedWallpaper: null });
    await setLive(false);
  }

  // The engine does not survive a logout. end-4 restores pictures by itself.
  async function restoreWallpaper({ attempts = 40, delayMs = 500 } = {}) {
    const saved = store.get('selectedWallpaper');
    if (saved?.backend !== ENGINE || await wallpaperController.isEngineRunning()) {
      return null;
    }
    // At login the monitors may not be ready yet.
    for (let attempt = 0; attempt < attempts && (await refreshMonitors()).length === 0; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return applyWallpaper(saved);
  }

  const curateLibrary = createCurateLibrary({ dashboardRepository, store, events });
  const cycleThroughFavorites = createCycleFavorite({ dashboardRepository, store, applyWallpaper });

  async function cycleFavorite(step) {
    await ensureLibrary();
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
    if (!previous.systemColors && next.systemColors) {
      const { selectedWallpaper, live } = await dashboardRepository.load();
      if (live && selectedWallpaper) {
        void updateSystemColors(selectedWallpaper.wallpaperId);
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
    stopWallpaper,
    restoreWallpaper,
    checkLive,
    cycleFavorite,
    ...curateLibrary,
    updateSettings,
    getDiagnostics() {
      return {
        monitorState: typeof monitorProvider?.listMonitors === 'function' ? 'available' : 'unavailable',
        wallpaper: typeof wallpaperController?.getDiagnostics === 'function' ? wallpaperController.getDiagnostics() : null
      };
    },
    // Without "values", the saved ones decide which properties are visible.
    async getWallpaperProperties(assetSourcePath, values) {
      const { library, settings } = await dashboardRepository.load();
      const asset = library.find((item) => item.sourcePath === assetSourcePath);
      if (!asset) {
        return [];
      }
      return wallpaperController.listWallpaperProperties(assetSourcePath, values ?? settings.wallpaperProperties?.[asset.id]);
    },
    subscribe
  };
}
