import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { readProjectProperties, visibleProperties } from '../src/infrastructure/wallpaper/projectProperties.js';
import { evaluateCondition } from '../src/infrastructure/wallpaper/propertyCondition.js';
import { injectProperties, prepareWebWallpaper } from '../src/infrastructure/wallpaper/webWallpaper.js';

const PROPERTIES = {
  size: { order: 3, type: 'slider', text: 'Size', value: 5, min: 0, max: 10, condition: 'clock.value' },
  title: { order: 1, type: 'group', text: '<b>Clock</b>' },
  clock: { order: 2, type: 'bool', text: 'Show', value: false },
  tint: { order: 4, type: 'color', text: 'Tint', value: '1 0 0.5' },
  picture: { order: 5, type: 'file', text: 'Picture' }
};

async function project(t, files = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'wallpaper-project-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const all = { 'project.json': JSON.stringify({ type: 'web', file: 'index.html', general: { properties: PROPERTIES } }), ...files };
  for (const [name, content] of Object.entries(all)) {
    await fs.mkdir(path.dirname(path.join(directory, name)), { recursive: true });
    await fs.writeFile(path.join(directory, name), content);
  }
  return directory;
}

test('properties keep the order of the author and the format of the engine', async (t) => {
  const properties = await readProjectProperties(await project(t));
  assert.deepEqual(properties.map(({ name, type, value }) => [name, type, value]), [
    ['title', 'title', null],
    ['clock', 'boolean', '0'],
    ['size', 'slider', '5'],
    ['tint', 'color', '1.000000, 0.000000, 0.500000']
  ]);
  const names = (values) => visibleProperties(properties, values).map(({ name }) => name);
  assert.deepEqual(names(), ['title', 'clock', 'tint']);
  assert.deepEqual(names({ clock: 1 }), ['title', 'clock', 'size', 'tint']);
  assert.equal(await readProjectProperties('/missing'), null);
});

test('conditions are evaluated without running code', () => {
  const values = { a: true, b: '2', n: 3 };
  const cases = {
    '': true,
    'a.value': true,
    '!a.value': false,
    'a.value === true && b.value == 2': true,
    '(b.value != "2" || n.value > 2) && a.value == true': true,
    'a.value && false': false,
    'a.value == true &&[1, 2,].includes(b.value)': true,
    '[1].includes(b.value)': false,
    'missing.value == 1': true,
    'process.exit(1)': true,
    'a.value ==': true
  };
  for (const [condition, expected] of Object.entries(cases)) {
    assert.equal(evaluateCondition(condition, values), expected, condition);
  }
});

test('the page of a web wallpaper receives the properties', async (t) => {
  const source = await project(t, { 'index.html': '<html><head><title>x</title></head></html>', 'js/app.js': 'original' });
  const cache = path.join(await project(t), 'cache');
  const target = await prepareWebWallpaper(source, { clock: 1, tint: '255,0,0' }, cache);
  assert.equal(await fs.readFile(path.join(target, 'js/app.js'), 'utf8'), 'original');
  const html = await fs.readFile(path.join(target, 'index.html'), 'utf8');
  assert.match(html, /"clock":\{[^}]*"value":true/);
  assert.match(html, /"tint":\{[^}]*"value":"1 0 0"/);

  // Preparing it again must not touch the original files.
  await prepareWebWallpaper(source, {}, cache);
  assert.equal(await fs.readFile(path.join(source, 'js/app.js'), 'utf8'), 'original');
  assert.doesNotMatch(await fs.readFile(path.join(source, 'index.html'), 'utf8'), /<script>/);
});

test('a page outside of the wallpaper is not used', async (t) => {
  const source = await project(t, { 'project.json': JSON.stringify({ file: '../secret.html' }) });
  assert.equal(await prepareWebWallpaper(source, {}, path.join(source, 'cache')), source);
});

test('property values cannot break out of the script', () => {
  const value = '</script><script>alert("ñ")</script>\u2028';
  const html = injectProperties('<head></head>', { text: { value } });
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.match(html, /^[\x00-\x7f]*$/);

  let received = null;
  let tick = null;
  const listeners = {};
  const window = { addEventListener: (name, listener) => { listeners[name] = listener; } };
  class HTMLMediaElement { get src() { return ''; } }
  vm.runInNewContext(html.match(/<script>([^]*)<\/script>/)[1], {
    window, HTMLMediaElement, location: { protocol: 'wp:' }, setInterval: (callback) => { tick = callback; }, clearInterval: () => {}
  });
  window.wallpaperPropertyListener = { applyUserProperties: (properties) => { received = properties; } };
  assert.equal(typeof window.wallpaperRegisterAudioListener, 'function');
  listeners.load();
  tick();
  assert.equal(received.text.value, value);
});
