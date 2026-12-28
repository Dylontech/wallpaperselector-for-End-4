import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createWallpaperAsset } from '../../core/domain/WallpaperAsset.js';

const CACHE_DIR = path.join(os.homedir(), '.cache', 'wallpaper-center');
const CACHE_FILE = path.join(CACHE_DIR, 'workshop-index.json');
const THUMBNAIL_DIR = path.join(CACHE_DIR, 'thumbnails');
const CACHE_TTL = 1000 * 60 * 60 * 24; // 24 hours
const CACHE_VERSION = 3;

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

async function readCache() {
  try {
    const raw = await fs.readFile(CACHE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed?.version !== CACHE_VERSION) {
      return { ts: 0, version: CACHE_VERSION, items: [] };
    }

    return parsed;
  } catch {
    return { ts: 0, version: CACHE_VERSION, items: [] };
  }
}

async function writeCache(data) {
  try {
    await ensureCacheDir();
    await fs.writeFile(CACHE_FILE, JSON.stringify(data, null, 2), 'utf8');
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

async function copyOrCreateThumbnail(sourcePath, cachePath, fallbackMeta) {
  await ensureCacheDir();

  const ext = path.extname(sourcePath).toLowerCase();
  const cacheExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? ext : '.svg';
  const finalPath = cachePath.endsWith(cacheExt) ? cachePath : `${cachePath}${cacheExt}`;

  if (await fileExistsSafe(finalPath)) {
    return finalPath;
  }

  if (await fileExistsSafe(sourcePath) && ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
    await fs.copyFile(sourcePath, finalPath);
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
  ].filter(Boolean);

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
  const resolution = metadata.resolution ?? (metadata.resolution_x && metadata.resolution_y
    ? `${metadata.resolution_x}x${metadata.resolution_y}`
    : 'Unknown');
  const previewSourcePath = metadata._resolvedPreviewPath ?? null;
  const fingerprint = sha1(`${folderPath}|${metadata.title ?? ''}|${metadata.author ?? ''}`);

  return createWallpaperAsset({
    id: metadata.id ?? path.basename(folderPath),
    name: metadata.title ?? path.basename(folderPath),
    author: metadata.author ?? metadata.creator ?? 'Unknown',
    tags: Array.isArray(metadata.tags) ? metadata.tags : [],
    resolution,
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
  return buildAssetFromWorkshopFolder(workshopFolder, metadata);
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
          item._fingerprint = sha1(JSON.stringify(item.metadata || {}) + '|' + item.sourcePath);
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
    async scan(options = {}) {
      const force = Boolean(options.force);

      try {
        const cache = await readCache();
        const now = Date.now();
        if (!force && cache && (now - (cache.ts || 0) < CACHE_TTL) && Array.isArray(cache.items)) {
          return cache.items;
        }
      } catch {
        // ignore cache errors
      }

      const roots = await discoverSteamRoots();
      const discovered = [];

      for (const root of roots) {
        const workshopContentPath = path.join(root, 'steamapps/workshop/content', WORKSHOP_APP_ID);
        const entries = await readDirectoryEntries(workshopContentPath);

        for (const entry of entries) {
          if (!entry.isDirectory()) {
            continue;
          }

          const folder = path.join(workshopContentPath, entry.name);
          const item = await scanWorkshopFolder(folder);
          if (item) {
            const source = item.thumbnailSourcePath ?? item.previewPath ?? folder;
            const cacheKey = item.metadata?._fingerprint ?? sha1(`${source}|${item.id}|${item.name}`);
            const cacheExt = path.extname(source).toLowerCase();
            const thumbnailCachePath = path.join(THUMBNAIL_DIR, cacheKey);
            const thumb = await copyOrCreateThumbnail(source, thumbnailCachePath, {
              title: item.name,
              subtitle: item.previewKind === 'html' ? 'HTML preview' : 'Workshop wallpaper',
              accent: item.previewKind === 'html' ? '#8f7bff' : '#2df2bf',
              label: item.previewKind === 'html' ? 'HTML' : 'Workshop'
            });
            item.thumbnailPath = thumb;
            item.previewPath = item.previewPath ?? source;
            item.previewKind = item.previewKind ?? (cacheExt === '.html' ? 'html' : 'file');
            item._fingerprint = cacheKey;
            discovered.push(item);
          }
        }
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

      const items = [...byFingerprint.values()];

      // write cache
      try {
        await writeCache({ ts: Date.now(), version: CACHE_VERSION, items });
      } catch {
        // ignore cache write errors
      }

      return items;
    }
  };
}
