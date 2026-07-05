export function createScanLibrary({ libraryScanner, dashboardRepository, events }) {
  return async function scanLibrary(options = {}) {
    const library = await libraryScanner.scan(options);
    const current = await dashboardRepository.load();
    const next = { ...current, library, lastIndexedAt: Date.now() };
    await dashboardRepository.save(next);
    events.emit('dashboard:changed', next);
    return library;
  };
}