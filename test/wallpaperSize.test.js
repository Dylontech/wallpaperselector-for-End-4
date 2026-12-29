import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readWallpaperSize } from '../src/infrastructure/steam/wallpaperSize.js';

const scene = (projection) => JSON.stringify({ general: { orthogonalprojection: projection } });

function packageWith(files) {
  const number = (value) => { const buffer = Buffer.alloc(4); buffer.writeUInt32LE(value); return buffer; };
  const text = (value) => Buffer.concat([number(Buffer.byteLength(value)), Buffer.from(value)]);
  let offset = 0;
  const index = files.map(([name, content]) => {
    const entry = Buffer.concat([text(name), number(offset), number(content.length)]);
    offset += content.length;
    return entry;
  });
  return Buffer.concat([text('PKGV0001'), number(files.length), ...index, ...files.map(([, content]) => Buffer.from(content))]);
}

async function folder(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'wallpaper-size-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return directory;
}

test('reads the size of loose and packaged scenes', async (t) => {
  const loose = await folder(t);
  await fs.writeFile(path.join(loose, 'scene.json'), `\uFEFF${scene({ width: 1080, height: 1920 })}`);
  assert.deepEqual(await readWallpaperSize(loose, { type: 'Scene', file: 'scene.json' }), { width: 1080, height: 1920 });

  const packaged = await folder(t);
  await fs.writeFile(path.join(packaged, 'scene.pkg'), packageWith([['a.tex', 'xx'], ['scene.json', scene({ width: 2333, height: 3500 })]]));
  assert.deepEqual(await readWallpaperSize(packaged, { type: 'scene', file: 'scene.json' }), { width: 2333, height: 3500 });
});

test('damaged, missing or sizeless wallpapers have no size', async (t) => {
  const directory = await folder(t);
  const project = { type: 'scene', file: 'scene.json' };
  assert.equal(await readWallpaperSize(directory, project), null);
  for (const content of [Buffer.from([255, 255, 255, 255, 1]), packageWith([['scene.json', scene({ width: 1, height: 2 })]]).subarray(0, 50)]) {
    await fs.writeFile(path.join(directory, 'scene.pkg'), content);
    assert.equal(await readWallpaperSize(directory, project), null);
  }
  await fs.writeFile(path.join(directory, 'scene.json'), scene({ auto: true }));
  assert.equal(await readWallpaperSize(directory, project), null);
  assert.equal(await readWallpaperSize(directory, { type: 'web', file: 'index.html' }), null);
});
