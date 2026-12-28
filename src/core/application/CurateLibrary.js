import { randomUUID } from 'node:crypto';

const isString = (value) => typeof value === 'string';
const toggle = (list, value) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

// Reads favorites and collections from disk, ignoring malformed entries.
export function loadCuration(store) {
  const favorites = store.get('favorites');
  const collections = store.get('collections');
  return {
    favorites: Array.isArray(favorites) ? favorites.filter(isString) : [],
    collections: Array.isArray(collections)
      ? collections
        .filter((item) => isString(item?.id) && isString(item?.name) && Array.isArray(item?.wallpaperIds))
        .map(({ id, name, wallpaperIds }) => ({ id, name, wallpaperIds: wallpaperIds.filter(isString) }))
      : []
  };
}

export function createCurateLibrary({ dashboardRepository, store, events }) {
  async function save(key, value) {
    store.set(key, value);
    events.emit('dashboard:changed', await dashboardRepository.save({ [key]: value }));
    return value;
  }

  return {
    async toggleFavorite(wallpaperId) {
      const { favorites } = await dashboardRepository.load();
      return isString(wallpaperId) ? save('favorites', toggle(favorites, wallpaperId)) : favorites;
    },
    async createCollection(name) {
      const { collections } = await dashboardRepository.load();
      const cleanName = isString(name) ? name.trim().slice(0, 60) : '';
      if (!cleanName || collections.some((item) => item.name.toLowerCase() === cleanName.toLowerCase())) {
        return null;
      }
      const collection = { id: randomUUID(), name: cleanName, wallpaperIds: [] };
      await save('collections', [...collections, collection]);
      return collection;
    },
    async deleteCollection(collectionId) {
      const { collections } = await dashboardRepository.load();
      return save('collections', collections.filter((item) => item.id !== collectionId));
    },
    async toggleInCollection(collectionId, wallpaperId) {
      const { collections } = await dashboardRepository.load();
      if (!isString(wallpaperId)) {
        return collections;
      }
      return save('collections', collections.map((item) => (
        item.id === collectionId ? { ...item, wallpaperIds: toggle(item.wallpaperIds, wallpaperId) } : item
      )));
    }
  };
}
