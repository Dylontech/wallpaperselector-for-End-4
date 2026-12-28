import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { startShortcutServer } from '../electron/shortcutServer.js';

test('the shortcut script reaches the running app, or starts it when closed', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'wallpaper-center-shortcut-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const script = path.join(dir, 'wallpaper-center-favorite');
  await fs.copyFile(new URL('../scripts/wallpaper-center-favorite', import.meta.url), script);
  await fs.writeFile(path.join(dir, 'wallpaper-center'), '#!/bin/sh\necho "started $1"\n', { mode: 0o755 });
  const run = (arg) => promisify(execFile)(script, [arg], { env: { ...process.env, XDG_RUNTIME_DIR: dir } });

  assert.equal((await run('next')).stdout, 'started --next-favorite\n');

  await fs.writeFile(path.join(dir, 'wallpaper-center.sock'), ''); // stale file
  const steps = [];
  const server = startShortcutServer((step) => steps.push(step), dir);
  await once(server, 'listening');
  assert.equal((await run('next')).stdout, '');
  assert.equal((await run('prev')).stdout, '');
  assert.deepEqual(steps, [1, -1]);
  await assert.rejects(run('other'));
  server.close();
});
