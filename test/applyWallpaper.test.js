import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createJsonStateStore } from '../src/infrastructure/storage/JsonStateStore.js';
import { createSettingsRepository } from '../src/infrastructure/storage/SettingsRepository.js';
import { createMemoryDashboardRepository } from '../src/infrastructure/storage/MemoryDashboardRepository.js';
import { createApplyWallpaper } from '../src/core/application/ApplyWallpaper.js';
import { createUpdateSettings } from '../src/core/application/UpdateSettings.js';

// Everything the controller runs is faked, including pgrep: otherwise these
// tests would find and stop the wallpaper of whoever runs them.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wallpaper-center-apply-'));
const bin = path.join(root, 'bin');
const pidFile = path.join(root, 'pids');
await fs.mkdir(bin);
const fake = (name, body) => fs.writeFile(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
await fake('pgrep', `cat '${pidFile}' 2>/dev/null`);
await fake('hyprctl', `echo '[{"name":"DP-1"}]'`);
// The wrapper answers the login shell used to look commands up.
await fake('bash', 'echo /usr/bin/fake');
await fake('linux-wallpaperengine', 'case "$*" in *broken*) echo "bad wallpaper" >&2; exit 1;; esac; exec sleep 30');

process.env.HOME = root;
process.env.XDG_CONFIG_HOME = path.join(root, 'config');
process.env.PATH = `${bin}:${process.env.PATH}`;
process.env.WC_WPE_ASSETS_DIR = root;
const { createWallpaperProcessController } = await import('../src/infrastructure/wallpaper/WallpaperProcessController.js');

const statePath = path.join(root, 'state.json');
const library = ['good', 'broken'].map((id) => ({ id, sourcePath: `/w/${id}`, sourceType: 'steam-workshop' }));

function createApp() {
  const store = createJsonStateStore(statePath);
  const settingsRepository = createSettingsRepository(store);
  const dashboardRepository = createMemoryDashboardRepository({ library });
  const wallpaperController = createWallpaperProcessController();
  const deps = { store, settingsRepository, dashboardRepository, wallpaperController, events: new EventEmitter() };
  return { ...deps, apply: createApplyWallpaper(deps), updateSettings: createUpdateSettings(deps) };
}

test.after(() => fs.rm(root, { recursive: true, force: true }));

test('a failed apply keeps the running engine; a successful one replaces it', async () => {
  const previous = spawn('sleep', ['30']);
  await fs.writeFile(pidFile, `${previous.pid}\n`);
  const app = createApp();

  const failed = await app.apply({ wallpaperId: 'broken' });
  assert.equal(failed.started, false);
  assert.match(failed.reason, /bad wallpaper/);
  assert.equal(previous.signalCode, null, 'the current wallpaper must stay alive');
  assert.equal(app.store.get('selectedWallpaper'), null);

  const exited = once(previous, 'exit');
  const applied = await app.apply({ wallpaperId: 'good', asset: { sourcePath: '/evil' } });
  assert.equal(applied.started, true);
  await exited;
  assert.ok(app.wallpaperController.getDiagnostics().lastApplyTrace.args.includes('/w/good'));
  assert.equal(createJsonStateStore(statePath).get('selectedWallpaper').wallpaperId, 'good');
  await app.wallpaperController.stop();
});

test('rejects wallpapers that are not in the library', async () => {
  const result = await createApp().apply({ wallpaperId: 'unknown', asset: { sourcePath: '/evil' } });
  assert.equal(result.started, false);
});

test('settings persist and unknown or invalid ones are dropped', async () => {
  await createApp().updateSettings({ volume: 30, fps: 'fast', renderCommand: 'sh', wallpaperProperties: { a: { x: '1' } } });
  const settings = createApp().settingsRepository.current();
  assert.equal(settings.volume, 30);
  assert.equal(settings.fps, 30);
  assert.deepEqual(settings.wallpaperProperties, { a: { x: '1' } });
  assert.equal('renderCommand' in settings, false);
});
