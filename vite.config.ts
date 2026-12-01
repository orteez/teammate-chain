import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs: the build works from any path (Fly.io, a sub-folder, GitHub Pages).
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        sounds: resolve(__dirname, 'sounds.html'),
      },
    },
  },
});
