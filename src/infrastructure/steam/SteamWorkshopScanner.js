import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { createWallpaperAsset } from '../../core/domain/WallpaperAsset.js';
import { readWallpaperSize } from './wallpaperSize.js';

const CACHE_DIR = path.join(os.homedir(), '.cache', 'wallpaper-center');
const THUMBNAIL_DIR = path.join(CACHE_DIR, 'thumbnails');

const THUMBNAIL_WIDTH = 480;
const SCAN_CONCURRENCY = 8;
const WORKSHOP_APP_ID = '431960';
const DEFAULT_STEAM_ROOT = path.join(os.homedir(), '.local/share/Steam');

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readJsonFile(filePath) {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

async function readDirectoryEntries(directoryPath) {
  try {
    return await fs.readdir(directoryPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function ensureCacheDir() {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.mkdir(THUMBNAIL_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

function sha1(content) {
  return crypto.createHash('sha1').update(content).digest('hex');
}

function escapeSvgText(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function svgThumbnail({ title, subtitle, accent = '#7bdcff', label = 'Preview' }) {
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <defs>
    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0%" stop-color="#0c1118" />
      <stop offset="100%" stop-color="#151c26" />
    </linearGradient>
    <linearGradient id="glow" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.95" />
      <stop offset="100%" stop-color="#8f7bff" stop-opacity="0.85" />
    </linearGradient>
  </defs>
  <rect width="960" height="540" rx="36" fill="url(#bg)" />
  <circle cx="180" cy="140" r="110" fill="url(#glow)" opacity="0.32" />
  <circle cx="790" cy="410" r="150" fill="url(#glow)" opacity="0.18" />
  <rect x="54" y="54" width="852" height="432" rx="28" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.10)" />
  <text x="90" y="156" fill="#eaf2ff" font-size="36" font-family="Inter, sans-serif" font-weight="700">${escapeSvgText(label)}</text>
  <text x="90" y="230" fill="#ffffff" font-size="52" font-family="Inter, sans-serif" font-weight="800">${escapeSvgText(title)}</text>
  <text x="90" y="286" fill="#aab7c8" font-size="26" font-family="Inter, sans-serif">${escapeSvgText(subtitle)}</text>
  <rect x="90" y="336" width="250" height="44" rx="22" fill="url(#glow)" opacity="0.95" />
  <text x="215" y="365" text-anchor="middle" fill="#08111a" font-size="22" font-family="Inter, sans-serif" font-weight="800">Wallpaper Center</text>
</svg>`.trim();
}

async function fileExistsSafe(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function copyOrCreateThumbnail(...args) {
  try {
    return await writeThumbnail(...args);
  } catch {
    return null; // one bad thumbnail must not abort the whole scan
  }
}

async function writeThumbnail(sourcePath, cachePath, fallbackMeta) {
  await ensureCacheDir();

  const ext = path.extname(sourcePath).toLowerCase();
  const isImage = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext);
  const isVideo = ['.mp4', '.webm', '.ogv'].includes(ext);
  const smallPath = `${cachePath}-${THUMBNAIL_WIDTH}.jpg`;
  const copyPath = `${cachePath}${ext}`;
  const finalPath = `${cachePath}.svg`;

  if (await fileExistsSafe(smallPath)) {
    return smallPath;
  }

  if (isImage || isVideo) {
    try {
      const size = `${THUMBNAIL_WIDTH}x>`; // never enlarge
      await promisify(execFile)(...(isImage
        ? ['magick', [`${sourcePath}[0]`, '-resize', size, '-quality', '85', smallPath]]
        : ['ffmpeg', ['-v', 'error', '-y', '-i', sourcePath, '-frames:v', '1', '-vf', `scale=${THUMBNAIL_WIDTH}:-2`, smallPath]]));
      await fs.rm(copyPath, { force: true }); // full-size copy made by older versions
      return smallPath;
    } catch {
      // the tool is missing or cannot read the file: use the fallbacks below
    }
  }

  if (isImage) {
    if (!(await fileExistsSafe(copyPath))) {
      await fs.copyFile(sourcePath, copyPath);
    }
    return copyPath;
  }

  if (await fileExistsSafe(finalPath)) {
    return finalPath;
  }

  const svg = svgThumbnail({
    title: fallbackMeta.title,
    subtitle: fallbackMeta.subtitle,
    accent: fallbackMeta.accent,
    label: fallbackMeta.label
  });
  await fs.writeFile(finalPath, svg, 'utf8');
  return finalPath;
}

async function resolveWorkshopPreviewPath(workshopFolder, metadata) {
  const candidateNames = [
    metadata.preview, // the key Wallpaper Engine writes in project.json
    metadata.previewfile,
    metadata.thumbnail,
    'preview.png',
    'preview.jpg',
    'preview.jpeg',
    'preview.webp',
    'preview.gif',
    'preview.mp4',
    'preview.webm',
    'preview.html',
    'thumbnail.png',
    'thumbnail.jpg',
    'thumbnail.jpeg',
    'thumbnail.webp',
    'thumbnail.gif',
    'background.png',
    'background.jpg',
    'background.jpeg',
    'background.webp'
  ].filter((name) => typeof name === 'string' && name);

  for (const candidateName of candidateNames) {
    const candidatePath = path.join(workshopFolder, candidateName);
    if (await fileExistsSafe(candidatePath)) {
      return candidatePath;
    }
  }

  const entries = await readDirectoryEntries(workshopFolder);
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.webm', '.html', '.svg'].includes(ext)) {
      return path.join(workshopFolder, entry.name);
    }
  }

  return null;
}

function buildAssetFromWorkshopFolder(folderPath, metadata) {
  const size = metadata._size;
  const previewSourcePath = metadata._resolvedPreviewPath ?? null;
  const fingerprint = sha1(`${folderPath}|${metadata.title ?? ''}|${metadata.author ?? ''}`);

  return createWallpaperAsset({
    id: metadata.id ?? path.basename(folderPath),
    name: metadata.title ?? path.basename(folderPath),
    author: metadata.author ?? metadata.creator ?? 'Unknown',
    tags: Array.isArray(metadata.tags) ? metadata.tags : [],
    resolution: size ? `${size.width}x${size.height}` : metadata.resolution ?? 'Unknown',
    portrait: size !== null && size.height > size.width,
    type: metadata.type ?? metadata.filetype ?? 'wallpaper-engine',
    thumbnailPath: null,
    thumbnailSourcePath: previewSourcePath,
    previewPath: previewSourcePath,
    previewKind: previewSourcePath?.endsWith('.html') ? 'html' : 'file',
    sourcePath: folderPath,
    sourceType: 'steam-workshop',
    metadata: { ...metadata, _fingerprint: fingerprint }
  });
}

async function scanWorkshopFolder(workshopFolder) {
  const metadata = await readJsonFile(path.join(workshopFolder, 'project.json'));
  if (!metadata) {
    return null;
  }

  metadata._resolvedPreviewPath = await resolveWorkshopPreviewPath(workshopFolder, metadata);
  metadata._size = await readWallpaperSize(workshopFolder, metadata);
  return buildAssetFromWorkshopFolder(workshopFolder, metadata);
}

async function attachThumbnail(item, label) {
  const isHtml = item.previewKind === 'html';
  const cacheKey = item.metadata._fingerprint;
  item.thumbnailPath = await copyOrCreateThumbnail(item.previewPath ?? item.sourcePath, path.join(THUMBNAIL_DIR, cacheKey), {
    title: item.name,
    subtitle: isHtml ? 'HTML preview' : `${label} wallpaper`,
    accent: isHtml ? '#8f7bff' : '#2df2bf',
    label: isHtml ? 'HTML' : label
  });
  item._fingerprint = cacheKey;
}

// Like Promise.all(items.map(task)), with at most "limit" tasks at once.
async function mapWithLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index]);
    }
  }));
  return results;
}

async function discoverSteamRoots() {
  const roots = new Set([DEFAULT_STEAM_ROOT]);
  const libraryFolders = path.join(DEFAULT_STEAM_ROOT, 'steamapps/libraryfolders.vdf');

  if (!(await fileExists(libraryFolders))) {
    return [...roots];
  }

  const content = await fs.readFile(libraryFolders, 'utf8');
  const rootMatches = [...content.matchAll(/"path"\s*"([^"]+)"/g)];
  for (const match of rootMatches) {
    roots.add(match[1].replace(/\\\\/g, '/'));
  }

  return [...roots];
}

export function createSteamWorkshopScanner() {
  const LOCAL_WALLPAPER_PATHS = [
    path.join(os.homedir(), 'Pictures', 'Wallpapers'),
    path.join(os.homedir(), '.local', 'share', 'wallpaper-center', 'wallpapers'),
    path.join(os.homedir(), 'Imágenes', 'Wallpapers'),
    path.join(os.homedir(), 'Imágenes', 'Personalizacion', 'Wallpaper')
  ];

  const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
  const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.ogv']);
  const LOCAL_SCAN_MAX_DEPTH = 2;

  async function buildLocalFileAsset(fullPath, fileName, ext) {
    const isHtml = ext === '.html';
    const thumbnailCacheKey = sha1(`${fullPath}|thumbnail`);
    const thumbnailPath = await copyOrCreateThumbnail(fullPath, path.join(THUMBNAIL_DIR, thumbnailCacheKey), {
      title: path.basename(fileName, ext),
      subtitle: isHtml ? 'HTML preview' : VIDEO_EXTENSIONS.has(ext) ? 'Video wallpaper' : 'Image wallpaper',
      accent: isHtml ? '#8f7bff' : '#7bdcff',
      label: isHtml ? 'HTML' : 'Local wallpaper'
    });
    const asset = createWallpaperAsset({
      id: sha1(fullPath),
      name: path.basename(fileName, ext),
      author: 'Local',
      tags: [],
      resolution: 'Unknown',
      type: isHtml ? 'html' : IMAGE_EXTENSIONS.has(ext) ? 'image' : 'video',
      thumbnailPath,
      thumbnailSourcePath: fullPath,
      previewPath: fullPath,
      previewKind: isHtml ? 'html' : 'file',
      sourcePath: fullPath,
      sourceType: 'local-file',
      metadata: { ext }
    });
    asset._fingerprint = sha1(fullPath);
    return asset;
  }

  async function scanLocalDirectory(directory, depth, found) {
    const entries = await readDirectoryEntries(directory);
    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue;
      }

      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        const item = await scanWorkshopFolder(full); // treat folder with project.json similarly
        if (item) {
          item.sourceType = 'local-folder';
          await attachThumbnail(item, 'Local');
          found.push(item);
        } else if (depth < LOCAL_SCAN_MAX_DEPTH) {
          await scanLocalDirectory(full, depth + 1, found);
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (IMAGE_EXTENSIONS.has(ext) || VIDEO_EXTENSIONS.has(ext) || ext === '.html') {
          found.push(await buildLocalFileAsset(full, entry.name, ext));
        }
      }
    }
  }

  async function scanLocalPaths() {
    const found = [];
    for (const p of LOCAL_WALLPAPER_PATHS) {
      await scanLocalDirectory(p, 0, found);
    }
    return found;
  }

  return {
    async scan() {
      // Resolve symlinks so a linked Steam folder is not scanned twice.
      const steamRoots = await discoverSteamRoots();
      const roots = new Set(await Promise.all(steamRoots.map((root) => fs.realpath(root).catch(() => root))));
      const discovered = [];

      for (const root of roots) {
        const workshopContentPath = path.join(root, 'steamapps/workshop/content', WORKSHOP_APP_ID);
        const entries = await readDirectoryEntries(workshopContentPath);

        const folders = entries
          .filter((entry) => entry.isDirectory())
          .map((entry) => path.join(workshopContentPath, entry.name));
        const items = await mapWithLimit(folders, SCAN_CONCURRENCY, async (folder) => {
          const item = await scanWorkshopFolder(folder);
          if (item) {
            await attachThumbnail(item, 'Workshop');
          }
          return item;
        });
        discovered.push(...items.filter(Boolean));
      }

      // scan local wallpaper paths
      const localFound = await scanLocalPaths();
      discovered.push(...localFound);

      // deduplicate by fingerprint then by id
      const byFingerprint = new Map();
      for (const it of discovered) {
        const key = it._fingerprint ?? it.id ?? sha1(it.sourcePath || JSON.stringify(it));
        if (!byFingerprint.has(key)) {
          byFingerprint.set(key, it);
        }
      }

      // project.json holds megabytes that nothing outside this file needs.
      return [...byFingerprint.values()].map(({ metadata: _metadata, _fingerprint, ...item }) => item);
    }
  };
}
