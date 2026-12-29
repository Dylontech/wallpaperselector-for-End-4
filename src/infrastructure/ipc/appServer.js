import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const STEPS = { '/next': 1, '/prev': -1 };
const MAX_BODY_BYTES = 1024 * 1024;

// Container methods that other processes of this user may call.
export const REMOTE_METHODS = [
  'getDashboardState',
  'refreshDashboardState',
  'scanLibrary',
  'refreshMonitors',
  'applyWallpaper',
  'stopWallpaper',
  'cycleFavorite',
  'toggleFavorite',
  'createCollection',
  'deleteCollection',
  'toggleInCollection',
  'updateSettings',
  'getDiagnostics',
  'getWallpaperProperties'
];

export function appSocketPath(runtimeDir = process.env.XDG_RUNTIME_DIR) {
  return runtimeDir ? path.join(runtimeDir, 'wallpaper-center.sock') : null;
}

async function readArguments(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > MAX_BODY_BYTES) {
      throw new Error('Request too large');
    }
  }
  const args = body ? JSON.parse(body) : [];
  if (!Array.isArray(args)) {
    throw new Error('Expected a JSON array of arguments');
  }
  return args;
}

// Local API over a Unix socket. The runtime directory is only accessible to
// the user, and browsers cannot reach Unix sockets.
//
//   POST /next, /prev      move through the favorites (keyboard shortcuts)
//   POST /call/<method>    call a container method; the body is its arguments
//   GET  /events           dashboard state on every change, one JSON per line
//
// Without a container only the shortcuts work. An existing socket is replaced,
// so call this only when no other instance is running.
export function startAppServer({ onStep, container = null, runtimeDir = process.env.XDG_RUNTIME_DIR }) {
  const socketPath = appSocketPath(runtimeDir);
  if (!socketPath) {
    return null;
  }
  fs.rmSync(socketPath, { force: true }); // left behind by an earlier run

  async function call(method, request, response) {
    try {
      const result = await container[method](...await readArguments(request));
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result ?? null));
    } catch (error) {
      response.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: error.message }));
    }
  }

  const server = http.createServer((request, response) => {
    const step = request.method === 'POST' ? STEPS[request.url] : undefined;
    if (step) {
      // Answer first: changing the wallpaper takes longer than a key press.
      response.writeHead(204).end();
      onStep(step);
      return;
    }

    const method = request.method === 'POST' && request.url.startsWith('/call/') ? request.url.slice(6) : null;
    if (container && REMOTE_METHODS.includes(method)) {
      void call(method, request, response);
      return;
    }

    if (container && request.method === 'GET' && request.url === '/events') {
      response.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      response.flushHeaders();
      const unsubscribe = container.subscribe((state) => response.write(`${JSON.stringify(state)}\n`));
      response.on('close', unsubscribe);
      return;
    }

    response.writeHead(404).end();
  });
  server.on('error', (error) => console.error('App server failed:', error));
  server.listen(socketPath);
  return server;
}
