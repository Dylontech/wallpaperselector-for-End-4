import { createDefaultSettings } from '../domain/Settings.js';

export function createGetDashboardState({ settingsRepository, dashboardRepository }) {
  return async function getDashboardState() {
    const [settings, dashboard] = await Promise.all([
      settingsRepository.load(),
      dashboardRepository.load()
    ]);

    return {
      settings: settings ?? createDefaultSettings(),
      library: dashboard.library ?? [],
      monitors: dashboard.monitors ?? [],
      selectedWallpaper: dashboard.selectedWallpaper ?? null,
      live: dashboard.live ?? false,
      history: dashboard.history ?? [],
      favorites: dashboard.favorites ?? [],
      collections: dashboard.collections ?? [],
      lastIndexedAt: dashboard.lastIndexedAt ?? null
    };
  };
}