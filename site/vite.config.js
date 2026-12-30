import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Relative base: the same build works at themonkbrothers.com, at a github.io sub-path and as a claude.ai artifact.
export default defineConfig({
  base: './',
  // fallback prices and stock, used only if a visitor's browser can't fetch store.json
  define: { __STORE__: readFileSync(new URL('./public/store.json', import.meta.url), 'utf8') },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    assetsInlineLimit: 0,
    rolldownOptions: { input: ['index.html', 'admin/index.html'] },
  },
});
