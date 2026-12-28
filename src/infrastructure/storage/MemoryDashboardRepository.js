export function createMemoryDashboardRepository(initial = {}) {
  let value = {
    library: [],
    monitors: [],
    selectedWallpaper: null,
    history: [],
    favorites: [],
    collections: [],
    settings: null,
    lastIndexedAt: null,
    ...initial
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