#!/usr/bin/env node
// Background service: owns the wallpaper state and restores it at login.
//
//   main.js                    restore the last wallpaper and wait for requests
//   main.js --next | --prev    move through the favorites instead of restoring
//   main.js --reapply          make the running service apply its wallpaper again
import path from 'node:path';
import { createAppContainer } from '../src/bootstrap/createAppContainer.js';
import { startAppServer } from '../src/infrastructure/ipc/appServer.js';
import { connectRemoteContainer } from '../src/infrastructure/ipc/remoteContainer.js';
import { createStatePublisher } from '../src/infrastructure/ipc/statePublisher.js';
import { notify } from '../src/infrastructure/notify.js';

const LIVE_CHECK_MS = 2000;
const runtimeDir = process.env.XDG_RUNTIME_DIR;
if (!runtimeDir) {
  console.error('XDG_RUNTIME_DIR is not set');
  process.exit(1);
}

const initialStep = process.argv.includes('--next') ? 1 : process.argv.includes('--prev') ? -1 : 0;

const reapply = process.argv.includes('--reapply');

const running = await connectRemoteContainer(runtimeDir);
if (running) {
  if (initialStep) {
    await running.cycleFavorite(initialStep);
  } else if (reapply) {
    const { selectedWallpaper } = await running.getDashboardState();
    if (selectedWallpaper) {
      await running.applyWallpaper(selectedWallpaper);
    }
  }
  process.exit(0);
}
if (reapply) {
  process.exit(1);
}

const container = createAppContainer();

async function step(direction) {
  try {
    const result = await container.cycleFavorite(direction);
    if (!result.started) {
      notify(result.reason);
    }
  } catch (error) {
    console.error('Could not change wallpaper:', error);
  }
}

// The shell panel reads the state from files in this directory.
const publish = createStatePublisher(path.join(runtimeDir, 'wallpaper-center'));
container.subscribe(publish);
startAppServer({ container, onStep: (direction) => void step(direction), runtimeDir });

await container.scanLibrary();
await (initialStep ? step(initialStep) : container.restoreWallpaper());
await container.checkLive();
setInterval(() => void container.checkLive(), LIVE_CHECK_MS);
