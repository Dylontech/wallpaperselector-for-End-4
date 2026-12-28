import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const STEPS = { '/next': 1, '/prev': -1 };

// Lets keyboard shortcuts reach the running app without starting Electron again,
// which takes seconds. The runtime directory is only accessible to the user.
// Call it only while holding the single instance lock.
export function startShortcutServer(onStep, runtimeDir = process.env.XDG_RUNTIME_DIR) {
  if (!runtimeDir) {
    return null;
  }

  const socketPath = path.join(runtimeDir, 'wallpaper-center.sock');
  fs.rmSync(socketPath, { force: true }); // left behind by an earlier run

  const server = http.createServer((request, response) => {
    const step = request.method === 'POST' ? STEPS[request.url] : undefined;
    // Answer first: changing the wallpaper takes longer than a key press.
    response.writeHead(step ? 204 : 404).end();
    if (step) {
      onStep(step);
    }
  });
  server.on('error', (error) => console.error('Shortcut server failed:', error));
  server.listen(socketPath);
  return server;
}
