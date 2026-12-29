import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // works from any sub-folder (portals, Cloudflare Pages, itch)
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
  },
  server: { host: true },
});
