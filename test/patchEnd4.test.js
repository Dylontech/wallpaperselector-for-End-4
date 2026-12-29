import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { applyChanges, planChanges } from '../scripts/patch-end4.mjs';

const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'end4');

function createConfig() {
  const configHome = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-end4-'));
  fs.cpSync(FIXTURES, configHome, { recursive: true });
  return configHome;
}

function snapshot(directory) {
  return Object.fromEntries(
    fs.readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.parentPath.includes('.backups'))
      .map((entry) => path.join(entry.parentPath, entry.name))
      .sort()
      .map((file) => [path.relative(directory, file), fs.readFileSync(file, 'utf8')])
  );
}

function run(configHome, uninstall = false) {
  const changes = planChanges({ configHome, binDir: '/home/test/.local/bin', uninstall });
  applyChanges(changes, { configHome, backupDir: path.join(configHome, '.backups') });
  return changes;
}

test('installs once and uninstalls back to the original files', () => {
  const configHome = createConfig();
  const original = snapshot(configHome);

  assert.ok(run(configHome).length > 0);
  const installed = snapshot(configHome);
  const shell = (name) => installed[path.join('quickshell/ii', name)];
  assert.match(shell('modules/ii/background/Background.qml'), /mask: liveWallpaper/);
  assert.match(shell('modules/ii/bar/BarContent.qml'), /wallpaperCenterOpen/);
  assert.match(shell('services/WallpaperCenter.qml'), /pragma Singleton/);
  assert.match(installed['hypr/custom/execs.lua'], /wallpaper-centerd/);

  assert.equal(run(configHome).length, 0, 'a second run changes nothing');

  run(configHome, true);
  assert.deepEqual(snapshot(configHome), original);
});

test('upgrades what earlier installers left', () => {
  const configHome = createConfig();
  const clean = snapshot(configHome);
  const edit = (name, change) => {
    const file = path.join(configHome, name);
    fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8')));
  };
  edit('quickshell/ii/modules/ii/background/Background.qml', (text) => text.replace('WlrLayer.Overlay : WlrLayer.Bottom', 'WlrLayer.Overlay : WlrLayer.Background'));
  edit('quickshell/ii/modules/ii/bar/BarContent.qml', (text) => text.replace(
    'Appearance.colors.colLayer1Hover, 1)\n            }\n',
    `$&
            RippleButton { // Wallpaper Center button
                id: wallpaperCenterButton

                onPressed: {
                    Quickshell.execDetached(["/home/test/.local/bin/wallpaper-center"]);
                }
            }
`
  ));
  edit('hypr/hyprland/keybinds.lua', (text) => `${text}
-- Wallpaper Center (añadido por install-end4.sh)
hl.bind("SUPER + CTRL + W", hl.dsp.exec_cmd("/home/test/.local/bin/wallpaper-center"))

-- Wallpaper Center (añadido por install-end4.sh)
hl.bind("SUPER + ALT + Right", hl.dsp.exec_cmd("/home/test/.local/bin/wallpaper-center-favorite next"), { description = "x" })
`);

  run(configHome);
  const upgraded = snapshot(configHome);
  const bar = upgraded['quickshell/ii/modules/ii/bar/BarContent.qml'];
  assert.equal(bar.split('id: wallpaperCenterButton').length, 2);
  assert.doesNotMatch(bar, /execDetached\(\["\/home\/test/);
  assert.equal(upgraded['hypr/hyprland/keybinds.lua'], clean['hypr/hyprland/keybinds.lua']);

  run(configHome, true);
  assert.deepEqual(snapshot(configHome), clean);
});

test('changes nothing when the shell is different', () => {
  const configHome = createConfig();
  fs.writeFileSync(path.join(configHome, 'quickshell/ii/panelFamilies/IllogicalImpulseFamily.qml'), 'Scope {}\n');
  const before = snapshot(configHome);
  assert.throws(() => run(configHome), /IllogicalImpulseFamily/);
  assert.deepEqual(snapshot(configHome), before);
});
