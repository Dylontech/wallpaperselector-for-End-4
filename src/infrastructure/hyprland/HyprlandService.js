import { EventEmitter } from 'node:events';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createMonitor } from '../../core/domain/Monitor.js';

const execFileAsync = promisify(execFile);

function parseHyprctlMonitors(output) {
  try {
    const parsed = JSON.parse(output);
    if (!Array.isArray(parsed)) return [];

    return parsed.map((monitor) => createMonitor({
      id: monitor.name,
      name: monitor.name,
      description: monitor.description,
      width: monitor.width,
      height: monitor.height,
      scale: monitor.scale,
      refreshRate: monitor.refreshRate,
      activeWorkspace: monitor.activeWorkspace?.name ?? null,
      isPrimary: monitor.focused === true
    }));
  } catch {
    return [];
  }
}

export function createHyprlandService({ pollInterval = 2500 } = {}) {
  const events = new EventEmitter();
  let running = false;
  let eventsProc = null;
  let pollTimer = null;
  let lastSnapshot = null;

  async function listMonitors() {
    try {
      const { stdout } = await execFileAsync('hyprctl', ['monitors', '-j']);
      return parseHyprctlMonitors(stdout);
    } catch {
      return [];
    }
  }

  async function snapshotAndEmitIfChanged() {
    const monitors = await listMonitors();
    const serialized = JSON.stringify(monitors);
    if (serialized !== lastSnapshot) {
      lastSnapshot = serialized;
      events.emit('changed', monitors);
    }
    return monitors;
  }

  function startEventsStream() {
    try {
      eventsProc = spawn('hyprctl', ['events', '-j']);
    } catch (e) {
      eventsProc = null;
      return false;
    }

    if (!eventsProc || !eventsProc.stdout) return false;

    let buffer = '';
    eventsProc.stdout.on('data', (data) => {
      buffer += String(data);
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();
      for (const line of lines) {
        try {
          const obj = JSON.parse(line);
          const t = obj?.type ?? obj?.event ?? null;
          if (t) {
            const lowerType = String(t).toLowerCase();
            if (lowerType.includes('monitor') || lowerType.includes('workspace') || lowerType.includes('display')) {
              void snapshotAndEmitIfChanged();
            }

            if (lowerType === 'fullscreen' || lowerType.includes('fullscreen')) {
              void checkFullscreenAndEmit();
            }

            if (lowerType === 'activewindow' || lowerType.includes('openwindow') || lowerType.includes('closewindow')) {
              void checkFullscreenAndEmit();
            }
          }
        } catch {
          // ignore non-json lines
        }
      }
    });

    eventsProc.on('exit', () => {
      eventsProc = null;
      if (running) {
        // fallback to polling if events stream dies
        pollTimer = setInterval(snapshotAndEmitIfChanged, pollInterval);
      }
    });

    return true;
  }

  async function start() {
    if (running) return;
    running = true;

    // initial snapshot
    await snapshotAndEmitIfChanged();

    const ok = startEventsStream();
    if (!ok) {
      pollTimer = setInterval(snapshotAndEmitIfChanged, pollInterval);
    }
  }

  function stop() {
    running = false;
    if (eventsProc) {
      try {
        eventsProc.kill('SIGTERM');
      } catch {}
      eventsProc = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function isFullscreenActive() {
    try {
      const { stdout } = await execFileAsync('hyprctl', ['activewindow', '-j']);
      const parsed = JSON.parse(stdout);
      return parsed?.fullscreen === true || parsed?.fullscreen === 1 || parsed?.fullscreen === 2;
    } catch {
      return false;
    }
  }

  async function checkFullscreenAndEmit() {
    const active = await isFullscreenActive();
    events.emit('fullscreen', { active });
  }

  return {
    listMonitors,
    isFullscreen: isFullscreenActive,
    start,
    stop,
    on: (ev, h) => events.on(ev, h),
    off: (ev, h) => events.off(ev, h)
  };
}
