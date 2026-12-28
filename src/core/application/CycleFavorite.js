// Moves through the favorites like a carousel. Steps requested while a change is
// in progress are added up, so quick key presses jump straight to the last one.
export function createCycleFavorite({ dashboardRepository, store, applyWallpaper }) {
  let pendingSteps = 0;
  let running = null;

  async function applyStep(steps) {
    const { favorites, library } = await dashboardRepository.load();
    const available = new Set(library.map((item) => item.id));
    const ids = favorites.filter((id) => available.has(id));
    if (ids.length === 0) {
      return { started: false, reason: 'No tenés favoritos. Marcá alguno con el corazón en Wallpaper Center.' };
    }

    const direction = Math.sign(steps);
    const current = ids.indexOf(store.get('selectedWallpaper')?.wallpaperId);
    // Outside the favorites, "next" starts at the first one and "previous" at the last.
    const origin = current === -1 && direction > 0 ? -1 : Math.max(current, 0);

    let result;
    for (let attempt = 0; attempt < ids.length; attempt += 1) {
      const index = origin + steps + attempt * direction;
      const wallpaperId = ids[((index % ids.length) + ids.length) % ids.length];
      result = await applyWallpaper({ wallpaperId });
      if (result.started) {
        return result;
      }
      // A broken wallpaper must not block the carousel: try the following one.
    }
    return result;
  }

  async function run() {
    let result = { started: true };
    while (pendingSteps !== 0) {
      const steps = pendingSteps;
      pendingSteps = 0;
      result = await applyStep(steps);
    }
    return result;
  }

  return function cycleFavorite(step) {
    pendingSteps += step;
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  };
}
