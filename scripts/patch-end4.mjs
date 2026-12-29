#!/usr/bin/env node
// Adds Wallpaper Center to the end-4 shell, or removes it again.
//
//   patch-end4.mjs [--uninstall] [--check]
//
// Every edit is prepared in memory first. If the shell changed and one of them
// no longer fits, nothing is written. Running it twice changes nothing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'integrations', 'end4');
const PANEL_DIR = 'modules/ii/wallpaperCenter';

const insertBefore = (anchor, text) => ({ from: anchor, to: text + anchor });
const insertAfter = (anchor, text) => ({ from: anchor, to: anchor + text });

const BAR_BUTTON = `
            RippleButton { // Wallpaper Center button
                id: wallpaperCenterButton
                Layout.alignment: Qt.AlignVCenter
                Layout.leftMargin: 2
                implicitWidth: 26
                implicitHeight: 26
                buttonRadius: Appearance.rounding.full
                colBackground: "transparent"
                colBackgroundHover: Appearance.colors.colLayer1Hover
                colRipple: Appearance.colors.colLayer1Active
                visible: Config.options.bar.utilButtons.showWallpaperCenter
                toggled: GlobalStates.wallpaperCenterOpen
                onClicked: GlobalStates.wallpaperCenterOpen = !GlobalStates.wallpaperCenterOpen
                altAction: () => WallpaperCenter.openWindow()

                MaterialSymbol {
                    anchors.centerIn: parent
                    text: "wallpaper"
                    iconSize: Appearance.font.pixelSize.large
                    color: wallpaperCenterButton.toggled ? Appearance.colors.colOnPrimary : Appearance.colors.colOnLayer0
                }
            }
`;

const LIVE_PROPERTIES = `
        // Wallpaper Center: the engine draws on the layer below this window.
        // Hide the picture and leave the mouse to the engine, except on widgets.
        readonly property bool liveWallpaper: WallpaperCenter.live && !GlobalStates.screenLocked && !scaleAnim.running
        readonly property Region liveWallpaperMask: Region {
            item: wallpaperCenterClock.item
            Region {
                item: wallpaperCenterWeather.item
            }
        }
        mask: liveWallpaper ? liveWallpaperMask : null
`;

// What earlier versions of install-end4.sh left behind, back to end-4's text.
const OLD_BAR_BUTTON = /\n {12}RippleButton \{ \/\/ Wallpaper Center button\n(?:(?! {12}\}\n).*\n)*? {12}\}\n/;
const OLD_LAYER = [/^(\s*WlrLayershell\.layer: \(.*\) \? WlrLayer\.Overlay : WlrLayer\.)Background$/m, '$1Bottom'];
const OLD_KEYBINDS = /\n?-- Wallpaper Center \(añadido por install-end4\.sh\)\n(?:hl\.bind\(.*\/wallpaper-center.*\n)+/g;

// In write order: the shell reloads after each file, so each step must be valid.
const SHELL_EDITS = [
  {
    file: 'GlobalStates.qml',
    edits: [insertBefore('    property bool wallpaperSelectorOpen: false\n', '    property bool wallpaperCenterOpen: false\n')]
  },
  {
    file: 'modules/common/Config.qml',
    edits: [insertAfter('property bool showScreenRecord: false', '\n                    property bool showWallpaperCenter: true')]
  },
  {
    file: 'modules/ii/background/Background.qml',
    clean: (text) => text.replace(...OLD_LAYER),
    edits: [
      insertAfter('        required property var modelData\n', LIVE_PROPERTIES),
      {
        from: 'opacity: (status === Image.Ready && !bgRoot.wallpaperIsVideo) ? 1 : 0',
        to: 'opacity: (status === Image.Ready && !bgRoot.wallpaperIsVideo && !bgRoot.liveWallpaper) ? 1 : 0'
      },
      insertBefore('                    shown: Config.options.background.widgets.weather.enable\n', '                    id: wallpaperCenterWeather\n'),
      insertBefore('                    shown: Config.options.background.widgets.clock.enable\n', '                    id: wallpaperCenterClock\n')
    ],
    requires: [/^\s*WlrLayershell\.layer: \(.*\) \? WlrLayer\.Overlay : WlrLayer\.Bottom$/m, /id: scaleAnim\b/]
  },
  {
    file: 'modules/ii/bar/BarContent.qml',
    clean: (text) => (text.includes(BAR_BUTTON) ? text : text.replace(OLD_BAR_BUTTON, '')),
    edits: [insertAfter(
      `                colBackground: barLeftSideMouseArea.hovered ? Appearance.colors.colLayer1Hover : ColorUtils.transparentize(Appearance.colors.colLayer1Hover, 1)
            }
`,
      BAR_BUTTON
    )]
  },
  {
    file: 'panelFamilies/IllogicalImpulseFamily.qml',
    edits: [
      insertBefore('import qs.modules.ii.wallpaperSelector\n', 'import qs.modules.ii.wallpaperCenter\n'),
      insertBefore('    PanelLoader { component: WallpaperSelector {} }\n', '    PanelLoader { component: WallpaperCenterPanel {} }\n')
    ]
  }
];

const block = (body) => `-- >>> Wallpaper Center >>>\n${body}-- <<< Wallpaper Center <<<\n`;
const BLOCK_PATTERN = /-- >>> Wallpaper Center >>>\n[\s\S]*?-- <<< Wallpaper Center <<<\n/;

// end-4 reserves hypr/custom for the user and keeps it when it updates.
const HYPR_BLOCKS = {
  'custom/execs.lua': (binDir) => block(`hl.on("hyprland.start", function ()
    hl.exec_cmd("${binDir}/wallpaper-centerd")
end)
`),
  'custom/keybinds.lua': (binDir) => block(`hl.bind("SUPER + CTRL + W", hl.dsp.global("quickshell:wallpaperCenterToggle"), { description = "Wallpaper: Abrir Wallpaper Center" })
hl.bind("SUPER + ALT + Right", hl.dsp.exec_cmd("${binDir}/wallpaper-center-favorite next"), { description = "Wallpaper: Siguiente favorito" })
hl.bind("SUPER + ALT + Left", hl.dsp.exec_cmd("${binDir}/wallpaper-center-favorite prev"), { description = "Wallpaper: Favorito anterior" })
`)
};

const count = (text, part) => text.split(part).length - 1;
const readIfExists = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);

function editShellFile({ file, clean = (text) => text, edits, requires = [] }, original, uninstall) {
  let text = clean(original);
  for (const { from, to } of edits) {
    if (text.includes(to)) {
      text = uninstall ? text.replace(to, () => from) : text;
    } else if (!uninstall) {
      if (count(text, from) !== 1) {
        throw new Error(`${file}: no se encontró el punto esperado: ${from.trim().split('\n')[0]}`);
      }
      text = text.replace(from, () => to);
    }
  }
  if (!uninstall && requires.some((pattern) => !pattern.test(text))) {
    throw new Error(`${file}: la estructura no es la esperada`);
  }
  return text;
}

function listFiles(directory) {
  return fs.readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)))
    .sort();
}

// Returns the files that would change, as { file, before, after }. A null
// "after" deletes the file.
export function planChanges({ configHome, binDir, uninstall = false }) {
  const shellDir = path.join(configHome, 'quickshell', 'ii');
  const hyprDir = path.join(configHome, 'hypr');
  const changes = [];
  const add = (file, before, after) => {
    if (before !== after) {
      changes.push({ file, before, after });
    }
  };

  const ownFiles = listFiles(SOURCE_DIR).map((name) => {
    const file = path.join(shellDir, name);
    return [file, readIfExists(file), uninstall ? null : fs.readFileSync(path.join(SOURCE_DIR, name), 'utf8')];
  });
  const shellFiles = SHELL_EDITS.map((entry) => {
    const file = path.join(shellDir, entry.file);
    const before = readIfExists(file);
    if (before === null) {
      throw new Error(`No existe ${file}`);
    }
    return [file, before, editShellFile(entry, before, uninstall)];
  });
  // The shell must stop using our files before they disappear.
  for (const change of uninstall ? [...shellFiles.reverse(), ...ownFiles] : [...ownFiles, ...shellFiles]) {
    add(...change);
  }

  if (fs.existsSync(hyprDir)) {
    const oldKeybinds = path.join(hyprDir, 'hyprland', 'keybinds.lua');
    const before = readIfExists(oldKeybinds);
    if (before !== null) {
      add(oldKeybinds, before, before.replace(OLD_KEYBINDS, ''));
    }
    for (const [name, content] of Object.entries(HYPR_BLOCKS)) {
      const file = path.join(hyprDir, name);
      const current = readIfExists(file);
      if (current === null && uninstall) {
        continue;
      }
      const text = current ?? '';
      const next = uninstall ? '' : content(binDir);
      const separator = text === '' || text.endsWith('\n') ? '' : '\n';
      add(file, current, BLOCK_PATTERN.test(text) ? text.replace(BLOCK_PATTERN, () => next) : next ? text + separator + next : text);
    }
  }
  return changes;
}

export function applyChanges(changes, { configHome, backupDir }) {
  for (const { file, before } of changes) {
    if (before !== null) {
      const copy = path.join(backupDir, path.relative(configHome, file));
      fs.mkdirSync(path.dirname(copy), { recursive: true });
      fs.copyFileSync(file, copy);
    }
  }
  for (const { file, before, after } of changes) {
    if (after === null) {
      fs.rmSync(file);
      if (path.dirname(file).endsWith(PANEL_DIR) && fs.readdirSync(path.dirname(file)).length === 0) {
        fs.rmdirSync(path.dirname(file));
      }
      continue;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Follow links, and rename so the shell never reads half a file.
    const target = before === null ? file : fs.realpathSync(file);
    fs.writeFileSync(`${target}.wc-tmp`, after, { mode: before === null ? 0o644 : fs.statSync(target).mode });
    fs.renameSync(`${target}.wc-tmp`, target);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  const binDir = path.join(os.homedir(), '.local', 'bin');
  try {
    const changes = planChanges({ configHome, binDir, uninstall: process.argv.includes('--uninstall') });
    const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
    const backupDir = path.join(configHome, 'quickshell', 'ii', '.backups', `${stamp}_wallpaper-center`);
    for (const { file, before, after } of changes) {
      console.log(`${before === null ? 'nuevo    ' : after === null ? 'borrar   ' : 'modificar'} ${file}`);
    }
    if (changes.length === 0) {
      console.log('Sin cambios.');
    } else if (!process.argv.includes('--check')) {
      applyChanges(changes, { configHome, backupDir });
      console.log(`Copia de seguridad: ${backupDir}`);
    }
  } catch (error) {
    console.error(`No se modificó ningún archivo. ${error.message}`);
    process.exit(1);
  }
}
