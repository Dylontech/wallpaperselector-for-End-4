import { createSteamWorkshopScanner } from '../src/infrastructure/steam/SteamWorkshopScanner.js';

async function run() {
  const scanner = createSteamWorkshopScanner();
  const items = await scanner.scan({ force: true });
  console.log('Discovered items:', items.length);
  for (let i = 0; i < Math.min(items.length, 5); i++) {
    console.log('-', items[i].name, items[i].sourceType, items[i].sourcePath);
  }
}

run().catch((err) => {
  console.error('Scan failed:', err);
  process.exit(1);
});
