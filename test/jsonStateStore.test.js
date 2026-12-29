import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJsonStateStore } from '../src/infrastructure/storage/JsonStateStore.js';

function temporaryState(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wallpaper-center-state-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return { directory, file: path.join(directory, 'state.json') };
}

for (const damaged of ['{"favorites":["one","tw', '["not an object"]', '']) {
  test(`a damaged state is kept when saving again: ${JSON.stringify(damaged)}`, (t) => {
    const { directory, file } = temporaryState(t);
    fs.writeFileSync(file, damaged);

    const store = createJsonStateStore(file);
    assert.equal(store.get('favorites'), null);
    store.set('favorites', ['three']);

    const backups = fs.readdirSync(directory).filter((name) => name.endsWith('.bak'));
    assert.equal(backups.length, 1);
    assert.equal(fs.readFileSync(path.join(directory, backups[0]), 'utf8'), damaged);
    assert.deepEqual(createJsonStateStore(file).get('favorites'), ['three']);
  });
}

test('a first run and a valid state leave no backup', (t) => {
  const { directory, file } = temporaryState(t);
  createJsonStateStore(file).set('favorites', ['one']);
  assert.deepEqual(createJsonStateStore(file).get('favorites'), ['one']);
  assert.deepEqual(fs.readdirSync(directory), ['state.json']);
});
