import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createMonitor } from '../../core/domain/Monitor.js';

const execFileAsync = promisify(execFile);

function parseHyprctlMonitors(output) {
  try {
    const parsed = JSON.parse(output);
    if (!Array.isArray(parsed)) {
      return [];
    }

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

export function createHyprlandMonitorProvider() {
  return {
    async listMonitors() {
      try {
        const { stdout } = await execFileAsync('hyprctl', ['monitors', '-j']);
        return parseHyprctlMonitors(stdout);
      } catch {
        return [];
      }
    }
  };
}