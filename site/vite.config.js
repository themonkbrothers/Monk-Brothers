import { defineConfig } from 'vite';

// Relative base: the same build works at themonkbrothers.com, at a github.io sub-path and as a claude.ai artifact.
export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
});
