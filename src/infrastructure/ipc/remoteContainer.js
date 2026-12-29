import http from 'node:http';
import { REMOTE_METHODS, appSocketPath } from './appServer.js';

function call(socketPath, method, args) {
  return new Promise((resolve, reject) => {
    const request = http.request({ socketPath, method: 'POST', path: `/call/${method}` }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('error', reject);
      response.on('end', () => {
        try {
          const result = body ? JSON.parse(body) : null;
          if (response.statusCode === 200) {
            resolve(result);
          } else {
            reject(new Error(result?.error ?? `The service answered ${response.statusCode}`));
          }
        } catch (error) {
          reject(error);
        }
      });
    });
    request.on('error', reject);
    request.end(JSON.stringify(args));
  });
}

// Same interface as createAppContainer(), backed by the running service.
// Returns null when there is no service.
export async function connectRemoteContainer(runtimeDir) {
  const socketPath = appSocketPath(runtimeDir);
  if (!socketPath) {
    return null;
  }
  try {
    await call(socketPath, 'getDiagnostics', []);
  } catch {
    return null;
  }

  const methods = Object.fromEntries(REMOTE_METHODS.map((method) => (
    [method, (...args) => call(socketPath, method, args)]
  )));

  return {
    ...methods,
    // The service outlives the window: nothing to start or to wait for.
    start() {},
    idle: async () => {},
    subscribe(handler) {
      const request = http.get({ socketPath, path: '/events' }, (response) => {
        // Reported when either side closes the connection; there is nothing to clean up.
        response.on('error', () => {});
        let pending = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          const lines = (pending + chunk).split('\n');
          pending = lines.pop();
          lines.forEach((line) => handler(JSON.parse(line)));
        });
      });
      request.on('error', (error) => console.error('Lost the connection to the service:', error.message));
      return () => request.destroy();
    }
  };
}
