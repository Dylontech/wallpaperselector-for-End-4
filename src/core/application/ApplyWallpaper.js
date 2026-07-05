export function createApplyWallpaper({ wallpaperController, dashboardRepository, events }) {
  return async function applyWallpaper(payload) {
    const current = await dashboardRepository.load();
    const selectedWallpaper = {
      wallpaperId: payload.wallpaperId,
      monitorId: payload.monitorId ?? null,
      mode: payload.mode ?? 'single',
      updatedAt: new Date().toISOString()
    };

    const result = await wallpaperController.apply(selectedWallpaper, current.settings ?? {}, payload.asset ?? null);
    if (!result?.started) {
      return result;
    }

    const next = { ...current, selectedWallpaper };
    await dashboardRepository.save(next);
    events.emit('dashboard:changed', next);
    return { started: true, selectedWallpaper };
  };
}