export function createScanLibrary({ libraryScanner, dashboardRepository, events }) {
  return async function scanLibrary(options = {}) {
    const library = await libraryScanner.scan(options);
    const next = await dashboardRepository.save({ library, lastIndexedAt: Date.now() });
    events.emit('dashboard:changed', next);
    return library;
  };
}