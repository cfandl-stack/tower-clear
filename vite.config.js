import { defineConfig } from 'vite';

// base './' damit der Build auch in Unterordnern (itch.io, GitHub Pages) läuft
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
});
