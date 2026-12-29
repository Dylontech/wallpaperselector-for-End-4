import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Returns the path of a compiled engine extension ("mousePan" or "webBrowser"),
// building it the first time and whenever its source changes. Returns null when
// it cannot be built.
export async function prepareExtension(name, cacheDir = path.join(os.homedir(), '.cache', 'wallpaper-center')) {
  try {
    const source = await fs.readFile(new URL(`./${name}.c`, import.meta.url), 'utf8');
    const hash = crypto.createHash('sha1').update(source).digest('hex').slice(0, 12);
    const target = path.join(cacheDir, `${name}-${hash}.so`);
    if (await fs.access(target).then(() => true, () => false)) {
      return target;
    }

    await fs.mkdir(cacheDir, { recursive: true });
    const temporary = `${target}.${process.pid}.tmp`;
    // The source goes through stdin because the packaged app keeps it inside app.asar.
    await new Promise((resolve, reject) => {
      const args = ['-shared', '-fPIC', '-O2', '-x', 'c', '-o', temporary, '-', '-lm'];
      const compiler = execFile('cc', args, (error) => (error ? reject(error) : resolve()));
      compiler.stdin.on('error', () => {}); // reported by the callback
      compiler.stdin.end(source);
    });
    await fs.rename(temporary, target);
    return target;
  } catch (error) {
    console.error(`The engine extension ${name} is not available:`, error.message);
    return null;
  }
}
