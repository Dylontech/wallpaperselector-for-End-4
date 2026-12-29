import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectRemoteContainer } from '../src/infrastructure/ipc/remoteContainer.js';

const daemonPath = fileURLToPath(new URL('../daemon/main.js', import.meta.url));

async function waitFor(check, message) {
  for (let i = 0; i < 100; i += 1) {
    const value = await check();
    if (value) {
      return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out: ${message}`);
}

// A home, a Steam library and every external program, all fake. pgrep only
// sees the fake engine, so the real wallpaper is never touched.
async function createWorld(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wallpaper-center-daemon-'));
  const at = (...parts) => path.join(root, ...parts);
  const write = async (file, content, mode) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content, { mode });
  };
  const fake = (name, body) => write(at('bin', name), `#!/bin/sh\n${body}\n`, 0o755);

  await fake('pgrep', `[ -f '${at('pid')}' ] && kill -0 "$(cat '${at('pid')}')" 2>/dev/null && cat '${at('pid')}'`);
  await fake('hyprctl', `case "$1" in
    layers) echo '{"DP-1":{"levels":{"0":['; [ -f '${at('stuck')}' ] || { read pid < '${at('pid')}' && kill -0 $pid && echo "{\\"namespace\\":\\"linux-wallpaperengine\\",\\"pid\\":$pid}"; } 2>/dev/null; echo ']}}}';;
    *) echo '[{"name":"DP-1"}]';;
  esac`);
  await fake('notify-send', 'exit 0');
  await fake('magick', 'for last; do :; done; echo thumb > "$last"');
  await fake('ffmpeg', 'exit 1');
  await fake('cc', 'exit 1');
  await fake('matugen', `echo '{"colors":{"source_color":{"default":{"color":"#123456"}}}}'`);
  await fake('bash', `case "$2" in *mpvpaper*) exit 1;; *"command -v"*) echo /usr/bin/fake;; *) echo "$@" >> '${at('scripts.log')}';; esac`);
  await fake('linux-wallpaperengine', `echo $$ > '${at('pid')}'; echo "$@" >> '${at('engine.log')}'
    [ -f '${at('stuck')}' ] && trap '' TERM; exec sleep 60`);

  const workshop = at('home/.local/share/Steam/steamapps/workshop/content/431960');
  for (const id of ['1', '2']) {
    await write(path.join(workshop, id, 'project.json'), JSON.stringify({ title: `Scene ${id}`, type: 'scene', preview: 'preview.gif', general: { big: 'x'.repeat(1000) } }));
    await write(path.join(workshop, id, 'preview.gif'), 'gif');
  }
  await write(at('home/Pictures/Wallpapers/clip.mp4'), 'video');
  await write(at('config/quickshell/ii/scripts/colors/switchwall.sh'), '');
  await write(at('config/quickshell/ii/services/WallpaperCenter.qml'), '');
  await fs.mkdir(at('run'), { mode: 0o700 });

  const env = {
    PATH: `${at('bin')}:${process.env.PATH}`,
    HOME: at('home'),
    XDG_CONFIG_HOME: at('config'),
    XDG_RUNTIME_DIR: at('run'),
    WC_WPE_ASSETS_DIR: root
  };
  const children = [];
  const read = (file) => fs.readFile(at(file), 'utf8').catch(() => '');

  t.after(async () => {
    children.forEach((child) => child.kill());
    const pid = Number(await read('pid'));
    if (pid) {
      try { process.kill(pid); } catch { /* already gone */ }
    }
    await fs.rm(root, { recursive: true, force: true });
  });

  return {
    at,
    read,
    write,
    async startDaemon(...args) {
      const child = spawn(process.execPath, [daemonPath, ...args], { env, stdio: ['ignore', 'inherit', 'inherit'] });
      children.push(child);
      return child;
    },
    state: async () => JSON.parse(await read('run/wallpaper-center/state.json') || '{}')
  };
}

test('the service restores the wallpaper, serves clients and publishes its state', async (t) => {
  const world = await createWorld(t);
  await world.write(world.at('config/wallpaper-center/state.json'), JSON.stringify({
    selectedWallpaper: { wallpaperId: '1', backend: 'linux-wallpaperengine' },
    favorites: ['1', '2']
  }));
  await world.startDaemon();

  await waitFor(async () => (await world.state()).live, 'the wallpaper is restored');
  assert.match(await world.read('engine.log'), /--layer background .*431960\/1\n$/);
  await waitFor(() => world.read('scripts.log'), 'the system colors change');
  assert.match(await world.read('scripts.log'), /switchwall\.sh --color #123456/);

  const library = JSON.parse(await world.read('run/wallpaper-center/library.json'));
  assert.equal(library.length, 3);
  assert.equal('metadata' in library[0], false);
  assert.match(library.find((item) => item.id === '1').thumbnailPath, /-480\.jpg$/);

  const client = await connectRemoteContainer(world.at('run'));
  const seen = [];
  const unsubscribe = client.subscribe((state) => seen.push(state.favorites));
  await new Promise((resolve) => setTimeout(resolve, 200));

  await client.toggleFavorite('1');
  await waitFor(() => seen.some((favorites) => favorites.length === 1), 'clients receive events');
  assert.deepEqual((await world.state()).favorites, ['2']);

  const clip = library.find((item) => item.type === 'video');
  const video = await client.applyWallpaper({ wallpaperId: clip.id });
  assert.equal(video.started, false);
  assert.match(video.reason, /mpvpaper/);
  assert.equal((await world.state()).live, true, 'a failed change keeps the wallpaper');

  // A second service hands its request to the first one and leaves.
  const second = await world.startDaemon('--next');
  assert.deepEqual(await once(second, 'exit'), [0, null]);
  assert.equal((await world.state()).selectedWallpaper.wallpaperId, '2');

  await client.stopWallpaper();
  assert.equal((await world.state()).live, false);
  unsubscribe();
});

test('the live flag follows an engine that dies', async (t) => {
  const world = await createWorld(t);
  await world.startDaemon();
  const client = await waitFor(() => connectRemoteContainer(world.at('run')), 'the service starts');
  await waitFor(async () => (await client.getDashboardState()).library.length > 0, 'the library is ready');
  assert.equal((await client.applyWallpaper({ wallpaperId: '2' })).started, true);
  assert.equal((await world.state()).live, true);
  process.kill(Number(await world.read('pid')));
  await waitFor(async () => (await world.state()).live === false, 'live becomes false');
});

test('an engine that never draws is not live, and is replaced even if it ignores SIGTERM', async (t) => {
  const world = await createWorld(t);
  await world.write(world.at('stuck'), '');
  await world.startDaemon();
  const client = await waitFor(() => connectRemoteContainer(world.at('run')), 'the service starts');
  await waitFor(async () => (await client.getDashboardState()).library.length > 0, 'the library is ready');
  assert.equal((await client.applyWallpaper({ wallpaperId: '1' })).started, true);
  assert.equal((await world.state()).live, false);

  const stuckPid = Number(await world.read('pid'));
  await fs.rm(world.at('stuck'));
  assert.equal((await client.applyWallpaper({ wallpaperId: '2' })).started, true);
  assert.equal((await world.state()).live, true);
  assert.throws(() => process.kill(stuckPid, 0), /ESRCH/);
});
