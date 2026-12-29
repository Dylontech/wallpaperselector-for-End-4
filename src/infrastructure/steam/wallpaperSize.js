import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const MAX_INDEX_BYTES = 4 * 1024 * 1024;
const MAX_SCENE_BYTES = 64 * 1024 * 1024;
const PROBE_TIMEOUT_MS = 10000;

function toSize(width, height) {
  const valid = [width, height].every((value) => Number.isFinite(value) && value > 0);
  return valid ? { width: Math.round(width), height: Math.round(height) } : null;
}

async function readRange(file, offset, length) {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, offset);
  return buffer.subarray(0, bytesRead);
}

// scene.pkg starts with a version string and the number of files. Each file has
// a name, an offset (counted from the end of the index) and a length. Strings
// are length-prefixed and all numbers are 32-bit little endian.
export async function readPackageEntry(packagePath, names) {
  const file = await fs.open(packagePath);
  try {
    const { size } = await file.stat();
    const index = await readRange(file, 0, Math.min(size, MAX_INDEX_BYTES));
    let position = 0;
    const readNumber = () => {
      const value = index.readUInt32LE(position); // throws past the end
      position += 4;
      return value;
    };
    const readString = () => {
      const length = readNumber();
      if (position + length > index.length) {
        throw new Error('Damaged package index');
      }
      position += length;
      return index.toString('utf8', position - length, position);
    };

    readString();
    let found = null;
    for (let remaining = readNumber(); remaining > 0; remaining -= 1) {
      const entry = { name: readString(), offset: readNumber(), length: readNumber() };
      if (!found && names.includes(entry.name)) {
        found = entry;
      }
    }
    if (!found || found.length > MAX_SCENE_BYTES || position + found.offset + found.length > size) {
      return null;
    }
    return await readRange(file, position + found.offset, found.length);
  } finally {
    await file.close();
  }
}

async function readSceneSize(folder, fileName) {
  const content = await fs.readFile(path.join(folder, fileName))
    .catch(() => readPackageEntry(path.join(folder, 'scene.pkg'), [fileName, 'scene.json']));
  const scene = JSON.parse(content.toString('utf8').replace(/^\uFEFF/, ''));
  const projection = scene.general?.orthogonalprojection;
  return toSize(projection?.width, projection?.height);
}

async function readVideoSize(filePath) {
  const { stdout } = await promisify(execFile)('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', filePath
  ], { timeout: PROBE_TIMEOUT_MS });
  return toSize(...stdout.trim().split(',').map(Number));
}

// Size in pixels of a Wallpaper Engine project, or null when it has none (web
// pages, 3D scenes) or it cannot be read.
export async function readWallpaperSize(folder, { type, file }) {
  try {
    switch (String(type).toLowerCase()) {
      case 'scene':
        return await readSceneSize(folder, file ?? 'scene.json');
      case 'video':
        return await readVideoSize(path.join(folder, file));
      default:
        return null;
    }
  } catch {
    return null;
  }
}
