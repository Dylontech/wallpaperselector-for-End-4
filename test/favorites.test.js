import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createMemoryDashboardRepository } from '../src/infrastructure/storage/MemoryDashboardRepository.js';
import { createCycleFavorite } from '../src/core/application/CycleFavorite.js';
import { createCurateLibrary, loadCuration } from '../src/core/application/CurateLibrary.js';

function createStore(values = {}) {
  return { get: (key) => values[key] ?? null, set: (key, value) => { values[key] = value; } };
}

function createCarousel({ favorites, selected, broken = [] }) {
  const store = createStore({ selectedWallpaper: selected ? { wallpaperId: selected } : null });
  const library = ['a', 'b', 'c', 'other'].map((id) => ({ id }));
  const applied = [];
  const applyWallpaper = async ({ wallpaperId }) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (broken.includes(wallpaperId)) {
      return { started: false, reason: 'broken' };
    }
    applied.push(wallpaperId);
    store.set('selectedWallpaper', { wallpaperId });
    return { started: true };
  };
  const dashboardRepository = createMemoryDashboardRepository({ library, favorites });
  return { applied, cycle: createCycleFavorite({ dashboardRepository, store, applyWallpaper }) };
}

test('cycles in both directions and wraps around', async () => {
  const { applied, cycle } = createCarousel({ favorites: ['a', 'b', 'c'], selected: 'b' });
  await cycle(1);
  await cycle(1);
  await cycle(-1);
  assert.deepEqual(applied, ['c', 'a', 'c']);
});

test('starts at either end when the current wallpaper is not a favorite', async () => {
  const next = createCarousel({ favorites: ['a', 'b', 'c'], selected: 'other' });
  await next.cycle(1);
  assert.deepEqual(next.applied, ['a']);

  const previous = createCarousel({ favorites: ['a', 'b', 'c'] });
  await previous.cycle(-1);
  assert.deepEqual(previous.applied, ['c']);
});

test('adds up quick presses instead of applying every wallpaper', async () => {
  const { applied, cycle } = createCarousel({ favorites: ['a', 'b', 'c'], selected: 'a' });
  await Promise.all([cycle(1), cycle(1), cycle(1)]);
  // The first press reacts at once; the other two become a single jump.
  assert.deepEqual(applied, ['b', 'a']);
});

test('skips broken favorites and ones missing from the library', async () => {
  const { applied, cycle } = createCarousel({ favorites: ['a', 'gone', 'b', 'c'], selected: 'a', broken: ['b'] });
  await cycle(1);
  assert.deepEqual(applied, ['c']);
});

test('explains when there are no favorites', async () => {
  const result = await createCarousel({ favorites: [] }).cycle(1);
  assert.equal(result.started, false);
  assert.match(result.reason, /favoritos/);
});

test('favorites and collections are saved and reloaded', async () => {
  const store = createStore();
  const dashboardRepository = createMemoryDashboardRepository(loadCuration(store));
  const curate = createCurateLibrary({ dashboardRepository, store, events: new EventEmitter() });

  await curate.toggleFavorite('a');
  await curate.toggleFavorite('b');
  await curate.toggleFavorite('a');
  const collection = await curate.createCollection('  Night ');
  assert.equal(await curate.createCollection('night'), null, 'names are unique');
  await curate.toggleInCollection(collection.id, 'c');

  assert.deepEqual(loadCuration(store), {
    favorites: ['b'],
    collections: [{ id: collection.id, name: 'Night', wallpaperIds: ['c'] }]
  });
  await curate.deleteCollection(collection.id);
  assert.deepEqual(loadCuration(store).collections, []);
  assert.deepEqual(loadCuration(createStore({ favorites: 'x', collections: [null, { id: 1 }] })), { favorites: [], collections: [] });
});
