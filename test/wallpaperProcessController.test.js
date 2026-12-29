import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Backend logs go under $HOME, so point it at a temporary directory first.
const home = await fs.mkdtemp(path.join(os.tmpdir(), 'wallpaper-center-test-'));
process.env.HOME = home;
test.after(() => fs.rm(home, { recursive: true, force: true }));

const controllerUrl = new URL('../src/infrastructure/wallpaper/WallpaperProcessController.js', import.meta.url).href;
const { buildWallpaperEngineArgs, findImageBackend, parseWallpaperProperties, settingsForAsset, spawnBackend, wantsMousePan } = await import(controllerUrl);

const OUTPUT = `Running with: ./linux-wallpaperengine --list-properties /x
music - combo
	Text: BGM
	Value: 0
Values: 
		0 = Random
		1 = Old = Memory

volume - slider
	Text: <b>Volume</b><br/>
	Min: 0
	Max: 100
	Step: 0
	Value: 49.000000

schemecolor - color
	Text: ui_browse_properties_scheme_color
	Value: 1.000000, 0.000000, 0.000000, 1.000000

note - text
	Text: hello
	Value: hello
`;

test('parses linux-wallpaperengine --list-properties output', () => {
  const [combo, slider, color, ...rest] = parseWallpaperProperties(OUTPUT.split('\n'));

  assert.equal(combo.value, '0');
  assert.deepEqual(combo.options, [{ value: '0', label: 'Random' }, { value: '1', label: 'Old = Memory' }]);
  assert.deepEqual([slider.description, slider.min, slider.max, slider.value], ['Volume', 0, 100, '49.000000']);
  assert.equal(color.value, '1.000000, 0.000000, 0.000000, 1.000000');
  assert.deepEqual(rest, [], 'static text labels are dropped');
});

test('pauseOnFullscreen selects the engine flag', () => {
  const base = { assetsDir: '/a', wallpaperPath: '/w', outputs: ['DP-1'] };
  assert.ok(buildWallpaperEngineArgs(base).includes('--fullscreen-pause-only-active'));
  assert.ok(buildWallpaperEngineArgs({ ...base, settings: { pauseOnFullscreen: false } }).includes('--no-fullscreen-pause'));
});

test('spawnBackend reports startup failures', async () => {
  const missing = await spawnBackend('wallpaper-center-missing-command', []);
  assert.equal(missing.started, false);
  assert.match(missing.failureDetail, /ENOENT/);

  const failing = await spawnBackend('bash', ['-c', 'echo boom >&2; exit 3']);
  assert.equal(failing.started, false);
  assert.equal(failing.failureDetail, 'boom');
});

test('backends survive the app exiting while writing to stderr', async () => {
  const marker = path.join(home, 'survived');
  const script = `
    const { spawnBackend } = await import(${JSON.stringify(controllerUrl)});
    await spawnBackend('bash', ['-c', 'sleep 2.5; /usr/bin/env printf x >&2 && touch "$0"', ${JSON.stringify(marker)}]);
    process.exit(0);
  `;
  const app = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: 'inherit' });
  const [code] = await once(app, 'exit');
  assert.equal(code, 0);
  await new Promise((resolve) => setTimeout(resolve, 2000));
  await fs.access(marker);
});

test('audio and rendering settings become engine flags', () => {
  const base = { assetsDir: '/a', wallpaperPath: '/w', outputs: ['DP-1'] };
  assert.ok(buildWallpaperEngineArgs(base).includes('--silent'));

  const args = buildWallpaperEngineArgs({ ...base, settings: { playMusic: true, volume: 0, fps: 60, particles: false } });
  assert.equal(args.includes('--silent'), false);
  assert.equal(args[args.indexOf('--volume') + 1], '0');
  assert.equal(args[args.indexOf('--fps') + 1], '60');
  assert.ok(args.includes('--disable-particles'));
});

test('mouse pan is only used when the wallpaper is cropped and the mouse is on', () => {
  assert.equal(wantsMousePan({ scaling: 'fill' }), true);
  assert.equal(wantsMousePan({ scaling: 'fit' }), false);
  assert.equal(wantsMousePan({ scaling: 'fill', mousePan: false }), false);
  assert.equal(wantsMousePan({ scaling: 'fill', mouseInteractive: false }), false);
});

test('vertical wallpapers fill the width and follow the mouse unless it is off', () => {
  const vertical = { portrait: true };
  const fit = { scaling: 'fit', fps: 30 };
  assert.deepEqual(settingsForAsset(fit, vertical), { scaling: 'fill', fps: 30 });
  assert.equal(fit.scaling, 'fit', 'the saved settings do not change');
  assert.equal(settingsForAsset(fit, { portrait: false }).scaling, 'fit');
  assert.equal(settingsForAsset({ ...fit, mousePan: false }, vertical).scaling, 'fit');
  assert.equal(settingsForAsset({ ...fit, mouseInteractive: false }, vertical).scaling, 'fit');
});

test('images use awww, or swww where it still has the old name', async () => {
  const withCommands = (...installed) => findImageBackend(async (command) => installed.includes(command));
  assert.equal(await withCommands('awww', 'swww'), 'awww');
  assert.equal(await withCommands('swww'), 'swww');
  assert.equal(await withCommands(), null);
});
