export function createMemoryDashboardRepository() {
  let value = {
    library: [],
    monitors: [],
    selectedWallpaper: null,
    history: [],
    favorites: [],
    collections: [],
    settings: null,
    lastIndexedAt: null
  };

  return {
    async load() {
      return value;
    },
    async save(nextValue) {
      value = { ...value, ...nextValue };
      return value;
    }
  };
}