import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import os from 'node:os';
import path from 'node:path';

export default defineConfig({
  plugins: [svelte()],
  base: '',
  server: {
    host: '127.0.0.1',
    fs: {
      allow: [os.homedir(), path.join(os.homedir(), '.cache', 'wallpaper-center')]
    }
  },
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true
  }
});