import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readProject } from './projectProperties.js';

// The engine only starts its browser (CEF) when libcef.so loads before libc, so
// it must be preloaded.
export async function findBrowserLibrary() {
  const folders = [process.env.WC_ENGINE_DIR, '/opt/linux-wallpaperengine', '/usr/lib/linux-wallpaperengine', '/usr/share/linux-wallpaperengine'];
  for (const folder of folders.filter(Boolean)) {
    const library = path.join(folder, 'libcef.so');
    if (await fs.access(library).then(() => true, () => false)) {
      return library;
    }
  }
  return null;
}

// The browser leaves its profile in the temporary folder every time it starts.
// Giving it a folder of its own allows removing the previous ones.
export async function prepareBrowserFolder(folder = path.join(os.homedir(), '.cache', 'wallpaper-center', 'browser')) {
  await fs.rm(folder, { recursive: true, force: true }).catch(() => {});
  await fs.mkdir(folder, { recursive: true });
  return folder;
}

// Pages expect real booleans, numbers and "r g b" colors between 0 and 1. The
// settings store 0/1 and "r,g,b" between 0 and 255.
function toPageValue(type, value) {
  switch (type) {
    case 'bool':
      return String(value) === '1' || value === true;
    case 'slider':
      return Number(value);
    case 'color':
      return String(value).split(',').slice(0, 3).map((channel) => Number(channel) / 255).join(' ');
    default:
      return String(value);
  }
}

function pageProperties(properties, changedValues) {
  return Object.fromEntries(properties.map(([name, property]) => {
    const changed = changedValues[name];
    const value = changed === undefined ? property.value : toPageValue(String(property.type).toLowerCase(), changed);
    return [name, { ...property, key: name, value }];
  }));
}

// Runs in the page. The engine offers none of Wallpaper Engine's web functions,
// and pages that call a missing one stop working.
function pageBootstrap(properties) {
  const silence = new Array(128).fill(0);
  const missing = {
    wallpaperRegisterAudioListener: (listener) => { setInterval(() => listener(silence), 33); },
    wallpaperRequestRandomFileForProperty: () => {}
  };
  for (const kind of ['Status', 'Properties', 'Thumbnail', 'Playback', 'Timeline']) {
    missing[`wallpaperRegisterMedia${kind}Listener`] = () => {};
  }
  for (const [name, implementation] of Object.entries(missing)) {
    window[name] ??= implementation;
  }

  // The engine cannot stream media files, but it can serve them whole.
  const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
  const wanted = new WeakMap(); // the last file the page chose for each element
  const isLocal = (url) => url.startsWith(`${location.protocol}//`) && url !== location.href;

  async function loadWhole(media, url) {
    wanted.set(media, url);
    const content = await fetch(url).then((response) => (response.ok ? response.blob() : null), () => null);
    if (!content || wanted.get(media) !== url) {
      return;
    }
    const playing = media.autoplay || !media.paused; // changing the file pauses it
    source.set.call(media, URL.createObjectURL(content));
    if (playing) {
      media.play().catch(() => {});
    }
  }

  Object.defineProperty(HTMLMediaElement.prototype, 'src', {
    ...source,
    set(value) {
      const url = value ? new URL(value, document.baseURI).href : '';
      if (isLocal(url)) {
        void loadWhole(this, url);
      } else {
        wanted.delete(this);
        source.set.call(this, value);
      }
    }
  });

  // Files named in the HTML do not go through the property above.
  window.addEventListener('error', ({ target }) => {
    const media = target instanceof HTMLSourceElement ? target.parentElement : target;
    if (media instanceof HTMLMediaElement && isLocal(target.src) && !wanted.has(media)) {
      void loadWhole(media, target.src);
    }
  }, true);

  window.addEventListener('load', () => {
    let attempts = 0;
    // Some pages inspect who called them, which fails with an arrow function.
    const timer = setInterval(function applyProperties() {
      const listener = window.wallpaperPropertyListener;
      attempts += 1;
      if (listener || attempts > 300) {
        clearInterval(timer);
      }
      listener?.applyGeneralProperties?.({ fps: 30 });
      listener?.applyUserProperties?.(properties);
    }, 100);
  });
}

// ASCII only, so it is valid in any page encoding, and without "<", so a value
// cannot close the script element.
function toScriptLiteral(value) {
  return JSON.stringify(value).replace(/[<\u007f-\uffff]/g, (character) => (
    `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`
  ));
}

export function injectProperties(html, properties) {
  const script = `<script>(${pageBootstrap.toString()})(${toScriptLiteral(properties)});</script>`;
  const anchor = /<head(\s[^>]*)?>/i.exec(html) ?? /<html(\s[^>]*)?>/i.exec(html) ?? /<!doctype[^>]*>/i.exec(html);
  const position = anchor ? anchor.index + anchor[0].length : 0;
  return html.slice(0, position) + script + html.slice(position);
}

// The engine refuses symbolic links that leave the folder. Hard links need no
// space; between file systems the only option is a copy.
async function linkFile(source, target) {
  try {
    await fs.link(source, target);
  } catch {
    await fs.copyFile(source, target, fs.constants.COPYFILE_FICLONE);
  }
}

// Mirrors a folder, except the file "skipped" (a path inside of it).
async function mirrorFolder(source, target, skipped) {
  await fs.mkdir(target, { recursive: true });
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    if (entry.isDirectory()) {
      await mirrorFolder(from, path.join(target, entry.name), skipped);
    } else if (entry.isFile() && from !== skipped) {
      await linkFile(from, path.join(target, entry.name));
    }
  }
}

// Returns a folder like the original one, but whose page receives the
// properties. The Workshop files stay untouched. Falls back to the original.
export async function prepareWebWallpaper(sourcePath, changedValues = {}, cacheDir = path.join(os.homedir(), '.cache', 'wallpaper-center', 'web')) {
  try {
    const { project, properties } = await readProject(sourcePath);
    const page = path.relative(sourcePath, path.resolve(sourcePath, project.file));
    if (!page || page.startsWith('..')) {
      throw new Error('The page is outside of the wallpaper');
    }

    const target = path.join(cacheDir, crypto.createHash('sha1').update(sourcePath).digest('hex'));
    // latin1 keeps every byte, whatever the encoding of the page is.
    const html = await fs.readFile(path.join(sourcePath, page), 'latin1');
    await fs.rm(target, { recursive: true, force: true }); // the originals keep their own link
    await mirrorFolder(sourcePath, target, path.join(sourcePath, page));
    await fs.writeFile(path.join(target, page), injectProperties(html, pageProperties(properties, changedValues)), 'latin1');
    return target;
  } catch (error) {
    console.error('Could not prepare the web wallpaper:', error.message);
    return sourcePath;
  }
}
