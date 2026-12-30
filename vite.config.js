import { defineConfig } from 'vite';
import { buildInfo } from './scripts/build-info.mjs';

export default defineConfig({
  base: './', // works from any sub-folder (portals, Cloudflare Pages, itch)
  define: { __BUILD__: JSON.stringify(buildInfo()) },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
  },
  // `npm run server` provides /api; the game itself runs fine without it.
  server: { host: true, proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
});
