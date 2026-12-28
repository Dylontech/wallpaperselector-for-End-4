export function createApplyWallpaper({ wallpaperController, settingsRepository, dashboardRepository, store, events }) {
  return async function applyWallpaper(payload) {
    const { library } = await dashboardRepository.load();
    // Look the asset up here instead of trusting paths sent by the renderer.
    const asset = library.find((item) => item.id === payload?.wallpaperId);
    if (!asset) {
      return { started: false, reason: 'El wallpaper ya no está en la biblioteca. Actualizala e intentá de nuevo.' };
    }

    const request = {
      wallpaperId: asset.id,
      monitorId: payload.monitorId ?? null,
      mode: payload.mode ?? 'single',
      updatedAt: new Date().toISOString()
    };

    const result = await wallpaperController.apply(request, await settingsRepository.load(), asset);
    if (!result?.started) {
      return result;
    }

    const selectedWallpaper = { ...request, backend: result.backend };
    store.set('selectedWallpaper', selectedWallpaper);
    const next = await dashboardRepository.save({ selectedWallpaper });
    events.emit('dashboard:changed', next);
    return { started: true, selectedWallpaper };
  };
}
